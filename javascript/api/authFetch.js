// @ts-check
import { getAuthToken } from '../auth/authStore.js';
import { apiJson } from './http.js';

/**
 * Build request headers that include the teacher's bearer token when signed in.
 * Prefer apiFetch()/apiJson() from ./http.js, which add it themselves.
 * @param {Record<string, string>} [extra] Additional headers (e.g. Content-Type)
 * @returns {Record<string, string>}
 */
export function authHeaders(extra = {}) {
    const token = getAuthToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra };
}

/**
 * JSON request with the teacher's token; throws ApiError on a non-2xx response.
 * @param {string} url
 * @param {import('./http.js').ApiRequestInit} [options]
 */
export function authJsonFetch(url, options = {}) {
    return apiJson(url, { ...options, auth: 'teacher' });
}
