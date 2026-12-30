import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { statePath, suiteRoot, type State } from './state.ts';
import { prepareWorld } from './world.ts';

const TAG = 'v1';

function run(command: string, args: string[], env: Record<string, string> = {}): void {
  const { status, error } = spawnSync(command, args, {
    cwd: suiteRoot,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (error) throw error;
  if (status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${status}`);
}

/** The whole hours ahead of UTC at which it is now about noon. */
export function offsetForNoon(now: Date): number {
  return 12 - now.getUTCHours();
}

/** Names of fixed zones have their sign reversed: Etc/GMT-7 is seven hours ahead of UTC. */
export function zoneName(offset: number): string {
  if (offset === 0) return 'Etc/UTC';
  return `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

function compose(args: string[], zone = 'Etc/UTC'): void {
  run('docker', ['compose', '-f', 'src/v1/compose.yml', ...args], { V1_TZ: zone });
}

async function up(): Promise<void> {
  const utcOffset = offsetForNoon(new Date());
  mkdirSync(`${suiteRoot}.v1`, { recursive: true });
  // MySQL has a file of the old export mounted, so it goes before the export is replaced.
  compose(['down', '--volumes']);
  rmSync(`${suiteRoot}.v1/app`, { recursive: true, force: true });
  mkdirSync(`${suiteRoot}.v1/app`);
  // Run from the top of the repository: elsewhere, git archive exports only the current folder.
  run('git', ['-C', '..', '-c', 'core.autocrlf=false', 'archive', '-o', 'suite/.v1/app.tar', TAG]);
  run('tar', ['-xf', '.v1/app.tar', '-C', '.v1/app']);
  compose(['up', '--build', '--wait'], zoneName(utcOffset));

  const state: State = {
    url: 'http://127.0.0.1:3918',
    db: {
      host: '127.0.0.1',
      port: 33118,
      user: 'root',
      password: 'newsflow',
      database: 'onlinenewspaper',
    },
    utcOffset,
  };
  await prepareWorld(state.db);
  writeFileSync(statePath, JSON.stringify(state, null, 2));
  console.log(`v1 is running at ${state.url}`);
}

function down(): void {
  compose(['down', '--volumes', '--rmi', 'local']);
  rmSync(statePath, { force: true });
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command === 'up') await up();
  else if (command === 'down') down();
  else throw new Error('Use: control.ts up | down');
}
