import { expect } from '@playwright/test';
import { browserRule, draft, enter, given, yesterday } from '../src/fixtures.ts';

browserRule('12', 'article text cannot run scripts', async ({ newsroom, page }) => {
  const article = draft({
    markup:
      'Harmless words.' +
      '<script>window.ranScript = true</script>' +
      '<img src="/nothing" onerror="window.ranHandler = true">',
  });
  const id = await (await enter(newsroom, 'writer')).submit(article);
  await (await enter(newsroom, 'editor')).approve(id, yesterday());

  await page.goto(newsroom.url + newsroom.articlePath(id), { waitUntil: 'load' });
  await given('the article opens', () => expect(page.getByText('Harmless words.')).toBeVisible());
  const ran = await page.evaluate(() =>
    ['ranScript', 'ranHandler'].filter((name) => name in window),
  );
  expect(ran).toEqual([]);
});
