import { test as base, type Page } from '@playwright/test';
import { SetupError, type Newsroom } from './newsroom.ts';
import { target } from './target.ts';
import { V1Newsroom } from './v1/newsroom.ts';
import { V2Newsroom } from './v2/newsroom.ts';

export { draft, enter, minutesFromNow, tomorrow, yesterday } from './world.ts';

export const test = base.extend<{ newsroom: Newsroom }>({
  // Playwright reads the fixtures a test needs from this pattern, so it must stay a pattern.
  // eslint-disable-next-line no-empty-pattern
  newsroom: async ({}, use) => {
    const newsroom = target === 'v1' ? await V1Newsroom.open() : new V2Newsroom();
    try {
      await newsroom.reset();
      await use(newsroom);
    } finally {
      await newsroom.close();
    }
  },
});

const about = (number: string) => ({ annotation: { type: 'rule', description: number } });

/** A test of one rule from docs/design/v2.md. The number ends up in the published results. */
export function rule(
  number: string,
  title: string,
  body: (world: { newsroom: Newsroom }) => Promise<void>,
): void {
  test(`Rule ${number}: ${title}`, about(number), ({ newsroom }) => body({ newsroom }));
}

/** A rule that only a real browser can judge. */
export function browserRule(
  number: string,
  title: string,
  body: (world: { newsroom: Newsroom; page: Page }) => Promise<void>,
): void {
  test(`Rule ${number}: ${title}`, about(number), async ({ newsroom, page }) => {
    // Nothing outside the newspaper may slow a test down or change its result.
    await page.route(
      (url) => url.origin !== newsroom.url,
      (route) => route.abort(),
    );
    await body({ newsroom, page });
  });
}

/**
 * Checks something the rule takes for granted. If it does not hold, the test ends as an error and
 * not as a broken rule, because the rule was never really tried.
 */
export async function given(what: string, check: () => Promise<void> | void): Promise<void> {
  try {
    await check();
  } catch (cause) {
    throw cause instanceof SetupError ? cause : new SetupError(`Not so: ${what}`, { cause });
  }
}
