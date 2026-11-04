# Research Intro Agent

Research Intro Agent is a web application that helps students and researchers
create the first part of a research paper. It uses an AI agent to turn a
research topic into a structured introduction, and it can also find papers and
write a literature review.

The application is designed to make the early research process easier. Instead
of starting with a blank document, a user gives the application a topic,
academic department, semester, and experience level. The AI then creates
content step by step, shows its progress, and lets the user approve or ask for
changes before moving on.

## What the project can do

- Generate a complete research introduction:
  - Domain context
  - Motivation and background
  - Problem statement
  - System block diagram
  - Literature survey
  - Proposed solution
- Let the user approve each generated section.
- Regenerate a section using written user feedback.
- Display the agent's current step, messages, and tool activity.
- Search academic papers from OpenAlex, arXiv, and Semantic Scholar.
- Create a research plan with questions, search strategies, and focus areas.
- Generate a literature review from paper abstracts.
- Export generated sections as a Microsoft Word `.docx` file.
- Use Google Gemini or OpenRouter as the language-model provider.
- Automatically fall back from Gemini to OpenRouter when configured Gemini
  keys are exhausted.

This tool creates a useful starting draft. It does not replace reading papers,
checking references, or reviewing claims with an advisor.

## How the application works

There are two main workflows.

### 1. Research introduction workflow

1. The user enters a topic, department, semester, and experience level on the
   home page.
2. The browser sends the information to `POST /api/agent` with the `start`
   action.
3. The server creates a session and starts an `AgenticOrchestrator` in the
   background.
4. The orchestrator sends a system prompt and the user's goal to the selected
   language model.
5. The model chooses tools through function calling. Tools generate the
   sections in order:
   `domain_context`, `motivation`, `problem_statement`, `block_diagram`,
   `literature_survey`, and `proposed_solution`.
6. The generation page opens an **SSE** connection to
   `GET /api/agent/stream` so LLM tokens appear live, and also polls
   `POST /api/agent` with `status` as a backup for full section state.
7. Each section waits for the user:
   - **Approve** marks it as complete and allows the next section.
   - **Regenerate** sends feedback back to the agent and creates an improved
     version of that section.
   - **Stop Generating** aborts the in-flight LLM request via `AbortSignal`.
8. When the draft is ready, the user downloads it through `POST /api/export`.

The agent keeps the conversation history and section statuses so it can resume
without generating already approved sections again.

### 2. Literature-review workflow

The literature-review page uses a simpler, focused pipeline:

1. It reads the topic and problem statement from the introduction session.
2. The language model creates a research plan containing questions, search
   strategies, focus areas, expected paper count, and research depth.
3. Up to four search strategies are used to search OpenAlex. Results are
   deduplicated by paper ID.
4. The application records an indexing and analysis stage for the user
   interface. These stages currently process paper metadata and abstracts in
   memory; they do not use a vector database.
5. The model receives summaries of up to 25 papers and generates a structured
   literature review with themes, gaps, future directions, a conclusion, and
   references.
6. The review and discovered papers are shown in the interface and can be
   exported as a Word document.

There is also a general paper-search endpoint that can search OpenAlex, arXiv,
and Semantic Scholar in parallel. It creates query variations, removes
duplicates, and returns paper metadata such as title, authors, abstract, year,
venue, DOI, links, and citation count when available.

## Architecture

The project is a Next.js App Router application.

```text
Browser (generate page)
  |  EventSource → GET /api/agent/stream     (SSE live tokens)
  |  fetch       → POST /api/agent           (start / status / feedback / stop)
  v
Next.js API routes
  |  StreamEventBus (pub/sub per session)
  |  SessionManager (state + AbortController)
  v
AgenticOrchestrator ──────────── Literature-review workflow
  |                                    |
  v                                    v
MCP tools                         OpenAlex / paper search
  |
  v
Gemini / OpenRouter  (streamed generate + tool-calling chat)
  |
  v
Section state → UI cards + DOCX export
```

## Concepts used in this project

This section explains the main ideas the codebase uses, and **how** they show
up in this app.

### 1. Agentic orchestration (tool-calling agent)

**What it is:** Instead of one big prompt that writes everything, an agent loop
asks the model what to do next. The model returns a **function call**; the app
runs that tool, feeds the result back, and repeats.

**How we use it:** `lib/agent/orchestrator.ts` (`AgenticOrchestrator`) runs a
think → tool → update-state loop. It pauses after each introduction section so
the user can approve or regenerate before continuing.

### 2. MCP-style tools (Model Context Protocol pattern)

**What it is:** Tools are registered with a name, description, JSON-schema
parameters, and a handler. The LLM only sees the definitions; the server
executes the handlers.

**How we use it:** `lib/mcp/server.ts` registers tools. Definitions live in
`lib/mcp/tool-definitions.ts`; handlers live in `lib/mcp/tools/`. Current tools:

1. `research_existing_papers`
2. `generate_domain_facts`
3. `generate_motivation`
4. `generate_problem_statement`
5. `create_block_diagram`
6. `survey_literature`
7. `propose_solution`
8. `regenerate_with_improvements`
9. `create_literature_review_plan`
10. `search_more_papers`

The orchestrator never hard-codes section text generation itself — it calls
these tools through the MCP server and measures success/error + timing.

### 3. LLM providers and function calling

**What it is:** A shared provider interface so the rest of the app does not
care whether Gemini or OpenRouter is behind the scenes. **Function calling**
lets the model request a named tool with arguments instead of only returning
plain text.

**How we use it:** `lib/agent/llm-provider.ts` selects:

- **Gemini** (default) via `@google/genai`, with multi-key rotation in
  `lib/gemini/api-key-rotator.ts`
- **OpenRouter** as a direct choice or automatic fallback when Gemini keys are
  exhausted

Two call styles:

| Call | Used for | Streaming? |
| --- | --- | --- |
| `chat(messages, tools)` | Agent decisions / which tool to run | No (needs full tool call) |
| `generate(prompt)` | Long section content inside MCP tools | Yes (token chunks) |

### 4. SSE — Server-Sent Events (live token streaming)

**What it is:** A one-way HTTP stream (`text/event-stream`) from server to
browser. Simpler than WebSockets when the client does not need to push
realtime messages back on the same socket.

**How we use it:**

1. Gemini `generateContentStream` yields text chunks.
2. The orchestrator wraps each tool in a **generation context** with an
   `onToken` callback (`lib/agent/generation-context.ts`).
3. Tokens are published on an in-memory bus (`lib/streaming/stream-events.ts`).
4. `GET /api/agent/stream?sessionId=...` subscribes to that bus and writes SSE
   `data: {...}` events (`token`, `tool_start`, `section_ready`, `stopped`, …).
5. The generate page opens `EventSource` and updates `StreamingDraft` live.

Status polling remains as a **backup** for full section JSON and for when SSE
is briefly disconnected.

### 5. AbortController / AbortSignal (real cancel)

**What it is:** Browser/Node APIs for cancelling in-flight async work. Aborting
the signal should stop the underlying HTTP request, not only hide a spinner.

**How we use it:** Each session owns an `AbortController` in
`lib/agent/session-manager.ts`. **Stop Generating** posts
`POST /api/agent` with `action: 'stop'`, which calls `abortSession()`. That
signal is passed into Gemini requests (`abortSignal`). SSE then emits
`stopped` so the UI updates immediately. Already approved sections are kept.

### 6. Sessions and in-memory state

**What it is:** Short-lived server-side memory for one user's run (agent,
conversation, sections, abort controller).

**How we use it:** `SessionManager` stores sessions in a process-local `Map`
(via `globalThis` so Next.js hot reload does not wipe them in dev). Fine for
local demos; for multi-instance production you would replace this with Redis
or a database.

### 7. Human-in-the-loop generation

**What it is:** The user stays in control between agent steps instead of
letting the model finish the whole document unsupervised.

**How we use it:** After each section the agent status becomes
`awaiting_user`. The UI shows **Approve** / **Regenerate**. Feedback resumes
the orchestrator with a fresh abort controller when needed.

### 8. Structured JSON outputs + document export

**What it is:** Tools ask the model for JSON-shaped section content so the UI
and exporter can render fields consistently.

**How we use it:** Section cards parse JSON (overview, lists, Mermaid code,
etc.). `POST /api/export` uses the `docx` library to build a Word file from
those sections.

### 9. External research APIs

**What it is:** Live scholarly search instead of inventing citations from the
model alone.

**How we use it:** Clients under `lib/research/` query OpenAlex, arXiv, and
Semantic Scholar (with timeouts and partial-failure tolerance). Results feed
literature tools and the literature-review page.

### 10. Mermaid diagrams

**What it is:** Text-based diagram syntax rendered in the browser.

**How we use it:** The block-diagram tool can return Mermaid code;
`components/MermaidDiagram.tsx` renders it on the generate page.

## Technology stack

- Next.js 16 with the App Router
- React 19
- TypeScript
- Tailwind CSS 4
- Google Gemini API (`@google/genai`) with streaming
- OpenRouter and OpenAI-compatible function calling
- MCP-style tool registration
- Server-Sent Events (SSE) for live tokens
- `AbortController` for cancellable generation
- OpenAlex, arXiv, and Semantic Scholar APIs
- Mermaid for diagrams
- `docx` for Word document generation
- `lucide-react` for interface icons

## Getting started

### Requirements

- Node.js with npm
- An API key for at least one supported language-model provider
- Internet access for the language model and paper-search APIs

### Install dependencies

```bash
npm install
```

### Configure environment variables

Create a `.env.local` file in the project root. Do not commit this file or
place API keys in browser-side code.

#### Use Gemini (default)

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-primary-gemini-key
```

Optional additional Gemini keys can be added for rotation:

```env
GEMINI_API_KEY_2=your-second-gemini-key
GEMINI_API_KEY_3=your-third-gemini-key
GEMINI_API_KEY_4=your-fourth-gemini-key
GEMINI_API_KEY_5=your-fifth-gemini-key
```

#### Use OpenRouter

```env
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=your-openrouter-key
OPENROUTER_MODEL=z-ai/glm-4.5-air:free
```

`OPENROUTER_MODEL` is optional. If it is not set, the application uses
`z-ai/glm-4.5-air:free`.

### Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in a browser.

### Create a production build

```bash
npm run build
npm run start
```

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server with webpack |
| `npm run lint` | Run ESLint |
| `npm run build` | Create a production Next.js build |
| `npm run start` | Start the production server |

## Main pages

| Page | Purpose |
| --- | --- |
| `/` | Collect research details and start an introduction session |
| `/generate?session=<id>` | Show agent progress, sections, approvals, and export |
| `/literature-review?session=<id>` | Search papers and generate a literature review |
| `/test-diagram` | Test Mermaid diagram rendering |

## API routes

### `POST /api/agent`

Handles the introduction agent. The request action can be:

- `start`: create a session from `userInput`.
- `status`: retrieve the current agent state, sections, and optional
  `streamingDraft` (polling fallback while SSE is live).
- `feedback`: approve a section or request regeneration with comments.
- `stop`: abort the in-flight LLM call for that session (`AbortSignal`).
- `resume` / `get_sections`: helpers for continuing or reading sections.

### `GET /api/agent/stream?sessionId=<id>`

SSE endpoint. Keeps an open `text/event-stream` connection and pushes live
events (`token`, `tool_start`, `tool_end`, `section_ready`, `stopped`,
`done`, `heartbeat`) for the generate page’s `EventSource`.

### `POST /api/literature-review/agent`

Starts or checks the literature-review workflow. It runs planning, paper
search, processing, analysis, and review generation in the background while
the page reads progress from session state.

### `GET /api/literature-review/papers?session=<id>`

Returns papers stored for a literature-review session.

### `POST /api/papers/search`

Searches selected sources. The body accepts `query`, `maxResults`, and
`sources`, where sources can include `openalex`, `arxiv`, and
`semantic_scholar`.

### `POST /api/export`

Accepts `sections` and `userInput`, builds a formatted Word document, and
returns it as a download.

### `GET /api/key-status`

Reports provider/key availability for the interface without returning secret
key values.

### `POST /api/mcp`

Provides the MCP-related API surface used by the application.

## Project structure

The codebase is organized by **feature modules**. App routes stay under `app/`
(Next.js App Router). Shared logic lives under `lib/`, UI under
`components/`, with barrel `index.ts` files for clean imports
(e.g. `import { getLLMProvider } from '@/lib/llm'`).

```text
app/                                 Next.js App Router (pages + API)
  page.tsx                           Home / start session
  generate/page.tsx                  Introduction UI (SSE + approve/stop)
  literature-review/page.tsx         Literature-review UI
  api/agent/route.ts                 Agent start / status / feedback / stop
  api/agent/stream/route.ts          SSE live token stream
  api/…                              Export, papers, key-status, MCP, lit-review

components/
  generate/                          Introduction-flow UI
    AgentThinking.tsx
    ProgressTracker.tsx
    SectionCard.tsx
    StreamingDraft.tsx               Live partial LLM output
    ToolExecutionResults.tsx
    IterationSummary.tsx
    index.ts
  literature/                        Literature-review UI
    LiteratureProgressTracker.tsx
    PaperCard.tsx
    ResearchPlanDisplay.tsx
    SearchQueryHistory.tsx
    index.ts
  shared/                            Reused across pages
    InputForm.tsx
    MermaidDiagram.tsx
    index.ts

lib/
  agent/                             Orchestration + sessions
    orchestrator.ts                  Think → tool loop
    conversation.ts
    session-manager.ts               Sessions + AbortController
    index.ts
  streaming/                         Live token pipeline
    stream-events.ts                 Pub/sub bus for SSE
    generation-context.ts            onToken + AbortSignal for tools
    index.ts
  llm/                               Model providers
    provider.ts                      Gemini / OpenRouter facade
    gemini-client.ts
    openrouter-client.ts
    gemini/api-key-rotator.ts
    index.ts
  mcp/                               MCP-style tools
    server.ts
    tool-definitions.ts
    tools/                           Per-section / search handlers
    index.ts
  literature/                        Lit-review workflow
    simple-literature-review.ts
    index.ts
  research/                          OpenAlex and related clients
  document/                          DOCX export
  prompts/                           System + section prompts
  config.ts

types/index.ts                       Shared TypeScript models
docs/INTERVIEW_STREAMING.md          Interview walkthrough for streaming
```

### Import conventions

Prefer module barrels:

```ts
import { AgenticOrchestrator, getSessionManager } from '@/lib/agent';
import { getLLMProvider, validateProvider } from '@/lib/llm';
import { getStreamEventBus, isAbortError } from '@/lib/streaming';
import { AgentThinking, StreamingDraft } from '@/components/generate';
```

## Important implementation details

- Sessions are stored in a singleton `Map` by `lib/agent/session-manager.ts`.
  This is convenient for local development, but sessions are lost when the
  server restarts and are not shared between multiple server instances.
- Live tokens use **SSE**; status **polling** remains as a backup for full
  section state and `streamingDraft` catch-up.
- Stop Generating cancels the real Gemini/OpenRouter request through a
  session-scoped `AbortSignal`, not only UI state.
- MCP tools call `llm.generate()` without knowing about the UI; the
  orchestrator injects `onToken` and `signal` via generation context.
- Generated section content is usually JSON text. The DOCX generator parses
  that content and formats each supported section into headings, paragraphs,
  lists, or tables.
- Paper searches use request timeouts and continue with partial results when
  one source fails.
- The application does not currently use Qdrant or another vector database.
  Literature-review indexing and analysis stages are currently in-memory
  workflow stages.

## Limitations and responsible use

- AI output can be incomplete, incorrect, or out of date.
- Paper metadata and abstracts come from external services and may contain
  gaps.
- Always open and read the original papers before citing them.
- Check generated claims, references, diagrams, and research objectives.
- The in-memory session design is not suitable for a multi-instance
  production deployment without replacing it with shared storage such as
  Redis or a database.
- API providers may apply rate limits, quotas, or availability restrictions.

## License

No license is currently declared in this repository. Add a license before
redistributing the project.
