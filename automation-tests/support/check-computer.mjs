// `npm run check`: tells in plain words what is still missing on this computer before the tests can run.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { OWN_SERVERS, REPO_DIR, TESTS_DIR } from './settings.mjs';

const windows = process.platform === 'win32';
let missing = 0;

function report(name, ok, help, optional = false) {
  console.log(`${ok ? 'OK      ' : optional ? 'OPTIONAL' : 'MISSING '}  ${name}${ok ? '' : `\n            ${help}`}`);
  if (!ok && !optional) missing += 1;
}

const major = Number(process.versions.node.split('.')[0]);
report('Node.js 22 or newer', major >= 22, `This computer has ${process.version}. Install the LTS version from https://nodejs.org`);

if (!OWN_SERVERS) {
  const docker = spawnSync('docker', ['info'], { stdio: 'ignore' });
  report('Docker Desktop is open', docker.status === 0, 'Install it from https://www.docker.com/products/docker-desktop, open it, and wait until it says it is running.');
}

const parts = ['Backend/api', 'Frontend/web', 'Frontend/admin', 'Frontend/site'];
report('The parts of the app are installed', parts.every((part) => existsSync(join(REPO_DIR, part, 'node_modules'))), 'In the main folder of the project (one level up) run: pnpm install');
report('The parts of the tests are installed', existsSync(join(TESTS_DIR, 'node_modules', '@playwright', 'test')), 'In this folder run: npm run setup');

const python = windows ? join('Scripts', 'python.exe') : join('bin', 'python');
report(
  'The document reader (for the bank statement and receipt tests)',
  existsSync(join(REPO_DIR, 'Backend', 'parser', '.venv', python)),
  'Without it, 3 tests are skipped and all others run. To add it, install uv from https://docs.astral.sh/uv, then in Backend/parser run: uv sync --extra ocr',
  true,
);

console.log(missing === 0 ? '\nReady. Start the tests with: npm test' : `\n${missing} thing(s) to fix first.`);
process.exit(missing === 0 ? 0 : 1);
