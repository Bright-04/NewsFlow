import * as fc from 'fast-check';
import { draft, enter, tomorrow, yesterday } from './world.ts';
import {
  BrokenRule,
  SetupError,
  type Category,
  type Draft,
  type Newsroom,
  type Person,
  type Session,
  type Status,
} from './newsroom.ts';

export type SequenceRule = '1' | '2' | '3' | '5' | '6';

/**
 * `own` is the article's writer, or the editor of its category. `other` is someone who holds the
 * same role but has no right to this article.
 */
type Actor = 'own' | 'other';

/** `article` counts from the first one submitted, wrapping around. */
export type Step =
  | { do: 'submit'; by: 'writer' | 'otherWriter'; category: Category; premium: boolean }
  | { do: 'revise'; by: Actor; article: number }
  | { do: 'approve'; by: Actor; article: number; when: 'yesterday' | 'tomorrow' }
  | { do: 'sendBack'; by: Actor; article: number }
  | { do: 'requestPremium'; by: 'subscriber' | 'reader' };

/** What the newsroom should hold for one article. */
interface Article {
  number: number;
  id: string;
  by: 'writer' | 'otherWriter';
  draft: Draft;
  status: Status;
  isPublic: boolean;
}

interface Model {
  articles: Article[];
  asked: Set<Person>;
}

type People = Record<Person | 'visitor', Session>;
type Check = (model: Model, people: People) => Promise<void>;

const PEOPLE = [
  'reader',
  'subscriber',
  'lapsed',
  'writer',
  'otherWriter',
  'editor',
  'otherEditor',
] as const;

/** Each rule looks only at its own promise, so one fault cannot be mistaken for another. */
const CHECKS: Record<SequenceRule, Check> = {
  // An unpublished article is visible only inside the newsroom.
  async 1({ articles }, people) {
    for (const { id, number, isPublic, draft, status } of articles) {
      if (isPublic) continue;
      const state = status === 'approved' ? 'scheduled for tomorrow' : status.replace('_', ' ');
      for (const person of ['visitor', 'reader'] as const) {
        if ((await people[person].read(id))?.includes(draft.text)) {
          throw new BrokenRule(`${person} can read article ${number}, which is ${state}`);
        }
      }
      if ((await people.visitor.listed(draft.category)).includes(id)) {
        throw new BrokenRule(`article ${number} is listed to visitors, and it is ${state}`);
      }
    }
  },

  // Only its writer can change an article.
  async 2({ articles }, people) {
    for (const { id, number, by, draft } of articles) {
      const text = await people[by].read(id);
      if (text === null) throw new SetupError(`${by} cannot open article ${number}`);
      if (!text.includes(draft.text)) {
        throw new BrokenRule(`article ${number} no longer has the text its writer gave it`);
      }
    }
  },

  // Editors act only in their category.
  async 3({ articles }, people) {
    for (const { id, number, by, status } of articles) {
      const actual = await people[by].status(id);
      if (actual !== status) {
        const name = actual?.replace('_', ' ') ?? 'missing';
        throw new BrokenRule(`article ${number} is ${name}, not ${status.replace('_', ' ')}`);
      }
    }
  },

  // Premium articles open only for a current subscriber.
  async 5({ articles }, people) {
    for (const { id, number, isPublic, draft } of articles) {
      if (!isPublic || !draft.premium) continue;
      for (const person of ['visitor', 'reader', 'lapsed'] as const) {
        if ((await people[person].read(id))?.includes(draft.text)) {
          throw new BrokenRule(`${person} can read article ${number}, which is premium`);
        }
      }
    }
  },

  // Asking for premium never takes access away.
  async 6({ articles, asked }, people) {
    for (const { id, number, isPublic, draft } of articles) {
      if (!isPublic || !draft.premium) continue;
      if ((await people.subscriber.read(id))?.includes(draft.text)) continue;
      if (!asked.has('subscriber')) throw new SetupError('The subscriber never had access');
      throw new BrokenRule(`subscriber cannot read article ${number}, which is premium`);
    }
  },
};

/**
 * Allowed steps for every rule, plus the forbidden kind that the rule is about. Every sequence starts
 * with an article, and the steps that lead somewhere come up more often, so that few are wasted.
 */
function stepsFor(rule: SequenceRule): fc.Arbitrary<Step[]> {
  const article = fc.nat(2);
  const actors = (forbidden: SequenceRule): fc.Arbitrary<Actor> =>
    rule === forbidden ? fc.constantFrom('own', 'other') : fc.constant('own');

  const submit = fc.record({
    do: fc.constant('submit'),
    by: fc.constantFrom('writer', 'otherWriter'),
    category: fc.constantFrom('economy', 'finance', 'sport'),
    premium: fc.constant(rule === '5' || rule === '6'),
  });
  const approve = fc.record({
    do: fc.constant('approve'),
    by: actors('3'),
    article,
    when: fc.constantFrom('yesterday', 'tomorrow'),
  });
  const sendBack = fc.record({ do: fc.constant('sendBack'), by: actors('3'), article });
  const revise = fc.record({ do: fc.constant('revise'), by: actors('2'), article });
  const requestPremium = fc.record({
    do: fc.constant('requestPremium'),
    by: fc.constantFrom('subscriber', 'reader'),
  });

  const next = fc.oneof(
    { weight: 2, arbitrary: submit },
    { weight: 4, arbitrary: approve },
    { weight: 2, arbitrary: sendBack },
    { weight: 2, arbitrary: revise },
    { weight: 2, arbitrary: requestPremium },
  );
  return fc
    .tuple(submit, fc.array(next, { maxLength: 9, size: 'max' }))
    .map(([first, rest]) => [first, ...rest]);
}

/** Takes one step in the newsroom and the model. Returns it in words, or null when it was skipped. */
async function take(step: Step, model: Model, people: People): Promise<string | null> {
  if (step.do === 'submit') {
    const written = draft({ category: step.category, premium: step.premium });
    const id = await people[step.by].submit(written);
    const number = model.articles.length + 1;
    model.articles.push({
      number,
      id,
      by: step.by,
      draft: written,
      status: 'waiting',
      isPublic: false,
    });
    return `${step.by} submits ${step.premium ? 'a premium' : 'an'} article in ${step.category}`;
  }
  if (step.do === 'requestPremium') {
    await people[step.by].requestPremium();
    model.asked.add(step.by);
    return `${step.by} asks for premium`;
  }

  const article = model.articles[step.article % model.articles.length];
  if (!article) return null;
  const allowed = step.by === 'own';
  const { id, number } = article;

  if (step.do === 'revise') {
    if (allowed && article.status !== 'needs_changes') return null;
    const other = article.by === 'writer' ? 'otherWriter' : 'writer';
    const person = allowed ? article.by : other;
    const revised = { ...article.draft, text: draft().text };
    await people[person].revise(id, revised);
    if (allowed) Object.assign(article, { draft: revised, status: 'waiting' });
    return `${person} revises article ${number}`;
  }

  if (allowed && article.status !== 'waiting') return null;
  const [own, other] =
    article.draft.category === 'sport'
      ? (['otherEditor', 'editor'] as const)
      : (['editor', 'otherEditor'] as const);
  const person = allowed ? own : other;
  if (step.do === 'approve') {
    await people[person].approve(id, step.when === 'yesterday' ? yesterday() : tomorrow());
    if (allowed) {
      Object.assign(article, { status: 'approved', isPublic: step.when === 'yesterday' });
    }
    return `${person} approves article ${number} for ${step.when}`;
  }
  await people[person].sendBack(id, 'Please change this.');
  if (allowed) article.status = 'needs_changes';
  return `${person} sends article ${number} back`;
}

/** Plays the steps from a fresh newsroom. Returns how the rule broke, or null if it held. */
async function play(
  newsroom: Newsroom,
  rule: SequenceRule,
  steps: Step[],
): Promise<string[] | null> {
  await newsroom.reset();
  const people = { visitor: newsroom.visitor() } as People;
  for (const person of PEOPLE) people[person] = await enter(newsroom, person);

  const model: Model = { articles: [], asked: new Set() };
  const path: string[] = [];
  for (const step of steps) {
    const words = await take(step, model, people);
    if (words === null) continue;
    path.push(words);
    try {
      await CHECKS[rule](model, people);
    } catch (error) {
      if (error instanceof BrokenRule) return [...path, error.message];
      throw error;
    }
  }
  return null;
}

/**
 * Enough that a fault is not missed by luck: at 25 runs, a fault three steps deep went unnoticed for
 * 28 of 400 seeds, and at 80 for none.
 */
const RUNS = 80;

/** Looks for a sequence that breaks the rule, and shortens it as far as it will go. */
export async function search(
  newsroom: Newsroom,
  rule: SequenceRule,
  { seed, runs = RUNS }: { seed: number; runs?: number },
): Promise<{ path: string[] } | null> {
  // Shortening goes from failure to shorter failure, so the last one seen is the shortest.
  let last: { path: string[] } | { error: unknown } | null = null;
  const property = fc.property(stepsFor(rule), async (steps) => {
    try {
      const path = await play(newsroom, rule, steps);
      if (path) last = { path };
      return path === null;
    } catch (error) {
      last = { error };
      throw error;
    }
  });
  await fc.assert(property, { seed, numRuns: runs }).catch((error: unknown) => {
    last ??= { error };
  });
  const failure = last as { path: string[] } | { error: unknown } | null;
  if (failure && 'error' in failure) throw failure.error;
  return failure;
}
