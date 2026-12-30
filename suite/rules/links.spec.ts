import { expect } from '@playwright/test';
import { parse } from 'node-html-parser';
import { given, rule } from '../src/fixtures.ts';

const CLICKS = 2;
const AT_ONCE = 8;

rule('11', 'every internal link on a public page works', async ({ newsroom }) => {
  const foundOn = new Map(newsroom.publicPages.map((path) => [path, 'a public page']));
  const broken: string[] = [];

  /** Opens a page and returns the addresses it links to. */
  async function follow(path: string): Promise<URL[]> {
    const response = await fetch(newsroom.url + path, { signal: AbortSignal.timeout(10_000) });
    const landed = new URL(response.url);
    const html = await response.text();
    if (!response.ok || landed.pathname === '/404' || landed.pathname === '/500') {
      broken.push(`${path} (on ${foundOn.get(path)})`);
      return [];
    }
    return parse(html)
      .querySelectorAll('a[href]')
      .map((link) => new URL(link.getAttribute('href')!, landed));
  }

  let paths = [...newsroom.publicPages];
  for (let click = 0; click <= CLICKS; click++) {
    const next: string[] = [];
    for (let start = 0; start < paths.length; start += AT_ONCE) {
      const batch = paths.slice(start, start + AT_ONCE);
      const links = await Promise.all(batch.map(follow));
      for (const [index, page] of batch.entries()) {
        for (const { origin, pathname, search } of links[index]!) {
          // A login with another company leaves the newspaper, so it is not an internal link.
          if (origin !== newsroom.url || pathname.startsWith('/auth/')) continue;
          if (foundOn.has(pathname + search)) continue;
          foundOn.set(pathname + search, page);
          next.push(pathname + search);
        }
      }
    }
    paths = next;
  }

  await given('the public pages have links', () =>
    expect(foundOn.size).toBeGreaterThan(newsroom.publicPages.length),
  );
  expect(broken.sort()).toEqual([]);
});
