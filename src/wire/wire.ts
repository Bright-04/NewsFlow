import { familyOf, type CategoryId } from '../newsroom/categories';
import { readFeed, type Story } from './feed';

const KEEP = 60 * 86_400_000;
const TIMEOUT = 10_000;
const MOST_BYTES = 3_000_000;

interface Row {
  guid: string;
  title: string;
  author: string;
  url: string;
  summary: string;
  category: CategoryId;
  published_at: number;
}

const toStory = ({ published_at, ...row }: Row): Story => ({ ...row, publishedAt: published_at });

export async function latestStories(
  db: D1Database,
  { category, words, limit = 30 }: { category?: CategoryId; words?: string; limit?: number } = {},
): Promise<Story[]> {
  const family = category ? JSON.stringify(familyOf(category)) : null;
  const pattern = words ? `%${words.replace(/[\\%_]/g, '\\$&')}%` : null;
  const { results } = await db
    .prepare(
      `SELECT * FROM wire
       WHERE (?1 IS NULL OR category IN (SELECT value FROM json_each(?1)))
         AND (?2 IS NULL OR title LIKE ?2 ESCAPE '\\' OR summary LIKE ?2 ESCAPE '\\')
       ORDER BY published_at DESC, guid LIMIT ?3`,
    )
    .bind(family, pattern, limit)
    .all<Row>();
  return results.map(toStory);
}

export async function findStory(db: D1Database, guid: string): Promise<Story | null> {
  const row = await db.prepare('SELECT * FROM wire WHERE guid = ?').bind(guid).first<Row>();
  return row && toStory(row);
}

export interface WireState {
  etag: string | null;
  /** When the feed was last read without a problem. */
  readAt: number | null;
  skipped: number;
  problem: string | null;
}

export async function wireState(db: D1Database): Promise<WireState> {
  return (await db
    .prepare('SELECT etag, read_at AS readAt, skipped, problem FROM wire_state WHERE id = 1')
    .first<WireState>())!;
}

/** Reads the answer, but no more than a feed could reasonably need. */
async function textOf(response: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for await (const chunk of response.body ?? []) {
    bytes += chunk.byteLength;
    if (bytes > MOST_BYTES) throw new Error('The feed was too long.');
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Brings the wire up to date and returns how many stories were new or changed. Whatever goes wrong
 * with the feed is recorded, and leaves the stories that are already here alone.
 */
export async function readWire(db: D1Database, url: string, now: number): Promise<number> {
  const { etag } = await wireState(db);
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'NewsFlow feed reader', ...(etag && { 'if-none-match': etag }) },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.status === 304) {
      await db.prepare('UPDATE wire_state SET read_at = ?, problem = NULL').bind(now).run();
      return 0;
    }
    if (!response.ok) throw new Error(`The feed answered ${response.status}.`);

    const { stories, skipped } = readFeed(await textOf(response), now);
    if (stories.length === 0) throw new Error('The feed had no usable stories.');
    const [saved] = await db.batch([
      db
        .prepare(
          `INSERT INTO wire (guid, title, author, url, summary, category, published_at)
           SELECT value ->> 'guid', value ->> 'title', value ->> 'author', value ->> 'url',
             value ->> 'summary', value ->> 'category', value ->> 'publishedAt'
           FROM json_each(?) WHERE value ->> 'publishedAt' > ?
           ON CONFLICT (guid) DO UPDATE SET title = excluded.title, author = excluded.author,
             url = excluded.url, summary = excluded.summary, category = excluded.category,
             published_at = excluded.published_at
           WHERE (title, author, url, summary, category, published_at) IS NOT
             (excluded.title, excluded.author, excluded.url, excluded.summary, excluded.category,
              excluded.published_at)`,
        )
        .bind(JSON.stringify(stories), now - KEEP),
      db.prepare('DELETE FROM wire WHERE published_at <= ?').bind(now - KEEP),
      db
        .prepare('UPDATE wire_state SET etag = ?, read_at = ?, skipped = ?, problem = NULL')
        .bind(response.headers.get('etag'), now, skipped),
    ]);
    return saved!.meta.changes;
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    await db.prepare('UPDATE wire_state SET problem = ?').bind(problem.slice(0, 300)).run();
    console.warn({ message: 'The wire could not be read', problem });
    return 0;
  }
}
