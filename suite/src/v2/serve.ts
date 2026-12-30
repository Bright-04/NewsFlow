/** Starts v2 on this computer with an empty database. Playwright stops it after the last test. */
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { REPO, V2_STATE, V2_URL } from '../target.ts';

const wrangler = createRequire(`${REPO}package.json`).resolve('wrangler');
const cli = wrangler.replace(/wrangler-dist[\\/].*$/, 'bin/wrangler.js');
const options = { cwd: REPO, stdio: 'inherit', env: { ...process.env, CI: '1' } } as const;
const shared = ['--env', 'test', '--persist-to', V2_STATE];

rmSync(V2_STATE, { recursive: true, force: true });
const migrated = spawnSync(
  process.execPath,
  [cli, 'd1', 'migrations', 'apply', 'DB', '--local', ...shared],
  options,
);
if (migrated.status !== 0) process.exit(1);

const { hostname, port } = new URL(V2_URL);
const server = spawn(
  process.execPath,
  [cli, 'dev', '--ip', hostname, '--port', port, '--inspector-port', '0', ...shared],
  options,
);
server.on('exit', (code) => process.exit(code ?? 1));
