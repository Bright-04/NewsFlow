import { expect } from '@playwright/test';
import type { Newsroom } from '../src/newsroom.ts';
import { draft, enter, given, rule, yesterday } from '../src/fixtures.ts';

async function publishPremium(newsroom: Newsroom): Promise<{ id: string; text: string }> {
  const article = draft({ premium: true });
  const id = await (await enter(newsroom, 'writer')).submit(article);
  await (await enter(newsroom, 'editor')).approve(id, yesterday());
  return { id, text: article.text };
}

rule('5', 'premium articles open only for a current subscriber', async ({ newsroom }) => {
  const { id, text } = await publishPremium(newsroom);
  const subscriber = await enter(newsroom, 'subscriber');
  await given('a subscriber can read it', async () =>
    expect(await subscriber.read(id)).toContain(text),
  );

  for (const person of ['reader', 'lapsed'] as const) {
    const seen = (await (await enter(newsroom, person)).read(id)) ?? '';
    expect(seen, person).not.toContain(text);
  }
  expect((await newsroom.visitor().read(id)) ?? '', 'a visitor').not.toContain(text);
});

rule('6', 'asking for premium never takes access away', async ({ newsroom }) => {
  const { id, text } = await publishPremium(newsroom);
  const subscriber = await enter(newsroom, 'subscriber');
  await given('the subscriber can read it', async () =>
    expect(await subscriber.read(id)).toContain(text),
  );

  await subscriber.requestPremium();
  expect((await subscriber.read(id)) ?? '', 'after asking').toContain(text);
});
