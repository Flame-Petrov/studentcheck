# Boot scripts

Tiny classic (non-module) scripts that must run at an exact point while the
HTML is parsed, before first paint: picking the initial view from the URL hash,
marking the current nav item. They used to be inline `<script>` blocks; they
live here so the Content-Security-Policy can forbid inline scripts
(`script-src 'self'`). Keep them small, dependency-free and synchronous.
