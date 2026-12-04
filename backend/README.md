# JobFlow AI Backend

Express and TypeScript API for JobFlow AI. To install and run the whole project, follow the [Development Guide](../README.md#development-guide). This file covers what is specific to the backend.

## Commands

Run these from `backend/`.

| Command | What it does |
|---|---|
| `npm run dev` | Builds and starts the API. It does not reload; restart it after a change |
| `npm run migrate` | Applies pending migrations. Add `-- --dry-run` to list them |
| `npm run migrate:down` | Rolls back the latest migration. This can delete data |
| `npm run seed` | Creates the demo account and resets its data (needs R2) |
| `npm run typecheck` | Type-checks the source and tests |
| `npm test` | Unit and contract tests, without a database |
| `npm run test:db` | All tests, including PostgreSQL, on temporary databases |
| `npm run test:r2` | Live R2 check. Runs only with `R2_INTEGRATION_TEST=1` |

## Local configuration

Copy `.env.example` to `.env`. Git ignores `.env`, and an exported variable overrides it. Startup stops with the name of any invalid setting and never prints its value.

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL address, including the database name |
| `TEST_DATABASE_URL` | Server for `test:db`; its role must be allowed to create databases. If empty, the script tries to start a temporary server |
| `NODE_ENV`, `PORT` | `development` and `3000` for local use |
| `BETTER_AUTH_URL` | This API's own address, used in email links |
| `BETTER_AUTH_SECRET` | Private random value of at least 32 characters |
| `AUTH_TRUSTED_ORIGINS` | Exact frontend address(es), separated by commas |
| `AUTH_SESSION_SECONDS` | Session lifetime; 7 days by default |
| `AUTH_EMAIL_*` | Limits on verification and reset emails |
| `AUTH_COOKIE_SAME_SITE` | `lax` for local use |
| `TRUST_PROXY_HOPS` | `0` unless the API runs behind known proxies |
| `GOOGLE_*`, `GITHUB_*` | Optional social sign-in. Set the ID and secret together |
| `SMTP_*` | Mail server; the defaults match Mailpit |
| `R2_*` | Cloudflare R2. Set all four, or none to turn off resumes in development |
| `OPENAI_API_KEY`, `AI_MODEL` | AI replies. Without a key, sending a message answers 503 |
| `AI_COMPRESS_AT_TOKENS`, `AI_HISTORY_WINDOW_TOKENS` | History limits; leave empty for the defaults |
| `SEED_EMAIL`, `SEED_PASSWORD` | Demo account. The password is read only when the account is created |

In production, all origins must use HTTPS and R2 is required. For social sign-in, register `<BETTER_AUTH_URL>/api/auth/callback/google` or `/github` with the provider.

## Code layout

| Folder | Contents |
|---|---|
| `migrations/` | Schema changes, applied in file-name order |
| `src/config/` | Environment loading and checks |
| `src/db/` | Connection pool and transactions |
| `src/http/` | Session, ownership and origin checks |
| `src/integrations/` | R2, PDF, email and OpenAI adapters |
| `src/modules/` | Auth, applications, resumes, dashboard and AI features |
| `tests/` | Unit, contract and integration tests |

In most modules, `routes.ts` handles HTTP, `service.ts` holds the rules and `postgres-repository.ts` holds the SQL. `src/server.ts` connects the parts.

## API

[endpoints.json](../docs/endpoints.json) is the full contract. Business routes are under `/api/v1` and require a signed-in user with a verified email. Writes must also come from a trusted origin. Missing records and other users' records both answer 404. Errors are `{ "error": { "code", "message" } }`, except under `/api/auth`, which uses Better Auth's `{ "code", "message" }`.

## AI Copilot

Every turn sends the application's current materials and saves a snapshot of each. Older conversation turns are summarized when the history grows long. Replies stream as Server-Sent Events; a partial reply is never saved, and the latest failed or stopped attempt can be retried. See [AI Design](../docs/AI_Design.md).

## Resume storage

The R2 bucket must stay private; browsers download files through the API. Deleting a resume queues its file, and a background worker removes it with retries. Do not add a bucket lifecycle rule that expires files. See [Database Design](../docs/Database_Design.md) for the transactions.

## Limitations

The cleanup worker and AI recovery assume one backend instance. A crash between storing a PDF and saving its record can leave an unused file in R2. Extracted text follows the PDF's internal order, so some designed resumes read out of order.
