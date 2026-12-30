export interface Result {
  rule: string;
  test: string;
  /** `fail` only when the newspaper broke the rule. `error` when the rule could not be judged. */
  status: 'pass' | 'fail' | 'error';
  /** The shortest way found to break the rule, for tests that search for one. */
  path: string[];
}

interface Outcome {
  status: string;
  errors?: { message?: string }[];
  attachments?: { name: string; body?: string }[];
}

interface Suite {
  specs?: {
    title: string;
    tests: { annotations: { type: string; description?: string }[]; results: Outcome[] }[];
  }[];
  suites?: Suite[];
}

/** The parts of Playwright's JSON report that are used here. */
export interface Report {
  errors: { message?: string }[];
  suites: Suite[];
}

const COLOURS = /\u001b\[\d+m/g;

function isBrokenRule(message = ''): boolean {
  const text = message.replace(COLOURS, '');
  return text.startsWith('BrokenRule: ') || (/^Error: /.test(text) && text.includes('expect('));
}

function statusOf({ status, errors = [] }: Outcome): Result['status'] {
  if (status === 'passed') return 'pass';
  const judged = errors.length > 0 && errors.every((error) => isBrokenRule(error.message));
  return status === 'failed' && judged ? 'fail' : 'error';
}

function pathOf({ attachments = [] }: Outcome): string[] {
  const body = attachments.find(({ name }) => name === 'path')?.body;
  return body ? (JSON.parse(Buffer.from(body, 'base64').toString()) as string[]) : [];
}

export function summarise(report: Report): Result[] {
  if (report.errors.length > 0) {
    throw new Error(report.errors.map(({ message }) => message).join('\n'));
  }
  const collect = (suite: Suite): Result[] => [
    ...(suite.specs ?? []).flatMap(({ title, tests }) =>
      tests.map(({ annotations, results }) => {
        const outcome = results.at(-1) ?? { status: 'skipped' };
        return {
          rule: annotations.find(({ type }) => type === 'rule')?.description ?? '',
          test: title,
          status: statusOf(outcome),
          path: pathOf(outcome),
        };
      }),
    ),
    ...(suite.suites ?? []).flatMap(collect),
  ];
  return report.suites.flatMap(collect);
}

/** Every way the results differ from the recorded ones, one line each. */
export function differences(expected: Result[], actual: Result[]): string[] {
  const recorded = new Map(expected.map((result) => [result.test, result.status]));
  const lines = actual.flatMap(({ test, status }) => {
    const before = recorded.get(test);
    recorded.delete(test);
    if (status === 'error') return [`${test}: could not be tested`];
    if (before === undefined) return [`${test}: not in the recorded results`];
    return before === status ? [] : [`${test}: expected ${before}, got ${status}`];
  });
  for (const [test, status] of recorded) lines.push(`${test}: expected ${status}, did not run`);
  return lines;
}
