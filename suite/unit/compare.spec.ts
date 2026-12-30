import { expect, test } from '@playwright/test';
import { differences, summarise, type Result } from '../src/compare.ts';

interface Outcome {
  status: string;
  errors?: { message: string }[];
  attachments?: { name: string; body?: string }[];
}

const report = (title: string, outcome: Outcome, rule = '6') => ({
  errors: [],
  suites: [
    {
      title: 'premium.spec.ts',
      specs: [],
      suites: [
        {
          title: 'inner',
          specs: [
            {
              title,
              tests: [{ annotations: [{ type: 'rule', description: rule }], results: [outcome] }],
            },
          ],
        },
      ],
    },
  ],
});

const statusOf = (outcome: Outcome) => summarise(report('Rule 6: x', outcome))[0]!.status;
const failed = (message: string): Outcome => ({ status: 'failed', errors: [{ message }] });

test('a passing test is a pass', () => {
  expect(summarise(report('Rule 6: x', { status: 'passed' }))).toEqual([
    { rule: '6', test: 'Rule 6: x', status: 'pass', path: [] },
  ]);
});

test('only a broken assertion or a broken sequence is a fail', () => {
  expect(statusOf(failed('Error: after asking\n\nexpect(received).toContain(expected)'))).toBe(
    'fail',
  );
  expect(statusOf(failed('Error: \u001b[2mexpect(\u001b[22mreceived).toBeNull()'))).toBe('fail');
  expect(statusOf(failed('BrokenRule: a visitor can read article 1'))).toBe('fail');
});

test('anything else that stops a test is an error', () => {
  expect(statusOf(failed('SetupError: Not so: x\n[cause]: expect(received).toBe(1)'))).toBe(
    'error',
  );
  expect(statusOf(failed('TypeError: x is not a function'))).toBe('error');
  expect(statusOf({ status: 'timedOut', errors: [{ message: 'Test timeout' }] })).toBe('error');
  expect(statusOf({ status: 'skipped' })).toBe('error');
  expect(
    statusOf({
      status: 'failed',
      errors: [{ message: 'Error: expect(received).toBe(1)' }, { message: 'Error: teardown' }],
    }),
  ).toBe('error');
});

test('the path of a broken sequence is kept', () => {
  const body = Buffer.from(JSON.stringify(['one', 'two'])).toString('base64');
  const outcome = { ...failed('BrokenRule: x'), attachments: [{ name: 'path', body }] };
  expect(summarise(report('Rule 6: x', outcome))[0]!.path).toEqual(['one', 'two']);
});

test('a run that could not load its tests is refused', () => {
  expect(() => summarise({ errors: [{ message: 'SyntaxError: no' }], suites: [] })).toThrow(
    'SyntaxError: no',
  );
});

const result = (name: string, status: Result['status'], path: string[] = []): Result => ({
  rule: '1',
  test: name,
  status,
  path,
});

test('equal results have no differences, whatever their paths', () => {
  expect(
    differences(
      [result('a', 'fail', ['one']), result('b', 'pass')],
      [result('b', 'pass'), result('a', 'fail', ['two'])],
    ),
  ).toEqual([]);
});

test('every kind of change is a difference', () => {
  const change = (before: Result[], now: Result[]) => differences(before, now);
  expect(change([result('a', 'fail')], [result('a', 'pass')])).toEqual([
    'a: expected fail, got pass',
  ]);
  expect(change([result('a', 'pass')], [result('a', 'fail')])).toEqual([
    'a: expected pass, got fail',
  ]);
  expect(change([result('a', 'pass')], [])).toEqual(['a: expected pass, did not run']);
  expect(change([], [result('a', 'pass')])).toEqual(['a: not in the recorded results']);
});

test('an error is a difference even if one was recorded', () => {
  expect(differences([result('a', 'error')], [result('a', 'error')])).toEqual([
    'a: could not be tested',
  ]);
});
