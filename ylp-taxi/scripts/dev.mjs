// Development: API server (with a local PostgreSQL if DATABASE_URL is unset) + Vite web app.
import { spawn } from 'node:child_process';
const run = (args, name) => {
  const p = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  const tag = (d) => d.toString().split('\n').filter(Boolean).forEach((l) => console.log(`[${name}] ${l}`));
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  return p;
};
const kids = [run(['run', 'dev', '-w', 'server'], 'api'), run(['run', 'dev', '-w', 'web'], 'web')];
console.log('\n  Customer: http://localhost:5180/\n  Driver:   http://localhost:5180/driver\n  Admin:    http://localhost:5180/admin\n');
const stop = () => { kids.forEach((k) => k.kill()); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
