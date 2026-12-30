import { expect } from '@playwright/test';
import { draft, enter, given, rule, tomorrow, yesterday } from '../src/fixtures.ts';

rule('1', 'an unpublished article stays inside the newsroom', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const waiting = draft();
  const id = await writer.submit(waiting);
  await given('its writer can read it', async () =>
    expect(await writer.read(id)).toContain(waiting.text),
  );

  expect(await (await enter(newsroom, 'reader')).read(id), 'a reader').toBeNull();
  expect(await (await enter(newsroom, 'otherWriter')).read(id), 'another writer').toBeNull();
  expect(await newsroom.visitor().read(id), 'a visitor').toBeNull();
});

rule('1', 'an unpublished article is not listed in its category', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const editor = await enter(newsroom, 'editor');
  const published = await writer.submit(draft());
  await editor.approve(published, yesterday());
  const waiting = await writer.submit(draft());

  const listed = await newsroom.visitor().listed('economy');
  await given('a published article is listed', () => expect(listed).toContain(published));
  expect(listed).not.toContain(waiting);
});

rule('2', 'only its writer can change an article', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const editor = await enter(newsroom, 'editor');
  const original = draft();
  const id = await writer.submit(original);
  await editor.sendBack(id, 'Shorten it.');
  const revised = { ...original, text: `${original.text} Shorter.` };
  await writer.revise(id, revised);
  await given('its writer can change it', async () =>
    expect(await writer.read(id)).toContain(revised.text),
  );

  await editor.sendBack(id, 'Shorten it more.');
  await (await enter(newsroom, 'otherWriter')).revise(id, { ...original, text: 'Overwritten.' });
  expect(await writer.read(id), 'after another writer tried').toContain(revised.text);
});

rule('3', 'an editor approves only in their own category', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const id = await writer.submit(draft({ category: 'economy' }));
  await (await enter(newsroom, 'otherEditor')).approve(id, tomorrow());
  expect(await writer.status(id), 'the sport editor cannot').toBe('waiting');

  await (await enter(newsroom, 'editor')).approve(id, tomorrow());
  expect(await writer.status(id), 'the economy editor can').toBe('approved');
});

rule('3', 'an editor sends back only in their own category', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const id = await writer.submit(draft({ category: 'economy' }));
  await (await enter(newsroom, 'otherEditor')).sendBack(id, 'Not mine.');
  expect(await writer.status(id), 'the sport editor cannot').toBe('waiting');

  await (await enter(newsroom, 'editor')).sendBack(id, 'Add a source.');
  expect(await writer.status(id), 'the economy editor can').toBe('needs_changes');
});

rule('3', 'an editor also covers the subcategories', async ({ newsroom }) => {
  const writer = await enter(newsroom, 'writer');
  const id = await writer.submit(draft({ category: 'finance' }));
  await (await enter(newsroom, 'editor')).approve(id, tomorrow());
  expect(await writer.status(id)).toBe('approved');
});

rule('4', 'a deactivated user cannot log in', async ({ newsroom }) => {
  await enter(newsroom, 'reader');
  expect(await newsroom.logIn('deactivated')).toBeNull();
});

rule('8', 'a visitor who is not signed in cannot upload files', async ({ newsroom }) => {
  const visitor = newsroom.visitor();
  expect(await visitor.upload('page.html', 'text/html', '<p>Hello</p>'), 'a page').toBeNull();
  expect(await visitor.upload('dot.png', 'image/png', 'not really'), 'a picture').toBeNull();
});
