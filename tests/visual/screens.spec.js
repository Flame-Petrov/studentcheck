// Visual baseline of every main screen and dialog. Run before and after a
// CSS or markup refactor:  npm run test:visual:update  (on the old code), then
// npm run test:visual  (on the new code) — any pixel change fails the test.
import { test, expect } from '../support/fixtures.js';
import { NOW, VIEWPORTS, STATES, settle } from './states.js';

test.use({ mockOptions: { now: NOW } });

for (const viewport of VIEWPORTS) {
    test.describe(viewport.name, () => {
        test.use({ viewport: { width: viewport.width, height: viewport.height } });

        for (const state of STATES) {
            test(state.name, async ({ page, signIn, problems }) => {
                void problems;
                await page.clock.setFixedTime(NOW);
                if (state.role) await signIn(state.role);
                await state.run(page);
                await settle(page);
                await expect(page).toHaveScreenshot(`${viewport.name}-${state.name}.png`, { fullPage: true });
            });
        }
    });
}
