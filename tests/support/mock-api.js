/**
 * In-memory mock of the StudentCheck API (studentcheck-server) for Playwright
 * end-to-end tests of the frontend.
 *
 *   const state = createMockState();
 *   await installMockApi(page, state);          // answers API_ORIGIN/** from `state`
 *   await loginAs(page, 'teacher', state);      // signed in before page scripts run
 *   await page.goto('/teacherHomepage.html');
 *   expect(state.unhandled).toEqual([]);
 *
 * Responses copy server.js / billingRoutes.js: same property names, nesting,
 * status codes and error bodies. Things the real database does that show up in
 * the JSON are kept too, e.g. bigint ids that node-postgres returns as strings
 * (GET /classes `id`/`teacher_id`, POST /classes `class`, timestamps `class_id`)
 * and the raw `faculty_number_encrypted` / `email_encrypted` values.
 *
 * Not copied: login throttling (429 after a failed login), per-route rate
 * limits, the 120 ms minimum duration of the check-email/faculty-number probes
 * and the backup routes (not called by the frontend).
 *
 * Tokens are fixed strings (see `state.tokens`): `mock-teacher-token` for the
 * teacher, `mock-student-token` for the default student. Delete an entry from
 * `state.tokens` to make that session "expire" (the routes then answer 401).
 *
 * Assistants (Асистент): accounts the teacher created (`state.assistants`).
 * They log in on /teacherLogin (role "assistant"), see only the classes in
 * `state.courseAssistants`, and get 403 { code: 'role_not_allowed' } from the
 * teacher-only routes (auth 'teacher'); routes with auth 'staff' take both.
 */

import { randomUUID } from 'node:crypto';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Route} Route */

/**
 * @typedef {Object} MockTeacher
 * @property {number} id
 * @property {string} full_name
 * @property {string} email
 * @property {string} password
 * @property {string} email_encrypted
 */

/**
 * @typedef {Object} MockStudent
 * @property {number} id
 * @property {string} full_name
 * @property {string} email
 * @property {string} password
 * @property {string} faculty_number
 * @property {number} program_id
 * @property {number} study_year
 * @property {number} group_number
 * @property {string} email_encrypted
 * @property {string} faculty_number_encrypted
 */

/**
 * @typedef {Object} MockClass
 * @property {number} id
 * @property {number} teacher_id
 * @property {string} name
 * @property {'lecture'|'seminar'|'laboratory'|null} class_type
 * @property {string} created_at
 * @property {string|null} archived_at
 * @property {string|null} deleted_at
 */

/**
 * @typedef {Object} MockLesson
 * @property {number} id
 * @property {number} course_id
 * @property {string|null} started_at
 * @property {string|null} ended_at
 * @property {string|null} client_session_id
 * @property {number|null} [started_by]  user id of whoever ran the scanner (null = the class's teacher)
 */

/**
 * @typedef {Object} MockAssistant
 * @property {number} id
 * @property {number} teacher_id
 * @property {string} full_name
 * @property {string} email
 * @property {string} password
 * @property {string} email_encrypted
 * @property {string|null} deleted_at
 */

/**
 * @typedef {Object} MockRecord
 * @property {number} lesson_id
 * @property {number} student_id
 * @property {string} status_code  'present' | 'absent' (the only rows in attendance_statuses)
 * @property {string|null} joined_at
 * @property {string|null} left_at
 */

/**
 * @typedef {Object} MockRequestLog
 * @property {string} method
 * @property {string} path
 * @property {Object<string, string>} query
 * @property {any} body  parsed JSON, the raw text when it is not JSON, or null
 */

/**
 * @typedef {Object} MockState
 * @property {{ teacher: {email: string, password: string}, student: {facultyNumber: string, password: string}, assistant: {email: string, password: string} }} credentials
 * @property {MockTeacher[]} teachers
 * @property {MockStudent[]} students
 * @property {Array<{code: string, name_bg: string, name_en: string}>} degrees
 * @property {Array<{id: number, code: string, name_bg: string, name_en: string}>} faculties
 * @property {Array<{id: number, faculty_id: number, degree_code: string, code: string, name_bg: string, name_en: string}>} programs
 * @property {Array<{code: string, name_bg: string, name_en: string, counts_as_present: boolean}>} attendanceStatuses
 * @property {MockClass[]} classes
 * @property {Array<{course_id: number, student_id: number}>} enrollments
 * @property {MockLesson[]} lessons
 * @property {MockRecord[]} records
 * @property {Array<{teacher_id: number, plan: string|null, subscription_status: string|null, current_period_end: string|null, stripe_customer_id: string|null, stripe_subscription_id: string|null}>} billingAccounts
 * @property {string} billingPortalUrl  URL POST /api/billing/portal answers with
 * @property {MockAssistant[]} assistants
 * @property {Array<{course_id: number, assistant_id: number}>} courseAssistants
 * @property {Object<string, {role: 'teacher'|'student'|'assistant', id: number}>} tokens  bearer token -> session
 * @property {{ user: number, course: number, lesson: number }} nextIds
 * @property {MockRequestLog[]} requests  every request the mock received, in order
 * @property {string[]} unhandled  "METHOD /path" of requests no server route answers
 */

/**
 * @typedef {Object} MockApiOptions
 * @property {number} [latencyMs=0]  delay before each response (not preflights)
 * @property {Object<string, number|{status: number, body?: any}>} [failRoutes={}]
 *   'GET /classes' (or a route pattern such as 'GET /student/courses/:classId/lessons')
 *   -> status code, or { status, body }, answered instead of the real handler
 */

export const API_ORIGIN = 'https://studentcheck-server.onrender.com';

const TEACHER_TOKEN = 'mock-teacher-token';
const STUDENT_TOKEN = 'mock-student-token';
const DEFAULT_PASSWORD = 'Passw0rd!';
// security/jwtConfig.js: JWT_EXPIRES_IN defaults to "12h"
const JWT_EXPIRES_IN_SECONDS = 12 * 60 * 60;

const CLASS_TYPES = ['lecture', 'seminar', 'laboratory'];
const DUPLICATE_CLASS_NAME_RESPONSE = { error: 'You already have a class with this name' };
const INTERNAL_ERROR = { error: 'Internal server error' };
const ATTENDANCE_POSITIVE_STATUSES = new Set(['attended', 'present', 'completed', 'checked_in', 'checked-in']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FACULTY_NUMBER_REGEX = /^\d{6,12}$/;
const MINUTE_MS = 60 * 1000;

// ---------- Lookup data (db/schema.sql) ----------

const DEGREES = [
    { code: 'bachelor', name_bg: 'Бакалавър', name_en: 'Bachelor' },
    { code: 'master', name_bg: 'Магистър', name_en: 'Master' },
    { code: 'phd', name_bg: 'Докторант', name_en: 'PhD' },
];

const FACULTIES = [
    { id: 1, code: 'economics', name_bg: 'Икономика', name_en: 'Economics' },
];

const PROGRAMS = [
    ['bachelor', 'bachelor-business-management-1', 'Бизнес управление 1', 'Business Management 1'],
    ['bachelor', 'bachelor-business-management-2', 'Бизнес управление 2', 'Business Management 2'],
    ['bachelor', 'bachelor-industrial-management', 'Индустриален мениджмънт', 'Industrial Management'],
    ['bachelor', 'bachelor-industrial-management-in-english', 'Индустриален мениджмънт (английски)', 'Industrial Management in English'],
    ['bachelor', 'bachelor-management-and-business-information-systems', 'Мениджмънт и бизнес информационни системи', 'Management and Business Information Systems'],
    ['master', 'master-business-management', 'Бизнес управление', 'Business Management'],
    ['master', 'master-business-management-in-english', 'Бизнес управление (английски)', 'Business Management in English'],
    ['master', 'master-senior-management', 'Висш мениджмънт', 'Senior Management'],
    ['master', 'master-industrial-management', 'Индустриален мениджмънт', 'Industrial Management'],
    ['master', 'master-industrial-management-in-english', 'Индустриален мениджмънт (английски)', 'Industrial Management in English'],
    ['master', 'master-intellectual-property-and-innovation', 'Интелектуална собственост и иновации', 'Intellectual Property and Innovation'],
    ['master', 'master-electricity-management', 'Електроенергийно управление', 'Electricity Management'],
].map(([degree_code, code, name_bg, name_en], index) => ({ id: index + 1, faculty_id: 1, degree_code, code, name_bg, name_en }));

const ATTENDANCE_STATUSES = [
    { code: 'present', name_bg: 'Присъствие', name_en: 'Present', counts_as_present: true },
    { code: 'absent', name_bg: 'Отсъствие', name_en: 'Absent', counts_as_present: false },
];

// ---------- Seed data ----------

const TEACHER_SEED = { id: 1, full_name: 'Мария Иванова Петрова', email: 'teacher@example.com' };
// The teacher's assistants: the first is in Микроикономика (id 11) and ran its last lesson
const ASSISTANT_SEED = [
    { id: 51, full_name: 'Иван Колев', email: 'assistant@example.com', classes: [11] },
    { id: 52, full_name: 'Петя Стоянова', email: 'petya@example.com', classes: [] },
];

const STUDENT_SEED = [
    { id: 101, full_name: 'Георги Петров Димитров', email: 'georgi.dimitrov@example.com', faculty_number: '221234567', program: 'bachelor-industrial-management', study_year: 3, group_number: 37 },
    { id: 102, full_name: 'Анна Николова Стоянова', email: 'anna.stoyanova@example.com', faculty_number: '221234581', program: 'bachelor-industrial-management', study_year: 3, group_number: 37 },
    { id: 103, full_name: 'Иван Христов Колев', email: 'ivan.kolev@example.com', faculty_number: '221234593', program: 'bachelor-industrial-management', study_year: 3, group_number: 38 },
    { id: 104, full_name: 'Елена Тодорова Василева', email: 'elena.vasileva@example.com', faculty_number: '221234604', program: 'bachelor-management-and-business-information-systems', study_year: 3, group_number: 39 },
    { id: 105, full_name: 'Николай Стефанов Илиев', email: 'nikolay.iliev@example.com', faculty_number: '231234615', program: 'bachelor-business-management-1', study_year: 2, group_number: 40 },
    { id: 106, full_name: 'Десислава Петкова Маринова', email: 'desislava.marinova@example.com', faculty_number: '241234626', program: 'master-business-management', study_year: 1, group_number: 41 },
];

/*
 * One string per enrolled student, one character per lesson (oldest first):
 *   P present on time   L present, scanned 14-23 min after the first scan (late)
 *   E present, left about 40 min early   A saved absence   . no record (not enrolled yet)
 * Lateness/early leaving are not statuses on the server (only present/absent
 * exist); the frontend derives them from joined_at/left_at.
 */
const CLASS_SEED = [
    {
        id: 11, name: 'Микроикономика', class_type: 'lecture', createdDaysAgo: 63,
        lessonDaysAgo: [56, 49, 42, 35, 28, 21, 14, 7], hourUtc: 8, minuteUtc: 0,
        attendance: {
            101: 'PPLPAPPP',
            102: 'PPPPPPPP',
            103: 'PAPLPPAP',
            104: 'PPEPPAPP',
            105: 'AAPAALAA',
            106: '..PPPAPP',
        },
    },
    {
        id: 12, name: 'Финансов мениджмънт', class_type: 'seminar', createdDaysAgo: 50,
        lessonDaysAgo: [47, 40, 33, 26, 19, 12], hourUtc: 10, minuteUtc: 0,
        attendance: {
            101: 'PPAPLP',
            102: 'PLPPPP',
            103: 'AAPAPA',
            104: 'PPPPEP',
        },
    },
    {
        id: 13, name: 'Бизнес информационни системи', class_type: 'laboratory', createdDaysAgo: 46,
        lessonDaysAgo: [45, 31, 17, 3], hourUtc: 12, minuteUtc: 30,
        attendance: {
            101: 'PPPA',
            103: 'PLPP',
            105: 'PAAP',
            106: 'PPLP',
        },
    },
    {
        id: 10, name: 'Маркетинг', class_type: 'seminar', createdDaysAgo: 95, archivedDaysAgo: 30,
        lessonDaysAgo: [80, 73], hourUtc: 9, minuteUtc: 0,
        attendance: {
            101: 'PP',
            102: 'PA',
            104: 'PP',
            105: 'AP',
        },
    },
];

// ---------- Small helpers ----------

/** Same as security/cryptoService.js normalize(). */
function normalize(value) {
    return typeof value === 'string' ? value.trim().toLowerCase() : String(value || '').trim().toLowerCase();
}

function parsePositiveInteger(value) {
    const parsed = Number.parseInt(String(value), 10);
    if (!Number.isInteger(parsed) || parsed <= 0) return null;
    return parsed;
}

function iso(value) {
    return value ? new Date(value).toISOString() : null;
}

function ms(value) {
    return value ? new Date(value).getTime() : null;
}

function byName(a, b) {
    return String(a).localeCompare(String(b), 'bg');
}

/** Stand-in for encryptRaw(): base64([IV(12)][TAG(16)][CIPHERTEXT]), not decryptable. */
function fakeCiphertext(plain, seed) {
    const head = Buffer.alloc(28);
    for (let i = 0; i < head.length; i += 1) head[i] = (seed * 31 + i * 17) % 256;
    const body = Buffer.from(String(plain), 'utf8').map((byte, i) => byte ^ ((seed + i * 7) % 256));
    return Buffer.concat([head, body]).toString('base64');
}

function send(status, body, headers = {}) {
    return { status, body, headers };
}

// ---------- State ----------

/**
 * A fresh in-memory dataset: 1 teacher, 6 students, 3 active classes (lecture,
 * seminar, laboratory) with enrollments and past lessons, 1 archived class and
 * an active billing plan. Dates are relative to `now`.
 * @param {{ now?: number }} [options]
 * @returns {MockState}
 */
export function createMockState(options = {}) {
    const now = options.now ?? Date.now();
    const today = new Date(now);
    const dayAt = (daysAgo, hour = 0, minute = 0) =>
        new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysAgo, hour, minute)).getTime();

    const programIdByCode = new Map(PROGRAMS.map((p) => [p.code, p.id]));

    /** @type {MockTeacher[]} */
    const teachers = [{
        ...TEACHER_SEED,
        password: DEFAULT_PASSWORD,
        email_encrypted: fakeCiphertext(TEACHER_SEED.email, TEACHER_SEED.id),
    }];

    /** @type {MockStudent[]} */
    const students = STUDENT_SEED.map((s) => ({
        id: s.id,
        full_name: s.full_name,
        email: s.email,
        password: DEFAULT_PASSWORD,
        faculty_number: s.faculty_number,
        program_id: /** @type {number} */ (programIdByCode.get(s.program)),
        study_year: s.study_year,
        group_number: s.group_number,
        email_encrypted: fakeCiphertext(s.email, s.id),
        faculty_number_encrypted: fakeCiphertext(s.faculty_number, s.id + 1000),
    }));

    /** @type {MockClass[]} */
    const classes = [];
    /** @type {Array<{course_id: number, student_id: number}>} */
    const enrollments = [];
    /** @type {MockLesson[]} */
    const lessons = [];
    /** @type {MockRecord[]} */
    const records = [];
    let lessonId = 200;

    for (const seed of CLASS_SEED) {
        classes.push({
            id: seed.id,
            teacher_id: TEACHER_SEED.id,
            name: seed.name,
            class_type: /** @type {MockClass['class_type']} */ (seed.class_type),
            created_at: iso(dayAt(seed.createdDaysAgo, 7, 15)),
            archived_at: seed.archivedDaysAgo ? iso(dayAt(seed.archivedDaysAgo, 14, 5)) : null,
            deleted_at: null,
        });

        const studentIds = Object.keys(seed.attendance).map(Number);
        studentIds.forEach((studentId) => enrollments.push({ course_id: seed.id, student_id: studentId }));

        seed.lessonDaysAgo.forEach((daysAgo, li) => {
            lessonId += 1;
            const start = dayAt(daysAgo, seed.hourUtc, seed.minuteUtc);
            const lessonRecords = [];
            studentIds.forEach((studentId, si) => {
                const mark = seed.attendance[studentId][li];
                if (!mark || mark === '.') return;
                if (mark === 'A') {
                    lessonRecords.push({ lesson_id: lessonId, student_id: studentId, status_code: 'absent', joined_at: null, left_at: null });
                    return;
                }
                // The first on-time scan of a lesson is exactly at `start`
                const onTimeOffset = ((si + li) % 5) * MINUTE_MS + ((si * 13 + li * 7) % 60) * 1000;
                const joined = mark === 'L'
                    ? start + (14 + ((si * 3 + li) % 10)) * MINUTE_MS
                    : start + onTimeOffset;
                const left = mark === 'E'
                    ? start + (48 + (si % 3) * 4) * MINUTE_MS
                    : start + (88 + ((si + li * 2) % 5)) * MINUTE_MS;
                lessonRecords.push({ lesson_id: lessonId, student_id: studentId, status_code: 'present', joined_at: iso(joined), left_at: iso(left) });
            });
            // Like /attendance/finish: the lesson spans the first to the last scan
            const scans = lessonRecords.flatMap((r) => [r.joined_at, r.left_at]).filter(Boolean).map((v) => Date.parse(v));
            lessons.push({
                id: lessonId,
                course_id: seed.id,
                started_at: iso(scans.length ? Math.min(...scans) : start),
                ended_at: scans.length ? iso(Math.max(...scans)) : null,
                client_session_id: `seed-session-${lessonId}`,
            });
            records.push(...lessonRecords);
        });
    }

    /** @type {MockAssistant[]} */
    const assistants = ASSISTANT_SEED.map((a) => ({
        id: a.id,
        teacher_id: TEACHER_SEED.id,
        full_name: a.full_name,
        email: a.email,
        password: DEFAULT_PASSWORD,
        email_encrypted: fakeCiphertext(a.email, a.id),
        deleted_at: null,
    }));
    const courseAssistants = ASSISTANT_SEED.flatMap((a) => a.classes.map((courseId) => ({ course_id: courseId, assistant_id: a.id })));
    for (const lesson of lessons) lesson.started_by = TEACHER_SEED.id;
    const lastMicro = lessons.filter((l) => l.course_id === 11).sort(compareLessons).at(-1);
    if (lastMicro) lastMicro.started_by = ASSISTANT_SEED[0].id;

    return {
        credentials: {
            teacher: { email: TEACHER_SEED.email, password: DEFAULT_PASSWORD },
            student: { facultyNumber: '221234567', password: DEFAULT_PASSWORD },
            assistant: { email: ASSISTANT_SEED[0].email, password: DEFAULT_PASSWORD },
        },
        assistants,
        courseAssistants,
        teachers,
        students,
        degrees: structuredClone(DEGREES),
        faculties: structuredClone(FACULTIES),
        programs: structuredClone(PROGRAMS),
        attendanceStatuses: structuredClone(ATTENDANCE_STATUSES),
        classes,
        enrollments,
        lessons,
        records,
        billingAccounts: [{
            teacher_id: TEACHER_SEED.id,
            plan: 'pro',
            subscription_status: 'active',
            current_period_end: iso(dayAt(-24, 10, 0)),
            stripe_customer_id: 'cus_mock_studentcheck',
            stripe_subscription_id: 'sub_mock_studentcheck',
        }],
        billingPortalUrl: 'https://billing.stripe.com/p/session/test_mock_portal',
        tokens: {
            [TEACHER_TOKEN]: { role: 'teacher', id: TEACHER_SEED.id },
            [STUDENT_TOKEN]: { role: 'student', id: 101 },
        },
        nextIds: { user: 107, course: 14, lesson: lessonId + 1 },
        requests: [],
        unhandled: [],
    };
}

// ---------- Domain helpers (mirror the SQL in server.js) ----------

function findStudentById(state, id) {
    return state.students.find((s) => s.id === id) || null;
}

function findStudentByFacultyNumber(state, value) {
    const norm = normalize(String(value ?? ''));
    if (!norm) return null;
    return state.students.find((s) => normalize(s.faculty_number) === norm) || null;
}

function anyStateClass(state, id) {
    return state.classes.find((c) => c.id === id) || null;
}

/** A row of the active_courses view. */
function activeClass(state, id) {
    const course = anyStateClass(state, id);
    return course && !course.archived_at && !course.deleted_at ? course : null;
}

function activeClassesOf(state, teacherId) {
    return state.classes.filter((c) => c.teacher_id === teacherId && !c.archived_at && !c.deleted_at);
}

function countsAsPresent(state, statusCode) {
    return Boolean(state.attendanceStatuses.find((s) => s.code === statusCode)?.counts_as_present);
}

function lessonsOf(state, courseId) {
    return state.lessons.filter((l) => l.course_id === courseId);
}

function lessonById(state, id) {
    return state.lessons.find((l) => l.id === id) || null;
}

/** ORDER BY started_at ASC NULLS FIRST, id ASC */
function compareLessons(a, b) {
    const at = a.started_at ? Date.parse(a.started_at) : -Infinity;
    const bt = b.started_at ? Date.parse(b.started_at) : -Infinity;
    return at - bt || a.id - b.id;
}

/** student_course_attendance view: lessons_total / lessons_attended. */
function courseAttendance(state, courseId, studentId) {
    const lessonIds = new Set(lessonsOf(state, courseId).map((l) => l.id));
    const rows = state.records.filter((r) => r.student_id === studentId && lessonIds.has(r.lesson_id));
    return {
        total: rows.length,
        attended: rows.filter((r) => countsAsPresent(state, r.status_code)).length,
    };
}

function isEnrolled(state, courseId, studentId) {
    return state.enrollments.some((e) => e.course_id === courseId && e.student_id === studentId);
}

function enrolledStudents(state, courseId) {
    return state.enrollments
        .filter((e) => e.course_id === courseId)
        .map((e) => findStudentById(state, e.student_id))
        .filter(Boolean);
}

function canonicalFacultyNumber(value) {
    const text = String(value ?? '').trim();
    return text ? text.toUpperCase() : null;
}

/** security/decryptors.js serializeStudent() over STUDENT_PROFILE_COLUMNS_SQL. */
function serializeStudent(state, student) {
    const program = state.programs.find((p) => p.id === student.program_id);
    const faculty = program ? state.faculties.find((f) => f.id === program.faculty_id) : null;
    const degree = program ? state.degrees.find((d) => d.code === program.degree_code) : null;
    const facultyNumber = canonicalFacultyNumber(student.faculty_number);
    return {
        id: student.id,
        student_id: student.id,
        faculty_number: facultyNumber,
        facultyNumber,
        full_name: student.full_name || '',
        group: String(student.group_number),
        email: EMAIL_REGEX.test(student.email) ? student.email.toLowerCase() : null,
        email_encrypted: student.email_encrypted,
        course: student.study_year,
        faculty: faculty ? faculty.name_en : undefined,
        level: degree ? degree.name_en : undefined,
        specialization: program ? program.name_en : undefined,
    };
}

/** withAttendanceStudentIdentifiers(): the row as selected, plus faculty_number/facultyNumber. */
function withAttendanceIdentifiers(row, student) {
    const response = { ...row };
    const facultyNumber = canonicalFacultyNumber(student?.faculty_number);
    response.student_id = student?.id ?? parsePositiveInteger(row.student_id);
    if (facultyNumber) {
        response.faculty_number = facultyNumber;
        response.facultyNumber = facultyNumber;
    }
    return response;
}

/** CLASS_COLUMNS_SQL row: bigint columns come back from node-postgres as strings. */
function classRow(state, course) {
    return {
        id: String(course.id),
        teacher_id: String(course.teacher_id),
        name: course.name,
        class_type: course.class_type,
        completed_classes_count: lessonsOf(state, course.id).length,
    };
}

/** addStudentsToClass() in server.js: unknown faculty numbers are skipped. */
function addStudentsToClass(state, classId, students) {
    const facultyNumbers = students
        .map((s) => (typeof s === 'string' || typeof s === 'number' ? String(s) : s?.facultyNumber || s?.faculty_number))
        .filter(Boolean);
    let added = 0;
    const seen = new Set();
    for (const value of facultyNumbers) {
        const student = findStudentByFacultyNumber(state, value);
        if (!student || seen.has(student.id)) continue;
        seen.add(student.id);
        if (!isEnrolled(state, classId, student.id)) {
            state.enrollments.push({ course_id: classId, student_id: student.id });
            added += 1;
        }
    }
    return added;
}

/** First free "<name> (n)" among the teacher's active classes. */
function suggestFreeClassName(state, teacherId, name) {
    const taken = new Set(activeClassesOf(state, teacherId).map((c) => String(c.name).toLocaleLowerCase()));
    for (let n = 2; n < 1000; n += 1) {
        const candidate = `${name} (${n})`;
        if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
    }
    return `${name} (${Date.now()})`;
}

function nameTaken(state, teacherId, name, exceptId = null) {
    return activeClassesOf(state, teacherId).some((c) => c.name === name && c.id !== exceptId);
}

/** Class scans (present records with times), newest first; fetchClassScans(). */
function classScans(state, classId, studentId = null) {
    const lessonIds = new Set(lessonsOf(state, classId).map((l) => l.id));
    return state.records
        .filter((r) => lessonIds.has(r.lesson_id)
            && (studentId === null || r.student_id === studentId)
            && (r.joined_at || r.left_at))
        .sort((a, b) => Date.parse(b.joined_at || b.left_at) - Date.parse(a.joined_at || a.left_at))
        .map((r) => {
            const student = findStudentById(state, r.student_id);
            return withAttendanceIdentifiers({
                class_id: String(classId),
                student_id: String(r.student_id),
                full_name: student?.full_name,
                faculty_number_encrypted: student?.faculty_number_encrypted,
                joined_at: iso(r.joined_at),
                left_at: iso(r.left_at),
            }, student);
        });
}

function issueToken(state, role, id) {
    const existing = Object.entries(state.tokens).find(([, s]) => s.role === role && s.id === id);
    if (existing) return existing[0];
    const token = `mock-${role}-token-${id}`;
    state.tokens[token] = { role, id };
    return token;
}

function teacherLoginBody(state, teacher, role = 'teacher') {
    const token = issueToken(state, role, teacher.id);
    return {
        message: role === 'assistant' ? 'Assistant login successful' : 'Teacher login successful',
        role,
        teacher: {
            email: teacher.email.toLowerCase(),
            fullName: teacher.full_name,
            role,
        },
        token,
        accessToken: token,
        expiresIn: JWT_EXPIRES_IN_SECONDS,
        loginSuccess: true,
    };
}

function studentLoginBody(state, student) {
    return {
        message: 'Student login successful',
        student: serializeStudent(state, student),
        token: issueToken(state, 'student', student.id),
        expiresIn: JWT_EXPIRES_IN_SECONDS,
        loginSuccess: true,
    };
}

function findProgram(state, facultyLabel, levelLabel, specializationLabel) {
    const f = normalize(String(facultyLabel ?? ''));
    const l = normalize(String(levelLabel ?? ''));
    const s = normalize(String(specializationLabel ?? ''));
    const matches = (row, value) => [row.code, row.name_en, row.name_bg].some((v) => normalize(v) === value);
    return state.programs.find((p) => {
        const faculty = state.faculties.find((x) => x.id === p.faculty_id);
        const degree = state.degrees.find((x) => x.code === p.degree_code);
        return faculty && degree && matches(faculty, f) && matches(degree, l) && matches(p, s);
    }) || null;
}

// ---------- Auth (security/teacherAuth.js + requireTeacherAuth / requireStudentAuth) ----------

function parseAuthorizationHeader(header) {
    const raw = String(header || '').trim();
    if (!raw) return { ok: false, error: 'Missing bearer token' };
    const parts = raw.split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {
        return { ok: false, error: 'Invalid bearer token format' };
    }
    if (!parts[1]) return { ok: false, error: 'Missing bearer token' };
    return { ok: true, token: parts[1] };
}

/**
 * role: 'teacher' (requireTeacherAuth: an assistant gets 403), 'staff'
 * (requireStaffAuth: teacher or assistant), 'assistant', or 'student'.
 * @returns {{ id: number, role: string } | { response: ReturnType<typeof send> }}
 */
function authenticate(state, headers, role) {
    const parsed = parseAuthorizationHeader(headers.authorization);
    if (!parsed.ok) return { response: send(401, { error: parsed.error }) };
    const session = state.tokens[parsed.token];
    const invalid = { response: send(401, { error: 'Invalid or expired token' }) };
    if (!session) return invalid;
    if (role === 'student') {
        return session.role === 'student' && state.students.some((s) => s.id === session.id) ? { id: session.id, role: 'student' } : invalid;
    }
    if (session.role !== 'teacher' && session.role !== 'assistant') return invalid;
    const exists = session.role === 'teacher'
        ? state.teachers.some((t) => t.id === session.id)
        : state.assistants.some((a) => a.id === session.id && !a.deleted_at);
    if (!exists) return invalid;
    const allowed = role === 'staff' ? ['teacher', 'assistant'] : [role];
    if (!allowed.includes(session.role)) {
        return { response: send(403, { error: session.role === 'assistant' ? 'Not available for assistants' : 'Only for assistants', code: 'role_not_allowed' }) };
    }
    return { id: session.id, role: session.role };
}

/** Classes this user may see: a teacher's own, or the ones an assistant is assigned to. */
function visibleClasses(ctx) {
    if (ctx.assistantId) {
        const ids = new Set(ctx.state.courseAssistants.filter((ca) => ca.assistant_id === ctx.assistantId).map((ca) => ca.course_id));
        return ctx.state.classes.filter((c) => !c.archived_at && !c.deleted_at && ids.has(c.id));
    }
    return activeClassesOf(ctx.state, ctx.teacherId);
}

/** requireOwnedClass: class_id from body or query; invalid ids are left to the route. */
function ownedClassCheck(ctx) {
    const raw = ctx.body?.class_id ?? ctx.query.class_id;
    const classId = Number.parseInt(String(raw ?? ''), 10);
    if (!Number.isInteger(classId) || classId <= 0) return null;
    const course = activeClass(ctx.state, classId);
    if (!course) return send(404, { error: 'Class not found' });
    // requireClassAccess: an assistant must be assigned to the class
    if (ctx.assistantId) {
        const assigned = ctx.state.courseAssistants.some((ca) => ca.course_id === classId && ca.assistant_id === ctx.assistantId);
        return assigned ? null : send(403, { error: 'Class is not assigned to this assistant' });
    }
    if (course.teacher_id !== ctx.teacherId) return send(403, { error: 'Class does not belong to authenticated teacher' });
    return null;
}

/** ensureTeacherOwnsClass(): active class of this teacher. */
function teacherActiveClass(ctx, classId, forbiddenMessage) {
    const course = activeClass(ctx.state, classId);
    if (!course) return { response: send(404, { error: 'Class not found' }) };
    if (course.teacher_id !== ctx.teacherId) return { response: send(403, { error: forbiddenMessage }) };
    return { course };
}

/** findTeacherCourse(): the teacher's class in any state. */
function teacherCourseAnyState(ctx, classId, forbiddenMessage) {
    if (!classId) return { response: send(400, { error: 'classId is required' }) };
    const course = anyStateClass(ctx.state, classId);
    if (!course) return { response: send(404, { error: 'Class not found' }) };
    if (course.teacher_id !== ctx.teacherId) return { response: send(403, { error: forbiddenMessage }) };
    return { course };
}

// ---------- Route handlers ----------

/**
 * @typedef {Object} Ctx
 * @property {MockState} state
 * @property {string} method
 * @property {string} path
 * @property {Object<string, string>} params
 * @property {Object<string, string>} query
 * @property {any} body
 * @property {Object<string, string>} headers
 * @property {number} [teacherId]
 * @property {number} [assistantId]
 * @property {number} [studentId]
 */

function healthz() {
    return send(200, { ok: true, service: 'studentcheck-server', timestamp: new Date().toISOString() }, { 'Cache-Control': 'no-store' });
}

function heartbeat() {
    return send(204, null, { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', Pragma: 'no-cache', Expires: '0' });
}

function teacherLogin(ctx) {
    const { email, password } = ctx.body || {};
    if (!email || !password) return send(401, { error: 'Invalid credentials' });
    const emailNorm = normalize(email);
    const teacher = ctx.state.teachers.find((t) => normalize(t.email) === emailNorm);
    if (teacher) {
        if (teacher.password !== password) return send(401, { error: 'Invalid credentials' });
        return send(200, teacherLoginBody(ctx.state, teacher));
    }
    // Teachers and assistants log in here; a deleted assistant cannot
    const assistant = ctx.state.assistants.find((a) => !a.deleted_at && normalize(a.email) === emailNorm);
    if (!assistant || assistant.password !== password) return send(401, { error: 'Invalid credentials' });
    return send(200, teacherLoginBody(ctx.state, assistant, 'assistant'));
}

function studentLogin(ctx) {
    const { facultyNumber, password } = ctx.body || {};
    if (!facultyNumber || !password) return send(401, { error: 'Invalid credentials' });
    const student = findStudentByFacultyNumber(ctx.state, facultyNumber);
    if (!student || student.password !== password) return send(401, { error: 'Invalid credentials' });
    return send(200, studentLoginBody(ctx.state, student));
}

function checkEmail(ctx) {
    const input = ctx.body?.email;
    if (typeof input !== 'string') return send(400, { error: 'Invalid payload' });
    const email = normalize(input);
    if (!EMAIL_REGEX.test(email)) return send(400, { error: 'Invalid email format' });
    // Any account (student or teacher) already using the email blocks registration
    const exists = [...ctx.state.teachers, ...ctx.state.students].some((u) => normalize(u.email) === email);
    return send(200, { exists });
}

function checkFacultyNumber(ctx) {
    const input = ctx.body?.facultyNumber;
    if (typeof input !== 'string') return send(400, { error: 'Invalid payload' });
    const facultyNumber = normalize(input);
    if (!FACULTY_NUMBER_REGEX.test(facultyNumber)) return send(400, { error: 'Invalid faculty number format' });
    return send(200, { exists: Boolean(findStudentByFacultyNumber(ctx.state, facultyNumber)) });
}

function registration(ctx) {
    const { state } = ctx;
    const user = ctx.body || {};
    const fullName = `${user.firstName} ${user.middleName || ''} ${user.lastName}`.replace(/\s+/g, ' ').trim();
    const group = Number.parseInt(String(user.group), 10);

    if (user.course === undefined || user.course === null || !['1', '2', '3', '4'].includes(String(user.course))) {
        return send(400, { message: 'Invalid course. Must be 1–4.' });
    }
    if (!Number.isInteger(group) || group < 30 || group > 50) {
        return send(400, { message: 'Invalid group. Must be 30-50.' });
    }
    if (!user.email || !user.facultyNumber || !user.password) {
        return send(400, { message: 'Email, faculty number and password are required.' });
    }
    const email = normalize(user.email);
    const facultyNumber = normalize(user.facultyNumber);
    if (!EMAIL_REGEX.test(email) || !FACULTY_NUMBER_REGEX.test(facultyNumber)) {
        return send(400, { message: 'Invalid registration data.' });
    }
    const program = findProgram(state, user.faculty, user.level, user.specialization);
    if (!program) return send(400, { message: 'Invalid faculty, level or specialization.' });

    const conflicts = {
        email: [...state.teachers, ...state.students].some((u) => normalize(u.email) === email),
        facultyNumber: Boolean(findStudentByFacultyNumber(state, facultyNumber)),
    };
    if (conflicts.email || conflicts.facultyNumber) {
        return send(409, {
            error: 'Registration failed. Please use a different email or faculty number.',
            conflicts,
            registrationSuccess: false,
        });
    }

    const id = state.nextIds.user++;
    /** @type {MockStudent} */
    const student = {
        id,
        full_name: fullName,
        email,
        password: String(user.password),
        faculty_number: facultyNumber,
        program_id: program.id,
        study_year: Number(user.course),
        group_number: group,
        email_encrypted: fakeCiphertext(email, id),
        faculty_number_encrypted: fakeCiphertext(facultyNumber, id + 1000),
    };
    state.students.push(student);
    return send(200, { message: 'User registration successful', student: serializeStudent(state, student), registrationSuccess: true });
}

function listStudents(ctx) {
    const { state, query } = ctx;
    const { level, faculty, specialization, group, search } = query;
    const matches = (row, value) => {
        const v = normalize(String(value));
        return [row.code, row.name_en, row.name_bg].some((x) => normalize(x) === v);
    };
    const students = state.students
        .filter((s) => {
            const program = state.programs.find((p) => p.id === s.program_id);
            if (!program) return false;
            if (level && !matches(state.degrees.find((d) => d.code === program.degree_code) || {}, level)) return false;
            if (faculty && !matches(state.faculties.find((f) => f.id === program.faculty_id) || {}, faculty)) return false;
            if (specialization && !matches(program, specialization)) return false;
            if (group && String(s.group_number) !== String(group).trim()) return false;
            if (search) {
                const needle = String(search).trim().toLowerCase();
                const nameHit = s.full_name.toLowerCase().includes(needle);
                const facultyNumberHit = normalize(s.faculty_number) === normalize(String(search));
                if (!nameHit && !facultyNumberHit) return false;
            }
            return true;
        })
        .sort((a, b) => b.id - a.id)
        .map((s) => serializeStudent(state, s));
    return send(200, { students });
}

function createClass(ctx) {
    const { state } = ctx;
    const { name, students, class_type: classType } = ctx.body || {};
    const className = typeof name === 'string' ? name.trim() : '';
    if (!className) return send(400, { error: 'Class name is required' });
    if (!CLASS_TYPES.includes(classType)) {
        return send(400, { error: 'class_type is required: lecture, seminar or laboratory', code: 'class_type_required' });
    }
    if (nameTaken(state, ctx.teacherId, className)) return send(409, DUPLICATE_CLASS_NAME_RESPONSE);

    /** @type {MockClass} */
    const created = {
        id: state.nextIds.course++,
        teacher_id: /** @type {number} */ (ctx.teacherId),
        name: className,
        class_type: classType,
        created_at: new Date().toISOString(),
        archived_at: null,
        deleted_at: null,
    };
    state.classes.push(created);
    if (Array.isArray(students) && students.length > 0) addStudentsToClass(state, created.id, students);
    return send(201, {
        message: 'Class created',
        class: { id: String(created.id), teacher_id: String(created.teacher_id), name: created.name, class_type: created.class_type },
    });
}

function getClasses(ctx) {
    const { state } = ctx;
    const { class_id: classIdRaw } = ctx.query;
    if (classIdRaw !== undefined) {
        const classId = parsePositiveInteger(classIdRaw);
        if (!classId) return send(400, { error: 'class_id must be a positive integer' });
        const course = visibleClasses(ctx).find((c) => c.id === classId);
        if (!course) return send(404, { error: 'Class not found' });
        const row = classRow(state, course);
        return send(200, { message: 'Class fetched', class: row, classes: [row] });
    }
    const classes = visibleClasses(ctx)
        .sort((a, b) => b.id - a.id)
        .map((c) => classRow(state, c));
    return send(200, { message: 'Classes fetched', classes });
}

function updateClass(ctx) {
    const { state } = ctx;
    const { classId, name, class_type: classType } = ctx.body || {};
    const classIdNum = parsePositiveInteger(classId);
    const hasName = name !== undefined;
    const hasType = classType !== undefined;
    const newName = typeof name === 'string' ? name.trim() : '';

    if (!classIdNum) return send(400, { error: 'classId is required' });
    if (!hasName && !hasType) return send(400, { error: 'name or class_type is required' });
    if (hasName && !newName) return send(400, { error: 'name is required' });
    if (hasType && !CLASS_TYPES.includes(classType)) {
        return send(400, { error: 'class_type must be lecture, seminar or laboratory', code: 'class_type_invalid' });
    }
    const owned = teacherActiveClass(ctx, classIdNum, 'You do not have permission to change this class');
    if (owned.response) return owned.response;
    if (hasName && nameTaken(state, ctx.teacherId, newName, classIdNum)) return send(409, DUPLICATE_CLASS_NAME_RESPONSE);
    if (hasName) owned.course.name = newName;
    if (hasType) owned.course.class_type = classType;
    return send(200, { success: true });
}

function archiveClass(ctx) {
    const found = teacherCourseAnyState(ctx, parsePositiveInteger(ctx.body?.classId), 'You do not have permission to archive this class');
    if (found.response) return found.response;
    const { course } = found;
    if (course.deleted_at) return send(404, { error: 'Class not found' });
    if (!course.archived_at) course.archived_at = new Date().toISOString();
    return send(200, { success: true, archived: true });
}

function listArchivedClasses(ctx) {
    const { state } = ctx;
    const classes = state.classes
        .filter((c) => c.teacher_id === ctx.teacherId && c.archived_at && !c.deleted_at)
        .sort((a, b) => Date.parse(b.archived_at) - Date.parse(a.archived_at) || b.id - a.id)
        .map((c) => {
            const lessons = lessonsOf(state, c.id);
            const starts = lessons.map((l) => l.started_at).filter(Boolean).map((v) => Date.parse(v));
            return {
                id: c.id,
                name: c.name,
                class_type: c.class_type || null,
                created_at: iso(c.created_at),
                archived_at: iso(c.archived_at),
                lessons_count: lessons.length,
                first_lesson_at: starts.length ? iso(Math.min(...starts)) : null,
                last_lesson_at: starts.length ? iso(Math.max(...starts)) : null,
                students_count: state.enrollments.filter((e) => e.course_id === c.id).length,
            };
        });
    return send(200, { classes });
}

function restoreClass(ctx) {
    const { state } = ctx;
    const requestedName = ctx.body?.name;
    if (requestedName !== undefined && (typeof requestedName !== 'string' || !requestedName.trim())) {
        return send(400, { error: 'name must be a non-empty string' });
    }
    const found = teacherCourseAnyState(ctx, parsePositiveInteger(ctx.body?.classId), 'You do not have permission to restore this class');
    if (found.response) return found.response;
    const { course } = found;
    if (course.deleted_at) return send(404, { error: 'Class not found' });
    const newName = requestedName !== undefined ? requestedName.trim() : course.name;
    if (!course.archived_at) {
        // Already active (e.g. a retried request)
        return send(200, { success: true, class: { id: course.id, name: course.name } });
    }
    if (nameTaken(state, ctx.teacherId, newName, course.id)) {
        return send(409, {
            ...DUPLICATE_CLASS_NAME_RESPONSE,
            code: 'name_taken',
            name: newName,
            suggestedName: suggestFreeClassName(state, ctx.teacherId, newName),
        });
    }
    course.archived_at = null;
    course.name = newName;
    return send(200, { success: true, class: { id: course.id, name: course.name } });
}

function deleteArchivedClass(ctx) {
    const found = teacherCourseAnyState(ctx, parsePositiveInteger(ctx.body?.classId), 'You do not have permission to delete this class');
    if (found.response) return found.response;
    const { course } = found;
    if (!course.deleted_at) {
        if (!course.archived_at) return send(409, { error: 'Only archived classes can be deleted', code: 'not_archived' });
        course.deleted_at = new Date().toISOString();
    }
    return send(200, { success: true, deleted: true });
}

function addClassStudents(ctx) {
    const { state } = ctx;
    // getClassIdFromRequest(): the query wins over the body
    const classId = parsePositiveInteger(ctx.query.class_id ?? ctx.body?.class_id);
    const students = ctx.body?.students;
    if (!classId) return send(400, { error: 'class_id must be a valid positive integer' });
    if (!Array.isArray(students) || students.length === 0) return send(400, { error: 'students must be a non-empty array' });
    const usable = students
        .map((s) => (typeof s === 'string' || typeof s === 'number' ? s : s?.facultyNumber ?? s?.faculty_number))
        .filter((value) => value && normalize(String(value)));
    if (!usable.length) return send(400, { error: 'students must include facultyNumber or faculty_number' });
    const course = activeClass(state, classId);
    if (!course) return send(404, { error: 'Class not found' });
    if (course.teacher_id !== ctx.teacherId) return send(403, { error: 'You do not have permission to modify this class' });
    const addedCount = addStudentsToClass(state, classId, students);
    return send(200, { success: true, classId, addedCount });
}

function getClassStudents(ctx) {
    const raw = ctx.query.class_id;
    if (!raw) return send(400, { error: 'class_id query parameter is required' });
    const classId = parsePositiveInteger(raw);
    // A non-numeric id reaches Postgres on the server and fails there
    if (!classId) return /^\s*-?\d+\s*$/.test(String(raw)) ? send(200, { message: 'Class students fetched', students: [] }) : send(500, INTERNAL_ERROR);
    const students = enrolledStudents(ctx.state, classId)
        .sort((a, b) => byName(a.full_name, b.full_name) || a.id - b.id)
        .map((s) => serializeStudent(ctx.state, s));
    return send(200, { message: 'Class students fetched', students });
}

function removeClassStudent(ctx) {
    const { state } = ctx;
    const classIdNum = parsePositiveInteger(ctx.body?.class_id);
    const raw = ctx.body?.faculty_number;
    const facultyNumber = raw ? String(raw).trim() : raw;
    if (!classIdNum || !facultyNumber) return send(400, { error: 'class_id and faculty_number are required' });
    const student = findStudentByFacultyNumber(state, facultyNumber);
    if (!student) return send(404, { error: 'Student not found with this faculty number' });
    const owned = teacherActiveClass(ctx, classIdNum, 'You do not have permission to modify this class');
    if (owned.response) return owned.response;
    const index = state.enrollments.findIndex((e) => e.course_id === classIdNum && e.student_id === student.id);
    if (index === -1) return send(404, { error: 'Student not found in this class' });
    state.enrollments.splice(index, 1);
    return send(200, {
        message: 'Student successfully removed from class',
        deletedRecord: { class_id: classIdNum, student_id: student.id },
    });
}

function studentCourses(ctx) {
    const { state } = ctx;
    const courses = state.enrollments
        .filter((e) => e.student_id === ctx.studentId)
        .map((e) => activeClass(state, e.course_id))
        .filter(Boolean)
        .sort((a, b) => byName(a.name, b.name) || a.id - b.id)
        .map((c) => {
            const totals = courseAttendance(state, c.id, /** @type {number} */ (ctx.studentId));
            return { id: c.id, name: c.name, attended: totals.attended, total: totals.total };
        });
    return send(200, { courses });
}

function studentCourseLessons(ctx) {
    const { state } = ctx;
    const classId = parsePositiveInteger(ctx.params.classId);
    if (!classId) return send(400, { error: 'classId must be a valid positive integer' });
    if (!activeClass(state, classId) || !isEnrolled(state, classId, ctx.studentId)) {
        return send(404, { error: 'Course not found' });
    }
    const lessonIds = new Set(lessonsOf(state, classId).map((l) => l.id));
    const lessons = state.records
        .filter((r) => r.student_id === ctx.studentId && lessonIds.has(r.lesson_id))
        .map((r) => ({ record: r, lesson: /** @type {MockLesson} */ (lessonById(state, r.lesson_id)) }))
        .sort((a, b) => compareLessons(a.lesson, b.lesson))
        .map(({ record, lesson }) => ({ date: iso(lesson.started_at), status: record.status_code }));
    return send(200, { lessons });
}

function normalizeSessionId(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return /^[A-Za-z0-9_-]{8,64}$/.test(text) ? text : null;
}

function parseOptionalIsoTimestamp(value) {
    if (value === undefined || value === null) return { ok: true, value: null };
    const text = String(value).trim();
    if (!text) return { ok: true, value: null };
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return { ok: false, value: null };
    return { ok: true, value: parsed.toISOString() };
}

function finishAttendance(ctx) {
    const { state } = ctx;
    const { class_id, records, session_id } = ctx.body || {};
    const sessionId = normalizeSessionId(session_id) || randomUUID();
    const classIdNum = parsePositiveInteger(class_id);
    if (!classIdNum) return send(400, { error: 'class_id must be a valid positive integer' });
    if (!Array.isArray(records) || records.length === 0) return send(400, { error: 'records must be a non-empty array' });
    if (!activeClass(state, classIdNum)) return send(404, { error: 'Class not found' });

    const resolveById = (value) => {
        const id = parsePositiveInteger(value);
        return id && findStudentById(state, id) ? id : null;
    };
    const resolveByFacultyNumber = (value) => {
        if (value === undefined || value === null) return null;
        return findStudentByFacultyNumber(state, value)?.id ?? null;
    };
    const isBlank = (value) => value === undefined || value === null || String(value).trim() === '';
    const earliest = (a, b) => (!a ? b : !b ? a : (Date.parse(a) <= Date.parse(b) ? a : b));
    const latest = (a, b) => (!a ? b : !b ? a : (Date.parse(a) >= Date.parse(b) ? a : b));

    const validationErrors = [];
    const conflictErrors = [];
    const byStudent = new Map();

    records.forEach((record, index) => {
        if (!record || typeof record !== 'object' || Array.isArray(record)) {
            validationErrors.push({ index, field: 'record', message: 'Each records[] entry must be an object' });
            return;
        }
        const rawStudentId = record.student_id ?? record.studentId;
        const rawFacultyNumber = record.faculty_number ?? record.facultyNumber;
        if (isBlank(rawStudentId) && isBlank(rawFacultyNumber)) {
            validationErrors.push({ index, field: 'student_id|faculty_number', message: 'student_id or faculty_number is required' });
            return;
        }
        const byId = resolveById(rawStudentId);
        const byFn = resolveByFacultyNumber(rawFacultyNumber);
        if (byId && byFn && byId !== byFn) {
            conflictErrors.push({
                index,
                student_id: rawStudentId ?? null,
                faculty_number: rawFacultyNumber ?? null,
                message: 'student_id and faculty_number resolve to different students',
            });
            return;
        }
        const studentId = byId || byFn;
        if (!studentId) {
            validationErrors.push({ index, field: 'student_id|faculty_number', message: 'Unable to resolve student identity' });
            return;
        }
        if (record.status !== undefined && record.status !== null && typeof record.status !== 'string') {
            validationErrors.push({ index, field: 'status', message: 'status must be a string when provided' });
            return;
        }
        const status = typeof record.status === 'string' && record.status.trim() ? record.status.trim().toLowerCase() : null;
        const joined = parseOptionalIsoTimestamp(record.joined_at ?? record.joinedAt);
        if (!joined.ok) {
            validationErrors.push({ index, field: 'joined_at', message: 'joined_at must be a valid ISO timestamp or null' });
            return;
        }
        const left = parseOptionalIsoTimestamp(record.left_at ?? record.leftAt);
        if (!left.ok) {
            validationErrors.push({ index, field: 'left_at', message: 'left_at must be a valid ISO timestamp or null' });
            return;
        }
        if (joined.value && left.value && Date.parse(left.value) < Date.parse(joined.value)) {
            validationErrors.push({ index, field: 'left_at', message: 'left_at must be after or equal to joined_at' });
            return;
        }
        const existing = byStudent.get(studentId);
        if (!joined.value && !left.value) {
            if (status && ATTENDANCE_POSITIVE_STATUSES.has(status)) {
                validationErrors.push({ index, field: 'joined_at|left_at', message: 'Positive attendance statuses require joined_at or left_at' });
            } else if (status === 'absent' && !existing) {
                byStudent.set(studentId, { studentId, status: 'absent', joinedAt: null, leftAt: null });
            }
            return;
        }
        const wasPresent = existing?.status === 'present';
        byStudent.set(studentId, {
            studentId,
            status: 'present',
            joinedAt: wasPresent ? earliest(existing.joinedAt, joined.value) : joined.value,
            leftAt: wasPresent ? latest(existing.leftAt, left.value) : left.value,
        });
    });

    if (conflictErrors.length > 0) {
        return send(409, { error: 'Conflicting student identifiers detected', conflicts: conflictErrors });
    }
    if (validationErrors.length > 0) {
        return send(400, { error: 'Attendance finish payload validation failed', details: validationErrors });
    }

    const toPersist = Array.from(byStudent.values());
    const scanTimes = toPersist.flatMap((r) => [r.joinedAt, r.leftAt]).filter(Boolean).map((v) => Date.parse(v));
    const startedAt = new Date(scanTimes.length ? Math.min(...scanTimes) : Date.now()).toISOString();
    const endedAt = scanTimes.length ? new Date(Math.max(...scanTimes)).toISOString() : null;

    // ON CONFLICT (course_id, client_session_id): LEAST/GREATEST ignore NULLs
    let lesson = state.lessons.find((l) => l.course_id === classIdNum && l.client_session_id === sessionId);
    if (lesson) {
        lesson.started_at = earliest(lesson.started_at, startedAt);
        lesson.ended_at = latest(lesson.ended_at, endedAt);
    } else {
        lesson = {
            id: state.nextIds.lesson++, course_id: classIdNum, started_at: startedAt, ended_at: endedAt, client_session_id: sessionId,
            started_by: ctx.assistantId ?? ctx.teacherId ?? null,
        };
        state.lessons.push(lesson);
    }

    let inserted = 0;
    for (const row of toPersist) {
        const existing = state.records.find((r) => r.lesson_id === lesson.id && r.student_id === row.studentId);
        if (existing) {
            existing.status_code = row.status;
            existing.joined_at = row.joinedAt;
            existing.left_at = row.leftAt;
        } else {
            state.records.push({ lesson_id: lesson.id, student_id: row.studentId, status_code: row.status, joined_at: row.joinedAt, left_at: row.leftAt });
            inserted += 1;
        }
    }
    return send(inserted > 0 ? 201 : 200, { ok: true, saved: toPersist.length, lesson_id: lesson.id });
}

function attendanceTimestamps(ctx) {
    const classId = parsePositiveInteger(ctx.query.class_id);
    if (!classId) return send(400, { error: 'class_id must be a valid number' });
    return send(200, { timestamps: classScans(ctx.state, classId) });
}

function attendanceHistory(ctx) {
    const { class_id, student_id, faculty_number } = ctx.query;
    const classId = parsePositiveInteger(class_id);
    if (!classId) return send(400, { error: 'class_id must be a valid number' });
    let studentId;
    if (student_id !== undefined && student_id !== null && String(student_id).length > 0) {
        studentId = parsePositiveInteger(student_id);
        if (!studentId) return send(400, { error: 'student_id must be a valid number' });
    } else if (faculty_number) {
        studentId = findStudentByFacultyNumber(ctx.state, faculty_number)?.id ?? null;
        if (!studentId) return send(404, { error: 'Student not found' });
    } else {
        return send(400, { error: 'student_id or faculty_number is required' });
    }
    return send(200, { records: classScans(ctx.state, classId, studentId) });
}

function attendanceSummary(ctx) {
    const { state } = ctx;
    const classId = parsePositiveInteger(ctx.query.class_id);
    if (!classId) return send(400, { error: 'class_id must be a valid number' });
    const items = enrolledStudents(state, classId)
        .sort((a, b) => byName(a.full_name, b.full_name))
        .map((s) => withAttendanceIdentifiers({
            student_id: String(s.id),
            full_name: s.full_name,
            faculty_number_encrypted: s.faculty_number_encrypted,
            attendance_count: courseAttendance(state, classId, s.id).attended,
        }, s));
    return send(200, { items });
}

function statisticsStudents(ctx) {
    const { state } = ctx;
    const courses = visibleClasses(ctx).sort((a, b) => byName(a.name, b.name) || a.id - b.id);
    const courseIds = new Set(courses.map((c) => c.id));
    const lessons = state.lessons.filter((l) => courseIds.has(l.course_id)).sort(compareLessons);
    const lessonCourse = new Map(lessons.map((l) => [l.id, l.course_id]));

    const enrollments = state.enrollments
        .filter((e) => courseIds.has(e.course_id))
        .map((e) => ({ ...e, student: findStudentById(state, e.student_id) }))
        .filter((e) => e.student)
        .sort((a, b) => byName(a.student.full_name, b.student.full_name) || a.student_id - b.student_id || a.course_id - b.course_id);

    const studentsById = new Map();
    for (const e of enrollments) {
        let student = studentsById.get(e.student_id);
        if (!student) {
            student = {
                id: e.student_id,
                full_name: e.student.full_name,
                faculty_number: canonicalFacultyNumber(e.student.faculty_number),
                course_ids: [],
            };
            studentsById.set(e.student_id, student);
        }
        student.course_ids.push(e.course_id);
    }

    const records = state.records
        .filter((r) => lessonCourse.has(r.lesson_id) && isEnrolled(state, lessonCourse.get(r.lesson_id), r.student_id))
        .sort((a, b) => a.lesson_id - b.lesson_id || a.student_id - b.student_id)
        .map((r) => [r.lesson_id, r.student_id, countsAsPresent(state, r.status_code) ? 1 : 0, ms(r.joined_at), ms(r.left_at)]);

    return send(200, {
        courses: courses.map((c) => ({ id: c.id, name: c.name })),
        lessons: lessons.map((l) => [l.id, l.course_id, ms(l.started_at), ms(l.ended_at)]),
        students: Array.from(studentsById.values()),
        records,
    });
}

function updateCompletedClassesCount(ctx) {
    const classId = parsePositiveInteger(ctx.body?.class_id);
    if (!classId) return send(400, { error: 'class_id must be a valid positive integer' });
    const course = activeClass(ctx.state, classId);
    if (!course || course.teacher_id !== ctx.teacherId) return send(404, { error: 'Class not found for this teacher' });
    return send(200, {
        message: 'Completed classes count updated',
        completed_classes_count: lessonsOf(ctx.state, classId).length,
    });
}

function supportChat(ctx) {
    const { message, language } = ctx.body || {};
    if (!message || typeof message !== 'string' || !message.trim()) return send(400, { error: 'message is required' });
    const reply = language === 'bg'
        ? 'Това е примерен отговор от поддръжката на StudentCheck. За да запишете присъствие, отворете дисциплината и натиснете „Сканиране“.'
        : 'This is a sample reply from StudentCheck Support. To take attendance, open the class and press "Scan".';
    return send(200, { reply });
}

function billingAccount(ctx) {
    return ctx.state.billingAccounts.find((b) => b.teacher_id === ctx.teacherId) || null;
}

function billingStatus(ctx) {
    const billing = billingAccount(ctx);
    return send(200, {
        plan: billing?.plan || 'free',
        subscription_status: billing?.subscription_status || 'inactive',
        current_period_end: iso(billing?.current_period_end) || null,
        // Each teacher is the owner of their own billing account
        can_manage_billing: true,
    });
}

function billingPortal(ctx) {
    const billing = billingAccount(ctx);
    if (!billing?.stripe_customer_id) return send(400, { error: 'Stripe customer not found' });
    return send(200, { url: ctx.state.billingPortalUrl });
}

function billingWebhook(ctx) {
    if (!ctx.headers['stripe-signature']) return send(400, { error: 'Missing Stripe signature' });
    return send(400, { error: 'Webhook signature verification failed' });
}

// ---------- Assistants (server.js: /assistants, /classes/assistants, /classes/lessons, /account) ----------

const ASSISTANT_EMAIL_TAKEN = { error: 'This email is already in use', code: 'email_taken' };
const WEAK_PASSWORD = { error: 'Password must be at least 8 characters and contain a letter and a digit', code: 'weak_password' };
const isAcceptablePassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 200 && /[A-Za-z]/.test(value) && /\d/.test(value);
const lowerText = (value) => String(value ?? '').toLocaleLowerCase('bg').replace(/\s+/g, ' ').trim();

function emailTaken(state, email, exceptId = null) {
    const norm = normalize(email);
    return state.teachers.some((t) => normalize(t.email) === norm)
        || state.students.some((x) => normalize(x.email) === norm)
        || state.assistants.some((a) => !a.deleted_at && a.id !== exceptId && normalize(a.email) === norm);
}

function ownAssistant(ctx, id) {
    return ctx.state.assistants.find((a) => a.id === id && a.teacher_id === ctx.teacherId && !a.deleted_at) || null;
}

function assistantRow(state, a) {
    const classes = state.courseAssistants
        .filter((ca) => ca.assistant_id === a.id)
        .map((ca) => activeClass(state, ca.course_id))
        .filter((c) => c && c.teacher_id === a.teacher_id)
        .sort((x, y) => byName(x.name, y.name) || x.id - y.id)
        .map((c) => ({ id: c.id, name: c.name, class_type: c.class_type }));
    return { id: a.id, full_name: a.full_name, email: a.email.toLowerCase(), created_at: iso(Date.now()), classes };
}

function readAssistantFields(body, required) {
    const values = {};
    if (body.full_name !== undefined || required.includes('full_name')) {
        const fullName = typeof body.full_name === 'string' ? body.full_name.replace(/\s+/g, ' ').trim() : '';
        if (!fullName || fullName.length > 120) return { response: send(400, { error: 'full_name is required (at most 120 characters)', code: 'invalid_name' }) };
        values.full_name = fullName;
    }
    if (body.email !== undefined || required.includes('email')) {
        const email = normalize(typeof body.email === 'string' ? body.email : '');
        if (!EMAIL_REGEX.test(email)) return { response: send(400, { error: 'A valid email is required', code: 'invalid_email' }) };
        values.email = email;
    }
    if (body.password !== undefined || required.includes('password')) {
        if (!isAcceptablePassword(body.password)) return { response: send(400, WEAK_PASSWORD) };
        values.password = body.password;
    }
    return { values };
}

function listAssistants(ctx) {
    const rows = ctx.state.assistants
        .filter((a) => a.teacher_id === ctx.teacherId && !a.deleted_at)
        .sort((a, b) => byName(a.full_name, b.full_name) || a.id - b.id)
        .map((a) => assistantRow(ctx.state, a));
    const q = lowerText(ctx.query.search);
    const assistants = q
        ? rows.filter((a) => lowerText(a.full_name).includes(q) || lowerText(a.email).includes(q) || a.classes.some((c) => lowerText(c.name).includes(q)))
        : rows;
    return send(200, { assistants });
}

function createAssistantRoute(ctx) {
    const read = readAssistantFields(ctx.body || {}, ['full_name', 'email', 'password']);
    if ('response' in read) return read.response;
    const { values } = read;
    if (emailTaken(ctx.state, values.email)) return send(409, ASSISTANT_EMAIL_TAKEN);
    const id = ctx.state.nextIds.user++;
    const assistant = {
        id, teacher_id: /** @type {number} */ (ctx.teacherId), full_name: values.full_name, email: values.email,
        password: values.password, email_encrypted: fakeCiphertext(values.email, id), deleted_at: null,
    };
    ctx.state.assistants.push(assistant);
    return send(201, { message: 'Assistant created', assistant: assistantRow(ctx.state, assistant) });
}

function updateAssistantRoute(ctx) {
    const body = ctx.body || {};
    const id = parsePositiveInteger(body.assistant_id);
    const read = readAssistantFields(body, []);
    if ('response' in read) return read.response;
    const { values } = read;
    if (!Object.keys(values).length) return send(400, { error: 'Nothing to change: send full_name, email or password' });
    if (!id) return send(400, { error: 'assistant_id must be a positive integer' });
    const assistant = ownAssistant(ctx, id);
    if (!assistant) return send(404, { error: 'Assistant not found' });
    if (values.email && emailTaken(ctx.state, values.email, id)) return send(409, ASSISTANT_EMAIL_TAKEN);
    Object.assign(assistant, values);
    return send(200, { message: 'Assistant updated', assistant: assistantRow(ctx.state, assistant) });
}

function deleteAssistantRoute(ctx) {
    const id = parsePositiveInteger(ctx.body?.assistant_id ?? ctx.query.assistant_id);
    if (!id) return send(400, { error: 'assistant_id must be a positive integer' });
    const assistant = ownAssistant(ctx, id);
    if (!assistant) return send(404, { error: 'Assistant not found' });
    assistant.deleted_at = iso(Date.now());
    ctx.state.courseAssistants = ctx.state.courseAssistants.filter((ca) => ca.assistant_id !== id);
    return send(200, { message: 'Assistant deleted', assistant_id: id });
}

function classAssistantsRoute(ctx) {
    const classId = parsePositiveInteger(ctx.query.class_id);
    if (!classId) return send(400, { error: 'class_id must be a positive integer' });
    const assistants = ctx.state.courseAssistants
        .filter((ca) => ca.course_id === classId)
        .map((ca) => ctx.state.assistants.find((a) => a.id === ca.assistant_id && !a.deleted_at))
        .filter(Boolean)
        .sort((a, b) => byName(a.full_name, b.full_name) || a.id - b.id)
        .map((a) => ({ id: a.id, full_name: a.full_name, email: a.email.toLowerCase(), assigned_at: iso(Date.now()) }));
    return send(200, { assistants });
}

function assignAssistantRoute(ctx) {
    const classId = parsePositiveInteger(ctx.body?.class_id);
    const assistantId = parsePositiveInteger(ctx.body?.assistant_id);
    if (!classId) return send(400, { error: 'class_id must be a positive integer' });
    if (!assistantId) return send(400, { error: 'assistant_id must be a positive integer' });
    if (!ownAssistant(ctx, assistantId)) return send(404, { error: 'Assistant not found' });
    const exists = ctx.state.courseAssistants.some((ca) => ca.course_id === classId && ca.assistant_id === assistantId);
    if (!exists) ctx.state.courseAssistants.push({ course_id: classId, assistant_id: assistantId });
    return send(exists ? 200 : 201, { message: exists ? 'Assistant already assigned' : 'Assistant assigned', class_id: classId, assistant_id: assistantId });
}

function unassignAssistantRoute(ctx) {
    const classId = parsePositiveInteger(ctx.body?.class_id);
    const assistantId = parsePositiveInteger(ctx.body?.assistant_id);
    if (!classId || !assistantId) return send(400, { error: 'class_id and assistant_id must be positive integers' });
    const before = ctx.state.courseAssistants.length;
    ctx.state.courseAssistants = ctx.state.courseAssistants.filter((ca) => !(ca.course_id === classId && ca.assistant_id === assistantId));
    if (ctx.state.courseAssistants.length === before) return send(404, { error: 'Assistant is not assigned to this class' });
    return send(200, { message: 'Assistant removed from class', class_id: classId, assistant_id: assistantId });
}

function lessonSummary(state, lesson) {
    const course = anyStateClass(state, lesson.course_id);
    const starterId = lesson.started_by ?? course?.teacher_id ?? null;
    const teacher = state.teachers.find((t) => t.id === starterId);
    const assistant = state.assistants.find((a) => a.id === starterId);
    const records = state.records.filter((r) => r.lesson_id === lesson.id);
    return {
        id: lesson.id,
        started_at: iso(lesson.started_at),
        ended_at: iso(lesson.ended_at),
        started_by: teacher
            ? { id: teacher.id, full_name: teacher.full_name, role: 'teacher', deleted: false }
            : assistant ? { id: assistant.id, full_name: assistant.full_name, role: 'assistant', deleted: Boolean(assistant.deleted_at) } : null,
        present_count: records.filter((r) => countsAsPresent(state, r.status_code)).length,
        total_count: records.length,
    };
}

function classLessonsRoute(ctx) {
    const classId = parsePositiveInteger(ctx.query.class_id);
    if (!classId) return send(400, { error: 'class_id must be a positive integer' });
    const lessons = lessonsOf(ctx.state, classId)
        .slice()
        .sort((a, b) => -compareLessons(a, b))
        .map((l) => lessonSummary(ctx.state, l));
    return send(200, { lessons });
}

function classLessonDetailRoute(ctx) {
    const classId = parsePositiveInteger(ctx.query.class_id);
    const lessonId = parsePositiveInteger(ctx.query.lesson_id);
    if (!classId || !lessonId) return send(400, { error: 'class_id and lesson_id must be positive integers' });
    const lesson = lessonById(ctx.state, lessonId);
    if (!lesson || lesson.course_id !== classId) return send(404, { error: 'Lesson not found' });
    const records = ctx.state.records
        .filter((r) => r.lesson_id === lessonId)
        .map((r) => ({ r, student: findStudentById(ctx.state, r.student_id) }))
        .filter((x) => x.student)
        .sort((a, b) => byName(a.student.full_name, b.student.full_name) || a.r.student_id - b.r.student_id)
        .map(({ r, student }) => ({
            student_id: r.student_id,
            full_name: student.full_name,
            faculty_number: canonicalFacultyNumber(student.faculty_number),
            status: r.status_code,
            present: countsAsPresent(ctx.state, r.status_code),
            joined_at: iso(r.joined_at),
            left_at: iso(r.left_at),
        }));
    return send(200, { lesson: lessonSummary(ctx.state, lesson), records });
}

function accountRoute(ctx) {
    if (ctx.assistantId) {
        const a = ctx.state.assistants.find((x) => x.id === ctx.assistantId);
        const teacher = ctx.state.teachers.find((t) => t.id === a?.teacher_id);
        return send(200, { account: { full_name: a?.full_name, email: a?.email.toLowerCase(), role: 'assistant', teacher_name: teacher?.full_name ?? null } });
    }
    const t = ctx.state.teachers.find((x) => x.id === ctx.teacherId);
    return send(200, { account: { full_name: t?.full_name, email: t?.email.toLowerCase(), role: 'teacher', teacher_name: null } });
}

function accountPasswordRoute(ctx) {
    const { current_password: current, new_password: next } = ctx.body || {};
    if (typeof current !== 'string' || !current) return send(400, { error: 'current_password is required', code: 'current_password_required' });
    if (!isAcceptablePassword(next)) return send(400, WEAK_PASSWORD);
    const assistant = ctx.state.assistants.find((a) => a.id === ctx.assistantId);
    if (!assistant) return send(404, { error: 'Account not found' });
    if (assistant.password !== current) return send(400, { error: 'Current password is wrong', code: 'wrong_password' });
    assistant.password = next;
    return send(200, { message: 'Password changed' });
}

// ---------- Routing ----------

/**
 * @typedef {Object} RouteDef
 * @property {string} method  HTTP method, or '*' for any
 * @property {string} pattern  Express-style path, e.g. '/student/courses/:classId/lessons'
 * @property {'teacher'|'staff'|'assistant'|'student'|null} auth
 * @property {boolean} [ownedClass]  runs requireOwnedClass (requireClassAccess for an assistant) after auth
 * @property {boolean} [rawBody]  no JSON Content-Type check (Stripe webhook)
 * @property {(ctx: Ctx) => ReturnType<typeof send>} handler
 */

/** @type {RouteDef[]} */
const ROUTES = [
    { method: 'GET', pattern: '/healthz', auth: null, rawBody: true, handler: healthz },
    { method: 'POST', pattern: '/api/billing/webhook', auth: null, rawBody: true, handler: billingWebhook },
    { method: '*', pattern: '/heartbeat', auth: null, handler: heartbeat },
    { method: 'GET', pattern: '/api/billing/status', auth: 'teacher', handler: billingStatus },
    { method: 'POST', pattern: '/api/billing/portal', auth: 'teacher', handler: billingPortal },
    { method: 'POST', pattern: '/teacherLogin', auth: null, handler: teacherLogin },
    { method: 'POST', pattern: '/studentLogin', auth: null, handler: studentLogin },
    { method: 'POST', pattern: '/students/check-email', auth: null, handler: checkEmail },
    { method: 'POST', pattern: '/students/check-faculty-number', auth: null, handler: checkFacultyNumber },
    { method: 'POST', pattern: '/registration', auth: null, handler: registration },
    { method: 'GET', pattern: '/students', auth: 'teacher', handler: listStudents },
    { method: 'POST', pattern: '/classes', auth: 'teacher', handler: createClass },
    { method: 'GET', pattern: '/classes', auth: 'staff', handler: getClasses },
    { method: 'PUT', pattern: '/classes', auth: 'teacher', handler: updateClass },
    { method: 'DELETE', pattern: '/classes', auth: 'teacher', handler: archiveClass },
    { method: 'POST', pattern: '/classes/archive', auth: 'teacher', handler: archiveClass },
    { method: 'GET', pattern: '/classes/archived', auth: 'teacher', handler: listArchivedClasses },
    { method: 'POST', pattern: '/classes/restore', auth: 'teacher', handler: restoreClass },
    { method: 'DELETE', pattern: '/classes/archived', auth: 'teacher', handler: deleteArchivedClass },
    { method: 'POST', pattern: '/class_students', auth: 'teacher', handler: addClassStudents },
    { method: 'GET', pattern: '/class_students', auth: 'staff', ownedClass: true, handler: getClassStudents },
    { method: 'GET', pattern: '/student/courses', auth: 'student', handler: studentCourses },
    { method: 'GET', pattern: '/student/courses/:classId/lessons', auth: 'student', handler: studentCourseLessons },
    { method: 'POST', pattern: '/attendance/finish', auth: 'staff', ownedClass: true, handler: finishAttendance },
    { method: 'GET', pattern: '/attendance/timestamps', auth: 'staff', ownedClass: true, handler: attendanceTimestamps },
    { method: 'GET', pattern: '/attendance/history', auth: 'staff', ownedClass: true, handler: attendanceHistory },
    { method: 'GET', pattern: '/attendance/summary', auth: 'staff', ownedClass: true, handler: attendanceSummary },
    { method: 'GET', pattern: '/statistics/students', auth: 'staff', handler: statisticsStudents },
    { method: 'GET', pattern: '/assistants', auth: 'teacher', handler: listAssistants },
    { method: 'POST', pattern: '/assistants', auth: 'teacher', handler: createAssistantRoute },
    { method: 'PUT', pattern: '/assistants', auth: 'teacher', handler: updateAssistantRoute },
    { method: 'DELETE', pattern: '/assistants', auth: 'teacher', handler: deleteAssistantRoute },
    { method: 'GET', pattern: '/classes/assistants', auth: 'teacher', ownedClass: true, handler: classAssistantsRoute },
    { method: 'POST', pattern: '/classes/assistants', auth: 'teacher', ownedClass: true, handler: assignAssistantRoute },
    { method: 'DELETE', pattern: '/classes/assistants', auth: 'teacher', ownedClass: true, handler: unassignAssistantRoute },
    { method: 'GET', pattern: '/classes/lessons', auth: 'staff', ownedClass: true, handler: classLessonsRoute },
    { method: 'GET', pattern: '/classes/lessons/detail', auth: 'staff', ownedClass: true, handler: classLessonDetailRoute },
    { method: 'GET', pattern: '/account', auth: 'staff', handler: accountRoute },
    { method: 'PUT', pattern: '/account/password', auth: 'assistant', handler: accountPasswordRoute },
    { method: 'POST', pattern: '/class_students/remove', auth: 'teacher', handler: removeClassStudent },
    { method: 'POST', pattern: '/update_completed_classes_count', auth: 'teacher', handler: updateCompletedClassesCount },
    { method: 'POST', pattern: '/support/chat', auth: 'staff', handler: supportChat },
];

/** Express matching: case-insensitive, an optional trailing slash. */
function matchRoute(method, path) {
    const segments = path.replace(/\/+$/, '').split('/');
    for (const route of ROUTES) {
        if (route.method !== '*' && route.method !== method) continue;
        const parts = route.pattern.split('/');
        if (parts.length !== segments.length) continue;
        /** @type {Object<string, string>} */
        const params = {};
        const ok = parts.every((part, i) => {
            if (part.startsWith(':')) {
                if (!segments[i]) return false;
                try { params[part.slice(1)] = decodeURIComponent(segments[i]); } catch (_) { return false; }
                return true;
            }
            return part.toLowerCase() === segments[i].toLowerCase();
        });
        if (ok) return { route, params };
    }
    return null;
}

function forcedFailure(failRoutes, method, path, route) {
    const value = failRoutes[`${method} ${path}`] ?? (route ? failRoutes[`${method} ${route.pattern}`] : undefined);
    if (value === undefined || value === null) return null;
    const status = typeof value === 'number' ? value : Number(value.status);
    if (typeof value === 'object' && value.body !== undefined) return send(status, value.body);
    const body = status === 401 ? { error: 'Invalid or expired token' }
        : status === 403 ? { error: 'Forbidden' }
            : status === 404 ? { error: 'Not found' }
                : status === 429 ? { error: 'Too many requests' }
                    : status >= 500 ? INTERNAL_ERROR
                        : { error: `Mock forced error ${status}` };
    return send(status, body);
}

function parseJsonBody(raw, contentType) {
    if (raw === null || raw === undefined || raw === '') return { ok: true, value: {} };
    if (!/application\/json/i.test(String(contentType || ''))) return { ok: true, value: {}, raw };
    try {
        // express.json() is strict: only objects and arrays
        const value = JSON.parse(raw);
        if (value === null || typeof value !== 'object') return { ok: false, raw };
        return { ok: true, value };
    } catch (_) {
        return { ok: false, raw };
    }
}

/**
 * @param {MockState} state
 * @param {Required<MockApiOptions>} options
 * @param {{ method: string, path: string, query: Object<string, string>, headers: Object<string, string>, rawBody: string|null }} req
 */
function dispatch(state, options, req) {
    const { method, path, query, headers, rawBody } = req;
    const matched = matchRoute(method, path);
    const forced = forcedFailure(options.failRoutes, method, path, matched?.route);
    if (forced) return forced;
    if (!matched) {
        state.unhandled.push(`${method} ${path}`);
        return send(404, { error: `Cannot ${method} ${path}` });
    }
    const { route, params } = matched;

    if (!route.rawBody && ['POST', 'PUT', 'PATCH'].includes(method) && !/application\/json/i.test(headers['content-type'] || '')) {
        return send(415, { error: 'Content-Type must be application/json' });
    }
    const parsed = parseJsonBody(rawBody, headers['content-type']);
    // A body express.json() rejects ends in the error handler as a 500
    if (!parsed.ok) return send(500, INTERNAL_ERROR);

    /** @type {Ctx} */
    const ctx = { state, method, path, params, query, body: parsed.value, headers };
    if (route.auth) {
        const auth = authenticate(state, headers, route.auth);
        if ('response' in auth) return auth.response;
        if (auth.role === 'teacher') ctx.teacherId = auth.id;
        else if (auth.role === 'assistant') ctx.assistantId = auth.id;
        else ctx.studentId = auth.id;
    }
    if (route.ownedClass) {
        const denied = ownedClassCheck(ctx);
        if (denied) return denied;
    }
    return route.handler(ctx);
}

function corsPreflightHeaders(requestHeaders) {
    const requested = requestHeaders['access-control-request-headers'];
    return {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,PATCH,OPTIONS',
        'Access-Control-Allow-Headers': requested || 'Content-Type, Authorization, X-Requested-With, Accept',
        'Access-Control-Max-Age': '86400',
    };
}

/**
 * Answer every request to API_ORIGIN from `state`, the way server.js would.
 * @param {Page} page
 * @param {MockState} [state]
 * @param {MockApiOptions} [options]
 * @returns {Promise<MockState>} the state the mock reads and writes
 */
export async function installMockApi(page, state = createMockState(), options = {}) {
    const settings = { latencyMs: options.latencyMs ?? 0, failRoutes: options.failRoutes ?? {} };
    state.requests = state.requests || [];
    state.unhandled = state.unhandled || [];

    await page.route(`${API_ORIGIN}/**`, async (/** @type {Route} */ route) => {
        const request = route.request();
        const method = request.method().toUpperCase();
        const url = new URL(request.url());
        const headers = typeof request.allHeaders === 'function' ? await request.allHeaders() : request.headers();
        const rawBody = request.postData();
        const query = Object.fromEntries(url.searchParams);
        const path = url.pathname;

        const logged = parseJsonBody(rawBody, headers['content-type']);
        state.requests.push({
            method,
            path,
            query,
            body: rawBody ? (logged.ok && !('raw' in logged) ? logged.value : rawBody) : null,
        });

        let response;
        if (method === 'OPTIONS') {
            response = send(204, null, corsPreflightHeaders(headers));
        } else {
            try {
                response = dispatch(state, settings, { method, path, query, headers, rawBody });
            } catch (error) {
                console.error('[mock-api] handler error', method, path, error);
                response = send(500, INTERNAL_ERROR);
            }
            if (settings.latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, settings.latencyMs));
        }

        const responseHeaders = {
            'Access-Control-Allow-Origin': '*',
            'X-Request-Id': randomUUID(),
            ...response.headers,
        };
        const hasBody = response.status !== 204 && response.body !== null && response.body !== undefined;
        if (hasBody) responseHeaders['Content-Type'] = 'application/json; charset=utf-8';
        try {
            await route.fulfill({
                status: response.status,
                headers: responseHeaders,
                body: hasBody ? JSON.stringify(response.body) : '',
            });
        } catch (_) {
            // The page closed or navigated away while the response was pending
        }
    });
    return state;
}

// ---------- Sign-in ----------

/**
 * Runs in the page before its scripts: writes what index.js writes after a
 * successful login (and what window.prepareSessionFor does before that).
 * Applied once per tab, so a logout inside the test is not undone by the next
 * navigation; another loginAs() call applies again.
 * @param {{ nonce: string, role: 'teacher'|'assistant'|'student', scope: string, email?: string, token: string, expiresIn: number, loginData?: any }} args
 */
function seedSignedInSession(args) {
    try {
        const win = /** @type {any} */ (globalThis);
        if (win.top !== win.self) return;
        const marker = `[mock-login:${args.nonce}]`;
        if (String(win.name || '').includes(marker)) return;
        const ss = win.sessionStorage;
        const ls = win.localStorage;

        // window.prepareSessionFor(accountScope) in shared.js
        const previous = ls.getItem('sc.lastAccount');
        const legacyTeacher = (ls.getItem('teacherEmail') || '').trim().toLowerCase();
        const switched = previous ? previous !== args.scope : (legacyTeacher && args.scope !== `teacher:${legacyTeacher}`);
        if (switched) {
            const language = ls.getItem('language');
            ss.clear();
            ls.clear();
            if (language) ls.setItem('language', language);
        }
        ls.setItem('sc.lastAccount', args.scope);

        const expiresAt = String(Date.now() + Number(args.expiresIn || 0) * 1000);
        if (args.role === 'teacher' || args.role === 'assistant') {
            // handleTeacherLogin() in index.js (assistants use the teacher page)
            ss.setItem('teacherData', JSON.stringify({ email: args.email }));
            ss.setItem('auth.teacher.token', args.token);
            ss.setItem('auth.teacher.expiresAt', expiresAt);
            ss.setItem('auth.teacher.role', args.role);
            ['authToken', 'token', 'accessToken', 'jwt'].forEach((k) => {
                ss.removeItem(k);
                ls.removeItem(k);
            });
            ls.setItem('teacherEmail', String(args.email));
        } else {
            // handleStudentLogin() in index.js
            ss.removeItem('teacherData');
            ls.removeItem('teacherEmail');
            ss.setItem('studentData', JSON.stringify({ data: args.loginData }));
            ss.setItem('auth.student.token', String(args.token));
            ss.setItem('auth.student.expiresAt', expiresAt);
        }
        win.name = `${win.name || ''}${marker}`;
    } catch (_) {
        // about:blank and other opaque origins have no storage
    }
}

/**
 * Put the app into a signed-in state the way the real login flow does,
 * before any page script runs (page.addInitScript).
 * @param {Page} page
 * @param {'teacher'|'assistant'|'student'} role
 * @param {MockState} [state]
 * @param {{ email?: string, facultyNumber?: string }} [options]  which account (default: state.credentials)
 * @returns {Promise<void>}
 */
export async function loginAs(page, role, state = createMockState(), options = {}) {
    const nonce = randomUUID();
    if (role === 'teacher') {
        const email = normalize(options.email ?? state.credentials.teacher.email);
        const teacher = state.teachers.find((t) => normalize(t.email) === email);
        if (!teacher) throw new Error(`loginAs: no teacher with email ${email}`);
        const body = teacherLoginBody(state, teacher);
        await page.addInitScript(seedSignedInSession, {
            nonce, role, scope: `teacher:${email}`, email, token: body.token, expiresIn: body.expiresIn,
        });
        return;
    }
    if (role === 'assistant') {
        const email = normalize(options.email ?? state.credentials.assistant.email);
        const assistant = state.assistants.find((a) => !a.deleted_at && normalize(a.email) === email);
        if (!assistant) throw new Error(`loginAs: no assistant with email ${email}`);
        const body = teacherLoginBody(state, assistant, 'assistant');
        await page.addInitScript(seedSignedInSession, {
            nonce, role, scope: `assistant:${email}`, email, token: body.token, expiresIn: body.expiresIn,
        });
        return;
    }
    if (role === 'student') {
        const facultyNumber = String(options.facultyNumber ?? state.credentials.student.facultyNumber).trim();
        const student = findStudentByFacultyNumber(state, facultyNumber);
        if (!student) throw new Error(`loginAs: no student with faculty number ${facultyNumber}`);
        const body = studentLoginBody(state, student);
        await page.addInitScript(seedSignedInSession, {
            nonce, role, scope: `student:${facultyNumber}`, token: body.token, expiresIn: body.expiresIn, loginData: body,
        });
        return;
    }
    throw new Error(`loginAs: unknown role ${role}`);
}
