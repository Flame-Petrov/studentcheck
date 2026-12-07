// Runs right after the student header is parsed, before the page module:
// show the saved language in the corner switch and mark the requested tab.
(function () {
    try {
        document.querySelector('#languageCornerDisplay [data-role="language-corner-text"]').textContent =
            (localStorage.getItem('language') || 'en').toUpperCase();
    } catch (e) { /* storage blocked: shared.js fills it in later */ }

    var view = document.documentElement.getAttribute('data-sp-boot') || 'qr';
    document.querySelectorAll('[data-role="tab"][data-route="' + view + '"]').forEach(function (tab) {
        tab.setAttribute('aria-current', 'page');
    });
})();
