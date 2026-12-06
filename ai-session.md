# Representative AI interactions

## Interaction 1

### Prompt 

### AI Response


### What Your Team Did With It
- **What was useful:**  We used AI to explore the copilot's architecture and to draft and check documentation.

- **What was incorrect, misleading, incomplete, or not applicable:** ChatGPT's suggestions included guardrails, state management and RAG. These were too general for our data, which is only a short resume, a job description and a few fields. We skipped RAG and planned to load the materials through tool calls, then dropped that too, because every reply needs all of them.

Instead, the backend builds the context on every turn: system rules, the current materials with version labels, a notice of any changes, a summary of older turns, recent messages, and the new question. Only the history is compressed, never the materials.

- **How your team verified, modified, or replaced the suggestion:** Automated tests cover the context order, material changes, compression and conversation isolation. We also switched resumes during a live conversation and confirmed that the next reply used the new one.

## Interaction 2
 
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

## Interaction 3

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
