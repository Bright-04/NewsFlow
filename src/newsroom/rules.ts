/**
 * Who may do what. Every route asks here, and nothing here reads the database, so each rule can be
 * tested for every person and every article.
 */
import { familyOf, type CategoryId } from './categories';

export type Role = 'reader' | 'writer' | 'editor' | 'admin';
export type Status = 'draft' | 'waiting' | 'needs_changes' | 'approved';
export type Action = 'edit' | 'submit' | 'approve' | 'sendBack' | 'withdraw';

export interface Person {
  id: string;
  name: string;
  role: Role;
  covers: CategoryId[];
  premiumUntil: number | null;
  askedAt: number | null;
  active: boolean;
}

export interface Facts {
  writerId: string;
  category: CategoryId;
  status: Status;
  premium: boolean;
  publishAt: number | null;
}

/** For each action, the statuses it starts from and the one it leads to. Null leaves it as it is. */
export const MOVES: Record<Action, { from: Status[]; to: Status | null }> = {
  edit: { from: ['draft', 'needs_changes'], to: null },
  submit: { from: ['draft', 'needs_changes'], to: 'waiting' },
  approve: { from: ['waiting'], to: 'approved' },
  sendBack: { from: ['waiting'], to: 'needs_changes' },
  withdraw: { from: ['approved'], to: 'needs_changes' },
};

export const isPublic = ({ status, publishAt }: Facts, now: number): boolean =>
  status === 'approved' && publishAt !== null && publishAt <= now;

export const isSubscriber = (person: Person | null, now: number): boolean =>
  person !== null && person.active && person.premiumUntil !== null && person.premiumUntil > now;

const isWriterOf = (person: Person, { writerId }: Facts): boolean =>
  person.role === 'writer' && person.id === writerId;

/** Editors cover whole categories, with everything inside them. Admins cover all of them. */
export const covers = (person: Person, category: CategoryId): boolean =>
  person.role === 'admin' ||
  (person.role === 'editor' && person.covers.some((id) => familyOf(id).includes(category)));

const isInsider = (person: Person | null, article: Facts): boolean =>
  person !== null &&
  person.active &&
  (isWriterOf(person, article) || covers(person, article.category));

/** Whether the article exists as far as this person can tell. */
export const canOpen = (person: Person | null, article: Facts, now: number): boolean =>
  isPublic(article, now) || isInsider(person, article);

/** Whether they get its text, and not only its summary. */
export const canReadText = (person: Person | null, article: Facts, now: number): boolean =>
  isInsider(person, article) ||
  (isPublic(article, now) && (!article.premium || isSubscriber(person, now)));

export function can(person: Person | null, action: Action, article: Facts): boolean {
  if (!person?.active || !MOVES[action].from.includes(article.status)) return false;
  return action === 'edit' || action === 'submit'
    ? isWriterOf(person, article)
    : covers(person, article.category);
}
