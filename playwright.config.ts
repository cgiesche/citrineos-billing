import { defineConfig, devices } from '@playwright/test'

/**
 * The Playwright suite (spec section 16): the main flow in a real browser
 * against the built application, once at desktop width and once at phone
 * width. `pnpm test:e2e` builds the web UI first. Each test starts an
 * application of its own (`test/e2e/stack.ts`), so there is no `webServer`.
 */
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 60_000,
  use: {
    // The texts the suite looks for are those of the German catalogue.
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    // A phone as Chromium shows it: narrow, touch, mobile user agent.
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
})
