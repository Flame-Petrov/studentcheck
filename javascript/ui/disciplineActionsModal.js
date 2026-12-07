/**
 * DisciplineActionsModal — the menu that opens when a discipline card is clicked.
 *
 *   const modal = createDisciplineActionsModal({
 *       root,                       // overlay element (moved to <body>, the portal)
 *       onManageStudents(d),        // d = { id, name }
 *       onStartScanner(d),
 *       onExportAttendance(d),      // opens the export dialog (the menu closes, like the other actions)
 *       onOptions(d),
 *       onManageAssistants(d),      // teacher only
 *       onLessonHistory(d),         // История на занятията
 *       assistant,                  // true: an assistant's menu (no Опции / assistants; "Студенти")
 *   });
 *   modal.open({ id, name }, { opener });   modal.close();   modal.isOpen();
 *
 * Accessibility: a native <dialog> opened with showModal() (the browser makes
 * the rest of the page inert), labelled by its title; focus moves in on open and
 * Tab wraps; Escape / close button / backdrop click dismiss and return focus to
 * the opener.
 *
 * Compatibility: keeps the ids other modules already use (#readyClassPopupOverlay,
 * #readyClassTitle, #manageStudentsBtn, #startScannerBtn,
 * #downloadAttendanceTableBtn, #classOptionsBtn, #closeReadyPopupBtn). Other
 * modules close it via ui/overlays.hideOverlay(); its `close` event resets the
 * state here without stealing focus.
 */

import { showOverlay, hideOverlay } from './overlays.js';
import { toast } from './toast.js';

const TRANSITION_MS = 180;

// teacherOnly: left out of an assistant's menu (the server refuses those actions too).
// assistantI18n / assistantLabel: the row's text in an assistant's menu.
const ALL_ACTIONS = [
    { key: 'manage', id: 'manageStudentsBtn', icon: 'tp-i-users', i18n: 'manage_students', label: 'Управление на студенти', chevron: true,
        assistantI18n: 'tp_students_readonly', assistantLabel: 'Студенти' },
    { key: 'assistants', id: 'manageAssistantsBtn', icon: 'tp-i-assistant', i18n: 'manage_assistants', label: 'Управление на асистенти', chevron: true, teacherOnly: true },
    { key: 'scanner', id: 'startScannerBtn', icon: 'tp-i-scan', i18n: 'start_scanner', label: 'Стартирай скенер', primary: true },
    { key: 'history', id: 'lessonHistoryBtn', icon: 'tp-i-history', i18n: 'lesson_history', label: 'История на занятията', chevron: true },
    // Opens the export dialog (javascript/features/export.js), which shows progress and the result
    { key: 'export', id: 'downloadAttendanceTableBtn', icon: 'tp-i-download', i18n: 'download_attendance_table', label: 'Изтегли таблица с присъствия' },
    { key: 'options', id: 'classOptionsBtn', icon: 'tp-i-settings', i18n: 'options', label: 'Опции', chevron: true, teacherOnly: true },
];

function t(key, fallback) {
    const value = window.i18n?.t?.(key);
    return value && value !== key ? value : fallback;
}

const icon = (id, cls) => `<svg class="tp-icon ${cls}" aria-hidden="true" focusable="false"><use href="#${id}"/></svg>`;

/** One full-width action row (reusable for any action list in the shell). */
export function actionRowHTML({ id, icon: iconId, label, primary = false, chevron = false, key }) {
    return `
        <li class="tp-action-item">
            <button type="button" class="tp-action${primary ? ' tp-action--primary' : ''}" id="${id}" data-action="${key}">
                <span class="tp-action-icon">
                    ${icon(iconId, 'tp-action-glyph')}
                    ${icon('tp-i-loader', 'tp-action-spinner')}
                </span>
                <span class="tp-action-label" data-role="action-label">${label}</span>
                ${key === 'scanner' ? `<span class="tp-action-dot" data-role="draft-dot" hidden aria-hidden="true"></span><span class="tp-visually-hidden tp-action-dot-text" data-role="draft-dot-text" hidden></span>` : ''}
                ${chevron ? icon('tp-i-chevron-right', 'tp-action-chevron') : ''}
            </button>
        </li>`;
}

export function createDisciplineActionsModal({
    root, onManageStudents, onStartScanner, onExportAttendance, onOptions, onManageAssistants, onLessonHistory,
    assistant = false, prepare = {},
} = {}) {
    if (!root) throw new Error('DisciplineActionsModal: root element is required');

    const handlers = {
        manage: onManageStudents, assistants: onManageAssistants, scanner: onStartScanner,
        history: onLessonHistory, export: onExportAttendance, options: onOptions,
    };
    const ACTIONS = ALL_ACTIONS
        .filter((a) => !(assistant && a.teacherOnly))
        .map((a) => (assistant && a.assistantI18n ? { ...a, i18n: a.assistantI18n, label: a.assistantLabel } : a));

    // Portal: a direct child of <body>, so no container clips it and the rest of
    // the page can be made inert while it is open.
    document.body.appendChild(root);
    root.classList.add('tp-modal-overlay');
    root.classList.remove('overlay');
    root.innerHTML = `
        <div class="tp-modal" data-role="dialog-panel" role="dialog" aria-modal="true" aria-labelledby="readyClassTitle" tabindex="-1">
            <!-- Outside the scroll area: always reachable, even with a long title on a short screen -->
            <button type="button" class="tp-modal-close" id="closeReadyPopupBtn" aria-label="Затвори">
                ${icon('tp-i-close', 'tp-modal-close-icon')}
            </button>
            <div class="tp-modal-scroll">
                <h2 class="tp-modal-title" id="readyClassTitle" data-dynamic-title="true"></h2>
                <ul class="tp-action-list" role="list">
                    ${ACTIONS.map(actionRowHTML).join('')}
                </ul>
                <p class="tp-modal-error" data-role="modal-error" role="alert" hidden></p>
                <p class="tp-visually-hidden tp-modal-live" data-role="modal-live" aria-live="polite"></p>
            </div>
        </div>`;

    const panel = root.querySelector('[data-role="dialog-panel"]');
    const titleEl = root.querySelector('#readyClassTitle');
    const closeBtn = root.querySelector('#closeReadyPopupBtn');
    const errorEl = root.querySelector('[data-role="modal-error"]');
    const liveEl = root.querySelector('[data-role="modal-live"]');
    const rows = Object.fromEntries(ACTIONS.map((a) => [a.key, root.querySelector(`#${a.id}`)]));

    const state = { open: false, discipline: null, opener: null, internalHide: false, hideTimer: null };
    const pending = new Set();

    // ----- helpers -----

    function focusables() {
        return Array.from(panel.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((node) => !node.hidden && node.offsetParent !== null);
    }

    function setError(message) {
        errorEl.textContent = message || '';
        errorEl.hidden = !message;
    }

    function announce(message) {
        liveEl.textContent = '';
        if (message) requestAnimationFrame(() => { liveEl.textContent = message; });
    }

    function setBusy(key, busy) {
        const row = rows[key];
        if (!row) return;
        row.classList.toggle('is-busy', busy);
        row.setAttribute('aria-busy', String(busy));
        if (busy) row.setAttribute('aria-disabled', 'true');
        else row.removeAttribute('aria-disabled');
    }

    function syncLabels() {
        ACTIONS.forEach((a) => {
            const label = rows[a.key]?.querySelector('[data-role="action-label"]');
            if (label) label.textContent = t(a.i18n, a.label);
        });
        closeBtn.setAttribute('aria-label', t('close', 'Затвори'));
        const dotText = rows.scanner?.querySelector('[data-role="draft-dot-text"]');
        if (dotText) dotText.textContent = t('tp_scanner_draft', 'има незапазено сканиране');
    }

    // ----- open / close -----

    function open(discipline, { opener } = {}) {
        if (!discipline) return;
        clearTimeout(state.hideTimer);
        state.discipline = { id: discipline.id != null ? String(discipline.id) : '', name: String(discipline.name || '') };
        if (opener) state.opener = opener;

        titleEl.textContent = state.discipline.name;
        titleEl.dataset.dynamicTitle = 'true';
        root.dataset.disciplineId = state.discipline.id;
        setError('');
        syncLabels();

        if (!state.open) {
            state.open = true;
            showOverlay(root);                       // showModal() (page behind is inert) + body scroll lock
            requestAnimationFrame(() => {
                root.classList.add('is-open');
                // Focus the dialog itself: announced by its heading, no stray focus
                // ring after a mouse click; Tab continues into the controls.
                panel.focus({ preventScroll: true });
            });
        }
    }

    /**
     * @param {object} [opts]
     * @param {boolean} [opts.restoreFocus=true] - focus the opener (dismissals) or not (navigation)
     * @param {boolean} [opts.immediate=false]   - skip the fade (another overlay is opening)
     */
    function close({ restoreFocus = true, immediate = false } = {}) {
        if (!state.open) return;
        state.open = false;
        root.classList.remove('is-open');

        const finish = () => {
            state.internalHide = true;
            hideOverlay(root);
            state.internalHide = false;
        };
        if (immediate) finish();
        else state.hideTimer = setTimeout(finish, TRANSITION_MS);

        const opener = state.opener;
        if (restoreFocus && opener && opener.isConnected) opener.focus({ preventScroll: true });
    }

    // Another module closed the dialog directly (scanner, manage students, delete…)
    root.addEventListener('close', () => {
        if (state.internalHide) return;
        if (state.open) {
            state.open = false;
            root.classList.remove('is-open');
        }
    });

    // ----- actions -----

    async function run(key) {
        if (!state.open || pending.has(key)) return;
        const action = ACTIONS.find((a) => a.key === key);
        const handler = handlers[key];
        const discipline = { ...state.discipline };
        setError('');

        if (typeof handler !== 'function') {
            setError(t('tp_action_unavailable', 'Тази функция все още не е налична.'));
            return;
        }

        if (action.async) {
            // Stays in the modal: spinner in the row, no duplicate runs, result announced.
            pending.add(key);
            setBusy(key, true);
            announce(t('tp_export_pending', 'Изтегляне на таблицата…'));
            try {
                await handler(discipline);
                announce(t('tp_export_success', 'Таблицата с присъствия е изтеглена.'));
                toast(t('tp_export_success', 'Таблицата с присъствия е изтеглена.'), { tone: 'success', duration: 1800 });
            } catch (error) {
                console.error(`[DisciplineActions] ${key} failed`, error);
                setError(t('tp_export_error', 'Неуспешно изтегляне на таблицата. Опитайте отново.'));
            } finally {
                pending.delete(key);
                setBusy(key, false);
            }
            return;
        }

        // Data the destination needs first (e.g. the roster for the scanner):
        // load it in the row, keep the dialog if it fails.
        if (typeof prepare[key] === 'function') {
            pending.add(key);
            setBusy(key, true);
            try {
                await prepare[key](discipline);
            } catch (error) {
                console.error(`[DisciplineActions] preparing ${key} failed`, error);
                setError(t('tp_action_error', 'Действието не може да бъде изпълнено. Опитайте отново.'));
                return;
            } finally {
                pending.delete(key);
                setBusy(key, false);
            }
            if (!state.open || state.discipline?.id !== discipline.id) return; // dismissed meanwhile
        }

        // Navigation: close as the destination opens. If it cannot open, come back.
        close({ restoreFocus: false, immediate: true });
        try {
            const result = handler(discipline);
            if (result && typeof result.then === 'function') {
                result.catch((error) => {
                    console.error(`[DisciplineActions] ${key} failed`, error);
                    toast(t('tp_action_error', 'Действието не може да бъде изпълнено. Опитайте отново.'), { tone: 'error', duration: 2600 });
                });
            }
        } catch (error) {
            console.error(`[DisciplineActions] ${key} failed`, error);
            open(discipline);
            setError(t('tp_action_error', 'Действието не може да бъде изпълнено. Опитайте отново.'));
        }
    }

    // ----- events -----

    root.addEventListener('click', (e) => {
        if (e.target === root) { close(); return; }          // backdrop
        const row = e.target.closest('[data-action]');
        if (row && panel.contains(row)) run(row.dataset.action);
    });
    closeBtn.addEventListener('click', () => close());

    // On document: a click on non-focusable panel content leaves focus on <body>
    document.addEventListener('keydown', (e) => {
        if (!state.open) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close();
            return;
        }
        if (e.key === 'Tab') {
            const list = focusables();
            if (!list.length) return;
            const first = list[0];
            const last = list[list.length - 1];
            const inside = panel.contains(document.activeElement) && document.activeElement !== panel;
            if (e.shiftKey && (document.activeElement === first || !inside)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
                e.preventDefault();
                first.focus();
            }
        }
    });

    document.addEventListener('app:languagechange', syncLabels);
    syncLabels();

    return {
        open,
        close,
        isOpen: () => state.open,
        getDiscipline: () => (state.discipline ? { ...state.discipline } : null),
        setTitle(name) {
            titleEl.textContent = name;
            if (state.discipline) state.discipline.name = name;
        },
        /** Red dot on "Стартирай скенер" while an unsaved scan draft exists. */
        setScannerDraft(hasDraft) {
            rows.scanner?.querySelectorAll('[data-role="draft-dot"], [data-role="draft-dot-text"]').forEach((n) => { n.hidden = !hasDraft; });
        },
    };
}
