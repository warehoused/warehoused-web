// Starts the API, the simulator and this app from sibling folders.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(web, '..');
const api = join(root, 'warehoused-api'), simulator = join(root, 'warehoused-simulator');
for (const dir of [api, simulator]) {
  if (!existsSync(join(dir, 'node_modules'))) {
    console.error(`${dir} is missing or not installed. Clone it next to warehoused-web and run "pnpm install" in it.`);
    process.exit(1);
  }
}
const API_PORT = process.env.API_PORT ?? '4000', WEB_PORT = process.env.WEB_PORT ?? '5180';
const data = resolve(process.env.DATA_DIR ?? join(api, '.data')), credentials = join(data, 'demo-credentials.json');
if (process.argv.includes('--fresh')) rmSync(data, { recursive: true, force: true });

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill('SIGTERM');
  setTimeout(() => process.exit(code), 800);
}
function start(name, cwd, script, args, env) {
  const child = spawn(process.execPath, [join(cwd, 'node_modules', script), ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const print = (chunk) => { for (const line of String(chunk).split('\n')) if (line.trim() && !line.includes('"method"')) console.log(`${name.padEnd(9)} ${line}`); };
  child.stdout.on('data', print);
  child.stderr.on('data', print);
  child.on('exit', (code) => { if (!stopping) { console.error(`${name} stopped unexpectedly (${code})`); stop(1); } });
  children.push(child);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

const url = `http://127.0.0.1:${API_PORT}`;
const tsx = join('tsx', 'dist', 'cli.mjs');
start('api', api, tsx, ['src/main.ts'], { PORT: API_PORT, DATA_DIR: data, DEMO_MODE: 'true', DEMO_PUBLIC_ACCOUNTS: 'true', WEB_ORIGINS: `http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}` });
for (let i = 0; ; i++) {
  if (await fetch(`${url}/health/ready`).then((r) => r.ok, () => false)) break;
  if (i > 240 || stopping) { console.error('The API did not start'); stop(1); break; }
  await new Promise((r) => setTimeout(r, 500));
}
start('simulator', simulator, tsx, ['src/main.ts'], { API_URL: url, CREDENTIALS_FILE: credentials });
start('web', web, join('vite', 'bin', 'vite.js'), process.env.WEB_MODE ? ['--mode', process.env.WEB_MODE] : [], { API_URL: url, WEB_PORT });
if (!stopping) {
  const { users } = JSON.parse(readFileSync(credentials, 'utf8'));
  console.log(`\nOpen http://localhost:${WEB_PORT} and sign in:`);
  for (const u of users) console.log(`  ${u.role.padEnd(9)} ${u.email.padEnd(30)} ${u.password}`);
  console.log('Press Ctrl+C to stop.\n');
}
