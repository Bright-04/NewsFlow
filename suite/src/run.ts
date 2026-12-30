import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { differences, summarise, type Report, type Result } from './compare.ts';
import { assertRunning, suiteRoot } from './v1/state.ts';

function fail(...lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

const [version, mode] = process.argv.slice(2);
if ((version !== 'v1' && version !== 'v2') || (mode !== 'test' && mode !== 'record')) {
  fail('Use: run.ts v1 | v2 test | record');
}
const REPORT = `${suiteRoot}report/playwright-${version}.json`;
const EXPECTED = `${suiteRoot}${version}-expected.json`;

// v2 is started by Playwright itself.
if (version === 'v1') await assertRunning().catch((error: Error) => fail(error.message));

rmSync(REPORT, { force: true });
// Playwright exits with 1 when a rule is broken, which is what v1 is expected to do.
const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
spawnSync(process.execPath, [cli, 'test'], {
  cwd: suiteRoot,
  stdio: 'inherit',
  env: { ...process.env, NEWSROOM: version },
});

const results = summarise(JSON.parse(readFileSync(REPORT, 'utf8')) as Report);
const json = `${JSON.stringify(results, null, 2)}\n`;
writeFileSync(`${suiteRoot}report/${version}.json`, json);

if (mode === 'record') {
  const errors = results.filter(({ status }) => status === 'error');
  if (errors.length > 0) fail('Not recorded. Could not be tested:', ...errors.map((e) => e.test));
  writeFileSync(EXPECTED, json);
  console.log(`Recorded ${results.length} results.`);
} else {
  const changes = differences(JSON.parse(readFileSync(EXPECTED, 'utf8')) as Result[], results);
  if (changes.length > 0) fail('', `${version} no longer gives the recorded results:`, ...changes);
  console.log(`\nAll ${results.length} results are as recorded.`);
}
