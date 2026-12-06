# Contributing to StudentCheck

This repository is the static frontend of StudentCheck: plain HTML, CSS and
native ES modules with no build step. The API lives in
[studentcheck-server](https://github.com/Flame-Petrov/studentcheck-server).
Read the [README](README.md) for what the app does and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organized.

## Prerequisites

- [Node.js](https://nodejs.org/) 22 or newer, for the development tools and
  `npm start`.
- Git.
- Optional: Python 3, if you prefer `python -m http.server 8000` as the static
  server. The site itself needs nothing but a static file server.

## Setup

```sh
git clone https://github.com/Flame-Petrov/studentcheck.git
cd studentcheck
npm ci
npx playwright install chromium   # browser for the end-to-end tests, once
```

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Serves the site on <http://localhost:8000>. |
| `npm run lint` | ESLint over the JavaScript (`npm run lint:fix` fixes what it can). |
| `npm run typecheck` | Type-checks the JavaScript with TypeScript (JSDoc types, no compilation). |
| `npm run vendor:verify` | Checks the vendored libraries against their pinned hashes. |
| `npm run preload` | Rewrites each page's `<link rel="modulepreload">` list from its import graph (`npm run preload:check` only verifies it). Run it after adding or removing an `import`. |
| `npm test` | Playwright end-to-end tests against a mock API; no real backend needed (`npm run test:ui` for the interactive runner). |
| `npm run check` | All of the above. Run it before opening a pull request. |
| `npm run test:visual` | Local screenshot comparison of every screen (not in CI: screenshots depend on the OS fonts). Run `npm run test:visual:update` on `main` first, then `npm run test:visual` on your branch, for any CSS or markup refactor. |

Open the site through the server, never with `file://`. The pages call the API
at the address in `javascript/config/api.js`; point it at a local
studentcheck-server only in your working copy and do not commit that change.

## Workflow

`main` deploys automatically to Render on every push, so `main` must always be
releasable.

1. Create a branch from `main` (for example `statistics-export-fix`).
2. Make the change, run `npm run check`, and test it in the browser.
3. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for any
   change users or maintainers will notice.
4. Open a pull request into `main` and fill in the template. Merge once it is
   reviewed and the checks pass.

### Commit messages

One imperative summary line, prefixed by the area it touches, as in the
existing history:

```text
Statistics: per-lesson page with who attended and who did not
QR scanner dialog: honest camera start, inline feedback, safe lifecycle
Repo: store all text files with LF line endings
```

Add a body after a blank line when the reason for the change is not obvious.

### Line endings and formatting

All text files use LF line endings, UTF-8 and a final newline; `.gitattributes`
and `.editorconfig` enforce this. Indent with 4 spaces. If your editor on
Windows converts files to CRLF, turn that off rather than committing the
conversion.

## Frontend and backend deploy order

The frontend and the API deploy separately, so a change that crosses both must
be released in an order that never leaves the live site broken:

- **The frontend needs a new or changed endpoint:** deploy studentcheck-server
  first, check it is live, then merge the frontend pull request.
- **The backend starts requiring something the frontend must send** (a new
  field, header or parameter): merge and deploy the frontend first, then
  deploy the backend change.

Keep the API accepting both the old and the new shape for as long as both
versions of the frontend may be in use. State in the pull request whether a
backend deploy is needed first.

## Translations

The interface is in Bulgarian and English. Every user-visible string, including
error messages, toasts, placeholders, `title` and `aria-label` text, goes through
the translation tables with both a Bulgarian and an English entry. Never
hard-code visible text in HTML or JavaScript without a translation key, and
check the change in both languages.

## Where things live

| Path | Contents |
| --- | --- |
| `*.html` | One page per entry point (login, registration, teacher, student, billing redirect). |
| `css/` | Stylesheets. |
| `javascript/config/` | API base URL and endpoint definitions. |
| `javascript/utils/` | Small helpers with no page dependencies. |
| `javascript/auth/` | Login state and tokens. |
| `javascript/storage/` | Browser storage wrappers. |
| `javascript/state/` | Shared application state. |
| `javascript/api/` | Requests to the API. |
| `javascript/data/` | Caching, stores and prefetching. |
| `javascript/ui/` | Shared UI building blocks (dialogs, toasts, skeletons). |
| `javascript/features/` | Scanner, attendance, classes, exports, statistics, billing, chat. |
| `javascript/vendor/` | Third-party libraries, pinned and documented in [javascript/vendor/README.md](javascript/vendor/README.md). Do not edit them; replace them with a new pinned version. |
| `tests/` | Playwright end-to-end tests and the mock API. |
| `docs/` | Architecture, handover, design notes and archived historical notes. |

## Security

Do not report vulnerabilities in public issues; see [SECURITY.md](SECURITY.md).
