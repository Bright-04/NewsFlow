import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Database {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export interface State {
  url: string;
  db: Database;
  /** Hours v1's clock is ahead of UTC. */
  utcOffset: number;
}

export const suiteRoot = fileURLToPath(new URL('../../', import.meta.url));
export const statePath = `${suiteRoot}.v1/state.json`;

const NOT_RUNNING = 'v1 is not running. Start it with: npm run v1:up';

export function readState(): State {
  try {
    return JSON.parse(readFileSync(statePath, 'utf8')) as State;
  } catch {
    throw new Error(NOT_RUNNING);
  }
}

/** Throws one clear message unless v1 is up and its clock is far enough from midnight. */
export async function assertRunning(now = new Date()): Promise<State> {
  const state = readState();
  const healthy = await fetch(`${state.url}/health`, { signal: AbortSignal.timeout(5000) }).then(
    (response) => response.ok,
    () => false,
  );
  if (!healthy) throw new Error(NOT_RUNNING);
  const hour = (now.getUTCHours() + state.utcOffset + 24) % 24;
  if (hour < 1 || hour > 21) {
    throw new Error('v1 has been up too long: its clock is near midnight. Run: npm run v1:up');
  }
  return state;
}
