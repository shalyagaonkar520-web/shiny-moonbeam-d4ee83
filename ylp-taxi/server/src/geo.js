import { config } from './config.js';
import { query } from './db.js';
import { haversineKm, round, HttpError } from './util.js';

const UA = () => `YLP-TAXI/1.0${config.nominatimContact ? ` (${config.nominatimContact})` : ''}`;
const osmHeaders = () => ({ 'User-Agent': UA(), 'Accept-Language': 'en', ...(config.publicUrl ? { Referer: config.publicUrl } : {}) });

import { inServiceArea, serviceArea } from './area.js';
import { searchLocal } from './places.js';
export { inServiceArea, assertInArea } from './area.js';

// ---- cache in the database ------------------------------------------------
async function cacheGet(key) {
  const { rows } = await query('SELECT value FROM geo_cache WHERE key = $1 AND expires_at > now()', [key]);
  return rows[0]?.value;
}
async function cacheSet(key, value, ttlSec) {
  await query(
    `INSERT INTO geo_cache (key, value, expires_at) VALUES ($1, $2, now() + ($3 || ' seconds')::interval)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(value), String(ttlSec)]
  );
}

// ---- Nominatim: one request per second, as its usage policy asks -----------
let lastNominatim = 0;
let nominatimChain = Promise.resolve();
function nominatimFetch(path) {
  const run = async () => {
    const wait = Math.max(0, lastNominatim + 1100 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastNominatim = Date.now();
    const res = await fetch(config.nominatimUrl + path, { headers: osmHeaders(), signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      if (res.status === 403) console.warn('[geo] Nominatim refused the request (403). Set NOMINATIM_CONTACT to a real email/site, or point NOMINATIM_URL at your own geocoder.');
      throw new Error(`Nominatim ${res.status}`);
    }
    return res.json();
  };
  const p = nominatimChain.then(run, run);
  nominatimChain = p.catch(() => {});
  return p;
}

/** The Yellapur (Uttara Kannada) town record: gives the boundary box and the OSM relation id. */
export async function townInfo() {
  const key = 'town:v1';
  const hit = await cacheGet(key);
  if (hit) return hit;
  const arr = await nominatimFetch(`/search?format=jsonv2&limit=5&q=${encodeURIComponent(config.townQuery)}&countrycodes=in`);
  const near = arr.filter((r) => haversineKm(config.center, { lat: +r.lat, lng: +r.lon }) < 25);
  const best = near.find((r) => r.osm_type === 'relation') || near[0];
  const info = best
    ? { name: best.name, osm_type: best.osm_type, osm_id: +best.osm_id, bbox: best.boundingbox.map(Number) }
    : { name: 'Yellapur', osm_type: null, osm_id: null, bbox: null };
  await cacheSet(key, info, 30 * 86400);
  return info;
}

const label = (r) => {
  const a = r.display_name.split(',').map((s) => s.trim());
  return { name: r.name || a[0], address: a.slice(0, 4).join(', ') };
};

/** Search places: the local OpenStreetMap copy first, then Photon (OSM search for typing), then Nominatim.
 *  Results are kept to the service area and sorted best name match, then nearest to `near`. */
export async function searchPlaces(q, near = config.center) {
  const term = q.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (term.length < 2) return [];
  const area = serviceArea();
  const within = area.search_radius_km; // only places this close to the pickup (e.g. only Yellapur)
  const key = `search4:${area.mode}:${area.radius_km}:${within}:${near.lat.toFixed(2)},${near.lng.toFixed(2)}:` + term.toLowerCase();
  const hit = await cacheGet(key);
  if (hit) return hit;

  const local = await searchLocal(term, near, 25, within).catch((e) => { console.warn('[places] local search failed:', e.message); return []; });
  let remote = [];
  try { remote = await photonSearch(term, near, within); }
  catch {
    try { remote = await nominatimSearch(term, near, within); } catch { remote = []; }
  }
  const lower = term.toLowerCase();
  // Every word typed starts a word of the name -> best; the name merely contains it -> next; then nearest first.
  // (An exact name is not preferred on its own: "Hospital" 138 km away must not beat "Government Hospital Yellapura" 1 km away.)
  const words = lower.split(' ');
  const rank = (p) => {
    const n = ' ' + (p.name || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
    if (words.every((w) => n.includes(' ' + w))) return 0;
    if (words.every((w) => n.includes(w))) return 1;
    return 2;
  };
  const seen = new Set();
  const out = [];
  for (const p of [...local, ...remote]) {
    if (!inServiceArea(p)) continue;
    if (haversineKm(near, p) > within) continue; // never suggest other towns or cities
    const k = `${(p.name || '').toLowerCase()}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...p, distance_km: round(haversineKm(near, p), 2) });
  }
  out.sort((a, b) => rank(a) - rank(b) || a.distance_km - b.distance_km);
  const res = out.slice(0, 30);
  if (res.length) await cacheSet(key, res, 86400);
  return res;
}

const boxAround = (p, km) => {
  const dLat = km / 110.6, dLng = km / (111.32 * Math.cos((p.lat * Math.PI) / 180));
  return { w: p.lng - dLng, s: p.lat - dLat, e: p.lng + dLng, n: p.lat + dLat };
};

async function photonSearch(term, near, within) {
  const b = boxAround(near, within);
  const url = `${config.photonUrl}/api/?q=${encodeURIComponent(term)}&lat=${near.lat}&lon=${near.lng}&limit=15&bbox=${b.w},${b.s},${b.e},${b.n}`;
  const res = await fetch(url, { headers: osmHeaders(), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const j = await res.json();
  return (j.features || [])
    .filter((f) => !f.properties.countrycode || f.properties.countrycode === 'IN')
    .map((f) => {
      const p = f.properties;
      const [lng, lat] = f.geometry.coordinates;
      const where = [p.street, p.district || p.locality, p.city || p.county, p.state].filter(Boolean);
      return { name: p.name || where[0] || term, address: [p.name, ...where].filter(Boolean).slice(0, 4).join(', '), lat, lng, kind: `${p.osm_key}=${p.osm_value}`, source: 'photon' };
    });
}

async function nominatimSearch(term, near, within) {
  const b = boxAround(near, within);
  const where = `&bounded=1&viewbox=${b.w},${b.n},${b.e},${b.s}`;
  const arr = await nominatimFetch(`/search?format=jsonv2&limit=15${where}&countrycodes=in&q=${encodeURIComponent(term)}`);
  return arr.map((r) => ({ ...label(r), lat: +r.lat, lng: +r.lon, kind: r.type, source: 'nominatim' }));
}

export async function reverseGeocode(lat, lng) {
  const key = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = await cacheGet(key);
  if (hit) return hit;
  let out;
  try {
    const r = await nominatimFetch(`/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lng}`);
    out = r && r.display_name ? { ...label(r), lat, lng } : { name: 'Selected point', address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng };
  } catch {
    try {
      const res = await fetch(`${config.photonUrl}/reverse?lat=${lat}&lon=${lng}`, { headers: osmHeaders(), signal: AbortSignal.timeout(8000) });
      const p = res.ok ? (await res.json()).features?.[0]?.properties : null;
      if (!p) throw new Error('none');
      const parts = [p.name, p.street, p.district || p.locality, p.city || p.county].filter(Boolean);
      out = { name: parts[0] || 'Selected point', address: parts.slice(0, 4).join(', '), lat, lng };
    } catch {
      out = { name: 'Selected point', address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng };
      return out; // not cached: try again next time
    }
  }
  await cacheSet(key, out, 7 * 86400);
  return out;
}

// ---- Overpass: every named place OpenStreetMap has inside the town boundary --
const POI_KEYS = ['amenity', 'shop', 'tourism', 'leisure', 'office', 'healthcare', 'public_transport', 'railway', 'place', 'building', 'landuse', 'highway'];
function poiKind(tags) {
  for (const k of POI_KEYS) if (tags[k]) return `${k}=${tags[k]}`;
  return 'place';
}

export async function townPlaces() {
  const key = 'pois:v1';
  const hit = await cacheGet(key);
  if (hit) return hit;
  // The town boundary comes from Nominatim; if that is unavailable, use a box around the town centre.
  let town;
  try { town = await townInfo(); }
  catch { town = { name: 'Yellapur', osm_type: null, osm_id: null, bbox: null }; }
  let ql;
  if (town.osm_type === 'relation' && town.osm_id) {
    ql = `[out:json][timeout:60];area(${3600000000 + town.osm_id})->.a;(nwr["name"]["highway"!~"."](area.a);way["name"]["highway"~"^(residential|tertiary|secondary|primary|unclassified|living_street|service|trunk)$"](area.a););out center tags 3000;`;
  } else {
    const [s, n, w, e] = town.bbox || [config.center.lat - 0.035, config.center.lat + 0.035, config.center.lng - 0.035, config.center.lng + 0.035];
    ql = `[out:json][timeout:60];(nwr["name"]["highway"!~"."](${s},${w},${n},${e});way["name"]["highway"~"^(residential|tertiary|secondary|primary|unclassified|living_street|service|trunk)$"](${s},${w},${n},${e}););out center tags 3000;`;
  }
  const ask = () => fetch(config.overpassUrl, {
    method: 'POST',
    headers: { ...osmHeaders(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(ql),
    signal: AbortSignal.timeout(70000),
  });
  let res = await ask();
  // The public Overpass servers are often briefly overloaded (429/5xx): wait and try once more.
  if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 4000)); res = await ask(); }
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const json = await res.json();
  const seen = new Set();
  const out = [];
  for (const el of json.elements || []) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (!t.name || lat == null || lng == null) continue;
    const dedupe = `${t.name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const p = { name: t.name, address: [t.name, t['addr:street'], town.name].filter(Boolean).join(', '), lat: round(lat, 6), lng: round(lng, 6), kind: poiKind(t) };
    if (inServiceArea(p)) out.push(p);
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  // Only keep a good answer for the full week; a thin one is retried sooner.
  await cacheSet(key, out, out.length > 20 ? 7 * 86400 : 3600);
  return out;
}

// ---- routing ----------------------------------------------------------------
const routeMem = new Map();
export async function route(from, to) {
  const k = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(4)).join(',');
  const m = routeMem.get(k);
  if (m && m.exp > Date.now()) return m.val;
  let val;
  try {
    const url = `${config.routingUrl}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { headers: osmHeaders(), signal: AbortSignal.timeout(config.routingTimeoutMs) });
    if (!res.ok) throw new Error('routing ' + res.status);
    const j = await res.json();
    const r = j.routes?.[0];
    if (!r) throw new Error('no route');
    val = {
      distanceKm: round(r.distance / 1000),
      durationMin: round(r.duration / 60, 1),
      geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      source: 'osrm',
    };
  } catch {
    // Routing service unreachable: a straight-line estimate, clearly labelled.
    const km = round(haversineKm(from, to) * 1.35);
    val = { distanceKm: km, durationMin: round((km / 22) * 60, 1), geometry: [[from.lat, from.lng], [to.lat, to.lng]], source: 'estimate' };
  }
  if (routeMem.size > 500) routeMem.clear();
  routeMem.set(k, { val, exp: Date.now() + 10 * 60 * 1000 });
  return val;
}

