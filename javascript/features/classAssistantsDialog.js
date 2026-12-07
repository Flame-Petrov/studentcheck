/**
 * "Управление на асистенти" of one class (teacher only). Markup:
 * #classAssistantsOverlay in teacherHomepage.html, styles: css/assistants.css.
 *
 *   openClassAssistantsDialog({ id, name }, { onBack, opener })
 *
 * Top: the assistants already in the class (Премахни). Below: a search over
 * the teacher's own assistants, run on the server like the student search
 * (name, email or a class they are assigned to); those already in the class
 * are left out (Добави). Every async result is checked against the dialog
 * session it was started for, so a late response never lands in a closed
 * dialog or in another class.
 */

import { fetchAssistants, fetchClassAssistants, assignAssistant, unassignAssistant } from '../api/assistantApi.js';
import { showOverlay, hideOverlay, isOverlayVisible } from '../ui/overlays.js';
import { showLoadError } from '../ui/skeleton.js';
import { toast } from '../ui/toast.js';
import { markAssistantsChanged } from './assistantsView.js';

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

const SEARCH_DEBOUNCE_MS = 250;

let dom = null;
let session = 0;
const state = {
    /** @type {{ id: string, name: string } | null} */
    discipline: null,
    /** @type {Array<{ id: number, full_name: string, email: string | null }>} */
    assigned: [],
    assignedStatus: 'idle',     // idle | loading | ready | error
    /** @type {import('../api/assistantApi.js').Assistant[]} */
    results: [],
    resultsStatus: 'idle',
    /** total assistants of the teacher (from an empty search), -1 = unknown */
    total: -1,
    /** @type {Set<number>} */
    busy: new Set(),
    /** @type {AbortController | null} */
    searchAbort: null,
    /** @type {ReturnType<typeof setTimeout> | null} */
    searchTimer: null,
    /** @type {(() => void) | null} */
    onBack: null,
    /** @type {HTMLElement | null} */
    opener: null,
};

function bind() {
    if (dom) return dom;
    dom = {
        overlay: document.getElementById('classAssistantsOverlay'),
        panel: document.querySelector('#classAssistantsOverlay [data-role="dialog-panel"]'),
        className: document.getElementById('classAssistantsClassName'),
        close: document.getElementById('classAssistantsClose'),
        back: document.getElementById('classAssistantsBack'),
        assigned: document.getElementById('classAssistantsAssigned'),
        assignedEmpty: document.getElementById('classAssistantsAssignedEmpty'),
        search: /** @type {HTMLInputElement | null} */ (document.getElementById('classAssistantsSearch')),
        results: document.getElementById('classAssistantsResults'),
        resultsEmpty: document.getElementById('classAssistantsResultsEmpty'),
        live: document.getElementById('classAssistantsLive'),
        error: document.getElementById('classAssistantsError'),
    };
    if (!dom.overlay) return dom;

    dom.close?.addEventListener('click', () => closeClassAssistantsDialog());
    dom.back?.addEventListener('click', () => {
        const back = state.onBack;
        closeClassAssistantsDialog({ restoreFocus: false });
        if (typeof back === 'function') back();
    });
    dom.overlay.addEventListener('click', (e) => {
        if (e.target === dom.overlay) closeClassAssistantsDialog();
    });
    dom.overlay.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        // First Escape clears a typed search, the next one closes
        if (document.activeElement === dom.search && dom.search.value) {
            dom.search.value = '';
            scheduleSearch(0);
            return;
        }
        closeClassAssistantsDialog();
    });
    dom.search?.addEventListener('input', () => scheduleSearch(SEARCH_DEBOUNCE_MS));
    dom.overlay.addEventListener('click', (e) => {
        const target = /** @type {HTMLElement} */ (e.target);
        const button = /** @type {HTMLButtonElement | null} */ (target.closest('button[data-action]'));
        if (!button || !dom.panel.contains(button)) return;
        const id = Number(button.dataset.assistantId);
        if (button.dataset.action === 'add') add(id);
        else if (button.dataset.action === 'remove') remove(id);
        else if (button.dataset.action === 'go-assistants') {
            closeClassAssistantsDialog({ restoreFocus: false });
            document.dispatchEvent(new CustomEvent('app:navigate', { detail: { view: 'assistants' } }));
        }
    });
    document.addEventListener('app:languagechange', () => {
        if (isOverlayVisible(dom.overlay)) render();
    });
    return dom;
}

function setError(message) {
    if (!dom.error) return;
    dom.error.textContent = message || '';
    dom.error.hidden = !message;
}

function announce(message) {
    if (!dom.live) return;
    dom.live.textContent = '';
    if (message) requestAnimationFrame(() => { dom.live.textContent = message; });
}

// ---------- rendering ----------

function skeletonRows(count) {
    return Array.from({ length: count }, () => {
        const li = el('li', 'cad-row cad-row--skel');
        li.setAttribute('aria-hidden', 'true');
        const main = el('div', 'cad-row-main');
        const line = el('span', 'sk sk-line');
        line.setAttribute('data-role', 'skeleton-line');
        const sub = el('span', 'sk sk-line sk-line--sub');
        sub.setAttribute('data-role', 'skeleton-line');
        main.append(line, sub);
        li.append(main);
        return li;
    });
}

function rowNode(a, action) {
    const li = el('li', 'cad-row');
    const main = el('div', 'cad-row-main');
    main.append(el('p', 'cad-row-name', a.full_name));
    const subParts = [a.email || ''];
    if (action === 'add' && Array.isArray(a.classes) && a.classes.length) {
        subParts.push(a.classes.map((c) => c.name).join(', '));
    }
    main.append(el('p', 'cad-row-sub', subParts.filter(Boolean).join(' · ')));
    const button = el('button', `cad-row-btn cad-row-btn--${action}`,
        action === 'add' ? t('cad_add_btn', 'Добави') : t('cad_remove_btn', 'Премахни'));
    button.type = 'button';
    button.dataset.action = action;
    button.dataset.assistantId = String(a.id);
    button.setAttribute('aria-label', `${action === 'add' ? t('cad_add_btn', 'Добави') : t('cad_remove_btn', 'Премахни')}: ${a.full_name}`);
    if (state.busy.has(a.id)) {
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
    }
    li.append(main, button);
    return li;
}

function render() {
    if (!dom?.assigned) return;
    // Keep keyboard focus on the same assistant's button
    const active = /** @type {HTMLElement | null} */ (document.activeElement);
    const focusId = active?.dataset?.assistantId;

    if (state.assignedStatus === 'ready') {
        dom.assigned.replaceChildren(...state.assigned.map((a) => rowNode(a, 'remove')));
        dom.assigned.setAttribute('aria-busy', 'false');
        dom.assignedEmpty.hidden = state.assigned.length > 0;
    } else if (state.assignedStatus === 'loading') {
        dom.assigned.replaceChildren(...skeletonRows(2));
        dom.assigned.setAttribute('aria-busy', 'true');
        dom.assignedEmpty.hidden = true;
    } else if (state.assignedStatus === 'error') {
        const li = el('li', 'cad-row');
        showLoadError(li, t('cad_assigned_error', 'Асистентите на дисциплината не можаха да се заредят.'), () => loadAssigned());
        dom.assigned.replaceChildren(li);
        dom.assigned.setAttribute('aria-busy', 'false');
        dom.assignedEmpty.hidden = true;
    }

    const assignedIds = new Set(state.assigned.map((a) => a.id));
    const candidates = state.results.filter((a) => !assignedIds.has(a.id));
    dom.resultsEmpty.replaceChildren();
    if (state.resultsStatus === 'ready' && state.assignedStatus === 'ready') {
        dom.results.replaceChildren(...candidates.map((a) => rowNode(a, 'add')));
        dom.results.setAttribute('aria-busy', 'false');
        dom.resultsEmpty.hidden = candidates.length > 0;
        if (!candidates.length) {
            const query = dom.search.value.trim();
            if (query) {
                dom.resultsEmpty.textContent = t('ast_no_match', 'Няма намерени асистенти.');
            } else if (state.total === 0) {
                dom.resultsEmpty.append(el('span', '', t('cad_no_assistants', 'Все още нямате асистенти.') + ' '));
                const link = el('button', 'cad-row-btn cad-row-btn--add', t('cad_create_first', 'Създай асистент'));
                link.type = 'button';
                link.dataset.action = 'go-assistants';
                const wrap = el('p', '');
                wrap.append(link);
                dom.resultsEmpty.append(wrap);
            } else {
                dom.resultsEmpty.textContent = t('cad_all_assigned', 'Всички ваши асистенти вече са в тази дисциплина.');
            }
        }
    } else if (state.resultsStatus === 'loading' || state.assignedStatus === 'loading') {
        // Keep the previous results while a new search runs (no flicker)
        if (!state.results.length) dom.results.replaceChildren(...skeletonRows(2));
        dom.results.setAttribute('aria-busy', 'true');
        dom.resultsEmpty.hidden = true;
    } else if (state.resultsStatus === 'error') {
        dom.results.replaceChildren();
        dom.resultsEmpty.hidden = false;
        showLoadError(dom.resultsEmpty, t('ast_load_error', 'Асистентите не можаха да се заредят.'), () => runSearch());
    }

    if (focusId) {
        dom.panel.querySelector(`button[data-assistant-id="${CSS.escape(focusId)}"]`)?.focus({ preventScroll: true });
    }
}

// ---------- data ----------

async function loadAssigned() {
    const token = session;
    state.assignedStatus = 'loading';
    render();
    try {
        const assigned = await fetchClassAssistants(state.discipline.id);
        if (token !== session) return;
        state.assigned = assigned;
        state.assignedStatus = 'ready';
    } catch (error) {
        if (token !== session) return;
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        state.assignedStatus = 'error';
    }
    render();
}

function scheduleSearch(delay) {
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => runSearch(), delay);
}

async function runSearch() {
    const token = session;
    const query = dom.search.value.trim();
    state.searchAbort?.abort();
    const controller = new AbortController();
    state.searchAbort = controller;
    state.resultsStatus = 'loading';
    render();
    try {
        const results = await fetchAssistants(query, { signal: controller.signal });
        if (token !== session || controller.signal.aborted) return;
        state.results = results;
        state.resultsStatus = 'ready';
        if (!query) state.total = results.length;
        if (query) announce(tf('ast_results_count', 'Намерени асистенти: {n}', { n: results.filter((a) => !state.assigned.some((x) => x.id === a.id)).length }));
    } catch (error) {
        const err = /** @type {any} */ (error);
        if (token !== session || err?.code === 'aborted') return;
        if (err?.redirectingAuth || err?.status === 401) return;
        state.resultsStatus = 'error';
    }
    render();
}

async function add(assistantId) {
    if (state.busy.has(assistantId)) return;
    const token = session;
    const assistant = state.results.find((a) => a.id === assistantId);
    state.busy.add(assistantId);
    setError('');
    render();
    try {
        await assignAssistant(state.discipline.id, assistantId);
        if (token !== session) return;
        if (assistant && !state.assigned.some((a) => a.id === assistantId)) {
            state.assigned = [...state.assigned, { id: assistant.id, full_name: assistant.full_name, email: assistant.email }]
                .sort((a, b) => a.full_name.localeCompare(b.full_name, 'bg'));
        }
        markAssistantsChanged();
        announce(tf('cad_added', '„{name}“ е добавен към дисциплината.', { name: assistant?.full_name || '' }));
        toast(tf('cad_added', '„{name}“ е добавен към дисциплината.', { name: assistant?.full_name || '' }), { tone: 'success', duration: 1800 });
    } catch (error) {
        if (token !== session) return;
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        setError(err?.status === 404
            ? t('ast_err_gone', 'Този асистент вече не съществува.')
            : t('cad_add_error', 'Неуспешно добавяне. Опитайте отново.'));
        if (err?.status === 404) runSearch();
    } finally {
        state.busy.delete(assistantId);
        if (token === session) {
            render();
            // Focus moves with the assistant: to its new Премахни button
            dom.assigned.querySelector(`button[data-assistant-id="${assistantId}"]`)?.focus({ preventScroll: true });
        }
    }
}

async function remove(assistantId) {
    if (state.busy.has(assistantId)) return;
    const token = session;
    const assistant = state.assigned.find((a) => a.id === assistantId);
    state.busy.add(assistantId);
    setError('');
    render();
    try {
        await unassignAssistant(state.discipline.id, assistantId);
        if (token !== session) return;
        state.assigned = state.assigned.filter((a) => a.id !== assistantId);
        markAssistantsChanged();
        announce(tf('cad_removed', '„{name}“ е премахнат от дисциплината.', { name: assistant?.full_name || '' }));
        toast(tf('cad_removed', '„{name}“ е премахнат от дисциплината.', { name: assistant?.full_name || '' }), { tone: 'success', duration: 1800 });
    } catch (error) {
        if (token !== session) return;
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        if (err?.status === 404) {
            state.assigned = state.assigned.filter((a) => a.id !== assistantId);
        } else {
            setError(t('cad_remove_error', 'Неуспешно премахване. Опитайте отново.'));
        }
    } finally {
        state.busy.delete(assistantId);
        if (token === session) {
            // The assistant's class list changed: search again so the row shows it
            runSearch();
            render();
            dom.search?.focus({ preventScroll: true });
        }
    }
}

// ---------- open / close ----------

/**
 * @param {{ id: string, name: string }} discipline
 * @param {{ onBack?: () => void, opener?: HTMLElement | null }} [opts]
 */
export function openClassAssistantsDialog(discipline, { onBack, opener } = {}) {
    bind();
    if (!dom.overlay || !discipline?.id) return;
    session += 1;
    state.discipline = { id: String(discipline.id), name: String(discipline.name || '') };
    state.onBack = onBack || null;
    state.opener = opener || null;
    state.assigned = [];
    state.results = [];
    state.total = -1;
    state.busy.clear();
    dom.className.textContent = state.discipline.name;
    dom.search.value = '';
    setError('');
    dom.resultsEmpty.hidden = true;
    dom.results.replaceChildren();
    showOverlay(dom.overlay);
    dom.panel.focus({ preventScroll: true });
    loadAssigned();
    runSearch();
}

export function closeClassAssistantsDialog({ restoreFocus = true } = {}) {
    if (!dom?.overlay) return;
    session += 1;
    clearTimeout(state.searchTimer);
    state.searchAbort?.abort();
    hideOverlay(dom.overlay);
    const target = state.opener;
    state.opener = null;
    state.onBack = null;
    if (restoreFocus && target && target.isConnected) target.focus({ preventScroll: true });
}

export function isClassAssistantsDialogOpen() {
    return Boolean(dom?.overlay && isOverlayVisible(dom.overlay));
}
