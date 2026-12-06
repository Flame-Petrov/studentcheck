// @ts-check
/**
 * The one place the frontend talks to the API.
 *
 * - Prefixes SERVER_BASE_URL (absolute URLs pass through unchanged)
 * - Adds the signed-in teacher's or student's bearer token
 * - Times requests out with an AbortController (the caller's signal still works)
 * - Retries idempotent requests on network errors and 502/503/504, with backoff:
 *   the API runs on Render, which answers slowly or with 503 while it wakes up
 * - Reports a rejected token once, as the `app:authexpired` event, so each page
 *   decides how to sign the user out
 * - `apiJson()` turns every failure into an ApiError with the same shape
 */
import { SERVER_BASE_URL } from '../config/api.js';
import { getAuthToken, getStudentToken } from '../auth/authStore.js';

/** Long enough for a Render cold start (it can take close to a minute). */
export const DEFAULT_TIMEOUT_MS = 60_000;
const RETRY_STATUSES = new Set([502, 503, 504]);
const BACKOFF_MS = [1_000, 3_000, 6_000];

/**
 * @typedef {'teacher' | 'student' | false} AuthMode
 * @typedef {RequestInit & {
 *   auth?: AuthMode,
 *   timeoutMs?: number,
 *   retries?: number,
 * }} ApiRequestInit
 */

export class ApiError extends Error {
    /**
     * @param {string} message
     * @param {{ status?: number, code?: 'http' | 'timeout' | 'network' | 'aborted', body?: any, endpoint?: string, hadAuthHeader?: boolean, cause?: unknown }} [info]
     */
    constructor(message, info = {}) {
        super(message, { cause: info.cause });
        this.name = 'ApiError';
        /** HTTP status; 0 when no response arrived */
        this.status = info.status ?? 0;
        this.code = info.code ?? 'http';
        /** Parsed JSON error body (or text) from the server, if any */
        this.body = info.body ?? null;
        this.endpoint = info.endpoint ?? '';
        this.hadAuthHeader = Boolean(info.hadAuthHeader);
    }
}

/** @param {string} pathOrUrl */
export function apiUrl(pathOrUrl) {
    return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : SERVER_BASE_URL + pathOrUrl;
}

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * fetch() for the API: returns the Response (any status) or throws ApiError
 * when no response arrived (timeout, network error, aborted).
 *
 * @param {string} pathOrUrl Endpoint path such as '/classes', or a full URL
 * @param {ApiRequestInit} [init]
 * @returns {Promise<Response>}
 */
export async function apiFetch(pathOrUrl, init = {}) {
    const { auth = 'teacher', timeoutMs = DEFAULT_TIMEOUT_MS, retries, signal: callerSignal, ...request } = init;
    const method = String(request.method || 'GET').toUpperCase();
    const maxRetries = retries ?? (method === 'GET' || method === 'HEAD' ? 2 : 0);
    const url = apiUrl(pathOrUrl);

    const headers = new Headers(request.headers || {});
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    const token = auth === 'teacher' ? getAuthToken() : auth === 'student' ? getStudentToken() : '';
    if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
    const hadAuthHeader = headers.has('Authorization');

    for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs);
        const onCallerAbort = () => controller.abort(callerSignal?.reason);
        if (callerSignal?.aborted) onCallerAbort();
        else callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

        /** @type {Response | null} */
        let response = null;
        /** @type {ApiError | null} */
        let failure = null;
        try {
            response = await fetch(url, { ...request, method, headers, signal: controller.signal });
        } catch (err) {
            const reason = controller.signal.reason;
            if (callerSignal?.aborted) {
                throw new ApiError('Request aborted', { code: 'aborted', endpoint: url, hadAuthHeader, cause: err });
            }
            failure = reason instanceof DOMException && reason.name === 'TimeoutError'
                ? new ApiError(`Request timed out after ${timeoutMs} ms`, { code: 'timeout', endpoint: url, hadAuthHeader, cause: err })
                : new ApiError('Network error: the server could not be reached', { code: 'network', endpoint: url, hadAuthHeader, cause: err });
        } finally {
            clearTimeout(timer);
            callerSignal?.removeEventListener('abort', onCallerAbort);
        }

        const retryable = failure !== null || (response !== null && RETRY_STATUSES.has(response.status));
        if (retryable && attempt < maxRetries) {
            await wait(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]);
            continue;
        }
        if (failure) throw failure;
        const res = /** @type {Response} */ (response);

        if (res.status === 401 && hadAuthHeader && auth) {
            document.dispatchEvent(new CustomEvent('app:authexpired', { detail: { role: auth, endpoint: url } }));
        }
        return res;
    }
}

/**
 * Read a response body as JSON, or as text when it is not JSON; null when empty.
 * @param {Response} response
 */
export async function readBody(response) {
    const text = await response.text().catch(() => '');
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch (_) {
        return text;
    }
}

/**
 * Request JSON from the API. Resolves with the parsed body of a 2xx response;
 * otherwise throws ApiError (status, server error body, endpoint).
 *
 * @param {string} pathOrUrl
 * @param {ApiRequestInit & { json?: unknown }} [init] `json` is sent as the JSON body
 * @returns {Promise<any>}
 */
export async function apiJson(pathOrUrl, init = {}) {
    const { json, ...rest } = init;
    const headers = new Headers(rest.headers || {});
    if (json !== undefined || typeof rest.body === 'string') {
        if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    }
    const response = await apiFetch(pathOrUrl, {
        ...rest,
        headers,
        body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
    const body = await readBody(response);
    if (!response.ok) {
        const serverMessage = body && typeof body === 'object' ? (body.error || body.message) : '';
        throw new ApiError(serverMessage || `HTTP ${response.status}`, {
            status: response.status,
            code: 'http',
            body: body && typeof body === 'object' ? body : { error: body },
            endpoint: apiUrl(pathOrUrl),
            hadAuthHeader: Boolean(new Headers(rest.headers || {}).has('Authorization')) || init.auth !== false,
        });
    }
    return body ?? {};
}
