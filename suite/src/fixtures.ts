import { test as base, type Page } from '@playwright/test';
import type { Draft, Newsroom, Person, Session } from './newsroom.ts';
import { SetupError } from './newsroom.ts';
import { V1Newsroom } from './v1/newsroom.ts';

export const test = base.extend<{ newsroom: Newsroom }>({
  // Playwright reads the fixtures a test needs from this pattern, so it must stay a pattern.
  // eslint-disable-next-line no-empty-pattern
  newsroom: async ({}, use) => {
    const newsroom = await V1Newsroom.open();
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

let count = 0;

/** A draft that no other test will confuse with its own. */
export function draft(changes: Partial<Draft> = {}): Draft {
  const id = `${process.pid}x${++count}`;
  return {
    title: `Title ${id}`,
    summary: `Summary ${id}`,
    text: `Text ${id}.`,
    category: 'economy',
    // Every article has a tag unless a rule is about having none.
    tags: ['banks'],
    premium: false,
    ...changes,
  };
}

/** Logs in someone who must be able to. */
export async function enter(newsroom: Newsroom, person: Person): Promise<Session> {
  const session = await newsroom.logIn(person);
  if (!session) throw new SetupError(`${person} could not log in`);
  return session;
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

const MINUTE = 60_000;
export const minutesFromNow = (minutes: number): Date => new Date(Date.now() + minutes * MINUTE);
export const yesterday = (): Date => minutesFromNow(-24 * 60);
export const tomorrow = (): Date => minutesFromNow(24 * 60);
