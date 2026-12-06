// @ts-check
/**
 * Student API: plain requests, no caching (see data/studentsStore.js).
 */
import { ENDPOINTS } from '../config/api.js';
import { apiJson } from './http.js';

/**
 * Every student in the database the teacher may enrol.
 * @returns {Promise<import('../types.js').Student[]>}
 */
export async function requestAllStudents() {
    const data = await apiJson(ENDPOINTS.students);
    const students = Array.isArray(data) ? data : data?.students;
    return Array.isArray(students) ? students : [];
}
