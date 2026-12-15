import http from 'node:http';
import { config } from './config.js';
import { initPool, migrate, getPool } from './db.js';
import { loadArea } from './area.js';
import { loadRules } from './rules.js';
import { loadLock } from './lock.js';
import { ensurePlaces, stopPlaceSync } from './places.js';
import { seedBootstrap } from './seed.js';
import { createApp } from './app.js';
import { initRealtime } from './realtime.js';
import { startJobs } from './jobs.js';

/** Start everything. Used by `npm start` and by the tests. */
export async function start({ port = config.port, databaseUrl = config.databaseUrl } = {}) {
  let devDb = null;
  if (!databaseUrl) {
    if (config.isProd) throw new Error('DATABASE_URL is required in production');
    console.log('[dev] DATABASE_URL not set: starting a local PostgreSQL in ylp-taxi/.pgdata');
    const { startDevDb } = await import('./devdb.js');
    devDb = await startDevDb();
    databaseUrl = devDb.url;
  }
  initPool(databaseUrl);
  const ran = await migrate();
  if (ran.length) console.log('[db] migrations applied:', ran.join(', '));
  await loadArea();
  await loadRules();
  await loadLock();
  ensurePlaces().catch((e) => console.warn('[places] could not check the place list:', e.message));
  const made = await seedBootstrap();
  if (made.length) console.log(`[seed] created ${made.join(' and ')} account(s); password must be changed at first login`);

  // Say plainly what still needs configuring.
  const warn = [];
  if (!config.telegram.token) warn.push('TELEGRAM_BOT_TOKEN not set: Telegram messages are only logged.');
  if (!config.nominatimContact) warn.push('NOMINATIM_CONTACT not set: OpenStreetMap place search may be refused.');
  if (config.routingUrl.includes('router.project-osrm.org')) warn.push('ROUTING_URL is the public OSRM demo server: fine for testing, not for production.');
  if (config.tileUrl.includes('tile.openstreetmap.org')) warn.push('TILE_URL is the OSM Foundation tile server: light use only.');
  if (config.isProd) warn.forEach((w) => console.warn('[config] ' + w));

  const app = createApp();
  const server = http.createServer(app);
  initRealtime(server);
  const stopJobs = startJobs();
  await new Promise((r) => server.listen(port, r));
  const actual = server.address().port;
  console.log(`[ylp-taxi] listening on http://localhost:${actual}  (${config.isProd ? 'production' : 'development'}${config.testMode ? ', TEST MODE' : ''})`);
  return {
    port: actual, server,
    stop: async () => {
      stopJobs();
      stopPlaceSync();
      await new Promise((r) => { server.close(r); server.closeAllConnections?.(); });
      await getPool().end();
      if (devDb) await devDb.stop();
    },
  };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const s = await start();
  const bye = async () => { await s.stop(); process.exit(0); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}
