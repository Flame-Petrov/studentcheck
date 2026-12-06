// @ts-check
/**
 * Cache keys that API mutations must invalidate, kept in the storage layer so
 * api/ modules can drop stale entries without importing the data stores.
 */
import { cacheKey, teacherScope, invalidateCache } from './cache.js';

/** Cached /statistics/students response for the signed-in teacher */
export function statisticsKey() {
    return cacheKey(teacherScope(), 'statistics-students');
}

export function invalidateStatistics() {
    invalidateCache(statisticsKey());
}

/** @param {string | number} classId */
export function attendanceSummaryKey(classId) {
    return cacheKey(teacherScope(), 'attendance-summary', String(classId));
}

/**
 * Per-class attendance version, bumped whenever its attendance or roster
 * changes. Caches derived from attendance (e.g. a student's history) put it
 * in their key, so they can never serve data from before the change — also
 * after a reload (kept in sessionStorage, scoped to the account).
 * @param {string | number} classId
 */
function versionKey(classId) {
    return cacheKey(teacherScope(), 'attendance-version', String(classId));
}

/** @param {string | number | null | undefined} classId */
export function attendanceVersion(classId) {
    if (!classId) return 0;
    try {
        return Number(sessionStorage.getItem(versionKey(classId))) || 0;
    } catch (_) {
        return 0;
    }
}

/** @param {string | number | null | undefined} classId */
export function invalidateAttendanceSummary(classId) {
    if (!classId) return;
    invalidateCache(attendanceSummaryKey(classId));
    try {
        sessionStorage.setItem(versionKey(classId), String(attendanceVersion(classId) + 1));
    } catch (_) {}
}
