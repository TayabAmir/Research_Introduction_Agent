# Interview Prep: Streaming LLM Responses to the UI

**Project:** Research Intro Agent  
**Question:** Walk us through a chat or AI feature where you streamed LLM responses to the UI. How did you deliver the stream (SSE, WebSockets, fetch streams, or an SDK)? How did you render partial output? How did you handle loading, errors, and stopping or cancelling a response?

---

## 1. Easy spoken answer (≈ 90 seconds)

> In this project, an AI agent writes research-paper sections one by one. Waiting for a full section felt slow, so I streamed tokens to the UI as Gemini generated them.
>
> **Delivery:** I used **Server-Sent Events (SSE)** over a normal HTTP GET to `/api/agent/stream`. I chose SSE instead of WebSockets because the data only needs to go **server → browser**. Under the hood, Gemini’s SDK streams chunks; the server forwards those as SSE events like `token`, `tool_start`, and `section_ready`.
>
> **Partial output:** The generate page opens an `EventSource` connection. Each `token` event appends text into a **StreamingDraft** panel, so the user sees the section grow live. When the section is done, we clear the draft and show the finished structured card.
>
> **Loading / errors / stop:**
>
> - Loading: spinner until the first token, then the live draft.
> - Errors: SSE `error` events plus status polling as a backup.
> - Stop: a **Stop Generating** button calls `POST /api/agent` with `action: 'stop'`, which aborts a shared `AbortSignal` on that session. That cancels the in-flight Gemini request for real — not just hiding the spinner while the model keeps running.

**One-line closer if they ask “why SSE?”**  

> One-way updates, simple reconnect with `EventSource`, and it fits an agent that pushes progress and tokens without needing client→server realtime messaging.

---

## 2. What to demo live (2 minutes)

1. Open the app → start a topic on the home page.
2. On `/generate`, point at:
   - **live link on** badge (SSE connected)
   - **Streaming** panel filling with tokens
3. Click **Stop Generating** mid-stream → show it stops and keeps finished sections.
4. (Optional) Approve a section → show streaming again for the *next* section under the cards.

---

## 3. Architecture (say this while sharing screen)

```text
Browser (generate page)
   │  EventSource  →  GET /api/agent/stream?sessionId=...   (SSE)
   │  fetch        →  POST /api/agent { action: 'stop' }    (cancel)
   │  fetch        →  POST /api/agent { action: 'status' }  (backup poll)
   ▼
Next.js API
   │  StreamEventBus  (pub/sub per session)
   │  SessionManager  (AbortController per session)
   ▼
AgenticOrchestrator → MCP tools → GeminiClient.generate()
                                      ▲
                                      │ onToken(chunk) + AbortSignal
```

**Flow in plain words**

1. Agent decides to call a tool (e.g. `generate_domain_facts`).
2. Tool asks Gemini to generate text **with streaming**.
3. Each chunk calls `onToken` → event bus → SSE → UI appends text.
4. If user hits Stop → `abortSession()` → Gemini request aborts.

---

## 4. Files to open on screen (order)

| # | File | What to say |
|---|------|-------------|
| 1 | `app/api/agent/stream/route.ts` | “This is the SSE endpoint.” |
| 2 | `lib/streaming/stream-events.ts` | “In-memory pub/sub so agent code can push tokens to connected browsers.” |
| 3 | `lib/streaming/generation-context.ts` | “How tools inherit onToken + AbortSignal without changing every tool file.” |
| 4 | `lib/llm/gemini-client.ts` | “Gemini streams chunks; we call `onToken` for each.” Search `INTERVIEW: Where LLM tokens`. |
| 5 | `lib/agent/orchestrator.ts` | “When a tool runs, we wire `onToken` into the event bus + pass AbortSignal.” Search `executeTool`. |
| 6 | `lib/agent/session-manager.ts` | “Each session has an AbortController; Stop calls `abortSession`.” |
| 7 | `app/api/agent/route.ts` | “`action: 'stop'` triggers the abort.” |
| 8 | `app/generate/page.tsx` | “EventSource listens; tokens update React state.” Search `INTERVIEW: Browser side of SSE`. |
| 9 | `components/generate/StreamingDraft.tsx` | “This is the partial-output UI.” |

---

## 5. Code to highlight (copy-friendly talking points)

### A. SSE delivery — `app/api/agent/stream/route.ts`

**Say:** “We return `text/event-stream` and push JSON events as `data: ...` lines.”

Look for:

- `Content-Type: text/event-stream`
- `streamBus.subscribe(sessionId, ...)`
- events: `token`, `tool_start`, `section_ready`, `stopped`, `heartbeat`

### B. Token source — `lib/llm/gemini-client.ts` (`generate`)

**Say:** “We use `generateContentStream`. Every chunk’s text goes to `onToken`.”

Look for:

- `ai.models.generateContentStream(...)`
- `onToken?.(text)`
- `abortSignal: signal`

### C. Wiring tool → UI — `lib/agent/orchestrator.ts` (`executeTool`)

**Say:** “Tools don’t need special UI code. We run them inside a generation context that provides `onToken` and the abort signal.”

Look for:

- `runWithGenerationContext({ onToken, signal }, () => mcpServer.executeTool(...))`
- `streamBus.emit(..., { type: 'token', content: token })`

### D. Real cancel — `lib/agent/session-manager.ts`

**Say:** “Stop doesn’t only update UI state — it aborts the controller so the HTTP call to Gemini dies.”

Look for:

- `abortController: AbortController` on the session
- `abortSession()` → `abortController.abort(reason)`
- emit `{ type: 'stopped' }`

### E. UI partial render — `app/generate/page.tsx` + `components/generate/StreamingDraft.tsx`

**Say:** “`EventSource` receives tokens; we append to `streamDraft` and render it in a live panel under the section list so every section’s stream is visible after Approve.”

Look for:

- `new EventSource(`/api/agent/stream?sessionId=...`)`
- `case 'token': setStreamDraft(...)`
- **Stop Generating** → `action: 'stop'`

---

## 6. Loading, errors, cancel — checklist answer

| Concern | What we do |
|--------|------------|
| **Loading** | Spinner / “Waiting for first tokens…” until the first `token`; badge shows `streaming` + `live link on`. |
| **Partial render** | Append tokens into `StreamingDraft`; finished JSON becomes a `SectionCard`. |
| **Errors** | Gemini/API failures set agent `status: 'error'`; SSE can emit `error`; UI shows the message. Polling is a backup if SSE drops. |
| **Cancel** | Stop button → API `stop` → `AbortSignal` → Gemini request aborted → SSE `stopped` → UI banner; already-approved sections stay. |
| **Reconnect** | `EventSource` reconnects if the stream drops; approve/regenerate also refreshes the live link for the next section. |

---

## 7. Likely follow-up questions (short answers)

**Why not WebSockets?**  
Only server→client updates. SSE is simpler and enough here.

**Why not only poll?**  
Polling every few seconds feels laggy for tokens. SSE is near real-time; polling is the backup for full section state.

**Does Stop really cancel the model?**  
Yes — the same `AbortSignal` is passed into the Gemini SDK request config (`abortSignal`), so the in-flight call is aborted.

**What about tool-calling chat turns?**  
Tool *decisions* use non-streaming `generateContent` (function calling). The long *content* writes inside tools use streaming `generateContentStream`. That matches how the product spends time.

**Gemini 3.x quirks you hit?**  
We migrated off the legacy `@google/generative-ai` SDK to `@google/genai` because Gemini 3.6 rejects `role: function` while the old SDK rejected `user` + `functionResponse`. Also: requests can’t end on a model turn; array tool schemas need `items`.

---

## 8. Screen-share script (what to click)

1. Open `docs/INTERVIEW_STREAMING.md` briefly → “Here’s how I structured it.”
2. Open `app/api/agent/stream/route.ts` → SSE.
3. Open `lib/llm/gemini-client.ts` → stream + abort.
4. Open `lib/agent/orchestrator.ts` → `onToken` emit.
5. Open `lib/agent/session-manager.ts` → `abortSession`.
6. Open `app/generate/page.tsx` → `EventSource` + Stop button.
7. Open `components/generate/StreamingDraft.tsx` → partial UI.
8. If time: run the app and generate one section live.

---

## 9. Confidence cheat-sheet

- **Stream transport:** SSE (`EventSource` / `text/event-stream`)  
- **LLM stream:** Gemini `@google/genai` `generateContentStream`  
- **Partial UI:** React state + `StreamingDraft`  
- **Cancel:** `AbortController` per session  
- **Backup sync:** status polling for sections / draft

Good luck — keep it concrete, point at files, and end on “Stop aborts the real request, not just the spinner.”
