import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'unit',
  fullyParallel: true,
  reporter: 'list',
  outputDir: 'report/unit',
});
