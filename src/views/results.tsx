import { isWireRule, RESULTS, SETUP_FAULTS, type RuleResult, type Verdict } from '../results';

const WORDS: Record<Verdict, string> = { holds: 'Holds', broken: 'Broken', untested: 'Not tested' };

const Mark = ({ verdict }: { verdict: Verdict }) => (
  <span class={`verdict verdict-${verdict}`}>{WORDS[verdict]}</span>
);

const Table = ({ rules, both }: { rules: RuleResult[]; both: boolean }) => (
  <table class="results">
    <thead>
      <tr>
        <th scope="col">Rule</th>
        {both && <th scope="col">First version</th>}
        <th scope="col">This version</th>
      </tr>
    </thead>
    <tbody>
      {rules.map(({ rule, title, first, now, path }) => (
        <tr>
          <th scope="row">
            <span class="rule-number">{rule}</span> {title}
            {path.length > 0 && (
              <details>
                <summary>Shortest way to break the first version</summary>
                <ol>
                  {path.map((step) => (
                    <li>{step}</li>
                  ))}
                </ol>
              </details>
            )}
          </th>
          {first && (
            <td data-label="First version">
              <Mark verdict={first} />
            </td>
          )}
          <td data-label="This version">
            <Mark verdict={now} />
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

const list = (rules: RuleResult[]): string => rules.map(({ rule }) => rule).join(', ');

export const Results = () => {
  const shared = RESULTS.filter((rule) => !isWireRule(rule));
  const broken = shared.filter(({ first }) => first === 'broken');
  const held = shared.filter(({ first }) => first === 'holds');
  const unknown = broken.filter(({ known }) => !known);
  const holding = RESULTS.filter(({ now }) => now === 'holds');
  return (
    <div class="results-page">
      <h1 class="page-title">One test suite, two newspapers</h1>
      <p class="intro">
        The first NewsFlow broke {broken.length} of the {shared.length} rules it set out to keep.
        This version keeps {holding.length} of {RESULTS.length}, including five about the wire. Both
        results come from the same tests.
      </p>
      <Table rules={shared} both />

      <h2>How to read this</h2>
      <p>
        Most of the faults were found by hand before the suite was written, so the suite does not
        get the credit for them.{' '}
        {unknown.length > 0 && `It was the first to show rule ${list(unknown)} broken. `}
        The first version already kept rule {list(held)}, so that test has never been seen to catch
        a real fault. This version keeps rule 8 by having no uploads at all.
      </p>
      <p>
        Rules 1, 2, 3, 5 and 6 are also tested with random sequences: made-up people write, approve,
        send back and read in any order, and the rule is checked after every step. When one breaks,
        the suite removes steps until none can go.
      </p>

      <h2>Rules for the wire</h2>
      <p>
        The first version had no wire. These run against a feed that the tests can damage at will.
      </p>
      <Table rules={RESULTS.filter(isWireRule)} both={false} />

      <h2>Faults outside the rules</h2>
      <p>
        These kept the first version from starting or from working fully. The suite works around the
        first two, and changes nothing in its code.
      </p>
      <ul>
        {SETUP_FAULTS.map((fault) => (
          <li>{fault}</li>
        ))}
      </ul>
      <p>
        The tests, and how to run them, are in the{' '}
        <a href="https://github.com/Bright-04/NewsFlow/tree/master/suite">suite folder on GitHub</a>
        .
      </p>
    </div>
  );
};
