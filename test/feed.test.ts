import { describe, expect, it } from 'vitest';
import { readFeed } from '../src/wire/feed';

const NOW = Date.parse('2030-01-02T00:00:00Z');

const FIELDS = {
  title: '<title>A river returns</title>',
  link: '<link>https://globalvoices.org/2030/01/01/river/</link>',
  author: '<dc:creator><![CDATA[Ana Ruiz]]></dc:creator>',
  date: '<pubDate>Tue, 01 Jan 2030 10:00:00 +0000</pubDate>',
  topics: '<category><![CDATA[Weblog]]></category><category><![CDATA[Environment]]></category>',
  guid: '<guid isPermaLink="false">https://globalvoices.org/?p=1</guid>',
  summary: '<description><![CDATA[After ten years, water.]]></description>',
  body: '<content:encoded><![CDATA[<title>Not this</title><p>Long</p>]]></content:encoded>',
};

const item = (changes: Partial<Record<keyof typeof FIELDS, string>> = {}): string =>
  `<item>${Object.values({ ...FIELDS, ...changes }).join('\n')}</item>`;

const feed = (...items: string[]): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Global Voices</title>${items.join('')}</channel></rss>`;

const only = (changes: Parameters<typeof item>[0]) =>
  readFeed(feed(item(changes)), NOW).stories[0]!;

describe('a feed', () => {
  it('gives its stories', () => {
    expect(readFeed(feed(item()), NOW)).toEqual({
      stories: [
        {
          guid: 'https://globalvoices.org/?p=1',
          title: 'A river returns',
          author: 'Ana Ruiz',
          url: 'https://globalvoices.org/2030/01/01/river/',
          summary: 'After ten years, water.',
          category: 'science',
          publishedAt: Date.parse('2030-01-01T10:00:00Z'),
        },
      ],
      skipped: 0,
    });
  });

  it.each([
    ['without an author', { author: '' }],
    ['with an empty author', { author: '<dc:creator><![CDATA[ ]]></dc:creator>' }],
    ['without a title', { title: '' }],
    ['without a link', { link: '' }],
    ['with a link that is not https', { link: '<link>http://globalvoices.org/a</link>' }],
    ['with a link that runs code', { link: '<link>javascript:alert(1)//globalvoices.org</link>' }],
    ['with a link elsewhere', { link: '<link>https://globalvoices.org.example.com/a</link>' }],
    [
      'with a link that hides its host',
      { link: '<link>https://globalvoices.org@example.com/</link>' },
    ],
    ['without a date', { date: '' }],
    ['with a date that is none', { date: '<pubDate>yesterday-ish</pubDate>' }],
  ])('leaves out a story %s, and keeps the others', (_, changes) => {
    const { stories, skipped } = readFeed(feed(item(changes), item()), NOW);
    expect(stories).toHaveLength(1);
    expect(skipped).toBe(1);
  });

  it('that was cut off gives the stories that are whole', () => {
    const whole = feed(item(), item());
    expect(readFeed(whole.slice(0, whole.lastIndexOf('<description>')), NOW).stories).toHaveLength(
      1,
    );
  });

  it.each(['', 'Not found', '<html><body>Sorry</body></html>', '{"items":[]}'])(
    'is not made of %j',
    (text) => expect(() => readFeed(text, NOW)).toThrow('not a feed'),
  );
});

describe('a field', () => {
  it('is plain text, whichever way it was written', () => {
    const summary = (text: string) =>
      only({ summary: `<description>${text}</description>` }).summary;
    expect(summary('<![CDATA[Fish &amp; <b>chips</b> &#8217;n&#x2019; peas&hellip;]]>')).toBe(
      'Fish & chips ’n’ peas…',
    );
    expect(summary('Fish &amp;amp; &lt;b&gt;chips&lt;/b&gt;')).toBe('Fish & chips');
    expect(summary('<![CDATA[Before<script>alert(1)</script> after]]>')).toBe('Before after');
  });

  it('that is too long ends at a word', () => {
    const { title } = only({ title: `<title>${'word '.repeat(100)}</title>` });
    expect(title.length).toBeLessThanOrEqual(201);
    expect(title).toMatch(/word…$/);
  });

  it('with a later date than now counts as now', () => {
    expect(only({ date: '<pubDate>Tue, 01 Jan 2040 10:00:00 +0000</pubDate>' }).publishedAt).toBe(
      NOW,
    );
  });

  it('without a guid is known by its link', () => {
    expect(only({ guid: '' }).guid).toBe('https://globalvoices.org/2030/01/01/river/');
  });
});
