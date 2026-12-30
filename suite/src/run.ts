import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { differences, summarise, type Report, type Result } from './compare.ts';
import { assertRunning, suiteRoot } from './v1/state.ts';

const REPORT = `${suiteRoot}report/playwright.json`;
const EXPECTED = `${suiteRoot}v1-expected.json`;

function fail(...lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

const mode = process.argv[2];
if (mode !== 'test' && mode !== 'record') fail('Use: run.ts test | record');

await assertRunning().catch((error: Error) => fail(error.message));

rmSync(REPORT, { force: true });
// Playwright exits with 1 when a rule is broken, which is what v1 is expected to do.
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
spawnSync(process.execPath, [cli, 'test'], { cwd: suiteRoot, stdio: 'inherit' });

const results = summarise(JSON.parse(readFileSync(REPORT, 'utf8')) as Report);
const json = `${JSON.stringify(results, null, 2)}\n`;
writeFileSync(`${suiteRoot}report/v1.json`, json);

if (mode === 'record') {
  const errors = results.filter(({ status }) => status === 'error');
  if (errors.length > 0) fail('Not recorded. Could not be tested:', ...errors.map((e) => e.test));
  writeFileSync(EXPECTED, json);
  console.log(`Recorded ${results.length} results.`);
} else {
  const changes = differences(JSON.parse(readFileSync(EXPECTED, 'utf8')) as Result[], results);
  if (changes.length > 0) fail('', 'v1 no longer gives the recorded results:', ...changes);
  console.log(`\nAll ${results.length} results are as recorded.`);
}
