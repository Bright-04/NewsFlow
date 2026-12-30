import type { Child } from 'hono/jsx';
import { CATEGORIES } from '../newsroom/categories';
import type { Role } from '../newsroom/rules';
import type { Session } from '../newsroom/workspaces';

const DESK: Record<Role, string> = {
  reader: 'Your subscription',
  writer: 'Writing desk',
  editor: 'Editing desk',
  admin: 'Admin desk',
};

const Who = ({ session }: { session: Session | null }) => (
  <div class="who">
    <div class="wrap who-row">
      {session ? (
        <>
          <p>
            {session.person
              ? `You are ${session.person.name}, ${session.person.role}, in your own copy of the newsroom.`
              : 'You are a visitor in your own copy of the newsroom.'}
          </p>
          <nav aria-label="Your desk">
            {session.person && <a href="/desk">{DESK[session.person.role]}</a>}
            <a href="/enter">Switch person</a>
            <form method="post" action="/leave">
              <button class="link">Leave</button>
            </form>
          </nav>
        </>
      ) : (
        <>
          <p>Behind this page is a working newsroom. Try it as a writer, an editor or a reader.</p>
          <nav aria-label="The newsroom">
            <a href="/enter">Enter the newsroom</a>
          </nav>
        </>
      )}
    </div>
  </div>
);

export interface PageProps {
  title: string;
  session: Session | null;
  /** The path of the page, to mark it in the menu. */
  path: string;
  description?: string;
  words?: string;
  children: Child;
}

export const Page = ({ title, session, path, description, words, children }: PageProps) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>
        {title === 'NewsFlow' ? 'NewsFlow, a serverless newspaper' : `${title} | NewsFlow`}
      </title>
      {description && <meta name="description" content={description} />}
      <meta name="color-scheme" content="light dark" />
      <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      <link
        rel="preload"
        href="/fonts/schibsted-grotesk-latin-wght-normal.woff2"
        as="font"
        type="font/woff2"
        crossorigin=""
      />
      <link rel="stylesheet" href="/style.css" />
    </head>
    <body>
      <a class="skip" href="#main">
        Skip to the content
      </a>
      <Who session={session} />
      <header class="wrap masthead">
        <a class="name" href="/" aria-label="NewsFlow, front page">
          News<span>Flow</span>
        </a>
        <form class="search" action="/search" role="search">
          <label class="hidden" for="q">
            Search the news
          </label>
          <input
            id="q"
            name="q"
            type="search"
            value={words}
            placeholder="Search the news"
            maxlength={100}
          />
          <button>Search</button>
        </form>
        <nav class="sections" aria-label="Categories">
          {CATEGORIES.map(({ id, name }) => (
            <a
              href={`/category/${id}`}
              aria-current={path === `/category/${id}` ? 'page' : undefined}
            >
              {name}
            </a>
          ))}
        </nav>
      </header>
      <main id="main" class="wrap" tabindex={-1}>
        {children}
      </main>
      <footer class="foot">
        <div class="wrap foot-row">
          <p>
            NewsFlow is a demonstration newspaper. Its news comes from Global Voices, and its rules
            are tested with random writers, editors and readers.
          </p>
          <nav aria-label="About this site">
            <a href="/about">About</a>
            <a href="/results">Test results</a>
            <a href="https://github.com/Bright-04/NewsFlow">Source code</a>
          </nav>
        </div>
      </footer>
    </body>
  </html>
);
