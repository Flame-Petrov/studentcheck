// @ts-check
/**
 * Assistants (Асистент) API: the teacher's assistants, a class's assistants,
 * class history and the assistant's own account. Every call sends the
 * teacher-page token (teachers and assistants share it) and throws ApiError
 * (status, server error body) on a non-2xx response.
 */

import { ENDPOINTS } from '../config/api.js';
import { apiJson } from './http.js';

/**
 * JSON request with the teacher-page token (teachers and assistants share it).
 * @param {string} url
 * @param {import('./http.js').ApiRequestInit & { json?: unknown }} [options]
 */
const authJsonFetch = (url, options = {}) => apiJson(url, { ...options, auth: 'teacher' });

/**
 * @typedef {{ id: number, name: string, class_type: string | null }} AssistantClass
 * @typedef {{ id: number, full_name: string, email: string | null, created_at?: string, classes: AssistantClass[] }} Assistant
 * @typedef {{ id: number, full_name: string, role: 'teacher' | 'assistant' | string, deleted: boolean }} LessonStarter
 * @typedef {{ id: number, started_at: string | null, ended_at: string | null, started_by: LessonStarter | null, present_count: number, total_count: number }} LessonSummary
 * @typedef {{ student_id: number, full_name: string, faculty_number: string | null, status: string, present: boolean, joined_at: string | null, left_at: string | null }} LessonRecord
 */

/**
 * The teacher's assistants; `search` matches part of the name, the email or an assigned class.
 * @param {string} [search]
 * @param {{ signal?: AbortSignal }} [opts]
 * @returns {Promise<Assistant[]>}
 */
export async function fetchAssistants(search = '', { signal } = {}) {
    const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const data = await authJsonFetch(ENDPOINTS.assistants + query, { signal });
    return Array.isArray(data?.assistants) ? data.assistants : [];
}

/**
 * @param {{ full_name: string, email: string, password: string }} fields
 * @returns {Promise<Assistant>}
 */
export async function createAssistant(fields) {
    const data = await authJsonFetch(ENDPOINTS.assistants, { method: 'POST', json: fields });
    return data.assistant;
}

/**
 * @param {number} assistantId
 * @param {{ full_name?: string, email?: string, password?: string }} fields
 * @returns {Promise<Assistant>}
 */
export async function updateAssistant(assistantId, fields) {
    const data = await authJsonFetch(ENDPOINTS.assistants, { method: 'PUT', json: { assistant_id: assistantId, ...fields } });
    return data.assistant;
}

/** @param {number} assistantId */
export async function deleteAssistant(assistantId) {
    return authJsonFetch(ENDPOINTS.assistants, { method: 'DELETE', json: { assistant_id: assistantId } });
}

/**
 * @param {string | number} classId
 * @returns {Promise<Array<{ id: number, full_name: string, email: string | null }>>}
 */
export async function fetchClassAssistants(classId) {
    const data = await authJsonFetch(`${ENDPOINTS.classAssistants}?class_id=${encodeURIComponent(String(classId))}`);
    return Array.isArray(data?.assistants) ? data.assistants : [];
}

/**
 * @param {string | number} classId
 * @param {number} assistantId
 */
export async function assignAssistant(classId, assistantId) {
    return authJsonFetch(ENDPOINTS.classAssistants, { method: 'POST', json: { class_id: Number(classId), assistant_id: assistantId } });
}

/**
 * @param {string | number} classId
 * @param {number} assistantId
 */
export async function unassignAssistant(classId, assistantId) {
    return authJsonFetch(ENDPOINTS.classAssistants, { method: 'DELETE', json: { class_id: Number(classId), assistant_id: assistantId } });
}

/**
 * Lessons of a class, newest first.
 * @param {string | number} classId
 * @returns {Promise<LessonSummary[]>}
 */
export async function fetchClassLessons(classId) {
    const data = await authJsonFetch(ENDPOINTS.classLessons(classId));
    return Array.isArray(data?.lessons) ? data.lessons : [];
}

/**
 * One lesson with every student recorded for it.
 * @param {string | number} classId
 * @param {number} lessonId
 * @returns {Promise<{ lesson: LessonSummary, records: LessonRecord[] }>}
 */
export async function fetchLessonDetail(classId, lessonId) {
    const data = await authJsonFetch(ENDPOINTS.classLessonDetail(classId, lessonId));
    return { lesson: data.lesson, records: Array.isArray(data?.records) ? data.records : [] };
}

/** @returns {Promise<{ full_name: string, email: string | null, role: string, teacher_name: string | null }>} */
export async function fetchAccount() {
    const data = await authJsonFetch(ENDPOINTS.account);
    return data.account;
}

/**
 * @param {string} currentPassword
 * @param {string} newPassword
 */
export async function changeOwnPassword(currentPassword, newPassword) {
    return authJsonFetch(ENDPOINTS.accountPassword, { method: 'PUT', json: { current_password: currentPassword, new_password: newPassword } });
}
