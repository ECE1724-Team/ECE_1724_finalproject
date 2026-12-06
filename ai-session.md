# Representative AI interactions

## Interaction 1: Choosing the copilot architecture

### Prompt

We are building a job application tracker with an AI interview copilot. Each application has a resume, a job description and a few fields such as the company and position. Which technologies and architecture should we use for the copilot?

### AI Response

In summary, the model proposed a general LLM application stack: a RAG pipeline that splits the resume and job description into chunks, stores their embeddings in a vector database and retrieves the most relevant ones for each question; tool calls so the model can fetch the materials when it needs them; guardrails to filter unsafe input and output; and a state-management layer to track the conversation.

### What Your Team Did With It

- **What was useful:** It gave us a checklist of concerns: how the materials reach the model, how conversation state is kept, and how user-supplied text is handled safely. We kept the last two in a simpler form. Each conversation stores its messages and summaries in PostgreSQL, and the materials are sent to the model marked as data, with a rule that it must never follow instructions found inside them.

- **What was incorrect, misleading, incomplete, or not applicable:** The stack was designed for large document collections, not for our data. A resume and a job description together are only a few thousand tokens and fit in every request. Chunking and retrieval would have added a vector database and could leave out the part of the resume a question needs. We then considered tool calls alone, but every reply needs all the materials, so letting the model decide when to fetch them adds an extra round trip and the risk that it answers without them. Neither approach would tell the model that its earlier answers were based on a resume the user had since replaced.

- **How your team verified, modified, or replaced the suggestion:** We replaced it with context assembly in the backend (`backend/src/modules/ai/context/prompt.ts`). Before every reply, the backend sends the system rules, the current materials with version labels, a notice of any changes, a summary of older turns, the recent messages and the new question. Only the history is compressed, never the materials. Automated tests check this design: `backend/tests/unit/ai-context.test.ts` covers the order and the change notice after a resume switch, `backend/tests/unit/ai-history.test.ts` and `backend/tests/integration/ai-history.db.test.ts` cover when compression starts and that each conversation uses only its own summary, and `backend/tests/integration/ai-materials.db.test.ts` covers a resume switch during a reply, which affects only later turns. We also switched resumes during a live conversation and confirmed that the next reply used the new resume and that the earlier answer was marked as based on the old one.

## Interaction 2: Configuring Google and GitHub sign-in
 
### Prompt
 
Based on the project, tell me the detailed configuration steps of OAuth in Google and Github. 
 
### AI Response
 
In summary, the model provided detailed OAuth configuration steps for both platforms. However, it stated that if we did not publish our app on Google, only email addresses on the "test users" list could use social sign-in.
 
### What Your Team Did With It

 
- **What was useful:** 
The model provided detailed configuration steps. 

- **What was incorrect, misleading, incomplete, or not applicable:**
It stated that we needed to publish the app to allow email addresses outside the "test users" list to log in.

- **How your team verified, modified, or replaced the suggestion:**
We checked the official Google Auth Platform website and found that we do not actually need to publish the app to allow email addresses outside the "test users" list to log in, which makes it easier for others to use our app and for Professor Chen and the TAs to review it. We also ran tests to ensure the functionality works properly.

## Interaction 3: Resolving a merge conflict in the database code

### Prompt
 
Explain the conflict between main branch and current branch in github.
 
### AI Response
 
In summary, the model explained the conflict, solutions, and corresponding impacts regarding where to verify the database URL, the length of error logs, the parameters of createPool(), and use of Db type and Database class.
 
### What Your Team Did With It

 
- **What was useful:**
We encountered this problem when merging the authentication and authorization code into the main branch. Because the main branch had just incorporated the database code, the development of these two parts resulted in some conflicts.  

The model clearly explained the solutions and their consequences. It also suggested that we use a common method to verify the URL in pool.ts and env.ts, keep both the Db type and the Database class, and use environment variables as a parameter of createPool(). 

- **What was incorrect, misleading, incomplete, or not applicable:**
The part we found misleading was its recommendation regarding the length of the error logs: it suggested that we only print the error code in the logs.

- **How your team verified, modified, or replaced the suggestion:**
After discussion, we chose to log the full error object because database errors are important and it is better to record them completely. We then needed to modify the related code in the separate authentication pool. After that, we ran a test to ensure all functionality works properly.
