/** What readers see. */
import { raw } from 'hono/html';
import { toHtml } from '../markdown';
import { categoryName } from '../newsroom/categories';
import type { Article } from '../newsroom/store';
import { SOURCE } from '../wire/feed';
import type { WireState } from '../wire/wire';
import { Art, Card, Empty, Licence, plural, StatusMark, Time, type Item } from './parts';

const WireNote = ({ wire, now }: { wire: WireState; now: number }) => (
  <p class="wire-note">
    {wire.readAt === null ? (
      'The wire has not been read yet.'
    ) : (
      <>
        Wire last read <Time at={wire.readAt} now={now} />.
        {wire.problem && ' The latest visit failed, so newer stories may be missing.'}
      </>
    )}
  </p>
);

export const Front = ({
  items,
  own,
  wire,
  now,
}: {
  items: Item[];
  own: Item[];
  wire: WireState;
  now: number;
}) => {
  const [lead, ...rest] = items;
  const pictures = rest.slice(0, 4);
  const lines = rest.slice(4, 18);
  return (
    <>
      <h1 class="hidden">Front page</h1>
      {lead ? (
        <div class="front">
          <Card item={lead} now={now} size="lead" />
          <section class="stream" aria-labelledby="stream">
            <h2 id="stream" class="section-title">
              More news
            </h2>
            {lines.length > 0 ? (
              <ol>
                {lines.map((item) => (
                  <li>
                    <Card item={item} now={now} size="line" level={3} />
                  </li>
                ))}
              </ol>
            ) : (
              <p>Nothing else yet.</p>
            )}
            <WireNote wire={wire} now={now} />
          </section>
          <div class="pictures">
            {pictures.map((item) => (
              <Card item={item} now={now} size="picture" />
            ))}
          </div>
        </div>
      ) : (
        <Empty title="No news yet">
          The wire is read once an hour. Until then you can <a href="/enter">enter the newsroom</a>{' '}
          and write something.
        </Empty>
      )}
      {own.length > 0 && (
        <section class="own" aria-labelledby="own">
          <h2 id="own" class="section-title">
            From our own desks
          </h2>
          <div class="row">
            {own.map((item) => (
              <Card item={item} now={now} size="picture" level={3} />
            ))}
          </div>
        </section>
      )}
    </>
  );
};

export const Listing = ({
  title,
  items,
  now,
  empty,
}: {
  title: string;
  items: Item[];
  now: number;
  empty: string;
}) => (
  <>
    <h1 class="page-title">{title}</h1>
    {items.length > 0 ? (
      <div class="listing">
        {items.map((item) => (
          <Card item={item} now={now} size="picture" />
        ))}
      </div>
    ) : (
      <Empty title="Nothing here yet">{empty}</Empty>
    )}
  </>
);

export const SearchPage = ({ words, items, now }: { words: string; items: Item[]; now: number }) =>
  words ? (
    <Listing
      title={`${plural(items.length, 'result')} for “${words}”`}
      items={items}
      now={now}
      empty="Titles and summaries are searched. Try one word instead of several."
    />
  ) : (
    <>
      <h1 class="page-title">Search the news</h1>
      <p>Type a word from a title or a summary in the search field above.</p>
    </>
  );

export const CreditLine = ({ credit }: { credit: NonNullable<Article['credit']> }) => (
  <p class="credit">
    Adapted from{' '}
    <a href={credit.url} rel="external">
      {credit.title}
    </a>{' '}
    by {credit.author}, published by {SOURCE.name} under <Licence />. The text has been changed.
  </p>
);

export const ArticlePage = ({
  article,
  text,
  now,
}: {
  article: Article;
  /** Null when this reader may see only the summary. */
  text: string | null;
  now: number;
}) => {
  const isOut = article.status === 'approved' && article.publishAt! <= now;
  return (
    <article class="article" data-article={article.id}>
      <header>
        <a class="category" href={`/category/${article.category}`}>
          {categoryName(article.category)}
        </a>
        <h1>{article.title}</h1>
        <p class="summary">{article.summary}</p>
        <p class="byline">
          {article.writerName}, NewsFlow{' '}
          {isOut ? (
            <Time at={article.publishAt!} now={now} />
          ) : (
            <StatusMark article={article} now={now} />
          )}
          {article.premium && <span class="premium">Premium</span>}
          {isOut && <span data-views={article.views}>{plural(article.views, 'view')}</span>}
        </p>
      </header>
      <div class="article-art">
        <Art words={article.title} category={article.category} />
      </div>
      {text === null ? (
        <div class="wall">
          <p class="empty-title">The rest is for subscribers</p>
          <p>
            <a href="/enter">Enter the newsroom</a> as Jonas, who has a subscription, to read it. Or
            ask for premium as Mai, then grant it as Sofia, the admin.
          </p>
        </div>
      ) : (
        <div class="text">{raw(toHtml(text))}</div>
      )}
      <footer>
        {article.credit && <CreditLine credit={article.credit} />}
        {article.tags.length > 0 && (
          <p class="tags">
            Tags:{' '}
            {article.tags.map((tag) => (
              <a href={`/tag/${encodeURIComponent(tag)}`}>{tag}</a>
            ))}
          </p>
        )}
      </footer>
    </article>
  );
};

export const About = () => (
  <div class="article">
    <header>
      <h1>About NewsFlow</h1>
      <p class="summary">
        A newspaper that runs without a server, and a test suite that tries hard to break it.
      </p>
    </header>
    <div class="text">
      <p>
        NewsFlow began as a class project at HCMC University of Technology and Education, by Đặng
        Hữu Lộc, Nguyễn Nhật Quang, Nguyễn Quang Sáng, Hồ Thành Đạt and Nguyễn Gia Huy. Quang has
        kept working on it since: first its look, then a test suite, and then this version.
      </p>
      <h2>The news</h2>
      <p>
        Every hour the site reads the feed of <a href="https://globalvoices.org">{SOURCE.name}</a>.
        It shows titles and summaries under <Licence />, with the author and a link to the full
        story.
      </p>
      <h2>The newsroom</h2>
      <p>
        When you <a href="/enter">enter the newsroom</a>, you get a copy that only you can see.
        Write, edit and publish as you like. It is deleted after a day. There are no accounts and no
        passwords, and the only cookie is the one that remembers your copy.
      </p>
      <h2>The tests</h2>
      <p>
        One suite of rules runs against the first version and this one. The{' '}
        <a href="/results">results</a> show what each of them does.
      </p>
      <p>
        The code is on <a href="https://github.com/Bright-04/NewsFlow">GitHub</a>. The typefaces are
        Schibsted Grotesk and Newsreader, both under the SIL Open Font License.
      </p>
    </div>
  </div>
);

export const Message = ({
  title,
  text,
  link,
}: {
  title: string;
  text: string;
  link?: [string, string];
}) => (
  <div class="message">
    <h1 class="page-title">{title}</h1>
    <p>{text}</p>
    <p>
      <a href={link?.[0] ?? '/'}>{link?.[1] ?? 'Go to the front page'}</a>
    </p>
  </div>
);
