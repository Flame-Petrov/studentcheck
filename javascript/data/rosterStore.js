// @ts-check
/**
 * Class rosters, loaded on demand (not one request per class card on load).
 *
 * Rosters are kept where the existing features read them
 * (storage/studentStorage.js, localStorage "<class>:students"); this module
 * adds freshness and shares in-flight requests:
 *   ensureRoster(id, name)  -> students (fetches when missing or stale)
 *   prefetchRoster(id, name)   warm it when the user is likely to need it
 */

import { fetchClassStudents } from '../api/classApi.js';
import { loadClassStudentsFromStorage } from '../storage/studentStorage.js';
import { setClassReady } from '../state/appState.js';
import { canPrefetch } from '../utils/prefetch.js';

/** @typedef {import('../types.js').Student} Student */

const ROSTER_MAX_AGE_MS = 60 * 1000;
/** @type {Map<string, number>} class id -> when its roster was last fetched (ms) */
const fetchedAt = new Map();
/** @type {Map<string, Promise<Student[]>>} */
const inflight = new Map();

/**
 * True when a roster for this class is already stored (possibly stale).
 * @param {string} className
 * @returns {boolean}
 */
export function hasStoredRoster(className) {
    return Array.isArray(loadClassStudentsFromStorage(className));
}

/**
 * @param {string | number | null | undefined} classId
 * @param {string} className
 * @param {object} [opts]
 * @param {number} [opts.maxAgeMs] - a stored roster younger than this is used as is
 * @param {boolean} [opts.rethrow] - reject on a failed fetch even when a stored
 *   roster exists (callers that show it already and want to flag a failed refresh)
 * @returns {Promise<Student[]>}
 */
export function ensureRoster(classId, className, { maxAgeMs = ROSTER_MAX_AGE_MS, rethrow = false } = {}) {
    const id = String(classId || '');
    if (!id || !className) return Promise.resolve(loadClassStudentsFromStorage(className) || []);
    const stored = loadClassStudentsFromStorage(className);
    if (stored && Date.now() - (fetchedAt.get(id) || 0) < maxAgeMs) return Promise.resolve(stored);
    if (inflight.has(id)) {
        const shared = /** @type {Promise<Student[]>} */ (inflight.get(id));
        return rethrow ? shared.then((list) => list) : shared.catch((error) => {
            if (stored) return stored;
            throw error;
        });
    }

    const promise = fetchClassStudents(id, className)
        .then((students) => {
            const list = Array.isArray(students) ? students : [];
            fetchedAt.set(id, Date.now());
            setClassReady(className, list.length > 0);
            return list;
        })
        .finally(() => inflight.delete(id));
    inflight.set(id, promise);
    if (rethrow) return promise;
    // keep working with what we have
    return promise.catch((error) => {
        if (stored) return stored;
        throw error;
    });
}

/**
 * @param {string | number | null | undefined} classId
 * @param {string} className
 */
export function prefetchRoster(classId, className) {
    if (!canPrefetch()) return;
    ensureRoster(classId, className).catch(() => {});
}

/**
 * After a successful change to a class's students.
 * @param {string | number | null | undefined} classId
 */
export function markRosterChanged(classId) {
    fetchedAt.delete(String(classId || ''));
}
