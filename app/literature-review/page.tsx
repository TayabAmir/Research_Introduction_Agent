'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, BookOpen, Loader2, Search, FileText, CheckCircle, Brain, Target, Sparkles, Database, Download } from 'lucide-react';
import { Suspense } from 'react';
import LiteratureProgressTracker from '@/components/LiteratureProgressTracker';
import AgentThinking from '@/components/AgentThinking';
import PaperCard from '@/components/PaperCard';
import SectionCard from '@/components/SectionCard';
import SearchQueryHistory from '@/components/SearchQueryHistory';
import ToolExecutionResults from '@/components/ToolExecutionResults';
import IterationSummary from '@/components/IterationSummary';
import ResearchPlanDisplay from '@/components/ResearchPlanDisplay';
import { ResearchPaper, LiteratureReviewAgentState, Section, ResearchPlan } from '@/types';

function LiteratureReviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session');

  const [papers, setPapers] = useState<ResearchPaper[]>([]);
  const [currentStep, setCurrentStep] = useState<'planning' | 'searching' | 'indexing' | 'analyzing' | 'generating' | 'completed' | 'initializing' | 'thinking'>('initializing');
  const [agentState, setAgentState] = useState<LiteratureReviewAgentState | null>(null);
  const [topic, setTopic] = useState<string>('');
  const [problemStatement, setProblemStatement] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [researchPlan, setResearchPlan] = useState<ResearchPlan | null>(null);
  const [literatureReview, setLiteratureReview] = useState<Section | null>(null);

  // Initialize literature review agent
  const initializeAgent = useCallback(async () => {
    if (!sessionId || !topic || !problemStatement) return;

    try {
      console.log('[Literature Review] Initializing agent...', { sessionId, topic });

      const startResponse = await fetch('/api/literature-review/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          sessionId,
          topic,
          problemStatement,
          existingPapersCount: papers.length,
        }),
      });

      const startData = await startResponse.json();

      if (!startData.success) {
        throw new Error(startData.error || 'Failed to start agent');
      }

      console.log('[Literature Review] Agent started');
    } catch (err: any) {
      console.error('Agent initialization error:', err);
      setError(err.message || 'Failed to initialize agent');
    }
  }, [sessionId, topic, problemStatement, papers.length]);

  // Fetch papers from Session
  const fetchPapers = useCallback(async () => {
    if (!sessionId) return;

    // Optimization: If papers are already in agent state, use them
    if (agentState?.metadata?.papers && Array.isArray(agentState.metadata.papers) && agentState.metadata.papers.length > 0) {
      setPapers(agentState.metadata.papers as ResearchPaper[]);
      return;
    }

    try {
      console.log('[LitReview Page] 📥 Fetching papers...', { sessionId: sessionId.slice(-8) });
      const response = await fetch(`/api/literature-review/papers?session=${sessionId}`);
      const data = await response.json();

      if (data.success && data.papers) {
        setPapers(data.papers);
        if (data.papers.length > 0) {
          console.log('[LitReview Page] ✅ Fetched', data.papers.length, 'papers');
        }
      } else {
        console.warn('[LitReview Page] ⚠️ Failed to fetch papers:', data.error || 'Unknown error');
      }
    } catch (err: any) {
      console.error('[LitReview Page] ❌ Paper fetching error:', err);
    }
  }, [sessionId, agentState]);


  const handleDownload = async () => {
    if (!literatureReview) return;
    try {
      console.log('📥 Downloading literature review as DOCX...');
      const response = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sections: [literatureReview],
          userInput: agentState?.userInput || {
            topic: topic || 'Literature Review',
            department: 'Research',
            semester: 'N/A',
            experience: 'N/A'
          },
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to generate document');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `literature-review-${topic?.toLowerCase().replace(/\s+/g, '-') || 'generated'}.docx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e) {
      console.error('Download error', e);
      alert('Failed to download document. Please try again.');
    }
  };

  // Get topic and problem statement from session
  useEffect(() => {
    if (topic && problemStatement) return;
    if (!sessionId) {
      setError('No session ID provided');
      return;
    }

    const fetchSessionInfo = async () => {
      try {
        const response = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status', sessionId }),
        });

        const data = await response.json();
        if (data.success && data.state?.userInput?.topic) {
          const mainTopic = data.state.userInput.topic;
          setTopic(mainTopic);

          const problemSection = data.sections?.find((s: Section) => s.type === 'problem_statement');
          let problemStmt = '';

          if (problemSection?.content) {
            try {
              const problemData = JSON.parse(problemSection.content);
              problemStmt = problemData.mainProblem || problemData.scope || problemSection.content;
            } catch {
              problemStmt = problemSection.content;
            }
          } else {
            problemStmt = `Research on ${mainTopic}`;
          }
          setProblemStatement(problemStmt);
        } else {
          setError('Failed to fetch session information');
        }
      } catch (err: any) {
        console.error('Failed to fetch session:', err);
        setError(err.message);
      }
    };

    if (sessionId) fetchSessionInfo();
  }, [sessionId, topic, problemStatement]);

  useEffect(() => {
    if (topic && problemStatement && sessionId) {
      initializeAgent();
    }
  }, [topic, problemStatement, sessionId, initializeAgent]);

  // Derived step logic helper
  const deriveCurrentStep = (state: LiteratureReviewAgentState | null, explicitStep: string): any => {
    if (!state) return 'initializing';

    // If complete, respect that
    if (state.status === 'completed' || explicitStep === 'completed') return 'completed';
    if (explicitStep === 'generating') return 'generating';

    // Check data to force progression
    const hasPlan = !!state.researchPlan;
    const hasPapers = state.papersRetrieved > 0;
    const hasIndexed = state.indexedPaperIds && state.indexedPaperIds.length > 0;
    const hasReview = state.generatedSections && state.generatedSections.some(s => s.type === 'literature_survey' || s.type === 'literature_review');

    if (hasReview) return 'generating'; // Or completed?
    if (explicitStep === 'analyzing' || (hasIndexed && hasPapers)) return 'analyzing'; // Or indexing?
    if (hasIndexed) return 'indexing';
    if (hasPapers) return 'searching'; // If we have papers, we are at least searching/done searching
    if (hasPlan) return 'searching'; // If plan exists, we are ready to search. explicitStep might be 'planning' but we are done planning.

    // Default to explicit step if no data overrides
    let displayStep = explicitStep;
    if (displayStep === 'initializing' || displayStep === 'thinking') displayStep = 'planning';

    // Map executing_* steps
    if (displayStep.startsWith('executing_')) {
      const toolName = displayStep.replace('executing_', '');
      if (toolName === 'create_literature_review_plan') displayStep = 'planning';
      else if (toolName === 'search_more_papers') displayStep = 'searching';
      else if (toolName === 'index_additional_papers' || toolName === 'index_papers_in_rag') displayStep = 'indexing';
      else if (toolName === 'search_papers_with_rag') displayStep = 'analyzing';
      else if (toolName === 'generate_literature_review_with_rag') displayStep = 'generating';
    }

    return displayStep;
  };

  useEffect(() => {
    if (!sessionId || !topic || !problemStatement) return;

    let retryCount = 0;
    const maxRetries = 5;
    let isPolling = true;

    const pollStatus = async (isRetry = false) => {
      if (!isPolling) return;

      try {
        const response = await fetch('/api/literature-review/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status', sessionId }),
        });

        const data = await response.json();

        if (data.success && data.state) {
          const parsedState = {
            ...data.state,
            conversationHistory: (data.state.conversationHistory || []).map((msg: any) => ({
              ...msg,
              timestamp: msg.timestamp ? new Date(msg.timestamp) : new Date(),
            })),
          } as LiteratureReviewAgentState;

          setAgentState(parsedState);

          // Use derived step logic
          const explicitStep = parsedState.currentStep || 'initializing';
          const calculatedStep = deriveCurrentStep(parsedState, explicitStep);
          setCurrentStep(calculatedStep);

          if (parsedState.researchPlan) setResearchPlan(parsedState.researchPlan);

          // Fetch papers logic
          if (parsedState.status === 'thinking' || parsedState.status === 'executing_tool' || parsedState.status === 'completed') {
            const previousCount = agentState?.papersRetrieved || 0;
            const newCount = parsedState.papersRetrieved || 0;
            if (newCount > previousCount || newCount > 0) {
              fetchPapers();
            }
          }

          if (data.sections && data.sections.length > 0) {
            const reviewSection = data.sections.find((s: Section) => s.type === 'literature_survey' || s.type === 'literature_review');
            if (reviewSection) {
              setLiteratureReview(reviewSection);
              setCurrentStep('completed');
            }
          }

          if (parsedState.status === 'completed' || parsedState.status === 'error' || parsedState.status === 'awaiting_user') {
            isPolling = false;
          }
          retryCount = 0;
        } else {
          if (retryCount < maxRetries && isRetry) {
            retryCount++;
            setTimeout(() => pollStatus(true), 500);
          } else {
            setError(data.error || 'Failed to get status');
            isPolling = false;
          }
        }
      } catch (err: any) {
        if (retryCount < maxRetries && isRetry) {
          retryCount++;
          setTimeout(() => pollStatus(true), 500);
        } else {
          setError('Failed to connect to agent');
          isPolling = false;
        }
      }
    };

    const initialDelay = setTimeout(() => pollStatus(true), 200);
    const interval = setInterval(() => { if (isPolling) pollStatus(); }, 8000);

    // Poll papers occasionally
    const papersInterval = setInterval(() => {
      if (agentState && (agentState.status === 'thinking' || agentState.status === 'executing_tool')) {
        fetchPapers();
      }
    }, 10000);

    return () => { isPolling = false; clearTimeout(initialDelay); clearInterval(interval); clearInterval(papersInterval); };
  }, [sessionId, fetchPapers, agentState, topic, problemStatement]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-pink-50">
      <header className="border-b bg-white/80 backdrop-blur-md sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push(`/generate?session=${sessionId}`)}
              className="flex items-center text-gray-600 hover:text-gray-900 transition-colors font-medium"
            >
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back to Paper Generation
            </button>
            <div className="flex items-center text-gray-700">
              <BookOpen className="w-6 h-6 mr-2" />
              <h1 className="text-xl font-bold">Literature Review</h1>
              {literatureReview && (
                <button
                  onClick={handleDownload}
                  className="flex items-center bg-gradient-to-r from-blue-600 to-purple-600 text-white px-5 py-2.5 rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md hover:shadow-lg font-medium ml-4"
                >
                  <Download className="w-5 h-5 mr-2" />
                  Download Document
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column - Progress & Status Only */}
          <div className="space-y-6">
            <LiteratureProgressTracker
              currentStep={currentStep}
              papersFound={Math.max(agentState?.papersRetrieved || 0, papers.length)}
              currentQuestion={agentState?.currentQuestion}
              iterationCount={agentState?.iterationCount}
            />
            {agentState && <AgentThinking state={agentState} realPaperCount={Math.max(agentState?.papersRetrieved || 0, papers.length)} />}
          </div>

          {/* Right Column - Main Feed */}
          <div className="lg:col-span-2 space-y-6">
            {/* Main Results Header */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 flex justify-between items-center">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">Research Progress & Results</h2>
                {topic && <p className="text-gray-500 text-sm mt-1">Topic: <span className="font-semibold">{topic}</span></p>}
              </div>
              <div className="flex gap-2">
                {(agentState?.papersRetrieved || papers.length > 0) ? <span className="bg-purple-100 text-purple-800 px-3 py-1 rounded-full text-sm font-medium">{Math.max(agentState?.papersRetrieved || 0, papers.length)} Papers</span> : null}
                {literatureReview ? <span className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-medium">Review Ready</span> : null}
              </div>
            </div>

            {/* Error Display */}
            {error && <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">{error}</div>}

            {/* 1. Research Plan Card */}
            {researchPlan && (
              <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                <ResearchPlanDisplay plan={researchPlan} />
              </div>
            )}

            {/* 2. Search & Retrieval Section */}
            {(papers.length > 0 || (agentState?.searchQueries && agentState.searchQueries.length > 0)) && (
              <div className="bg-white rounded-lg shadow-md border border-gray-200 p-6 animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
                <div className="flex items-center mb-4 border-b pb-2">
                  <Search className="w-5 h-5 mr-2 text-purple-600" />
                  <h3 className="text-lg font-bold text-gray-900">Literature Search</h3>
                </div>

                {/* Queries */}
                {agentState?.searchQueries && agentState.searchQueries.length > 0 && (
                  <div className="mb-6">
                    <SearchQueryHistory queries={agentState.searchQueries} />
                  </div>
                )}

                {/* Papers Grid */}
                {papers.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-gray-800 mb-3 flex items-center">
                      <Database className="w-4 h-4 mr-2" /> Retrieved Papers ({papers.length})
                    </h4>
                    <div className="grid md:grid-cols-2 gap-4 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                      {papers.map(paper => (
                        <PaperCard key={paper.id} paper={paper} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. Analysis & Iteration Log */}
            {agentState?.iterationSummaries && agentState.iterationSummaries.length > 0 && (
              <div className="bg-white rounded-lg shadow-md border border-gray-200 p-6 animate-in fade-in slide-in-from-bottom-4 duration-500 delay-200">
                <div className="flex items-center mb-4 border-b pb-2">
                  <Brain className="w-5 h-5 mr-2 text-indigo-600" />
                  <h3 className="text-lg font-bold text-gray-900">Analysis & Iterations</h3>
                </div>
                <IterationSummary summaries={agentState.iterationSummaries} />
              </div>
            )}

            {/* 4. Final Literature Review */}
            {literatureReview && (
              <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-300">

                <SectionCard
                  section={literatureReview}
                  onApprove={async () => setLiteratureReview(prev => prev ? { ...prev, status: 'approved' } : null)}
                  onRegenerate={async () => { }}
                  isLocked={false}
                />

                <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-2 border-green-300 rounded-lg p-8 text-center shadow-lg mt-8">
                  <div className="text-6xl mb-4">🎉</div>
                  <h3 className="text-2xl font-bold text-green-900 mb-2">
                    Literature Review Complete!
                  </h3>
                  <p className="text-green-700 mb-6">
                    The agent has successfully analyzed the papers and generated a comprehensive review.
                  </p>
                  <div className="flex justify-center">
                    <button
                      onClick={handleDownload}
                      className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-8 py-3 rounded-lg hover:from-green-700 hover:to-emerald-700 transition-all shadow-md hover:shadow-lg inline-flex items-center font-semibold text-lg"
                    >
                      <Download className="w-6 h-6 mr-2" />
                      Download DOCX
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Loading State for Main Panel if empty */}
            {!researchPlan && !literatureReview && papers.length === 0 && (
              <div className="bg-white rounded-lg shadow-md p-12 text-center border border-gray-200">
                <Loader2 className="w-16 h-16 text-purple-600 animate-spin mx-auto mb-4" />
                <p className="text-gray-700 font-medium text-lg">Agent is starting research...</p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function LiteratureReviewPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>}>
      <LiteratureReviewContent />
    </Suspense>
  );
}
