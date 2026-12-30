/**
 * Reads the feed. It takes only the fields it needs, by position, because parsing the whole quarter
 * of a megabyte would use much of the ten milliseconds a run may take.
 */
import type { CategoryId } from '../newsroom/categories';

export interface Story {
  guid: string;
  title: string;
  author: string;
  url: string;
  summary: string;
  category: CategoryId;
  publishedAt: number;
}

export interface Feed {
  stories: Story[];
  /** Items left out because they could not be credited, linked or dated. */
  skipped: number;
}

export const SOURCE = {
  name: 'Global Voices',
  host: 'globalvoices.org',
  licence: 'CC BY 3.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/3.0/',
};

const MOST_ITEMS = 50;

/** Global Voices topics, most telling first. A story without any of them is world news. */
const TOPICS: [CategoryId, string[]][] = [
  ['sport', ['Sport']],
  ['science', ['Science', 'Technology', 'Environment', 'Health', 'Disaster']],
  ['economy', ['Economics & Business', 'Labor', 'Development', 'Travel']],
  [
    'culture',
    [
      'Arts & Culture',
      'Film',
      'Music',
      'Literature',
      'Photography',
      'Food',
      'Religion',
      'History',
      'Language',
      'Humor',
    ],
  ],
  [
    'politics',
    [
      'Politics',
      'Governance',
      'Elections',
      'Law',
      'Human Rights',
      'Censorship',
      'Protest',
      'War & Conflict',
    ],
  ],
];

/** The text between a tag and its end, or null. */
function between(xml: string, tag: string): string | null {
  const start = xml.indexOf(`<${tag}`);
  if (start < 0) return null;
  const from = xml.indexOf('>', start) + 1;
  const to = xml.indexOf(`</${tag}>`, from);
  return from > 0 && to >= 0 ? xml.slice(from, to) : null;
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

const decode = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (whole, decimal, hex, name) => {
    if (name) return NAMED[(name as string).toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : Number.parseInt(hex as string, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

/** The field as one line of plain text. Markup in it is dropped, and never comes back as markup. */
function plain(field: string | null, most: number): string {
  if (!field) return '';
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(field);
  const html = cdata ? cdata[1]! : decode(field);
  const text = decode(
    html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' '),
  )
    .replace(/[\u0000-\u001f\u007f\s]+/g, ' ')
    .trim();
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), most / 2)).trimEnd()}…`;
}

function linkOf(item: string): string | null {
  const text = plain(between(item, 'link'), 2000);
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  const ours = url.hostname === SOURCE.host || url.hostname.endsWith(`.${SOURCE.host}`);
  return url.protocol === 'https:' && ours && !url.username && !url.port ? url.href : null;
}

function categoryOf(item: string): CategoryId {
  const topics = new Set<string>();
  for (let at = item.indexOf('<category'); at >= 0; at = item.indexOf('<category', at + 9)) {
    topics.add(plain(between(item.slice(at, at + 400), 'category'), 100));
  }
  return TOPICS.find(([, names]) => names.some((name) => topics.has(name)))?.[0] ?? 'world';
}

export function readFeed(xml: string, now: number): Feed {
  if (!/<rss[\s>]/.test(xml.slice(0, 2000)) || !xml.includes('<channel')) {
    throw new Error('The answer was not a feed.');
  }
  const stories: Story[] = [];
  let skipped = 0;
  let at = 0;
  while (stories.length + skipped < MOST_ITEMS) {
    const start = xml.indexOf('<item', at);
    const end = xml.indexOf('</item>', start);
    // An item that was cut off has no end, and is not an item yet.
    if (start < 0 || end < 0) break;
    at = end;
    // The article itself is by far the longest field, and is not used.
    const whole = xml.slice(start, end);
    const body = whole.indexOf('<content:encoded');
    const bodyEnd = whole.indexOf('</content:encoded>');
    const item = body >= 0 && bodyEnd > body ? whole.slice(0, body) + whole.slice(bodyEnd) : whole;

    const title = plain(between(item, 'title'), 200);
    const author = plain(between(item, 'dc:creator'), 120);
    const url = linkOf(item);
    const publishedAt = Date.parse(plain(between(item, 'pubDate'), 60));
    if (!title || !author || !url || Number.isNaN(publishedAt)) {
      skipped++;
      continue;
    }
    stories.push({
      guid: plain(between(item, 'guid'), 500) || url,
      title,
      author,
      url,
      summary: plain(between(item, 'description'), 400),
      category: categoryOf(item),
      // A date ahead of time would keep the story on top for as long.
      publishedAt: Math.min(publishedAt, now),
    });
  }
  return { stories, skipped };
}
