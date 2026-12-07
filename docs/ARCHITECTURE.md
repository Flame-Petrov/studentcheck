# Architecture

StudentCheck's frontend is a static site: five HTML pages, plain CSS and
native ES modules, served as-is by Render (no bundler, no build step). The API
is the separate `studentcheck-server` repository.

```
Browser ──HTML/CSS/JS──▶ Render static site (this repo, auto-deploys main)
   │
   └──fetch (Bearer token)──▶ studentcheck-server (Express) ──▶ PostgreSQL
                                                         └────▶ Stripe, Gemini
```

## Pages

| Page | Entry module | What it is |
| --- | --- | --- |
| `index.html` | `javascript/index.js` | Login for teachers (e-mail) and students (faculty number) |
| `registration.html` | `javascript/registration.js` | Student registration wizard |
| `teacherHomepage.html` | `javascript/teacherHomepage.js` | The teacher app: Disciplines, Statistics, Payments, Chat views in one document (hash routes) |
| `studentHomepage.html` | `javascript/studentHomepage.js` | The student app: QR code, courses, profile (hash routes) |
| `billing.html` | — | Redirect to `teacherHomepage.html#payments` (old links, Stripe return URLs) |

Every page also loads `javascript/shared.js`, a classic script with the
translations (`window.i18n`), the language switch and the logout/session
helpers. Tiny pre-paint scripts (pick the view from the URL hash before the
first paint) live in `javascript/boot/`.

## Module layers

`javascript/` is split by responsibility. A module may import from its own
layer and the layers **below** it, never above — ESLint enforces this
(`no-restricted-imports` in `eslint.config.js`), so circular dependencies
between layers cannot creep in.

| Layer | Folder | Holds | May import |
| --- | --- | --- | --- |
| 1 | `config/` | API base URL and endpoints, vendored-library registry | — |
| 2 | `utils/` | Pure helpers, idle/prefetch helpers, the vendor loader | config |
| 3 | `storage/`, `auth/` | sessionStorage cache, scoped localStorage, cache invalidation; sign-in tokens | config, utils |
| 4 | `api/` | One function per endpoint, all through `api/http.js` | 1–3 |
| 5 | `state/` | In-memory app state of the teacher page | 1–3 |
| 6 | `data/` | Stores: cached, de-duplicated reads (stale-while-revalidate) over `api/` | 1–5 |
| 7 | `ui/` | DOM building blocks: dialogs, toasts, skeletons, the teacher shell | 1–6 |
| 8 | `features/` | One module per feature/view (scanner, export, statistics…) | everything below, and each other |
| 9 | `javascript/*.js` | Page entry points: wire features to the page | everything |

`javascript/types.js` holds the shared JSDoc types (Student, ClassItem,
AttendanceRecord…). It contains no code and is only referenced from JSDoc as
`import('../types.js').Student`.

### Types without a build

Modules opt into type-checking with `// @ts-check` on their first line;
`npm run typecheck` runs TypeScript over them using their JSDoc annotations
(`jsconfig.json`, strict mode). Layers 1–6 are fully checked. Add `// @ts-check`
to a ui/feature module when you work on it and fix what it reports.

## Talking to the API

All requests go through `javascript/api/http.js`:

- `apiFetch(path, init)` returns the `Response`; `apiJson(path, init)` returns
  the parsed body or throws an `ApiError` (`status`, `code`, `body`, `endpoint`).
- The bearer token is added automatically (`auth: 'teacher' | 'student' | false`).
- Requests time out after 60 s (a Render cold start can take most of that);
  GET/HEAD requests are retried on network errors and 502/503/504 with backoff.
- A 401 on an authenticated request dispatches `app:authexpired`; the page
  listens once, clears the session and returns to the login page.

The API runs on Render's free tier and sleeps when idle; `shared.js` pings
`/healthz` in the background to keep it warm while a page is open.

## Data and caching

| Where | What | Lifetime |
| --- | --- | --- |
| `storage/cache.js` | API responses (classes, statistics, billing, attendance summaries), keyed `sc.cache.v1\|<account>\|<resource>` | sessionStorage: until the tab closes or logout |
| `storage/local.js` | Rosters, the class id map, all students, unsaved scanner drafts, keyed `sc.local.v1\|<account>\|<resource>` | localStorage: until logout |
| `auth/authStore.js` | Teacher and student tokens | sessionStorage: until the tab closes or logout |
| `state/appState.js` | The teacher page's in-memory state | the page |

Rules:

- Every key is scoped to the signed-in account and versioned; nothing private
  is stored without an account. Bump the version in the prefix when a stored
  format changes.
- Reads are stale-while-revalidate: show the cached copy, refresh in the
  background (`revalidate()` shares in-flight requests and drops responses
  that a newer mutation made stale).
- A successful mutation updates or invalidates the affected cache entries
  (`storage/invalidation.js`, `data/classesStore.js`).
- Entries over ~1 MB are not stored, and a full storage never throws.
- Logout (`clearSessionData` in `shared.js`) wipes both storages except the
  language choice.

## Styles

Plain CSS, no preprocessor. `css/tokens.css` loads first on every page: it
declares the cascade layer order and holds every design token.

```css
@layer tokens, base, forms, pages, components, utilities, motion;
```

| Layer | Files |
|---|---|
| `tokens` | `tokens.css`: custom properties only (`--app-*`, `--tp-*`, `--sp-*`, `--sk-*`, `--form-*`, `--z-*`) |
| `base` | `shared.css`: element defaults, fonts, dialog reset, toasts |
| `forms` | `registration.css`: cards and form controls reused by several pages |
| `pages` | one per page: `index.css`, `teacherHomepage.css`, `teacherShell.css`, `studentHomepage.css` |
| `components` | dialogs and widgets: skeletons, billing, support chat, each dialog's file |
| `utilities` | reserved for single-purpose helpers (empty for now) |
| `motion` | the global button hover/press scaling (`shared.css`) |

A later layer wins whatever the selector's specificity, so a component never
needs `!important` or a longer selector to beat a page rule. Put a rule in the
layer of the thing it styles: a component variant used on one page (for example
the statistics skeleton) still lives in the component's file.

`!important` reverses the order: an `!important` in an earlier layer beats one
in a later layer. The remaining uses are deliberate: the small-screen scroll
lock and `[hidden]`/`dialog:not([open])` in `base`, reduced-motion overrides, and
the `transform: none !important` opt-outs from the hover scaling. The scaling
sits in the last layer (`motion`) so that its `!important` is the weakest one and
those opt-outs win.

### State lives in attributes, not inline styles

Scripts change what is shown through attributes and let CSS do the rest:

- show/hide: the `hidden` property. `[hidden] { display: none !important }`
  sits in the `utilities` layer, so it wins over any class's `display`; a rule
  that must show a `[hidden]` element on purpose (the boot-time view on a
  direct link) uses its own `!important` in an earlier layer.
- modes and states: `data-*` attributes and classes (`data-state`, `is-open`).
- scroll lock behind a modal: pure CSS, `body:has(dialog[open])` in
  `shared.css`; no script touches `body.style`.
- measured or data-driven geometry (bar fills, tooltip and popup positions,
  skeleton widths, the pending button's width): a custom property set with
  `style.setProperty('--fill', …)` and read by the stylesheet. Never assign
  `element.style.<property>` directly.

### Repeated markup: `<template>`

Markup a script stamps out more than once (skeleton cards and rows) is a
`<template>` in the page, cloned with `cloneTemplate(id)` from
`ui/template.js`; per-copy values (skeleton widths) go in through custom
properties. Rows that carry user data are built with `createElement` and
`textContent`, never by interpolating into HTML strings.

Menus stay hand-built ARIA menus (`ui/languageSelect.js`): the Popover API's
top layer would need CSS anchor positioning to sit under its button, which not
every supported browser has yet.

Stacking uses the `--z-*` scale in `tokens.css`; modals do not need it because
`<dialog>` uses the browser's top layer.

## Dialogs

Every modal is a native `<dialog>` opened with `showModal()` through
`ui/overlays.js` (`showOverlay`, `hideOverlay`, `isOverlayVisible`,
`openConfirmOverlay`). The browser provides the top layer (no z-index
stacking), the inert page behind the dialog and the dialog semantics.

The `<dialog>` element itself is the full-screen dimmed backdrop (styled by
`.overlay`), and the panel inside it holds the content — the same structure the
old `<div>` overlays had, so the CSS did not change. Escape is handled by the
feature that owns the dialog (it may step back or ask before discarding a
scan); `ui/overlays.js` suppresses the browser's own close request so Escape
never also closes the dialog underneath, and turns other close requests
(Android back gesture) into the same Escape handling.

## Internationalisation

All user-visible text exists in Bulgarian and English in the translation
tables in `shared.js`. Static markup uses `data-i18n="key"` /
`data-i18n-attr="attr:key"`; scripts use `window.i18n.t(key)`. Switching the
language updates `<html lang>` and fires `app:languagechange`, on which views
re-render. Dates and numbers are formatted with `Intl` through
`utils/format.js`, which reuses one formatter per locale and options.

## Security

- **Content-Security-Policy** (meta tag on every page): `script-src 'self'`,
  no inline scripts or `on*=` handlers; API, fonts and images are allow-listed.
  When the API address changes, update `connect-src` in all five pages.
- **No HTML from data:** user and server text is set with `textContent`;
  `innerHTML` only ever receives static markup and translation strings.
- **Tokens** live in sessionStorage only and are removed on logout and on a 401.
  (HttpOnly cookies were considered: frontend and API are on different
  `onrender.com` sites, so they would be third-party cookies, which Safari
  blocks. Revisit if both move to one custom domain.)
- **Third-party code** is self-hosted in `javascript/vendor/`, pinned by
  version and SRI hash (`config/vendor.js`, `npm run vendor:verify`), and
  loaded on demand: SheetJS when exporting, html5-qrcode when the scanner
  opens, kjua when the student QR view is shown.

## Loading performance

- Each page lists its whole module graph as `<link rel="modulepreload">`, so
  the browser fetches all modules in parallel. `npm run preload` regenerates
  the lists; CI fails if one is stale.
- Web fonts are linked with `preconnect` and `display=swap`; local fallback
  faces sized to the web fonts' metrics prevent layout shift when they arrive.
- Render serves every file with `Cache-Control: max-age=0` and an ETag behind
  Cloudflare (HTTP/2 and HTTP/3), so a deploy is picked up on the next load
  without cache-busting file names.

## Tests

`npm test` runs Playwright end-to-end tests (desktop and phone) against
`tests/support/mock-api.js`, an in-memory copy of the API's responses. A test
fails on any page error, console error, CSP violation or unmocked request.
`npm run test:visual` compares screenshots of every screen and dialog with a
local baseline — use it around CSS or markup refactors.
