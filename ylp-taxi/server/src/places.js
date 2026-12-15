import { config } from './config.js';
import { query, tx } from './db.js';
import { haversineKm, round } from './util.js';

// ---------------------------------------------------------------------------
// A local copy of every named OpenStreetMap object around Yellapur.
// Filled from the Overpass API in small tiles, trying several public servers,
// and refreshed weekly. Searching this table is instant and finds everything
// OSM has, instead of the handful a live geocoder returns.
// ---------------------------------------------------------------------------

const KIND_KEYS = ['place', 'amenity', 'shop', 'healthcare', 'tourism', 'leisure', 'office', 'craft', 'public_transport',
  'railway', 'aeroway', 'historic', 'man_made', 'building', 'landuse', 'natural', 'waterway', 'highway', 'boundary'];
export const kindOf = (t) => { for (const k of KIND_KEYS) if (t[k]) return `${k}=${t[k]}`; return 'other'; };
const group = (kind) => kind.split('=')[0];

const ua = () => `YLP-TAXI/1.0${config.nominatimContact ? ` (${config.nominatimContact})` : ''}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tiles(radiusKm, n) {
  const { lat, lng } = config.center;
  const dLat = radiusKm / 110.6, dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const s = lat - dLat, w = lng - dLng, stepLat = (2 * dLat) / n, stepLng = (2 * dLng) / n;
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    out.push([s + i * stepLat, w + j * stepLng, s + (i + 1) * stepLat, w + (j + 1) * stepLng].map((x) => x.toFixed(5)).join(','));
  }
  return out;
}

async function overpass(ql) {
  let last;
  for (const url of config.overpassUrls) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': ua(), 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(ql),
          signal: AbortSignal.timeout(120000),
        });
        const text = await res.text();
        if (res.ok && text.trimStart().startsWith('{')) {
          const j = JSON.parse(text);
          if (j.remark && /error/i.test(j.remark)) throw new Error(j.remark.slice(0, 120));
          return { json: j, source: url };
        }
        throw new Error(`${res.status} ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)}`);
      } catch (e) {
        last = `${new URL(url).host}: ${e.message}`;
        await sleep(3000 + attempt * 5000);
      }
    }
  }
  throw new Error(last || 'no Overpass server answered');
}

let running = null;
let retryTimer = null;
let retryDelay = 5 * 60_000;
let weekly = null;

/** Download every named place within PLACES_RADIUS_KM of Yellapur. Safe to call often: one run at a time. */
export function syncPlaces({ reason = 'manual' } = {}) {
  if (running) return running;
  running = doSync(reason).finally(() => { running = null; });
  return running;
}

// Progress of the current download, kept between retries so a failed tile does not throw away the others.
let progress = null; // { startedAt: Date, done: Set<number>, source: string }

function toRow(el, t, lat, lng) {
  const names = [t.name, t['name:en'], t['name:kn'], t.alt_name, t.old_name, t.short_name].filter(Boolean);
  const where = [t['addr:street'], t['addr:place'] || t['addr:village'], t['addr:city'] || t['is_in']].filter(Boolean);
  return {
    osm_type: el.type[0], osm_id: el.id,
    name: t['name:en'] && /[^\x00-\x7f]/.test(t.name) ? `${t['name:en']} (${t.name})` : t.name,
    name_search: [...new Set(names.map((n) => n.toLowerCase()))].join(' | '),
    kind: kindOf(t), address: where.join(', '), lat: round(lat, 7), lng: round(lng, 7),
  };
}

async function saveRows(rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const vals = [];
    const params = [];
    chunk.forEach((r, k) => {
      const b = k * 8;
      vals.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},now())`);
      params.push(r.osm_type, r.osm_id, r.name, r.name_search, r.kind, r.address, r.lat, r.lng);
    });
    await query(
      `INSERT INTO places (osm_type, osm_id, name, name_search, kind, address, lat, lng, updated_at) VALUES ${vals.join(',')}
       ON CONFLICT (osm_type, osm_id) DO UPDATE SET name = EXCLUDED.name, name_search = EXCLUDED.name_search, kind = EXCLUDED.kind,
         address = EXCLUDED.address, lat = EXCLUDED.lat, lng = EXCLUDED.lng, updated_at = now()`, params);
  }
}

async function doSync(reason) {
  const radius = config.placesRadiusKm;
  // Retries are not needed once a good list exists (for example after a file import).
  if (reason === 'retry' || reason === 'first request') {
    const { rows: [ok] } = await query("SELECT 1 FROM place_syncs WHERE ok AND finished_at > now() - interval '7 days' LIMIT 1");
    if (ok) { progress = null; return { ok: true, skipped: true }; }
  }
  // Carry on a download that failed part-way in the last 6 hours; otherwise start fresh.
  if (!progress || Date.now() - progress.startedAt > 6 * 3600_000 || reason === 'weekly') {
    progress = { startedAt: new Date(), done: new Set(), source: '' };
  }
  const { rows: [run] } = await query('INSERT INTO place_syncs (radius_km) VALUES ($1) RETURNING id', [radius]);
  const list = tiles(radius, config.placesTiles);
  console.log(`[places] downloading every named OpenStreetMap place within ${radius} km of Yellapur (${reason})` +
    (progress.done.size ? `, carrying on: ${progress.done.size}/${list.length} tiles already saved` : '') + '…');
  try {
    for (let i = 0; i < list.length; i++) {
      if (progress.done.has(i)) continue;
      const { rows: [newer] } = await query('SELECT 1 FROM place_syncs WHERE ok AND finished_at > $1 LIMIT 1', [progress.startedAt]);
      if (newer) {
        await query('UPDATE place_syncs SET finished_at = now(), ok = false, error = $2 WHERE id = $1', [run.id, 'stopped: a newer place list was saved']);
        console.log('[places] a newer place list was saved (file import); stopping this download.');
        progress = null;
        return { ok: true, skipped: true };
      }
      const bb = list[i];
      const ql = `[out:json][timeout:110];(node["name"](${bb});way["name"](${bb});relation["name"]["type"!~"^(route|route_master|network|superroute)$"](${bb}););out center tags;`;
      const { json, source: src } = await overpass(ql);
      progress.source = new URL(src).host;
      const rows = [];
      for (const el of json.elements || []) {
        const t = el.tags || {};
        const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
        if (!t.name || lat == null || lng == null) continue;
        if (haversineKm(config.center, { lat, lng }) > radius) continue;
        rows.push(toRow(el, t, lat, lng));
      }
      await saveRows(rows); // searchable straight away, even if a later tile fails
      progress.done.add(i);
      const { rows: [c] } = await query('SELECT count(*)::int AS n FROM places WHERE updated_at >= $1', [progress.startedAt]);
      console.log(`[places]   tile ${i + 1}/${list.length}: ${c.n} so far (${progress.source})`);
      if (i < list.length - 1) await sleep(1500); // be gentle with the public servers
    }

    // Every tile is in: drop places that have disappeared from OpenStreetMap, and count by type.
    await query("DELETE FROM places WHERE osm_type IN ('n','w','r') AND updated_at < $1", [progress.startedAt]); // Overture rows ('o') are kept
    await query("DELETE FROM geo_cache WHERE key LIKE 'search%'"); // old search answers are out of date
    const { rows: kinds } = await query("SELECT split_part(kind, '=', 1) AS g, count(*)::int AS n FROM places GROUP BY 1");
    const byKind = Object.fromEntries(kinds.map((k) => [k.g, k.n]));
    const total = kinds.reduce((a, k) => a + k.n, 0);
    if (total === 0) throw new Error('Overpass returned no places');
    await query('UPDATE place_syncs SET finished_at = now(), ok = true, total = $2, by_kind = $3, source = $4 WHERE id = $1',
      [run.id, total, JSON.stringify(byKind), progress.source]);
    const top = Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`[places] ✔ ${total} named places within ${radius} km of Yellapur saved. By type: ${top}`);
    progress = null;
    retryDelay = 5 * 60_000;
    return { ok: true, total, byKind };
  } catch (e) {
    await query('UPDATE place_syncs SET finished_at = now(), ok = false, error = $2 WHERE id = $1', [run.id, String(e.message).slice(0, 500)]);
    console.warn(`[places] ✖ tile failed (${progress.done.size}/${list.length} saved): ${e.message}. Trying the rest again in ${Math.round(retryDelay / 60000)} min.`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => syncPlaces({ reason: 'retry' }).catch(() => {}), retryDelay);
    retryTimer.unref?.();
    retryDelay = Math.min(retryDelay * 2, 60 * 60_000);
    return { ok: false, error: e.message };
  }
}

/** At start-up: download if there is no good copy from the last 7 days. Runs in the background. */
export async function ensurePlaces() {
  if (!config.placesAutoSync) return;
  const { rows } = await query("SELECT 1 FROM place_syncs WHERE ok AND finished_at > now() - interval '7 days' LIMIT 1");
  if (!rows[0]) syncPlaces({ reason: 'start-up' }).catch(() => {});
  clearInterval(weekly);
  weekly = setInterval(() => syncPlaces({ reason: 'weekly' }).catch(() => {}), 7 * 86400_000);
  weekly.unref?.();
}

export function stopPlaceSync() { clearTimeout(retryTimer); clearInterval(weekly); }

export async function placeStats() {
  const [{ rows: [c] }, { rows: [last] }, { rows: [lastOk] }, { rows: kinds }] = await Promise.all([
    query('SELECT count(*)::int AS n FROM places'),
    query('SELECT started_at, finished_at, ok, total, error, source FROM place_syncs ORDER BY id DESC LIMIT 1'),
    query('SELECT finished_at, total, by_kind, radius_km, source FROM place_syncs WHERE ok ORDER BY id DESC LIMIT 1'),
    query("SELECT split_part(kind, '=', 1) AS g, count(*)::int AS n FROM places GROUP BY 1"),
  ]);
  return { total: c.n, by_kind: Object.fromEntries(kinds.map((k) => [k.g, k.n])), radius_km: config.placesRadiusKm, running: !!running, last: last || null, last_ok: lastOk || null };
}

/** Distance in km, done in SQL (fine at town scale). */
const DIST = (latP, lngP) => `sqrt(power((lat - ${latP}) * 110.6, 2) + power((lng - ${lngP}) * 111.32 * cos(radians(${latP})), 2))`;

/** Places whose name contains the words typed, best match and nearest first. */
export async function searchLocal(term, near, limit = 25, withinKm = 1e9) {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const phrase = words.join(' ').replace(/[%_\\]/g, (m) => '\\' + m);
  const params = [near.lat, near.lng, phrase + '%', limit, '% ' + phrase + '%', '%| ' + phrase + '%', withinKm];
  const conds = words.map((w, i) => { params.push(`%${w.replace(/[%_\\]/g, (m) => '\\' + m)}%`); return `name_search LIKE $${i + 8}`; });
  const { rows } = await query(
    `SELECT name, kind, address, lat, lng, ${DIST('$1::float8', '$2::float8')} AS km
       FROM places WHERE ${conds.join(' AND ')} AND ${DIST('$1::float8', '$2::float8')} <= $7
      ORDER BY (name_search LIKE $3 OR name_search LIKE $5 OR name_search LIKE $6) DESC, km ASC LIMIT $4`, params);
  return rows.map((r) => ({ name: r.name, address: [r.name, r.address, placeArea(r)].filter(Boolean).join(', '), lat: r.lat, lng: r.lng, kind: r.kind, distance_km: round(r.km, 2), source: 'osm' }));
}

const placeArea = (r) => (haversineKm(config.center, r) < 3 ? 'Yellapur' : '');

/** The places list shown before typing: nearest first. */
export async function nearbyPlaces(near, limit = 400) {
  const { rows } = await query(
    `SELECT name, kind, address, lat, lng, ${DIST('$1::float8', '$2::float8')} AS km FROM places
      WHERE kind NOT LIKE 'highway=%' AND kind NOT LIKE 'boundary=%' AND kind NOT LIKE 'waterway=%' AND kind NOT LIKE 'natural=%'
      ORDER BY km ASC LIMIT $3`, [near.lat, near.lng, limit]);
  return rows.map((r) => ({ name: r.name, address: [r.name, r.address, placeArea(r)].filter(Boolean).join(', '), lat: r.lat, lng: r.lng, kind: r.kind, distance_km: round(r.km, 2), source: 'osm' }));
}
