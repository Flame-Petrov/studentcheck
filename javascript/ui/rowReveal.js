/**
 * Waterfall reveal for long lists: each row fades / slides in the first time
 * it scrolls into view, one shortly after the other, so the rows on screen
 * cascade in when the page opens and the rest do the same as they are
 * scrolled to.
 *
 * `seen` (row keys already shown) is kept by the caller, so a re-render of the
 * same list (new data, search, language) shows those rows at once instead of
 * animating them again. Without IntersectionObserver, or with reduced motion,
 * rows are shown as they are.
 *
 * CSS: .tp-reveal-wait (hidden, before the row is reached) and .tp-reveal-in
 * (the animation, delayed by --tp-reveal-delay); see teacherShell.css.
 */

const STEP_MS = 40;        // gap between two rows of the cascade
const MAX_DELAY_MS = 600;  // longest wait of a row, however many arrive at once

function motionAllowed() {
    return typeof IntersectionObserver === 'function'
        && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function createRowReveal(seen) {
    let nextSlot = 0;
    const keys = new Map(); // row waiting to be reached -> its key

    const reveal = (row) => {
        seen.add(keys.get(row));
        keys.delete(row);
        const now = performance.now();
        const delay = Math.min(Math.max(0, nextSlot - now), MAX_DELAY_MS);
        nextSlot = now + delay + STEP_MS;
        row.style.setProperty('--tp-reveal-delay', `${Math.round(delay)}ms`);
        row.classList.remove('tp-reveal-wait');
        row.classList.add('tp-reveal-in');
        const done = () => {
            row.classList.remove('tp-reveal-in');
            row.style.removeProperty('--tp-reveal-delay');
        };
        row.addEventListener('animationend', done, { once: true });
        row.addEventListener('animationcancel', done, { once: true });
    };

    const observer = motionAllowed()
        ? new IntersectionObserver((entries) => {
            entries
                .filter((entry) => entry.isIntersecting)
                // top to bottom, whatever order the entries came in
                .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
                .forEach((entry) => {
                    observer.unobserve(entry.target);
                    reveal(entry.target);
                });
        }, { rootMargin: '0px 0px -24px 0px' })
        : null;

    return {
        /** Hide `row` until it is scrolled to, unless the row `key` was shown before. */
        add(row, key) {
            if (!observer || seen.has(key)) return;
            keys.set(row, key);
            row.classList.add('tp-reveal-wait');
            observer.observe(row);
        },
        /** Stop watching (the rows are being replaced); rows not reached yet count as unseen again. */
        reset() {
            if (!observer) return;
            observer.disconnect();
            keys.clear();
        }
    };
}
