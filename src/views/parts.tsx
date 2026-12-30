import { raw } from 'hono/html';
import type { Child } from 'hono/jsx';
import { artwork } from '../art';
import { categoryName, type CategoryId } from '../newsroom/categories';
import type { Article } from '../newsroom/store';
import type { Status } from '../newsroom/rules';
import { SOURCE, type Story } from '../wire/feed';

const HOUR = 3_600_000;
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

export const plural = (count: number, word: string): string =>
  `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;

function ago(at: number, now: number): string {
  const passed = now - at;
  if (passed < 60_000) return 'just now';
  if (passed < HOUR) return `${plural(Math.floor(passed / 60_000), 'minute')} ago`;
  if (passed < 24 * HOUR) return `${plural(Math.floor(passed / HOUR), 'hour')} ago`;
  return DATE.format(at);
}

export const Time = ({ at, now }: { at: number; now: number }) => (
  <time datetime={new Date(at).toISOString()}>{ago(at, now)}</time>
);

export const Moment = ({ at }: { at: number }) => (
  <time datetime={new Date(at).toISOString()}>{DATE_TIME.format(at)} UTC</time>
);

export const Art = ({ words, category }: { words: string; category: CategoryId }) => (
  <>{raw(artwork(words, category))}</>
);

/** Something on a front page: a story from the wire, or one of our own articles. */
export type Item =
  { kind: 'wire'; at: number; story: Story } | { kind: 'own'; at: number; article: Article };

export const merge = (stories: Story[], articles: Article[]): Item[] =>
  [
    ...articles.map((article): Item => ({ kind: 'own', at: article.publishAt!, article })),
    ...stories.map((story): Item => ({ kind: 'wire', at: story.publishedAt, story })),
  ].sort((a, b) => b.at - a.at);

const contentOf = (item: Item) => (item.kind === 'wire' ? item.story : item.article);

export const Licence = () => (
  <a href={SOURCE.licenceUrl} rel="license">
    {SOURCE.licence}
  </a>
);

const Byline = ({ item, now }: { item: Item; now: number }) => (
  <p class="byline">
    {item.kind === 'wire' ? (
      <>
        {item.story.author} for {SOURCE.name} (<Licence />)
      </>
    ) : (
      <>
        {item.article.writerName}, NewsFlow
        {item.article.premium && <span class="premium">Premium</span>}
      </>
    )}{' '}
    <Time at={item.at} now={now} />
  </p>
);

export const Card = ({
  item,
  now,
  size,
  level = 2,
}: {
  item: Item;
  now: number;
  size: 'lead' | 'picture' | 'line';
  level?: 2 | 3;
}) => {
  const { title, summary, category } = contentOf(item);
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <article class={`card card-${size}`} data-kind={item.kind}>
      {size !== 'line' && (
        <div class="card-art">
          <Art words={title} category={category} />
        </div>
      )}
      <div class="card-words">
        <Heading class="card-title">
          {item.kind === 'wire' ? (
            <a href={item.story.url} rel="external">
              {title}
            </a>
          ) : (
            <a href={`/articles/${item.article.id}`}>{title}</a>
          )}
        </Heading>
        {size !== 'line' && summary && <p class="card-summary">{summary}</p>}
        <Byline item={item} now={now} />
        {size !== 'line' && (
          <a class="category" href={`/category/${category}`}>
            {categoryName(category)}
          </a>
        )}
      </div>
    </article>
  );
};

const STATUS: Record<Status, string> = {
  draft: 'Draft',
  waiting: 'Waiting for an editor',
  needs_changes: 'Needs changes',
  approved: 'Published',
};

export const StatusMark = ({
  article,
  now,
}: {
  article: Pick<Article, 'status' | 'publishAt'>;
  now: number;
}) => {
  const scheduled = article.status === 'approved' && article.publishAt! > now;
  return (
    <span class={`status status-${scheduled ? 'scheduled' : article.status}`}>
      {scheduled ? (
        <>
          Appears <Moment at={article.publishAt!} />
        </>
      ) : (
        STATUS[article.status]
      )}
    </span>
  );
};

export const Empty = ({ title, children }: { title: string; children: Child }) => (
  <div class="empty">
    <p class="empty-title">{title}</p>
    <p>{children}</p>
  </div>
);
