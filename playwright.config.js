import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT || 8123);

export default defineConfig({
    testDir: 'tests',
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        // The API is mocked per test (tests/support/mock-api.js); nothing reaches Render
        serviceWorkers: 'block',
    },
    projects: [
        { name: 'desktop', testIgnore: /visual\//, use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile', testIgnore: /visual\//, use: { ...devices['Pixel 7'] } },
        // Local visual-regression check for CSS/markup refactors (npm run test:visual).
        // Screenshots depend on the OS's fonts, so the baselines are not committed
        // and CI does not run this project.
        {
            name: 'visual',
            testMatch: /visual\/.*\.spec\.js/,
            snapshotPathTemplate: '{testDir}/visual/__snapshots__/{arg}{ext}',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
    expect: {
        toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' },
    },
    webServer: {
        command: `node scripts/serve.js ${PORT}`,
        url: `http://localhost:${PORT}/index.html`,
        reuseExistingServer: !process.env.CI,
    },
});
