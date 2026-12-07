import { test, expect } from './support/fixtures.js';

test.describe('student', () => {
    test.beforeEach(async ({ signIn }) => {
        await signIn('student');
    });

    test('shows the QR code (kjua loads on demand)', async ({ page }) => {
        await page.goto('/studentHomepage.html');
        await expect(page.locator('#qrContainer svg')).toBeVisible();
        await expect(page.locator('[data-role="tab"][data-route="qr"]').first()).toHaveAttribute('aria-current', 'page');
    });

    test('does not load the QR library on the courses view', async ({ page }) => {
        await page.goto('/studentHomepage.html#courses');
        await expect(page.getByText('Финансов мениджмънт').first()).toBeVisible();
        expect(await page.evaluate(() => 'kjua' in window)).toBe(false);
        // Switching to the QR view renders it
        await page.locator('[data-route="qr"]:visible').first().click();
        await expect(page.locator('#qrContainer svg')).toBeVisible();
    });

    test('course detail lists its lessons', async ({ page }) => {
        await page.goto('/studentHomepage.html#courses/12');
        await expect(page.locator('#courseDetail')).toBeVisible();
        await expect(page.locator('#courseDetail li').first()).toBeVisible();
    });

    test('profile shows the faculty number', async ({ page }) => {
        await page.goto('/studentHomepage.html#profile');
        await expect(page.locator('#profileFacultyNumber')).toHaveText('221234567');
    });
});
