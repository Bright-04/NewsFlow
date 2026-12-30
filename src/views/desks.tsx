/** What the people of the newsroom see. Every action is a plain form. */
import { raw } from 'hono/html';
import type { Child } from 'hono/jsx';
import { toHtml } from '../markdown';
import { CATEGORIES, categoryName } from '../newsroom/categories';
import { can, isSubscriber, type Person } from '../newsroom/rules';
import { PEOPLE } from '../newsroom/sample';
import { LIMITS, type Problems } from '../newsroom/form';
import type { Article, Credit, Draft, HistoryEntry } from '../newsroom/store';
import { SOURCE, type Story } from '../wire/feed';
import { CreditLine } from './paper';
import { Empty, Licence, Moment, StatusMark, Time } from './parts';

const DONE: Record<string, string> = {
  saved: 'Draft saved. Only you and the editors can see it.',
  started: 'Draft made from the wire story. Its credit comes with it.',
  submitted: 'Sent to the editors.',
  approved: 'Approved.',
  sentBack: 'Sent back to the writer.',
  withdrawn: 'Taken off the page and sent back to the writer.',
  asked: 'Request sent. An admin can grant it.',
  granted: 'Premium granted for 30 days.',
  activated: 'Account switched on.',
  deactivated: 'Account switched off. It takes effect at once.',
};

export const Done = ({ what }: { what: string | undefined }) =>
  what && Object.hasOwn(DONE, what) ? (
    <p class="done" role="status">
      {DONE[what]}
    </p>
  ) : null;

export const Enter = ({ people }: { people: Person[] | null }) => (
  <>
    <h1 class="page-title">Who do you want to be?</h1>
    <p class="intro">
      You get your own copy of the newsroom. Nobody else sees what you do in it, and it is deleted
      after a day. Switch people as often as you like: write as Linh, then approve it as Grace.
    </p>
    <form method="post" action="/enter" class="people">
      <button name="person" value="visitor" class="person">
        <span class="person-name">A visitor</span>
        <span class="person-role">Not signed in</span>
        <span>Sees your copy of the newspaper as anyone would.</span>
      </button>
      {PEOPLE.map(({ id, name, role, about, inactive }) => {
        const now = people?.find((person) => person.id === id);
        const active = now ? now.active : !inactive;
        return (
          <button name="person" value={id} class={`person person-${role}`} disabled={!active}>
            <span class="person-name">{name}</span>
            <span class="person-role">{active ? role : `${role}, switched off`}</span>
            <span>{about}</span>
          </button>
        );
      })}
    </form>
  </>
);

const Notes = ({ history }: { history: HistoryEntry[] }) =>
  history.length > 0 ? (
    <section class="history" aria-labelledby="history">
      <h2 id="history" class="section-title">
        What happened so far
      </h2>
      <ol>
        {history.map(({ personName, action, note, at }) => (
          <li>
            <p>
              {personName} {ACTED[action]}, <Moment at={at} />
            </p>
            {note && <blockquote>{note}</blockquote>}
          </li>
        ))}
      </ol>
    </section>
  ) : null;

const ACTED: Record<HistoryEntry['action'], string> = {
  edit: 'changed it',
  submit: 'sent it to the editors',
  approve: 'approved it',
  sendBack: 'sent it back',
  withdraw: 'took it off the page',
};

const Rows = ({
  articles,
  now,
  link,
  empty,
}: {
  articles: Article[];
  now: number;
  link: (article: Article) => string;
  empty: Child;
}) =>
  articles.length === 0 ? (
    <p class="none">{empty}</p>
  ) : (
    <ul class="rows">
      {articles.map((article) => (
        <li data-article={article.id} data-status={article.status}>
          <a class="row-title" href={link(article)}>
            {article.title}
          </a>
          <span class="row-about">
            {article.writerName}, {categoryName(article.category)}
          </span>
          <StatusMark article={article} now={now} />
        </li>
      ))}
    </ul>
  );

export const WritingDesk = ({
  articles,
  stories,
  now,
}: {
  articles: Article[];
  stories: Story[];
  now: number;
}) => (
  <>
    <div class="desk-head">
      <h1 class="page-title">Writing desk</h1>
      <a class="button" href="/desk/writing/new">
        Write an article
      </a>
    </div>
    <div class="desk">
      <section aria-labelledby="mine">
        <h2 id="mine" class="section-title">
          Your articles
        </h2>
        <Rows
          articles={articles}
          now={now}
          link={({ id }) => `/desk/writing/${id}`}
          empty="You have not written anything yet."
        />
      </section>
      <section aria-labelledby="wire">
        <h2 id="wire" class="section-title">
          On the wire
        </h2>
        {stories.length === 0 ? (
          <Empty title="The wire is empty">It is read once an hour.</Empty>
        ) : (
          <ul class="wire">
            {stories.map((story) => (
              <li>
                <a href={story.url} rel="external">
                  {story.title}
                </a>
                <p class="byline">
                  {story.author} for {SOURCE.name} (<Licence />){' '}
                  <Time at={story.publishedAt} now={now} />
                </p>
                <form method="post" action="/desk/wire">
                  <button name="guid" value={story.guid} class="quiet">
                    Start an article from this
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  </>
);

const Field = ({
  name,
  label,
  help,
  problem,
  children,
}: {
  name: string;
  label: string;
  help?: string;
  problem: string | undefined;
  children: Child;
}) => (
  <div class="field">
    <label for={name}>{label}</label>
    {help && (
      <p class="help" id={`${name}-help`}>
        {help}
      </p>
    )}
    {children}
    {problem && (
      <p class="problem" id={`${name}-problem`}>
        {problem}
      </p>
    )}
  </div>
);

const describe = (name: string, problem: string | undefined, help = true) => ({
  'aria-describedby':
    [help && `${name}-help`, problem && `${name}-problem`].filter(Boolean).join(' ') || undefined,
  'aria-invalid': problem ? ('true' as const) : undefined,
});

export const Editor = ({
  id,
  draft,
  credit,
  history,
  problems = {},
  done,
}: {
  id: number | null;
  draft: Draft;
  credit: Credit | null;
  history: HistoryEntry[];
  problems?: Problems;
  done?: string | undefined;
}) => (
  <>
    <h1 class="page-title">{id === null ? 'Write an article' : 'Change your article'}</h1>
    <Done what={done} />
    {Object.keys(problems).length > 0 && (
      <p class="problem-top" role="alert">
        Nothing was saved. Please look at the fields marked below.
      </p>
    )}
    <div class="desk">
      <form
        method="post"
        action={id === null ? '/desk/writing' : `/desk/writing/${id}`}
        class="form"
      >
        <Field name="title" label="Title" problem={problems.title}>
          <input
            id="title"
            name="title"
            value={draft.title}
            maxlength={LIMITS.title}
            required
            {...describe('title', problems.title, false)}
          />
        </Field>
        <Field
          name="summary"
          label="Summary"
          help="One or two sentences. Everyone can read it, premium or not."
          problem={problems.summary}
        >
          <textarea
            id="summary"
            name="summary"
            rows={3}
            maxlength={LIMITS.summary}
            required
            {...describe('summary', problems.summary)}
          >
            {draft.summary}
          </textarea>
        </Field>
        <Field
          name="text"
          label="Text"
          help="Markdown works: ## for a heading, - for a list, [words](address) for a link."
          problem={problems.text}
        >
          <textarea
            id="text"
            name="text"
            rows={16}
            maxlength={LIMITS.text}
            required
            {...describe('text', problems.text)}
          >
            {draft.text}
          </textarea>
        </Field>
        <div class="fields">
          <Field name="category" label="Category" problem={problems.category}>
            <select
              id="category"
              name="category"
              {...describe('category', problems.category, false)}
            >
              {CATEGORIES.map(({ id: value, name }) => (
                <option value={value} selected={value === draft.category}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            name="tags"
            label="Tags"
            help="Up to five, separated by commas."
            problem={problems.tags}
          >
            <input
              id="tags"
              name="tags"
              value={draft.tags.join(', ')}
              {...describe('tags', problems.tags)}
            />
          </Field>
        </div>
        <label class="check">
          <input type="checkbox" name="premium" value="yes" checked={draft.premium} />
          Premium: only subscribers can read the text
        </label>
        {credit && (
          <div class="credit-box">
            <CreditLine credit={credit} />
            <p class="help">This line appears under the article and cannot be removed.</p>
          </div>
        )}
        <div class="buttons">
          <button name="then" value="submit" class="button">
            Send to the editors
          </button>
          <button name="then" value="save" class="quiet" formnovalidate>
            Save draft
          </button>
        </div>
      </form>
      <Notes history={history} />
    </div>
  </>
);

/** An article its writer can only look at, because it is with the editors or already out. */
export const Locked = ({
  article,
  history,
  now,
  done,
}: {
  article: Article;
  history: HistoryEntry[];
  now: number;
  done: string | undefined;
}) => (
  <>
    <h1 class="page-title">{article.title}</h1>
    <Done what={done} />
    <p>
      <StatusMark article={article} now={now} />
    </p>
    <p class="intro">
      {article.status === 'waiting'
        ? 'The editors have it. You can change it again if they send it back.'
        : 'It has been approved. If it needs a change, ask an editor to take it off the page.'}{' '}
      <a href={`/articles/${article.id}`}>Read it as it will appear</a>
    </p>
    <Notes history={history} />
  </>
);

export const EditingDesk = ({
  person,
  articles,
  now,
  done,
}: {
  person: Person;
  articles: Article[];
  now: number;
  done: string | undefined;
}) => {
  const link = ({ id }: Article): string => `/desk/editing/${id}`;
  const waiting = articles.filter(({ status }) => status === 'waiting');
  const decided = articles.filter(({ status }) => status !== 'waiting').reverse();
  const area =
    person.role === 'admin' ? 'every category' : person.covers.map(categoryName).join(', ');
  return (
    <>
      <h1 class="page-title">Editing desk</h1>
      <p class="intro">You decide on {area}.</p>
      <Done what={done} />
      <div class="desk">
        <section aria-labelledby="waiting">
          <h2 id="waiting" class="section-title">
            Waiting for you
          </h2>
          <Rows
            articles={waiting}
            now={now}
            link={link}
            empty={
              <>
                Nothing is waiting. <a href="/enter">Switch to a writer</a> to send something in.
              </>
            }
          />
        </section>
        <section aria-labelledby="decided">
          <h2 id="decided" class="section-title">
            Decided
          </h2>
          <Rows articles={decided} now={now} link={link} empty="No decisions yet." />
        </section>
      </div>
    </>
  );
};

export const Decide = ({
  person,
  article,
  history,
  now,
  problem,
}: {
  person: Person;
  article: Article;
  history: HistoryEntry[];
  now: number;
  problem?: string | undefined;
}) => {
  const Hidden = () => <input type="hidden" name="version" value={String(article.updatedAt)} />;
  return (
    <>
      {problem && (
        <p class="problem-top" role="alert">
          {problem}
        </p>
      )}
      <div class="decide">
        <article class="article preview">
          <header>
            <p class="byline">
              {article.writerName}, for {categoryName(article.category)}
              {article.premium && <span class="premium">Premium</span>}
              <StatusMark article={article} now={now} />
            </p>
            <h1>{article.title}</h1>
            <p class="summary">{article.summary}</p>
          </header>
          <div class="text">{raw(toHtml(article.text))}</div>
          <footer>
            {article.credit && <CreditLine credit={article.credit} />}
            {article.tags.length > 0 && <p class="tags">Tags: {article.tags.join(', ')}</p>}
          </footer>
        </article>
        <aside class="decision" aria-label="Your decision">
          {can(person, 'approve', article) && (
            <form method="post" class="form">
              <Hidden />
              <h2 class="section-title">Publish</h2>
              <div class="field">
                <label for="at">Time, in UTC</label>
                <p class="help" id="at-help">
                  Leave it empty to publish now.
                </p>
                <input id="at" name="at" type="datetime-local" aria-describedby="at-help" />
              </div>
              <button name="decision" value="approve" class="button">
                Approve
              </button>
            </form>
          )}
          {can(person, 'sendBack', article) && (
            <form method="post" class="form">
              <Hidden />
              <h2 class="section-title">Ask for changes</h2>
              <div class="field">
                <label for="note">What should change?</label>
                <textarea id="note" name="note" rows={4} maxlength={LIMITS.note} required />
              </div>
              <button name="decision" value="sendBack" class="quiet">
                Send back
              </button>
            </form>
          )}
          {can(person, 'withdraw', article) && (
            <form method="post" class="form">
              <Hidden />
              <h2 class="section-title">Take it off the page</h2>
              <div class="field">
                <label for="note">Why?</label>
                <textarea id="note" name="note" rows={4} maxlength={LIMITS.note} required />
              </div>
              <button name="decision" value="withdraw" class="quiet">
                Take off the page
              </button>
            </form>
          )}
          {article.status === 'needs_changes' && <p>The writer has it now.</p>}
          <Notes history={history} />
        </aside>
      </div>
    </>
  );
};

export const AdminDesk = ({
  people,
  now,
  done,
}: {
  people: Person[];
  now: number;
  done: string | undefined;
}) => {
  const asked = (person: Person): number => (person.askedAt === null ? 1 : 0);
  const sorted = [...people].sort((a, b) => asked(a) - asked(b));
  return (
    <>
      <div class="desk-head">
        <h1 class="page-title">Admin desk</h1>
        <a class="button" href="/desk/editing">
          Stand in for an editor
        </a>
      </div>
      <Done what={done} />
      <ul class="rows staff">
        {sorted.map((person) => (
          <li>
            <span class="row-title">{person.name}</span>
            <span class="row-about">
              {person.role}
              {!person.active && ', switched off'}
              {person.role === 'reader' && person.premiumUntil !== null && (
                <>
                  , premium {isSubscriber({ ...person, active: true }, now) ? 'until' : 'ended'}{' '}
                  <Moment at={person.premiumUntil} />
                </>
              )}
              {person.askedAt !== null && <strong>, asks for premium</strong>}
            </span>
            <form method="post" action={`/desk/admin/people/${person.id}`}>
              {person.role === 'reader' && (
                <button
                  name="do"
                  value="grant"
                  class={person.askedAt === null ? 'quiet' : 'button'}
                >
                  Grant 30 days <span class="hidden">of premium to {person.name}</span>
                </button>
              )}
              {person.role !== 'admin' && (
                <button name="do" value={person.active ? 'deactivate' : 'activate'} class="quiet">
                  Switch {person.active ? 'off' : 'on'} <span class="hidden">{person.name}</span>
                </button>
              )}
            </form>
          </li>
        ))}
      </ul>
    </>
  );
};

export const ReadingDesk = ({
  person,
  now,
  done,
}: {
  person: Person;
  now: number;
  done: string | undefined;
}) => {
  const subscribed = isSubscriber(person, now);
  return (
    <>
      <h1 class="page-title">Your subscription</h1>
      <Done what={done} />
      {subscribed ? (
        <p class="intro">
          You have premium until <Moment at={person.premiumUntil!} />. Every article opens for you.
        </p>
      ) : person.askedAt !== null ? (
        <p class="intro">
          You asked for premium. <a href="/enter">Switch to Sofia, the admin</a>, to grant it.
        </p>
      ) : (
        <>
          <p class="intro">
            {person.premiumUntil === null
              ? 'You read for free. Premium articles show you their summary only.'
              : 'Your premium has ended. Premium articles show you their summary only.'}
          </p>
          <form method="post" action="/desk/premium">
            <button class="button">Ask for premium</button>
          </form>
        </>
      )}
    </>
  );
};
