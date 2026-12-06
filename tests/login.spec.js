import { test, expect } from './support/fixtures.js';

test.describe('login', () => {
    test('wrong password shows an error, then a teacher signs in', async ({ page, problems, allowConsoleErrors }) => {
        void problems;
        allowConsoleErrors(/401/); // the rejected login itself
        await page.goto('/index.html');
        await page.fill('#loginIdentifier', 'teacher@example.com');
        await page.fill('#password', 'wrong-password');
        await page.click('#loginSubmitBtn');
        await expect(page.locator('#error-message')).toBeVisible();

        await page.fill('#password', 'Passw0rd!');
        await page.click('#loginSubmitBtn');
        await page.waitForURL(/teacherHomepage\.html/);
        await expect(page.locator('#classList')).toContainText('Микроикономика');
    });

    test('a student signs in with a faculty number', async ({ page, problems }) => {
        void problems;
        await page.goto('/index.html');
        await page.fill('#loginIdentifier', '221234567');
        await page.fill('#password', 'Passw0rd!');
        await page.click('#loginSubmitBtn');
        await page.waitForURL(/studentHomepage\.html/);
        await expect(page.locator('#qrContainer svg')).toBeVisible();
    });

    test('registration page loads without errors', async ({ page, problems }) => {
        void problems;
        await page.goto('/registration.html');
        await expect(page.locator('form, .card').first()).toBeVisible();
    });

    test('billing.html forwards to the payments view', async ({ page, signIn }) => {
        await signIn('teacher');
        await page.goto('/billing.html?session=done');
        await page.waitForURL(/teacherHomepage\.html\?session=done#payments/);
    });
});
