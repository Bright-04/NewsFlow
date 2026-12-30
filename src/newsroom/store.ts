/** The only code that queries the newsroom. A `Store` cannot see beyond its own workspace. */
import { familyOf, type CategoryId } from './categories';
import { MOVES, type Action, type Facts, type Person, type Role, type Status } from './rules';

export interface Credit {
  title: string;
  author: string;
  url: string;
}

export interface Article extends Facts {
  id: number;
  title: string;
  summary: string;
  text: string;
  tags: string[];
  views: number;
  credit: Credit | null;
  /** Rises with every change, even within one millisecond, so it also tells versions apart. */
  updatedAt: number;
  writerName: string;
}

export interface Draft {
  title: string;
  summary: string;
  text: string;
  category: CategoryId;
  tags: string[];
  premium: boolean;
}

export interface HistoryEntry {
  personName: string;
  action: Action;
  note: string;
  at: number;
}

interface PersonRow {
  id: string;
  name: string;
  role: Role;
  covers: string;
  premium_until: number | null;
  asked_at: number | null;
  active: number;
}

interface ArticleRow {
  id: number;
  writer_id: string;
  writer_name: string;
  title: string;
  summary: string;
  text: string;
  category: CategoryId;
  tags: string;
  premium: number;
  status: Status;
  publish_at: number | null;
  views: number;
  credit: string | null;
  updated_at: number;
}

export const toPerson = (row: PersonRow): Person => ({
  id: row.id,
  name: row.name,
  role: row.role,
  covers: JSON.parse(row.covers) as CategoryId[],
  premiumUntil: row.premium_until,
  askedAt: row.asked_at,
  active: row.active === 1,
});

const toArticle = (row: ArticleRow): Article => ({
  id: row.id,
  writerId: row.writer_id,
  writerName: row.writer_name,
  title: row.title,
  summary: row.summary,
  text: row.text,
  category: row.category,
  tags: JSON.parse(row.tags) as string[],
  premium: row.premium === 1,
  status: row.status,
  publishAt: row.publish_at,
  views: row.views,
  credit: row.credit ? (JSON.parse(row.credit) as Credit) : null,
  updatedAt: row.updated_at,
});

const SELECT = `SELECT a.*, p.name AS writer_name FROM articles a
  JOIN people p ON p.workspace_id = a.workspace_id AND p.id = a.writer_id
  WHERE a.workspace_id = ?1`;

/** Makes the characters that LIKE treats as wildcards stand for themselves. */
const literal = (words: string): string => words.replace(/[\\%_]/g, '\\$&');

export class Store {
  readonly #db: D1Database;
  readonly workspace: string;

  constructor(db: D1Database, workspace: string) {
    this.#db = db;
    this.workspace = workspace;
  }

  async people(): Promise<Person[]> {
    const { results } = await this.#db
      .prepare('SELECT * FROM people WHERE workspace_id = ?')
      .bind(this.workspace)
      .all<PersonRow>();
    return results.map(toPerson);
  }

  async person(id: string): Promise<Person | null> {
    const row = await this.#db
      .prepare('SELECT * FROM people WHERE workspace_id = ? AND id = ?')
      .bind(this.workspace, id)
      .first<PersonRow>();
    return row && toPerson(row);
  }

  async setActive(id: string, active: boolean): Promise<void> {
    await this.#db
      .prepare('UPDATE people SET active = ? WHERE workspace_id = ? AND id = ?')
      .bind(Number(active), this.workspace, id)
      .run();
  }

  /** Only records the wish. What the person already has stays as it is. */
  async askPremium(id: string, now: number): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE people SET asked_at = ?1 WHERE workspace_id = ?2 AND id = ?3 AND role = 'reader'
           AND asked_at IS NULL AND (premium_until IS NULL OR premium_until <= ?1)`,
      )
      .bind(now, this.workspace, id)
      .run();
  }

  /** Never shortens a subscription that already runs longer. */
  async grantPremium(id: string, until: number): Promise<void> {
    await this.#db
      .prepare(
        `UPDATE people SET premium_until = MAX(COALESCE(premium_until, 0), ?), asked_at = NULL
         WHERE workspace_id = ? AND id = ? AND role = 'reader'`,
      )
      .bind(until, this.workspace, id)
      .run();
  }

  async article(id: number): Promise<Article | null> {
    const row = await this.#db
      .prepare(`${SELECT} AND a.id = ?2`)
      .bind(this.workspace, id)
      .first<ArticleRow>();
    return row && toArticle(row);
  }

  /** What anyone may see at this moment, newest first. */
  async published(
    now: number,
    by: { category?: CategoryId; tag?: string; words?: string } = {},
    limit = 30,
  ): Promise<Article[]> {
    const where = ["a.status = 'approved'", 'a.publish_at <= ?2'];
    const values: unknown[] = [this.workspace, now, limit];
    const bind = (value: unknown): string => `?${values.push(value)}`;
    if (by.category) {
      const family = bind(JSON.stringify(familyOf(by.category)));
      where.push(`a.category IN (SELECT value FROM json_each(${family}))`);
    }
    if (by.tag) {
      where.push(`EXISTS (SELECT 1 FROM json_each(a.tags) WHERE value = ${bind(by.tag)})`);
    }
    if (by.words) {
      const pattern = bind(`%${literal(by.words)}%`);
      where.push(`(a.title LIKE ${pattern} ESCAPE '\\' OR a.summary LIKE ${pattern} ESCAPE '\\')`);
    }
    return this.#articles(
      `${SELECT} AND ${where.join(' AND ')} ORDER BY a.publish_at DESC, a.id DESC LIMIT ?3`,
      values,
    );
  }

  async writtenBy(writerId: string): Promise<Article[]> {
    return this.#articles(`${SELECT} AND a.writer_id = ?2 ORDER BY a.updated_at DESC, a.id DESC`, [
      this.workspace,
      writerId,
    ]);
  }

  /** Everything that has left its writer's hands. */
  async submitted(): Promise<Article[]> {
    return this.#articles(`${SELECT} AND a.status <> 'draft' ORDER BY a.updated_at, a.id`, [
      this.workspace,
    ]);
  }

  async history(articleId: number): Promise<HistoryEntry[]> {
    const { results } = await this.#db
      .prepare(
        `SELECT p.name AS personName, h.action, h.note, h.at FROM history h
         JOIN people p ON p.workspace_id = h.workspace_id AND p.id = h.person_id
         WHERE h.workspace_id = ? AND h.article_id = ? ORDER BY h.id DESC`,
      )
      .bind(this.workspace, articleId)
      .all<HistoryEntry>();
    return results;
  }

  async create(
    writerId: string,
    draft: Draft,
    credit: Credit | null,
    now: number,
  ): Promise<number> {
    const row = await this.#db
      .prepare(
        `INSERT INTO articles
           (workspace_id, id, writer_id, title, summary, text, category, tags, premium, status, credit, updated_at)
         SELECT ?1, COALESCE(MAX(id), 0) + 1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'draft', ?9, ?10
         FROM articles WHERE workspace_id = ?1 RETURNING id`,
      )
      .bind(
        this.workspace,
        writerId,
        draft.title,
        draft.summary,
        draft.text,
        draft.category,
        JSON.stringify(draft.tags),
        Number(draft.premium),
        credit && JSON.stringify(credit),
        now,
      )
      .first<{ id: number }>();
    return row!.id;
  }

  /** Changes the text while the article is still in the writer's hands. The credit stays. */
  async edit(id: number, draft: Draft, now: number): Promise<boolean> {
    const { meta } = await this.#db
      .prepare(
        `UPDATE articles SET title = ?, summary = ?, text = ?, category = ?, tags = ?, premium = ?,
           updated_at = MAX(?, updated_at + 1)
         WHERE workspace_id = ? AND id = ? AND status IN (SELECT value FROM json_each(?))`,
      )
      .bind(
        draft.title,
        draft.summary,
        draft.text,
        draft.category,
        JSON.stringify(draft.tags),
        Number(draft.premium),
        now,
        this.workspace,
        id,
        JSON.stringify(MOVES.edit.from),
      )
      .run();
    return meta.changes > 0;
  }

  /**
   * Moves the article on, and records who did it, in one transaction. Returns false and records
   * nothing when someone else has moved it since it was read.
   */
  async move(
    article: Article,
    action: Exclude<Action, 'edit'>,
    personId: string,
    now: number,
    { note = '', publishAt = null }: { note?: string; publishAt?: number | null } = {},
  ): Promise<boolean> {
    const [update] = await this.#db.batch([
      this.#db
        .prepare(
          `UPDATE articles SET status = ?, publish_at = ?, updated_at = MAX(?, updated_at + 1)
           WHERE workspace_id = ? AND id = ? AND status = ? AND updated_at = ?`,
        )
        .bind(
          MOVES[action].to,
          publishAt,
          now,
          this.workspace,
          article.id,
          article.status,
          article.updatedAt,
        ),
      this.#db
        .prepare(
          `INSERT INTO history (workspace_id, article_id, person_id, action, note, at)
           SELECT ?, ?, ?, ?, ?, ? WHERE changes() = 1`,
        )
        .bind(this.workspace, article.id, personId, action, note, now),
    ]);
    return update!.meta.changes > 0;
  }

  async countView(id: number): Promise<void> {
    await this.#db
      .prepare('UPDATE articles SET views = views + 1 WHERE workspace_id = ? AND id = ?')
      .bind(this.workspace, id)
      .run();
  }

  async #articles(sql: string, values: unknown[]): Promise<Article[]> {
    const { results } = await this.#db
      .prepare(sql)
      .bind(...values)
      .all<ArticleRow>();
    return results.map(toArticle);
  }
}
