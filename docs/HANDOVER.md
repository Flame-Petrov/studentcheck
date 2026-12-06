# StudentCheck software handover

Prepared: 12 November 2026  
Status: Technical handover prepared; ownership transfer and production acceptance pending  
Audience: Buyer, incoming maintainer and deployment administrator

StudentCheck is a Bulgarian and English web application for student attendance. Teachers manage disciplines, scan student QR codes, review attendance and export spreadsheets. Students display their QR code and view their own attendance. The software consists of a static frontend and a separate Node.js API with PostgreSQL storage.

This handover covers the current implementation, development setup, deployment, operations, known limitations and the evidence needed to complete a transfer. It contains no production credentials or student records. Commercial terms, asset ownership and permission to transfer customer data must be settled separately before closing.

## 1. Delivery baseline

| Component | Repository directory | Branch | Commit at preparation |
| --- | --- | --- | --- |
| Frontend | `studentcheck` | `main` | `395da2fe564615bb3678505d34def4e74f9582e3` |
| Backend | `studentcheck-server` | `main` | `9bbe389fb83aeb89834003f438b6ee2bf8e1c827` |

The directories are siblings. Paths beginning with either repository name below are relative to their shared parent directory.

Both branches matched their locally cached `origin/main` when inspected; the remote was not refreshed. The backend already contained uncommitted changes in `server.js` and `node_modules/.package-lock.json`. The behavior described here includes that working copy, particularly its CORS and error-handling configuration. The named backend commit alone does not reproduce all of it. This document is an additional frontend file.

Before delivery, agree which backend changes belong in the sale, review and commit the accepted changes, and record the final two commit IDs in the transfer record in section 12. Do not discard the existing changes to obtain a clean checkout.

### Assets to deliver

- Both agreed source repositories, their final commit IDs and any agreed history.
- Frontend HTML, CSS, JavaScript, bundled browser libraries and application visual assets.
- Backend source, dependency manifests and lockfile, SQL schema, migration files and tests.
- This handover, `studentcheck/README.md`, backend `APP_RESUME.md` and operational instructions.
- Hosting, database, domain and integration access through the provider's supported ownership or access process.
- Approved database export and matching secrets, through separate protected channels, only if existing data is included.
- Inventory of third-party software and visual-asset licences. No application-level licence file was identified outside dependencies; ownership and redistribution rights still need documenting.

Workspace `Backups`, SQL dumps, repair files, server logs, personal credentials and unrelated design outputs are not automatically part of the delivery. Review the actual transfer package before sharing it. The backend currently tracks files under `node_modules`; retain the lockfile and establish a reproducible clean installation rather than relying on those copied modules.

## 2. Product behavior

| Area | Current behavior |
| --- | --- |
| Login | Teachers use email; students use faculty number. Tokens protect authenticated API requests. |
| Student registration | Creates a student profile against the seeded academic catalogue. Backend validation currently accepts study years 1–4, groups 30–50 and faculty numbers of 6–12 digits. Check frontend validation before changing these rules. |
| Teacher accounts | No public teacher-creation flow is provided. Existing accounts can be checked or reset by the maintenance script; a new database needs an administrator-created teacher. |
| Classes | Teachers create and rename their disciplines and manage their student rosters. |
| Attendance | The teacher scans each student's QR for joining/leaving and finishes the session to submit attendance. |
| Student records | Students see their own courses, lesson records and attendance percentages. |
| Statistics | Course and student summaries, absence streaks, timing information and a 50% attendance threshold. Timing is based on scans, not a separately verified timetable. |
| Exports | Teacher attendance tables can be downloaded as Excel files. |
| Archive | Archiving hides a course from active views. Removing it from the archive sets a further deletion timestamp; it does not erase the underlying course and attendance records. |
| Billing | Billing status, Stripe portal and webhook handling exist. New paid checkout is incomplete; see section 8. |
| Support chat | Authenticated teacher help using Google Gemini and the backend `APP_RESUME.md` context. |

The student QR contains name, faculty number and email when available. It is a static profile payload, not a rotating or signed proof of physical presence. Teacher supervision is part of the attendance process.

## 3. Architecture and source map

```mermaid
flowchart LR
    Browser[Teacher or student browser] --> Frontend[Static frontend]
    Browser --> API[Node.js Express API]
    API --> DB[(PostgreSQL)]
    API --> Stripe[Stripe billing]
    Stripe --> API
    API --> Gemini[Google Gemini support]
```

The frontend has no application build step or frontend package manifest. It uses HTML, CSS and JavaScript modules. Camera scanning needs a browser with camera permission and a secure context, normally HTTPS in deployment or a loopback origin in local development.

The API uses CommonJS modules, Express, `pg`, Argon2, Stripe and Google's generative AI SDK. An Anthropic SDK dependency is present, but the reviewed support route calls Gemini. JWT signing and verification are implemented locally with HMAC-SHA256. Teacher and student tokens are stored in browser session storage; some profile and UI state also use browser storage.

| Path | Responsibility |
| --- | --- |
| `studentcheck/index.html` | Shared login page |
| `studentcheck/registration.html` | Student registration |
| `studentcheck/teacherHomepage.html` | Teacher navigation, disciplines, statistics, payments and chat |
| `studentcheck/studentHomepage.html` | Student QR, profile and courses |
| `studentcheck/billing.html` | Redirects old billing links into the teacher payments view |
| `studentcheck/javascript/config/api.js` | API base URL and endpoint definitions |
| `studentcheck/javascript/features/` | Scanner, attendance, class management, exports, statistics, billing and chat |
| `studentcheck/javascript/data/` | Browser-side caching, stores and prefetching |
| `studentcheck/javascript/auth/` and `javascript/api/` | Authentication state and API helpers |
| `studentcheck/javascript/shared.js` | Shared UI utilities and translations |
| `studentcheck-server/server.js` | HTTP routes, middleware, database connection, logging and Gemini support |
| `studentcheck-server/security/` | Passwords, token configuration, encryption, validation and extracted handlers |
| `studentcheck-server/billingRoutes.js`, `stripeService.js`, `dbAdapter.js` | Billing routes, Stripe calls and billing persistence |
| `studentcheck-server/backupService.js` | Key-protected database export/import and backup encryption endpoints |
| `studentcheck-server/scripts/` | Backup, restore and account maintenance commands |
| `studentcheck-server/db/` | Schema, legacy conversion and archive migration |
| `studentcheck-server/tests/` | Existing automated test scripts |
| `studentcheck-server/.github/workflows/keepalive.yml` | Scheduled API health ping; not a test or backup pipeline |

### Database model

`users` stores login identities and roles. `students` extends student users. `degrees`, `faculties` and `programs` provide academic lookup data. `courses` belongs to a teacher; `course_enrollments` joins students to courses. `lessons` represents attendance sessions, and `attendance_records` stores student status and scan timestamps per lesson. `attendance_statuses` defines which statuses count as present. `billing_accounts` is keyed by teacher, and `stripe_events` records processed webhook IDs.

`active_courses` filters archived/deleted courses. `student_course_attendance` derives attendance totals. Timestamps use PostgreSQL `timestamptz`; historical migration interprets legacy timestamps in Europe/Sofia. The schema enables row-level security without application-user policies: the API connection must use an appropriate server-side role, not a browser anon key. The Supabase-oriented schema assumes compatible roles when applying its conditional grants.

## 4. Configuration and secrets

Use separate environments for development, staging and production. The supplied `.env.example` is incomplete, and `npm start` does not automatically load it. On a host, inject environment variables through the service configuration. Locally, use Node's `--env-file` option with a private file outside both repositories.

### Runtime variables

| Variable | Purpose and requirement |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for the selected environment. The API currently requests TLS with certificate verification disabled. A non-TLS local PostgreSQL server will not work without a reviewed configuration change. |
| `ENCRYPTION_KEY` | Required 32-byte AES key encoded as 64 hex characters or base64. Needed to decrypt existing encrypted profile fields. |
| `LOOKUP_HASH_KEY` | Required 32-byte HMAC key, hex or base64. Needed to find existing email and faculty-number records. |
| `AUTH_PEPPER` | Required password pepper. Preserve it when transferring existing password hashes. |
| `JWT_SECRET` | Set an independent random signing secret explicitly. Fallback order is `AUTH_TOKEN_SECRET`, then `AUTH_PEPPER`. |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_EXPIRES_IN` | Defaults: `studentcheck-server`, `studentcheck-frontend`, `12h`. |
| `STRIPE_SECRET_KEY` | Stripe API key. The client is constructed at startup; provide a test key for staging even if paid checkout is not enabled. |
| `STRIPE_WEBHOOK_SECRET` | Required for verifying callbacks at `/api/billing/webhook`; environment-specific. |
| `APP_URL` | Frontend origin used by billing return URLs. Set it to the buyer's frontend. |
| `CORS_EXTRA_ORIGINS` | Additional browser origins, comma-separated. The current working copy also permits the original frontend origin. |
| `PORT` | Defaults to `3000`; hosting providers may set it. |
| `NODE_ENV` | Set explicitly, for example `development` locally and `production` on the live service. |
| `GEMINI_API_KEY` | Enables support chat. The configured model is `gemini-2.5-flash-lite`; verify account access and model availability before acceptance. |
| `BACKUP_API_KEY` | Shared secret supplied in `x-backup-key` for backup endpoints. With no key, these endpoints return 503; a wrong key returns 401. |
| `BACKUP_ENCRYPTION_KEY` | Optional separate 32-byte key for encrypted backup envelopes; otherwise `ENCRYPTION_KEY` is used. |

### Maintenance variables

| Variable | Purpose |
| --- | --- |
| `BACKUP_BASE_URL` | Explicit API target for every backup/restore command. Always set it. |
| `BACKUP_INPUT` | Backup file input for maintenance scripts. Prefer an explicit file argument. |
| `ENCRYPTED_INPUT` | Input override for the decryption script. |
| `TABLE_INPUT`, `TABLE_NAME`, `TABLE_LOAD_APPEND` | Table-import controls. Append is enabled only when its flag/value requests it; review script behavior before use. |
| `RENDER_EXTERNAL_URL` | Hosting-supplied URL used among backup fallback candidates. Do not rely on fallback selection. |
| `LOG_RESPONSE_BODIES` | Defaults to off. Error responses can still be logged. |
| `LOG_STRING_PREVIEW_CHARS`, `LOG_PREVIEW_ARRAY_ITEMS`, `LOG_PREVIEW_OBJECT_KEYS`, `LOG_MAX_DEPTH`, `LOG_COMPACT_BREAK` | Logging preview controls; current defaults are 220, 3, 12, 4 and 180 respectively. |

`APPLY_ENCRYPTION_MIGRATION` and `APPLY_ENCRYPTION_BACKFILL` appear in `.env.example`, but the reviewed JavaScript does not consume them. Do not use them as a migration mechanism.

For an existing database, preserve its encryption key, lookup key, password pepper and any backup-encryption key through the initial restore. Blindly generating replacement keys can make records inaccessible and prevent login. Rotate provider credentials and JWT signing secrets separately; changing the latter invalidates existing sessions. Data-key rotation needs a tested migration, not just an environment-variable edit.

## 5. Development setup

The automated checks in section 11 passed with Node.js `v22.19.0` and npm `11.14.1` on Windows. This is the observed test environment, not a pinned production version. No Node engine range is declared in the package manifest. Python can serve the frontend, and PostgreSQL client tools are needed for database administration.

Use an isolated checkout for the following steps. PowerShell examples assume the two repositories are sibling directories. Use `npm.cmd` on Windows if execution policy blocks `npm.ps1`; changing machine execution policy is unnecessary.

### Prepare a database

Create an empty development PostgreSQL database with TLS support. Run `studentcheck-server/db/schema.sql` through its administrator SQL console or `psql`, stopping on errors. The schema includes views, indexes, roles/access handling and seed lookup data; do not replace it with manually recreated tables.

For an existing v2 database without the archive feature, apply `db/migrations/2026-11-03_archive_courses.sql` before deploying the corresponding API. A fresh `schema.sql` already includes these changes. Do not rerun the complete creation schema over populated tables.

`db/migrate_from_legacy.sql` is a separate one-off conversion from old tables placed in a `legacy` schema. It is not part of a fresh installation. Read its prerequisites and rehearse it on a restored copy before using it with existing data.

### Configure and start the API

From `studentcheck-server`, copy the example only if the destination does not already exist:

```powershell
if (Test-Path -LiteralPath ../studentcheck-local.env) {
    throw 'Use the existing private environment file; do not overwrite its keys.'
}
Copy-Item -LiteralPath .env.example -Destination ../studentcheck-local.env
```

Fill the private file with the development database connection and newly generated development secrets. Add these non-secret settings, alongside the required values in section 4:

```dotenv
NODE_ENV=development
PORT=3000
APP_URL=http://127.0.0.1:8000
CORS_EXTRA_ORIGINS=http://127.0.0.1:8000
BACKUP_BASE_URL=http://127.0.0.1:3000
LOG_RESPONSE_BODIES=false
```

Do not use production database credentials or production cryptographic keys for synthetic development data. Keep the private environment file out of version control and out of any sale demonstration package.

```powershell
npm.cmd ci
npm.cmd test
node --env-file=../studentcheck-local.env server.js
```

`npm ci` replaces installed dependencies and can change tracked `node_modules` files; run it in the isolated checkout, not over the seller's uncommitted working copy. The clean dependency installation was not performed during preparation of this handover.

### Configure and start the frontend

In the development copy of `studentcheck/javascript/config/api.js`, set:

```javascript
export const SERVER_BASE_URL = 'http://127.0.0.1:3000';
```

In a second terminal, from `studentcheck`:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000`. Do not open the HTML directly with `file://`. Confirm in browser network tools that requests go to the development API, not the original Render service.

### Create the first teacher in a development database

There is no packaged teacher-creation command. An administrator can insert a teacher using the same encryption and password helpers as the API. The following PowerShell example creates one synthetic account in the selected development database; it has not been executed against a database as part of this handover. Run it from `studentcheck-server` only after confirming `DATABASE_URL` points at the disposable development database.

The public demonstration password below must never be used in staging exposed to other people or in production. For a real account, use a private provisioning procedure and a unique password.

```powershell
@'
const { Pool } = require('pg');
const { encryptRaw, hashForLookup } = require('./security/cryptoService');
const { hashPassword } = require('./security/passwordAuth');

async function main() {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Development database only');
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  try {
    const email = 'teacher@example.invalid';
    const passwordHash = await hashPassword('LocalDemoOnly-ChangeMe-2026');
    await pool.query(
      `INSERT INTO users
       (role, full_name, email_encrypted, email_hash, password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      ['teacher', 'Demo Teacher', encryptRaw(email), hashForLookup(email), passwordHash]
    );
    console.log('Synthetic teacher created');
  } finally {
    await pool.end();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
'@ | node --env-file=../studentcheck-local.env -
```

The unique email hash prevents rerunning this example to create duplicate accounts. Register synthetic students through the UI using valid seeded academic choices, year 1–4 and group 30–50. Use a nine-digit synthetic faculty number for the initial UI walkthrough, consistent with the existing README example.

## 6. Deployment and cutover

### Configured services

| Service | Value visible in source | Transfer action |
| --- | --- | --- |
| Frontend | `https://studentcheck-9ucp.onrender.com` in API CORS configuration | Confirm actual service, owner, deployed commit and any custom domain. |
| API | `https://studentcheck-server.onrender.com` in frontend configuration and maintenance defaults | Confirm service owner, plan, start command, environment and deployment revision. |
| PostgreSQL | `DATABASE_URL`; source comments describe a direct Supabase connection | Confirm provider, project, region, server version, role, capacity and backups in the account. |
| Billing | Stripe account configured by environment variables | Agree account/customer/subscription migration separately and configure buyer-side keys and webhooks. |
| AI support | Google Gemini | Confirm project ownership, quota, costs and buyer API access. |
| Keepalive | GitHub Actions health ping every ten minutes | Update its target after cutover; it is not an uptime guarantee. |

The URLs above are configuration references, not a verification of live uptime, account ownership or deployed code.

### Deployment sequence

1. Freeze the delivery revisions and record the accepted uncommitted changes. Inventory the active provider configuration before changing access.
2. Provision buyer-controlled staging hosting and a separate database. Rehearse a clean install and any approved restore there.
3. Configure a backend web service with install command `npm ci`, start command `npm start`, and environment values from section 4. Retain `APP_RESUME.md` in the deployment; the server reads it at startup.
4. Configure static hosting for the frontend repository root. No frontend compilation is required. Update `SERVER_BASE_URL` to the buyer API.
5. Add the exact buyer frontend origin to API CORS configuration. `APP_URL` alone does not configure CORS. Review whether the original frontend origin should remain allowed.
6. Configure HTTPS and camera permissions. Test both roles, attendance, exports, archives and isolation using the acceptance table.
7. If existing users are moving, agree a maintenance window and a final consistent backup. Freeze writes while taking the final snapshot and switching endpoints, unless a separate tested replication plan exists.
8. Switch frontend configuration/DNS as applicable. Update health-ping targets and verify that old and new clients are not writing to different databases.
9. Retain the old deployment and a protected backup for the agreed rollback window. Remove seller access after acceptance and after confirming buyer recovery access.

### Rollback

Record the previous frontend/API deployment revisions and the pre-cutover database snapshot. If acceptance fails before users write to the new database, restore the previous endpoints and deployments. If new writes have occurred, stop writes and reconcile them before reverting; switching to an older database snapshot can lose attendance records. A code rollback does not undo a database migration or data import.

## 7. API reference

Requests that write JSON require `Content-Type: application/json`. The ordinary JSON parser has a 32 KB limit. Authenticated teacher/student calls use `Authorization: Bearer <token>`. Backup calls use a separate `x-backup-key` header. Use route implementations as the authority for detailed payload fields.

| Routes | Purpose and access |
| --- | --- |
| `GET /healthz` | Public process-liveness response with `ok`, service and timestamp. It does not prove database readiness. |
| `POST /teacherLogin`, `POST /studentLogin` | Role-specific login. |
| `POST /registration` | Student registration. |
| `POST /students/check-email`, `POST /students/check-faculty-number` | Registration availability checks with route rate limiting. |
| `GET /students` | Teacher student lookup. |
| `GET`, `POST`, `PUT`, `DELETE /classes` | Teacher class operations; DELETE archives. |
| `POST /classes/archive`, `GET /classes/archived`, `POST /classes/restore`, `DELETE /classes/archived` | Teacher archive management; deletion from archive remains a soft deletion. |
| `GET`, `POST /class_students`; `POST /class_students/remove` | Teacher roster operations. |
| `GET /student/courses`, `GET /student/courses/:classId/lessons` | Authenticated student's own records. |
| `POST /attendance/finish` | Submit a teacher-owned class session. The session identifier supports retry deduplication. |
| `GET /attendance/timestamps`, `/attendance/history`, `/attendance/summary` | Teacher attendance views scoped to class ownership. |
| `GET /statistics/students` | Teacher statistics. |
| `POST /update_completed_classes_count` | Legacy-named compatibility route; inspect its implementation before relying on it for new integrations. |
| `GET /api/billing/status`, `POST /api/billing/portal` | Authenticated teacher billing account. |
| `POST /api/billing/webhook` | Raw Stripe payload authenticated by webhook signature. |
| `POST /support/chat` | Authenticated teacher support; receives message, optional history and UI language. |
| `GET /backup/export`, `/backup/download`; `POST /backup/encrypt`, `/backup/decrypt`, `/backup/import` | Administrative backup operations guarded by the backup key. |

## 8. Known gaps and release conditions

| Item | Current limitation | Required follow-up |
| --- | --- | --- |
| Delivery revision | Backend working copy differs from its recorded commit. | Review and freeze the exact code to transfer. |
| Paid checkout | UI calls `/api/billing/checkout`, but the router exposes only status and portal. The upgrade price ID is empty; the Stripe service receives no price-to-plan mapping. | Implement/configure checkout, product mappings and subscription entitlements before selling automated subscriptions. |
| Checkout return pages | Service code constructs `/billing/success` and `/billing/cancel`; matching frontend pages are not provided. | Use valid return URLs and test success/cancel behavior. |
| Institutional accounts | Billing is per teacher; each course has one teacher owner. No complete shared institution administration, SSO or LMS integration is established. | Agree actual institutional requirements before promising these features. |
| Backup import size | Backup POST routes share the 32 KB JSON parser. Larger imports or encryption requests can fail; the generic error handler can obscure the underlying parser error. | Use native PostgreSQL backup/restore for full recovery, or implement and validate a controlled backup-upload path. |
| Backup targeting | CLI fallbacks include the original production API before localhost. | Set `BACKUP_BASE_URL` explicitly for every invocation. |
| Backup restore semantics | Import normally truncates target tables with `CASCADE`; even a single-table import may clear dependent data. Backup JS files are loaded with `require`. | Use only trusted files and a verified target, rehearse restores, and keep a pre-operation backup. |
| Privacy and presence | Static QR payload can be copied and exposes profile fields to whoever scans it. | State supervision requirements; assess changes before claiming stronger presence assurance. |
| Academic policies | Catalogue and registration constraints are specific; statistics use a fixed 50% threshold and scan-based timing. | Agree institution-specific rules and test them before wider rollout. |
| Database TLS | Connection uses `rejectUnauthorized: false`. | Configure certificate validation appropriate to the buyer's provider before claiming verified TLS identity. |
| Operational evidence | No clean install, live payment test, full restore drill or capacity benchmark was completed for this handover. | Complete the acceptance tests and record results. |
| Source hygiene | Dependencies are tracked, backend has no root `.gitignore`, and no application-level licence was identified. | Establish exclusion rules, review provenance/licences and verify the transfer archive contains no secrets or records outside the agreed scope. |

## 9. Backup and recovery

A database dump alone cannot restore usable encrypted accounts without the matching application keys. Keep protected backup copies and their key references separately, with access owned by the buyer. The repository supplies backup tools but does not establish a verified backup schedule, retention policy or successful recovery history.

### Preferred full database recovery

Use native PostgreSQL tools or the provider's supported backup process. The following commands are templates, not an executed recovery record. Configure PostgreSQL connection service entries named `studentcheck_source` and `studentcheck_restore` privately, using appropriate TLS and credentials. The restore entry must point to a new, empty, isolated database. Select client versions compatible with the source and target server versions.

```powershell
pg_dump --dbname=service=studentcheck_source --format=custom --no-owner --no-acl --file=studentcheck-handover.dump
pg_restore --list studentcheck-handover.dump
pg_restore --dbname=service=studentcheck_restore --no-owner --no-acl --exit-on-error --verbose studentcheck-handover.dump
```

A custom-format dump is not encryption. Store and transfer it in a protected location. After restoration, verify server-role permissions, row-level security behavior, schema/views, sequences, record counts and login using the matching keys. Compare representative attendance totals before declaring recovery successful.

### Existing application backup tools

From `studentcheck-server`, using a private environment file whose `BACKUP_BASE_URL` and `BACKUP_API_KEY` refer to the intended API:

```powershell
node --env-file=../studentcheck-local.env scripts/createDatabaseBackup.js
```

This produces a full CommonJS backup and per-table files under `backups/` in the current working directory. It exports table data and column descriptions, not a complete replacement for the schema's views, indexes, grants and constraints. It does not automatically encrypt the entire output.

Additional packaged commands are `npm run restore:db`, `backup:encrypt`, `backup:decrypt` and `db:load-table`. npm does not automatically read the private environment file; either inject its environment before npm or invoke the underlying Node script with `--env-file` as above.

Do not run restore/import against production as a test. Supply an explicit trusted input file and target. In particular, `restoreDatabaseBackup.js` sets `clearExisting: true`, and a file omitted from its arguments can cause it to select the newest matching file. Review the limitations in section 8 before using any application-level restore.

## 10. Routine operations and troubleshooting

| Symptom | First checks |
| --- | --- |
| API fails during startup | Required encryption/HMAC keys, pepper, signing secret, Stripe key, presence of `APP_RESUME.md` and filesystem permission for logging. |
| `/healthz` is healthy but application requests fail | Database connectivity, server-side role, schema, `active_courses` view and startup errors. Health is only a process probe. |
| Browser CORS failure | Exact frontend origin in `CORS_EXTRA_ORIGINS`, API base URL and deployment using the intended working-copy changes. |
| Existing users cannot log in after transfer | Correct database and matching encryption/lookup keys and password pepper. Do not reset all passwords before checking key consistency. |
| Camera does not start | HTTPS/loopback origin, browser camera permissions, available device and another application using the camera. |
| Registration rejects a student | Academic catalogue match, year/group restrictions, faculty-number format and duplicate checks. |
| New class fails after an upgrade | Archive migration, required views and obsolete uniqueness rules. |
| Billing upgrade is hidden or fails | Known checkout gaps, empty price ID, mapping and Stripe test/live environment. |
| Chat fails | Gemini key, model access, provider quota and response logs. Chat messages and supplied history are sent to the provider. |
| Backup returns 503/401 | Missing/incorrect `BACKUP_API_KEY`; verify the explicit target before retrying. |
| Large import fails | 32 KB JSON parser limit and the full recovery procedure above. |

### Account maintenance

Read-only account audit, from the backend directory and using the intended private environment:

```powershell
node --env-file=../studentcheck-local.env scripts/auditAccounts.js
```

Adding `--fix` writes corrected lookup hashes. The teacher maintenance commands are:

```powershell
node --env-file=../studentcheck-local.env scripts/teacherAccount.js check teacher@example.invalid
node --env-file=../studentcheck-local.env scripts/teacherAccount.js set-password teacher@example.invalid
```

Substitute the authorized account email. Both teacher modes can repair the email hash, so `check` is not strictly read-only. The script prompts for passwords; use a private terminal, since input is not implemented as a masked password prompt. It does not create new teachers.

### Logging and monitoring

The API writes `server.log` and rotates it once it exceeds approximately 50 MB. Rotation renames files but does not establish a retention limit. Use provider log retention/monitoring and confirm disk behavior on the selected hosting plan. Keep logs out of the transfer package unless reviewed and specifically needed.

Monitor authenticated requests and database operations in addition to `/healthz`. The keepalive workflow only checks the health response. Agree alert recipients, backup frequency, retention, maximum acceptable data loss and recovery time with the buyer; none is established as a service commitment here.

## 11. Verification and acceptance

### Checks completed on 12 November 2026

| Check | Result | Scope |
| --- | --- | --- |
| `npm.cmd test` | Passed, exit code 0 | Seven existing test scripts: passwords, student validation/checks, registration DB handling, teacher auth, class enrolment handler, student serialization and class archive rules. |
| `node --check server.js` | Passed | Syntax only. |
| `node --check billingRoutes.js` | Passed | Syntax only. |
| `node --check stripeService.js` | Passed | Syntax only. |

These checks used the installed dependencies in the current backend working copy. They do not certify production security, database compatibility, payment processing or end-to-end browser behavior. No production data was read or changed to prepare this document.

### Buyer acceptance checklist

Record the environment, exact revisions, tester, date and result for each item. Use synthetic accounts for demonstrations; use approved records only for a separately agreed migration validation.

| ID | Acceptance action | Expected result | Status |
| --- | --- | --- | --- |
| A01 | Fresh checkout and `npm ci` on buyer infrastructure | Install succeeds without seller-local files; tests pass. | Pending |
| A02 | Apply schema or rehearse approved migration | Tables, views, indexes and application-role access work. | Pending |
| A03 | Teacher login and student registration/login | Correct roles and profile data; invalid credentials rejected. | Pending |
| A04 | Create a class and add/remove synthetic students | Roster changes persist and appear for the correct teacher/student. | Pending |
| A05 | Scan joining/leaving and finish a session | One session saved with expected attendance; retry does not duplicate it. | Pending |
| A06 | View student records and teacher statistics | Counts agree with the test roster and sessions; timing limitations understood. | Pending |
| A07 | Export Excel | File opens and agrees with displayed records. | Pending |
| A08 | Archive, restore and remove from archive | Active/archived lists behave correctly and historical records persist. | Pending |
| A09 | Test two teachers and two students | Unauthorized users cannot retrieve or change another account's protected records. | Pending |
| A10 | Switch Bulgarian/English and test mobile camera | Main workflows remain usable in the agreed browsers/devices. | Pending |
| A11 | Billing test in Stripe test mode | Status, checkout once implemented, portal, webhook, cancellation and return URLs behave as agreed. | Pending |
| A12 | Test chat or agree its exclusion | Buyer provider configuration works; costs and data handling are understood. | Pending |
| A13 | Restore backup into an empty isolated database | Matching keys restore login and attendance; counts and sequences agree. | Pending |
| A14 | Exercise expected class sizes and concurrency | Response times, request sizes and capacity meet written buyer requirements. | Pending |
| A15 | Cutover and rollback rehearsal | Endpoints, access, backups and rollback decision are controlled by the buyer. | Pending |

## 12. Transfer record

Complete these items before treating the handover as accepted. They are open transaction details, not claims that accounts or rights have already been transferred.

| Item | Required information or evidence | Status |
| --- | --- | --- |
| Seller and buyer | Legal names and authorized contacts | To supply |
| Technical owner | Incoming maintainer and recovery contact | To supply |
| Final frontend revision | Agreed commit/tag including accepted documentation | To record |
| Final backend revision | Agreed commit/tag including accepted working-copy changes | To record |
| Source and intellectual property | Asset schedule, contributor ownership, third-party licence inventory and agreed transfer rights | To verify |
| Hosting and domains | Provider service IDs, owners, regions, DNS, renewal dates and recovery access | To supply |
| Database and data scope | Project/instance, approved records, export timestamp, counts and data-transfer arrangements | To agree |
| Secrets | Protected delivery location, recipient, key references and acknowledgement; never paste values here | To record privately |
| Financials | Hosting, database, AI, domain and payment costs; customer/revenue figures if included in the sale | To supply |
| Customer obligations | Contracts, support promises, outstanding issues and subscription arrangements if applicable | To supply |
| Backups | Storage location, frequency, retention and dated successful restore evidence | To establish |
| Support period | Start/end, included hours, response expectations, exclusions and paid follow-on work | To agree |
| Acceptance | A01–A15 results, accepted exceptions, signatures and date | Pending |
| Access removal | Buyer recovery verified; seller access removed according to the agreed schedule | Pending |

Buyer acceptance statement: We accept the delivered revisions and assets listed above, subject to the explicitly recorded exceptions. This acknowledgement confirms the operational handover only; the signed sale agreement governs ownership, payment and other transaction terms.

Seller representative: ____________________  Date: ____________________  
Buyer representative: _____________________  Date: ____________________  
Incoming maintainer: ______________________  Date: ____________________

- **Completed:** Technical handover, configuration reference, development procedure, recovery guidance and acceptance checklist prepared; existing automated tests and listed syntax checks passed.
- **Repository:** Preparation baseline is frontend `main` at `395da2f` and backend `main` at `9bbe389`, matching cached `origin/main`. Final delivery commits and remote status remain to be recorded; no commit or push was performed for this document.
- **Warning:** Backend working-copy changes, unfinished checkout, production acceptance and ownership/data-transfer details remain open. Live deployment, fresh installation and full database restoration were not verified.
