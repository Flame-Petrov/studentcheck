// @ts-check
/**
 * Attendance totals per class (GET /attendance/summary?class_id=...), cached
 * per account + class id with the shared stale-while-revalidate cache.
 *
 *   readAttendanceSummary(classId)   -> { data, at } | null  (cached, maybe stale)
 *   loadAttendanceSummary(classId)   -> Promise<{ data, current }> (shares in-flight requests)
 *   invalidateAttendanceSummary(id)     after saving attendance / changing the roster
 *
 * data = { byId: { [student_id]: count }, byFacultyNumber: { [fn]: count } }.
 * A student missing from both maps has no confirmed total (shown as
 * unavailable, never as 0).
 */

import { fetchClassAttendance } from '../api/attendanceApi.js';
import { readCache, isFresh, revalidate } from '../storage/cache.js';
import { attendanceSummaryKey, attendanceVersion, invalidateAttendanceSummary } from '../storage/invalidation.js';

export { attendanceSummaryKey, attendanceVersion, invalidateAttendanceSummary };

/** @typedef {import('../types.js').AttendanceSummary} AttendanceSummary */

export const ATTENDANCE_SUMMARY_MAX_AGE_MS = 60 * 1000;

/**
 * @param {import('../types.js').AttendanceSummaryResponse | null | undefined} payload
 * @returns {AttendanceSummary}
 */
function normalizeSummary(payload) {
    const items = Array.isArray(payload?.items) ? payload.items
        : Array.isArray(payload?.attendance) ? payload.attendance
            : [];
    /** @type {Record<string, number>} */
    const byId = {};
    /** @type {Record<string, number>} */
    const byFacultyNumber = {};
    items.forEach((row) => {
        const raw = row?.attendance_count ?? row?.count;
        const count = Number(raw);
        if (raw === null || raw === undefined || !Number.isFinite(count)) return;
        const id = String(row?.student_id ?? '').trim();
        const fn = String(row?.faculty_number ?? row?.facultyNumber ?? '').trim();
        if (id) byId[id] = count;
        if (fn) byFacultyNumber[fn] = count;
    });
    return { byId, byFacultyNumber };
}

/**
 * @param {string | number | null | undefined} classId
 * @returns {import('../types.js').CacheEntry<AttendanceSummary> | null} cached summary (maybe stale)
 */
export function readAttendanceSummary(classId) {
    if (!classId) return null;
    return readCache(attendanceSummaryKey(classId));
}

/**
 * @param {string | number | null | undefined} classId
 * @returns {boolean}
 */
export function isAttendanceSummaryFresh(classId) {
    return isFresh(readAttendanceSummary(classId), ATTENDANCE_SUMMARY_MAX_AGE_MS);
}

/**
 * @param {string | number} classId
 * @returns {Promise<import('../types.js').RevalidateResult<AttendanceSummary>>}
 */
export function loadAttendanceSummary(classId) {
    return revalidate(attendanceSummaryKey(classId), async () => normalizeSummary(await fetchClassAttendance(classId)));
}

/**
 * Confirmed total for a student, or null when the summary has none.
 * @param {AttendanceSummary | null | undefined} summary
 * @param {{ id?: string | number | null, facultyNumber?: string | number | null }} [student]
 * @returns {number | null}
 */
export function attendanceCountFor(summary, { id, facultyNumber } = {}) {
    if (!summary) return null;
    const byId = id ? summary.byId?.[String(id)] : undefined;
    if (byId !== undefined) return byId;
    const byFn = facultyNumber ? summary.byFacultyNumber?.[String(facultyNumber)] : undefined;
    return byFn !== undefined ? byFn : null;
}
