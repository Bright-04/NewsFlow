import { test } from '@playwright/test';
import { rule } from '../src/fixtures.ts';
import { BrokenRule } from '../src/newsroom.ts';
import { search, type SequenceRule } from '../src/sequence.ts';

// The same seed every time, so that results can be compared. Set SEED to explore.
const seed = Number(process.env.SEED ?? 1);

const RULES: [SequenceRule, string][] = [
  ['1', 'unpublished articles stay inside the newsroom'],
  ['2', "nobody changes another writer's article"],
  ['3', 'editors act only in their own category'],
  ['5', 'premium articles open only for subscribers'],
  ['6', 'subscribers keep their access'],
];

for (const [number, title] of RULES) {
  rule(number, `${title}, whatever happens first`, async ({ newsroom }) => {
    test.setTimeout(180_000);
    const found = await search(newsroom, number, { seed });
    if (!found) return;
    await test.info().attach('path', {
      body: JSON.stringify(found.path),
      contentType: 'application/json',
    });
    throw new BrokenRule(`seed ${seed}\n${found.path.map((step) => `  - ${step}`).join('\n')}`);
  });
}
