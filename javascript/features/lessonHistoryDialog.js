/**
 * "История на занятията" of one class: every lesson held, newest first, then
 * one lesson's students as they were recorded then. Teacher and assigned
 * assistants. Markup: #lessonHistoryOverlay in teacherHomepage.html, styles:
 * css/assistants.css.
 *
 *   openLessonHistoryDialog({ id, name }, { onBack, opener })
 *
 * List row: date, start–end, duration, who started it (name + Преподавател /
 * Асистент), present X of Y. Details: the same header plus each student
 * (name, faculty number, Присъства / Отсъства, scan time). One dialog, two
 * views switched in place (data-view on the panel). Back / Escape in the
 * details return to the list; in the list they return to the class menu
 * (Назад) or close (Escape, ×).
 */

import { fetchClassLessons, fetchLessonDetail } from '../api/assistantApi.js';
import { showOverlay, hideOverlay, isOverlayVisible } from '../ui/overlays.js';
import { showLoadError } from '../ui/skeleton.js';
import { formatDate } from '../utils/format.js';

/** @typedef {import('../api/assistantApi.js').LessonSummary} LessonSummary */
/** @typedef {import('../api/assistantApi.js').LessonRecord} LessonRecord */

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

const locale = () => (window.i18n?.getLanguage?.() === 'en' ? 'en-GB' : 'bg-BG');
const day = (iso) => formatDate(new Date(iso), locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
const time = (iso) => formatDate(new Date(iso), locale(), { hour: '2-digit', minute: '2-digit' });

/** "1 ч 32 мин" / "1 h 32 min"; null without an end */
function duration(lesson) {
    if (!lesson.started_at || !lesson.ended_at) return null;
    const minutes = Math.round((new Date(lesson.ended_at).getTime() - new Date(lesson.started_at).getTime()) / 60000);
    if (minutes < 1) return t('lhd_under_minute', 'под 1 мин');
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const hours = h ? tf('lhd_hours', '{n} ч', { n: h }) : '';
    const mins = m ? tf('lhd_minutes', '{n} мин', { n: m }) : '';
    return [hours, mins].filter(Boolean).join(' ');
}

/** "07.12.2026 · 10:00–11:32" */
function whenText(lesson) {
    if (!lesson.started_at) return t('lhd_no_date', 'Без дата (пренесено занятие)');
    const span = lesson.ended_at && lesson.ended_at !== lesson.started_at
        ? `${time(lesson.started_at)}–${time(lesson.ended_at)}`
        : time(lesson.started_at);
    return `${day(lesson.started_at)} · ${span}`;
}

function roleLabel(starter) {
    if (!starter) return '';
    if (starter.role === 'assistant') {
        return starter.deleted ? t('lhd_role_assistant_deleted', 'Асистент (изтрит)') : t('lhd_role_assistant', 'Асистент');
    }
    return t('lhd_role_teacher', 'Преподавател');
}

const countText = (lesson) => tf('lhd_present_of', '{x} от {y}', { x: lesson.present_count, y: lesson.total_count });

let dom = null;
let session = 0;
const state = {
    /** @type {{ id: string, name: string } | null} */
    discipline: null,
    /** @type {LessonSummary[]} */
    lessons: [],
    listStatus: 'idle',          // idle | loading | ready | error
    /** @type {number | null} */
    detailId: null,
    /** @type {{ lesson: LessonSummary, records: LessonRecord[] } | null} */
    detail: null,
    detailStatus: 'idle',
    /** @type {(() => void) | null} */
    onBack: null,
    /** @type {HTMLElement | null} */
    opener: null,
};

function bind() {
    if (dom) return dom;
    dom = {
        overlay: document.getElementById('lessonHistoryOverlay'),
        panel: /** @type {HTMLElement | null} */ (document.querySelector('#lessonHistoryOverlay [data-role="dialog-panel"]')),
        title: document.getElementById('lessonHistoryTitle'),
        className: document.getElementById('lessonHistoryClassName'),
        close: document.getElementById('lessonHistoryClose'),
        back: document.getElementById('lessonHistoryBack'),
        scroll: document.getElementById('lessonHistoryScroll'),
        list: document.getElementById('lessonHistoryList'),
        listState: document.getElementById('lessonHistoryState'),
        detailTitle: document.getElementById('lessonDetailTitle'),
        facts: document.getElementById('lessonDetailFacts'),
        table: document.getElementById('lessonDetailTable'),
        rows: document.getElementById('lessonDetailRows'),
        detailState: document.getElementById('lessonDetailState'),
    };
    if (!dom.overlay) return dom;

    dom.close?.addEventListener('click', () => closeLessonHistoryDialog());
    dom.back?.addEventListener('click', () => goBack());
    dom.overlay.addEventListener('click', (e) => {
        if (e.target === dom.overlay) closeLessonHistoryDialog();
    });
    dom.overlay.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (dom.panel.dataset.view === 'detail') showList({ focusLesson: state.detailId });
        else closeLessonHistoryDialog();
    });
    dom.list?.addEventListener('click', (e) => {
        const target = /** @type {HTMLElement} */ (e.target);
        const button = target.closest('button[data-lesson-id]');
        if (button && dom.list.contains(button)) showDetail(Number(button.getAttribute('data-lesson-id')));
    });
    document.addEventListener('app:languagechange', () => {
        if (!isOverlayVisible(dom.overlay)) return;
        syncTitle();
        renderList();
        renderDetail();
    });
    return dom;
}

function syncTitle() {
    dom.title.textContent = t('lesson_history', 'История на занятията');
    dom.back.textContent = t('back', 'Назад');
}

// ---------- list ----------

function skeletonItems(count) {
    return Array.from({ length: count }, () => {
        const li = el('li', 'lhd-item lhd-item--skel');
        li.setAttribute('aria-hidden', 'true');
        const row = el('div', 'lhd-open');
        const main = el('div', 'lhd-open-main');
        const line = el('span', 'sk sk-line');
        line.setAttribute('data-role', 'skeleton-line');
        const sub = el('span', 'sk sk-line sk-line--sub');
        sub.setAttribute('data-role', 'skeleton-line');
        main.append(line, sub);
        row.append(main);
        li.append(row);
        return li;
    });
}

function starterNodes(starter) {
    const nodes = [];
    nodes.push(document.createTextNode(`${t('lhd_started_by', 'Започнато от')}: ${starter ? starter.full_name : '—'}`));
    if (starter) {
        const badge = el('span', `lhd-role${starter.role === 'assistant' ? ' lhd-role--assistant' : ''}`, roleLabel(starter));
        nodes.push(badge);
    }
    return nodes;
}

function lessonItem(lesson) {
    const li = el('li', 'lhd-item');
    const button = el('button', 'lhd-open');
    button.type = 'button';
    button.dataset.lessonId = String(lesson.id);
    const main = el('span', 'lhd-open-main');
    const dur = duration(lesson);
    main.append(el('span', 'lhd-when', dur ? `${whenText(lesson)} (${dur})` : whenText(lesson)));
    const who = el('span', 'lhd-who');
    who.append(...starterNodes(lesson.started_by));
    main.append(who);
    const count = el('span', 'lhd-count', countText(lesson));
    count.title = t('lhd_present', 'Присъстващи');
    button.append(main, count);
    button.insertAdjacentHTML('beforeend', '<svg class="tp-icon lhd-chevron" aria-hidden="true"><use href="#tp-i-chevron-right"/></svg>');
    button.setAttribute('aria-label', [
        whenText(lesson),
        dur,
        `${t('lhd_started_by', 'Започнато от')}: ${lesson.started_by?.full_name || '—'}, ${roleLabel(lesson.started_by)}`,
        `${t('lhd_present', 'Присъстващи')}: ${countText(lesson)}`,
    ].filter(Boolean).join('. '));
    li.append(button);
    return li;
}

function renderList() {
    if (!dom?.list) return;
    dom.listState.replaceChildren();
    dom.listState.hidden = true;
    if (state.listStatus === 'loading') {
        dom.list.replaceChildren(...skeletonItems(4));
        dom.list.setAttribute('aria-busy', 'true');
        return;
    }
    dom.list.setAttribute('aria-busy', 'false');
    if (state.listStatus === 'error') {
        dom.list.replaceChildren();
        dom.listState.hidden = false;
        showLoadError(dom.listState, t('lhd_load_error', 'Историята не можа да се зареди.'), () => loadList());
        return;
    }
    dom.list.replaceChildren(...state.lessons.map(lessonItem));
    if (!state.lessons.length) {
        dom.listState.hidden = false;
        dom.listState.textContent = t('lhd_empty', 'Все още няма проведени занятия.');
    }
}

async function loadList() {
    const token = session;
    state.listStatus = 'loading';
    renderList();
    try {
        const lessons = await fetchClassLessons(state.discipline.id);
        if (token !== session) return;
        state.lessons = lessons;
        state.listStatus = 'ready';
    } catch (error) {
        if (token !== session) return;
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        state.listStatus = 'error';
    }
    renderList();
}

function showList({ focusLesson = null } = {}) {
    dom.panel.dataset.view = 'list';
    state.detailId = null;
    if (dom.scroll) dom.scroll.scrollTop = 0;
    const target = focusLesson != null
        ? dom.list.querySelector(`button[data-lesson-id="${focusLesson}"]`)
        : null;
    if (target) target.focus({ preventScroll: false });
    else dom.title.focus({ preventScroll: true });
}

// ---------- detail ----------

function factRow(label, valueNodes) {
    const wrap = document.createDocumentFragment();
    wrap.append(el('dt', '', label));
    const dd = el('dd', '');
    dd.append(...valueNodes);
    wrap.append(dd);
    return wrap;
}

function renderDetail() {
    if (!dom?.rows || state.detailId == null) return;
    const summary = state.detail?.lesson || state.lessons.find((l) => l.id === state.detailId) || null;
    dom.detailState.replaceChildren();
    dom.detailState.hidden = true;
    if (summary) {
        const dur = duration(summary);
        dom.detailTitle.textContent = whenText(summary);
        const facts = [
            factRow(t('lhd_started_by', 'Започнато от'), [
                document.createTextNode(summary.started_by?.full_name || '—'),
                ...(summary.started_by ? [el('span', `lhd-role${summary.started_by.role === 'assistant' ? ' lhd-role--assistant' : ''}`, roleLabel(summary.started_by))] : []),
            ]),
        ];
        if (dur) facts.push(factRow(t('lhd_duration', 'Продължителност'), [document.createTextNode(dur)]));
        facts.push(factRow(t('lhd_present', 'Присъстващи'), [document.createTextNode(countText(summary))]));
        dom.facts.replaceChildren(...facts);
    }

    if (state.detailStatus === 'loading') {
        dom.table.hidden = false;
        dom.rows.replaceChildren(...Array.from({ length: 5 }, () => {
            const tr = el('tr', 'lhd-row');
            tr.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 4; i++) {
                const td = el('td', ['lhd-cell--name', 'lhd-cell--fn', 'lhd-cell--status', 'lhd-cell--time'][i]);
                td.append(el('span', 'sk sk-line'));
                tr.append(td);
            }
            return tr;
        }));
        dom.table.setAttribute('aria-busy', 'true');
        return;
    }
    dom.table.setAttribute('aria-busy', 'false');
    if (state.detailStatus === 'error') {
        dom.table.hidden = true;
        dom.detailState.hidden = false;
        showLoadError(dom.detailState, t('lhd_detail_error', 'Занятието не можа да се зареди.'), () => loadDetail(state.detailId));
        return;
    }
    const records = state.detail?.records || [];
    dom.table.hidden = records.length === 0;
    if (!records.length) {
        dom.detailState.hidden = false;
        dom.detailState.textContent = t('lhd_no_records', 'Няма записани студенти за това занятие.');
    }
    dom.rows.replaceChildren(...records.map((r) => {
        const tr = el('tr', 'lhd-row');
        const name = el('td', 'lhd-cell--name', r.full_name);
        name.append(el('span', 'lhd-fn-sub', r.faculty_number || ''));
        const fn = el('td', 'lhd-cell--fn', r.faculty_number || '—');
        const status = el('td', 'lhd-cell--status');
        status.append(el('span', `lhd-status lhd-status--${r.present ? 'present' : 'absent'}`,
            r.present ? t('lhd_status_present', 'Присъства') : t('lhd_status_absent', 'Отсъства')));
        const scanned = r.joined_at
            ? (r.left_at && r.left_at !== r.joined_at ? `${time(r.joined_at)} – ${time(r.left_at)}` : time(r.joined_at))
            : (r.left_at ? time(r.left_at) : '—');
        const when = el('td', 'lhd-cell--time', scanned);
        tr.append(name, fn, status, when);
        return tr;
    }));
}

async function loadDetail(lessonId) {
    const token = session;
    state.detailStatus = 'loading';
    state.detail = null;
    renderDetail();
    try {
        const detail = await fetchLessonDetail(state.discipline.id, lessonId);
        if (token !== session || state.detailId !== lessonId) return;
        state.detail = detail;
        state.detailStatus = 'ready';
    } catch (error) {
        if (token !== session || state.detailId !== lessonId) return;
        const err = /** @type {any} */ (error);
        if (err?.redirectingAuth || err?.status === 401) return;
        state.detailStatus = 'error';
    }
    renderDetail();
}

function showDetail(lessonId) {
    if (!Number.isFinite(lessonId)) return;
    state.detailId = lessonId;
    dom.panel.dataset.view = 'detail';
    if (dom.scroll) dom.scroll.scrollTop = 0;
    loadDetail(lessonId);
    dom.detailTitle.setAttribute('tabindex', '-1');
    dom.detailTitle.focus({ preventScroll: true });
}

// ---------- open / close ----------

function goBack() {
    if (dom.panel.dataset.view === 'detail') {
        showList({ focusLesson: state.detailId });
        return;
    }
    const back = state.onBack;
    closeLessonHistoryDialog({ restoreFocus: false });
    if (typeof back === 'function') back();
}

/**
 * @param {{ id: string, name: string }} discipline
 * @param {{ onBack?: () => void, opener?: HTMLElement | null }} [opts]
 */
export function openLessonHistoryDialog(discipline, { onBack, opener } = {}) {
    bind();
    if (!dom.overlay || !discipline?.id) return;
    session += 1;
    state.discipline = { id: String(discipline.id), name: String(discipline.name || '') };
    state.onBack = onBack || null;
    state.opener = opener || null;
    state.lessons = [];
    state.detail = null;
    state.detailId = null;
    dom.panel.dataset.view = 'list';
    dom.className.textContent = state.discipline.name;
    syncTitle();
    showOverlay(dom.overlay);
    dom.panel.focus({ preventScroll: true });
    loadList();
}

export function closeLessonHistoryDialog({ restoreFocus = true } = {}) {
    if (!dom?.overlay) return;
    session += 1;
    hideOverlay(dom.overlay);
    const target = state.opener;
    state.opener = null;
    state.onBack = null;
    if (restoreFocus && target && target.isConnected) target.focus({ preventScroll: true });
}

export function isLessonHistoryDialogOpen() {
    return Boolean(dom?.overlay && isOverlayVisible(dom.overlay));
}
