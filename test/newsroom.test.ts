import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { Store, type Draft } from '../src/newsroom/store';
import {
  deleteOldWorkspaces,
  ensurePublic,
  findSession,
  joinWorkspace,
  openWorkspace,
  PUBLIC,
} from '../src/newsroom/workspaces';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

const draft = (more: Partial<Draft> = {}): Draft => ({
  title: 'Title',
  summary: 'Summary',
  text: 'Text',
  category: 'economy',
  tags: [],
  premium: false,
  ...more,
});

let store: Store;

beforeEach(async () => {
  const session = await openWorkspace(env.DB, 'writer', NOW);
  store = new Store(env.DB, (await findSession(env.DB, session, NOW))!.workspace);
});

async function waiting(more: Partial<Draft> = {}) {
  const id = await store.create('writer', draft(more), null, NOW);
  await store.move((await store.article(id))!, 'submit', 'writer', NOW);
  return (await store.article(id))!;
}

describe('workspaces', () => {
  it('do not see each other', async () => {
    const other = new Store(
      env.DB,
      (await findSession(env.DB, await openWorkspace(env.DB, null, NOW), NOW))!.workspace,
    );
    const article = await waiting({ title: 'Only here' });
    expect((await other.article(article.id))?.title).not.toBe('Only here');
    await store.setActive('reader', false);
    expect((await other.person('reader'))!.active).toBe(true);
  });

  it('let several people in at once', async () => {
    const editor = await joinWorkspace(env.DB, store.workspace, 'editor');
    const visitor = await joinWorkspace(env.DB, store.workspace, null);
    expect(await findSession(env.DB, editor, NOW)).toMatchObject({
      workspace: store.workspace,
      person: { id: 'editor', role: 'editor', covers: ['world', 'politics', 'economy'] },
    });
    expect(await findSession(env.DB, visitor, NOW)).toEqual({
      workspace: store.workspace,
      person: null,
    });
  });

  it('forget someone the moment their account is switched off', async () => {
    const session = await joinWorkspace(env.DB, store.workspace, 'reader');
    await store.setActive('reader', false);
    expect((await findSession(env.DB, session, NOW))!.person).toBeNull();
  });

  it('end after a day, and leave nothing behind', async () => {
    const session = await joinWorkspace(env.DB, store.workspace, 'reader');
    await ensurePublic(env.DB, NOW);
    await ensurePublic(env.DB, NOW);
    expect(await findSession(env.DB, session, NOW + DAY - 1)).not.toBeNull();
    expect(await findSession(env.DB, session, NOW + DAY)).toBeNull();

    expect(await deleteOldWorkspaces(env.DB, NOW + DAY - 1)).toBe(0);
    expect(await deleteOldWorkspaces(env.DB, NOW + DAY)).toBeGreaterThan(0);
    for (const table of ['workspaces', 'people', 'articles', 'history', 'sessions']) {
      const column = table === 'workspaces' ? 'id' : 'workspace_id';
      const { results } = await env.DB.prepare(
        `SELECT DISTINCT ${column} AS id FROM ${table}`,
      ).all();
      expect(results, table).toEqual(table === 'sessions' ? [] : [{ id: PUBLIC }]);
    }
  });
});

describe('moving an article', () => {
  it('records who did it', async () => {
    const article = await waiting();
    expect(await store.move(article, 'sendBack', 'editor', NOW, { note: 'Shorter.' })).toBe(true);
    expect((await store.article(article.id))!.status).toBe('needs_changes');
    expect(await store.history(article.id)).toMatchObject([
      { personName: 'Grace Mbeki', action: 'sendBack', note: 'Shorter.' },
      { personName: 'Linh Pham', action: 'submit' },
    ]);
  });

  it('happens once when two people decide at the same time', async () => {
    const article = await waiting();
    const outcomes = await Promise.all([
      store.move(article, 'approve', 'editor', NOW, { publishAt: NOW }),
      store.move(article, 'sendBack', 'admin', NOW, { note: 'No.' }),
    ]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);
    expect(await store.history(article.id)).toHaveLength(2);
  });

  it('fails when the text changed after it was read', async () => {
    const old = await waiting();
    await store.move(old, 'sendBack', 'editor', NOW);
    await store.edit(old.id, draft({ text: 'New' }), NOW);
    await store.move((await store.article(old.id))!, 'submit', 'writer', NOW);
    expect(await store.move(old, 'approve', 'editor', NOW, { publishAt: NOW })).toBe(false);
  });

  it('does not let a waiting article be edited', async () => {
    const article = await waiting();
    expect(await store.edit(article.id, draft({ text: 'Changed' }), NOW)).toBe(false);
    expect((await store.article(article.id))!.text).toBe('Text');
  });
});

describe('published articles', () => {
  const titles = async (by: Parameters<Store['published']>[1], now = NOW) =>
    (await store.published(now, by)).map(({ title }) => title);

  it('appear at their time, in their category and the one around it', async () => {
    const article = await waiting({ title: 'Rates', category: 'finance', tags: ['banks'] });
    await store.move(article, 'approve', 'editor', NOW, { publishAt: NOW + 5 });
    expect(await titles({ category: 'finance' }, NOW + 4)).toEqual([]);
    expect(await titles({ category: 'finance' }, NOW + 5)).toEqual(['Rates']);
    expect(await titles({ category: 'economy' }, NOW + 5)).toContain('Rates');
    expect(await titles({ category: 'sport' }, NOW + 5)).toEqual([]);
    expect(await titles({ tag: 'banks' }, NOW + 5)).toEqual(['Rates']);
  });

  it('are found by the words typed, wildcards included', async () => {
    const article = await waiting({ title: '100% of _them_' });
    await store.move(article, 'approve', 'editor', NOW, { publishAt: NOW });
    expect(await titles({ words: '0% of _t' })).toEqual(['100% of _them_']);
    expect(await titles({ words: '%%%' })).toEqual([]);
  });
});

describe('premium', () => {
  it('is not lost by asking, and not shortened by granting', async () => {
    const before = (await store.person('subscriber'))!.premiumUntil;
    await store.askPremium('subscriber', NOW);
    await store.grantPremium('subscriber', NOW + 1);
    expect(await store.person('subscriber')).toMatchObject({ premiumUntil: before, askedAt: null });
  });

  it('is granted to someone who asked', async () => {
    await store.askPremium('reader', NOW);
    expect((await store.person('reader'))!.askedAt).toBe(NOW);
    await store.grantPremium('reader', NOW + DAY);
    expect(await store.person('reader')).toMatchObject({ premiumUntil: NOW + DAY, askedAt: null });
  });
});
