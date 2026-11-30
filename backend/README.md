# Backend

Express + TypeScript backend (CommonJS output). Use Node **26.x** (see `.nvmrc`) and
PostgreSQL with `gen_random_uuid()` support.

## Setup and commands

From `backend/`:

```sh
nvm use
npm ci
cp .env.example .env   # only if you don't have a .env yet
npm run migrate        # applies every migration in migrations/ to DATABASE_URL
npm run dev            # builds, then starts the API on PORT (default 3000)
```

Use a dedicated development database, generate a private `BETTER_AUTH_SECRET`, put the
frontend's exact origin in `AUTH_TRUSTED_ORIGINS`, and configure SMTP (a local SMTP catcher
is fine in development). Keep `.env` out of git. Startup checks that the auth tables exist; it
never creates or migrates the schema itself. Step-by-step values: [Local configuration](#local-configuration).

| Command | What it does |
|---|---|
| `npm run typecheck` | Type-checks `src/` and `tests/`, writes nothing |
| `npm test` | Compiles to `dist/tests/` and runs the offline unit and contract tests (no credentials, database or network needed; route tests use HTTP loopback) |
| `npm run test:db` | Runs every test, including the PostgreSQL ones, on disposable databases; see [Checks](#checks) |
| `npm run build` | Compiles `src/` to `dist/` for running or deploying |
| `npm start` | Runs the compiled server (`dist/server.js`), reading `.env` if present |
| `npm run dev` | `build` + `start` (no watch mode: the PDF worker only exists as compiled output) |
| `npm run migrate` / `npm run migrate:down` | Applies all pending migrations (`npm run migrate -- --dry-run` lists them) / rolls back the latest one. `migrate:down` can destroy data; use it only on a development or test database |
| `npm run test:r2` | Optional real R2 check, see below |
| `npm run seed` | Development only: creates the verified demo account `SEED_EMAIL` (password `SEED_PASSWORD`) with 15 fictional applications, uploads the PDFs in `../resume` through the normal upload path (R2 required) and opens 3 AI workspaces. Re-running replaces that account's data. Data: `seeds/demo-data.mjs` |

`dist/` is build output and is not committed. Deploy it together with `node_modules`
(the PDF parser loads font data from `pdfjs-dist` at runtime).

<a id="local-configuration"></a>

### Local configuration (`backend/.env`)

`.env` is git-ignored. Each developer uses their own local PostgreSQL role and password; no shared
credentials are stored in the repository. `npm run migrate`, `npm run test:db` and `npm start`
load `.env` automatically, and an exported variable takes precedence over it.

**1. Create a database role and database.** Pick one option (Ubuntu/WSL commands shown; `sudo`
asks for your Linux login password, not the new database password):

```sh
# Option A: password over TCP (matches .env.example)
sudo -u postgres createuser --createdb --pwprompt jobflow   # prompts for the new role's password
sudo -u postgres createdb -O jobflow jobflow_dev
# DATABASE_URL=postgresql://jobflow:<password>@localhost:5432/jobflow_dev

# Option B: no password, Unix socket (role name = your Linux user name)
sudo -u postgres createuser --createdb "$USER"
createdb jobflow_dev
# DATABASE_URL=postgresql:///jobflow_dev
```

URL-encode special characters in the password (`@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`).
With option B, a stopped database currently answers 500 instead of 503, because the socket error
code (`ENOENT`) is not recognized as "database unavailable".

**2. Run a local SMTP catcher.** Verification and password-reset links become valid only after
the SMTP server accepts the email. Without a reachable SMTP server, every link stays invalid. In
development, run [Mailpit](https://mailpit.axllent.org/) (SMTP on port 1025, inbox at
http://localhost:8025) in its own terminal:

```sh
curl -sL https://raw.githubusercontent.com/axllent/mailpit/develop/install.sh | sudo bash
mailpit
```

**3. Fill in `.env`** (copy `.env.example` first):

| Variable | Development value | Notes |
|---|---|---|
| `DATABASE_URL` | from step 1 | Must name the database. Startup and `npm run migrate` reject it otherwise |
| `NODE_ENV` / `PORT` | `development` / `3000` | `NODE_ENV` must be `development`, `test` or `production` |
| `BETTER_AUTH_URL` | `http://localhost:3000` | This backend's own origin (no path). Email links are built from it, and it is automatically trusted |
| `BETTER_AUTH_SECRET` | output of `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` | At least 32 characters. Placeholder words such as `replace` or `changeme` are rejected |
| `AUTH_TRUSTED_ORIGINS` | `http://localhost:5173` | The frontend's exact origin(s), comma-separated. API clients such as Postman must send this value as the `Origin` header |
| `AUTH_SESSION_SECONDS`, `AUTH_EMAIL_COOLDOWN_SECONDS`, `AUTH_EMAIL_WINDOW_SECONDS`, `AUTH_EMAIL_MAX_PER_WINDOW` | `604800`, `60`, `900`, `5` | Confirmed project values (7-day Session; 60 s cooldown; 5 emails per 15 min). Keep them |
| `AUTH_COOKIE_SAME_SITE` | `lax` | `none` requires an HTTPS `BETTER_AUTH_URL` |
| `TRUST_PROXY_HOPS` | `0` | Set it only behind a known reverse-proxy chain |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | `127.0.0.1` / `1025` / `false` | Mailpit from step 2 |
| `SMTP_FROM` | `"JobFlow AI <no-reply@example.com>"` | Required |
| `SMTP_USER` / `SMTP_PASSWORD` | empty | Set both or neither |
| `TEST_DATABASE_URL` | empty | Empty: `npm run test:db` starts a disposable cluster. Never point it at `jobflow_dev`, because the tests create and drop databases |
| `R2_*` | empty | Leaving all four blank disables resume routes and the cleanup worker in development and test. Production requires all four. See [R2 setup](#r2-setup). |
| `OPENAI_API_KEY` / `AI_MODEL` | empty / `gpt-6-luna` | Empty key: AI reads still work, sending a message answers 503. See [AI Copilot](#ai-copilot) |
| `AI_COMPRESS_AT_TOKENS` / `AI_HISTORY_WINDOW_TOKENS` | empty (`64000` / `16000`) | Lower both only for a seeded compression demo |

In production, `BETTER_AUTH_URL` and every trusted origin must use HTTPS.

**4. Check.** `npm run migrate` must apply the migrations (a connection error means the role or
password in `DATABASE_URL` is wrong). `npm run dev` must print `JobFlow API listening on port
3000`. A configuration error names the setting but never prints its value; `Missing auth tables`
means the migrations have not been applied.

## Authentication and authorization

Owner: Zishi Yang. Design and behavior: [Auth_Implementation.md](../docs/Auth_Implementation.md);
schema: [Database Design Appendices D–F](../docs/Database_Design.md#shared-identity).

- Better Auth 1.7.20 is mounted at `/api/auth` (only the routes in `endpoints.json` are exposed).
  Browsers send `credentials: "include"`; never store Session tokens in local storage.
- Every `/api/v1` request first passes a CSRF origin check (unsafe methods must come from
  `AUTH_TRUSTED_ORIGINS`) and `requireVerifiedUser`, which reads the Session from PostgreSQL
  and sets `res.locals.auth = { userId, sessionId, emailVerified: true }`. Anonymous → 401
  `UNAUTHORIZED`, unverified → 403 `EMAIL_NOT_VERIFIED`, database down → 503 `SERVICE_UNAVAILABLE`.
- Business routers go in `createApp({ businessRouter })` (`src/app.ts`). Inside it, use
  `requireAuthContext` where a router asks for an `authenticate` handler (it checks the context
  without a second Session read), and `requireOwnedResource(database, kind, param)` for
  application/resume/workspace/conversation IDs. In a handler, read the identity with
  `getAuthContext(res)` and scope every SQL statement by its `userId`.
- Auth endpoints (`/api/auth/*`) keep Better Auth's `{ code, message }` body. PostgreSQL down →
  503 `SERVICE_UNAVAILABLE`; other unexpected failures → 500 `INTERNAL_SERVER_ERROR`.
- `server.ts` creates two pools with `createPool()`: the main one and `rateLimitPool` for Better
  Auth's IP/path counters, which must survive a rolled-back request. Auth emails are sent after
  commit by a queue of at most two concurrent SMTP sends, each bounded by 10 s / 10 s / 30 s
  (connect / greeting / socket) timeouts. File map: [Auth_Implementation.md](../docs/Auth_Implementation.md#code-map).
- Confirmed settings (2026-11-11): 7-day Sessions; verification/reset links last 900 s and only the
  latest link per user and purpose works; 60 s cooldown and at most 5 emails per 15 min per
  recipient and purpose; a replacement link becomes active only after SMTP accepts it.
- Production requires HTTPS origins. Set `TRUST_PROXY_HOPS` only for a known reverse-proxy chain.
- **Social sign-in (Google, GitHub)** is optional: a provider is on when both
  `<PROVIDER>_CLIENT_ID` and `<PROVIDER>_CLIENT_SECRET` are set (one alone fails startup).
  - Flow: the frontend calls `POST /api/auth/sign-in/social` with
    `{ provider, callbackURL, errorCallbackURL }`, both absolute URLs on a trusted origin. It
    answers `{ url, redirect: true }`; the browser goes to `url`. The provider returns it to
    `GET /api/auth/callback/<provider>`, which signs the user in and redirects to `callbackURL`,
    or to `errorCallbackURL?error=<code>`.
  - Only a provider-verified email is accepted (GitHub: the verified **primary** email). If there
    is none, nothing is written and the error is `unable_to_get_user_info`.
  - An existing user is joined only when both emails are verified; otherwise the error is
    `account_not_linked`. A client may not add `scopes` or send an `idToken`.
  - Provider tokens are encrypted at rest. The callback transaction ends if it is idle for 20 s
    while waiting on the provider, and GitHub API calls time out after 10 s.
  - Redirect URIs to register and the full rules: [Auth_Implementation.md](../docs/Auth_Implementation.md#social-sign-in).

<a id="checks"></a>

### Checks

`npm run test:db` loads `.env` if present and runs every compiled test one at a time: unit,
contract, the auth integration tests and the `*.db.test.ts` repository and migration tests.
Only the live R2 check (`tests/integration/r2.test.ts`) is excluded. Run it with `npm run test:r2`.

- **`TEST_DATABASE_URL` set** (exported or in `.env`): the tests use that server. Point it at an
  isolated test server where the role may `CREATE DATABASE` (for example
  `createdb jobflow_test` with a role that has `CREATEDB`), never at the application database.
- **`TEST_DATABASE_URL` unset or empty**: the script creates a disposable PostgreSQL cluster from
  the local server binaries (`pg_config --bindir`) on a private Unix socket and removes it
  afterwards. It must run as a non-root user allowed to create local sockets.

Either way, every fixture creates and drops its own randomly named database. SMTP tests use a
localhost-only server and send no real mail. Add PostgreSQL tests under `tests/integration/`
with the `.db.test.ts` suffix; `withTestDatabase()` and `insertTestOwners(pool)` in
`tests/helpers/database.ts` provide a migrated database and two fictional owners.

## PostgreSQL setup and tests

Create an empty development database, set `DATABASE_URL` in `backend/.env` or export it,
then run the migration command from `backend/` on Node 26.

```sh
createdb jobflow_dev
DATABASE_URL=postgresql://localhost:5432/jobflow_dev npm run migrate
```

Both migration commands load `.env` and pass the validated PostgreSQL `DATABASE_URL`
directly to `node-pg-migrate`. The URL must name the target database. An exported
`DATABASE_URL` takes precedence over `.env`. The runner loads the CommonJS and TypeScript
files from `migrations/` and records them together in `public.pgmigrations`. Running
`npm run migrate` again applies only pending files. Use `npm run migrate -- --dry-run`
to list the migrations that would run. `npm run build` compiles `src/`.

See [Checks](#checks) for `npm run test:db`.

For application code, `createPool(env)` reads `DATABASE_URL` when called and defaults
to `process.env`. It applies the same check as `npm run migrate`, so the URL must name
its database. The caller passes the pool to `withTransaction(pool, callback)` and
awaits `pool.end()` at shutdown. Use the callback's client for every statement in the
transaction. If the callback catches a failed statement, `withTransaction` throws: PostgreSQL has
rolled the whole transaction back, so it is not reported as a success.

Verified on 2026-11-18 with Node **26.13.1**, PostgreSQL **18.6**, and
`node-pg-migrate` **9.0.0**. The suite applies these files in order, verifies a repeat
`up`, rolls back migration 006 in isolation, and then rolls back and reapplies all
seven files. It compares the migration history and schema catalog and verifies
transaction commit and rollback from a separate connection.

1. `20261111000100_auth_core.cjs`
2. `20261111000200_auth_credentials.cjs`
3. `20261116000100_create_resumes_applications.ts`
4. `20261116000200_create_status_history_interviews.ts`
5. `20261116000300_create_ai_workspaces_conversations.ts`
6. `20261116000400_create_ai_persistence.ts`
7. `20261118000700_create_storage_cleanup_jobs.ts` (migration 006)

The AI schema integration tests verify one workspace per application, independent
conversations, one active generation per conversation, and same-conversation run and
snapshot references. The application deletion tests cover the AI cascades and the
active-generation guard. Run both with `npm run test:db`.
[AI schema tests](tests/integration/ai-schema.db.test.ts) · [Application deletion tests](tests/integration/application-deletion.db.test.ts)

## Application and interview repositories

Import `createPostgresApplicationRepository`, `createPostgresApplicationStatusHistoryRepository`,
and `createPostgresInterviewRepository` from `./modules/applications/postgres-repository.js`
in backend entry points. Their signatures are in
[`repository.ts`](src/modules/applications/repository.ts). Pass the trusted user's ID.
The caller supplies UUIDs when creating applications and interviews.

- `applications.insert(db, input)` returns `OK` with the row or `RESUME_INELIGIBLE`.
- `applications.get(db, userId, id)` returns an owned row with its live `resumeName`, or
  `null` when the application is inaccessible. A missing live resume gives `resumeName: null`.
- `applications.update(db, userId, id, expectedRowVersion, changes)` returns `OK` with
  the row, `NOT_FOUND`, `RESUME_INELIGIBLE`, or `VERSION_CONFLICT`. For example, an
  update from version `"3"` that changes `status` returns version `"4"`. Reusing `"3"`
  returns `VERSION_CONFLICT`. Saving identical values returns the current row unchanged.
  Omit patch fields to retain them and pass `null` to clear nullable fields. In these
  internal calls, `appliedDate` is `YYYY-MM-DD` and `rowVersion` is a decimal string.
- `history.list(db, userId, applicationId)` returns actual transitions ordered by
  ascending `sequenceNo`, also a decimal string. Creation starts with an empty history.
- `interviews` supports insert, list, get, update, and delete. Single-round operations
  use both the application and interview IDs. List order is `startsAt`, then `id`.
  Use `applications.updateWithInterviews` to update an application and save its
  interviews atomically. It updates the application and its resume link first.
  Use the supplied transaction client for each interview write and report whether anything
  changed, or throw if a write fails. A combined save with changes advances the version once,
  including when only the interviews changed.
- `applications.delete(pool, userId, id)` returns `DELETED`, `NOT_FOUND`, or
  `GENERATION_ACTIVE`, which can map to HTTP 204, 404, or 409 respectively.

Resume-link changes take resume locks in ID order before locking the application.
Application deletion locks the application, then its workspace, then its conversations
in ID order. Generation acceptance must lock its conversation before inserting the
input and run. Conversation creation uses the workspace FK, and workspace creation
uses the application FK. `npm run test:db` exercises these locks with real PostgreSQL
and checks the complete application cascade against a saved conversation graph.

### Application list and Dashboard reads

`applications.list(db, userId, { search, status, sort, limit })` returns summary rows for
the owner. Each row includes the date-only `appliedDate` and the linked live `resumeName`
when available. Use `sort: "newest"` (the default) for descending creation time and ID,
or `sort: "company"` for lowercased company name and ascending ID. Search matches a
literal case-insensitive substring of the company or position and combines with status.
All matches are returned by default. The AI position selector can project `id`,
`companyName`, `positionTitle`, and `status` from the same list.

`applications.counts(db, userId)` returns all six `statusCounts`, `totalApplications`
for the **All** filter, and `offersEverReceived`. `readDashboard(pool, userId,
{ windowStart, windowEnd, recentLimit })` from `./modules/dashboard/postgres-repository.js`
adds `totalInterviewSessions`, `upcomingInterviews`, and `recentApplications` in one
database snapshot. The caller supplies local midnight today and local midnight seven
calendar dates later as `Date` instants. `windowStart` is included and `windowEnd` is
excluded. `recentLimit` only caps the recent rows.

The acceptance fixture gives both of owner A's applications the same `createdAt`.
[Dashboard acceptance fixture](tests/integration/dashboard.db.test.ts)

| ID | Company | Position | Status | Applied date | Resume |
|---|---|---|---|---|---|
| `a0000000-0000-4000-8000-000000000001` | North Labs | Backend Engineer | `saved` | `null` | `null` |
| `a0000000-0000-4000-8000-000000000002` | NORTH LABS | Platform 100% _Tools! | `rejected` after `offer` | `2026-10-28` | Example resume |

Newest-first gives ID `…002` followed by `…001`. Company order reverses those rows.
Searching for `%` finds `…002`. Adding the `saved` filter gives an empty list. Counts are 2
applications, 3 interview sessions and 1 historical offer. The Toronto window from
October 29 to November 5, 2026 includes interview IDs
`b0000000-0000-4000-8000-000000000001` (at midnight) and
`b0000000-0000-4000-8000-000000000002` (that morning). The third starts at the end
boundary. Deleting application `…002` changes the totals to 1 application, 0 interviews
and 0 offers, with only `…001` in recent applications.

<a id="applications-api"></a>

## Applications API (`/api/v1/applications`)

Owner: Zishi Yang. Code: `src/modules/applications/` (`validation.ts`, `service.ts`, `routes.ts`;
`postgres-module.ts` wires Rongxin's repositories). Mounted in `server.ts` through `businessRouter`,
so every route already has a verified Session and the origin check; the user ID always comes from
`getAuthContext(res)`. Another user's application and a malformed ID both answer 404.

| Route | Result |
|---|---|
| `GET /api/v1/applications?q=&status=&sort=` | 200 `{ data: ApplicationSummary[], counts: { total, byStatus } }`. `q`: literal, case-insensitive company/position substring. `status`: one of the six. `sort`: `newest` (default) or `company`. All matches, no pagination. `counts` cover all of the user's applications and ignore `q`/`status` |
| `POST /api/v1/applications` | 201 + `Location`, body `Application`. Only `companyName` and `jobTitle` are required; `status` defaults to `saved` |
| `GET /api/v1/applications/{id}` | 200 `Application` |
| `PUT /api/v1/applications/{id}` | 200 `Application`. Full replacement: `companyName`, `jobTitle`, `status` required; omitted optional fields are cleared (`interviews` → `[]`, `offerReceived` → `false`). Optional `rowVersion` from the last GET; a different stored version → 409 `VERSION_CONFLICT` |
| `DELETE /api/v1/applications/{id}` | 204. Hard delete with interviews, history, AI workspace and conversations; 409 `GENERATION_ACTIVE` while a generation is preparing/streaming |

**`Application`** (GET/POST/PUT response): `id`, `companyName`, `jobTitle`, `status`,
`appliedDate` (`"YYYY-MM-DD"` or null), `jobDescription`, `jobUrl`, `resumeId`, `resumeName`,
`companyWebsiteUrl`, `companyNotes`, `notes`, `offerReceived`, `interviews` (`{ id, type,
scheduledAt }`, ordered by time), `statusHistory` (`{ fromStatus, toStatus, changedAt }`, oldest
first; creation is not a change), `rowVersion` (decimal string), `createdAt`, `updatedAt`.
**`ApplicationSummary`** (list rows): `id`, `companyName`, `jobTitle`, `status`, `appliedDate`,
`resumeId`, `resumeName`, `createdAt`.

Request rules:

- Statuses are `saved`, `applied`, `oa`, `interview`, `offer`, `rejected`.
- Entering `offer` sets `offerReceived` to true even if the request says false. Leaving `offer`
  keeps whatever the request sends.
- Text fields: `""` or null clears them. `companyName`/`jobTitle` are trimmed, at most 200
  characters. Caps are 50,000 characters for `jobDescription` and 20,000 for the notes.
- `jobUrl` and `companyWebsiteUrl` must be absolute http(s) URLs, because the UI renders them as links.
- Interviews: `type` is trimmed, 1–100 characters. `scheduledAt` is an instant with an offset
  (`Z` or `±hh:mm`); past values are allowed. At most 50 per application.
- On PUT, an interview with `id` updates that interview, one without `id` is added, and existing
  interviews that are not listed are deleted. On POST, `id` is not allowed.
- `resumeId` must be one of the user's live resumes. Otherwise the answer is 422 and nothing is saved.
- Unknown fields → 422, with a hint for old names (`appliedAt` → `appliedDate`). Read-only
  fields copied from a GET (`id`, `resumeName`, `statusHistory`, timestamps) are ignored.

Errors use `{ "error": { "code", "message" } }`:

| HTTP | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Body is not a JSON object, or a bad `q`/`status`/`sort` |
| 404 | `NOT_FOUND` | Missing, someone else's or malformed ID |
| 409 | `VERSION_CONFLICT` | Stale `rowVersion`, or a concurrent resume relink |
| 409 | `GENERATION_ACTIVE` | DELETE during an active AI generation |
| 422 | `VALIDATION_ERROR` | A field is missing or invalid, the resume is unusable, or an interview `id` does not belong to the application |

Plus 401/403/503/500 from `createApp`. A rejected request writes nothing; a PUT that fails in its
interview part rolls back the application change too.

**Differences from `endpoints.json` 1.11.0.** Following PRD §8.1 and Database Design §9 and
Appendix B, the confirmed PRD rules win over the older application schema. The API documentation
owner should update the contract:

| `endpoints.json` 1.11.0 | Implemented |
|---|---|
| `ApplicationStatus` with `interviewing`, `offered`, `withdrawn`, `accepted`; no OA | The six PRD statuses, the same values as `AiApplicationStatus` |
| `appliedAt` (date-time) | `appliedDate` (`YYYY-MM-DD`): PRD asks for a date, stored as `applied_date DATE` |
| `location` | Removed: not a PRD field and not stored |
| List `page`/`limit`, `pagination` | `q`/`status`/`sort` and `counts` (PRD FR-23), no pagination (PRD §11 leaves it open) |
| Interviews without IDs | `interviews[].id` in responses and optional on PUT, so edits keep identity (FR-07) |
| No offer flag, timeline or version | `offerReceived` (FR-06), `statusHistory` (FR-24), `rowVersion` + 409 `VERSION_CONFLICT` |
| — | `resumeName` for display; 422 for an unusable resume |


## Dashboard API (`/api/v1/dashboard`)

Owner: Zishi Yang. Code: `src/modules/dashboard/` (`time-window.ts`, `routes.ts`) on top of
Rongxin's `readDashboard()`. Mounted in `server.ts` through `businessRouter`, behind the same
origin check and `requireVerifiedUser` as the other business routes.

`GET /api/v1/dashboard?timeZone=America/Toronto` → 200:

```json
{
  "counts": { "total": 6, "byStatus": { "saved": 1, "applied": 1, "oa": 1, "interview": 1, "offer": 1, "rejected": 1 } },
  "offersEverReceived": 2,
  "interviewSessions": 5,
  "upcomingInterviews": {
    "timeZone": "America/Toronto", "start": "2026-10-29T04:00:00.000Z", "end": "2026-11-05T05:00:00.000Z",
    "items": [{ "id": "…", "applicationId": "…", "type": "Onsite", "scheduledAt": "…", "companyName": "Globex", "jobTitle": "Full-stack Developer" }]
  },
  "recentApplications": [{ "id": "…", "companyName": "…", "jobTitle": "…", "status": "offer", "appliedDate": null, "resumeId": null, "resumeName": null, "createdAt": "…" }]
}
```

- **Totals (FR-03).**
  - `counts` covers all of the user's applications, saved and rejected ones included. It has the
    same shape as the application list's `counts`, so `byStatus` can drive the clickable status chart.
  - `offersEverReceived` counts applications that ever reached Offer.
  - `interviewSessions` counts every interview round, not only the upcoming ones.
- **Next 7 days.**
  - `timeZone` is required. Send the browser's
    `Intl.DateTimeFormat().resolvedOptions().timeZone`.
  - The window runs from local midnight today (inclusive) to local midnight seven calendar dates
    later (exclusive). It is built from calendar dates, so it is 167 or 169 hours long when it
    crosses a daylight-saving change.
  - `start` and `end` are returned so the page can label the range. Items are in time order.
  - The zone is echoed as sent. IANA names in any letter case are accepted, and so are fixed
    offsets such as `+05:00`.
- **Recent applications.** The newest 5 (`RECENT_APPLICATIONS`), in the application-list summary
  shape.
- **Errors.** A missing, repeated or unknown `timeZone` → 400 `BAD_REQUEST`. Plus 401/403/503/500
  from `createApp`.
- **Field names** follow the Applications API (`jobTitle`, `type`, `scheduledAt`), not the column
  names `readDashboard()` returns.

**Proposals to agree with Justin** (not fixed by the PRD): the `timeZone` query parameter and the
response shape above, and showing 5 recent applications. `endpoints.json` has no Dashboard entry
yet.

## Resume storage and PDF parsing (R2 / PDF)

Owner: Jianye Zhou (progress and plan: [JIANYE_DEV_PLAN.md](../docs/JIANYE_DEV_PLAN.md)).
File rules: [PRD §5.2](../docs/PRD.md). Upload and delete transactions:
[Database Design §7.2–7.3](../docs/Database_Design.md).

**Status (2026-11-19).** The live R2 adapter test passed. The compiled server also passed upload, list, metadata, byte-identical PDF download, and deletion with a verified session, PostgreSQL and real R2. All four cleanup jobs reached `done`, R2 confirmed the objects were absent, and SIGTERM exited cleanly. Apply all migrations with `npm run migrate` before enabling the module. [Stage 2 results and samples](../docs/JIANYE_DEV_PLAN.md#phase-4-stage-2)

The resume HTTP test uses the startup router composition, real session cookies, migrated PostgreSQL, the PDF extractor and fake object storage. The workflow tests cover cleanup retries after restart and an insert that commits after a client timeout. [Resume HTTP test](tests/integration/resume-http.db.test.ts) · [Resume workflow tests](tests/integration/resume-workflow.db.test.ts)

### R2 setup

1. Create a **private** R2 bucket (keep `r2.dev` and public custom domains off).
2. Create an R2 API token with object read/write on that bucket only.
3. Fill in `.env`: `R2_ENDPOINT` (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`),
   `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.

Browsers never talk to R2 directly; PDFs are served through the authenticated backend.

**Startup behavior**

| R2 settings | Expected behavior |
|---|---|
| All four empty in development or test | Start the other routes, warn once and skip the resume routes and worker. |
| Partial or invalid settings in any environment, or empty in production | Fail startup with the setting name. Keep secret values out of logs. |
| All four valid | Mount the routes and start one worker sharing the main database pool. Startup checks the endpoint and bucket name locally. Storage operations check connectivity and credentials. During an R2 outage, uploads and file reads return 503. Lists, metadata and deletion can still succeed while PostgreSQL is available. Cleanup retries later. |

Use a single cleanup worker per database/bucket pair, including when developers share a dev environment. For the live adapter check, point the four settings at an isolated development bucket and run `R2_INTEGRATION_TEST=1 npm run test:r2`. Verify the test reports a pass. A missing flag or setting produces a skip.

### Files

| File | Purpose |
|---|---|
| `src/modules/resumes/routes.ts` | `createResumeRouter()`: the five `/api/v1/resumes` routes, upload parsing (multer, 2 MiB), error → HTTP mapping |
| `src/modules/resumes/service.ts` | `createResumeService()`: upload, list, get, download, remove. Takes a verified `userId`; no Express |
| `src/modules/resumes/cleanup-worker.ts` | `startCleanupWorker()`: deletes queued R2 objects with retries |
| `src/modules/resumes/repository.ts` | `ResumeRepository` and `StorageCleanupRepository` interfaces |
| `src/modules/resumes/postgres-repository.ts` | PostgreSQL implementations of both repositories |
| `src/modules/resumes/postgres-module.ts` | `createPostgresResumeModule()` wires the service and worker to the same repositories |
| `src/modules/resumes/postgres-routes.ts` | `mountPostgresResumeRoutes()` mounts `/resumes` on the business router and returns the worker starter |
| `src/modules/resumes/pdf-policy.ts` | `validateResumePdf()`: the PRD file rules |
| `src/integrations/object-storage/r2.ts` | `createR2Storage()`, `createObjectKey()` |
| `src/integrations/pdf/extractor.ts` | `createPdfExtractor()`: parses PDFs in a worker thread with a timeout and a concurrency limit |
| `src/config/env.ts` | `readR2Config()`: reads and checks the R2 variables |

The PDF worker is `worker.mts` (compiled to `.mjs`) because PDF.js is ESM-only; the rest of
the backend stays CommonJS, so don't convert the whole package to ESM for it.

### Mounting from server startup

The enabled branch in `src/server.ts` uses the main pool, one R2 client and one PDF extractor. The mount helper checks the auth context established by `createApp` before parsing multipart data.

```ts
const storage = createR2Storage(r2Config);
const startWorker = mountPostgresResumeRoutes(businessRouter, { pool, storage, pdf: createPdfExtractor() });
```

Startup passes the business router to `createApp` and keeps the handle from `startWorker()`. On shutdown it drains HTTP requests, awaits `worker.stop()`, closes the storage client, drains authentication and closes both pools.

### File rules

- **Rejected**: over 2 MiB, not a PDF, damaged, password-protected, more than 2 pages. Nothing is stored.
- **Accepted, `textStatus: "available"`**: at least 100 non-whitespace characters and text
  on every page. The extracted text is saved for the AI.
- **Accepted, `textStatus: "unavailable"`**: e.g. a scanned resume. Stored and linkable,
  but no text is saved; the frontend shows the AI warning from `textStatus`. Stored as
  `parse_status = 'text_unavailable'`.
- **Names**: if one of the user's live resumes already has the name, the upload is saved as
  `Name (2)`, then `Name (3)`, and so on. The response carries the saved name.

### HTTP errors

Body: `{ "error": { "code", "message" } }` (see `endpoints.json`).

| HTTP | `error.code` | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Missing `name` or `file`, or more than one file |
| 404 | `NOT_FOUND` | Missing, deleted or someone else's resume, or an id that isn't a UUID |
| 413 | `PDF_TOO_LARGE` | File over 2 MiB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Upload not sent as `multipart/form-data` |
| 422 | `VALIDATION_ERROR` | Name not 1–200 characters after trimming |
| 422 | `PDF_INVALID`, `PDF_TOO_MANY_PAGES`, `PDF_PASSWORD_PROTECTED` | File problems |
| 503 | `PDF_BUSY` (+ `Retry-After: 5`), `PDF_PROCESSING_FAILED`, `SERVICE_UNAVAILABLE` | Server-side, worth a retry |
| 500 | `INTERNAL_ERROR` | Bugs; details only in the server log |

Limits are constants in code: R2 timeout 30 s (`r2.ts`); PDF parse timeout 15 s,
2 parses at a time, 256 MB worker heap (`extractor.ts`); cleanup every 30 s, retries after
1 min, 5 min, 30 min, 2 h, then every 6 h (`cleanup-worker.ts`).

### Rules for code that touches resumes

- Never take a user ID or a storage key from the request.
- Linking a resume to an application goes through the application update, which is a
  **full replacement**: sending only `resumeId` would clear the other fields. The resume
  must belong to the same user, not be deleted, and be `succeeded` or `text_unavailable`,
  checked in the same transaction (resume row locked before the application).
- R2 objects of deleted resumes are removed only by the cleanup worker after the delete
  transaction commits. Never use a bucket lifecycle rule to expire resume objects.

### Known gaps

- Assumes one backend instance: the cleanup worker puts every `processing` job back to
  `pending` before each pass (Database Design §5.11). Running several instances needs the
  lease design in Database Design §5.7.
- Extracted text follows the PDF's internal order. The verified Word-source example and
  two-column LaTeX export read in section order. The Canva sample had readable text,
  but spaced headings appeared as separate letters and some text was out of visual order.
- A crash between the R2 write and the insert can leave an object with no row; bucket
  reconciliation is deferred (Database Design §7.2). Also deferred: per-user quotas and
  streamed downloads (files are read whole, ≤ 2 MiB).
- The team browser check is still pending. Sample PDFs for it: `tests/fixtures/resume-samples/`
  (two-column LaTeX, raster scan).

<a id="ai-copilot"></a>

## AI Copilot (`/api/v1/ai/...`)

Owner: Jianye Zhou ([progress](../docs/JIANYE_DEV_PLAN.md)). Design: [AI Design](../docs/AI_Design.md),
[Database Design §5.6–5.10, §7.4](../docs/Database_Design.md); contract: `endpoints.json`, tag "AI Copilot".
Code: `src/modules/ai/` (`routes.ts`; `context/` builds the prompt and history; the
`postgres-repository.ts` files hold the SQL; `generations/service.ts` runs a turn) and
`src/integrations/llm/openai.ts`.

| Route | Result |
|---|---|
| `GET /ai/applications?q=&status=` | Applications with their `workspaceId` (null if none yet), for the AI Copilot page and its New workspace picker (same query rules as the application list) |
| `PUT /applications/{id}/ai-workspace` | Creates or reuses the application's workspace, with its current materials |
| `GET /ai/workspaces/{id}`; `GET`/`POST /ai/workspaces/{id}/conversations` | Workspace; list conversations, or create an empty one (201) |
| `GET /ai/conversations/{id}` and `…/messages`, `…/generations[/{gid}]`, `…/material-snapshots/{sid}` | State, full history, attempts, and the material text an answer used |
| `PATCH /ai/conversations/{id}` with `{ title }` | Rename (trimmed, 1–80 characters); does not change `updatedAt` or the list order |
| `POST /ai/conversations/{id}/generations` with `{ content }`; `POST …/generations/{gid}/retry` | SSE: `generation.accepted`, `materials.synced`, `text.delta`…, then `generation.completed` or `generation.error` |

Before the stream opens, errors are JSON: 400, 404 (missing, malformed or another user's ID), 409
`GENERATION_ACTIVE` / `RETRY_CONFLICT`, 503 `AI_SERVICE_UNAVAILABLE` (database down or no API key).
After it opens they arrive as `generation.error` with a stage and one of `MATERIAL_REFRESH_FAILED`,
`CONTEXT_CAPACITY_EXCEEDED`, `GENERATION_FAILED`, `GENERATION_INTERRUPTED`,
`MESSAGE_PERSISTENCE_FAILED`. The input is always kept, partial replies never are, and only the
latest input's failed or interrupted attempt can be retried.

- Every turn sends all six current materials (resume text, JD, company, position, website URL,
  company notes; never personal notes) and snapshots them. Replies based on older versions are tagged.
- Sizes are estimated tokens: 128,000 per request. Older turns are summarized once the unsummarized
  history reaches 64,000, keeping up to 16,000 verbatim ([AI Design §4.3](../docs/AI_Design.md)).
  Each model call stops after 30 s without text or 120 s in all. Replies have at most 4,000
  output tokens, summaries 800.
- A conversation's title is the first sentence of its first message, up to 80 characters, until
  the user renames it. Workspaces are not renamed; they show the company and position.
- On a turn that compresses history, `materials.synced` arrives after the summary call (about 5 s).
- Single instance: at startup, runs left `preparing` or `streaming` are marked interrupted.
- Tests use a fake model (`tests/fakes/llm.ts`); none call OpenAI.

<a id="merge-notes"></a>

## Merge notes: `main` (4bc6cb0) into `feat/authentication`

Owner: Zishi Yang, 2026-11-18. Merging Rongxin's PostgreSQL work from `main` into the auth
branch conflicted in four files. This section records how each was resolved and what else had
to change.

### 1. `backend/src/db/pool.ts`: `main`'s version

| | `main` (kept) | `feat/authentication` (dropped) |
|---|---|---|
| Signature | `createPool(env = process.env)`, URL checked by `readDatabaseUrl()` | `createPool(connectionString)` |
| Types | `export type Db = Pool \| PoolClient` | none |
| Idle-client `error` listener | Logs the whole error | `watchIdleErrors(pool)`, logs only the code |

`main`'s file is used unchanged. Two places outside the conflict had to follow:

- `src/server.ts` calls `createPool({ DATABASE_URL: environment.databaseUrl })`, so the URL
  checked at startup is the one that is connected.
- `src/modules/auth/auth.ts` no longer imports `watchIdleErrors`. At merge time its separate
  rate-limit pool (`new pg.Pool(...)`) got its own `error` listener. The later auth refactor
  replaced that: `server.ts` now creates the rate-limit pool with `createPool()` as well, so
  both pools share `main`'s listener.

Idle-client errors are now logged in full, as the whole error object. A PostgreSQL restart
produces about 100 lines per idle connection, including the client's user, host and database
name. The password is not printed (`pg` keeps it non-enumerable). A shorter log line is a
possible follow-up for the owner of `pool.ts`.

### 2. `backend/src/db/transaction.ts`: this branch's version, with `main`'s rollback handling

**Conflict.** Both sides gave `withTransaction(pool, callback)` a `pool` parameter and discard
the client when `ROLLBACK` fails. They differ in three ways:

| | `main` | `feat/authentication` |
|---|---|---|
| COMMIT result | Not checked | Throws unless PostgreSQL answers `COMMIT` |
| Failed ROLLBACK | `release(true)` and logs the rollback error | `release(rollbackError)`, no log |
| `Database` class | Absent | Present; the auth code shares one transaction through it |

**Resolution.** This branch's file, with `main`'s failed-ROLLBACK handling. `withTransaction` is now:

```ts
export async function withTransaction<T>(pool: Pool, callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard: true | undefined;
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    const commit = await client.query("COMMIT");
    if (commit.command !== "COMMIT") throw new Error("PostgreSQL rolled back an aborted transaction");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      discard = true;                       // never return a connection in an unknown state
      console.error("Transaction rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
```

The `Database` class is unchanged.

The COMMIT check is kept because a callback might catch a failed statement, for example in
the nested `inTransaction` calls of the application repository. PostgreSQL has then aborted the
transaction and answers COMMIT with ROLLBACK. Without the check this was reported as a
success although nothing was written.

**Test changes** in `tests/unit/db.test.ts` (from `main`):

- The mock client in "a successful transaction commits and releases the client once" now returns
  `{ command }` like a real `pg` client. The old mock returned `undefined`, which the COMMIT check
  rejects.
- The two rollback tests are unchanged: they still expect `release(true)` and the logged
  `rollbackError`.
- New test "a COMMIT answered with ROLLBACK is reported as a failure, not a success".

### 3. `backend/package.json` scripts: this branch's runner, `main`'s migrate script

| Script | Result | Why |
|---|---|---|
| `test` | This branch: unit **and** contract tests | The auth contract tests live in `tests/contract/` |
| `test:db` | `node --env-file-if-exists=.env scripts/test-with-postgres.mjs` | `main`'s glob (`integration/*.db.test.js`) skipped the auth integration tests. `main`'s version also required `TEST_DATABASE_URL`; this one uses it when set (including from `.env`) and otherwise starts a disposable cluster |
| `migrate` | `main`'s `scripts/migrate.mjs` | Validates `DATABASE_URL`, one transaction, `--dry-run` |
| `migrate:down` | Kept from this branch | `main` had none |
| `test:r2` | Unchanged (identical on both sides) | |

`scripts/test-with-postgres.mjs` now skips `r2.test.js`. Because `test:db` loads `.env`, an
`R2_INTEGRATION_TEST=1` there would otherwise make the database suite touch a real bucket.
The live check stays in `npm run test:r2`. Dependencies did not change, so `package-lock.json`
did not conflict.

### 4. `backend/README.md`: both sides combined

| Hunk | Result |
|---|---|
| Command table | This branch's rows (`start`, `dev`, `migrate:down`), plus `npm run migrate -- --dry-run`; `test:db` described as in item 3 |
| Sections after the table | Both kept: "Authentication and authorization" with [Checks](#checks), then `main`'s "PostgreSQL setup and tests", "Application and interview repositories" and "Application list and Dashboard reads". `main`'s `TEST_DATABASE_URL`-only paragraph is merged into Checks |
| Resume status | `main`'s text, plus a pointer to the mounting rule |
| Mounting example | Rewritten (below) |
| Known gaps | Both old lines were out of date. Replaced by "`server.ts` does not mount the resume routes yet" |

**Why the mounting example was rewritten.** `main` documented
`mountPostgresResumeRoutes(app, { authenticate: requireVerifiedUser(authentication) })`.
With `createApp` this does not work:

- It adds `/api/v1/resumes` to `app` after `createApp()` has returned, which places it behind the
  final 404 handler, so every resume request gets 404.
- In any order it bypasses the `/api/v1` origin (CSRF) check and reads the Session twice.

`main`'s HTTP test does not catch this because it uses test middleware on a bare Express app.
[Phase 4, Stage 1](../docs/JIANYE_DEV_PLAN.md#phase-4-stage-1) resolved this by making
`mountPostgresResumeRoutes` take the business router and mount at `"/resumes"`.
