# JobFlow AI

Final report for ECE1724, Fall 2026.

**Contents**

- [Team Information](#team-information)
- [Video Demo](#video-demo)
- [Motivation](#motivation)
- [Objectives](#objectives)
- [Technical Stack and Architecture](#technical-stack-and-architecture)
- [Features](#features)
- [User Guide](#user-guide)
- [Development Guide](#development-guide)
- [Deployment Information](#deployment-information)
- [AI Assistance & Verification (Summary)](#ai-assistance--verification-summary)
- [Individual Contributions](#individual-contributions)
- [Lessons Learned and Concluding Remarks](#lessons-learned-and-concluding-remarks)

## Team Information

<!-- TODO: fill in student numbers and preferred email addresses. -->

| Name | Student number | Email |
|---|---|---|
| Rongxin Bi | TODO | TODO |
| Justin Smith | TODO | TODO |
| Zishi Yang | 1011782288 | TODO |
| Jianye Zhou | TODO | TODO |

## Video Demo

Video link: TODO

## Motivation

We chose this project because of our own job searches. An applicant may have dozens of applications open, several versions of a resume and interviews at different stages, usually spread across a spreadsheet, a folder of files and separate AI chats. When an interview invitation arrives weeks later, the posting may be gone and it is unclear which resume was sent, so the applicant has to find the materials again and paste them into a new chat.

This matters because good interview preparation depends on knowing both the role and what was submitted for it. Students, recent graduates and early-career applicants, who often apply to many roles at once, lose time rebuilding that context and repeating earlier practice. Keeping each role's materials and practice in one place lets them spend that time on preparation instead.

## Objectives

We aimed to build a multi-user web application with three goals. Users should see the state of their job search at a glance, keep a complete record of every application with its resume and interviews, and prepare for a specific role from that record. Starting practice for a role should take no copying or re-uploading, and earlier practice should stay with the job it was for.

We also set technical goals for the implementation. A user must never reach another user's data. Uploaded files must stay private and be checked before they are stored. An AI answer must use the current version of the materials, and the user must be able to see which version it used. Failures such as a dropped stream or a storage outage should not leave half-finished data.

## Technical Stack and Architecture

JobFlow AI uses a **separate React frontend and Express backend**, both written in TypeScript. We chose this over a Next.js full-stack application so that the pages and the API could be built in parallel. One Express server also keeps access control, file handling and AI calls in one place, including work that happens outside page requests, such as cleaning up stored files.

```mermaid
flowchart TB
    Client["<b>React client</b><br/>pages, forms, chat"]

    subgraph Server[" "]
        Guard["<b>Access checks</b><br/>origin, session,<br/>verified email"]
        Auth["<b>Auth</b><br/>accounts and sessions"]
        Apps["<b>Applications</b><br/>and dashboard"]
        Resumes["<b>Resumes</b><br/>PDF checks and text"]
        AI["<b>AI copilot</b><br/>materials and history"]
        Guard --> Apps
        Guard --> Resumes
        Guard --> AI
    end

    Mail["<b>SMTP server</b><br/>email delivery"]
    DB[("<b>PostgreSQL</b><br/>all records and<br/>resume text")]
    R2[("<b>Cloudflare R2</b><br/>PDF files")]
    LLM["<b>OpenAI API</b><br/>language model"]

    Client -->|"register,<br/>sign in"| Auth
    Client <-->|"REST requests,<br/>AI replies over SSE"| Guard
    Auth -->|"emails"| Mail
    Auth --> DB
    Apps --> DB
    Resumes --> DB
    AI --> DB
    Resumes -->|"files"| R2
    AI <-->|"prompts,<br/>streamed text"| LLM

    style Server fill:none,stroke:none
```

The middle two rows run in the Express backend, the only part the browser talks to. Credentials for the database, storage and AI stay on the server. Apart from authentication itself, every API request passes the access checks before it reaches a feature.

| Part | Technology | Role |
|---|---|---|
| Frontend | React 19, React Router, Vite | Pages and client-side navigation |
| Interface | Tailwind CSS 4, shadcn/ui | Responsive layout, shared components, light and dark themes |
| Backend | Node.js 26, Express 5 | REST API, business rules, background file cleanup |
| Database | PostgreSQL, `pg`, `node-pg-migrate` | All application data, changed only through versioned migrations |
| Cloud storage | Cloudflare R2, AWS S3 SDK | Private storage for resume PDFs |
| PDF processing | PDF.js in worker threads | Validation and text extraction |
| Authentication | Better Auth | Accounts, email verification and database sessions |
| AI | Vercel AI SDK, OpenAI | Streamed replies and conversation summaries |
| Email | Nodemailer | Verification and password-reset messages |
| Testing | Node.js test runner | Unit, contract and integration tests on temporary PostgreSQL databases |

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

The API is described in an [OpenAPI 3.1 file](docs/endpoints.json). The [requirements](docs/PRD.md), [database design](docs/Database_Design.md) and [AI design](docs/AI_Design.md) cover the details.

### Data model

PostgreSQL holds 19 tables, all created by versioned migrations. Seven belong to authentication: users, sessions, sign-in accounts, email links and rate limits. Resume PDFs are stored in R2, while the database keeps each file's name, size and extracted text, plus a queue of files waiting to be removed from R2.

A user owns resumes and applications. An application can link to at most one of the same user's resumes, and a resume can be shared by many applications. Each application has its own interviews, a history of every status change, and a version number that detects conflicting edits.

Each application has exactly one AI workspace, which holds any number of conversations. A conversation stores its messages, each reply attempt with its status, the material snapshots behind every reply, and the summaries of older turns. Deleting an application removes all of this with it.

### Main design decisions

**Plain SQL instead of an ORM.** Several operations, such as deleting a resume that applications still link to, need row locks and must succeed or fail as a whole. These were easier to write and review directly in SQL.

**PDF files in R2, everything else in PostgreSQL.** The PDF itself goes to R2, which is built for storing files. Its name, owner and extracted text go to PostgreSQL with the rest of the data. One transaction cannot cover both systems, so deleting a resume first removes the database record and records a cleanup task. A background worker then deletes the file from R2 and tries again later if R2 cannot be reached. The user sees the resume disappear immediately either way.

**Resume text extracted once, at upload.** The language model reads text, not PDF files, and reading a PDF is slow. The backend therefore extracts the text once, when the resume is uploaded, and saves it in PostgreSQL. This runs in a separate worker thread so that other requests are not held up. A scanned PDF without readable text is still accepted but marked as having no text, so the copilot tells the user it cannot read that resume instead of guessing its content.

**The AI's input is rebuilt on every turn.** A language model keeps no memory between requests; each reply is based only on what is sent with it. Before every reply, the backend assembles the input in a fixed order: the copilot's rules, the current resume text and application details, a note on anything that changed since the last reply, a summary of older messages, the recent messages, and the new question. Because the materials are read again each time, a user who edits the job description or links another resume mid-conversation gets an answer based on the new version, and the note tells the model that earlier advice referred to the old one. We first planned to let the model fetch these materials itself through function calls. It needs them on every turn and they are short, so loading them directly is simpler and the model can never skip them. When a conversation grows long, only the older messages are summarized; the materials are always sent in full.

**Replies streamed with Server-Sent Events.** The reply appears word by word as the model writes it. Data only flows from the server to the browser here, so Server-Sent Events (SSE) are enough, and WebSockets would have added two-way connection handling we do not need. The browser's built-in SSE client can only send GET requests, while the question has to go in the body of a POST request, so the frontend reads the streamed response itself.

**A single backend process.** Two background tasks assume that only one server is running: the file cleanup worker, and the startup step that marks replies left unfinished by a crash as interrupted. This keeps the design simple. Running several servers would require coordinating which one handles each task.

## Features

The features follow the three objectives: the dashboard shows where a job search stands, application and resume management keeps its records, and the AI copilot uses those records for preparation. Together they cover the course's core requirements for a responsive React interface, a relational database, cloud files and a documented REST API. Beyond those, we built four advanced features, marked in the headings below.

### Dashboard

The dashboard is where users land after verifying their email. It shows totals for applications, interviews and offers, interviews in the next seven days, and the newest applications. Selecting a status opens the matching list. The seven-day window follows the user's time zone, including daylight-saving changes.

### Application management

Each application keeps the role, status, job description, links, notes, linked resume and interview dates in one place. Users can search by company or position, filter by status and sort the list.

If the same application is edited in two tabs, the second save is rejected with a message to reload, so the first edit is not lost.

### User authentication and authorization (advanced feature)

Users register with an email and password and must verify the email before signing in. Sessions use HttpOnly cookies and are stored in PostgreSQL, so revoking one takes effect immediately.
When configured, Google and GitHub can also be used to sign in or register with a provider-verified email; GitHub requires a verified primary email. See the [backend setup](backend/README.md#local-configuration) for provider credentials and callback URLs.

Every business request checks the request origin, the session and the verified email. Queries are limited to the signed-in user's data. Another user's record returns the same 404 as one that does not exist, so its existence is not revealed.

### Resume storage and file processing (advanced feature)

Users upload resumes once and link them to any number of applications. The files stay in a private bucket and can be downloaded only through the signed-in user's account.

Before storing a file, the server checks that it is a readable PDF of at most 2 MiB and two pages, and extracts its text under time and memory limits. A scanned resume with no readable text is still accepted, but it is marked as unreadable and the AI says so instead of guessing.

### AI interview copilot with an external API (advanced feature)

Every application has its own AI workspace for resume advice, predicted questions and mock interviews. A workspace can hold several conversations, which share the application's materials but not each other's history. Personal notes are never sent to the model.

The materials may change between questions, so the server compares them with the versions behind the last answer. If the resume or job description is different, the model receives the new text and a note about the change, and older answers are marked as based on earlier materials. Users can open any answer to see the exact text it used. In long conversations, older turns are summarized to leave room for recent ones.

### Real-time AI replies (advanced feature)

Replies appear as they are generated, without a page refresh. Over one SSE connection, the server reports that the question was accepted, that the materials are ready and whether any changed, then each piece of text, and finally that the reply was saved or failed. The page updates at every stage.

The stream can also end early. Selecting **Stop** or closing the page cancels the model call, and the server records the attempt as interrupted. Partial text is not saved as an answer, and **Retry** reuses the same question. A database constraint allows one active reply per conversation, so sending from two tabs cannot produce competing answers.

## User Guide

In the screenshots, blue boxes and numbers mark the parts of the page that the text describes. They were added to the images to make them easier to follow and do not appear in the app.

### Create an account and sign in

Select **Login** in the navigation bar, switch to **Register**, and enter a name, email and password of at least eight characters. Open the link in the verification email within 15 minutes. It signs you in and takes you to the dashboard. If the email does not arrive or the link has expired, select **Resend verification email**. It appears on the confirmation screen, and on the login page if you sign in before verifying. You can request another email every 60 seconds.

To skip registration, select **Continue with Google** or **Continue with GitHub** under **Or continue with** on the login page. No verification email is needed, but the email must be verified with that provider; on GitHub, this means your primary email. If it matches an account you have already verified, you sign in to that same account.

If you forget your password, select **Forgot password?** on the login page and enter your email. The emailed link is valid for 15 minutes, and only the newest one works. It opens a page where you choose a new password. This signs you out on every device, so sign in again with the new password.

![Login page with Register, Forgot password? and the Google and GitHub buttons marked](docs/screenshots/01-login.png)

The **Account** page shows your details and lets you change your password. An account created through Google or GitHub has no password, so it does not show this form. The sun or moon icon switches between light and dark mode.

### Upload a resume

Open **Resumes**, select **Upload a Resume**, enter a name and choose a PDF. Its card shows how many jobs use it and whether its text could be read, with buttons to download or delete the file. Deleting asks for confirmation and tells you how many applications will lose the link.

![Resumes page with Upload a Resume, each card's usage and text status, and its buttons marked](docs/screenshots/02-resumes.png)

### Add and manage applications

Open **Applications** and select **New Application**. Only the company name and job title are required. Add a job description and choose or upload a resume, since the AI relies on them most. Use **Add interview** for each round.

![New application form with the required fields, resume, job description and interviews marked](docs/screenshots/03-new-application.png)

To find an application, type part of a company name or job title in the search box, or select a status button. **All** and each status button show how many of your applications they cover, whatever you have searched for. **Sort by** lists the newest first or orders by company name from A to Z.

![Applications page with the search box, Sort by and status buttons marked](docs/screenshots/04-applications.png)

Select a card to open the application. To change its status, choose a new one and select **Update status**. Use **Edit application** for everything else. **Show Application History** lists every status change with its date. An application that has reached **Offer** shows **Offer previously received for this role!**, which stays even after a later change to **Rejected**. **Delete application** permanently removes it with its interviews and AI conversations; the resume stays in your library.

![Application that reached an offer and was later rejected, with its status, offer notice, history and buttons marked](docs/screenshots/05-application-detail.png)

### Check progress

The **Dashboard** summarizes your search. The numbers match the screenshot below.

1. **Applications**: the total, including saved and rejected roles.
2. **Interview sessions**: every interview round you have recorded.
3. **Offers received**: every application that has reached an offer, including ones later rejected.
4. **Applications by status**: select a status to see the matching applications.
5. **Upcoming interviews**: the next seven days, counted from midnight in your time zone. Select one to open its application.
6. **Recent applications**: the newest ones. **View all** opens the full list.

![Dashboard with its six sections numbered](docs/screenshots/06-dashboard.png)

### Prepare with the AI copilot

Open an application and select **AI Interview Assistant**, or open **AI Copilot** and select **New workspace**. The top of the workspace shows which materials are available. A cross means one is missing, and a warning means a resume could not be read.

![AI Copilot page with New workspace and the workspaces marked](docs/screenshots/07-ai-workspaces.png)

Select **New conversation** and type a message, or select a shortcut such as **HR mock interview**. A shortcut only fills in the text box, so you can edit it before sending. Use **Stop** to end a reply early and **Retry** to ask again. Open **Materials used for this reply** to see what an answer was based on.

![A reply arriving word by word, with the materials, New conversation, the shortcuts and Stop marked](docs/screenshots/08-ai-streaming.png)

![Materials used for this reply, expanded under a finished answer](docs/screenshots/09-ai-materials.png)

If you edit the application or link a different resume, the next answer in any conversation uses the new version.

## Development Guide

**Credentials sent to TA.** We emailed the TA a password-protected archive containing a ready-to-use configuration file, `jobflow.env`, with the Cloudflare R2 (cloud storage), OpenAI, and Google and GitHub sign-in credentials. Everything else runs on your machine.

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

The backend reads its settings from `backend/.env`. Our email to the TA includes a password-protected archive with this file, named `jobflow.env`. It already has every value the application needs, including the Cloudflare R2 and OpenAI credentials, so nothing needs editing.

Extract `jobflow.env` from the archive into the project folder (the one containing `backend` and `frontend`), then run this command, which moves it into `backend` and renames it to `.env`:

```bash
mv jobflow.env backend/.env
```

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

Choose one of the three options below.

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

#### Option C: Sign in with Google or GitHub (starts empty)

1. Check that the four `GOOGLE_CLIENT_` and `GITHUB_CLIENT_` lines in `backend/.env` are filled in. They come with `jobflow.env`, so the backend you started in step 6 has already read them.

2. Open <http://localhost:5173/login> and select **Continue with Google** or **Continue with GitHub**.

3. Approve access on the provider's page with an account whose email is verified there; on GitHub, this means your primary email. You are signed in and taken to the dashboard. No verification email is needed. If the email matches an existing verified account, you sign in to that account.

### 8. Run the automated tests

The backend has 225 automated tests. Run them all with:

```bash
npm run test:db --prefix backend
```

The result should show `pass 225` and `fail 0`. The tests check the following:

| Area | What is tested |
|---|---|
| Accounts | Registration, email verification, sign-in, password reset, expired links and rate limits |
| Access control | Signed-out requests and other users' records are refused |
| Applications and dashboard | Create, edit, delete, search, conflicting edits, totals and time zones |
| Resumes | PDF validation, text extraction, upload, download, deletion and retries after storage failures |
| AI copilot | Streaming, stopping, retrying, changed materials and separate conversation histories |
| Database | Migrations up and down, and rollback when an operation fails |

## Deployment Information

The project is not deployed. It runs locally by following the Development Guide, with R2 and OpenAI as the only remote services.

## AI Assistance & Verification (Summary)

<!-- TODO: add any other places where AI helped. -->

**Where AI helped.** We used AI to explore design options for the copilot's architecture, help with debugging and configuration, and draft and review documentation.

**A limitation we found.** When we asked which technologies the copilot needed, ChatGPT's suggestions included guardrails, state management and RAG. These were too general for our data, which is only a short resume, a job description and a few fields. We skipped RAG and planned to load the materials through tool calls, then dropped that too, because every reply needs all of them.

Instead, the backend builds the context on every turn: system rules, the current materials with version labels, a notice of any changes, a summary of older turns, recent messages, and the new question. Only the history is compressed, never the materials.

**How we verified it.** Automated tests cover the context order, material changes, compression and conversation isolation. We also switched resumes during a live conversation and confirmed that the next reply used the new one. See [ai-session.md](ai-session.md) for details.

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
