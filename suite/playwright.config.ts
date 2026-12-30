import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'rules',
  // v1 has one database, reset before each test.
  workers: 1,
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: 'report/playwright.json' }]],
  outputDir: 'report/artifacts',
});
