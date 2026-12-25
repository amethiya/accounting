// Starts a private copy of the whole app for the tests: a fresh database with the demo data, the API, both portals,
// the website and the document reader. Playwright runs this by itself before the tests and stops it afterwards.
// Run it alone with `npm run app` to click around in the test copy.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';

import { ADMIN_URL, API_URL, DATABASE, OWN_SERVERS, PHONE_URL, PORTS, POSTGRES_URL, READY_URL, REDIS_URL, REPO_DIR, SITE_URL, TESTS_DIR, WEB_URL, WORK_DIR } from './settings.mjs';

const windows = process.platform === 'win32';
const api = join(REPO_DIR, 'Backend', 'api');
const parser = join(REPO_DIR, 'Backend', 'parser');
const running = [];
let stopping = false;

const say = (text) => console.log(`[test app] ${text}`);

function databaseUrl(user) {
  const url = new URL(POSTGRES_URL);
  url.pathname = `/${DATABASE}`;
  if (user) [url.username, url.password] = [user, user];
  return url.href;
}

// Real environment variables win over the .env file, so your own .env is never used here.
const env = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: String(PORTS.api),
  API_LOG_LEVEL: 'error',
  DATABASE_URL: databaseUrl('books_app'),
  DATABASE_MIGRATION_URL: databaseUrl(),
  REDIS_URL,
  JWT_SECRET: 'automation-tests-only',
  JWT_REFRESH_SECRET: 'automation-tests-only-too',
  FILE_STORAGE_PATH: join(WORK_DIR, 'storage'),
  PARSER_SERVICE_URL: `http://localhost:${PORTS.parser}`,
  DEFAULT_BRAND: 'default',
  MAIL_FROM: 'no-reply@example.com',
  WEB_APP_URL: WEB_URL,
  PLATFORM_BASE_DOMAIN: 'localhost',
  API_PUBLIC_URL: `http://localhost:${PORTS.api}`,
  PAYMENT_GATEWAY: 'mock',
  RATE_LIMIT_MAX: '100000',
  OCR_ENGINE: 'paddle',
  LOG_LEVEL: 'WARNING',
  VITE_API_URL: API_URL,
  VITE_SITE_URL: SITE_URL,
  VITE_WEB_APP_URL: WEB_URL,
  // Hindi is finished but hidden from customers for now. The test copy shows it, so it can be tested.
  VITE_ENABLE_LOCALE_HI: 'true',
};

function log(name) {
  mkdirSync(join(WORK_DIR, 'logs'), { recursive: true });
  return join(WORK_DIR, 'logs', `${name}.txt`);
}

/** Runs one step to its end and keeps what it printed. A failed step stops everything with its last lines. */
function step(name, command, args, cwd, extra = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: { ...env, ...extra }, windowsHide: true });
    let output = '';
    child.stdout.on('data', (part) => (output += part));
    child.stderr.on('data', (part) => (output += part));
    child.on('error', (error) => reject(new Error(`${name}: could not run "${command}" (${error.message})`)));
    child.on('close', (code) => {
      writeFileSync(log(name), output);
      if (code === 0) resolve(output);
      else reject(new Error(`${name} failed. The last lines were:\n${output.trim().split('\n').slice(-25).join('\n')}\n(full text: ${log(name)})`));
    });
  });
}

/** Starts one part of the app and leaves it running. */
function serve(name, command, args, cwd, extra = {}) {
  const child = spawn(command, args, { cwd, env: { ...env, ...extra }, windowsHide: true, detached: !windows });
  let output = '';
  const keep = (part) => {
    output = (output + part).slice(-200_000);
    writeFileSync(log(name), output);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  child.on('error', (error) => keep(String(error)));
  child.on('exit', (code) => {
    if (stopping) return;
    say(`${name} stopped by itself (code ${code}). Its last lines:\n${output.trim().split('\n').slice(-25).join('\n')}`);
    if (name !== 'document-reader') void stop(1);
  });
  running.push(child);
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of running) {
    if (child.exitCode !== null || !child.pid) continue;
    try {
      if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else process.kill(-child.pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  if (!OWN_SERVERS) spawnSync('docker', ['compose', 'down', '--volumes', '--timeout', '2'], { cwd: TESTS_DIR });
  process.exit(code);
}

function newestChange(path) {
  if (!existsSync(path)) return 0;
  const info = statSync(path);
  if (!info.isDirectory()) return info.mtimeMs;
  return Math.max(0, ...readdirSync(path).filter((name) => !['node_modules', 'dist', 'dist-ssr', '.expo', 'android', 'ios', 'tests'].includes(name) && !name.endsWith('.tsbuildinfo')).map((name) => newestChange(join(path, name))));
}

/** Builds one front end, only when its code changed since the last build. */
async function build(name, folder) {
  const root = join(REPO_DIR, 'Frontend', folder);
  const target = join(WORK_DIR, name);
  const stamp = join(WORK_DIR, `${name}.stamp`);
  const change = String(Math.max(newestChange(root), newestChange(join(REPO_DIR, 'packages')), name === 'site' ? newestChange(join(REPO_DIR, 'Frontend', 'web', 'src', 'app', 'theme')) : 0));
  if (existsSync(join(target, 'index.html')) && existsSync(stamp) && readFileSync(stamp, 'utf8') === change) return say(`${name}: nothing changed, using the last build`);
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  await step(`build-${name}`, process.execPath, [vite, 'build', '--outDir', target, '--emptyOutDir'], root, { NODE_ENV: 'production' });
  writeFileSync(stamp, change);
  say(`${name}: built`);
}

/** Builds the phone app the way a browser can open it, only when its code changed. It has its own packages, so it may not be installed. */
async function buildPhone() {
  const root = join(REPO_DIR, 'Frontend', 'mobile');
  const expo = join(root, 'node_modules', 'expo', 'bin', 'cli');
  if (!existsSync(expo)) return say('phone app: not installed, so its tests will be skipped (see README.md)');
  const target = join(WORK_DIR, 'phone');
  const stamp = join(WORK_DIR, 'phone.stamp');
  const change = String(Math.max(newestChange(root), newestChange(join(REPO_DIR, 'packages'))));
  if (existsSync(join(target, 'index.html')) && existsSync(stamp) && readFileSync(stamp, 'utf8') === change) return say('phone: nothing changed, using the last build');
  await step('build-phone', process.execPath, [expo, 'export', '--platform', 'web', '--output-dir', target], root, { NODE_ENV: 'production', CI: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_API_URL: API_URL });
  writeFileSync(stamp, change);
  say('phone: built');
}

async function freshDatabase() {
  const { default: pg } = await import(createRequire(join(api, 'package.json')).resolve('pg').replace(/^([A-Za-z]:)/, 'file:///$1'));
  const client = new pg.Client({ connectionString: POSTGRES_URL });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
  await client.query(`CREATE DATABASE ${DATABASE}`);
  await client.end();
  const { Redis } = createRequire(join(api, 'package.json'))('ioredis');
  const redis = new Redis(REDIS_URL);
  await redis.flushdb();
  await redis.quit();
  const tsx = join(api, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  await step('database-tables', process.execPath, [tsx, 'src/db/migrate.ts'], api);
  await step('database-demo-data', process.execPath, [tsx, 'src/db/seeds/index.ts'], api);

  // A second platform admin, used only to prepare data. One login can be signed in at one place at a time, so sharing
  // the demo one would sign the browser out in the middle of a test.
  const own = new pg.Client({ connectionString: databaseUrl() });
  await own.connect();
  await own.query(`
    WITH source AS (SELECT * FROM users WHERE email ILIKE 'demo-super-admin@%'),
         made AS (INSERT INTO users (email, full_name, password_hash, status)
                  SELECT 'autotest-setup' || n || '@example.com', 'Automation Setup', password_hash, status FROM source, generate_series(0, 15) n RETURNING id)
    INSERT INTO user_role_assignments (user_id, role_id, scope_type, scope_id)
    SELECT made.id, a.role_id, a.scope_type, a.scope_id FROM made, user_role_assignments a JOIN source ON source.id = a.user_id`);
  // People who own the companies the tests make. They start with no company.
  await own.query(`
    INSERT INTO users (email, full_name, password_hash, status)
    SELECT 'autotest-owner' || n || '@example.com', 'Asha Owner', u.password_hash, u.status FROM users u, generate_series(0, 23) n WHERE u.email ILIKE 'demo-super-admin@%'`);
  // People for each worker of the phone tests, who also start with no company. The partner stays in every firm made there,
  // since a firm must keep one person who can manage it when the others leave.
  await own.query(`
    INSERT INTO users (email, full_name, password_hash, status)
    SELECT 'autotest-phone-' || lower(w.name) || n || '@example.com', w.name || ' Phone', u.password_hash, u.status
      FROM users u, generate_series(0, 15) n, (VALUES ('Accountant'), ('Customer'), ('Clerk'), ('Partner')) w(name) WHERE u.email ILIKE 'demo-super-admin@%'`);
  await own.end();
  say('database: ready with the demo data');
}

function startReader() {
  const python = windows ? join(parser, '.venv', 'Scripts', 'python.exe') : join(parser, '.venv', 'bin', 'python');
  if (!existsSync(python)) return say('document reader: not installed, so the tests that upload statements will be skipped (see README.md)');
  serve('document-reader', python, ['-m', 'uvicorn', 'app.main:app', '--port', String(PORTS.parser)], parser, { PYTHONDONTWRITEBYTECODE: '1' });
}

/** The server draws invoices as PDF files with its own browser. It is downloaded once and then kept. */
async function pdfBrowser() {
  const { chromium } = createRequire(join(api, 'package.json'))('playwright');
  const ready = await chromium.launch().then((browser) => browser.close().then(() => true), () => false);
  if (ready) return;
  say('downloading the browser that makes PDF files (only once)...');
  await step('pdf-browser', process.execPath, [join(api, 'node_modules', 'playwright', 'cli.js'), 'install', 'chromium'], api).catch((error) => say(`PDF files will not work in this run: ${error.message}`));
}

async function waitFor(name, url, seconds) {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const ok = await fetch(url).then((r) => r.ok, () => false);
    if (ok) return;
    if (Date.now() > until) throw new Error(`${name} did not start in ${seconds} seconds. See ${log(name)}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

async function main() {
  process.on('SIGINT', () => void stop(0));
  process.on('SIGTERM', () => void stop(0));
  mkdirSync(WORK_DIR, { recursive: true });
  rmSync(join(WORK_DIR, 'storage'), { recursive: true, force: true });
  mkdirSync(join(WORK_DIR, 'storage'), { recursive: true });

  if (!OWN_SERVERS) {
    say('starting the test database (needs Docker Desktop to be open)...');
    await step('docker', 'docker', ['compose', 'up', '--detach', '--wait'], TESTS_DIR);
  }
  say('preparing the test database and building the screens. The first run takes a few minutes...');
  startReader();
  await Promise.all([freshDatabase(), pdfBrowser(), build('web', 'web'), build('admin', 'admin'), build('site', 'site'), buildPhone()]);

  const tsx = join(api, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  serve('api', process.execPath, [tsx, 'src/main.ts'], api, { PATH: `${join(api, 'node_modules', '.bin')}${delimiter}${process.env.PATH ?? ''}` });
  for (const name of ['web', 'admin', 'site']) {
    const root = join(REPO_DIR, 'Frontend', name);
    serve(name, process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--outDir', join(WORK_DIR, name), '--port', String(PORTS[name]), '--strictPort'], root);
  }
  const hasPhone = existsSync(join(WORK_DIR, 'phone', 'index.html'));
  if (hasPhone) {
    const vite = join(REPO_DIR, 'Frontend', 'web', 'node_modules', 'vite', 'bin', 'vite.js');
    serve('phone', process.execPath, [vite, 'preview', '--outDir', join(WORK_DIR, 'phone'), '--port', String(PORTS.phone), '--strictPort'], WORK_DIR);
  }
  await Promise.all([...(hasPhone ? [waitFor('phone', PHONE_URL, 60)] : []), waitFor('api', `${API_URL}/health`, 90), waitFor('web', WEB_URL, 60), waitFor('admin', ADMIN_URL, 60), waitFor('site', SITE_URL, 60)]);

  createServer((_request, response) => response.end('ready')).listen(Number(new URL(READY_URL).port));
  say(`ready. App ${WEB_URL}, admin portal ${ADMIN_URL}, website ${SITE_URL}${hasPhone ? `, phone app ${PHONE_URL}` : ''}`);
}

main().catch((error) => {
  console.error(`\n[test app] ${error.message}\n`);
  void stop(1);
});
