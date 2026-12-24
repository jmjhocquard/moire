import { defineConfig, devices } from '@playwright/test';

const PORT = 4334;
const deployed = process.env.MOIRE_URL;
/** Launch options as JSON, for example to use a graphics card, which is much faster. */
const launch = JSON.parse(process.env.MOIRE_LAUNCH ?? '{}');

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Each page draws in software, which keeps a whole CI runner busy.
  workers: process.env.CI ? 1 : 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: deployed ?? `http://localhost:${PORT}/moire/`,
    actionTimeout: 5000,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /mobile\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        launchOptions: launch,
      },
    },
    {
      name: 'mobile',
      testMatch: /(mobile|accessibility)\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        launchOptions: launch,
      },
    },
    {
      name: 'firefox',
      testIgnore: /mobile\.spec\.ts/,
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1440, height: 900 },
        // Without a graphics card, Firefox turns WebGL 2 off unless it is told not to.
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
    {
      name: 'webkit',
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'webkit-mobile',
      testMatch: /mobile\.spec\.ts/,
      use: { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } },
    },
  ],
  // Test the production build, served from the same subpath as GitHub Pages.
  ...(deployed
    ? {}
    : {
        webServer: {
          command: `pnpm exec vite preview --port ${PORT} --strictPort`,
          url: `http://localhost:${PORT}/moire/`,
          reuseExistingServer: false,
        },
      }),
});
