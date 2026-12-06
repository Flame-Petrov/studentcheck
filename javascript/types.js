// @ts-check
/**
 * Shared domain shapes, as JSDoc types only (this module exports no values).
 *
 * Refer to them from any layer in JSDoc, e.g.
 *   @param {import('../types.js').Student} student
 * Importing a type this way adds no runtime import, so it does not break the
 * layer rules in eslint.config.js.
 *
 * Shapes follow the API responses of studentcheck-server (server.js and
 * security/decryptors.js serializeStudent()).
 */

/** @typedef {'lecture' | 'seminar' | 'laboratory'} ClassType */

/**
 * A student as the API returns it (GET /students, GET /class_students) and as
 * rosters are stored on the device (storage/studentStorage.js resolves
 * faculty_number when it normalizes a record).
 * @typedef {Object} Student
 * @property {number | string | null} id            User id (a number from the API)
 * @property {number | string | null} [student_id]  Same as id
 * @property {string | null} [faculty_number]       Decrypted faculty number (9 characters)
 * @property {string | null} [facultyNumber]        Same as faculty_number
 * @property {string} [full_name]
 * @property {string | null} [email]
 * @property {string | null} [email_encrypted]
 * @property {string} [group]                       Group number, as text
 * @property {number | null} [course]               Year of study
 * @property {string | null} [faculty]
 * @property {string | null} [level]                Degree (bachelor, master, …)
 * @property {string | null} [specialization]
 */

/**
 * A class as GET /classes returns it.
 * @typedef {Object} ApiClass
 * @property {number} id
 * @property {string} name
 * @property {ClassType | null} [class_type]          null for classes created before types existed
 * @property {number} [teacher_id]
 * @property {number} [completed_classes_count]      Lessons held
 */

/**
 * A class in the teacher's cached class list (data/classesStore.js).
 * class_type: a type, null (none set) or missing (not known here).
 * @typedef {Object} ClassItem
 * @property {string} id
 * @property {string} name
 * @property {ClassType | null} [class_type]
 */

/**
 * An archived class (GET /classes/archived).
 * @typedef {Object} ArchivedClass
 * @property {number} id
 * @property {string} name
 * @property {string} archived_at
 * @property {number} lessons_count
 * @property {string | null} first_lesson_at
 * @property {string | null} last_lesson_at
 * @property {number} students_count
 */

/**
 * Scanner state of a student during a lesson.
 * @typedef {'none' | 'joined' | 'completed'} AttendanceMark
 */

/**
 * A scan time kept while the scanner is open (state/appState.js), in ms.
 * @typedef {{ joined_at: number | null, left_at: number | null }} StudentTimestamp
 */

/**
 * One student's record of an attendance session, as the scanner builds it
 * before saveAttendanceSession() (api/attendanceApi.js) sends it.
 * @typedef {Object} AttendanceRecord
 * @property {string | number | null} [student_id]
 * @property {string | number | null} [faculty_number]
 * @property {string | null} [status]
 * @property {number | Date | string | null} [joined_at]  ms, Date or ISO string
 * @property {number | Date | string | null} [left_at]
 */

/**
 * An attendance record as sent to POST /attendance/finish.
 * @typedef {Object} AttendancePayloadRecord
 * @property {string} [student_id]
 * @property {string} [faculty_number]
 * @property {string} [status]
 * @property {string} [joined_at]  ISO 8601
 * @property {string} [left_at]    ISO 8601
 */

/**
 * The body of POST /attendance/finish.
 * @typedef {Object} AttendanceSessionPayload
 * @property {number | string} class_id
 * @property {string} [class_name]
 * @property {string} [session_id]
 * @property {AttendancePayloadRecord[]} records
 */

/**
 * A row of GET /attendance/summary: an enrolled student and the number of
 * lessons they attended.
 * @typedef {Object} AttendanceSummaryRow
 * @property {number | string} [student_id]
 * @property {string} [full_name]
 * @property {string | null} [faculty_number]
 * @property {string | null} [facultyNumber]
 * @property {string | null} [faculty_number_encrypted]
 * @property {number | string | null} [attendance_count]
 * @property {number | string | null} [count]  Older name of attendance_count
 */

/**
 * GET /attendance/summary (`attendance` is an older name of `items`).
 * @typedef {{ items?: AttendanceSummaryRow[], attendance?: AttendanceSummaryRow[] }} AttendanceSummaryResponse
 */

/**
 * Attendance totals of a class, by student id and by faculty number
 * (data/attendanceSummaryStore.js). A student in neither map has no confirmed total.
 * @typedef {Object} AttendanceSummary
 * @property {Record<string, number>} byId
 * @property {Record<string, number>} byFacultyNumber
 */

/**
 * A scan with its times (GET /attendance/timestamps, GET /attendance/history).
 * @typedef {Object} AttendanceScan
 * @property {number | string} class_id
 * @property {number | string} student_id
 * @property {string} [full_name]
 * @property {string | null} [faculty_number]
 * @property {string | null} [facultyNumber]
 * @property {string | null} [faculty_number_encrypted]
 * @property {string | null} joined_at
 * @property {string | null} left_at
 */

/**
 * A student in the class creation wizard's index (state/appState.js).
 * @typedef {{ fullName: string, facultyNumber: string }} WizardStudent
 */

/**
 * An entry of the data cache (storage/cache.js): the data and when it was
 * stored (ms; 0 = always refresh).
 * @template T
 * @typedef {{ data: T, at: number }} CacheEntry
 */

/**
 * What revalidate() (storage/cache.js) resolves to: `current` is false when
 * the cache was invalidated or updated while the request was in flight.
 * @template T
 * @typedef {{ data: T, current: boolean }} RevalidateResult
 */

/**
 * An instance of the vendored html5-qrcode library (javascript/vendor/,
 * loaded on demand, so it has no type declarations here).
 * @typedef {{
 *   start(...args: any[]): Promise<any>,
 *   stop(): Promise<void>,
 *   clear(): void,
 *   [key: string]: any,
 * }} Html5QrcodeInstance
 */

export {};
