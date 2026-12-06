# Security policy

## Reporting a vulnerability

Please report security problems privately. **Do not open a public issue or
pull request** for them.

- Preferred: use GitHub's private vulnerability reporting on this repository
  (**Security** tab, then **Report a vulnerability**).
- Otherwise, contact the repository owner,
  [Flame-Petrov](https://github.com/Flame-Petrov), directly and ask for a
  private channel.

Include what is affected (page, feature or endpoint), steps to reproduce, and
the impact you expect. Do not access, change or download other people's data
while testing, and do not test against the live service with real accounts.
You will get an answer as soon as possible; please give a reasonable time to
fix the problem before disclosing it.

Problems in the API belong to
[studentcheck-server](https://github.com/Flame-Petrov/studentcheck-server),
but reporting them here privately is fine too.

## Supported versions

Only the current `main` branch, which is what the live site runs, receives
security fixes.

## Frontend security measures

- **Content Security Policy:** every page sets a `Content-Security-Policy`
  meta tag that limits where scripts, styles, images and API requests may come
  from.
- **Tokens:** the bearer token is kept in `sessionStorage`, so it does not
  outlive the browser tab, and it is cleared on log-out and whenever the API
  answers `401 Unauthorized`.
- **No HTML injection:** user-supplied data (names, class names, chat
  messages and so on) is written with `textContent` or DOM APIs, never through
  `innerHTML`.
- **Pinned third-party code:** libraries are vendored in `javascript/vendor/`
  at fixed versions and loaded with Subresource Integrity (SRI) hashes; see
  [javascript/vendor/README.md](javascript/vendor/README.md).

Known limitations, such as the static student QR payload, are listed in
section 8 of [docs/HANDOVER.md](docs/HANDOVER.md).
