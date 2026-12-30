import { expect, test } from '@playwright/test';
import { SetupError } from '../src/newsroom.ts';
import { search, type SequenceRule } from '../src/sequence.ts';
import { MemoryNewsroom, type Fault } from './memory.ts';

const FAULTS: [SequenceRule, Fault, number][] = [
  ['1', 'drafts leak', 1],
  ['2', 'anyone can revise', 2],
  ['3', 'any editor can act', 2],
  ['5', 'lapsed subscribers read premium', 2],
  ['6', 'asking for premium ends it', 3],
];

for (const [rule, fault, steps] of FAULTS) {
  test(`rule ${rule} holds in a correct newsroom`, async () => {
    expect(await search(new MemoryNewsroom(), rule, { seed: 1, runs: 200 })).toBeNull();
  });

  test(`rule ${rule} notices that ${fault}, by the shortest path, from any seed`, async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const found = await search(new MemoryNewsroom(fault), rule, { seed });
      // The last line of a path is what was seen, after the steps.
      expect(found?.path, `seed ${seed}`).toHaveLength(steps + 1);
    }
  });

  test(`rule ${rule} is not blamed for other faults`, async () => {
    for (const [, other] of FAULTS.filter(([number]) => number !== rule)) {
      expect(await search(new MemoryNewsroom(other), rule, { seed: 1 }), other).toBeNull();
    }
  });
}

test('a path reads as plain words', async () => {
  const found = await search(new MemoryNewsroom('asking for premium ends it'), '6', { seed: 1 });
  const [first, ...rest] = found!.path;
  expect(first).toMatch(/^writer submits a premium article in (economy|finance|sport)$/);
  // Asking and approving may come in either order: both are the shortest path.
  expect(rest.slice(0, 2).sort()).toEqual([
    expect.stringMatching(/^(editor|otherEditor) approves article 1 for yesterday$/),
    'subscriber asks for premium',
  ]);
  expect(rest[2]).toBe('subscriber cannot read article 1, which is premium');
});

test('a newsroom that stops working is not a broken rule', async () => {
  const newsroom = new MemoryNewsroom();
  newsroom.logIn = async () => {
    throw new SetupError('gone');
  };
  await expect(search(newsroom, '1', { seed: 1 })).rejects.toThrow(SetupError);
});
