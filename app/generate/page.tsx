'use client';
//app/generate/page.tsx - FIXED: Prevents polling race conditions

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AgentThinking from '@/components/AgentThinking';
import SectionCard from '@/components/SectionCard';
import ProgressTracker from '@/components/ProgressTracker';
import { AgentState, Section } from '@/types';
import { Download, ArrowLeft, Loader2, ArrowRight, BookOpen } from 'lucide-react';

function GeneratePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session');

  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [isPolling, setIsPolling] = useState(true);
  const [error, setError] = useState('');

  // 🔧 FIX: Track if we're currently submitting feedback
  const isSubmittingFeedback = useRef(false);
  const lastPollTime = useRef<number>(0);

  // Poll for agent status
  useEffect(() => {
    if (!sessionId) {
      setError('No session ID provided');
      return;
    }

    let retryCount = 0;
    const maxRetries = 5;
    const retryDelay = 500; // 500ms between retries

    const pollStatus = async (isRetry = false) => {
      // 🔧 FIX: Don't poll while submitting feedback
      if (isSubmittingFeedback.current) {
        console.log('[Frontend] ⏸️ Skipping poll (feedback in progress)');
        return;
      }

      // 🔧 FIX: Rate limit polls to once per second minimum
      const now = Date.now();
      if (now - lastPollTime.current < 1000) {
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
          // Parse timestamps in conversation history
          const parsedState = {
            ...data.state,
            conversationHistory: data.state.conversationHistory.map((msg: any) => ({
              ...msg,
              timestamp: new Date(msg.timestamp),
            })),
          };

          setAgentState(parsedState);
          setSections(data.sections || data.state.generatedSections || []);

          // 🔧 FIX: Stop polling if agent is done, waiting, or error
          if (data.state.status === 'completed' ||
            data.state.status === 'error' ||
            data.state.status === 'awaiting_user') {
            setIsPolling(false);
          } else {
            // Resume polling if agent is working
            setIsPolling(true);
          }

          // Reset retry count on success
          retryCount = 0;
        } else {
          // 🔧 FIX: Retry on "Session not found" error (might be timing issue)
          if (data.error === 'Session not found' && retryCount < maxRetries && isRetry) {
            console.log(`[Frontend] ⏳ Session not found, retrying (${retryCount + 1}/${maxRetries})...`);
            retryCount++;
            setTimeout(() => pollStatus(true), retryDelay);
            return;
          }

          setError(data.error || 'Failed to get status');
          setIsPolling(false);
        }
      } catch (err: any) {
        // 🔧 FIX: Retry on network errors
        if (retryCount < maxRetries && isRetry) {
          console.log(`[Frontend] ⏳ Network error, retrying (${retryCount + 1}/${maxRetries})...`);
          retryCount++;
          setTimeout(() => pollStatus(true), retryDelay);
          return;
        }

        console.error('Polling error:', err);
        setError(err.message);
        setIsPolling(false);
      }
    };

    // 🔧 FIX: Add initial delay to ensure session is fully created
    // Then start polling with retry logic
    const initialDelay = setTimeout(() => {
      pollStatus(true); // First poll is a retry attempt
    }, 200);

    // Set up polling interval (every 2 seconds while active)
    const interval = setInterval(() => {
      if (isPolling) {
        pollStatus();
      }
    }, 8000);

    return () => {
      clearTimeout(initialDelay);
      clearInterval(interval);
    };
  }, [sessionId, isPolling]);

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

        // 🔧 FIX: Wait a bit before resuming polling to let backend process
        setTimeout(() => {
          isSubmittingFeedback.current = false;
          setIsPolling(true); // Resume polling
        }, 500);
      } else {
        console.error('[Frontend] ❌ Approval failed');
        isSubmittingFeedback.current = false;
      }
    } catch (err) {
      console.error('Failed to submit approval:', err);
      isSubmittingFeedback.current = false;
    }
  };

  const handleRegenerate = async (sectionId: string, feedback: string) => {
    console.log('🔄 Regenerating section:', sectionId, 'with feedback:', feedback);

    // 🔧 FIX: Set feedback flag
    isSubmittingFeedback.current = true;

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

        // 🔧 FIX: Wait before resuming polling
        setTimeout(() => {
          isSubmittingFeedback.current = false;
          setIsPolling(true); // Resume polling
        }, 500);
      } else {
        console.error('[Frontend] ❌ Regeneration failed');
        isSubmittingFeedback.current = false;
      }
    } catch (err) {
      console.error('Failed to submit regeneration request:', err);
      isSubmittingFeedback.current = false;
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
  const approvedCount = sections.filter(s => s.status === 'approved').length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-md sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push('/')}
              className="flex items-center text-gray-600 hover:text-gray-900 transition-colors font-medium"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back to Home
            </button>

            {isComplete && (
              <div className="flex items-center gap-3">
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
              </div>
            )}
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
              </div>
            </div>

            {sections.length === 0 ? (
              <div className="bg-white rounded-lg shadow-md p-12 text-center border border-gray-200">
                <Loader2 className="w-16 h-16 text-blue-600 animate-spin mx-auto mb-4" />
                <p className="text-gray-700 font-medium text-lg">🤖 Agent is generating your first section...</p>
                <p className="text-sm text-gray-500 mt-2">The agentic AI is autonomously planning and executing MCP tools</p>
                <div className="mt-4 flex justify-center space-x-2">
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                  <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {sections.map(section => (
                  <SectionCard
                    key={section.id}
                    section={section}
                    onApprove={handleApprove}
                    onRegenerate={handleRegenerate}
                    isLocked={agentState.status !== 'awaiting_user'}
                  />
                ))}
              </div>
            )}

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