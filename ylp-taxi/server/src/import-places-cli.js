// Import every OpenStreetMap place around Yellapur from a downloaded .osm.pbf file
// (for example Geofabrik's southern-zone-latest.osm.pbf). Works without the busy Overpass servers.
//
//   node src/import-places-cli.js <file.osm.pbf> [--radius 20] [--csv places.csv]
//
// Keeps, within the radius:
//   - everything that has a name (villages, roads, shops, temples, schools, rivers, ...)
//   - useful points without a name, labelled by type ("Bus stop", "ATM", "Temple", ...)
//   - buildings and points with a house number ("12, Main Road")
import fs from 'node:fs';
import { Writable } from 'node:stream';
import { createRequire } from 'node:module';
import { config } from './config.js';
import { initPool, query, migrate, getPool } from './db.js';
import { haversineKm, round } from './util.js';
import { kindOf } from './places.js';

const require = createRequire(import.meta.url);
const osmParser = require('osm-pbf-parser');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const radius = Number(opt('--radius', config.placesRadiusKm));
const csvOut = opt('--csv', null);
if (!file || !fs.existsSync(file)) {
  console.error('Usage: node src/import-places-cli.js <file.osm.pbf> [--radius 20] [--csv places.csv]');
  process.exit(2);
}

const C = config.center;
const dLat = (radius + 2) / 110.6, dLng = (radius + 2) / (111.32 * Math.cos((C.lat * Math.PI) / 180));
const box = { s: C.lat - dLat, n: C.lat + dLat, w: C.lng - dLng, e: C.lng + dLng };
const inBox = (lat, lng) => lat >= box.s && lat <= box.n && lng >= box.w && lng <= box.e;
const inRadius = (lat, lng) => haversineKm(C, { lat, lng }) <= radius;

// Points worth offering even without a name.
const USEFUL = ['amenity', 'shop', 'tourism', 'healthcare', 'office', 'leisure', 'public_transport', 'railway', 'historic', 'craft', 'emergency', 'man_made'];
const SKIP_UNNAMED = new Set(['bench', 'waste_basket', 'parking_space', 'vending_machine', 'bicycle_parking', 'grit_bin', 'waste_disposal',
  'recycling', 'drinking_water', 'toilets', 'shelter', 'clock', 'post_box', 'telephone', 'water_point', 'street_lamp',
  'utility_pole', 'pole', 'tower', 'mast', 'pipeline', 'manhole', 'survey_point', 'flagpole', 'cutline', 'embankment', 'yes']);
const pretty = (v) => v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const RELIGION = { hindu: 'Temple', muslim: 'Mosque', christian: 'Church', jain: 'Jain temple', buddhist: 'Buddhist temple', sikh: 'Gurudwara' };

function describe(t) {
  if (t.name) return { name: t['name:en'] && /[^\x00-\x7f]/.test(t.name) ? `${t['name:en']} (${t.name})` : t.name, named: true };
  if (t['addr:housenumber'] && (t['addr:street'] || t['addr:place'])) {
    return { name: `${t['addr:housenumber']}, ${t['addr:street'] || t['addr:place']}`, named: false, kindHint: 'address' };
  }
  for (const k of USEFUL) {
    const v = t[k];
    if (!v || SKIP_UNNAMED.has(v)) continue;
    if (k === 'amenity' && v === 'place_of_worship') return { name: RELIGION[t.religion] || 'Place of worship', named: false };
    if (k === 'highway' ) continue;
    return { name: pretty(v), named: false };
  }
  if (t.highway === 'bus_stop') return { name: 'Bus stop', named: false };
  return null;
}

function rowFor(type, id, t, lat, lng) {
  const d = describe(t);
  if (!d) return null;
  const names = [t.name, t['name:en'], t['name:kn'], t.alt_name, t.old_name, t.short_name, t.loc_name, d.named ? null : d.name].filter(Boolean);
  const where = [t['addr:housenumber'] && d.kindHint !== 'address' ? t['addr:housenumber'] : null, t['addr:street'], t['addr:place'] || t['addr:village'] || t['addr:hamlet'], t['addr:city'] || t.is_in]
    .filter(Boolean);
  if (t.description) where.push(String(t.description).slice(0, 80));
  return {
    osm_type: type, osm_id: id, name: d.name, named: d.named,
    name_search: [...new Set(names.map((n) => String(n).toLowerCase()))].join(' | '),
    kind: d.kindHint === 'address' && !t.building ? 'addr=house' : kindOf(t),
    address: where.join(', '), lat: round(lat, 7), lng: round(lng, 7),
  };
}

const nodeXY = new Map();   // node id -> [lat, lng], only inside the box
const wayXY = new Map();    // way id -> [lat, lng] centre, for relations
const rows = new Map();     // `${type}${id}` -> row
let seen = { node: 0, way: 0, relation: 0 };
const started = Date.now();
let lastLog = 0;

function take(item) {
  seen[item.type]++;
  const t = item.tags || {};
  if (item.type === 'node') {
    if (!inBox(item.lat, item.lon)) return;
    nodeXY.set(item.id, [item.lat, item.lon]);
    if (Object.keys(t).length && inRadius(item.lat, item.lon)) {
      const r = rowFor('n', item.id, t, item.lat, item.lon);
      if (r) rows.set('n' + item.id, r);
    }
  } else if (item.type === 'way') {
    let sLat = 0, sLng = 0, n = 0;
    for (const ref of item.refs) { const p = nodeXY.get(ref); if (p) { sLat += p[0]; sLng += p[1]; n++; } }
    if (!n) return;
    const lat = sLat / n, lng = sLng / n;
    wayXY.set(item.id, [lat, lng]);
    if (Object.keys(t).length && inRadius(lat, lng)) {
      const r = rowFor('w', item.id, t, lat, lng);
      if (r) rows.set('w' + item.id, r);
    }
  } else if (item.type === 'relation') {
    if (!t.name || /^(route|route_master|network|superroute)$/.test(t.type || '')) return;
    let sLat = 0, sLng = 0, n = 0;
    for (const m of item.members || []) {
      const p = m.type === 'way' ? wayXY.get(m.id ?? m.ref) : m.type === 'node' ? nodeXY.get(m.id ?? m.ref) : null;
      if (p) { sLat += p[0]; sLng += p[1]; n++; }
    }
    if (!n) return;
    const lat = sLat / n, lng = sLng / n;
    if (inRadius(lat, lng)) {
      const r = rowFor('r', item.id, t, lat, lng);
      if (r) rows.set('r' + item.id, r);
    }
  }
}

console.log(`[import] reading ${file} (${(fs.statSync(file).size / 1e6).toFixed(0)} MB), keeping everything within ${radius} km of Yellapur…`);
await new Promise((resolve, reject) => {
  const sink = new Writable({
    objectMode: true,
    write(items, _enc, cb) {
      for (const it of items) take(it);
      if (Date.now() - lastLog > 15000) {
        lastLog = Date.now();
        console.log(`[import]   ${((Date.now() - started) / 1000).toFixed(0)} s: read ${seen.node.toLocaleString()} nodes, ${seen.way.toLocaleString()} ways, ${seen.relation.toLocaleString()} relations; ${rows.size.toLocaleString()} places kept`);
      }
      cb();
    },
  });
  fs.createReadStream(file).on('error', reject).pipe(osmParser()).on('error', reject).pipe(sink).on('finish', resolve).on('error', reject);
});

const list = [...rows.values()];
const byGroup = {};
let named = 0;
for (const r of list) { const g = r.kind.split('=')[0]; byGroup[g] = (byGroup[g] || 0) + 1; if (r.named) named++; }
console.log(`[import] done in ${((Date.now() - started) / 1000).toFixed(0)} s: ${list.length.toLocaleString()} places within ${radius} km (${named.toLocaleString()} with a name, ${(list.length - named).toLocaleString()} labelled by type or house number).`);
console.log('[import] by type: ' + Object.entries(byGroup).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));

if (csvOut) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['name,type,address,lat,lng,distance_km,osm'];
  for (const r of list.sort((a, b) => haversineKm(C, a) - haversineKm(C, b))) {
    lines.push([esc(r.name), esc(r.kind), esc(r.address), r.lat, r.lng, round(haversineKm(C, r), 2), `${r.osm_type}${r.osm_id}`].join(','));
  }
  fs.writeFileSync(csvOut, '﻿' + lines.join('\n'));
  console.log(`[import] list written to ${csvOut}`);
}

// Save to the database the taxi server uses.
let devDb = null;
let url = process.env.DATABASE_URL;
if (!url) {
  // The dev server's local database. If the dev server is running it is already up on this port.
  url = 'postgres://ylp:ylp@localhost:54329/ylp';
}
initPool(url);
try { await query('SELECT 1'); }
catch {
  const { startDevDb } = await import('./devdb.js');
  devDb = await startDevDb();
  await getPool().end();
  initPool(devDb.url);
}
await migrate();
const importStart = new Date();
const { rows: [run] } = await query('INSERT INTO place_syncs (radius_km, source) VALUES ($1, $2) RETURNING id', [radius, 'file: ' + file.split(/[\\/]/).pop()]);
for (let i = 0; i < list.length; i += 500) {
  const chunk = list.slice(i, i + 500);
  const vals = [], params = [];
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
await query("DELETE FROM places WHERE osm_type IN ('n','w','r') AND updated_at < $1", [importStart]); // Overture rows ('o') are kept
await query("DELETE FROM geo_cache WHERE key LIKE 'search%'"); // old search answers are out of date
await query('UPDATE place_syncs SET finished_at = now(), ok = true, total = $2, by_kind = $3 WHERE id = $1', [run.id, list.length, JSON.stringify(byGroup)]);
console.log(`[import] ✔ saved ${list.length.toLocaleString()} places to the database. Search uses them straight away.`);
await getPool().end();
if (devDb) await devDb.stop();
