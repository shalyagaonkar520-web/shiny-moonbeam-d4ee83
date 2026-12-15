// Add shops, businesses, schools, banks, temples, hotels ... from Overture Maps (open data from
// Meta, Microsoft, Foursquare and others; licences CDLA-Permissive-2.0 / Apache-2.0 / CC0).
// These are the small places that are missing from OpenStreetMap.
//
//   1. Make the CSV (needs Python + `pip install duckdb`, reads only the Yellapur part of the data):
//        python scripts/overture_places.py 2026-11-18.0 overture.csv
//   2. Import it:
//        node src/import-overture-cli.js overture.csv [--radius 20]
//
// Rows are stored with osm_type 'o' and never touch the OpenStreetMap rows (n/w/r).
// A place is skipped when OpenStreetMap already has the same name close by, when the same name sits
// far away in OpenStreetMap (a misplaced pin), when it names another city, or when its confidence is very low.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from './config.js';
import { initPool, query, migrate, getPool } from './db.js';
import { haversineKm, round } from './util.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const radius = Number(opt('--radius', config.placesRadiusKm));
const minConfidence = Number(opt('--min-confidence', 0.2));
if (!file || !fs.existsSync(file)) {
  console.error('Usage: node src/import-overture-cli.js <overture.csv> [--radius 20] [--min-confidence 0.2]');
  process.exit(2);
}

function parseCsv(text) {
  const out = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  const [head, ...rest] = out.filter((r) => r.length > 1);
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const OTHER_CITIES = /\b(tumkur|tumakuru|bangalore|bengaluru|hubli|hubballi|dharwad|belgaum|belagavi|mumbai|pune|mysore|mysuru|mangalore|mangaluru|goa|chennai|hyderabad|delhi)\b/i;
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9ಀ-೿]+/g, ' ').trim();
const C = config.center;

const raw = parseCsv(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
console.log(`[overture] ${raw.length} rows in ${file}`);

if (process.env.DATABASE_URL) initPool(process.env.DATABASE_URL);
let devDb = null;
try { await query('SELECT 1'); }
catch {
  const { startDevDb } = await import('./devdb.js');
  devDb = await startDevDb();
  await getPool().end();
  initPool(devDb.url);
}
await migrate();

const { rows: osm } = await query("SELECT name, name_search, lat, lng FROM places WHERE osm_type IN ('n','w','r')");
const osmByName = new Map();
for (const p of osm) for (const n of String(p.name_search).split(' | ')) {
  const k = norm(n); if (!k) continue;
  if (!osmByName.has(k)) osmByName.set(k, []);
  osmByName.get(k).push(p);
}

const skipped = { far: 0, low: 0, city: 0, dup: 0, misplaced: 0, noname: 0 };
const list = [];
const seen = new Set();
for (const r of raw) {
  const name = (r.name || '').trim();
  const lat = Number(r.lat), lng = Number(r.lng);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) { skipped.noname++; continue; }
  if (haversineKm(C, { lat, lng }) > radius) { skipped.far++; continue; }
  if (Number(r.confidence || 0) < minConfidence) { skipped.low++; continue; }
  if (OTHER_CITIES.test(name)) { skipped.city++; continue; }
  const same = osmByName.get(norm(name)) || [];
  if (same.some((p) => haversineKm(p, { lat, lng }) < 0.5)) { skipped.dup++; continue; }
  if (same.length && same.every((p) => haversineKm(p, { lat, lng }) > 2)) { skipped.misplaced++; continue; }
  const key = norm(name) + '|' + lat.toFixed(3) + ',' + lng.toFixed(3);
  if (seen.has(key)) { skipped.dup++; continue; }
  seen.add(key);
  // Stable numeric id from the Overture id.
  const id = BigInt('0x' + crypto.createHash('sha1').update(r.id).digest('hex').slice(0, 15)).toString();
  const cat = (r.category || r.basic_category || 'place').trim();
  const addr = (r.address || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  list.push({
    osm_type: 'o', osm_id: id, name, name_search: norm(name) === name.toLowerCase() ? name.toLowerCase() : `${name.toLowerCase()} | ${norm(name)}`,
    kind: `business=${cat}`, address: addr, lat: round(lat, 7), lng: round(lng, 7),
  });
}
console.log(`[overture] keeping ${list.length}; skipped`, skipped);

const importStart = new Date();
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
await query("DELETE FROM places WHERE osm_type = 'o' AND updated_at < $1", [importStart]);
await query("DELETE FROM geo_cache WHERE key LIKE 'search%'");
const { rows: [t] } = await query('SELECT count(*)::int AS n FROM places');
console.log(`[overture] ✔ saved ${list.length} places. Total searchable places now: ${t.n}`);
await getPool().end();
if (devDb) await devDb.stop();
