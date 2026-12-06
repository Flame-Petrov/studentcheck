// Pick the teacher view from the URL hash before first paint (no flash of the wrong view).
(function () {
    var h = location.hash;
    var view = h === '#payments' ? 'payments' : (h.indexOf('#statistics') === 0 ? 'statistics' : (h === '#chat' ? 'chat' : 'classes'));
    document.documentElement.setAttribute('data-view', view);
    if (view === 'payments') document.title = 'Плащания · StudentCheck';
    if (view === 'statistics') document.title = 'Статистика · StudentCheck';
    if (h.indexOf('#statistics/student/') === 0 || h.indexOf('#statistics/class/') === 0) document.documentElement.setAttribute('data-stats-detail', '');
    if (view === 'chat') document.title = 'Чат · StudentCheck';
    if (h === '#archive') document.documentElement.setAttribute('data-classes-archive', '');
})();
