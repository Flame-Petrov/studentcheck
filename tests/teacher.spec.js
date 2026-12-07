import { test, expect } from './support/fixtures.js';

test.describe('teacher', () => {
    test.beforeEach(async ({ signIn }) => {
        await signIn('teacher');
    });

    test('lists the disciplines', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        const list = page.locator('#classList');
        await expect(list).toContainText('Микроикономика');
        await expect(list).toContainText('Финансов мениджмънт');
        await expect(list).toContainText('Бизнес информационни системи');
        await expect(list).not.toHaveAttribute('aria-busy', 'true');
    });

    test('discipline menu opens and closes with Escape', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await page.locator('#classList').getByText('Микроикономика').click();
        const startScanner = page.locator('#startScannerBtn');
        await expect(startScanner).toBeVisible();
        await expect(page.locator('#manageStudentsBtn')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(startScanner).toBeHidden();
    });

    test('exports the attendance table as .xlsx (SheetJS loads on demand)', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        expect(await page.evaluate(() => 'XLSX' in window)).toBe(false);
        await page.locator('#classList').getByText('Микроикономика').click();
        const download = page.waitForEvent('download');
        await page.locator('#downloadAttendanceTableBtn').click();
        expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
        await expect(page.locator('#exportOverlay [data-role="dialog-panel"]')).toHaveAttribute('data-state', 'done');
    });

    test('manage students dialog lists the enrolled students', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await page.locator('#classList').getByText('Микроикономика').click();
        await page.locator('#manageStudentsBtn').click();
        const list = page.locator('#manageStudentsList');
        await expect(list).toBeVisible();
        await expect(list).not.toHaveAttribute('aria-busy', 'true');
        await expect(list.locator('[data-student-id], li, [data-role="student-row"]').first()).toBeVisible();
    });

    test('statistics, payments and chat views open from the sidebar', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await page.locator('[data-role="nav-item"][data-view="statistics"]').first().click();
        await expect(page).toHaveURL(/#statistics/);
        await expect(page.locator('html')).toHaveAttribute('data-view', 'statistics');

        await page.locator('[data-role="nav-item"][data-view="payments"]').first().click();
        await expect(page.locator('html')).toHaveAttribute('data-view', 'payments');

        await page.locator('[data-role="nav-item"][data-view="chat"]').first().click();
        await expect(page.locator('html')).toHaveAttribute('data-view', 'chat');
    });

    test('opening a view by URL marks its nav item before scripts run', async ({ page }) => {
        await page.goto('/teacherHomepage.html#payments');
        await expect(page.locator('[data-role="nav-item"][data-view="payments"]').first()).toHaveAttribute('aria-current', 'page');
        await expect(page).toHaveTitle(/Плащания/);
    });

    test('a rejected token signs the teacher out', async ({ page, api, allowConsoleErrors }) => {
        allowConsoleErrors(/401|Failed to load classes/);
        for (const key of Object.keys(api.tokens)) delete api.tokens[key];
        page.on('dialog', (dialog) => dialog.accept());
        await page.goto('/teacherHomepage.html');
        await page.waitForURL(/index\.html/);
        expect(await page.evaluate(() => sessionStorage.getItem('auth.teacher.token'))).toBeNull();
    });

    test('switching language updates <html lang>', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await expect(page.locator('html')).toHaveAttribute('lang', 'bg');
        await page.evaluate(() => window.i18n.setLanguage('en'));
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    });
});
