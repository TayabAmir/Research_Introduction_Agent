'use client';
//app/generate/page.tsx - SSE streaming + AbortController stop

import { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AgentThinking,
  SectionCard,
  ProgressTracker,
  StreamingDraft,
} from '@/components/generate';
import { AgentState, Section } from '@/types';
import { Download, ArrowLeft, Loader2, ArrowRight, BookOpen, Square } from 'lucide-react';

function GeneratePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session');

  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [isPolling, setIsPolling] = useState(true);
  const [error, setError] = useState('');
  const [streamDraft, setStreamDraft] = useState('');
  const [streamingTool, setStreamingTool] = useState<string | undefined>();
  const [isStreaming, setIsStreaming] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [stoppedByUser, setStoppedByUser] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [sseEpoch, setSseEpoch] = useState(0);

  // 🔧 FIX: Track if we're currently submitting feedback
  const isSubmittingFeedback = useRef(false);
  const lastPollTime = useRef<number>(0);
  const streamAbortRef = useRef<AbortController | null>(null);
  const pollStatusRef = useRef<((force?: boolean) => Promise<void>) | null>(null);
  const streamDraftRef = useRef<HTMLDivElement | null>(null);
  const reconnectSseRef = useRef<(() => void) | null>(null);

  const scrollDraftIntoView = useCallback(() => {
    // Keep the live draft visible after Approve when older sections push it up
    requestAnimationFrame(() => {
      streamDraftRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  const refreshStatus = useCallback(async (isRetry = false) => {
    if (!sessionId) return;

    const now = Date.now();
    if (now - lastPollTime.current < 800 && !isRetry) {
      return;
    }
    lastPollTime.current = now;

    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'status',
          sessionId,
        }),
      });

      const data = await response.json();

      if (data.success) {
        const parsedState = {
          ...data.state,
          conversationHistory: data.state.conversationHistory.map((msg: any) => ({
            ...msg,
            timestamp: new Date(msg.timestamp),
          })),
        };

        // While approving/regenerating, still update streaming draft + agent status,
        // but avoid clobbering optimistic section status flips.
        if (!isSubmittingFeedback.current) {
          setAgentState(parsedState);
          setSections(data.sections || data.state.generatedSections || []);
        } else {
          setAgentState((prev) =>
            prev
              ? {
                  ...prev,
                  status: parsedState.status,
                  currentStep: parsedState.currentStep,
                  conversationHistory: parsedState.conversationHistory,
                }
              : parsedState
          );
        }

        const working =
          data.isExecuting ||
          data.state.status === 'thinking' ||
          data.state.status === 'executing_tool' ||
          data.state.status === 'idle';

        // Polling fallback: show partial LLM output even if SSE is down
        if (data.streamingDraft?.content) {
          setStreamDraft(data.streamingDraft.content);
          setStreamingTool(data.streamingDraft.toolName || 'next');
          setIsStreaming(true);
          scrollDraftIntoView();
        } else if (working) {
          // Show the streaming panel for every section, not only the first
          setIsStreaming(true);
          if (data.streamingDraft?.toolName) {
            setStreamingTool(data.streamingDraft.toolName);
          }
        } else if (
          data.state.status === 'awaiting_user' ||
          data.state.status === 'completed' ||
          data.state.status === 'error'
        ) {
          setIsStreaming(false);
          setStreamDraft('');
          setStreamingTool(undefined);
        }

        if (
          data.state.status === 'completed' ||
          data.state.status === 'error' ||
          data.state.status === 'awaiting_user'
        ) {
          setIsPolling(false);
        } else {
          setIsPolling(true);
        }
      } else if (data.error === 'Session not found' && isRetry) {
        throw new Error('Session not found');
      } else if (!isSubmittingFeedback.current) {
        setError(data.error || 'Failed to get status');
        setIsPolling(false);
      }
    } catch (err: any) {
      if (isRetry) throw err;
      console.error('Polling error:', err);
      if (!isSubmittingFeedback.current) {
        setError(err.message);
        setIsPolling(false);
      }
    }
  }, [sessionId, scrollDraftIntoView]);

  pollStatusRef.current = () => refreshStatus(false);

  // Poll for agent status (backup to SSE for section/state sync)
  useEffect(() => {
    if (!sessionId) {
      setError('No session ID provided');
      return;
    }

    let retryCount = 0;
    const maxRetries = 5;
    const retryDelay = 500;

    const pollWithRetry = async () => {
      try {
        await refreshStatus(true);
        retryCount = 0;
      } catch {
        if (retryCount < maxRetries) {
          retryCount++;
          console.log(`[Frontend] ⏳ Retrying status (${retryCount}/${maxRetries})...`);
          setTimeout(pollWithRetry, retryDelay);
        } else {
          setError('Session not found');
          setIsPolling(false);
        }
      }
    };

    const initialDelay = setTimeout(pollWithRetry, 200);

    // Poll faster while generating so draft fallback feels near-live
    const interval = setInterval(() => {
      if (isPolling) {
        refreshStatus(false);
      }
    }, isPolling ? 1500 : 8000);

    return () => {
      clearTimeout(initialDelay);
      clearInterval(interval);
    };
  }, [sessionId, isPolling, refreshStatus]);

  /**
   * INTERVIEW: Browser side of SSE
   * ------------------------------
   * EventSource opens GET /api/agent/stream?sessionId=...
   * Each `data: {...}` message becomes a stream event:
   * - token        → append / replace streamDraft (partial output)
   * - tool_start   → show StreamingDraft for that section
   * - section_ready→ clear draft; refresh finished SectionCards
   * - stopped      → user cancelled; show stopped banner
   * Auto-reconnects if the connection drops mid-session.
   */
  useEffect(() => {
    if (!sessionId) return;

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;
    let consecutiveFailures = 0;

    /** Map SSE event types → React state updates for loading / partial / stop. */
    const handleStreamEvent = (event: any) => {
      switch (event.type) {
        case 'tool_start':
          // Loading: open the live panel for this tool/section
          setStreamingTool(event.toolName);
          setStreamDraft('');
          setIsStreaming(true);
          setStoppedByUser(false);
          setIsPolling(true);
          scrollDraftIntoView();
          break;
        case 'token':
          // Partial output: grow the draft as Gemini chunks arrive
          setIsStreaming(true);
          if (event.toolName) setStreamingTool(event.toolName);
          if (typeof event.accumulated === 'string') {
            setStreamDraft(event.accumulated);
          } else if (event.content) {
            setStreamDraft((prev) => prev + event.content);
          }
          scrollDraftIntoView();
          break;
        case 'tool_end':
          // Keep draft visible until section_ready / status clears it
          break;
        case 'section_ready':
          // Finished structured section is ready → show SectionCard instead
          setIsStreaming(false);
          setStreamDraft('');
          setStreamingTool(undefined);
          setIsPolling(true);
          pollStatusRef.current?.();
          break;
        case 'status':
          if (event.message === 'SSE connected') {
            console.log('[Frontend] ✅ SSE connected');
          }
          if (event.status || event.currentStep) {
            setAgentState((prev) =>
              prev
                ? {
                    ...prev,
                    status: event.status || prev.status,
                    currentStep: event.currentStep || prev.currentStep,
                  }
                : prev
            );
          }
          break;
        case 'stopped':
          // Cancel confirmed by server (AbortSignal fired)
          setIsStreaming(false);
          setIsStopping(false);
          setStoppedByUser(true);
          setIsPolling(false);
          setAgentState((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'error',
                  error: event.message || 'Stopped by user',
                  currentStep: 'stopped',
                }
              : prev
          );
          pollStatusRef.current?.();
          break;
        case 'done':
          setIsStreaming(false);
          if (
            event.status === 'awaiting_user' ||
            event.status === 'completed'
          ) {
            setIsPolling(false);
          } else {
            setIsPolling(true);
          }
          pollStatusRef.current?.();
          break;
        case 'error':
          setIsStreaming(false);
          setIsPolling(false);
          pollStatusRef.current?.();
          break;
        case 'heartbeat':
          break;
        default:
          break;
      }
    };

    /** Open (or re-open) the SSE connection to the agent stream endpoint. */
    const connect = () => {
      if (cancelled) return;

      // Close any prior connection
      if (es) {
        es.close();
        es = null;
      }

      const url = `/api/agent/stream?sessionId=${encodeURIComponent(sessionId)}`;
      console.log('[Frontend] Connecting SSE:', url);
      // Browser-native SSE client — parses `data: ...\n\n` messages for us
      es = new EventSource(url);
      streamAbortRef.current = null;

      es.onopen = () => {
        consecutiveFailures = 0;
        setSseConnected(true); // drives the "live link on" badge
        console.log('[Frontend] SSE open');
      };

      es.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data);
          handleStreamEvent(event);
        } catch (parseErr) {
          console.warn('[Frontend] Bad SSE payload', parseErr);
        }
      };

      es.onerror = () => {
        setSseConnected(false);
        // If the stream fully closed, reconnect with backoff (proxy idle timeouts, etc.)
        if (cancelled) return;
        if (es?.readyState === EventSource.CLOSED) {
          consecutiveFailures += 1;
          es.close();
          es = null;
          const delay = Math.min(1000 * consecutiveFailures, 5000);
          console.warn(`[Frontend] SSE closed — reconnecting in ${delay}ms`);
          reconnectTimer = setTimeout(connect, delay);
        }
      };
    };

    reconnectSseRef.current = () => {
      consecutiveFailures = 0;
      connect();
    };

    const startTimer = setTimeout(connect, 100);

    return () => {
      cancelled = true;
      reconnectSseRef.current = null;
      clearTimeout(startTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) es.close();
    };
  }, [sessionId, sseEpoch, scrollDraftIntoView]);

  const beginNextSectionStream = () => {
    setStoppedByUser(false);
    setIsStopping(false);
    setStreamDraft('');
    setStreamingTool('next');
    setIsStreaming(true);
    setIsPolling(true);
    setSseEpoch((n) => n + 1); // force SSE reconnect for the next section
    scrollDraftIntoView();
  };

  /**
   * INTERVIEW: Stop Generating
   * --------------------------
   * Posts action:'stop' → sessionManager.abortSession() → AbortSignal
   * → Gemini request cancelled. UI also flips to stopped state immediately.
   */
  const handleStopGenerating = async () => {
    if (!sessionId || isStopping) return;
    setIsStopping(true);
    console.log('[Frontend] 🛑 Stop Generating');

    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'stop', // server aborts the real in-flight LLM call
          sessionId,
        }),
      });

      const data = await response.json();
      if (data.success) {
        setIsStreaming(false);
        setIsPolling(false);
        setStoppedByUser(true);
        setAgentState((prev) =>
          prev
            ? {
                ...prev,
                status: 'error',
                error: 'Stopped by user',
                currentStep: 'stopped',
              }
            : prev
        );
      } else {
        console.error('[Frontend] Stop failed:', data.error);
        setIsStopping(false);
      }
    } catch (err) {
      console.error('Failed to stop generation:', err);
      setIsStopping(false);
    }
  };

  const handleApprove = async (sectionId: string) => {
    console.log('✅ Approving section:', sectionId);

    // 🔧 FIX: Set feedback flag to prevent polling race conditions
    isSubmittingFeedback.current = true;

    // Update local state immediately for better UX
    setSections(prev =>
      prev.map(s =>
        s.id === sectionId
          ? { ...s, status: 'approved' as const }
          : s
      )
    );

    // Submit feedback to agent
    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'feedback',
          sessionId,
          feedback: {
            sectionId,
            approved: true,
          },
        }),
      });

      if (response.ok) {
        console.log('[Frontend] ✅ Approval submitted');
        beginNextSectionStream();

        // 🔧 FIX: Wait a bit before clearing feedback lock
        setTimeout(() => {
          isSubmittingFeedback.current = false;
          setIsPolling(true);
          pollStatusRef.current?.();
          reconnectSseRef.current?.();
        }, 300);
      } else {
        console.error('[Frontend] ❌ Approval failed');
        isSubmittingFeedback.current = false;
        setIsStreaming(false);
      }
    } catch (err) {
      console.error('Failed to submit approval:', err);
      isSubmittingFeedback.current = false;
      setIsStreaming(false);
    }
  };

  const handleRegenerate = async (sectionId: string, feedback: string) => {
    console.log('🔄 Regenerating section:', sectionId, 'with feedback:', feedback);

    // 🔧 FIX: Set feedback flag
    isSubmittingFeedback.current = true;
    beginNextSectionStream();
    setStreamingTool('regenerate_with_improvements');

    // Update local state
    setSections(prev =>
      prev.map(s =>
        s.id === sectionId
          ? { ...s, status: 'regenerating' as const }
          : s
      )
    );

    // Submit feedback to agent
    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'feedback',
          sessionId,
          feedback: {
            sectionId,
            approved: false,
            comments: feedback,
            requestedChanges: [feedback],
          },
        }),
      });

      if (response.ok) {
        console.log('[Frontend] ✅ Regeneration submitted');

        setTimeout(() => {
          isSubmittingFeedback.current = false;
          setIsPolling(true);
          pollStatusRef.current?.();
          reconnectSseRef.current?.();
        }, 300);
      } else {
        console.error('[Frontend] ❌ Regeneration failed');
        isSubmittingFeedback.current = false;
        setIsStreaming(false);
      }
    } catch (err) {
      console.error('Failed to submit regeneration request:', err);
      isSubmittingFeedback.current = false;
      setIsStreaming(false);
    }
  };

  const handleDownload = async () => {
    try {
      console.log('📥 Downloading document...');

      const response = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sections,
          userInput: agentState?.userInput,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate document');
      }

      // Create download link
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `research-intro-${agentState?.userInput.topic.toLowerCase().replace(/\s+/g, '-')}.docx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      console.log('✅ Download complete!');
    } catch (err) {
      console.error('Download error:', err);
      alert('Failed to download document. Please try again.');
    }
  };

  const handleMoveToLiteratureReview = () => {
    console.log('📚 Moving to Literature Review...');
    router.push(`/literature-review?session=${sessionId}`);
  };

  if (!sessionId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
        <div className="text-center bg-white p-8 rounded-lg shadow-lg">
          <p className="text-red-600 mb-4 text-lg font-semibold">⚠️ No session ID provided</p>
          <button
            onClick={() => router.push('/')}
            className="text-blue-600 hover:underline font-medium"
          >
            ← Go back to home
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
        <div className="text-center bg-white p-8 rounded-lg shadow-lg">
          <p className="text-red-600 mb-4 text-lg font-semibold">⚠️ {error}</p>
          <button
            onClick={() => router.push('/')}
            className="text-blue-600 hover:underline font-medium"
          >
            ← Go back to home
          </button>
        </div>
      </div>
    );
  }

  if (!agentState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-blue-600 animate-spin mx-auto mb-4" />
          <p className="text-gray-600 font-medium">Loading agent state...</p>
          <p className="text-sm text-gray-500 mt-2">Initializing agentic AI system</p>
        </div>
      </div>
    );
  }

  const isComplete = agentState.status === 'completed';
  const isWorking =
    !stoppedByUser &&
    (isStreaming ||
      agentState.status === 'thinking' ||
      agentState.status === 'executing_tool' ||
      agentState.status === 'idle');
  const approvedCount = sections.filter(s => s.status === 'approved').length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-md sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <button
              onClick={() => router.push('/')}
              className="flex items-center text-gray-600 hover:text-gray-900 transition-colors font-medium"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back to Home
            </button>

            <div className="flex items-center gap-3">
              {isWorking && (
                <button
                  onClick={handleStopGenerating}
                  disabled={isStopping}
                  className="flex items-center bg-red-600 text-white px-5 py-2.5 rounded-lg hover:bg-red-700 transition-all shadow-md hover:shadow-lg font-medium disabled:opacity-60"
                >
                  {isStopping ? (
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  ) : (
                    <Square className="w-4 h-4 mr-2 fill-current" />
                  )}
                  {isStopping ? 'Stopping…' : 'Stop Generating'}
                </button>
              )}

              {isComplete && (
                <>
                  <button
                    onClick={handleDownload}
                    className="flex items-center bg-gradient-to-r from-blue-600 to-purple-600 text-white px-5 py-2.5 rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md hover:shadow-lg font-medium"
                  >
                    <Download className="w-5 h-5 mr-2" />
                    Download Document
                  </button>
                  <button
                    onClick={handleMoveToLiteratureReview}
                    className="flex items-center bg-gradient-to-r from-green-600 to-teal-600 text-white px-5 py-2.5 rounded-lg hover:from-green-700 hover:to-teal-700 transition-all shadow-md hover:shadow-lg font-medium"
                  >
                    <BookOpen className="w-5 h-5 mr-2" />
                    Move to Literature Review
                    <ArrowRight className="w-5 h-5 ml-2" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column - Progress & Agent Status */}
          <div className="space-y-6">
            <ProgressTracker sections={sections} />
            <AgentThinking state={agentState} />
          </div>

          {/* Right Column - Generated Sections */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                📝 Generated Sections
              </h2>
              <p className="text-gray-600">
                Review each section and approve or request regeneration
              </p>
              <div className="mt-3 flex items-center space-x-2 text-sm">
                <span className="bg-green-100 text-green-800 px-3 py-1 rounded-full font-medium">
                  {approvedCount} approved
                </span>
                <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full font-medium">
                  {sections.length - approvedCount} pending
                </span>
                {isStreaming && (
                  <span className="bg-purple-100 text-purple-800 px-3 py-1 rounded-full font-medium">
                    streaming
                  </span>
                )}
                <span
                  className={`px-3 py-1 rounded-full font-medium ${
                    sseConnected
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {sseConnected ? 'live link on' : 'live link off'}
                </span>
              </div>
            </div>

            {stoppedByUser && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 text-amber-900">
                <p className="font-semibold">Generation stopped</p>
                <p className="text-sm mt-1">
                  The in-flight LLM request was aborted. Any sections already completed are kept below.
                </p>
              </div>
            )}

            {sections.length === 0 && !isStreaming && !streamDraft ? (
              <div className="bg-white rounded-lg shadow-md p-12 text-center border border-gray-200">
                {stoppedByUser ? (
                  <>
                    <p className="text-gray-700 font-medium text-lg">No sections were completed before stop.</p>
                    <button
                      onClick={() => router.push('/')}
                      className="mt-4 text-blue-600 hover:underline font-medium"
                    >
                      ← Start a new session
                    </button>
                  </>
                ) : (
                  <>
                    <Loader2 className="w-16 h-16 text-blue-600 animate-spin mx-auto mb-4" />
                    <p className="text-gray-700 font-medium text-lg">🤖 Agent is generating your first section...</p>
                    <p className="text-sm text-gray-500 mt-2">Tokens will appear here as they stream from the model</p>
                    <div className="mt-4 flex justify-center space-x-2">
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                      <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                    </div>
                  </>
                )}
              </div>
            ) : null}

            {sections.length > 0 && (
              <div className="space-y-4">
                {sections.map(section => (
                  <SectionCard
                    key={section.id}
                    section={section}
                    onApprove={handleApprove}
                    onRegenerate={handleRegenerate}
                    isLocked={agentState.status !== 'awaiting_user' || stoppedByUser}
                  />
                ))}
              </div>
            )}

            {/* Place live draft AFTER completed sections so Approve → next stream stays on-screen */}
            <StreamingDraft
              ref={streamDraftRef}
              toolName={streamingTool}
              content={streamDraft}
              isStreaming={isStreaming}
            />

            {isComplete && (
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-2 border-green-300 rounded-lg p-8 text-center shadow-lg">
                <div className="text-6xl mb-4">🎉</div>
                <h3 className="text-2xl font-bold text-green-900 mb-2">
                  Generation Complete!
                </h3>
                <p className="text-green-700 mb-6">
                  All {sections.length} sections have been generated and approved by the agentic AI system
                </p>
                <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                  <button
                    onClick={handleDownload}
                    className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-8 py-3 rounded-lg hover:from-green-700 hover:to-emerald-700 transition-all shadow-md hover:shadow-lg inline-flex items-center font-semibold text-lg"
                  >
                    <Download className="w-6 h-6 mr-2" />
                    Download Your Research Introduction
                  </button>
                  <button
                    onClick={handleMoveToLiteratureReview}
                    className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-8 py-3 rounded-lg hover:from-blue-700 hover:to-indigo-700 transition-all shadow-md hover:shadow-lg inline-flex items-center font-semibold text-lg"
                  >
                    <BookOpen className="w-6 h-6 mr-2" />
                    Move to Literature Review
                    <ArrowRight className="w-6 h-6 ml-2" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function GeneratePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-blue-600 animate-spin mx-auto mb-4" />
          <p className="text-gray-600 font-medium">Initializing...</p>
        </div>
      </div>
    }>
      <GeneratePageContent />
    </Suspense>
  );
}