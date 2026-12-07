/**
 * Профил (#profile, assistant only): name, email, the teacher who created the
 * account, and a password change (current + new + repeat). Markup:
 * #profileSection in teacherHomepage.html, styles: css/assistants.css.
 *
 *   showProfileView({ focus })   router entry
 */

import { fetchAccount, changeOwnPassword } from '../api/assistantApi.js';
import { toast } from '../ui/toast.js';
import { isAcceptablePassword } from './assistantsView.js';

function t(key, fallback) {
    const value = window.i18n?.t?.(key);
    return value && value !== key ? value : fallback;
}

let dom = null;
let loaded = false;
let busy = false;

function bind() {
    if (dom) return dom;
    dom = {
        section: document.getElementById('profileSection'),
        title: document.getElementById('profileTitle'),
        card: document.getElementById('profileCard'),
        name: document.getElementById('profileName'),
        email: document.getElementById('profileEmail'),
        teacher: document.getElementById('profileTeacher'),
        loadError: document.getElementById('profileLoadError'),
        form: /** @type {HTMLFormElement | null} */ (document.getElementById('passwordForm')),
        current: /** @type {HTMLInputElement | null} */ (document.getElementById('passwordCurrent')),
        next: /** @type {HTMLInputElement | null} */ (document.getElementById('passwordNew')),
        repeat: /** @type {HTMLInputElement | null} */ (document.getElementById('passwordRepeat')),
        error: document.getElementById('passwordError'),
        submit: /** @type {HTMLButtonElement | null} */ (document.getElementById('passwordSubmit')),
    };
    if (!dom.form) return dom;
    dom.form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
    });
    [dom.current, dom.next, dom.repeat].forEach((input) => input?.addEventListener('input', () => {
        input.removeAttribute('aria-invalid');
        setError('');
    }));
    return dom;
}

function setError(message) {
    if (!dom.error) return;
    dom.error.textContent = message || '';
    dom.error.hidden = !message;
}

function invalid(input, message) {
    input.setAttribute('aria-invalid', 'true');
    setError(message);
    input.focus({ preventScroll: true });
}

async function load() {
    try {
        const account = await fetchAccount();
        dom.name.textContent = account.full_name || '—';
        dom.email.textContent = account.email || '—';
        dom.teacher.textContent = account.teacher_name || '—';
        dom.loadError.hidden = true;
        loaded = true;
    } catch (error) {
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        dom.loadError.textContent = t('prf_load_error', 'Данните на профила не можаха да се заредят.');
        dom.loadError.hidden = false;
    } finally {
        dom.card?.setAttribute('aria-busy', 'false');
    }
}

async function submit() {
    if (busy) return;
    const current = dom.current.value;
    const next = dom.next.value;
    const repeat = dom.repeat.value;
    if (!current) return invalid(dom.current, t('prf_err_current', 'Въведете текущата парола.'));
    if (!isAcceptablePassword(next)) return invalid(dom.next, t('ast_err_password', 'Паролата трябва да е поне 8 символа и да съдържа латинска буква и цифра.'));
    if (next !== repeat) return invalid(dom.repeat, t('prf_err_repeat', 'Двете нови пароли не съвпадат.'));
    if (next === current) return invalid(dom.next, t('prf_err_same', 'Новата парола трябва да е различна от текущата.'));

    busy = true;
    dom.submit.disabled = true;
    setError('');
    try {
        await changeOwnPassword(current, next);
        dom.form.reset();
        toast(t('prf_password_changed', 'Паролата е сменена.'), { tone: 'success', duration: 2000 });
    } catch (error) {
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        const code = err?.body?.code;
        if (code === 'wrong_password') invalid(dom.current, t('prf_err_wrong', 'Текущата парола е грешна.'));
        else if (code === 'weak_password') invalid(dom.next, t('ast_err_password', 'Паролата трябва да е поне 8 символа и да съдържа латинска буква и цифра.'));
        else if (err?.status === 429) setError(t('prf_err_rate', 'Твърде много опити. Опитайте отново по-късно.'));
        else setError(t('prf_err_save', 'Паролата не можа да се смени. Опитайте отново.'));
    } finally {
        busy = false;
        dom.submit.disabled = false;
    }
}

/** Router entry */
export function showProfileView({ focus = false } = {}) {
    bind();
    if (!dom.section) return;
    if (!loaded) load();
    if (focus) dom.title?.focus({ preventScroll: true });
}
