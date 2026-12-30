import { expect } from '@playwright/test';
import { draft, enter, test, yesterday } from '../src/fixtures.ts';

// Not a rule: proves that the driver can do and see what the rules rely on.
test('Driver: an article goes from writing to print', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const editor = await enter(newsroom, 'editor');
  const { title } = draft();
  const first = draft({ title: `Rates <up> & "down" ${title}`, tags: ['banks'] });

  const id = await writer.submit(first);
  expect(await writer.status(id)).toBe('waiting');

  await editor.sendBack(id, 'Add a source.');
  expect(await writer.status(id)).toBe('needs_changes');

  const second = { ...first, text: `${first.text} Says <Bank> & "Co".` };
  await writer.revise(id, second);
  expect(await writer.status(id)).toBe('waiting');

  await editor.approve(id, yesterday());
  expect(await writer.status(id)).toBe('approved');

  const visitor = newsroom.visitor();
  const page = await visitor.read(id);
  expect(page).toContain(first.title);
  expect(page).toContain(second.text);
  expect(await visitor.search(title)).toEqual([id]);
  expect(await visitor.listed('economy')).toContain(id);
  expect(await visitor.views(id)).toBeGreaterThanOrEqual(0);
});
