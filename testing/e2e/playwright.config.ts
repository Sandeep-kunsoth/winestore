import { defineConfig } from '../../frontend/node_modules/@playwright/test';

export default defineConfig({
  testDir:'.',
  fullyParallel:false,
  workers:1,
  timeout:45_000,
  globalTimeout:900_000,
  expect:{timeout:10_000},
  outputDir:'test-results',
  reporter:'list',
  use:{
    channel:process.env['WINES_PLAYWRIGHT_CHANNEL'] || undefined,
    actionTimeout:10_000,
    navigationTimeout:30_000,
    trace:'off',
    launchOptions:{args:['--disable-gpu','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']},
  },
});
