/** Turns what a form sent into something the newsroom can use, or says what is wrong with it. */
import { isCategory } from './categories';
import type { Draft } from './store';

export const LIMITS = { title: 150, summary: 400, text: 20_000, tags: 5, tag: 30, note: 1000 };

export type Problems = Partial<Record<keyof Draft, string>>;

export type Fields = Record<string, unknown>;

/** The field as text with plain line ends. A file or a missing field counts as empty. */
export const textOf = (fields: Fields, name: string): string => {
  const value = fields[name];
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
};

const oneLine = (text: string): string => text.replace(/\s+/g, ' ');

/** A draft may be saved unfinished. Only its title is needed to find it again. */
export function readDraft(
  fields: Fields,
  { finished }: { finished: boolean },
): { draft: Draft; problems: Problems } {
  const category = textOf(fields, 'category');
  const tags = [
    ...new Set(
      textOf(fields, 'tags')
        .split(',')
        .map((tag) => oneLine(tag.trim()).toLowerCase())
        .filter(Boolean),
    ),
  ];
  const draft: Draft = {
    title: oneLine(textOf(fields, 'title')),
    summary: oneLine(textOf(fields, 'summary')),
    text: textOf(fields, 'text'),
    category: isCategory(category) ? category : 'world',
    tags,
    premium: textOf(fields, 'premium') === 'yes',
  };

  const problems: Problems = {};
  for (const name of ['title', 'summary', 'text'] as const) {
    const { length } = draft[name];
    if (length === 0 && (finished || name === 'title')) {
      problems[name] = `Write a ${name} first.`;
    } else if (length > LIMITS[name]) {
      problems[name] =
        `Shorten it to ${LIMITS[name].toLocaleString('en')} characters. It has ${length.toLocaleString('en')}.`;
    }
  }
  if (!isCategory(category)) problems.category = 'Choose a category from the list.';
  if (tags.length > LIMITS.tags) problems.tags = `Keep at most ${LIMITS.tags} tags.`;
  else if (tags.some((tag) => tag.length > LIMITS.tag)) {
    problems.tags = `Keep each tag under ${LIMITS.tag + 1} characters.`;
  }
  return { draft, problems };
}

/** The moment typed into the field, in UTC. Empty means now, and null that it is not a time. */
export function readTime(text: string, now: number): number | null {
  if (text === '') return now;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(text)) return null;
  const at = Date.parse(`${text}Z`);
  return Number.isNaN(at) ? null : at;
}
