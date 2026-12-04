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
resume/               fictional resumes for the demo data
```

### Main design decisions

**Plain SQL instead of an ORM.** Much of the backend depends on row locks and transactions. Deleting a resume, for example, has to unlink it from every application and queue its file for removal in one step. Our team is more comfortable writing and reviewing that as SQL. The tradeoff is more mapping code.

**Materials are loaded by the server, not by model tools.** Our first design let the model fetch the resume and job description through function calls. We dropped it because every turn needs all of them, they are small, and version checks have to be reliable. The backend now reads them in one snapshot per turn. This costs extra input tokens but removes a model round trip and the risk of a skipped call.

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

**Credentials sent to TA.** We emailed the TA a password-protected archive containing a ready-to-use configuration file, `jobflow.env`, with the Cloudflare R2 (cloud storage) and OpenAI credentials. Everything else runs on your machine.

### 1. Install the tools

You need [Node.js 26](https://nodejs.org/en/download), PostgreSQL, and [Mailpit](https://mailpit.axllent.org/), a local inbox for the verification emails. Check that `node -v` starts with `v26`, then install the other two.

On macOS, with [Homebrew](https://brew.sh):

```bash
brew install postgresql@18 mailpit
brew link --force postgresql@18
brew services start postgresql@18
```

On Ubuntu, or WSL on Windows:

```bash
sudo apt update && sudo apt install -y postgresql curl git
sudo service postgresql start
curl -sL https://raw.githubusercontent.com/axllent/mailpit/develop/install.sh | sudo bash
```

### 2. Create the database

On macOS:

```bash
psql postgres -c "CREATE ROLE jobflow LOGIN CREATEDB PASSWORD 'jobflow'" -c "CREATE DATABASE jobflow_dev OWNER jobflow"
```

On Ubuntu or WSL:

```bash
sudo -u postgres psql -c "CREATE ROLE jobflow LOGIN CREATEDB PASSWORD 'jobflow'" -c "CREATE DATABASE jobflow_dev OWNER jobflow"
```

### 3. Get the code

```bash
git clone https://github.com/ECE1724-Team/ECE_1724_finalproject.git
cd ECE_1724_finalproject
npm ci --prefix backend
npm ci --prefix frontend
```

Run all remaining commands from this folder.

### 4. Add the configuration

The backend reads its settings from `backend/.env`. If you have already saved our file there under that name, go to step 5.

**With the archive from our email**, put `jobflow.env` in the project folder (the one containing `backend` and `frontend`) and run this command, which moves and renames it. Nothing needs editing.

```bash
mv jobflow.env backend/.env
```

**Without the archive**, copy the template:

```bash
cp backend/.env.example backend/.env
```

Then open `backend/.env` and fill in these existing lines:

```dotenv
DATABASE_URL=postgresql://jobflow:jobflow@localhost:5432/jobflow_dev
TEST_DATABASE_URL=postgresql://jobflow:jobflow@localhost:5432/postgres
BETTER_AUTH_SECRET=<any random string of at least 32 characters>
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_BUCKET_NAME=<bucket name>
R2_ACCESS_KEY_ID=<access key>
R2_SECRET_ACCESS_KEY=<secret key>
OPENAI_API_KEY=<key>
SEED_PASSWORD=<at least 8 characters, for the demo account>
```

For the R2 values, create a private bucket and an API token with **Object Read & Write** permission in the [Cloudflare dashboard](https://dash.cloudflare.com). The [backend README](backend/README.md#local-configuration) describes every variable.

### 5. Create the tables

```bash
npm run migrate --prefix backend
```

It should end with `Migrations complete!`.

### 6. Start the application

Open two terminals in the project folder and leave both running. In the first, start the backend and wait for `JobFlow API listening on port 3000`:

```bash
npm run dev --prefix backend
```

In the second, start the frontend:

```bash
npm run dev --prefix frontend
```

The application is now at <http://localhost:5173>.

### 7. Sign in

Choose one of the two options below.

#### Option A: Use the demo account (quickest)

1. Check that `SEED_PASSWORD` in `backend/.env` is set. It becomes the account's password and is only read the first time.

2. In a new terminal in the project folder, create the account and its sample data. Running this again resets the data:

   ```bash
   npm run seed --prefix backend
   ```

3. Open <http://localhost:5173/login> and sign in as `avery.whitlock@example.com` with that password. The account has 15 applications, three AI workspaces and the resumes from the `resume` folder.

#### Option B: Register your own account (starts empty)

1. In a new terminal, start Mailpit, which catches the verification email, and leave it running:

   ```bash
   mailpit
   ```

2. Open <http://localhost:5173/login> and select **Register**. Enter a name, any email address and a password of at least eight characters, then select **Create account**.

3. Open the inbox at <http://localhost:8025> and follow the link in the verification email within 15 minutes. You are signed in and taken to the dashboard.

### 8. Verify that it works

Run the automated checks. All 225 backend tests should pass; they use temporary databases and local stand-ins for R2, OpenAI and email.

```bash
npm run test:db --prefix backend
npm run build --prefix frontend
```

Then register a new account (option B) and try the main workflows in the browser. The `resume` folder has fictional PDFs to upload.

1. **Accounts.** Signing in before verifying the email is refused. The link in the email signs you in and opens the dashboard.
2. **Cloud storage.** Upload the Software Engineer resume: its text is marked available. Upload the one named `(Image-type)`: it is accepted but marked unavailable. Download the first file and open it.
3. **Applications.** Create an application with a job description, the first resume and an interview tomorrow. It appears in the list and on the dashboard.
4. **AI copilot.** Open its AI workspace and ask for a resume review. The reply streams in and is still there after a reload.
5. **Changed materials.** Edit the job description and send another message. A notice reports the change, and the first reply is marked as based on earlier materials.
6. **Stop and retry.** Send a message, select **Stop**, then **Retry**. Your question appears only once.
7. **Conflicting edits.** Edit the application in two tabs and save both. The second save is rejected.
8. **User isolation.** Sign in as another user in a private window and open the application's URL. It is not found.

### Common problems

- **Backend does not start:** it names the setting to fix in `backend/.env`. For `Missing auth tables`, run step 5.
- **Resumes or AI do not work:** check the backend output for `R2 settings are empty` or `OPENAI_API_KEY is empty`, correct `backend/.env`, and restart.
- **Sign-in fails with an origin error:** open the app at `http://localhost:5173` exactly. If Vite chose another port, free port 5173 and restart it.
- **No email:** start Mailpit, then register again with a different address.

## Deployment Information

The project is not deployed. It runs locally by following the Development Guide, with R2 and OpenAI as the only remote services.

## AI Assistance & Verification (Summary)

TODO

## Individual Contributions

In the Git log, Zishi Yang also appears as Jasonyang and Jasonyang233.

**Rongxin Bi** was responsible for the database. Rongxin wrote the schema design, the business and AI migrations, the connection pool, and the PostgreSQL repositories for applications, interviews, resumes and dashboard queries. This included resume and application locking and the database test fixtures.

**Justin Smith** built the non-AI frontend: login and registration, navigation, dashboard, application list, forms and detail pages, resume pages, interview editing, dark mode, and consistent error messages. Justin also wrote the first OpenAPI specification and added the account page and password change.

**Zishi Yang** built authentication and authorization on Better Auth, including its migrations, verification and reset emails, rate limits, session checks, ownership checks and the Google and GitHub backend. Zishi also wrote the HTTP routes and validation for applications, the dashboard API with its time-zone handling, and the authentication documentation.

**Jianye Zhou** wrote the requirements document and AI design and set up the project structure. Jianye built the R2 storage and PDF processing, the resume service and cleanup worker, and the AI copilot on both the backend and frontend, covering material versioning, context assembly, streaming, retry and history compression. Jianye also wrote the demo seed.

## Lessons Learned and Concluding Remarks

**Settle the API contract first.** Our first API file was written before the requirements settled, and it used status names and fields that the requirements later changed. The backend followed the requirements while the frontend still used the old names, and the pages had to be updated. We should have settled the shared names before splitting up the work.

**Integrate shared code early.** The authentication and database branches each had their own transaction helper, and both were reasonable alone. While combining them, we had to account for PostgreSQL answering `COMMIT` with a rollback when an earlier error was caught. Without a check, a request could report success with nothing saved. A test now covers this.

**Plan for model calls to fail.** Getting text to stream was the easy part of the AI work. More of it was about what happens when a user closes the tab, sends twice, or changes a resume between questions. Storing each reply attempt as a database record with a clear state made those cases manageable.

With more time, we would support several backend instances and add automated browser tests. The main idea works as we intended: a user can save an application, come back weeks later, and begin practising with the right materials already in place.
