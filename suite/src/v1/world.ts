import { hash } from 'bcryptjs';
import { createConnection, type Connection } from 'mysql2/promise';
import type { Database } from './state.ts';

const TABLES = [
  'users',
  'categories',
  'tags',
  'articles',
  'articletags',
  'comments',
  'notifications',
  'approvalhistories',
];

export const PASSWORD = 'newsflow1';

/** v1's own ids for the categories the suite uses. Finance is inside economy. */
export const CATEGORY_IDS = { economy: 2, finance: 16, sport: 3 } as const;

const PEOPLE = [
  { username: 'reader', role: 'reader' },
  { username: 'subscriber', role: 'reader', premiumUntil: '2099-01-01' },
  { username: 'lapsed', role: 'reader', premiumUntil: '2020-01-01' },
  { username: 'writer', role: 'writer' },
  { username: 'otherWriter', role: 'writer' },
  { username: 'editor', role: 'editor', manages: CATEGORY_IDS.economy },
  { username: 'otherEditor', role: 'editor', manages: CATEGORY_IDS.sport },
  { username: 'admin', role: 'admin' },
  { username: 'deactivated', role: 'reader', active: false },
];

export function connect(db: Database): Promise<Connection> {
  return createConnection({ ...db, multipleStatements: true });
}

/**
 * Copies every table once, then adds the suite's people to the copy. The copies are never written
 * again, so a reset is right even after a crash.
 */
export async function prepareWorld(db: Database): Promise<void> {
  const connection = await connect(db);
  try {
    const [ready] = await connection.query("SHOW TABLES LIKE 'seed_ready'");
    if ((ready as unknown[]).length > 0) return;
    for (const table of TABLES) {
      await connection.query(
        `DROP TABLE IF EXISTS seed_${table};
         CREATE TABLE seed_${table} LIKE ${table};
         INSERT INTO seed_${table} SELECT * FROM ${table}`,
      );
    }
    const password = await hash(PASSWORD, 4);
    for (const [index, person] of PEOPLE.entries()) {
      await connection.query('INSERT INTO seed_users SET ?', {
        user_id: 101 + index,
        username: person.username,
        full_name: person.username,
        email: `${person.username}@example.com`,
        password,
        user_role: person.role,
        is_active: person.active ?? true,
        premium: person.premiumUntil !== undefined,
        subscription_expired_date: person.premiumUntil ?? null,
        managed_category_id: person.manages ?? null,
      });
    }
    await connection.query('CREATE TABLE seed_ready (id INT)');
  } finally {
    await connection.end();
  }
}

export async function resetWorld(connection: Connection): Promise<void> {
  const copies = TABLES.map(
    (table) => `DELETE FROM ${table}; INSERT INTO ${table} SELECT * FROM seed_${table};`,
  );
  await connection.query(
    `SET FOREIGN_KEY_CHECKS = 0; ${copies.join(' ')} SET FOREIGN_KEY_CHECKS = 1`,
  );
}
