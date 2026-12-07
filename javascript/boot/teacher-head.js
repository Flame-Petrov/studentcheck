// Pick the teacher view from the URL hash before first paint (no flash of the wrong view).
// Also mark an assistant (Асистент) account, so teacher-only controls never paint
// for them (css/assistants.css hides [data-teacher-only] / shows [data-assistant-only]).
(function () {
    var assistant = false;
    try { assistant = sessionStorage.getItem('auth.teacher.role') === 'assistant'; } catch (_) {}
    document.documentElement.setAttribute('data-account-role', assistant ? 'assistant' : 'teacher');
    var h = location.hash;
    var view = h === '#payments' ? 'payments' : (h.indexOf('#statistics') === 0 ? 'statistics' : (h === '#chat' ? 'chat' : (h === '#assistants' ? 'assistants' : (h === '#profile' ? 'profile' : 'classes'))));
    // Pages of the other role open the class list instead
    if (assistant && (view === 'payments' || view === 'assistants')) view = 'classes';
    if (!assistant && view === 'profile') view = 'classes';
    document.documentElement.setAttribute('data-view', view);
    if (view === 'payments') document.title = 'Плащания · StudentCheck';
    if (view === 'statistics') document.title = 'Статистика · StudentCheck';
    if (h.indexOf('#statistics/student/') === 0 || h.indexOf('#statistics/class/') === 0) document.documentElement.setAttribute('data-stats-detail', '');
    if (view === 'chat') document.title = 'Чат · StudentCheck';
    if (view === 'assistants') document.title = 'Асистенти · StudentCheck';
    if (view === 'profile') document.title = 'Профил · StudentCheck';
    if (h === '#archive' && !assistant) document.documentElement.setAttribute('data-classes-archive', '');
})();
