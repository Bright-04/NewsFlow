import { defineConfig } from '@playwright/test';
import { target, V2_URL } from './src/target.ts';

const shared = defineConfig({
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: `report/playwright-${target}.json` }]],
  outputDir: `report/artifacts-${target}`,
});

export default target === 'v1'
  ? // v1 has one database, reset before each test.
    defineConfig(shared, { testDir: 'rules', workers: 1 })
  : defineConfig(shared, {
      // Each test has a workspace of its own, so they do not get in each other's way.
      fullyParallel: true,
      workers: 4,
      projects: [
        { name: 'shared', testDir: 'rules' },
        // There is one wire, so its rules take turns.
        { name: 'wire', testDir: 'wire', fullyParallel: false },
      ],
      webServer: {
        command: 'node src/v2/serve.ts',
        url: V2_URL,
        reuseExistingServer: false,
        timeout: 60_000,
      },
    });
