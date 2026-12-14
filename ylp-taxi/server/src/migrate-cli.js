import { config } from './config.js';
import { initPool, migrate, getPool } from './db.js';
if (!config.databaseUrl) { console.error('DATABASE_URL is not set'); process.exit(1); }
initPool(config.databaseUrl);
console.log('applied:', await migrate());
await getPool().end();
