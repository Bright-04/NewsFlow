import { SetupError, type Draft, type Newsroom, type Person, type Session } from './newsroom.ts';

let count = 0;

/** A draft that no other test will confuse with its own. */
export function draft(changes: Partial<Draft> = {}): Draft {
  const id = `${process.pid}x${++count}`;
  return {
    title: `Title ${id}`,
    summary: `Summary ${id}`,
    text: `Text ${id}.`,
    category: 'economy',
    // Every article has a tag unless a rule is about having none.
    tags: ['banks'],
    premium: false,
    ...changes,
  };
}

/** Logs in someone who must be able to. */
export async function enter(newsroom: Newsroom, person: Person): Promise<Session> {
  const session = await newsroom.logIn(person);
  if (!session) throw new SetupError(`${person} could not log in`);
  return session;
}

const MINUTE = 60_000;
export const minutesFromNow = (minutes: number): Date => new Date(Date.now() + minutes * MINUTE);
export const yesterday = (): Date => minutesFromNow(-24 * 60);
export const tomorrow = (): Date => minutesFromNow(24 * 60);
