// @ts-check
/**
 * Sign-in state. Tokens live in sessionStorage only (they end with the tab) and
 * every key is removed on logout or when the API rejects the token.
 */
export const AUTH_TOKEN_KEY = 'auth.teacher.token';
export const AUTH_EXPIRES_AT_KEY = 'auth.teacher.expiresAt';
/** 'teacher' or 'assistant' (Асистент): both use the teacher page and the same token key */
export const AUTH_ROLE_KEY = 'auth.teacher.role';
export const STUDENT_TOKEN_KEY = 'auth.student.token';
export const STUDENT_EXPIRES_AT_KEY = 'auth.student.expiresAt';

const LEGACY_TOKEN_KEYS = ['authToken', 'token', 'accessToken', 'jwt'];

/** @param {unknown} value */
function safeParseNumber(value) {
    const num = Number(value);
    return Number.isFinite(num) ? num : 0;
}

/** @param {unknown} value */
function normalizeToken(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    return raw.replace(/^Bearer\s+/i, '').trim();
}

/**
 * @param {{ token?: string, expiresAt?: number, teacher?: { email?: string } }} [state]
 */
export function saveAuthState({ token, expiresAt, teacher } = {}) {
    if (!token) throw new Error('Cannot save auth state without token');
    const normalizedToken = normalizeToken(token);
    if (!normalizedToken) throw new Error('Cannot save auth state without token');

    try {
        sessionStorage.setItem(AUTH_TOKEN_KEY, normalizedToken);
        sessionStorage.setItem(AUTH_EXPIRES_AT_KEY, String(safeParseNumber(expiresAt)));
        LEGACY_TOKEN_KEYS.forEach((legacyKey) => sessionStorage.removeItem(legacyKey));
        LEGACY_TOKEN_KEYS.forEach((legacyKey) => localStorage.removeItem(legacyKey));
        if (teacher && typeof teacher === 'object') {
            sessionStorage.setItem('teacherData', JSON.stringify(teacher));
            const email = String(teacher.email || '').trim().toLowerCase();
            if (email) localStorage.setItem('teacherEmail', email);
        }
    } catch (_) {}
}

export function getAuthToken() {
    try {
        const token = sessionStorage.getItem(AUTH_TOKEN_KEY);
        return token ? normalizeToken(token) : '';
    } catch (_) {
        return '';
    }
}

export function getAuthExpiresAt() {
    try {
        return safeParseNumber(sessionStorage.getItem(AUTH_EXPIRES_AT_KEY));
    } catch (_) {
        return 0;
    }
}

export function isAuthExpired() {
    const expiresAt = getAuthExpiresAt();
    if (!expiresAt) return false;
    return Date.now() >= expiresAt;
}

export function clearAuthState() {
    try {
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(AUTH_EXPIRES_AT_KEY);
        sessionStorage.removeItem(AUTH_ROLE_KEY);
        LEGACY_TOKEN_KEYS.forEach((legacyKey) => sessionStorage.removeItem(legacyKey));
        LEGACY_TOKEN_KEYS.forEach((legacyKey) => localStorage.removeItem(legacyKey));
        sessionStorage.removeItem('teacherData');
        localStorage.removeItem('teacherEmail');
        // Also drop cached rosters/classes (defined in shared.js)
        const clearSessionData = /** @type {(() => void) | undefined} */ (window.clearSessionData);
        if (typeof clearSessionData === 'function') clearSessionData();
    } catch (_) {}
}

/**
 * Role of the signed-in teacher-page user. An assistant sees the teacher page
 * without what only the teacher may do (javascript/boot/teacher-head.js marks
 * <html data-account-role> before first paint; the server enforces it).
 * @returns {'teacher' | 'assistant'}
 */
export function getAccountRole() {
    try {
        return sessionStorage.getItem(AUTH_ROLE_KEY) === 'assistant' ? 'assistant' : 'teacher';
    } catch (_) {
        return 'teacher';
    }
}

export function isAssistantAccount() {
    return getAccountRole() === 'assistant';
}

export function bootstrapTeacherAuthState() {
    const token = getAuthToken();
    if (!token) {
        clearAuthState();
        return false;
    }
    if (isAuthExpired()) {
        clearAuthState();
        return false;
    }
    return true;
}

export function hasAuthHeaderToken() {
    return Boolean(getAuthToken());
}

/** The signed-in student's token, or '' when missing or expired (an expired one is removed). */
export function getStudentToken() {
    try {
        const token = sessionStorage.getItem(STUDENT_TOKEN_KEY) || '';
        const expiresAt = Number(sessionStorage.getItem(STUDENT_EXPIRES_AT_KEY) || 0);
        if (token && expiresAt && Date.now() >= expiresAt) {
            clearStudentToken();
            return '';
        }
        return token;
    } catch (_) {
        return '';
    }
}

export function clearStudentToken() {
    try {
        sessionStorage.removeItem(STUDENT_TOKEN_KEY);
        sessionStorage.removeItem(STUDENT_EXPIRES_AT_KEY);
    } catch (_) {}
}
