# Changelog

All notable user-facing changes to the StudentCheck frontend are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The site is deployed continuously from `main` and has no version numbers, so
past entries are grouped by month, newest first.

Add a line under **Unreleased** in every pull request that changes something
users or maintainers will notice.

## [Unreleased]

### Security

- Content-Security-Policy on every page (`script-src 'self'`): the inline
  scripts and `onclick` handlers moved into `javascript/boot/` and listeners.
- Third-party libraries load only from the pinned copies in `javascript/vendor/`,
  checked by Subresource Integrity hash; the SheetJS CDN fallbacks are gone.
- All API calls go through `javascript/api/http.js`: timeout, retry with backoff
  while Render wakes up, one error shape, and a rejected token signs the user out.

### Performance

- Web fonts are linked with preconnect instead of a render-blocking CSS `@import`;
  the teacher page no longer downloads Noto Sans, and metric-matched local
  fallbacks keep text from shifting when the web font arrives.
- Every page preloads its whole module graph (`scripts/modulepreload.js`).
- The student QR library (kjua) loads only when the QR view is shown.

### Fixed

- Eight Bulgarian translation keys were defined twice; the duplicates are gone
  (the texts shown do not change).

### Changed

- All modals are native `<dialog>` elements (top layer, inert page behind,
  dialog semantics); Escape now also cancels the confirmation dialog.
- Data kept on the device (rosters, class map, all students, unsaved scans) is
  scoped to the signed-in account and versioned; older data moves over once.
- JavaScript finds elements through `data-role` / `data-action` attributes,
  never through CSS classes.
- Module layers are enforced by ESLint and documented in `docs/ARCHITECTURE.md`;
  the core modules are type-checked through JSDoc.
- Dates are formatted with reused `Intl` formatters.
- Scripts no longer write inline styles: elements are shown and hidden with the
  `hidden` attribute, the page scroll lock behind dialogs is CSS, and sizes and
  positions go through custom properties.
- Skeleton cards and rows are cloned from `<template>` elements instead of HTML
  strings in scripts.
- Stylesheets use cascade layers (`css/tokens.css` sets the order and holds all
  design tokens, including a `--z-*` stacking scale).
- Line endings normalized to LF (`.gitattributes`).
- Removed about 60 unused imports and dead helper functions.

### Added

- npm scripts with ESLint, JSDoc type-checking, Playwright end-to-end tests
  against a mock API, and a GitHub Actions workflow running them.
- CONTRIBUTING, SECURITY, issue and pull-request templates, CODEOWNERS.

## 2026-12

### Added

- Classes have a required type (lecture, seminar or laboratory), chosen when
  the class is created and editable in the class options.
- Statistics: attendance counts per student on the class page.
- Software handover document (`docs/HANDOVER.md`).

### Changed

- Statistics: class student rows animate in as they are scrolled to; the class
  table stacks its rows on small phones; rows grow on hover.
- Confirmation dialogs follow the page language; clicking the backdrop cancels
  reliably.
- Teacher shell: styled log-out button.

### Fixed

- Statistics pages scroll again on phones.
- "New class" opens only once per click.

## 2026-11

### Added

- Teacher sidebar "Статистика" (Statistics) view: per-discipline pages,
  per-lesson pages (who attended and who did not) and a per-student view
  ("По студенти") with trends, absence streaks, lateness and time in class.
- Archive instead of delete for classes, with an "Архив" page.
- Support chat as an in-page "Чат" view instead of a popup.
- README with screenshots of every main screen.
- Hover animation on every clickable element.

### Changed

- Attendance export: one dialog with preparing / started / failed states.
- Student details and attendance history merged into one dialog with skeleton
  loading.
- "Управление на студенти", "Добави студенти" and "Опции на дисциплината"
  dialogs open instantly with a static shell and skeleton rows, load
  independently and reuse cached lists.
- QR scanner dialog: honest camera start, inline feedback and a safe
  open/close lifecycle.
- Login: shorter placeholder so it fits on phones.

### Fixed

- Student page no longer retries endlessly; registration hands off to login.

## 2026-10

### Added

- Redesigned student page: QR code, courses with lesson history, and profile.
- Redesigned teacher "Дисциплини" (Disciplines) page in a responsive shell
  shared by all teacher views, with a discipline actions menu on each card.

### Changed

- Smoother loading: static skeletons, cached data shown immediately and
  refreshed in the background.
- One central toast and UI layer shared by all pages.
- Attendance is saved only through `/attendance/finish`; classes are fetched
  with one request.
- QR libraries are self-hosted instead of loaded from a CDN.

### Fixed

- Authentication, session and attendance bugs.
- Student page navigation no longer jumps when switching QR / Courses.

## 2026-05

### Added

- Search and filters in the "Manage students" dialog.

### Changed

- Restyled filter buttons and close buttons in dialogs.

## 2026-04

### Added

- AI support chat for teachers (Google Gemini via the API), with translated
  error messages.
- Billing popup and billing page.

### Changed

- Reworked login page: one shared login for teachers and students; the
  separate student and teacher login pages were removed.
- Smoother button, language selector and chat animations.

### Fixed

- Duplicate element IDs and API endpoint paths.
- Support chat: a backend 500 error caused by the Gemini SDK rejecting the
  `systemInstruction` payload was diagnosed; the fix belongs to
  studentcheck-server.

## 2026-03

### Added

- Discard button in the scanner and a draft that is discarded when the scanner
  closes.
- Attendance export includes the class name, with dates and times in separate
  columns.

### Changed

- Attendance is saved in one transactional request.
- Students sign in with a numeric faculty number only.
- The side menu sends each role to its own home page.
- Mobile and iOS layout improvements.

### Fixed

- Attendance counts that did not match, scanned students that were not saved,
  and faculty numbers shown as internal IDs.
- Teacher login error message and missing translations.

## 2026-02

### Added

- Sliding side menu with the logo, language, billing and log-out buttons.
- Unsaved attendance is kept when the scanner closes, with a reminder popup
  and a dot on classes that have unsaved attendance.
- More student groups.

### Changed

- New app font and wider, rounder class buttons.
- Redesigned class options dialog.

### Fixed

- Scanner finish errors and lost attendance.
- Registration with encrypted profile fields.

## 2026-01

### Added

- Bulgarian / English language selector with flag icons; translations of the
  whole interface, including dates, faculties and specializations.
- Stripe billing.
- Class renaming (up to 50 characters) and class deletion with confirmation.
- Student search filters (faculty, specialization, group) in every student
  list.
- Attendance table download as an Excel (.xlsx) file.
- Automatic login after registration.

### Changed

- New JavaScript module architecture.
- Registration checks e-mail availability and faculty number length and
  highlights the field with the error.
- Lighter login and home pages without container backgrounds.

### Fixed

- Student list for classes with no students, timestamps, and classes marked as
  not ready after a page refresh.
- Scanner close and finish buttons.
- Student page layout on phones.

## 2025-12

### Added

- Student "Classes" view with class details, attended and total lesson counts
  loaded from the database.
- Student search filters in the class creation wizard and student dialogs.

### Changed

- Rebuilt registration form.
- Dialogs moved from generated markup into the HTML pages.

## 2025-11

### Added

- Student QR code on the student home page.
- Teacher classes: create a class, add students to it, manage its students.
- QR scanner with camera access and an attendance list.
- Student registration with group selection and password reveal.
- Offline mode.

## 2025-10

### Added

- First version of the login and home pages.
