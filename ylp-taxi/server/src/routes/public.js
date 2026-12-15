import express from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError, wrap } from '../util.js';
import { currentFareSettings } from '../fare.js';
import { searchPlaces, reverseGeocode, townPlaces, townInfo, inServiceArea } from '../geo.js';
import { quote } from '../rides.js';
import { publicArea } from '../area.js';

export const publicRouter = express.Router();

const geoLimit = rateLimit({ windowMs: 60_000, limit: config.geoRatePerMin, standardHeaders: true, legacyHeaders: false });
const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

publicRouter.get('/config', wrap(async (_req, res) => {
  const f = await currentFareSettings();
  res.json({
    brand: config.brand,
    testMode: config.testMode,
    center: config.center,
    serviceArea: publicArea(),
    tileUrl: config.tileUrl,
    fare: { base_fare: f.base_fare, min_fare: f.min_fare, per_km: f.per_km, waiting_per_min: f.waiting_per_min, free_wait_minutes: f.free_wait_minutes, additional_charge: f.additional_charge, additional_label: f.additional_label },
  });
}));

publicRouter.get('/places/search', geoLimit, wrap(async (req, res) => {
  const q = String(req.query.q || '');
  try { res.json({ places: await searchPlaces(q) }); }
  catch (e) { res.json({ places: [], warning: 'Place search is busy. Pick the spot on the map instead.' }); }
}));

publicRouter.get('/places/reverse', geoLimit, wrap(async (req, res) => {
  const p = point.safeParse({ lat: Number(req.query.lat), lng: Number(req.query.lng) });
  if (!p.success) throw new HttpError(400, 'Bad location.');
  res.json(await reverseGeocode(p.data.lat, p.data.lng));
}));

// Every named place OpenStreetMap has inside the Yellapur boundary.
publicRouter.get('/places/all', rateLimit({ windowMs: 60_000, limit: 10 }), wrap(async (_req, res) => {
  try {
    const [places, town] = await Promise.all([townPlaces(), townInfo()]);
    res.json({ places, source: 'OpenStreetMap (Overpass)', town: town.name });
  } catch (e) {
    console.warn('[geo] place list failed:', e.message);
    res.json({ places: [], warning: 'The list of places could not be loaded right now. You can still search or pick on the map.' });
  }
}));

const quoteBody = z.object({ pickup: point, drop: point });
publicRouter.post('/quote', geoLimit, wrap(async (req, res) => {
  const b = quoteBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Choose a pickup and a destination.');
  const q = await quote(b.data.pickup, b.data.drop);
  res.json({
    distance_km: q.route.distanceKm, duration_min: q.route.durationMin, route_source: q.route.source,
    geometry: q.route.geometry, fare: q.fare.total, fare_breakdown: q.fare.breakdown,
  });
}));

// Route line only (driver to customer, etc.). Not a fare.
publicRouter.post('/route', geoLimit, wrap(async (req, res) => {
  const b = quoteBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Bad request.');
  if (!inServiceArea(b.data.pickup) || !inServiceArea(b.data.drop)) throw new HttpError(422, 'Outside the service area.');
  const { route } = await import('../geo.js');
  const r = await route(b.data.pickup, b.data.drop);
  res.json({ distance_km: r.distanceKm, duration_min: r.durationMin, geometry: r.geometry, source: r.source });
}));

publicRouter.get('/health', wrap(async (_req, res) => {
  await query('SELECT 1');
  res.json({ ok: true });
}));
