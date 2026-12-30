/** What the suite recorded for both versions, joined rule by rule. */
import v1 from '../suite/v1-expected.json';
import v2 from '../suite/v2-expected.json';

interface Result {
  rule: string;
  test: string;
  status: string;
  path: string[];
}

export type Verdict = 'holds' | 'broken' | 'untested';

export interface RuleResult {
  rule: string;
  title: string;
  known: boolean;
  /** Null for the wire rules, which ask for something the first version never had. */
  first: Verdict | null;
  now: Verdict;
  /** The shortest way found to break it in the first version. */
  path: string[];
}

const RULES: [rule: string, title: string, known?: 'known'][] = [
  ['1', 'An unpublished article is visible only inside the newsroom', 'known'],
  ['2', 'Only its writer can change an article', 'known'],
  ['3', 'Editors act only in their own categories', 'known'],
  ['4', 'A deactivated user cannot come in', 'known'],
  ['5', 'Premium articles open only for a current subscriber'],
  ['6', 'Asking for premium never takes access away', 'known'],
  ['7', 'A scheduled article does not appear before its time', 'known'],
  ['8', 'A visitor who is not signed in cannot upload files', 'known'],
  ['9', 'Every published article opens, with or without tags', 'known'],
  ['10', 'Reading an article raises its view count', 'known'],
  ['11', 'Every internal link on a public page works', 'known'],
  ['12', 'The text of an article cannot run scripts'],
  ['W1', 'Every wire story, and every article made from one, carries its credit'],
  ['W2', 'Reading the same feed twice changes nothing'],
  ['W3', 'A bad feed never damages the stories that are already here'],
  ['W4', 'Nothing in the feed can run as HTML or as a script'],
  ['W5', 'What a visitor changes is never seen outside their own copy'],
];

export const isWireRule = ({ rule }: RuleResult): boolean => rule.startsWith('W');

const of = (results: Result[], rule: string): Result[] =>
  results.filter((result) => result.rule === rule);

function verdict(results: Result[]): Verdict {
  if (results.length === 0) return 'untested';
  return results.every(({ status }) => status === 'pass') ? 'holds' : 'broken';
}

export const RESULTS: RuleResult[] = RULES.map(([rule, title, known]) => ({
  rule,
  title,
  known: known !== undefined,
  first: rule.startsWith('W') ? null : verdict(of(v1, rule)),
  now: verdict(of(v2, rule)),
  path: of(v1, rule).find(({ path }) => path.length > 0)?.path ?? [],
}));

export const SETUP_FAULTS = [
  'The passwords in its database file are stored as plain text, so none of its users can log in.',
  'Its Compose file creates the database twice, so the database stops on its first start.',
  'Its production image does not build.',
  'Pictures uploaded while it runs in Docker are not found afterwards.',
  'Logging in with Facebook ends in a server error.',
];
