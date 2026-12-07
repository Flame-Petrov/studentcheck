// Runs right after the sidebar nav is parsed: mark the active item before first
// paint when the page was opened on another view than Disciplines.
(function () {
    var view = document.documentElement.getAttribute('data-view');
    if (!view || view === 'classes') return;
    document.querySelector('[data-role="nav-item"][data-view="classes"]').removeAttribute('aria-current');
    document.querySelector('[data-role="nav-item"][data-view="' + view + '"]').setAttribute('aria-current', 'page');
})();
