/**
 * INTERVIEW: In-memory pub/sub between agent code and SSE route
 * -------------------------------------------------------------
 * Problem: the agent runs in one request/background job, while the browser
 * listens on GET /api/agent/stream. They need a shared bus in the Node process.
 *
 * Flow:
 *   orchestrator onToken → emit('token') → SSE route subscriber → browser
 *
 * Also stores the latest draft text so:
 * - late SSE connectors can catch up
 * - status polling can return streamingDraft as a backup
 */

export type StreamEventType =
  | 'status'
  | 'token'        // partial LLM text chunk
  | 'tool_start'   // MCP tool / section generation began
  | 'tool_end'     // tool finished (success or fail)
  | 'section_ready'// structured section saved for UI cards
  | 'error'
  | 'stopped'      // user clicked Stop Generating
  | 'done'         // agent paused/completed this run
  | 'heartbeat';

export interface StreamEvent {
  type: StreamEventType;
  sessionId: string;
  timestamp: string;
  toolName?: string;
  content?: string;       // delta for this token event
  status?: string;
  currentStep?: string;
  sectionId?: string;
  message?: string;
  accumulated?: string;   // full draft so far (easier for UI to replace state)
}

type Listener = (event: StreamEvent) => void;

class StreamEventBus {
  /** sessionId → set of SSE connection callbacks */
  private listeners = new Map<string, Set<Listener>>();
  /** sessionId → latest partial text while a tool is generating */
  private latestDraft = new Map<string, { toolName?: string; content: string }>();

  /**
   * SSE route calls this when a browser connects.
   * Returns an unsubscribe function used on disconnect.
   *
   * If a draft already exists, we immediately replay it so the UI isn't blank.
   */
  subscribe(sessionId: string, listener: Listener): () => void {
    if (!this.listeners.has(sessionId)) {
      this.listeners.set(sessionId, new Set());
    }
    this.listeners.get(sessionId)!.add(listener);

    const draft = this.latestDraft.get(sessionId);
    if (draft?.content) {
      listener({
        type: 'token',
        sessionId,
        timestamp: new Date().toISOString(),
        toolName: draft.toolName,
        content: '',
        accumulated: draft.content,
      });
    }

    return () => {
      const set = this.listeners.get(sessionId);
      if (!set) return;
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(sessionId);
      }
    };
  }

  /**
   * Agent/orchestrator calls this to broadcast progress.
   *
   * For `token` events we also grow `latestDraft` so polling/SSE catch-up works
   * even if no browser is connected at that exact moment.
   */
  emit(sessionId: string, event: Omit<StreamEvent, 'sessionId' | 'timestamp'>): void {
    const full: StreamEvent = {
      ...event,
      sessionId,
      timestamp: new Date().toISOString(),
    };

    if (event.type === 'token') {
      const prev = this.latestDraft.get(sessionId)?.content || '';
      const next = event.accumulated ?? prev + (event.content || '');
      this.latestDraft.set(sessionId, {
        toolName: event.toolName,
        content: next,
      });
      full.accumulated = next;
    }

    // Clear draft when a section is finished or generation was stopped/failed.
    // Keep draft through tool_end so the last tokens remain visible briefly.
    if (
      event.type === 'section_ready' ||
      event.type === 'stopped' ||
      event.type === 'done' ||
      event.type === 'error'
    ) {
      this.latestDraft.delete(sessionId);
    }

    if (event.type === 'tool_start') {
      this.latestDraft.set(sessionId, {
        toolName: event.toolName,
        content: '',
      });
    }

    const set = this.listeners.get(sessionId);
    if (!set || set.size === 0) {
      if (event.type === 'tool_start' || event.type === 'token') {
        console.warn(
          `[StreamEventBus] No SSE listeners for ${sessionId.slice(-8)} (${event.type}) — draft still stored for status polling`
        );
      }
      return;
    }
    for (const listener of set) {
      try {
        listener(full);
      } catch (err) {
        console.error('[StreamEventBus] Listener error:', err);
      }
    }
  }

  /** Drop listeners + draft when a session is deleted. */
  clear(sessionId: string): void {
    this.latestDraft.delete(sessionId);
    this.listeners.delete(sessionId);
  }

  /**
   * Used by POST /api/agent status as a polling fallback when SSE is down.
   * Returns the current partial text for the session, or null.
   */
  getDraft(sessionId: string): { toolName?: string; content: string } | null {
    return this.latestDraft.get(sessionId) || null;
  }
}

declare global {
  // Survive Next.js hot reloads so SSE subscribers and agent emitters share one bus
  var __streamEventBus: StreamEventBus | undefined;
}

/** Singleton accessor — always use this instead of `new StreamEventBus()`. */
export function getStreamEventBus(): StreamEventBus {
  if (!globalThis.__streamEventBus) {
    globalThis.__streamEventBus = new StreamEventBus();
  }
  return globalThis.__streamEventBus;
}
