/** The rules for the wire. Only the version with a wire is asked to keep them. */
import { expect } from '@playwright/test';
import * as fc from 'fast-check';
import { browserRule, draft, enter, given, rule, test, yesterday } from '../src/fixtures.ts';
import { feedOf, item, Feed, type Answer, type FeedItem } from '../src/v2/feed.ts';
import { V2Newsroom, V2Session } from '../src/v2/newsroom.ts';

const feed = new Feed();
test.beforeAll(() => feed.open());
test.afterAll(() => feed.close());

/** The newspaper as everyone sees it, outside any workspace. */
const everyone = new V2Session('');

const FAR = 'https://creativecommons.org/licenses/by/3.0/';

/** Everything shown of the wire: what each story says and where it leads. */
async function shown(): Promise<string[]> {
  const cards = (await everyone.page('/search?q=Wire')).querySelectorAll('[data-kind="wire"]');
  return cards.map((card) => {
    const words = card.querySelector('.card-words')!;
    words.querySelectorAll('time').forEach((time) => time.remove());
    const links = words.querySelectorAll('a').map((link) => link.getAttribute('href'));
    return [words.text.replace(/\s+/g, ' ').trim(), ...links].join(' | ');
  });
}

const cardOf = async ({ title }: FeedItem): Promise<string> =>
  (await shown()).find((card) => card.startsWith(title)) ?? '';

rule('W1', 'a wire story shows its author, source, licence and link', async () => {
  const story = item();
  await feed.read({ body: feedOf([story]) });
  const card = await cardOf(story);
  expect(card).toContain(`${story.author} for Global Voices (CC BY 3.0)`);
  expect(card).toContain(story.link);
  expect(card).toContain(FAR);
});

rule('W1', 'a story that cannot be credited is not shown', async () => {
  const good = item();
  const bad = [item({ author: '' }), item({ link: '' }), item({ link: 'https://example.com/a' })];
  await feed.read({ body: feedOf([...bad, good]) });
  await given('the story beside them is shown', async () =>
    expect(await cardOf(good)).not.toBe(''),
  );
  for (const story of bad) expect(await cardOf(story), JSON.stringify(story)).toBe('');
});

rule('W1', 'an article made from a story keeps its credit', async ({ newsroom }) => {
  const story = item();
  await feed.read({ body: feedOf([story]) });
  const writer = new V2Session(((await enter(newsroom, 'writer')) as V2Session).cookie);
  const started = await writer.post(
    '/desk/wire',
    new URLSearchParams({ guid: `https://globalvoices.org/?p=${story.id}` }),
  );
  const id = /writing\/(\d+)/.exec(started.headers.get('location') ?? '')?.[1];
  await given('the writer has a draft', () => expect(id).toBeDefined());

  // Everything the writer can change is different now.
  await writer.revise(id!, draft({ title: 'Quite another title' }));
  await (await enter(newsroom, 'admin')).approve(id!, yesterday());
  // The credit must not depend on the story still being on the wire.
  const article = (await (newsroom.visitor() as V2Session).page(`/articles/${id}`)).querySelector(
    '[data-article]',
  )!;
  expect(article.text).toContain('Quite another title');
  for (const part of [story.title, story.author, 'Global Voices', 'CC BY 3.0', 'changed']) {
    expect(article.text).toContain(part);
  }
  const links = article.querySelectorAll('a').map((link) => link.getAttribute('href'));
  expect(links).toEqual(expect.arrayContaining([story.link, FAR]));
});

rule('W2', 'reading the same feed twice changes nothing', async () => {
  const body = feedOf([item(), item(), item()]);
  await feed.read({ body });
  const before = await shown();
  await given('there are stories', () => expect(before.length).toBeGreaterThanOrEqual(3));
  await feed.read({ body });
  expect(await shown()).toEqual(before);
});

rule('W2', 'a story that was corrected replaces the earlier one', async () => {
  const story = item();
  await feed.read({ body: feedOf([story]) });
  const corrected = { ...story, title: `Wire correction ${story.id}` };
  await feed.read({ body: feedOf([corrected]) });
  expect(await cardOf(story)).toBe('');
  expect(await cardOf(corrected)).toContain(story.author);
});

rule('W3', 'a feed that fails leaves the stories alone', async () => {
  const body = feedOf([item(), item()]);
  await feed.read({ body });
  const before = await shown();
  await given('there are stories', () => expect(before.length).toBeGreaterThanOrEqual(2));

  const failures: Record<string, Answer> = {
    'an error': { status: 500, body: 'Oops' },
    'an error with a feed in it': { status: 503, body: feedOf([]) },
    'an empty answer': { body: '' },
    'an empty feed': { body: feedOf([]) },
    'a web page': { body: '<!doctype html><title>Maintenance</title>' },
    'a connection that ends': { body: body.slice(0, body.length / 2), cut: true },
    'an endless answer': { body: `<rss><channel>${' '.repeat(3_100_000)}` },
  };
  for (const [name, answer] of Object.entries(failures)) {
    await feed.read(answer);
    expect(await shown(), name).toEqual(before);
  }
});

rule('W3', 'no damage to a feed spreads to other stories', async () => {
  test.setTimeout(120_000);
  const safe = [item(), item()];
  await feed.read({ body: feedOf(safe) });
  const before = await Promise.all(safe.map(cardOf));
  await given('both are shown', () => expect(before).not.toContain(''));

  const parts = ['<item>', '</item>', '<title>', '<![CDATA[', ']]>', '&#0;', '\u0000', '<', '"'];
  const damage = fc.record({
    at: fc.double({ min: 0, max: 1, noNaN: true }),
    remove: fc.nat(300),
    insert: fc.constantFrom('', ...parts),
  });
  const seed = Number(process.env.SEED ?? 1);
  await fc.assert(
    fc.asyncProperty(fc.array(damage, { minLength: 1, maxLength: 5 }), async (changes) => {
      // Only new stories are in the damaged feed, so nothing in it may touch the earlier ones.
      let body = feedOf([item(), item(), item()]);
      for (const { at, remove, insert } of changes) {
        const start = Math.floor(at * body.length);
        body = body.slice(0, start) + insert + body.slice(start + remove);
      }
      await feed.read({ body });
      expect((await everyone.get('/')).status).toBe(200);
      expect(await Promise.all(safe.map(cardOf))).toEqual(before);
    }),
    { seed, numRuns: 60 },
  );
});

browserRule('W4', 'nothing in the feed runs', async ({ newsroom, page }) => {
  const attack = '<script>window.ran = 1</script><img src=x onerror="window.ran = 1"><b>bold</b>';
  const encoded = attack.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const stories = [
    item({ title: `Wire plain ${attack}`, summary: attack, author: `Ann ${attack}` }),
    item({ title: `Wire encoded ${encoded}`, summary: encoded, author: `Ben ${encoded}` }),
    item({ title: 'Wire " onmouseover="window.ran = 1', summary: '</p></article>' }),
    item({ title: 'Wire link', link: 'javascript:window.ran=1//globalvoices.org' }),
  ];
  await feed.read({ body: feedOf(stories) });
  await page.goto(`${newsroom.url}/search?q=Wire`);
  await given('the stories are shown', () => expect(page.getByText('Wire plain')).toBeVisible());

  const cards = page.locator('[data-kind="wire"]');
  expect(await cards.locator('script, img, b, [onmouseover], [onerror]').count()).toBe(0);
  expect(await page.locator('a[href^="javascript"]').count()).toBe(0);
  await page.getByText('Wire "').hover();
  expect(await page.evaluate(() => 'ran' in window)).toBe(false);
});

rule('W5', "a visitor's changes stay in their own copy", async ({ newsroom }) => {
  const other = new V2Newsroom();
  await other.reset();
  const article = draft({ title: `Private ${Date.now()}` });
  const id = await (await enter(newsroom, 'writer')).submit(article);
  await (await enter(newsroom, 'editor')).approve(id, yesterday());
  await given('it is out in its own copy', async () =>
    expect(await newsroom.visitor().search(article.title)).toEqual([id]),
  );

  const outsiders: [string, V2Session][] = [
    ['everyone', everyone],
    ['a visitor elsewhere', other.visitor()],
    ['the admin elsewhere', (await enter(other, 'admin')) as V2Session],
    ['the writer elsewhere', (await enter(other, 'writer')) as V2Session],
  ];
  for (const [who, session] of outsiders) {
    expect(await session.search(article.title), who).toEqual([]);
    expect((await session.read(id)) ?? '', who).not.toContain(article.text);
    for (const path of ['/', '/category/economy']) {
      expect((await session.page(path)).text, `${who} on ${path}`).not.toContain(article.title);
    }
  }
});

rule('W5', 'nobody can change the public newspaper', async () => {
  const before = (await everyone.page('/articles/1')).querySelector('main')!.text;
  const forms: [string, Record<string, string>][] = [
    [
      '/desk/writing',
      { title: 'Mine', summary: 'Mine', text: 'Mine', category: 'world', then: 'submit' },
    ],
    [
      '/desk/writing/1',
      { title: 'Mine', summary: 'Mine', text: 'Mine', category: 'world', then: 'save' },
    ],
    ['/desk/editing/1', { decision: 'withdraw', note: 'Gone' }],
    ['/desk/admin/people/writer', { do: 'deactivate' }],
    ['/desk/premium', {}],
  ];
  for (const [path, fields] of forms) {
    const response = await everyone.post(path, new URLSearchParams(fields));
    expect(response.headers.get('location'), path).toBe('/enter');
  }
  expect((await everyone.page('/articles/1')).querySelector('main')!.text).toBe(before);
  expect(await everyone.search('Mine')).toEqual([]);
});
