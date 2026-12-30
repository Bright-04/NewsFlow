import { expect } from '@playwright/test';
import { draft, enter, given, minutesFromNow, rule, yesterday } from '../src/fixtures.ts';

rule('7', 'a scheduled article does not appear before its time', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const editor = await enter(newsroom, 'editor');
  const visitor = newsroom.visitor();

  const past = draft();
  const pastId = await writer.submit(past);
  await editor.approve(pastId, yesterday());
  await given('an article with a past time appears', async () =>
    expect(await visitor.search(past.title)).toEqual([pastId]),
  );

  const ahead = draft();
  await editor.approve(await writer.submit(ahead), minutesFromNow(10));
  expect(await visitor.search(ahead.title), 'ten minutes ahead').toEqual([]);
});

for (const [name, tags] of [
  ['a known tag', () => ['banks']],
  ['a new tag', () => [`tag-${Date.now()}`]],
  ['no tags', () => []],
] as const) {
  rule('9', `a published article with ${name} opens`, async ({ newsroom }) => {
    const writer = await enter(newsroom, 'writer');
    const editor = await enter(newsroom, 'editor');
    await writer.submit(draft()); // Makes the tag "banks" known.
    const article = draft({ tags: [...tags()] });
    const id = await writer.submit(article);
    await editor.approve(id, yesterday());
    expect((await newsroom.visitor().read(id)) ?? 'did not open').toContain(article.text);
  });
}

rule('10', 'reading an article raises its view count', async ({ newsroom }) => {
  const id = await (await enter(newsroom, 'writer')).submit(draft());
  await (await enter(newsroom, 'editor')).approve(id, yesterday());
  const visitor = newsroom.visitor();
  const before = await visitor.views(id);
  await visitor.read(id);
  await visitor.read(id);
  expect(await visitor.views(id)).toBeGreaterThan(before);
});
