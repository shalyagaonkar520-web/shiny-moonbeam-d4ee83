// A real PostgreSQL for development and tests when DATABASE_URL is not set.
// Uses the embedded-postgres dev dependency; data lives in ../.pgdata.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export async function startDevDb({ port = 54329, persist = true } = {}) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = persist ? path.join(root, '.pgdata') : fs.mkdtempSync(path.join(os.tmpdir(), 'ylp-pg-'));
  const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'ylp', password: 'ylp', port, persistent: persist,
    // UTF-8 always: names, addresses and Telegram emoji must store as typed.
    initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase('ylp');
  return {
    url: `postgres://ylp:ylp@localhost:${port}/ylp`,
    stop: async () => { await pg.stop(); if (!persist) fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
