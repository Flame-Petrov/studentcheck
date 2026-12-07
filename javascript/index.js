import { SERVER_BASE_URL, ENDPOINTS } from './config/api.js';
import { VENDOR } from './config/vendor.js';
import { apiFetch } from './api/http.js';
import { canPrefetch, prefetchUrl } from './utils/prefetch.js';

const AUTH_TOKEN_KEY = 'auth.teacher.token';
const AUTH_EXPIRES_AT_KEY = 'auth.teacher.expiresAt';
const AUTH_ROLE_KEY = 'auth.teacher.role';

function normalizeToken(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    return raw.replace(/^Bearer\s+/i, '').trim();
}

function t(key, fallback) {
    try {
        if (window.i18n && typeof window.i18n.t === 'function') {
            return window.i18n.t(key);
        }
    } catch (_) {}
    return fallback || key;
}

document.getElementById('unifiedLoginForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();

    const identifierInput = document.getElementById('loginIdentifier').value.trim();
    const password = document.getElementById('password').value;

    if (!identifierInput || !password) {
        showError(t('err_login_required', 'Email/Faculty Number and Password are required.'));
        return;
    }

    // Autodetect based on exact 9 digits
    const isStudent = /^\d{9}$/.test(identifierInput);
    const submitBtn = document.getElementById('loginSubmitBtn');
    submitBtn.disabled = true;

    // Pending state on the button; the form stays visible
    const loginMessage = t('logging_in', 'Logging in...');
    window.PendingAction?.start(submitBtn, loginMessage);
    let navigating = false;

    try {
        navigating = isStudent
            ? await handleStudentLogin(identifierInput, password)
            : await handleTeacherLogin(identifierInput, password);
    } catch (err) {
        console.error('Login request failed:', err);
        showError(t('err_login_network', 'Login failed: Network error or unavailable server.'));
    } finally {
        // On success the next page is loading: keep the button pending until then
        if (!navigating) {
            window.PendingAction?.stop();
            submitBtn.disabled = false;
        }
    }
});

function showError(msg) {
    const errorMessage = document.getElementById('error-message');
    if (!errorMessage) return;
    errorMessage.textContent = msg;
    errorMessage.hidden = false;
    errorMessage.classList.remove('show');
    void errorMessage.offsetWidth; // Force reflow
    errorMessage.classList.add('show');
}

async function handleStudentLogin(facultyNumber, password) {
    const response = await apiFetch(SERVER_BASE_URL + ENDPOINTS.studentLogin, {
        auth: false,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facultyNumber, password })
    });

    if (response.ok) {
        const data = await response.json();
        if (data.loginSuccess) {
            window.prepareSessionFor?.(`student:${facultyNumber}`);
            try {
                sessionStorage.removeItem('teacherData');
                localStorage.removeItem('teacherEmail');
                sessionStorage.setItem('studentData', JSON.stringify({ data }));
                // Student token: lets the student page read only this student's attendance
                if (data.token) {
                    sessionStorage.setItem('auth.student.token', String(data.token));
                    sessionStorage.setItem('auth.student.expiresAt', String(Date.now() + Number(data.expiresIn || 0) * 1000));
                }
            } catch (e) {}
            window.location.href = 'studentHomepage.html';
            return true;
        }
        showError(t('err_invalid_credentials', 'Invalid credentials'));
        return false;
    }
    showError(t('err_invalid_credentials', 'Invalid credentials'));
    return false;
}

async function handleTeacherLogin(email, password) {
    const normalizedEmail = email.toLowerCase();
    const response = await apiFetch(SERVER_BASE_URL + ENDPOINTS.teacherLogin, {
        auth: false,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password })
    });

    if (response.ok) {
        const data = await response.json();
        const token = normalizeToken(data?.token || data?.accessToken || data?.data?.token || data?.data?.accessToken || '');
        
        if (data.loginSuccess && token) {
            // Teachers and assistants (Асистент) log in here; the server says which
            const role = data.role === 'assistant' ? 'assistant' : 'teacher';
            window.prepareSessionFor?.(`${role}:${normalizedEmail}`);
            try {
                const now = Date.now();
                const expiresAt = now + (Number(data.expiresIn || 0) * 1000);
                sessionStorage.setItem('teacherData', JSON.stringify({ email: normalizedEmail }));
                sessionStorage.setItem(AUTH_TOKEN_KEY, token);
                sessionStorage.setItem(AUTH_EXPIRES_AT_KEY, String(expiresAt));
                sessionStorage.setItem(AUTH_ROLE_KEY, role);
                
                ['authToken', 'token', 'accessToken', 'jwt'].forEach((k) => {
                    sessionStorage.removeItem(k);
                    localStorage.removeItem(k);
                });
                try { localStorage.setItem('teacherEmail', normalizedEmail); } catch(_) {}
            } catch (e) {}
            
            window.location.href = 'teacherHomepage.html';
            return true;
        }
        const msg = data.message ? `${t('err_login_failed', 'Login failed')}: ${data.message}` : t('err_invalid_credentials', 'Invalid credentials');
        showError(msg);
        return false;
    }
    showError(t('err_invalid_credentials', 'Invalid credentials'));
    return false;
}

// ===== Just registered: confirm it and pre-fill the faculty number =====
// registration.js leaves the faculty number here; it is read once, then removed.
(function showRegisteredNotice() {
    let info = null;
    try {
        const raw = sessionStorage.getItem('registration.justRegistered');
        sessionStorage.removeItem('registration.justRegistered');
        info = raw ? JSON.parse(raw) : null;
    } catch (_) {}
    const facultyNumber = String(info?.facultyNumber || '').trim();
    if (!/^\d{9}$/.test(facultyNumber)) return;

    const identifier = document.getElementById('loginIdentifier');
    if (identifier && !identifier.value) identifier.value = facultyNumber;
    const notice = document.getElementById('login-notice');
    if (!notice) return;
    const render = () => { notice.textContent = t('login_registered_notice', 'Registration complete. Enter your password to log in.'); };
    render();
    notice.hidden = false;
    document.addEventListener('app:languagechange', render);
    // Hide it once the student starts a login attempt
    document.getElementById('unifiedLoginForm')?.addEventListener('submit', () => { notice.hidden = true; }, { once: true });
})();

// ===== Warm the likely next page (role is known from the identifier) =====
// Fetched into the HTTP cache only; nothing runs until the user logs in.
const HOME_ASSETS = {
    teacher: ['teacherHomepage.html', 'css/teacherShell.css?v=1.4.0', 'css/teacherHomepage.css?v=2.2.0', 'javascript/teacherHomepage.js'],
    student: ['studentHomepage.html', 'css/studentHomepage.css?v=2.2.0', 'javascript/studentHomepage.js', VENDOR.kjua.src]
};

function prefetchHomeFor(identifier) {
    if (!identifier || !canPrefetch()) return;
    const role = /^\d{9}$/.test(identifier) ? 'student' : (identifier.includes('@') ? 'teacher' : null);
    if (!role) return;
    HOME_ASSETS[role].forEach((href) => prefetchUrl(href));
}

const identifierEl = document.getElementById('loginIdentifier');
const passwordEl = document.getElementById('password');
identifierEl?.addEventListener('blur', () => prefetchHomeFor(identifierEl.value.trim()));
passwordEl?.addEventListener('focus', () => prefetchHomeFor(identifierEl?.value.trim()));

// Password reveal/hide toggle
document.querySelectorAll('[data-role="password-field"]').forEach(wrapper => {
    const input = wrapper.querySelector('input[type="password"], input[type="text"]');
    const btn = wrapper.querySelector('[data-action="toggle-password"]');
    if (!input || !btn) return;
    const img = btn.querySelector('img');
    const setState = (show) => {
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        if (img) {
            img.src = show ? 'icons/hide.svg' : 'icons/show.svg';
            img.alt = show ? 'Hide password' : 'Show password';
        }
    };
    btn.addEventListener('animationend', () => {
        btn.classList.remove('is-clicking');
    });
    btn.addEventListener('click', () => {
        btn.classList.remove('is-clicking');
        void btn.offsetWidth;
        btn.classList.add('is-clicking');
        setState(input.type === 'password');
    });
});
