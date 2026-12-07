// Fallback: the module renders the profile before "load". If it failed to load,
// replace the placeholders with an error and a Retry action.
window.addEventListener('load', function () {
    setTimeout(function () {
        var region = document.getElementById('profileRegion');
        if (!region || region.getAttribute('aria-busy') !== 'true') return;
        var bg = (document.documentElement.lang || 'bg') === 'bg';
        region.removeAttribute('aria-busy');
        document.getElementById('profileLoadingStatus').textContent = '';
        region.querySelectorAll('[data-role="skeleton"]').forEach(function (s) { s.parentNode.textContent = '—'; });
        var box = document.getElementById('profileError');
        box.className = 'sp-state';
        box.setAttribute('role', 'alert');
        box.replaceChildren();
        var p = document.createElement('p');
        p.textContent = bg ? 'Профилът не можа да се зареди.' : 'Your profile could not be loaded.';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'sp-button';
        retry.textContent = bg ? 'Опитай отново' : 'Try again';
        retry.addEventListener('click', function () { location.reload(); });
        box.appendChild(p);
        box.appendChild(retry);
        box.hidden = false;
    }, 0);
});
