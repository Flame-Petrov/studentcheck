// Every screen and dialog state the visual checks cover. Shared by
// screens.spec.js (pixels) and styles.spec.js (computed styles).
import { expect } from '@playwright/test';

export const NOW = Date.UTC(2026, 11, 2, 10, 0); // fixed clock: dates in the UI never change

export const VIEWPORTS = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 },
];

/** Wait until nothing visible is busy and entry transitions have settled */
export async function settle(page) {
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => ![...document.querySelectorAll('[aria-busy="true"]')]
        .some((el) => el.checkVisibility({ visibilityProperty: true })));
    await page.waitForTimeout(400);
}

async function openClassMenu(page) {
    await page.goto('/teacherHomepage.html');
    await page.locator('#classList').getByText('Микроикономика').click();
    await expect(page.locator('#startScannerBtn')).toBeVisible();
}

/**
 * @type {{ name: string, role?: 'teacher' | 'student', run: (page: import('@playwright/test').Page) => Promise<void> }[]}
 */
export const STATES = [
    { name: 'login', run: (page) => page.goto('/index.html') },
    { name: 'registration', run: (page) => page.goto('/registration.html') },
    {
        name: 'teacher-disciplines', role: 'teacher', run: async (page) => {
            await page.goto('/teacherHomepage.html');
            await expect(page.locator('#classList')).toContainText('Микроикономика');
        },
    },
    { name: 'teacher-discipline-menu', role: 'teacher', run: openClassMenu },
    {
        name: 'teacher-manage-students', role: 'teacher', run: async (page) => {
            await openClassMenu(page);
            await page.locator('#manageStudentsBtn').click();
            await expect(page.locator('#manageStudentsList')).toBeVisible();
        },
    },
    {
        name: 'teacher-class-options', role: 'teacher', run: async (page) => {
            await openClassMenu(page);
            await page.locator('#classOptionsBtn').click();
            await expect(page.locator('#classOptionsOverlay')).toBeVisible();
        },
    },
    {
        name: 'teacher-confirm', role: 'teacher', run: async (page) => {
            await openClassMenu(page);
            await page.locator('#classOptionsBtn').click();
            await page.locator('#classOptionsDeleteBtn').click();
            await expect(page.locator('#confirmOverlay')).toBeVisible();
        },
    },
    {
        name: 'teacher-export', role: 'teacher', run: async (page) => {
            await openClassMenu(page);
            const download = page.waitForEvent('download');
            await page.locator('#downloadAttendanceTableBtn').click();
            await download;
            await expect(page.locator('#exportOverlay [data-state]').first()).toHaveAttribute('data-state', 'done');
        },
    },
    {
        name: 'teacher-create-class', role: 'teacher', run: async (page) => {
            await page.goto('/teacherHomepage.html');
            await page.locator('#addClassBtn').click();
            await expect(page.locator('#createClassOverlay')).toBeVisible();
        },
    },
    { name: 'teacher-statistics', role: 'teacher', run: (page) => page.goto('/teacherHomepage.html#statistics') },
    { name: 'teacher-payments', role: 'teacher', run: (page) => page.goto('/teacherHomepage.html#payments') },
    { name: 'teacher-chat', role: 'teacher', run: (page) => page.goto('/teacherHomepage.html#chat') },
    {
        name: 'student-qr', role: 'student', run: async (page) => {
            await page.goto('/studentHomepage.html');
            await expect(page.locator('#qrContainer svg')).toBeVisible();
        },
    },
    {
        name: 'student-courses', role: 'student', run: async (page) => {
            await page.goto('/studentHomepage.html#courses');
            await expect(page.getByText('Микроикономика').first()).toBeVisible();
        },
    },
    {
        name: 'student-course-detail', role: 'student', run: async (page) => {
            await page.goto('/studentHomepage.html#courses/12');
            await expect(page.locator('#courseDetail li').first()).toBeVisible();
        },
    },
    { name: 'student-profile', role: 'student', run: (page) => page.goto('/studentHomepage.html#profile') },
];
