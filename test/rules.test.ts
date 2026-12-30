import { describe, expect, it } from 'vitest';
import {
  can,
  canOpen,
  canReadText,
  type Action,
  type Facts,
  type Person,
  type Status,
} from '../src/newsroom/rules';

const NOW = 1_000_000;

const person = (id: string, role: Person['role'], more: Partial<Person> = {}): Person => ({
  id,
  name: id,
  role,
  covers: [],
  premiumUntil: null,
  askedAt: null,
  active: true,
  ...more,
});

const people = {
  visitor: null,
  reader: person('reader', 'reader'),
  subscriber: person('subscriber', 'reader', { premiumUntil: NOW + 1 }),
  lapsed: person('lapsed', 'reader', { premiumUntil: NOW }),
  writer: person('writer', 'writer'),
  otherWriter: person('otherWriter', 'writer'),
  editor: person('editor', 'editor', { covers: ['economy'] }),
  otherEditor: person('otherEditor', 'editor', { covers: ['sport'] }),
  admin: person('admin', 'admin'),
  inactiveWriter: person('writer', 'writer', { active: false }),
  inactiveAdmin: person('admin', 'admin', { active: false }),
  inactiveSubscriber: person('subscriber', 'reader', { premiumUntil: NOW + 1, active: false }),
  // Someone who wrote the article before becoming a reader has lost the desk.
  formerWriter: person('writer', 'reader'),
};

const article = (more: Partial<Facts> = {}): Facts => ({
  writerId: 'writer',
  category: 'economy',
  status: 'approved',
  premium: false,
  publishAt: NOW,
  ...more,
});

const who = (allowed: (one: Person | null) => boolean): string[] =>
  Object.entries(people).flatMap(([name, one]) => (allowed(one) ? [name] : []));

const EVERYONE = Object.keys(people);
const INSIDERS = ['writer', 'editor', 'admin'];

describe('opening an article', () => {
  it('is for everyone from its publish time on', () => {
    expect(who((one) => canOpen(one, article(), NOW))).toEqual(EVERYONE);
    expect(who((one) => canOpen(one, article({ publishAt: NOW + 1 }), NOW))).toEqual(INSIDERS);
  });

  it.each<Status>(['draft', 'waiting', 'needs_changes'])('is for insiders when %s', (status) => {
    // Even with a publish time left over from an earlier approval.
    expect(who((one) => canOpen(one, article({ status }), NOW))).toEqual(INSIDERS);
    expect(who((one) => canReadText(one, article({ status }), NOW))).toEqual(INSIDERS);
  });
});

describe('reading the text', () => {
  it('of a premium article is for subscribers and insiders', () => {
    expect(who((one) => canReadText(one, article({ premium: true }), NOW))).toEqual([
      'subscriber',
      ...INSIDERS,
    ]);
  });

  it('of any other article is for everyone', () => {
    expect(who((one) => canReadText(one, article(), NOW))).toEqual(EVERYONE);
  });
});

describe('changing an article', () => {
  const allowed: Record<Action, { who: string[]; when: Status[] }> = {
    edit: { who: ['writer'], when: ['draft', 'needs_changes'] },
    submit: { who: ['writer'], when: ['draft', 'needs_changes'] },
    approve: { who: ['editor', 'admin'], when: ['waiting'] },
    sendBack: { who: ['editor', 'admin'], when: ['waiting'] },
    withdraw: { who: ['editor', 'admin'], when: ['approved'] },
  };

  for (const [action, rule] of Object.entries(allowed) as [Action, (typeof allowed)[Action]][]) {
    it.each<Status>(['draft', 'waiting', 'needs_changes', 'approved'])(
      `${action} follows its rule when %s`,
      (status) => {
        const expected = rule.when.includes(status) ? rule.who : [];
        expect(who((one) => can(one, action, article({ status })))).toEqual(expected);
        // Finance is inside economy, and sport is not.
        expect(who((one) => can(one, action, article({ status, category: 'finance' })))).toEqual(
          expected,
        );
      },
    );
  }

  it('of sport is not for the economy editor', () => {
    const sport = article({ category: 'sport', status: 'waiting' });
    expect(who((one) => can(one, 'approve', sport))).toEqual(['otherEditor', 'admin']);
  });
});
