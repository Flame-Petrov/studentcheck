/**
 * Асистенти (#assistants, teacher only): the assistants this teacher created.
 * Markup: #assistantsSection and #assistantFormOverlay in teacherHomepage.html,
 * styles: css/assistants.css.
 *
 *   showAssistantsView({ focus })   router entry; loads (or refreshes) the list
 *   markAssistantsChanged()         another dialog changed an assignment
 *
 * The list is the teacher's own assistants with the classes each is assigned
 * to. The search box filters it as you type (name, email or class name); the
 * full list is small, so nothing is fetched per keystroke.
 * Create / edit share one dialog; delete asks first. A deleted assistant can
 * no longer log in and leaves every class; class history keeps its name.
 */

import { fetchAssistants, createAssistant, updateAssistant, deleteAssistant } from '../api/assistantApi.js';
import { showOverlay, hideOverlay, isOverlayVisible, openConfirmOverlay } from '../ui/overlays.js';
import { showLoadError } from '../ui/skeleton.js';
import { toast } from '../ui/toast.js';

/** @typedef {import('../api/assistantApi.js').Assistant} Assistant */

function t(key, fallback) {
    const value = window.i18n?.t?.(key);
    return value && value !== key ? value : fallback;
}

function tf(key, fallback, params) {
    return Object.entries(params).reduce((text, [k, v]) => text.split(`{${k}}`).join(String(v)), t(key, fallback));
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
}

const lower = (value) => String(value ?? '').toLocaleLowerCase('bg').replace(/\s+/g, ' ').trim();

/** Same rule as the server and student registration */
export function isAcceptablePassword(value) {
    return typeof value === 'string' && value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SKELETON_ITEMS = 3;

const state = {
    /** @type {'idle' | 'loading' | 'ready' | 'error'} */
    status: 'idle',
    /** @type {Assistant[]} */
    items: [],
    /** @type {Promise<void> | null} */
    loading: null,
    stale: true,
    query: '',
    /** @type {Set<number>} ids with a delete in flight */
    deleting: new Set(),
};

let dom = null;

function bind() {
    if (dom) return dom;
    dom = {
        section: document.getElementById('assistantsSection'),
        title: document.getElementById('assistantsTitle'),
        list: document.getElementById('assistantList'),
        status: document.getElementById('assistantListStatus'),
        region: document.getElementById('assistantRegion'),
        none: document.getElementById('assistantListNone'),
        noMatch: document.getElementById('assistantListNoMatch'),
        search: /** @type {HTMLInputElement | null} */ (document.getElementById('assistantSearchInput')),
        searchStatus: document.getElementById('assistantSearchStatus'),
        addBtn: document.getElementById('addAssistantBtn'),
    };
    if (!dom.section) return dom;

    dom.search?.addEventListener('input', () => {
        state.query = dom.search.value;
        render();
        if (dom.searchStatus) {
            const shown = filtered().length;
            dom.searchStatus.textContent = state.query.trim()
                ? tf('ast_results_count', 'Намерени асистенти: {n}', { n: shown })
                : '';
        }
    });
    dom.addBtn?.addEventListener('click', () => openAssistantForm(null, dom.addBtn));
    dom.list?.addEventListener('click', (e) => {
        const target = /** @type {HTMLElement} */ (e.target);
        const button = /** @type {HTMLButtonElement | null} */ (target.closest('button[data-action]'));
        if (!button || !dom.list.contains(button)) return;
        const id = Number(button.closest('[data-assistant-id]')?.getAttribute('data-assistant-id'));
        const item = state.items.find((a) => a.id === id);
        if (!item) return;
        if (button.dataset.action === 'edit') openAssistantForm(item, button);
        else if (button.dataset.action === 'delete') confirmDelete(item, button);
    });
    document.addEventListener('app:languagechange', () => {
        if (state.status === 'ready') render();
    });
    bindForm();
    return dom;
}

// ---------- list ----------

function filtered() {
    const q = lower(state.query);
    if (!q) return state.items;
    return state.items.filter((a) => lower(a.full_name).includes(q)
        || lower(a.email).includes(q)
        || a.classes.some((c) => lower(c.name).includes(q)));
}

function renderSkeleton() {
    dom.list.replaceChildren();
    for (let i = 0; i < SKELETON_ITEMS; i++) {
        const li = el('li', 'ast-item ast-item--skeleton');
        li.setAttribute('aria-hidden', 'true');
        const main = el('div', 'ast-main');
        const line = el('span', 'sk sk-line');
        line.setAttribute('data-role', 'skeleton-line');
        const sub = el('span', 'sk sk-line sk-line--sub');
        sub.setAttribute('data-role', 'skeleton-line');
        main.append(line, sub);
        li.append(main);
        dom.list.append(li);
    }
    dom.list.setAttribute('aria-busy', 'true');
}

function itemNode(a) {
    const li = el('li', 'ast-item');
    li.dataset.assistantId = String(a.id);
    const main = el('div', 'ast-main');
    main.append(el('h2', 'ast-name', a.full_name));
    main.append(el('p', 'ast-email', a.email || '—'));
    if (a.classes.length) {
        const ul = el('ul', 'ast-classes');
        ul.setAttribute('aria-label', t('ast_classes_label', 'Дисциплини'));
        a.classes.forEach((c) => ul.append(el('li', 'ast-chip', c.name)));
        main.append(ul);
    } else {
        main.append(el('p', 'ast-no-classes', t('ast_no_classes', 'Не е добавен към дисциплина')));
    }

    const actions = el('div', 'ast-actions');
    const edit = el('button', 'ast-btn ast-edit');
    edit.type = 'button';
    edit.dataset.action = 'edit';
    edit.setAttribute('aria-haspopup', 'dialog');
    edit.innerHTML = '<svg class="tp-icon" aria-hidden="true"><use href="#tp-i-edit"/></svg>';
    edit.append(el('span', '', t('ast_edit', 'Редактирай')));
    edit.setAttribute('aria-label', `${t('ast_edit', 'Редактирай')}: ${a.full_name}`);
    const del = el('button', 'ast-btn ast-delete');
    del.type = 'button';
    del.dataset.action = 'delete';
    del.innerHTML = '<svg class="tp-icon" aria-hidden="true"><use href="#tp-i-trash"/></svg>';
    del.append(el('span', '', t('ast_delete', 'Изтрий')));
    del.setAttribute('aria-label', `${t('ast_delete', 'Изтрий')}: ${a.full_name}`);
    if (state.deleting.has(a.id)) {
        del.disabled = true;
        edit.disabled = true;
        del.setAttribute('aria-busy', 'true');
    }
    actions.append(edit, del);
    li.append(main, actions);
    return li;
}

function render() {
    if (!dom?.list) return;
    if (state.status !== 'ready') return;
    const items = filtered();
    const focusedId = document.activeElement?.closest?.('[data-assistant-id]')?.getAttribute('data-assistant-id');
    const focusedAction = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset?.action;
    dom.list.replaceChildren(...items.map(itemNode));
    dom.list.setAttribute('aria-busy', 'false');
    if (dom.status) dom.status.hidden = true;
    if (dom.none) dom.none.hidden = state.items.length > 0;
    if (dom.noMatch) dom.noMatch.hidden = !(state.items.length > 0 && items.length === 0);
    // Keep focus on the same row's button across a re-render
    if (focusedId && focusedAction) {
        dom.list.querySelector(`[data-assistant-id="${CSS.escape(focusedId)}"] [data-action="${CSS.escape(focusedAction)}"]`)?.focus({ preventScroll: true });
    }
}

async function load({ force = false } = {}) {
    if (state.loading && !force) return state.loading;
    if (state.status !== 'ready') {
        state.status = 'loading';
        if (dom.region) dom.region.replaceChildren();
        if (dom.status) dom.status.hidden = false;
        if (dom.none) dom.none.hidden = true;
        if (dom.noMatch) dom.noMatch.hidden = true;
        renderSkeleton();
    }
    const run = (async () => {
        try {
            state.items = await fetchAssistants();
            state.status = 'ready';
            state.stale = false;
            if (dom.region) dom.region.replaceChildren();
            render();
        } catch (error) {
            if (/** @type {any} */ (error)?.redirectingAuth || /** @type {any} */ (error)?.status === 401) return;
            if (state.status === 'ready') {
                toast(t('ast_refresh_error', 'Списъкът не можа да се обнови.'), { tone: 'error', duration: 2400 });
                return;
            }
            state.status = 'error';
            dom.list.replaceChildren();
            dom.list.setAttribute('aria-busy', 'false');
            if (dom.status) dom.status.hidden = true;
            if (dom.region) showLoadError(dom.region, t('ast_load_error', 'Асистентите не можаха да се заредят.'), () => load({ force: true }));
        } finally {
            state.loading = null;
        }
    })();
    state.loading = run;
    return run;
}

/** Router entry: show the page; the list is refreshed every time it is opened. */
export function showAssistantsView({ focus = false } = {}) {
    bind();
    if (!dom.section) return;
    if (state.status === 'ready') render();
    load({ force: true });
    if (focus) dom.title?.focus({ preventScroll: true });
}

/** An assignment changed in another dialog: refresh the next time the page shows. */
export function markAssistantsChanged() {
    state.stale = true;
}

// ---------- create / edit dialog ----------

let form = null;
const formState = {
    /** @type {Assistant | null} */
    editing: null,
    /** @type {HTMLElement | null} */
    opener: null,
    busy: false,
};

function bindForm() {
    if (form) return;
    form = {
        overlay: document.getElementById('assistantFormOverlay'),
        panel: /** @type {HTMLFormElement | null} */ (document.getElementById('assistantForm')),
        title: document.getElementById('assistantFormTitle'),
        name: /** @type {HTMLInputElement | null} */ (document.getElementById('assistantNameInput')),
        email: /** @type {HTMLInputElement | null} */ (document.getElementById('assistantEmailInput')),
        password: /** @type {HTMLInputElement | null} */ (document.getElementById('assistantPasswordInput')),
        passwordLabel: document.getElementById('assistantPasswordLabel'),
        passwordHint: document.getElementById('assistantPasswordHint'),
        reveal: document.getElementById('assistantPasswordReveal'),
        error: document.getElementById('assistantFormError'),
        cancel: document.getElementById('assistantFormCancel'),
        submit: /** @type {HTMLButtonElement | null} */ (document.getElementById('assistantFormSubmit')),
    };
    if (!form.overlay || !form.panel) return;

    form.panel.addEventListener('submit', (e) => {
        e.preventDefault();
        submitForm();
    });
    form.cancel?.addEventListener('click', () => closeForm());
    form.overlay.addEventListener('click', (e) => {
        if (e.target === form.overlay && !formState.busy) closeForm();
    });
    form.overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (!formState.busy) closeForm();
        }
    });
    form.reveal?.addEventListener('click', () => {
        const show = form.password.type === 'password';
        setReveal(show);
        form.password.focus({ preventScroll: true });
    });
    [form.name, form.email, form.password].forEach((input) => input?.addEventListener('input', () => {
        input.removeAttribute('aria-invalid');
        setFormError('');
    }));
    document.addEventListener('app:languagechange', () => {
        if (isOverlayVisible(form.overlay)) syncFormTexts();
    });
}

function setReveal(show) {
    if (!form?.password || !form.reveal) return;
    form.password.type = show ? 'text' : 'password';
    form.reveal.setAttribute('aria-pressed', String(show));
    form.reveal.textContent = show ? t('ast_hide_password', 'Скрий') : t('ast_show_password', 'Покажи');
}

function setFormError(message) {
    if (!form?.error) return;
    form.error.textContent = message || '';
    form.error.hidden = !message;
}

function syncFormTexts() {
    const editing = Boolean(formState.editing);
    form.title.textContent = editing ? t('ast_edit_title', 'Редактиране на асистент') : t('ast_new', 'Нов асистент');
    form.passwordLabel.textContent = editing ? t('ast_field_new_password', 'Нова парола (по желание)') : t('ast_field_password', 'Парола');
    form.passwordHint.textContent = editing
        ? t('ast_password_hint_edit', 'Оставете празно, за да остане сегашната. Нова парола: поне 8 символа, с латинска буква и цифра.')
        : t('ast_password_hint', 'Поне 8 символа, с латинска буква и цифра.');
    form.submit.textContent = editing ? t('ast_save', 'Запази') : t('ast_create', 'Създай');
    setReveal(form.password.type === 'text');
}

/**
 * @param {Assistant | null} assistant null = create
 * @param {HTMLElement | null} [opener]
 */
export function openAssistantForm(assistant, opener = null) {
    bind();
    if (!form?.overlay) return;
    formState.editing = assistant;
    formState.opener = opener;
    formState.busy = false;
    form.name.value = assistant?.full_name || '';
    form.email.value = assistant?.email || '';
    form.password.value = '';
    form.password.type = 'password';
    [form.name, form.email, form.password].forEach((input) => input.removeAttribute('aria-invalid'));
    form.submit.disabled = false;
    setFormError('');
    syncFormTexts();
    showOverlay(form.overlay);
    // Create: straight into the name; edit: the dialog (no keyboard popping up on phones)
    if (assistant) form.panel.focus({ preventScroll: true });
    else form.name.focus({ preventScroll: true });
}

function closeForm() {
    if (!form?.overlay) return;
    hideOverlay(form.overlay);
    formState.busy = false;
    const target = formState.opener;
    formState.opener = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
}

function invalid(input, message) {
    input.setAttribute('aria-invalid', 'true');
    setFormError(message);
    input.focus({ preventScroll: true });
}

async function submitForm() {
    if (formState.busy) return;
    const editing = formState.editing;
    const fullName = form.name.value.replace(/\s+/g, ' ').trim();
    const email = form.email.value.trim().toLowerCase();
    const password = form.password.value;

    if (!fullName) return invalid(form.name, t('ast_err_name', 'Въведете име и фамилия.'));
    if (!EMAIL_RE.test(email)) return invalid(form.email, t('ast_err_email', 'Въведете валиден имейл.'));
    if ((!editing || password) && !isAcceptablePassword(password)) {
        return invalid(form.password, t('ast_err_password', 'Паролата трябва да е поне 8 символа и да съдържа латинска буква и цифра.'));
    }

    /** @type {{ full_name?: string, email?: string, password?: string }} */
    const fields = {};
    if (!editing || fullName !== editing.full_name) fields.full_name = fullName;
    if (!editing || email !== String(editing.email || '').toLowerCase()) fields.email = email;
    if (password) fields.password = password;
    if (editing && Object.keys(fields).length === 0) {
        closeForm();
        return;
    }

    formState.busy = true;
    form.submit.disabled = true;
    setFormError('');
    try {
        const saved = editing
            ? await updateAssistant(editing.id, fields)
            : await createAssistant(/** @type {{ full_name: string, email: string, password: string }} */ (fields));
        const index = state.items.findIndex((a) => a.id === saved.id);
        if (index >= 0) state.items[index] = saved;
        else state.items.push(saved);
        state.items.sort((a, b) => a.full_name.localeCompare(b.full_name, 'bg'));
        if (state.status !== 'ready') state.status = 'ready';
        formState.busy = false;
        closeForm();
        render();
        toast(editing
            ? (fields.password && Object.keys(fields).length === 1 ? t('ast_password_reset_done', 'Паролата е сменена.') : t('ast_saved', 'Промените са запазени.'))
            : tf('ast_created', 'Асистентът „{name}“ е създаден.', { name: saved.full_name }), { tone: 'success', duration: 2000 });
        if (!editing) {
            dom.list.querySelector(`[data-assistant-id="${saved.id}"] [data-action="edit"]`)?.focus({ preventScroll: true });
        }
    } catch (error) {
        const err = /** @type {any} */ (error);
        formState.busy = false;
        form.submit.disabled = false;
        if (err?.redirectingAuth || err?.status === 401) return;
        const code = err?.body?.code;
        if (code === 'email_taken') return invalid(form.email, t('ast_err_email_taken', 'Този имейл вече се използва от друг профил.'));
        if (code === 'invalid_email') return invalid(form.email, t('ast_err_email', 'Въведете валиден имейл.'));
        if (code === 'invalid_name') return invalid(form.name, t('ast_err_name', 'Въведете име и фамилия.'));
        if (code === 'weak_password') return invalid(form.password, t('ast_err_password', 'Паролата трябва да е поне 8 символа и да съдържа латинска буква и цифра.'));
        if (err?.status === 404) {
            setFormError(t('ast_err_gone', 'Този асистент вече не съществува.'));
            load({ force: true });
            return;
        }
        setFormError(t('ast_err_save', 'Неуспешно запазване. Опитайте отново.'));
    }
}

// ---------- delete ----------

function confirmDelete(item, opener) {
    openConfirmOverlay(
        tf('ast_delete_confirm', '„{name}“ няма да може да влиза и ще бъде премахнат от всички дисциплини. В историята на занятията името остава.', { name: item.full_name }),
        () => performDelete(item),
        () => opener?.focus({ preventScroll: true }),
        {
            title: t('ast_delete_title', 'Изтриване на асистент'),
            okText: t('ast_delete', 'Изтрий'),
            cancelText: t('arc_cancel', 'Отказ'),
        }
    );
}

async function performDelete(item) {
    state.deleting.add(item.id);
    render();
    try {
        await deleteAssistant(item.id);
        state.items = state.items.filter((a) => a.id !== item.id);
        toast(tf('ast_deleted', '„{name}“ е изтрит.', { name: item.full_name }), { tone: 'success', duration: 2000 });
    } catch (error) {
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        if (err?.status === 404) {
            state.items = state.items.filter((a) => a.id !== item.id);
        } else {
            toast(t('ast_delete_error', 'Неуспешно изтриване. Опитайте отново.'), { tone: 'error', duration: 2600 });
        }
    } finally {
        state.deleting.delete(item.id);
        render();
        dom.title?.focus({ preventScroll: true });
    }
}
