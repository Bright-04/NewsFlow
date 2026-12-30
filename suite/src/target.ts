import { fileURLToPath } from 'node:url';

export type Target = 'v1' | 'v2';

/** Which newspaper the rules run against. Only the fixtures and the configuration ask this. */
export const target: Target = process.env.NEWSROOM === 'v2' ? 'v2' : 'v1';

export const V2_URL = 'http://127.0.0.1:3920';
/** Where v2 looks for its feed while it is tested. */
export const FEED_PORT = 3921;
export const V2_STATE = fileURLToPath(new URL('../.v2/', import.meta.url));
export const REPO = fileURLToPath(new URL('../../', import.meta.url));
