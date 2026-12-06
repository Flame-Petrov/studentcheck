// Pick the student view from the URL hash before first paint.
(function () {
    var h = location.hash || '';
    var view = h === '#profile' ? 'profile' : (h.indexOf('#courses') === 0 ? 'courses' : 'qr');
    document.documentElement.setAttribute('data-sp-boot', view);
})();
