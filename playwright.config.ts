import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temporary = mkdtempSync(join(tmpdir(), 'rabbittree-web-'));
const port = 4182;
export default defineConfig({
  testDir: './tests/web',
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'small-phone', use: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true } },
  ],
  webServer: {
    command: 'node tests/fixtures/playwright-server.mjs',
    url: `http://127.0.0.1:${port}/api/v1/healthcheck`,
    env: {
      PORT: String(port), DATABASE_PATH: join(temporary, 'fixture.sqlite'),
      UPLOADS_DIR: join(temporary, 'uploads'), NODE_ENV: 'test',
      PUBLIC_URL: `http://127.0.0.1:${port}`,
    },
    reuseExistingServer: false,
  },
});
