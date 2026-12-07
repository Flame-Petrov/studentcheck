import { test, expect } from './support/fixtures.js';

// Assistants (Асистент): created by the teacher, assigned to classes; they use
// the teacher page without what only the teacher may do. Class history
// ("История на занятията") is for both.

const navLabels = (page) => page.locator('[data-role="nav-item"]:visible .tp-nav-label');
const actionLabels = (page) => page.locator('#readyClassPopupOverlay .tp-action-label');

test.describe('teacher: assistants', () => {
    test.beforeEach(async ({ signIn }) => {
        await signIn('teacher');
    });

    test('class menu offers "Управление на асистенти" and "История на занятията"', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await expect(navLabels(page)).toHaveText(['Дисциплини', 'Асистенти', 'Статистика', 'Плащания', 'Чат']);
        await page.locator('#classList').getByText('Микроикономика').click();
        await expect(actionLabels(page)).toHaveText([
            'Управление на студенти', 'Управление на асистенти', 'Стартирай скенер',
            'История на занятията', 'Изтегли таблица с присъствия', 'Опции',
        ]);
    });

    test('creates an assistant and assigns it to a class', async ({ page, api, allowConsoleErrors }) => {
        // The taken email is answered 409, which the browser logs
        allowConsoleErrors(/status of 409/);
        await page.goto('/teacherHomepage.html#assistants');
        const list = page.locator('#assistantList');
        await expect(list.locator('.ast-name')).toHaveText(['Иван Колев', 'Петя Стоянова']);
        await expect(list.locator('.ast-item').first().locator('.ast-chip')).toHaveText(['Микроикономика']);

        await page.locator('#addAssistantBtn').click();
        await page.locator('#assistantNameInput').fill('Нов Асистент');
        await page.locator('#assistantEmailInput').fill('teacher@example.com');
        await page.locator('#assistantPasswordInput').fill('abc12345');
        await page.locator('#assistantFormSubmit').click();
        await expect(page.locator('#assistantFormError')).toContainText('вече се използва');
        await page.locator('#assistantEmailInput').fill('new@example.com');
        await page.locator('#assistantFormSubmit').click();
        await expect(page.locator('#assistantFormOverlay')).not.toHaveAttribute('open', '');
        await expect(list.locator('.ast-name')).toHaveText(['Иван Колев', 'Нов Асистент', 'Петя Стоянова']);

        // Assign from the class menu: search runs on the server
        await page.locator('[data-role="nav-item"][data-view="classes"]').first().click();
        await page.locator('#classList').getByText('Микроикономика').click();
        await page.locator('#manageAssistantsBtn').click();
        await expect(page.locator('#classAssistantsAssigned .cad-row-name')).toHaveText(['Иван Колев']);
        await expect(page.locator('#classAssistantsResults .cad-row-name')).toHaveText(['Нов Асистент', 'Петя Стоянова']);
        await page.locator('#classAssistantsSearch').fill('new@');
        await expect(page.locator('#classAssistantsResults .cad-row-name')).toHaveText(['Нов Асистент']);
        expect(api.requests.some((r) => r.path === '/assistants' && r.query.search === 'new@')).toBe(true);
        await page.locator('#classAssistantsResults button[data-action="add"]').click();
        await expect(page.locator('#classAssistantsAssigned .cad-row-name')).toHaveText(['Иван Колев', 'Нов Асистент']);
        const created = api.assistants.find((a) => a.email === 'new@example.com');
        expect(api.courseAssistants).toContainEqual({ course_id: 11, assistant_id: created?.id });

        // Back returns to the class menu
        await page.locator('#classAssistantsBack').click();
        await expect(page.locator('#manageAssistantsBtn')).toBeVisible();
    });

    test('deleting an assistant asks first', async ({ page, api }) => {
        await page.goto('/teacherHomepage.html#assistants');
        await page.locator('.ast-item', { hasText: 'Петя Стоянова' }).locator('[data-action="delete"]').click();
        await page.locator('#confirmOkBtn').click();
        await expect(page.locator('#assistantList .ast-name')).toHaveText(['Иван Колев']);
        expect(api.assistants.find((a) => a.full_name === 'Петя Стоянова')?.deleted_at).toBeTruthy();
    });

    test('class history lists lessons with who started them, and a lesson\'s students', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await page.locator('#classList').getByText('Микроикономика').click();
        await page.locator('#lessonHistoryBtn').click();
        const items = page.locator('#lessonHistoryList .lhd-open');
        await expect(items).toHaveCount(8);
        await expect(items.first().locator('.lhd-who')).toContainText('Иван Колев');
        await expect(items.first().locator('.lhd-role')).toHaveText('Асистент');
        await expect(items.nth(1).locator('.lhd-role')).toHaveText('Преподавател');

        await items.first().click();
        await expect(page.locator('#lessonHistoryOverlay [data-role="dialog-panel"]')).toHaveAttribute('data-view', 'detail');
        await expect(page.locator('#lessonDetailRows tr')).toHaveCount(6);
        await expect(page.locator('#lessonDetailFacts')).toContainText('Иван Колев');
        await page.keyboard.press('Escape');
        await expect(page.locator('#lessonHistoryOverlay [data-role="dialog-panel"]')).toHaveAttribute('data-view', 'list');
        await page.keyboard.press('Escape');
        await expect(page.locator('#lessonHistoryOverlay')).not.toHaveAttribute('open', '');
    });
});

test.describe('assistant', () => {
    test.beforeEach(async ({ signIn }) => {
        await signIn('assistant');
    });

    test('sees only the assigned classes and no teacher-only controls', async ({ page, api }) => {
        await page.goto('/teacherHomepage.html');
        await expect(page.locator('html')).toHaveAttribute('data-account-role', 'assistant');
        await expect(navLabels(page)).toHaveText(['Дисциплини', 'Статистика', 'Чат', 'Профил']);
        await expect(page.locator('#classList [data-role="class-card"]')).toHaveCount(1);
        await expect(page.locator('#classList')).toContainText('Микроикономика');
        await expect(page.locator('#addClassBtn')).toBeHidden();
        await expect(page.locator('#archiveLink')).toBeHidden();

        await page.locator('#classList').getByText('Микроикономика').click();
        await expect(actionLabels(page)).toHaveText(['Студенти', 'Стартирай скенер', 'История на занятията', 'Изтегли таблица с присъствия']);

        await page.locator('#manageStudentsBtn').click();
        await expect(page.locator('#manageStudentsTitle')).toHaveText('Студенти');
        await expect(page.locator('#manageStudentsRows tr:not(.msd-row--skel)').first()).toBeVisible();
        await expect(page.locator('#addStudentManageBtn')).toBeHidden();

        // Nothing teacher-only was requested (billing, students search, archive)
        const teacherOnly = api.requests.filter((r) => /^\/(api\/billing|students|classes\/archived|assistants)/.test(r.path));
        expect(teacherOnly).toEqual([]);
    });

    test('pages of the teacher open the class list instead', async ({ page }) => {
        for (const hash of ['#payments', '#assistants', '#archive']) {
            await page.goto(`/teacherHomepage.html${hash}`);
            await expect(page.locator('html')).toHaveAttribute('data-view', 'classes');
            await expect(page.locator('#classList')).toContainText('Микроикономика');
            await expect(page.locator('#archiveView')).toBeHidden();
        }
    });

    test('class history and statistics cover the assigned class', async ({ page }) => {
        await page.goto('/teacherHomepage.html');
        await page.locator('#classList').getByText('Микроикономика').click();
        await page.locator('#lessonHistoryBtn').click();
        await expect(page.locator('#lessonHistoryList .lhd-open')).toHaveCount(8);
        await page.locator('#lessonHistoryClose').click();

        await page.locator('[data-role="nav-item"][data-view="statistics"]').first().click();
        await expect(page.locator('#statClasses')).toHaveText('1');
    });

    test('changes the password on Профил', async ({ page, api, allowConsoleErrors }) => {
        // The wrong current password is answered 400, which the browser logs
        allowConsoleErrors(/status of 400/);
        await page.goto('/teacherHomepage.html#profile');
        await expect(page.locator('#profileTeacher')).toHaveText('Мария Иванова Петрова');
        await expect(page.locator('#profileEmail')).toHaveText('assistant@example.com');

        await page.locator('#passwordCurrent').fill('wrong-one1');
        await page.locator('#passwordNew').fill('Newpass77');
        await page.locator('#passwordRepeat').fill('Newpass77');
        await page.locator('#passwordSubmit').click();
        await expect(page.locator('#passwordError')).toContainText('грешна');

        await page.locator('#passwordCurrent').fill(api.credentials.assistant.password);
        await page.locator('#passwordSubmit').click();
        await expect(page.locator('#passwordCurrent')).toHaveValue('');
        expect(api.assistants.find((a) => a.email === 'assistant@example.com')?.password).toBe('Newpass77');
    });
});
