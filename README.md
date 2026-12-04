# JobFlow AI

JobFlow AI is a web application for managing a job search and preparing for interviews. It keeps each application together with its resume, job description, notes and interview dates, and gives each one its own AI workspace.

This is the final report for ECE1724 (Fall 2026). To run the project, see the [Development Guide](#development-guide).

## Team Information

<!-- TODO: fill in student numbers and preferred email addresses. -->

| Name | Student number | Email |
|---|---|---|
| Rongxin Bi | TODO | TODO |
| Justin Smith | TODO | TODO |
| Zishi Yang | TODO | TODO |
| Jianye Zhou | TODO | TODO |

## Video Demo

Video link: TODO

## Motivation

The idea came from our own job searches. An applicant may have dozens of applications open, several versions of a resume, and interviews at different stages. The records usually sit in a spreadsheet, the resumes in a folder, and any AI-assisted practice in a chat window that knows nothing about either.

The cost shows up when an interview invitation arrives. It may come weeks after the application, when the posting has been taken down and it is no longer obvious which resume was sent. The applicant has to find those materials and paste them into a chat again, while earlier feedback sits in another conversation.

JobFlow AI is for students, recent graduates and early-career applicants in this situation. It stores the materials for each role once for both tracking and practice. Earlier practice stays attached to the job it was for.

## Objectives

We set out to build a multi-user application that shows the state of a job search at a glance, keeps a complete record of every application, and uses that record to help with interview preparation.

These goals came with technical requirements. A user must never reach another user's data. Uploaded files must stay private and be checked before they are stored. An AI answer must use the current version of the materials, and the user must be able to see which version it used. Failures such as a dropped stream or a storage outage should not leave half-finished data.

RAG, voice interviews and automatic grading were out of scope. The optional company-website reading from our proposal was not built.

## Technical Stack and Architecture

We used the **separate frontend and backend** option: a React client and an Express server, both in TypeScript, communicating through a REST API.

```mermaid
flowchart LR
    Browser["React client"] -->|"REST and streamed replies"| API["Express API"]
    API --> DB[("PostgreSQL")]
    API --> R2["Cloudflare R2"]
    API --> LLM["OpenAI API"]
    API --> Mail["SMTP server"]
```

The browser only talks to the Express server, which holds every credential and applies the access rules. In development, Vite forwards `/api` requests to it.

| Part | Technology |
|---|---|
| Frontend | React 19, React Router, Vite, Tailwind CSS 4, shadcn/ui components |
| Backend | Node.js 26, Express 5, TypeScript |
| Database | PostgreSQL, `pg` with parameterized SQL, `node-pg-migrate` |
| Authentication | Better Auth with sessions stored in PostgreSQL |
| File storage and parsing | Cloudflare R2 through the AWS S3 SDK, PDF.js |
| AI | Vercel AI SDK with an OpenAI model |
| Email | Nodemailer over SMTP |

The code is organized as follows:

```text
backend/
  migrations/         database schema, applied in order
  seeds/              demo data
  src/modules/        auth, applications, resumes, dashboard, ai
  src/integrations/   R2, PDF, email and LLM adapters
  tests/              unit, contract and integration tests
frontend/
  src/routes/         pages
  src/components/     shared components, including the AI chat
  src/lib/            API helpers
docs/                 requirements, design documents and OpenAPI file
```

### Main design decisions

**Plain SQL instead of an ORM.** Much of the backend depends on row locks and transactions. Deleting a resume, for example, has to unlink it from every application and queue its file for removal in one step. Our team is more comfortable writing and reviewing that as SQL. The tradeoff is more mapping code.

**Materials are loaded by the server, not by model tools.** Our first design let the model fetch the resume and job description through function calls. We dropped it because every turn needs all of them, they are small, and version checks have to be reliable. The backend now reads them in one snapshot per turn. This costs some extra input tokens but removes a model round trip and the chance that the model skips a call.

**Streaming over a POST request.** Replies use Server-Sent Events, but the browser's `EventSource` only supports GET. The client reads the response body directly. This replaced the AI SDK's React hooks we had planned for, since our stream also carries events for material changes and saved state.

**One backend process.** Interrupted AI replies are recovered at startup and one worker removes deleted files. Both assume a single server instance. Running several would need the lease design in the [database document](docs/Database_Design.md).

The REST API is described in an [OpenAPI 3.1 file](docs/endpoints.json). Two parts are documented elsewhere: the dashboard in the [backend README](backend/README.md) and social sign-in in the [authentication notes](docs/Auth_Implementation.md). The [requirements](docs/PRD.md) and [AI design](docs/AI_Design.md) give further detail.

## Features

### Application tracking

Users create, view, edit and delete applications. Each one stores the role, status, job description, links, notes, linked resume and up to 50 interviews. The six statuses are Saved, Applied, Online assessment, Interview, Offer and Rejected, and the server records every status change. The list can be searched by company or position, filtered by status and sorted.

Edits carry a version number, so a save based on an outdated copy is rejected instead of overwriting the newer one.

### Dashboard

The dashboard shows total applications, interview sessions and offers received, a clickable status breakdown, interviews in the next seven days, and the five newest applications. The seven-day window follows the user's time zone.

### Accounts and access control (advanced feature)

Registration requires email verification before the first sign-in. Sessions use HttpOnly cookies and last seven days; because they live in PostgreSQL, revoking one takes effect immediately. Every `/api/v1` request checks the request origin, the session and the verified email. Queries are scoped to the signed-in user, and another user's record returns the same 404 as one that does not exist.

### Resume storage and PDF processing (advanced feature)

Resumes are uploaded to a private R2 bucket and downloaded through the backend, so there are no public file links. Before storing a file, the server checks that it is a readable PDF of at most 2 MiB and two pages, and extracts its text in a worker thread with time and memory limits.

A scanned PDF with no usable text can still be stored and linked, but it is marked as unreadable and the AI says so instead of guessing. Deleting a resume unlinks it from its applications in one transaction, and a background worker removes the file from R2 with retries.

### AI interview copilot (advanced feature, external API)

Each application has one workspace with any number of separate conversations. They share the application's materials but not each other's history. Personal notes are never sent to the model.

On every turn, the server computes a fingerprint of each material. When one has changed since the last answer, the model receives the new text with a notice of what changed, and the interface marks older answers as based on earlier materials. Users can open any answer to see the exact text it used.

Replies stream as they are generated. If a reply is stopped or fails, the question is kept and can be retried without being duplicated, and the partial reply is not saved as an answer. In long conversations, older turns are summarized and the most recent ones stay word for word.

### How this meets the course requirements

The frontend uses TypeScript, React, Tailwind CSS and shadcn/ui with responsive layouts. The TypeScript backend uses PostgreSQL and R2 and exposes a documented REST API. We implemented three advanced features where two are required: authentication and authorization, file processing, and an external AI service.

### Current limitations

<!-- TODO: the frontend is still in progress. Update before submission. -->

Some backend features do not have a page yet: Google and GitHub sign-in, password reset by email, resending a verification email, and the status-history timeline. Conversations cannot be deleted. Text from heavily designed resumes can be extracted out of order.

## User Guide

<!-- TODO: add screenshots once the frontend is final. -->

The interface uses the short product name "JobFlo.AI".

### Create an account and sign in

Select **Login** in the navigation bar, switch to **Register**, and enter a name, email and password of at least eight characters. Open the link in the verification email within 15 minutes. It signs you in and takes you to the dashboard.

The **Account** page shows your details and lets you change your password. The sun or moon icon switches between light and dark mode.

### Upload a resume

Open **Resumes**, select **Upload a Resume**, enter a name and choose a PDF. Its card shows how many jobs use it and whether its text could be read, with buttons to download or delete the file. Deleting asks for confirmation and tells you how many applications will lose the link.

### Add and manage applications

Open **Applications** and select **New Application**. Only the company name and job title are required. Add a job description and choose or upload a resume, since the AI relies on them most. Use **Add interview** for each round.

Select a card to open the application. To change its status, choose a new one and select **Update status**. Use **Edit application** for everything else. **Delete application** permanently removes it with its interviews and AI conversations; the resume stays in your library.

### Check progress

The **Dashboard** summarizes everything. Select a status to see the matching applications, or an upcoming interview to open its application.

### Prepare with the AI copilot

Open an application and select **AI Interview Assistant**, or open **AI Copilot** and select **New workspace**. The top of the workspace shows which materials are available. A cross means one is missing, and a warning means a resume could not be read.

Select **New conversation** and type a message, or select a shortcut such as **HR mock interview**. A shortcut only fills in the text box, so you can edit it before sending. Use **Stop** to end a reply early and **Retry** to ask again. Open **Materials used for this reply** to see what an answer was based on.

If you edit the application or link a different resume, the next answer in any conversation uses the new version.

## Development Guide

**Credentials sent to TA.** The R2 and OpenAI values are not in this repository. Use the ones we sent or create your own in steps 4 and 5.

The commands below are for macOS and for Ubuntu, including Ubuntu in WSL on Windows. We developed with Node.js 26.13 and PostgreSQL 18.6. Ports 3000, 5173, 1025 and 8025 must be free.

### 1. Install the tools

Install **Node.js 26** from [nodejs.org](https://nodejs.org/en/download) or with [nvm](https://github.com/nvm-sh/nvm). With nvm:

```bash
nvm install 26
```

Check the version. It must start with `v26`:

```bash
node -v
```

Next, install PostgreSQL and [Mailpit](https://mailpit.axllent.org/), a local inbox that catches the verification emails.

On macOS, with [Homebrew](https://brew.sh):

```bash
brew install postgresql@18 mailpit
brew link --force postgresql@18
brew services start postgresql@18
```

On Ubuntu or WSL:

```bash
sudo apt update
sudo apt install -y postgresql curl git
sudo service postgresql start
curl -sL https://raw.githubusercontent.com/axllent/mailpit/develop/install.sh | sudo bash
```

### 2. Get the code and install dependencies

```bash
git clone https://github.com/ECE1724-Team/ECE_1724_finalproject.git
cd ECE_1724_finalproject
npm ci --prefix backend
npm ci --prefix frontend
```

### 3. Create the databases and the configuration file

Create one database for the application and one for the tests. On macOS, no password is needed:

```bash
createdb jobflow_dev
createdb jobflow_test
```

On Ubuntu, create a role first. The first command asks you to choose a password for it:

```bash
sudo -u postgres createuser --createdb --pwprompt jobflow
sudo -u postgres createdb -O jobflow jobflow_dev
sudo -u postgres createdb -O jobflow jobflow_test
```

Copy the configuration template:

```bash
cp backend/.env.example backend/.env
```

Generate a secret for signing sessions:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Open `backend/.env` in an editor and set these three lines, pasting the generated value in place of `<secret>`. On macOS:

```dotenv
BETTER_AUTH_SECRET=<secret>
DATABASE_URL=postgresql://localhost:5432/jobflow_dev
TEST_DATABASE_URL=postgresql://localhost:5432/jobflow_test
```

On Ubuntu, set the secret the same way, but put the role and its password in the two URLs. URL-encode any special characters in the password:

```dotenv
DATABASE_URL=postgresql://jobflow:<password>@localhost:5432/jobflow_dev
TEST_DATABASE_URL=postgresql://jobflow:<password>@localhost:5432/jobflow_test
```

The other values already work for local development. The SMTP settings point to Mailpit, and the frontend address is `http://localhost:5173`. The [backend README](backend/README.md#local-configuration) explains each variable. Git ignores `.env`.

### 4. Configure cloud storage

Resume upload needs a Cloudflare R2 bucket. If you are using our credentials, paste the four `R2_` values into `backend/.env` and go to step 5.

To create your own bucket, sign in to the [Cloudflare dashboard](https://dash.cloudflare.com), open R2 and create a bucket. Leave public access off. Then create an R2 API token with **Object Read & Write** permission for that bucket only. Cloudflare shows the access key and secret once. Fill in:

```dotenv
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_BUCKET_NAME=<bucket-name>
R2_ACCESS_KEY_ID=<access-key-id>
R2_SECRET_ACCESS_KEY=<secret-access-key>
```

No CORS rule is needed because the browser never contacts R2. If all four values are empty, the server starts without the resume routes. If only some are set, it refuses to start.

### 5. Configure the AI service

Paste an OpenAI API key into `backend/.env`:

```dotenv
OPENAI_API_KEY=<api-key>
AI_MODEL=gpt-6-luna
```

The key must have access to the model named in `AI_MODEL`. Without a key, workspaces still open, but sending a message returns an error saying the service is unavailable.

Leave the `GOOGLE_` and `GITHUB_` values empty. They are only needed for social sign-in, which has no button in the interface yet.

### 6. Create the tables

```bash
npm run migrate --prefix backend
```

The last line should be `Migrations complete!`. Run it again after pulling new code.

### 7. Start the application

Use three terminals, each opened at the repository root. First, the mail catcher:

```bash
mailpit
```

Second, the backend. Wait for `JobFlow API listening on port 3000`:

```bash
npm run dev --prefix backend
```

Third, the frontend:

```bash
npm run dev --prefix frontend
```

Open <http://localhost:5173>. Use `localhost` and not `127.0.0.1`, because the server only trusts that exact address. Emails appear at <http://localhost:8025>. Stop a process with Ctrl+C. Restart the backend after changing its code or `.env`.

### 8. Load demo data (optional)

The seed script creates a verified account, 15 fictional applications, three resumes and three AI workspaces. It needs R2 and replaces the demo account's earlier data each time it runs.

The script reads three PDFs from a `resume` folder at the repository root, which is not in Git. Create it from the sample files; their text will not match the demo profile.

```bash
mkdir -p resume
cp backend/tests/fixtures/resume-samples/latex-two-column.pdf resume/Software_Engineer.pdf
cp backend/tests/fixtures/resume-samples/latex-two-column.pdf resume/Machine_Learning_Engineer.pdf
cp backend/tests/fixtures/resume-samples/raster-scan.pdf resume/Data_Engineer.pdf
```

Set `SEED_PASSWORD` in `backend/.env` to a password of at least eight characters, then run:

```bash
npm run seed --prefix backend
```

Sign in as `avery.whitlock@example.com` with that password.

### 9. Run the automated checks

No cloud credentials are needed. Type-check the backend and run its offline tests:

```bash
npm run typecheck --prefix backend
npm test --prefix backend
```

Run the full suite against PostgreSQL. It connects through `TEST_DATABASE_URL` and creates and drops its own temporary databases:

```bash
npm run test:db --prefix backend
```

Build and lint the frontend:

```bash
npm run build --prefix frontend
npm run lint --prefix frontend
```

The offline run passes 132 tests and the full run passes 225. Linting prints a few warnings but no errors. The tests use local stand-ins for R2, OpenAI and email delivery, so the next step covers the real services.

### 10. Verify the main workflows by hand

The sample PDFs are in `backend/tests/fixtures/resume-samples/`.

1. **Access control.** While signed out, run `curl -i http://localhost:3000/api/v1/applications`. The response is 401. Opening <http://localhost:5173/dashboard> in the browser redirects to the login page.
2. **Registration.** Register a new account and try to sign in before verifying; it is refused. Open the email in Mailpit and follow its link. You arrive at the dashboard, signed in.
3. **Resume upload.** Upload `latex-two-column.pdf`; its card shows that text extraction is available. Upload `raster-scan.pdf`; it is accepted but marked unavailable. A text file renamed to `.pdf` is rejected. Download the first file and check that it opens.
4. **Application.** Create an application with a job description, the readable resume and an interview tomorrow. The dashboard totals and upcoming interviews include it. Change its status and confirm that the list filter follows.
5. **Conflicting edits.** Open the application in two tabs and select **Edit application** in both. Save a change in the first, then in the second. The second save is rejected and asks you to reload.
6. **AI reply.** Open the AI workspace, start a conversation and ask for a resume review. The reply streams in. Reload the page and confirm that it is still there.
7. **Changed materials.** Edit the job description, return to the conversation and send another message. A notice says the job description was updated, and the first reply is marked as based on earlier materials.
8. **Stop and retry.** Send a message, select **Stop**, then **Retry**. Your question appears only once.
9. **User isolation.** Copy the application's URL, sign in as a second user in a private window and open it. The page reports that it was not found.
10. **Deletion.** Delete the resume. The application remains with no resume. If you use your own bucket, the file disappears from it within about a minute.

### Common problems

If the backend prints `Missing auth tables`, run step 6. If it names an invalid setting, correct that line in `backend/.env` and restart.

If sign-in or saving fails with an origin error, check the address bar. When port 5173 is taken, Vite moves to another port that the backend does not trust. Free the port and restart the frontend.

If no verification email arrives, make sure Mailpit is running and register again with a different address. After a "too many requests" error, wait before trying again.

## Deployment Information

The project is not deployed. It runs locally by following the Development Guide, with R2 and OpenAI as the only remote services.

## AI Assistance & Verification (Summary)

TODO

## Individual Contributions

The Git log has the full history. Zishi Yang also appears there as Jasonyang and Jasonyang233.

**Rongxin Bi** was responsible for the database. Rongxin wrote the schema design, the business and AI migrations, the connection pool, and the PostgreSQL repositories for applications, interviews, resumes and dashboard queries. This included resume and application locking and the database test fixtures.

**Justin Smith** built the non-AI frontend: login and registration, navigation, dashboard, application list, forms and detail pages, resume pages, interview editing, dark mode, and consistent error messages. Justin also wrote the first OpenAPI specification and added the account page and password change.

**Zishi Yang** built authentication and authorization on Better Auth, including its migrations, verification and reset emails, rate limits, session checks, ownership checks and the Google and GitHub backend. Zishi also wrote the HTTP routes and validation for applications, the dashboard API with its time-zone handling, and the authentication documentation.

**Jianye Zhou** wrote the requirements document and AI design and set up the project structure. Jianye built the R2 storage and PDF processing, the resume service and cleanup worker, and the AI copilot on both the backend and frontend, covering material versioning, context assembly, streaming, retry and history compression. Jianye also wrote the demo seed.

## Lessons Learned and Concluding Remarks

**Settle the API contract first.** Our first API file was written before the requirements settled, and it used status names and fields that the requirements later changed. The backend followed the requirements while the frontend still used the old names, and the pages had to be updated. We should have settled the shared names before splitting up the work.

**Integrate shared code early.** The authentication and database branches each had their own transaction helper, and both were reasonable alone. While combining them, we had to account for PostgreSQL answering `COMMIT` with a rollback when an earlier error was caught. Without a check, a request could report success with nothing saved. A test now covers this.

**Plan for model calls to fail.** Getting text to stream was the easy part of the AI work. More of it was about what happens when a user closes the tab, sends twice, or changes a resume between questions. Storing each reply attempt as a database record with a clear state made those cases manageable.

With more time, we would support several backend instances and add automated browser tests. The main idea works as we intended: a user can save an application, come back weeks later, and begin practising with the right materials already in place.
