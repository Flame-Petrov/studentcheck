// @ts-check
/**
 * Every student the teacher can add to a class: kept in memory (appState) and
 * on the device (storage/local.js, scoped to the teacher), so the add-students
 * lists open instantly; refreshed from the API when asked to.
 */
import { requestAllStudents } from '../api/studentApi.js';
import { getAllStudents, setAllStudents } from '../state/appState.js';
import { localGetJson, localSetJson } from '../storage/local.js';

const RESOURCE = 'all-students';
const LEGACY_KEY = 'allStudents';
// "forceRefresh" callers within a minute of a successful load reuse it
const ALL_STUDENTS_FRESH_MS = 60 * 1000;

let fetchedAt = 0;
/** @type {Promise<import('../types.js').Student[]> | null} */
let inflight = null;

/**
 * Students from memory or the device cache, or null when there are none.
 * @returns {import('../types.js').Student[] | null}
 */
export function cachedAllStudents() {
    const memory = getAllStudents();
    if (Array.isArray(memory) && memory.length > 0) return memory;
    const stored = localGetJson(RESOURCE, LEGACY_KEY);
    if (Array.isArray(stored) && stored.length > 0) {
        setAllStudents(stored);
        return stored;
    }
    return null;
}

/**
 * @param {{ forceRefresh?: boolean }} [options]
 * @returns {Promise<import('../types.js').Student[]>}
 */
export async function fetchAllStudents({ forceRefresh = false } = {}) {
    if (forceRefresh && Date.now() - fetchedAt < ALL_STUDENTS_FRESH_MS) {
        const fresh = getAllStudents();
        if (Array.isArray(fresh) && fresh.length > 0) return fresh;
    }
    if (inflight) return inflight;
    if (!forceRefresh) {
        const cached = cachedAllStudents();
        if (cached) return cached;
    }

    inflight = requestAllStudents()
        .then((students) => {
            setAllStudents(students);
            fetchedAt = Date.now();
            localSetJson(RESOURCE, students);
            return students;
        })
        .finally(() => { inflight = null; });
    return inflight;
}
