// @ts-check
/**
 * Selective prefetching helpers.
 *
 * Warm only the likely next view or small data after the current view is
 * usable (idle), or on intent (hover / keyboard focus / touchstart — the mobile
 * signal, ~100ms before the tap). Respects Save-Data, slow connections and
 * prefers-reduced-data. Never runs page initialisation.
 */

/**
 * Network Information API (not in every browser, nor in TypeScript's DOM types)
 * @typedef {{ saveData?: boolean, effectiveType?: string }} NetworkInformationLike
 */

/** @returns {boolean} false on Save-Data, a 2G connection or prefers-reduced-data */
export function canPrefetch() {
    try {
        const connection = /** @type {Navigator & { connection?: NetworkInformationLike }} */ (navigator).connection;
        if (connection && (connection.saveData || /(^|-)2g$/.test(String(connection.effectiveType || '')))) return false;
        if (window.matchMedia && window.matchMedia('(prefers-reduced-data: reduce)').matches) return false;
    } catch (_) {}
    return true;
}

/**
 * Run when the main thread is idle (after the current view is usable).
 * @param {() => void} fn
 * @param {number} [timeout] ms before it runs anyway (requestIdleCallback only)
 * @returns {number} the idle callback / timeout handle
 */
export function whenIdle(fn, timeout = 2500) {
    if (typeof window.requestIdleCallback === 'function') {
        return window.requestIdleCallback(() => fn(), { timeout });
    }
    return window.setTimeout(fn, 600);
}

/**
 * Call `fn` when the user shows intent to use `element` (once per cool-down).
 * @param {HTMLElement | null | undefined} element
 * @param {() => void} fn
 * @param {{ cooldownMs?: number }} [options]
 * @returns {() => void} cleanup
 */
export function prefetchOnIntent(element, fn, { cooldownMs = 15000 } = {}) {
    if (!element) return () => {};
    let last = 0;
    const handler = () => {
        const now = Date.now();
        if (now - last < cooldownMs || !canPrefetch()) return;
        last = now;
        try { fn(); } catch (_) {}
    };
    /** @type {AddEventListenerOptions} */
    const opts = { passive: true };
    element.addEventListener('pointerenter', handler, opts);
    element.addEventListener('focus', handler, opts);
    element.addEventListener('touchstart', handler, opts);
    return () => {
        element.removeEventListener('pointerenter', handler, opts);
        element.removeEventListener('focus', handler, opts);
        element.removeEventListener('touchstart', handler, opts);
    };
}

/** @type {Set<string>} */
const prefetchedUrls = new Set();

/**
 * Ask the browser to fetch a file into its HTTP cache without executing it.
 * @param {string} href
 * @param {string} [as] request destination, e.g. 'script'
 */
export function prefetchUrl(href, as) {
    if (!href || prefetchedUrls.has(href) || !canPrefetch()) return;
    prefetchedUrls.add(href);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    if (as) link.as = as;
    document.head.appendChild(link);
}
