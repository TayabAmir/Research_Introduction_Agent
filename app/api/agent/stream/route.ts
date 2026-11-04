/**
 * SSE delivery endpoint
 * --------------------------------
 * Browser opens:  GET /api/agent/stream?sessionId=...
 * We keep the HTTP connection open and push events as:
 *   data: {"type":"token","content":"..."}\n\n
 */

import { NextRequest } from 'next/server';
import { getSessionManager } from '@/lib/agent';
import { getStreamEventBus, type StreamEvent } from '@/lib/streaming';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // never cache a live stream

/** Format one SSE message the browser EventSource can parse. */
function encodeSse(event: StreamEvent | { type: string; [key: string]: unknown }): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * Open a long-lived SSE response for one agent session.
 *
 * How it works:
 * 1. Client connects with sessionId
 * 2. We subscribe to that session's StreamEventBus
 * 3. Whenever the agent emits token/tool/status events, we write them to this stream
 * 4. Connection stays open across sections; closes mainly on Stop or client disconnect
 */
export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId');

  if (!sessionId) {
    return new Response(JSON.stringify({ error: 'sessionId required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const sessionManager = getSessionManager();
  // Allow connecting slightly before session is visible (navigation race)
  if (!sessionManager.hasSession(sessionId)) {
    console.warn('[SSE] Session not found yet:', sessionId.slice(-8));
  } else {
    console.log('[SSE] ✅ Client connected:', sessionId.slice(-8));
  }

  const streamBus = getStreamEventBus();
  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  // ReadableStream = the body we keep writing SSE chunks into
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      /** Push one JSON event down the open connection. */
      const send = (payload: StreamEvent | { type: string; [key: string]: unknown }) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSse(payload)));
        } catch {
          cleanup();
        }
      };

      /** Tear down subscription + timers when client leaves or Stop finishes. */
      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
        console.log('[SSE] 🔌 Closed:', sessionId.slice(-8));
      };

      // Immediate ack so the UI can show "live link on"
      send({
        type: 'status',
        sessionId,
        timestamp: new Date().toISOString(),
        status: sessionManager.getSession(sessionId)?.state.status,
        currentStep: sessionManager.getSession(sessionId)?.state.currentStep,
        message: 'SSE connected',
      });

      // If generation already started before we connected, catch up with current draft
      const draft = streamBus.getDraft(sessionId);
      if (draft?.content) {
        send({
          type: 'token',
          sessionId,
          timestamp: new Date().toISOString(),
          toolName: draft.toolName,
          content: '',
          accumulated: draft.content,
        });
      }

      // Forward every future agent event for this session to the browser
      unsubscribe = streamBus.subscribe(sessionId, (event) => {
        send(event);
        // Keep connection open across Approve → next section.
        // Only close when the user explicitly stops.
        if (event.type === 'stopped') {
          setTimeout(cleanup, 100);
        }
      });

      // Heartbeats keep proxies/browsers from treating the connection as idle/dead
      heartbeat = setInterval(() => {
        send({
          type: 'heartbeat',
          sessionId,
          timestamp: new Date().toISOString(),
        });
      }, 10000);

      // Browser closed tab / EventSource aborted → cleanup
      req.signal.addEventListener('abort', cleanup);
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (unsubscribe) unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      // This header is what makes the browser treat the response as SSE
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // disable nginx-style buffering so tokens flush live
    },
  });
}
