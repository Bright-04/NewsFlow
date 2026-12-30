/** Private copies of the sample newsroom, and the sessions of the people in them. */
import type { Person } from './rules';
import { ARTICLES, PEOPLE, premiumUntil } from './sample';
import { toPerson } from './store';

/** The newspaper that everybody sees. Nobody can log in to it. */
export const PUBLIC = 'public';

const LIFETIME = 86_400_000;

const randomId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const newSession = (db: D1Database, id: string, workspace: string, person: string | null) =>
  db
    .prepare('INSERT INTO sessions (id, workspace_id, person_id) VALUES (?, ?, ?)')
    .bind(id, workspace, person);

function fill(db: D1Database, workspace: string, now: number): D1PreparedStatement[] {
  const people = PEOPLE.map((person) => ({
    ...person,
    covers: JSON.stringify(person.covers ?? []),
    until: premiumUntil(person, now),
    active: person.inactive ? 0 : 1,
  }));
  const articles = ARTICLES.map((article, index) => ({
    ...article,
    id: index + 1,
    tags: JSON.stringify(article.tags),
    premium: article.premium ? 1 : 0,
    publishAt: article.age === undefined ? null : now - article.age,
    updatedAt: now - (article.age ?? 3_600_000),
  }));
  const notes = articles.filter(({ note }) => note);
  // One value for each statement, because D1 allows a hundred at most.
  return [
    db.prepare('INSERT INTO workspaces (id, created_at) VALUES (?, ?)').bind(workspace, now),
    db
      .prepare(
        `INSERT INTO people (workspace_id, id, name, role, covers, premium_until, active)
         SELECT ?1, value ->> 'id', value ->> 'name', value ->> 'role', value ->> 'covers',
           value ->> 'until', value ->> 'active'
         FROM json_each(?2)`,
      )
      .bind(workspace, JSON.stringify(people)),
    db
      .prepare(
        `INSERT INTO articles (workspace_id, id, writer_id, title, summary, text, category, tags,
           premium, status, publish_at, updated_at)
         SELECT ?1, value ->> 'id', value ->> 'by', value ->> 'title', value ->> 'summary',
           value ->> 'text', value ->> 'category', value ->> 'tags', value ->> 'premium',
           value ->> 'status', value ->> 'publishAt', value ->> 'updatedAt'
         FROM json_each(?2)`,
      )
      .bind(workspace, JSON.stringify(articles)),
    db
      .prepare(
        `INSERT INTO history (workspace_id, article_id, person_id, action, note, at)
         SELECT ?1, value ->> 'id', 'otherEditor', 'sendBack', value ->> 'note', value ->> 'updatedAt'
         FROM json_each(?2)`,
      )
      .bind(workspace, JSON.stringify(notes)),
  ];
}

/** Makes a workspace and a first session in it. Null stands for a visitor. */
export async function openWorkspace(
  db: D1Database,
  person: string | null,
  now: number,
): Promise<string> {
  const [workspace, session] = [randomId(), randomId()];
  await db.batch([...fill(db, workspace, now), newSession(db, session, workspace, person)]);
  return session;
}

/** Lets someone else into the same workspace. */
export async function joinWorkspace(
  db: D1Database,
  workspace: string,
  person: string | null,
): Promise<string> {
  const session = randomId();
  await newSession(db, session, workspace, person).run();
  return session;
}

/** The newspaper needs its own articles before anyone has come in. Does nothing the second time. */
export async function ensurePublic(db: D1Database, now: number): Promise<void> {
  const found = await db.prepare('SELECT 1 FROM workspaces WHERE id = ?').bind(PUBLIC).first();
  if (!found) await db.batch(fill(db, PUBLIC, now));
}

export interface Session {
  workspace: string;
  person: Person | null;
}

/**
 * Null when the session is unknown or its workspace too old. The person is read every time, so
 * switching an account off takes effect at once.
 */
export async function findSession(
  db: D1Database,
  id: string,
  now: number,
): Promise<Session | null> {
  const row = await db
    .prepare(
      `SELECT s.workspace_id, p.* FROM sessions s
       JOIN workspaces w ON w.id = s.workspace_id
       LEFT JOIN people p ON p.workspace_id = s.workspace_id AND p.id = s.person_id AND p.active = 1
       WHERE s.id = ? AND w.created_at > ?`,
    )
    .bind(id, now - LIFETIME)
    .raw<(string | number | null)[]>();
  const [found] = row;
  if (!found) return null;
  const [workspace, , personId, name, role, covers, until, asked, active] = found;
  return {
    workspace: workspace as string,
    person:
      personId === null
        ? null
        : toPerson({
            id: personId,
            name,
            role,
            covers,
            premium_until: until,
            asked_at: asked,
            active,
          } as Parameters<typeof toPerson>[0]),
  };
}

/** Deletes workspaces older than a day. A few at a time, to stay within the free plan. */
export async function deleteOldWorkspaces(
  db: D1Database,
  now: number,
  atMost = 200,
): Promise<number> {
  const { results } = await db
    .prepare(
      'SELECT id FROM workspaces WHERE created_at <= ? AND id <> ? ORDER BY created_at LIMIT ?',
    )
    .bind(now - LIFETIME, PUBLIC, atMost)
    .all<{ id: string }>();
  if (results.length === 0) return 0;
  const ids = JSON.stringify(results.map(({ id }) => id));
  const remove = (table: string, column = 'workspace_id') =>
    db
      .prepare(`DELETE FROM ${table} WHERE ${column} IN (SELECT value FROM json_each(?))`)
      .bind(ids);
  await db.batch([
    ...['history', 'articles', 'people', 'sessions'].map((table) => remove(table)),
    remove('workspaces', 'id'),
  ]);
  return results.length;
}
