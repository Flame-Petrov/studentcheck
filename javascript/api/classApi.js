/**
 * Class API Module
 * 
 * Handles all class-related API calls to the server.
 * Pure functions that return promises.
 */

import { SERVER_BASE_URL, ENDPOINTS, getTeacherEmail } from '../config/api.js';
import { saveClassStudents, loadClassStudentsFromStorage } from '../storage/studentStorage.js';
import { invalidateStatistics } from '../data/classesStore.js';
import { authJsonFetch, authHeaders } from './authFetch.js';
import { clearAuthState, hasAuthHeaderToken } from '../auth/authStore.js';

const AUTH_401_ERRORS = new Set([
    'Missing bearer token',
    'Invalid bearer token format',
    'Invalid or expired token'
]);

function isAuthError(err) {
    const msg = String(err?.body?.error || err?.message || '').trim();
    return err?.status === 401 && AUTH_401_ERRORS.has(msg);
}

function isForbiddenClassOwnership(err) {
    const msg = String(err?.body?.error || err?.message || '').toLowerCase();
    return err?.status === 403 && msg.includes('does not belong to authenticated teacher');
}

function handleMutationApiError(endpoint, err) {
    console.warn('[API_AUTH_FAIL]', {
        endpoint,
        status: err?.status,
        error: err?.body?.error || err?.message,
        hadAuthHeader: Boolean(err?.hadAuthHeader ?? hasAuthHeaderToken())
    });

    if (isAuthError(err)) {
        clearAuthState();
        alert('Session expired. Please log in again.');
        window.location.href = 'index.html';
        err.redirectingAuth = true;
        throw err;
    }

    if (isForbiddenClassOwnership(err)) {
        const forbidden = new Error("You don't have permission to modify this class.");
        forbidden.status = 403;
        forbidden.body = err?.body || {};
        throw forbidden;
    }

    throw err;
}

/**
 * Create a new class
 * @param {string} name - Class name
 * @param {Array<string>} studentIds - Array of student IDs
 * @param {string} teacherEmail - Teacher email
 * @param {'lecture'|'seminar'|'laboratory'} classType - Required class type
 * @returns {Promise<{class_id: number}>} Created class data
 */
export async function createClass(name, studentIds, teacherEmail, classType) {
    try {
        return await authJsonFetch(SERVER_BASE_URL + ENDPOINTS.createClass, {
            method: 'POST',
            body: JSON.stringify({ name, class_type: classType, students: studentIds, teacherEmail })
        });
    } catch (err) {
        handleMutationApiError('/classes', err);
    }
}

/**
 * Fetch all classes for the logged-in teacher.
 * The server identifies the teacher from the auth token; the teacherEmail
 * argument is accepted for backward compatibility but no longer sent.
 * @returns {Promise<{classes: Array<{id: number, name: string}>}>} Classes data
 */
export async function fetchClasses() {
    const result = await fetch(`${SERVER_BASE_URL + ENDPOINTS.createClass}`, {
        method: 'GET',
        headers: authHeaders({ 'Accept': 'application/json' })
    });

    if (!result.ok) {
        const error = new Error(`Failed to fetch classes: ${result.status} ${result.statusText}`);
        error.status = result.status;
        throw error;
    }

    // Normalize to { classes: [...] } for all callers
    const data = await result.json();
    if (Array.isArray(data)) return { classes: data };
    if (Array.isArray(data?.classes)) return { classes: data.classes };
    if (Array.isArray(data?.data)) return { classes: data.data };
    return { classes: [] };
}

/**
 * Fetch students for a class
 * @param {number} classId - Class ID
 * @param {string} className - Class name (for storage)
 * @returns {Promise<Array<Object>>} Array of student objects
 */
export async function fetchClassStudents(classId, className, retryCount = 0) {
    // Validate classId
    if (!classId) {
        throw new Error('classId is required');
    }
    
    const numericClassId = Number(classId);
    if (isNaN(numericClassId)) {
        throw new Error(`Invalid classId: "${classId}" cannot be converted to a number`);
    }
    
    const result = await fetch(
        `${SERVER_BASE_URL + ENDPOINTS.class_students}?class_id=${encodeURIComponent(numericClassId)}`,
        {
            method: 'GET',
            headers: authHeaders({ 'Accept': 'application/json' })
        }
    );

    if (result.ok) {
        let data;
        try {
            data = await result.json();
        } catch (e) {
            console.error('[fetchClassStudents] Failed to parse JSON response', {
                classId: numericClassId,
                className,
                error: e.message
            });
            // Return empty array if response is not valid JSON
            return [];
        }
        
        
        const students = data.students || data || [];
        
        // Ensure students is an array
        let studentsArray = Array.isArray(students) ? students : [];
        
        // WORKAROUND: If we just added students and got empty result, retry once after a delay
        // This handles cases where server inserts are still processing (server may not await inserts)
        if (studentsArray.length === 0 && retryCount === 0 && className) {
            const storedStudents = loadClassStudentsFromStorage(className);
            // If we have students in localStorage but server returned empty, server may still be processing
            if (storedStudents && storedStudents.length > 0) {
                await new Promise(resolve => setTimeout(resolve, 1000));
                return fetchClassStudents(classId, className, 1); // Retry once
            }
        }
        
        // Save to localStorage
        if (className) {
            saveClassStudents(className, studentsArray);
        }
        
        return studentsArray;
    } else {
        let errorMessage = `HTTP ${result.status}`;
        try {
            const errorData = await result.json();
            errorMessage = errorData.error || errorData.message || errorMessage;
        } catch (e) {
            // Ignore parse errors
        }
        
        console.error('[fetchClassStudents] Failed to fetch class students', {
            status: result.status,
            statusText: result.statusText,
            errorMessage,
            classId: numericClassId,
            className
        });
        
        throw new Error(`Failed to fetch class students: ${errorMessage}`);
    }
}

/**
 * Add students to a class
 * @param {number} classId - Class ID
 * @param {Array<Object>} students - Array of student objects
 * @returns {Promise<Response>} Fetch response
 * @throws {Error} If the request fails
 */
export async function addStudentsToClass(classId, students) {
    // Validate inputs
    if (!classId || (typeof classId !== 'number' && typeof classId !== 'string')) {
        throw new Error('Invalid classId: must be a number or numeric string');
    }
    
    if (!Array.isArray(students) || students.length === 0) {
        throw new Error('Invalid students: must be a non-empty array');
    }
    
    // Ensure classId is a number
    const numericClassId = Number(classId);
    if (isNaN(numericClassId)) {
        throw new Error(`Invalid classId: "${classId}" cannot be converted to a number`);
    }
    
    // Validate students have faculty_number
    const validStudents = students.filter(s => s.faculty_number || s.facultyNumber);
    if (validStudents.length === 0) {
        throw new Error('Invalid students: no students with faculty_number found');
    }
    
    const baseUrl = `${SERVER_BASE_URL + ENDPOINTS.class_students}?class_id=${encodeURIComponent(numericClassId)}`;
    const teacherEmail = getTeacherEmail();
    const payloads = [
        { class_id: numericClassId, students: validStudents, teacherEmail: teacherEmail || undefined },
        { classId: numericClassId, students: validStudents, teacherEmail: teacherEmail || undefined },
        { class_id: numericClassId, students: validStudents, teacher_email: teacherEmail || undefined },
        { classId: numericClassId, students: validStudents, teacher_email: teacherEmail || undefined }
    ];

    let lastErr = null;
    for (const payload of payloads) {
        try {
            const result = await authJsonFetch(baseUrl, {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            invalidateStatistics(); // enrolment changed
            return result;
        } catch (err) {
            lastErr = err;
        }
    }

    handleMutationApiError('/class_students', lastErr);
}

/**
 * Remove a student from a class
 * @param {number} classId - Class ID
 * @param {string} facultyNumber - Student faculty number
 * @param {string} teacherEmail - Teacher email
 * @returns {Promise<{success: boolean}>} Response data
 */
export async function removeStudentFromClass(classId, facultyNumber, teacherEmail) {
    const numericClassId = Number(classId);
    const payloads = [
        { class_id: numericClassId, faculty_number: facultyNumber, teacherEmail: teacherEmail || undefined },
        { classId: numericClassId, faculty_number: facultyNumber, teacherEmail: teacherEmail || undefined },
        { class_id: numericClassId, facultyNumber: facultyNumber, teacherEmail: teacherEmail || undefined },
        { classId: numericClassId, facultyNumber: facultyNumber, teacherEmail: teacherEmail || undefined },
        { class_id: numericClassId, faculty_number: facultyNumber, teacher_email: teacherEmail || undefined },
        { classId: numericClassId, faculty_number: facultyNumber, teacher_email: teacherEmail || undefined },
        { class_id: numericClassId, facultyNumber: facultyNumber, teacher_email: teacherEmail || undefined },
        { classId: numericClassId, facultyNumber: facultyNumber, teacher_email: teacherEmail || undefined }
    ];

    let lastErr = null;
    for (const requestBody of payloads) {
        try {
            const result = await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.removeStudentFromClass}`, {
                method: 'POST',
                body: JSON.stringify(requestBody)
            });
            invalidateStatistics(); // enrolment changed
            return result;
        } catch (err) {
            lastErr = err;
        }
    }

    handleMutationApiError('/class_students/remove', lastErr);
}

/**
 * Rename a class by ID
 * @param {number} classId - Class ID
 * @param {string} newName - New class name
 * @param {string} teacherEmail - Teacher email
 * @returns {Promise<{success: boolean}>} Response data
 */
export async function renameClassById(classId, newName, teacherEmail) {
    if (!classId) {
        throw new Error('classId is required');
    }
    if (!newName) {
        throw new Error('newName is required');
    }
    if (!teacherEmail) {
        throw new Error('teacherEmail is required');
    }

    try {
        return await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.updateClass}`, {
            method: 'PUT',
            body: JSON.stringify({
                classId: Number(classId),
                name: newName,
                teacherEmail
            })
        });
    } catch (err) {
        handleMutationApiError('/classes', err);
    }
}

/**
 * Change a class's type (PUT /classes with class_type only; the name stays)
 * @param {number|string} classId - Class ID
 * @param {'lecture'|'seminar'|'laboratory'} classType - New type
 * @returns {Promise<{success: boolean}>} Response data
 */
export async function updateClassTypeById(classId, classType) {
    if (!classId) {
        throw new Error('classId is required');
    }
    if (!classType) {
        throw new Error('classType is required');
    }
    try {
        return await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.updateClass}`, {
            method: 'PUT',
            body: JSON.stringify({ classId: Number(classId), class_type: classType })
        });
    } catch (err) {
        handleMutationApiError('/classes', err);
    }
}

/**
 * The teacher's archived classes, newest first.
 * @returns {Promise<Array<{id:number,name:string,archived_at:string,lessons_count:number,first_lesson_at:?string,last_lesson_at:?string,students_count:number}>>}
 */
export async function fetchArchivedClasses() {
    try {
        const body = await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.archivedClasses}`, { method: 'GET' });
        return Array.isArray(body?.classes) ? body.classes : [];
    } catch (err) {
        handleMutationApiError(ENDPOINTS.archivedClasses, err);
    }
}

/**
 * Bring an archived class back to the class list, optionally under a new name.
 * A taken name rejects with status 409 and body { code: 'name_taken', suggestedName }.
 * @returns {Promise<{id:number,name:string}>} The restored class
 */
export async function restoreArchivedClass(classId, name) {
    try {
        const body = await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.restoreClass}`, {
            method: 'POST',
            body: JSON.stringify(name === undefined ? { classId: Number(classId) } : { classId: Number(classId), name })
        });
        invalidateStatistics();
        return body?.class || { id: Number(classId), name };
    } catch (err) {
        handleMutationApiError(ENDPOINTS.restoreClass, err);
    }
}

/**
 * Delete an archived class: it leaves the archive too (the server keeps the data).
 */
export async function deleteArchivedClass(classId) {
    try {
        return await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.archivedClasses}`, {
            method: 'DELETE',
            body: JSON.stringify({ classId: Number(classId) })
        });
    } catch (err) {
        handleMutationApiError(ENDPOINTS.archivedClasses, err);
    }
}

/**
 * Archive a class by ID (the "delete" action: the server keeps it in the archive)
 * @param {number} classId - Class ID
 * @param {string} teacherEmail - Teacher email
 * @returns {Promise<{success: boolean}>} Response data
 */
export async function deleteClassById(classId, teacherEmail) {
    if (!classId) {
        throw new Error('classId is required');
    }
    if (!teacherEmail) {
        throw new Error('teacherEmail is required');
    }

    try {
        return await authJsonFetch(`${SERVER_BASE_URL + ENDPOINTS.deleteClass}`, {
            method: 'DELETE',
            body: JSON.stringify({
                classId: Number(classId),
                teacherEmail
            })
        });
    } catch (err) {
        handleMutationApiError('/classes', err);
    }
}
