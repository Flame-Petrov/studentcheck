// @ts-check
/**
 * Student Storage Module
 * 
 * Handles localStorage operations for student data.
 * Manages per-class student lists stored in localStorage.
 */

import { localGet, localSet, localRemove, localGetJson, localSetJson } from './local.js';

/** @typedef {import('../types.js').Student} Student */
/**
 * Optional app-level decryption hook (window.StudentCrypto)
 * @typedef {{ decryptFacultyNumber: (raw: string) => unknown }} StudentCryptoHook
 */

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function looksLikeFacultyNumber(value) {
    const normalized = String(value || '').trim();
    return /^[A-Za-z0-9]{9}$/.test(normalized);
}

/**
 * @param {unknown} input
 * @returns {string} the decoded text, or '' when it is not base64
 */
function decodeBase64Utf8(input) {
    try {
        const normalized = String(input || '').trim().replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
        const raw = atob(padded);
        const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (_) {
        return '';
    }
}

/**
 * @param {unknown} rawValue
 * @returns {string} a faculty number, or ''
 */
function decodeFacultyCandidate(rawValue) {
    const raw = String(rawValue || '').trim();
    if (!raw) return '';
    if (looksLikeFacultyNumber(raw)) return raw;

    // Optional app-level hook.
    try {
        if (typeof window.decryptStudentFacultyNumber === 'function') {
            const decrypted = String(window.decryptStudentFacultyNumber(raw) || '').trim();
            if (looksLikeFacultyNumber(decrypted)) return decrypted;
        }
    } catch (_) {}

    // Optional object hook.
    try {
        if (window.StudentCrypto && typeof /** @type {StudentCryptoHook} */ (window.StudentCrypto).decryptFacultyNumber === 'function') {
            const decrypted = String(/** @type {StudentCryptoHook} */ (window.StudentCrypto).decryptFacultyNumber(raw) || '').trim();
            if (looksLikeFacultyNumber(decrypted)) return decrypted;
        }
    } catch (_) {}

    if (raw.toLowerCase().startsWith('enc:')) {
        const decoded = String(decodeBase64Utf8(raw.slice(4)) || '').trim();
        if (looksLikeFacultyNumber(decoded)) return decoded;
    }

    const decoded = String(decodeBase64Utf8(raw) || '').trim();
    if (looksLikeFacultyNumber(decoded)) return decoded;

    return '';
}

/**
 * @param {Record<string, any>} student raw student record (API or storage, any shape)
 * @returns {unknown[]}
 */
function studentFacultyCandidates(student) {
    return [
        student?.faculty_number,
        student?.facultyNumber,
        student?.faculty,
        student?.decrypted_faculty_number,
        student?.plain_faculty_number,
        student?.original_faculty_number,
        student?.encrypted_faculty_number,
        student?.faculty_number_encrypted
    ];
}

/**
 * The student's faculty number from whichever field holds it (decrypting /
 * decoding it when needed), else the student id, else ''.
 * @param {Record<string, any> | null | undefined} student raw student record (any shape)
 * @returns {string}
 */
export function resolveStudentFacultyNumber(student) {
    if (!student || typeof student !== 'object') return '';
    const candidates = studentFacultyCandidates(student);

    for (const candidate of candidates) {
        const raw = String(candidate || '').trim();
        if (looksLikeFacultyNumber(raw)) return raw;
    }

    for (const candidate of candidates) {
        const decoded = decodeFacultyCandidate(candidate);
        if (decoded) return decoded;
    }

    const fallbackId = String(student?.id || student?.student_id || '').trim();
    return fallbackId || '';
}

/**
 * @param {any} student raw student record; anything that is not an object is returned as is
 * @returns {any} the record with faculty_number resolved
 */
function normalizeStudentRecord(student) {
    if (!student || typeof student !== 'object') return student;
    const facultyNumber = resolveStudentFacultyNumber(student);
    if (!facultyNumber) return { ...student };
    return {
        ...student,
        faculty_number: facultyNumber
    };
}

/**
 * @param {unknown} students
 * @returns {Student[]}
 */
function normalizeStudents(students) {
    if (!Array.isArray(students)) return [];
    return students.map(normalizeStudentRecord);
}

/**
 * Save class students to localStorage
 * @param {string} className - Class name
 * @param {Array<Partial<Student>>} students - Array of student objects
 */
export function saveClassStudents(className, students) {
    localSetJson(rosterResource(className), normalizeStudents(students));
}

/**
 * Device-storage resource of a class roster (and the key older builds used)
 * @param {string} className
 */
function rosterResource(className) {
    return `class-roster|${className}`;
}
/** @param {string} className */
function legacyRosterKey(className) {
    return `${className}:students`;
}

/**
 * Move a cached roster to a class's new name (after a rename).
 * @param {string} from
 * @param {string} to
 */
export function moveClassStudents(from, to) {
    const value = localGet(rosterResource(from), legacyRosterKey(from));
    localRemove(rosterResource(from), legacyRosterKey(from));
    if (value !== null) localSet(rosterResource(to), value);
    else localRemove(rosterResource(to), legacyRosterKey(to));
}

/** @param {string} className */
export function removeClassStudents(className) {
    localRemove(rosterResource(className), legacyRosterKey(className));
}

/**
 * Load class students from localStorage
 * @param {string} className - Class name
 * @returns {Student[]|null} Array of student objects or null if not found/error
 */
export function loadClassStudentsFromStorage(className) {
    const parsed = localGetJson(rosterResource(className), legacyRosterKey(className));
    if (!Array.isArray(parsed)) return null;
    const normalizedStudents = normalizeStudents(parsed);
    const after = JSON.stringify(normalizedStudents);
    if (JSON.stringify(parsed) !== after) localSet(rosterResource(className), after);
    return normalizedStudents;
}

/**
 * Add new students to storage (replaces existing list)
 * @param {string} className - Class name
 * @param {Array<Partial<Student>>} students - Array of student objects
 */
export function addNewStudentsToStorage(className, students) {
    saveClassStudents(className, students);
}

/**
 * Get student info by faculty number from a list
 * @param {string | number} facultyNumber - Faculty number
 * @param {Student[]} studentsList - Array of student objects
 * @returns {Student|null} Student object or null if not found
 */
export function getStudentInfoForFacultyNumber(facultyNumber, studentsList) {
    if (!Array.isArray(studentsList)) return null;
    const target = String(facultyNumber || '').trim();
    if (!target) return null;
    return (
        studentsList.find(student => {
            const fac = resolveStudentFacultyNumber(student) || student?.id || student?.student_id;
            return String(fac || '').trim() === target;
        }) || null
    );
}
