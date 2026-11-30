import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const baseURL = `http://127.0.0.1:${PORT}${process.env.BASE_PATH || '/'}`;

export default defineConfig({
    testDir: './tests',
    timeout: 60_000,
    fullyParallel: false,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    workers: process.env.CI ? 1 : 2,
    reporter: process.env.CI ? 'line' : 'list',
    use: {
        baseURL,
        contextOptions: { reducedMotion: 'reduce' },
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
        // Firefox and WebKit run only on request (`npm run test:e2e:browsers`): CI installs Chromium alone.
        ...(process.env.CROSS_BROWSER || process.argv.some(arg => /firefox|webkit/.test(arg))
            ? [
                  // Firefox and WebKit draw the scene for real and take longer to boot it, under the parallel workers.
                  { name: 'firefox', timeout: 120_000, use: { ...devices['Desktop Firefox'] } },
                  { name: 'webkit', timeout: 120_000, use: { ...devices['Desktop Safari'] } },
              ]
            : []),
    ],
    webServer: {
        command: `npm run preview -- --host 127.0.0.1 --port ${PORT} --ignore-lock`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
    },
});
