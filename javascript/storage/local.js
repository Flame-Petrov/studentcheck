// @ts-check
/**
 * Device storage (localStorage) for data that should survive a reload or a new
 * tab: rosters, the class id map, unsaved scanner drafts.
 *
 * - Keys are versioned and scoped to the signed-in account:
 *   `sc.local.v1|teacher:<email>|<resource>`, so two accounts on one device
 *   never read each other's data, and a format change only needs a new version.
 * - Nothing is stored without an account (scope "anon").
 * - Values above MAX_CHARS are not stored (localStorage holds ~5 MB per site);
 *   a full or blocked storage is reported as `false`, never thrown.
 * - Older builds used bare keys such as `classesMap`; pass that key as
 *   `legacyKey` and it is moved to the scoped key the first time it is read.
 * - Logout clears everything (shared.js clearSessionData keeps only the language).
 */
import { teacherScope } from './cache.js';

const PREFIX = 'sc.local.v1|';
/** About 2 MB of UTF-16: one entry must never fill the site's quota on its own */
export const MAX_CHARS = 1_000_000;

/** @param {string} resource */
export function localKey(resource) {
    return `${PREFIX}${teacherScope() || 'anon'}|${resource}`;
}

/**
 * @param {string} resource
 * @param {string} [legacyKey] unscoped key used by older builds
 * @returns {string | null}
 */
export function localGet(resource, legacyKey) {
    try {
        const key = localKey(resource);
        const value = localStorage.getItem(key);
        if (value !== null || !legacyKey) return value;
        const legacy = localStorage.getItem(legacyKey);
        if (legacy === null) return null;
        // One-time move from the old unscoped key
        localStorage.removeItem(legacyKey);
        if (teacherScope()) localStorage.setItem(key, legacy);
        return legacy;
    } catch (_) {
        return null;
    }
}

/**
 * @param {string} resource
 * @param {string} value
 * @returns {boolean} false when not stored (no account, too large, quota, blocked)
 */
export function localSet(resource, value) {
    if (!teacherScope()) return false;
    if (value.length > MAX_CHARS) {
        console.warn(`[storage] ${resource} not cached: ${value.length} characters is over the limit`);
        return false;
    }
    try {
        localStorage.setItem(localKey(resource), value);
        return true;
    } catch (error) {
        console.warn(`[storage] ${resource} not cached:`, error instanceof Error ? error.name : error);
        return false;
    }
}

/**
 * @param {string} resource
 * @param {string} [legacyKey]
 */
export function localRemove(resource, legacyKey) {
    try {
        localStorage.removeItem(localKey(resource));
        if (legacyKey) localStorage.removeItem(legacyKey);
    } catch (_) {}
}

/**
 * @param {string} resource
 * @param {string} [legacyKey]
 * @returns {any} parsed value, or null when missing or unreadable
 */
export function localGetJson(resource, legacyKey) {
    const raw = localGet(resource, legacyKey);
    if (raw === null) return null;
    try {
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

/**
 * @param {string} resource
 * @param {unknown} value
 */
export function localSetJson(resource, value) {
    return localSet(resource, JSON.stringify(value));
}
