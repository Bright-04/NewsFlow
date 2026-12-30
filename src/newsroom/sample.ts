/** The people and articles that every workspace starts with. The articles are about NewsFlow. */
import type { CategoryId } from './categories';
import type { Role, Status } from './rules';

const DAY = 86_400_000;

export interface SamplePerson {
  id: string;
  name: string;
  role: Role;
  /** One line on what trying this person shows. */
  about: string;
  covers?: CategoryId[];
  /** Days of premium left. Negative once it has run out. */
  premium?: number;
  inactive?: true;
}

export const PEOPLE: SamplePerson[] = [
  { id: 'reader', name: 'Mai Tran', role: 'reader', about: 'Reads for free. Can ask for premium.' },
  {
    id: 'subscriber',
    name: 'Jonas Weber',
    role: 'reader',
    about: 'Pays for premium, so every article opens.',
    premium: 30,
  },
  {
    id: 'lapsed',
    name: 'Amara Okafor',
    role: 'reader',
    about: 'Paid until last week. Premium articles are closed again.',
    premium: -7,
  },
  {
    id: 'writer',
    name: 'Linh Pham',
    role: 'writer',
    about: 'Writes articles, from scratch or from a wire story.',
  },
  {
    id: 'otherWriter',
    name: 'Tomás Rivera',
    role: 'writer',
    about: "Another writer. Cannot touch Linh's articles.",
  },
  {
    id: 'editor',
    name: 'Grace Mbeki',
    role: 'editor',
    about: 'Decides on world, politics and economy.',
    covers: ['world', 'politics', 'economy'],
  },
  {
    id: 'otherEditor',
    name: 'Henrik Lund',
    role: 'editor',
    about: 'Decides on culture, science and sport.',
    covers: ['culture', 'science', 'sport'],
  },
  {
    id: 'admin',
    name: 'Sofia Rossi',
    role: 'admin',
    about: 'Grants premium, switches accounts off, and can stand in for any editor.',
  },
  {
    id: 'deactivated',
    name: 'Victor Lang',
    role: 'reader',
    about: 'Switched off by the admin. Cannot come in.',
    inactive: true,
  },
];

export interface SampleArticle {
  by: 'writer' | 'otherWriter';
  title: string;
  summary: string;
  text: string;
  category: CategoryId;
  tags: string[];
  premium?: true;
  status: Status;
  /** Milliseconds between publishing and the moment the workspace is made. */
  age?: number;
  /** What an editor said when sending it back. */
  note?: string;
}

export const ARTICLES: SampleArticle[] = [
  {
    by: 'writer',
    title: 'Random writers, editors and readers broke eleven rules out of twelve',
    summary:
      'We let simulated staff loose on the first NewsFlow. Most faults needed three steps or fewer.',
    text: `The first NewsFlow was a class project by five students. It worked in the demo. Then a test suite let made-up writers, editors and readers act in random order, and checked after every step what each of them could see.

## The shortest path

When a random run breaks a rule, the suite removes steps until nothing more can go. One fault came down to this:

1. A writer submits a premium article.
2. A subscriber, who already pays, asks for premium.
3. An editor approves the article.
4. The subscriber cannot read it.

Asking for premium had overwritten the subscription. Nobody would think to test a paying reader pressing a button meant for others. A random one presses it sooner or later.

## The same tests, twice

The suite runs unchanged against the first version and this one. The [results page](/results) shows both, rule by rule.`,
    category: 'science',
    tags: ['testing', 'newsflow'],
    status: 'approved',
    age: 3 * 3_600_000,
  },
  {
    by: 'otherWriter',
    title: 'Where the news on the front page comes from',
    summary:
      'The wire is Global Voices, whose writers let others republish their work. Every story names them.',
    text: `NewsFlow has no reporters. Its wire comes from [Global Voices](https://globalvoices.org), a community of writers and translators who publish under a licence that lets others reuse their work, as long as they are credited.

## What we show

For each story: the title, the author, a summary, and a link to the original. We do not copy the article or its pictures, because some of them belong to other people.

## When the feed misbehaves

A feed can be down, cut short or full of surprises. A bad visit never removes a story that is already here. A story without an author or a link is left out, because it could not be credited.`,
    category: 'world',
    tags: ['wire', 'newsflow'],
    status: 'approved',
    age: 9 * 3_600_000,
  },
  {
    by: 'writer',
    title: 'What it costs to run a newspaper without a server',
    summary:
      'Nothing, so far. Here is what that rules out, and what happens when a limit is reached.',
    text: `This newspaper runs on the free plan of a cloud provider. There is no server that waits for readers. Code runs when a page is asked for, and stops.

## What that rules out

A page gets ten milliseconds of computing time. That is plenty for reading a few articles from a database and far too little for storing passwords safely, so there are no passwords. You pick a person and come in.

## When a limit is reached

The site stops answering until the next day. That is a deliberate choice: a small newspaper can live with a quiet evening, but not with a surprise bill.`,
    category: 'economy',
    tags: ['cloud', 'newsflow'],
    status: 'approved',
    age: 26 * 3_600_000,
  },
  {
    by: 'otherWriter',
    title: 'Every story here is printed in two inks',
    summary:
      'The pictures are drawn from the headline itself. Change one letter and the print changes.',
    text: `Colour printing puts one ink over another. Where blue covers yellow you see green, although no green ink was used.

The pictures on this site borrow the idea. Each category has two inks and a way of drawing. The headline decides the rest: how many shapes, how large, and where they overlap.

## Why not photographs

Photographs belong to photographers, and a news feed rarely says to whom. A drawing made from the words of the story raises no such question. It also weighs less than this paragraph.`,
    category: 'culture',
    tags: ['design', 'newsflow'],
    premium: true,
    status: 'approved',
    age: 50 * 3_600_000,
  },
  {
    by: 'writer',
    title: 'Two editors, one article, one decision',
    summary: 'What happens when two people decide on the same article in the same second.',
    text: `An article waits for a decision. Two editors have it open. One approves it, and the other sends it back.

The second decision does nothing. Each one says which status it expects, and the database changes the article only if that is still true. The note in the article's history is written in the same step, so there is never a decision without a record of who made it.`,
    category: 'politics',
    tags: ['newsflow'],
    status: 'waiting',
  },
  {
    by: 'writer',
    title: 'A newspaper that works without scripts',
    summary: 'No code runs in your browser on this site. Here is what that takes.',
    text: `Every page here is finished before it reaches you. There is nothing to load afterwards and nothing to switch off.

It also makes one kind of attack pointless. If an article could smuggle in a script, your browser would refuse to run it.`,
    category: 'science',
    tags: ['web', 'newsflow'],
    status: 'needs_changes',
    note: 'Good start. Please add how forms work without scripts.',
  },
  {
    by: 'otherWriter',
    title: 'Notes for a piece on small stadiums',
    summary: 'Unfinished. Only the writer and the editors can see it.',
    text: `Questions to answer first:

- Who fills a small stadium on a weekday?
- What does the grass cost?`,
    category: 'sport',
    tags: ['football'],
    status: 'draft',
  },
];

export const premiumUntil = ({ premium }: SamplePerson, now: number): number | null =>
  premium === undefined ? null : now + premium * DAY;
