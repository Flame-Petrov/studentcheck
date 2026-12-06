// @ts-check
import { VENDOR } from '../config/vendor.js';

/** @type {Map<string, Promise<any>>} */
const pending = new Map();

/**
 * Load a pinned third-party library on demand (once), checked against its SRI hash.
 * A failed load is not cached, so calling again retries.
 *
 * @param {keyof typeof VENDOR} name
 * @returns {Promise<any>} The library's global (e.g. window.XLSX)
 */
export function loadVendor(name) {
    const lib = VENDOR[name];
    const loaded = /** @type {any} */ (window)[lib.global];
    if (loaded) return Promise.resolve(loaded);
    const inFlight = pending.get(name);
    if (inFlight) return inFlight;

    const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = lib.src;
        script.integrity = lib.integrity;
        script.crossOrigin = 'anonymous';
        script.async = true;
        script.onload = () => {
            const value = /** @type {any} */ (window)[lib.global];
            if (value) resolve(value);
            else reject(new Error(`${name} loaded but window.${lib.global} is missing`));
        };
        script.onerror = () => {
            script.remove();
            reject(new Error(`Failed to load ${name} (${lib.src})`));
        };
        document.head.appendChild(script);
    });
    pending.set(name, promise);
    promise.catch(() => pending.delete(name));
    return promise;
}

/**
 * Warm the HTTP cache for a library without running it (e.g. on idle).
 * @param {keyof typeof VENDOR} name
 */
export function prefetchVendor(name) {
    const lib = VENDOR[name];
    if (document.querySelector(`link[rel="prefetch"][href="${lib.src}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'script';
    link.href = lib.src;
    document.head.appendChild(link);
}
