import { config } from './config.js';
import { initPool, migrate, getPool } from './db.js';
import { seedBootstrap } from './seed.js';
if (!config.databaseUrl) { console.error('DATABASE_URL is not set'); process.exit(1); }
initPool(config.databaseUrl);
await migrate();
const made = await seedBootstrap();
console.log(made.length ? `created: ${made.join(', ')} (must change password at first login)` : 'nothing to create (accounts exist or BOOTSTRAP_* not set)');
await getPool().end();
