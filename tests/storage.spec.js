import { test, expect } from './support/fixtures.js';

test.describe('device storage', () => {
    test.beforeEach(async ({ signIn, page }) => {
        await signIn('teacher');
        await page.goto('/teacherHomepage.html');
        await expect(page.locator('#classList')).toContainText('Микроикономика');
    });

    test('keys are scoped to the account and versioned', async ({ page }) => {
        const keys = await page.evaluate(async () => {
            const { localSetJson, localKey } = await import('/javascript/storage/local.js');
            localSetJson('probe', { ok: true });
            return { key: localKey('probe'), stored: localStorage.getItem(localKey('probe')) };
        });
        expect(keys.key).toBe('sc.local.v1|teacher:teacher@example.com|probe');
        expect(JSON.parse(keys.stored)).toEqual({ ok: true });
    });

    test('a value from an older build is moved to the scoped key once', async ({ page }) => {
        const result = await page.evaluate(async () => {
            localStorage.setItem('Тест:students', JSON.stringify([{ faculty_number: '221234567' }]));
            const { loadClassStudentsFromStorage } = await import('/javascript/storage/studentStorage.js');
            const roster = loadClassStudentsFromStorage('Тест');
            return {
                count: roster?.length,
                legacy: localStorage.getItem('Тест:students'),
                scoped: localStorage.getItem('sc.local.v1|teacher:teacher@example.com|class-roster|Тест') !== null,
            };
        });
        expect(result).toEqual({ count: 1, legacy: null, scoped: true });
    });

    test('an oversized value is refused instead of filling the quota', async ({ page }) => {
        const stored = await page.evaluate(async () => {
            const { localSet, MAX_CHARS } = await import('/javascript/storage/local.js');
            return localSet('huge', 'x'.repeat(MAX_CHARS + 1));
        });
        expect(stored).toBe(false);
    });

    test('logout keeps only the language choice', async ({ page }) => {
        const left = await page.evaluate(() => {
            localStorage.setItem('language', 'en');
            window.clearSessionData();
            return { local: Object.keys(localStorage), session: Object.keys(sessionStorage) };
        });
        expect(left.local).toEqual(['language']);
        expect(left.session).toEqual([]);
    });
});
