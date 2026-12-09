import { defineConfig, devices } from '@playwright/test';
import chromiumConfig from './playwright.config';

export default defineConfig({
  ...chromiumConfig,
  testDir: './tests',
  testMatch: ['**/large-text-reduced-motion.spec.ts', '**/webkit/update-retry.spec.ts'],
  workers: 1,
  outputDir: './test-results-webkit',
  use: {
    baseURL: chromiumConfig.use?.baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{
    // Share the existing small-phone navigation and long-form fixture.
    name: 'small-phone',
    use: { ...devices['iPhone SE'], browserName: 'webkit', viewport: { width: 320, height: 640 } },
  }],
});
