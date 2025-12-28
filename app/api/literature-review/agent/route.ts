// app/api/literature-review/agent/route.ts - Simplified Literature Review API
import { NextRequest, NextResponse } from 'next/server';
import { runSimpleLiteratureReview, SimpleLitReviewProgress } from '@/lib/agent/simple-literature-review';
import { getSessionManager } from '@/lib/agent/session-manager';
import { validateProvider } from '@/lib/agent/llm-provider';
import { Section } from '@/types';

// Track running promises in memory (these are still lost on restart, but state will be persisted)
const runningPromises = new Map<string, Promise<void>>();

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, sessionId, topic, problemStatement } = body;
    const sessionManager = getSessionManager();
    const sessionKey = `litreview_${sessionId}`;

    console.log('\n[LitReview API] 🔷', action, sessionId ? `[${sessionId.slice(-8)}]` : '');

    const validation = validateProvider();
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error || 'LLM provider not configured' },
        { status: 500 }
      );
    }

    // ============================================
    // START - Start new literature review
    // ============================================
    if (action === 'start') {
      if (!sessionId || !topic) {
        return NextResponse.json(
          { success: false, error: 'sessionId and topic required' },
          { status: 400 }
        );
      }

      // Check if already exists in SessionManager
      const existingSession = sessionManager.getSession(sessionKey as any);
      if (existingSession && existingSession.state.status === 'executing_tool') {
        return NextResponse.json({
          success: true,
          sessionId,
          state: existingSession.state,
          message: 'Already running',
        });
      }

      // Initial State
      const initialState = {
        status: 'executing_tool', // Mapped to 'running' for frontend
        currentStep: 'planning',
        papersRetrieved: 0,
        indexedPaperIds: [],
        researchPlan: undefined,
        searchQueries: [],
        questions: [],
        toolResults: [],
        iterationSummaries: [],
        iterationCount: 1,
        generatedSections: [],
        conversationHistory: [],
        goal: `Generate literature review for: ${topic}`,
        userInput: {
          topic: topic,
          department: 'Research',
          semester: 1,
          experience: 'intermediate'
        },
        metadata: {
          topic,
          problemStatement: problemStatement || `Research on ${topic}`,
          // Store simpler papers array in metadata to avoid schema conflicts or full reconstruction
          papers: []
        }
      };

      // Create/Update session
      sessionManager.updateState(sessionKey as any, initialState as any);
      console.log('[LitReview API] ✅ Starting simplified workflow:', sessionId.slice(-8));

      // Run workflow in background
      const workflowPromise = (async () => {
        try {
          const result = await runSimpleLiteratureReview(
            topic,
            problemStatement || `Research on ${topic}`,
            (progress) => {
              // Update persistent state
              const currentSession = sessionManager.getSession(sessionKey as any);
              if (currentSession) {
                const newState = { ...currentSession.state } as any;

                newState.currentStep = progress.step;

                // Populate conversationHistory to drive UI stats (MCP Calls)
                if (!newState.conversationHistory) newState.conversationHistory = [];

                const addToolCall = (name: string) => {
                  const lastMsg = newState.conversationHistory[newState.conversationHistory.length - 1];
                  if (lastMsg?.functionCall?.name !== name) {
                    newState.conversationHistory.push({
                      role: 'assistant',
                      content: `Executing ${name}`,
                      functionCall: { name, arguments: '{}' },
                      timestamp: new Date()
                    });
                  }
                };

                if (progress.step === 'planning' && !progress.plan) addToolCall('create_literature_review_plan');
                if (progress.step === 'searching' && !progress.papers) addToolCall('search_more_papers');
                if (progress.step === 'indexing') addToolCall('index_additional_papers');
                if (progress.step === 'generating' && !progress.review) addToolCall('generate_literature_review_with_rag');

                if (progress.plan) newState.researchPlan = progress.plan;

                if (progress.papers) {
                  newState.papersRetrieved = progress.papers.length;
                  newState.indexedPaperIds = progress.papers.map(p => p.id);
                  // Store papers in metadata to retrieve them later
                  if (!newState.metadata) newState.metadata = {};
                  newState.metadata.papers = progress.papers;

                  // Update search queries display
                  newState.searchQueries = (progress.plan?.searchStrategies || []).map((q, i) => ({
                    query: q,
                    timestamp: new Date(),
                    papersFound: i === 0 ? progress.papers!.length : 0,
                    toolName: 'search_more_papers',
                  }));
                }

                if (progress.review) {
                  if (!newState.metadata) newState.metadata = {};
                  newState.metadata.review = progress.review;
                }

                if (progress.step === 'completed') newState.status = 'completed';
                if (progress.step === 'error') {
                  newState.status = 'error';
                  newState.error = progress.error;
                }

                sessionManager.updateState(sessionKey as any, newState);
              }
            }
          );

          // Final update
          const currentSession = sessionManager.getSession(sessionKey as any);
          if (currentSession) {
            const newState = { ...currentSession.state } as any;
            newState.status = 'completed';
            newState.currentStep = 'completed';
            newState.researchPlan = result.plan;
            if (!newState.metadata) newState.metadata = {};
            newState.metadata.papers = result.papers;
            newState.metadata.review = result.review;
            sessionManager.updateState(sessionKey as any, newState);
          }

          console.log('[LitReview API] ✅ Workflow completed:', sessionId.slice(-8));
        } catch (err: any) {
          console.error('[LitReview API] ❌ Workflow error:', err.message);
          const currentSession = sessionManager.getSession(sessionKey as any);
          if (currentSession) {
            const newState = { ...currentSession.state };
            newState.status = 'error';
            newState.error = err.message;
            sessionManager.updateState(sessionKey as any, newState);
          }
        } finally {
          runningPromises.delete(sessionId);
        }
      })();

      runningPromises.set(sessionId, workflowPromise);

      return NextResponse.json({
        success: true,
        sessionId,
        state: initialState,
        message: 'Literature review started',
      });
    }

    // ============================================
    // STATUS - Get current state
    // ============================================
    if (action === 'status') {
      if (!sessionId) {
        return NextResponse.json({ success: false, error: 'sessionId required' }, { status: 400 });
      }

      const session = sessionManager.getSession(sessionKey as any);
      if (!session) {
        // If not found, check if we have it in-memory (fallback) or return 404
        return NextResponse.json({ success: false, error: 'Session not found' }, { status: 404 });
      }

      const state = session.state;
      const review = state.metadata?.review;

      // Build sections from review if available
      const sections: Section[] = [];
      if (review) {
        sections.push({
          id: 'literature_review',
          type: 'literature_review',
          title: 'Literature Review',
          content: JSON.stringify(review),
          status: 'approved',
        });
      }

      return NextResponse.json({
        success: true,
        state: {
          ...state,
          generatedSections: sections
        },
        sections,
        isExecuting: state.status === 'executing_tool',
        timestamp: new Date().toISOString(),
      });
    }

    // ============================================
    // STOP - Stop session
    // ============================================
    if (action === 'stop') {
      if (sessionId) {
        // We can't easily kill the promise, but we can update state
        const currentSession = sessionManager.getSession(sessionKey as any);
        if (currentSession) {
          const newState = { ...currentSession.state };
          newState.status = 'completed'; // Or error/stopped
          sessionManager.updateState(sessionKey as any, newState);
        }
        runningPromises.delete(sessionId);
        console.log('[LitReview API] 🛑 Stopped:', sessionId);
      }
      return NextResponse.json({ success: true, message: 'Session stopped' });
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });

  } catch (error: any) {
    console.error('[LitReview API] ❌ Error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal error' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const sessionManager = getSessionManager();
  // Just return active count for now
  return NextResponse.json({
    status: 'Literature Review API running (simplified + persistent)',
    timestamp: new Date().toISOString(),
  });
}
