// Visual baseline of every main screen and dialog. Run before and after a
// CSS or markup refactor:  npm run test:visual:update  (on the old code), then
// npm run test:visual  (on the new code) — any pixel change fails the test.
import { test, expect } from '../support/fixtures.js';

const NOW = Date.UTC(2026, 11, 2, 10, 0); // fixed clock: dates in the UI never change

test.use({ mockOptions: { now: NOW } });

test.beforeEach(async ({ page, problems }) => {
    void problems;
    await page.clock.setFixedTime(NOW);
    // Web fonts are stubbed out by the fixture; screenshots use the local fallback fonts
});

/** Wait until nothing is busy or animating, then compare */
async function snap(page, name) {
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => ![...document.querySelectorAll('[aria-busy="true"]')]
        .some((el) => el.checkVisibility({ visibilityProperty: true })));
    await page.waitForTimeout(400); // let entry transitions settle
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

async function openClassMenu(page) {
    await page.goto('/teacherHomepage.html');
    await page.locator('#classList').getByText('Микроикономика').click();
    await expect(page.locator('#startScannerBtn')).toBeVisible();
}

for (const viewport of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 390, height: 844 }]) {
    test.describe(viewport.name, () => {
        test.use({ viewport: { width: viewport.width, height: viewport.height } });
        const v = viewport.name;

        test('login', async ({ page }) => {
            await page.goto('/index.html');
            await snap(page, `${v}-login`);
        });

        test('registration', async ({ page }) => {
            await page.goto('/registration.html');
            await snap(page, `${v}-registration`);
        });

        test.describe('teacher', () => {
            test.beforeEach(async ({ signIn }) => signIn('teacher'));

            test('disciplines', async ({ page }) => {
                await page.goto('/teacherHomepage.html');
                await expect(page.locator('#classList')).toContainText('Микроикономика');
                await snap(page, `${v}-teacher-disciplines`);
            });

            test('discipline menu', async ({ page }) => {
                await openClassMenu(page);
                await snap(page, `${v}-teacher-discipline-menu`);
            });

            test('manage students', async ({ page }) => {
                await openClassMenu(page);
                await page.locator('#manageStudentsBtn').click();
                await expect(page.locator('#manageStudentsList')).toBeVisible();
                await snap(page, `${v}-teacher-manage-students`);
            });

            test('class options', async ({ page }) => {
                await openClassMenu(page);
                await page.locator('#classOptionsBtn').click();
                await expect(page.locator('#classOptionsOverlay')).toBeVisible();
                await snap(page, `${v}-teacher-class-options`);
            });

            test('archive confirmation', async ({ page }) => {
                await openClassMenu(page);
                await page.locator('#classOptionsBtn').click();
                await page.locator('#classOptionsDeleteBtn').click();
                await expect(page.locator('#confirmOverlay')).toBeVisible();
                await snap(page, `${v}-teacher-confirm`);
            });

            test('export done', async ({ page }) => {
                await openClassMenu(page);
                const download = page.waitForEvent('download');
                await page.locator('#downloadAttendanceTableBtn').click();
                await download;
                await expect(page.locator('.exd-dialog')).toHaveAttribute('data-state', 'done');
                await snap(page, `${v}-teacher-export`);
            });

            test('create class wizard', async ({ page }) => {
                await page.goto('/teacherHomepage.html');
                await page.locator('#addClassBtn').click();
                await expect(page.locator('#createClassOverlay')).toBeVisible();
                await snap(page, `${v}-teacher-create-class`);
            });

            test('statistics', async ({ page }) => {
                await page.goto('/teacherHomepage.html#statistics');
                await snap(page, `${v}-teacher-statistics`);
            });

            test('payments', async ({ page }) => {
                await page.goto('/teacherHomepage.html#payments');
                await snap(page, `${v}-teacher-payments`);
            });

            test('chat', async ({ page }) => {
                await page.goto('/teacherHomepage.html#chat');
                await snap(page, `${v}-teacher-chat`);
            });
        });

        test.describe('student', () => {
            test.beforeEach(async ({ signIn }) => signIn('student'));

            test('qr', async ({ page }) => {
                await page.goto('/studentHomepage.html');
                await expect(page.locator('#qrContainer svg')).toBeVisible();
                await snap(page, `${v}-student-qr`);
            });

            test('courses', async ({ page }) => {
                await page.goto('/studentHomepage.html#courses');
                await expect(page.getByText('Микроикономика').first()).toBeVisible();
                await snap(page, `${v}-student-courses`);
            });

            test('course detail', async ({ page }) => {
                await page.goto('/studentHomepage.html#courses/12');
                await expect(page.locator('#courseDetail li').first()).toBeVisible();
                await snap(page, `${v}-student-course-detail`);
            });

            test('profile', async ({ page }) => {
                await page.goto('/studentHomepage.html#profile');
                await snap(page, `${v}-student-profile`);
            });
        });
    });
}
