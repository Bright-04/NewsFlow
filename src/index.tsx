import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { csrf } from 'hono/csrf';
import { secureHeaders } from 'hono/secure-headers';
import { html } from 'hono/html';
import type { Child } from 'hono/jsx';
import { categoryName, isCategory } from './newsroom/categories';
import { LIMITS, readDraft, readTime, textOf } from './newsroom/form';
import {
  can,
  canOpen,
  canReadText,
  covers,
  isPublic,
  type Person,
  type Role,
} from './newsroom/rules';
import { PEOPLE } from './newsroom/sample';
import { Store, type Article, type Draft } from './newsroom/store';
import {
  deleteOldWorkspaces,
  ensurePublic,
  findSession,
  joinWorkspace,
  openWorkspace,
  PUBLIC,
  type Session,
} from './newsroom/workspaces';
import {
  AdminDesk,
  Decide,
  EditingDesk,
  Editor,
  Enter,
  Locked,
  ReadingDesk,
  WritingDesk,
} from './views/desks';
import { Page, type PageProps } from './views/layout';
import { About, ArticlePage, Front, Listing, Message, SearchPage } from './views/paper';
import { merge } from './views/parts';
import { Results } from './views/results';
import { findStory, latestStories, readWire, wireState } from './wire/wire';

type App = {
  Bindings: Env;
  Variables: { now: number; session: Session | null; store: Store };
};
type Ctx = Context<App>;

const COOKIE = 'session';
const DAY = 86_400_000;
const PREMIUM = 30 * DAY;

const app = new Hono<App>();

app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'"],
      formAction: ["'self'"],
      baseUri: ["'none'"],
      frameAncestors: ["'none'"],
    },
    referrerPolicy: 'strict-origin-when-cross-origin',
  }),
);

// Changes are made only by forms on this site, and only so often from one address.
app.post('*', csrf(), bodyLimit({ maxSize: 200_000 }), async (c, next) => {
  const { success } = await c.env.CHANGE_LIMIT.limit({ key: addressOf(c) });
  return success ? next() : tooMany(c);
});

app.use(async (c, next) => {
  const now = Date.now();
  const id = getCookie(c, COOKIE);
  const session = id ? await findSession(c.env.DB, id, now) : null;
  c.set('now', now);
  c.set('session', session);
  c.set('store', new Store(c.env.DB, session?.workspace ?? PUBLIC));
  if (!session) await ensurePublic(c.env.DB, now);
  await next();
  c.header('cache-control', 'private, no-cache');
});

const addressOf = (c: Ctx): string => c.req.header('cf-connecting-ip') ?? 'unknown';

function page(
  c: Ctx,
  props: Omit<PageProps, 'session' | 'path' | 'children'>,
  children: Child,
  status: 200 | 400 | 403 | 404 | 409 | 429 | 500 = 200,
) {
  return c.html(
    html`<!doctype html>${(
        <Page {...props} session={c.get('session') ?? null} path={c.req.path}>
          {children}
        </Page>
      )}`,
    status,
  );
}

const notFound = (c: Ctx) =>
  page(
    c,
    { title: 'Page not found' },
    <Message
      title="There is no such page"
      text="The address may be wrong, or the article may not be published for you."
    />,
    404,
  );

const refused = (c: Ctx, text: string) =>
  page(
    c,
    { title: 'Not allowed' },
    <Message title="You cannot do that" text={text} link={['/enter', 'Switch person']} />,
    403,
  );

const tooMany = (c: Ctx) =>
  page(
    c,
    { title: 'Too many requests' },
    <Message title="That was too fast" text="Wait a minute, then try again." />,
    429,
  );

/** The person, if their role is one of these. */
const staff = (c: Ctx, ...roles: Role[]): Person | null => {
  const person = c.get('session')?.person ?? null;
  return person && roles.includes(person.role) ? person : null;
};

async function articleFrom(c: Ctx): Promise<Article | null> {
  const id = c.req.param('id') ?? '';
  return /^\d{1,9}$/.test(id) ? c.get('store').article(Number(id)) : null;
}

const did = (c: Ctx): string | undefined => c.req.query('did');

// The newspaper

app.get('/', async (c) => {
  const [now, store] = [c.get('now'), c.get('store')];
  const [stories, articles, wire] = await Promise.all([
    latestStories(c.env.DB),
    store.published(now),
    wireState(c.env.DB),
  ]);
  const items = merge(stories, articles).slice(0, 19);
  const shown = new Set(items.map((item) => (item.kind === 'own' ? item.article.id : null)));
  const own = merge(
    [],
    articles.filter(({ id }) => !shown.has(id)),
  ).slice(0, 4);
  return page(
    c,
    {
      title: 'NewsFlow',
      description: 'World news from Global Voices, and a newsroom you can try yourself.',
    },
    <Front items={items} own={own} wire={wire} now={now} />,
  );
});

app.get('/category/:id', async (c) => {
  const category = c.req.param('id');
  if (!isCategory(category)) return notFound(c);
  const now = c.get('now');
  const [stories, articles] = await Promise.all([
    latestStories(c.env.DB, { category }),
    c.get('store').published(now, { category }),
  ]);
  return page(
    c,
    { title: categoryName(category) },
    <Listing
      title={categoryName(category)}
      items={merge(stories, articles)}
      now={now}
      empty="No story in this category in the last sixty days."
    />,
  );
});

app.get('/tag/:tag', async (c) => {
  const [now, tag] = [c.get('now'), c.req.param('tag')];
  const articles = await c.get('store').published(now, { tag });
  if (articles.length === 0) return notFound(c);
  return page(
    c,
    { title: `Tag: ${tag}` },
    <Listing title={`Tagged “${tag}”`} items={merge([], articles)} now={now} empty="" />,
  );
});

app.get('/search', async (c) => {
  const now = c.get('now');
  const words = (c.req.query('q') ?? '').trim().slice(0, 100);
  const [stories, articles] = words
    ? await Promise.all([
        latestStories(c.env.DB, { words }),
        c.get('store').published(now, { words }),
      ])
    : [[], []];
  return page(
    c,
    { title: words ? `Search: ${words}` : 'Search', words },
    <SearchPage words={words} items={merge(stories, articles)} now={now} />,
  );
});

app.get('/articles/:id', async (c) => {
  const [now, session] = [c.get('now'), c.get('session')];
  const person = session?.person ?? null;
  const article = await articleFrom(c);
  if (!article || !canOpen(person, article, now)) return notFound(c);
  // The public newspaper is only read, never written to.
  if (session && isPublic(article, now)) {
    await c.get('store').countView(article.id);
    article.views++;
  }
  const text = canReadText(person, article, now) ? article.text : null;
  return page(
    c,
    { title: article.title, description: article.summary },
    <ArticlePage article={article} text={text} now={now} />,
  );
});

app.get('/about', (c) =>
  page(c, { title: 'About', description: 'What NewsFlow is and who made it.' }, <About />),
);

app.get('/results', (c) =>
  page(
    c,
    {
      title: 'Test results',
      description: 'What one test suite found in the first NewsFlow and in this one.',
    },
    <Results />,
  ),
);

// Coming in, switching and leaving

app.get('/enter', async (c) =>
  page(
    c,
    { title: 'Enter the newsroom' },
    <Enter people={c.get('session') ? await c.get('store').people() : null} />,
  ),
);

app.post('/enter', async (c) => {
  const chosen = textOf(await c.req.parseBody(), 'person');
  const sample = PEOPLE.find(({ id }) => id === chosen);
  if (!sample && chosen !== 'visitor') return notFound(c);
  const session = c.get('session');
  const active = session
    ? !sample || (await c.get('store').person(sample.id))?.active
    : !sample?.inactive;
  if (!active) return refused(c, `The account of ${sample!.name} is switched off.`);

  const person = sample?.id ?? null;
  let id: string;
  if (session) {
    id = await joinWorkspace(c.env.DB, session.workspace, person);
  } else {
    const { success } = await c.env.WORKSPACE_LIMIT.limit({ key: addressOf(c) });
    if (!success) return tooMany(c);
    id = await openWorkspace(c.env.DB, person, c.get('now'));
  }
  setCookie(c, COOKIE, id, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: DAY / 1000,
  });
  return c.redirect(person ? '/desk' : '/', 303);
});

app.post('/leave', (c) => {
  deleteCookie(c, COOKIE, { path: '/', secure: true });
  return c.redirect('/', 303);
});

// The desks

app.use('/desk/*', async (c, next) =>
  c.get('session')?.person ? next() : c.redirect('/enter', 303),
);

app.get('/desk', async (c) => {
  const [person, now, store] = [c.get('session')!.person!, c.get('now'), c.get('store')];
  if (person.role === 'editor') return c.redirect('/desk/editing', 303);
  if (person.role === 'writer') {
    const [articles, stories] = await Promise.all([
      store.writtenBy(person.id),
      latestStories(c.env.DB, { limit: 12 }),
    ]);
    return page(
      c,
      { title: 'Writing desk' },
      <WritingDesk articles={articles} stories={stories} now={now} />,
    );
  }
  if (person.role === 'admin') {
    return page(
      c,
      { title: 'Admin desk' },
      <AdminDesk people={await store.people()} now={now} done={did(c)} />,
    );
  }
  return page(
    c,
    { title: 'Your subscription' },
    <ReadingDesk person={person} now={now} done={did(c)} />,
  );
});

const EMPTY: Draft = {
  title: '',
  summary: '',
  text: '',
  category: 'world',
  tags: [],
  premium: false,
};
const NOT_WRITER = 'Only writers have a writing desk.';

app.get('/desk/writing/new', (c) =>
  staff(c, 'writer')
    ? page(
        c,
        { title: 'Write an article' },
        <Editor id={null} draft={EMPTY} credit={null} history={[]} />,
      )
    : refused(c, NOT_WRITER),
);

app.post('/desk/writing/:id?', async (c) => {
  const [now, store, person] = [c.get('now'), c.get('store'), staff(c, 'writer')];
  if (!person) return refused(c, NOT_WRITER);
  const existing = c.req.param('id') === undefined ? null : await articleFrom(c);
  if (c.req.param('id') !== undefined) {
    if (!existing || existing.writerId !== person.id) return notFound(c);
    if (!can(person, 'edit', existing)) {
      return refused(c, 'The article has left your hands. You can change it if it is sent back.');
    }
  }

  const fields = await c.req.parseBody();
  const finished = textOf(fields, 'then') === 'submit';
  const { draft, problems } = readDraft(fields, { finished });
  if (Object.keys(problems).length > 0) {
    return page(
      c,
      { title: 'Not saved yet' },
      <Editor
        id={existing?.id ?? null}
        draft={draft}
        credit={existing?.credit ?? null}
        history={existing ? await store.history(existing.id) : []}
        problems={problems}
      />,
      400,
    );
  }

  let id: number;
  if (existing) {
    id = existing.id;
    if (!(await store.edit(id, draft, now))) return notFound(c);
  } else {
    id = await store.create(person.id, draft, null, now);
  }
  if (finished) await store.move((await store.article(id))!, 'submit', person.id, now);
  return c.redirect(`/desk/writing/${id}?did=${finished ? 'submitted' : 'saved'}`, 303);
});

app.get('/desk/writing/:id', async (c) => {
  const person = staff(c, 'writer');
  if (!person) return refused(c, NOT_WRITER);
  const article = await articleFrom(c);
  if (!article || article.writerId !== person.id) return notFound(c);
  const history = await c.get('store').history(article.id);
  return page(
    c,
    { title: article.title },
    can(person, 'edit', article) ? (
      <Editor
        id={article.id}
        draft={article}
        credit={article.credit}
        history={history}
        done={did(c)}
      />
    ) : (
      <Locked article={article} history={history} now={c.get('now')} done={did(c)} />
    ),
  );
});

app.post('/desk/wire', async (c) => {
  const person = staff(c, 'writer');
  if (!person) return refused(c, NOT_WRITER);
  const story = await findStory(c.env.DB, textOf(await c.req.parseBody(), 'guid'));
  if (!story) return notFound(c);
  const { title, author, url, summary, category } = story;
  const id = await c.get('store').create(
    person.id,
    {
      ...EMPTY,
      title: title.slice(0, LIMITS.title),
      summary: summary.slice(0, LIMITS.summary),
      category,
    },
    { title, author, url },
    c.get('now'),
  );
  return c.redirect(`/desk/writing/${id}?did=started`, 303);
});

const NOT_EDITOR = 'Only editors and the admin decide on articles.';

app.get('/desk/editing', async (c) => {
  const person = staff(c, 'editor', 'admin');
  if (!person) return refused(c, NOT_EDITOR);
  const articles = (await c.get('store').submitted()).filter(({ category }) =>
    covers(person, category),
  );
  return page(
    c,
    { title: 'Editing desk' },
    <EditingDesk person={person} articles={articles} now={c.get('now')} done={did(c)} />,
  );
});

app.get('/desk/editing/:id', async (c) => {
  const person = staff(c, 'editor', 'admin');
  if (!person) return refused(c, NOT_EDITOR);
  const article = await articleFrom(c);
  if (!article || !covers(person, article.category)) return notFound(c);
  return decide(c, person, article);
});

async function decide(c: Ctx, person: Person, article: Article, problem?: string) {
  const history = await c.get('store').history(article.id);
  return page(
    c,
    { title: `Decide: ${article.title}` },
    <Decide
      person={person}
      article={article}
      history={history}
      now={c.get('now')}
      problem={problem}
    />,
    problem ? 409 : 200,
  );
}

const DECISIONS = { approve: 'approved', sendBack: 'sentBack', withdraw: 'withdrawn' } as const;

app.post('/desk/editing/:id', async (c) => {
  const [now, store, person] = [c.get('now'), c.get('store'), staff(c, 'editor', 'admin')];
  if (!person) return refused(c, NOT_EDITOR);
  const article = await articleFrom(c);
  if (!article || !covers(person, article.category)) return notFound(c);

  const fields = await c.req.parseBody();
  const action = textOf(fields, 'decision');
  if (!Object.hasOwn(DECISIONS, action)) return notFound(c);
  const decision = action as keyof typeof DECISIONS;

  // The form says which version it showed, so nobody approves a text they have not seen.
  const version = textOf(fields, 'version');
  const stale = version !== '' && version !== String(article.updatedAt);
  const CHANGED = 'The article changed while you had it open. This is how it is now.';
  if (stale || !can(person, decision, article)) return decide(c, person, article, CHANGED);

  const note = textOf(fields, 'note').slice(0, LIMITS.note);
  if (decision !== 'approve' && !note) {
    return decide(c, person, article, 'Tell the writer what should change.');
  }
  const publishAt = decision === 'approve' ? readTime(textOf(fields, 'at'), now) : null;
  if (decision === 'approve' && publishAt === null) {
    return decide(c, person, article, 'That is not a date and time.');
  }
  if (!(await store.move(article, decision, person.id, now, { note, publishAt }))) {
    return decide(c, person, (await store.article(article.id))!, CHANGED);
  }
  return c.redirect(`/desk/editing?did=${DECISIONS[decision]}`, 303);
});

app.post('/desk/admin/people/:id', async (c) => {
  if (!staff(c, 'admin')) return refused(c, 'Only the admin manages people.');
  const [store, action] = [c.get('store'), textOf(await c.req.parseBody(), 'do')];
  const person = await store.person(c.req.param('id'));
  if (!person) return notFound(c);
  if (action === 'grant' && person.role === 'reader') {
    await store.grantPremium(person.id, c.get('now') + PREMIUM);
    return c.redirect('/desk?did=granted', 303);
  }
  // Without an admin nobody could switch anyone back on.
  if ((action === 'activate' || action === 'deactivate') && person.role !== 'admin') {
    await store.setActive(person.id, action === 'activate');
    return c.redirect(`/desk?did=${action}d`, 303);
  }
  return notFound(c);
});

app.post('/desk/premium', async (c) => {
  const person = staff(c, 'reader');
  if (!person) return refused(c, 'Only readers ask for premium.');
  await c.get('store').askPremium(person.id, c.get('now'));
  return c.redirect('/desk?did=asked', 303);
});

app.notFound(notFound);

app.onError((error, c) => {
  if ('getResponse' in error) return error.getResponse();
  console.error(error);
  return page(
    c,
    { title: 'Something went wrong' },
    <Message
      title="Something went wrong"
      text="Your last step may not have been saved. Try it again."
    />,
    500,
  );
});

export default {
  fetch: app.fetch,
  async scheduled({ cron, scheduledTime }, env) {
    if (cron === '7 * * * *') await readWire(env.DB, env.WIRE_URL, scheduledTime);
    else await deleteOldWorkspaces(env.DB, scheduledTime);
  },
} satisfies ExportedHandler<Env>;
