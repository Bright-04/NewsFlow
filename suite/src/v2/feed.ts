/** A news feed that the tests write themselves, served where v2 looks for one. */
import { createServer } from 'node:http';
import { SetupError } from '../newsroom.ts';
import { FEED_PORT, V2_URL } from '../target.ts';

export interface FeedItem {
  id: number;
  title: string;
  author: string;
  summary: string;
  link: string;
  topic: string;
  date: Date;
}

let count = 0;

export function item(changes: Partial<FeedItem> = {}): FeedItem {
  const id = ++count;
  return {
    id,
    title: `Wire title ${id}`,
    author: `Wire author ${id}`,
    summary: `Wire summary ${id}.`,
    link: `https://globalvoices.org/story-${id}/`,
    topic: 'Politics',
    date: new Date(Date.now() - id * 60_000),
    ...changes,
  };
}

const field = (tag: string, text: string): string =>
  `<${tag}><![CDATA[${text.replaceAll(']]>', ']]]]><![CDATA[>')}]]></${tag}>`;

export const feedOf = (items: FeedItem[]): string => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Global Voices</title>
${items
  .map(
    (one) => `<item>
${field('title', one.title)}
<link>${one.link}</link>
${field('dc:creator', one.author)}
<pubDate>${one.date.toUTCString()}</pubDate>
${field('category', one.topic)}
<guid isPermaLink="false">https://globalvoices.org/?p=${one.id}</guid>
${field('description', one.summary)}
${field('content:encoded', '<p>The article itself.</p>')}
</item>`,
  )
  .join('\n')}
</channel></rss>`;

export interface Answer {
  status?: number;
  body: string;
  /** Ends the connection half way. */
  cut?: boolean;
}

export class Feed {
  answer: Answer = { body: feedOf([]) };
  #visits = 0;
  readonly #server = createServer((_, response) => {
    this.#visits++;
    const { status = 200, body, cut } = this.answer;
    const type = { 'content-type': 'application/rss+xml; charset=utf-8' };
    if (cut) {
      response.writeHead(status, { ...type, 'content-length': Buffer.byteLength(body) + 1000 });
      response.write(body, () => response.destroy());
    } else {
      response.writeHead(status, type).end(body);
    }
  });

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.#server.once('error', reject).listen(FEED_PORT, '127.0.0.1', resolve);
    });
  }

  async close(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  /** Runs the hourly job now, and makes sure that it looked at this feed. */
  async read(answer: Answer): Promise<void> {
    this.answer = answer;
    const before = this.#visits;
    const response = await fetch(`${V2_URL}/cdn-cgi/handler/scheduled?cron=7+*+*+*+*`);
    if (!response.ok) throw new SetupError(`The hourly job answered ${response.status}`);
    if (this.#visits === before) throw new SetupError('The hourly job did not read the feed');
  }
}
