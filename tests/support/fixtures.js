// Shared Playwright fixtures: every test gets a mocked API and fails on
// page errors, console errors, CSP violations or unmocked API routes.
import { test as base, expect } from '@playwright/test';
import { API_ORIGIN, createMockState, installMockApi, loginAs } from './mock-api.js';

/**
 * @typedef {ReturnType<typeof createMockState>} MockState
 * @typedef {{
 *   api: MockState,
 *   problems: string[],
 *   allowConsoleErrors: (pattern: RegExp) => void,
 *   signIn: (role: 'teacher' | 'assistant' | 'student') => Promise<void>,
 *   mockOptions: { now?: number },
 * }} Fixtures
 */

/** @type {import('@playwright/test').TestType<import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions & Fixtures, import('@playwright/test').PlaywrightWorkerArgs & import('@playwright/test').PlaywrightWorkerOptions>} */
export const test = base.extend({
    /** Options for createMockState(), e.g. a fixed `now` for screenshots */
    mockOptions: [{}, { option: true }],

    api: async ({ page, mockOptions }, use) => {
        const state = createMockState(mockOptions);
        await installMockApi(page, state);
        await use(state);
        expect(state.unhandled, 'every API request must be mocked').toEqual([]);
    },

    problems: async ({ page, api }, use) => {
        void api; // the mock must be installed before the page loads anything
        /** @type {string[]} */
        const problems = [];
        /** @type {RegExp[]} */
        const allowed = [];
        page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
        page.on('console', (message) => {
            if (message.type() !== 'error') return;
            const text = message.text();
            if (!allowed.some((re) => re.test(text))) problems.push(`console.error: ${text}`);
        });
        // Hermetic: web fonts are not needed to test behaviour
        await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
        await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
        // Content-Security-Policy violations are reported to the page; collect them
        await page.addInitScript(() => {
            document.addEventListener('securitypolicyviolation', (event) => {
                console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
            });
        });
        page.allowedConsoleErrors = allowed;
        await use(problems);
        expect(problems, 'no page errors, console errors or CSP violations').toEqual([]);
    },

    allowConsoleErrors: async ({ page, problems }, use) => {
        void problems;
        await use((pattern) => page.allowedConsoleErrors.push(pattern));
    },

    signIn: async ({ page, api, problems }, use) => {
        void problems;
        await use((role) => loginAs(page, role, api));
    },
});

export { expect, API_ORIGIN };
