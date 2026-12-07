// Computed-style baseline: the resolved styles of EVERY element in each state,
// including elements that are not visible (closed dialogs, other views, hover
// targets). Screenshots only see what is on screen; this catches a CSS
// refactor that changes something that is currently hidden.
// Same workflow as screens.spec.js (npm run test:visual / test:visual:update).
import { test, expect } from '../support/fixtures.js';
import { NOW, VIEWPORTS, STATES, settle } from './states.js';

const PROPS = [
    'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'visibility', 'opacity',
    'box-sizing', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-top-color', 'border-bottom-color', 'border-radius', 'outline-style', 'outline-color',
    'color', 'background-color', 'background-image', 'box-shadow', 'transform', 'filter', 'backdrop-filter',
    'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
    'text-align', 'text-transform', 'text-decoration-line', 'white-space', 'text-overflow', 'word-break',
    'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items', 'align-self', 'gap', 'order',
    'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row',
    'overflow-x', 'overflow-y', 'cursor', 'pointer-events', 'user-select',
    'transition-property', 'transition-duration', 'animation-name', 'animation-duration',
    'content', 'list-style-type', 'vertical-align', 'fill', 'stroke', 'stroke-width',
];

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
                const dump = await page.evaluate((props) => {
                    // Same as screenshots' animations: 'disabled': finished, infinite ones cancelled
                    for (const animation of document.getAnimations()) {
                        try { animation.finish(); } catch (_) { animation.cancel(); }
                    }
                    const pathOf = (el) => {
                        const parts = [];
                        for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
                            const parent = n.parentElement;
                            const same = parent ? [...parent.children].filter((c) => c.tagName === n.tagName) : [n];
                            parts.unshift(`${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}:${same.indexOf(n) + 1}`);
                        }
                        return parts.join('>');
                    };
                    const lines = [];
                    for (const el of document.querySelectorAll('*')) {
                        if (el.closest('head, script, style, svg symbol')) continue;
                        for (const pseudo of [null, '::before', '::after']) {
                            const cs = getComputedStyle(el, pseudo);
                            if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
                            // Margins come from Typed OM (computed value, e.g. "auto"):
                            // getComputedStyle reports an auto margin as its used value
                            // or as 0px depending on Chromium's layout cache.
                            const typed = pseudo ? null : el.computedStyleMap();
                            const value = (p) => (typed && p.startsWith('margin-') ? String(typed.get(p)) : cs.getPropertyValue(p));
                            lines.push(`${pathOf(el)}${pseudo || ''} ${props.map((p) => `${p}=${value(p)}`).join(';')}`);
                        }
                    }
                    return lines.join('\n');
                }, PROPS);
                expect(dump).toMatchSnapshot(`${viewport.name}-${state.name}.styles.txt`);
            });
        }
    });
}
