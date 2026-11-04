// app/api/agent/route.ts - USING SHARED SESSION MANAGER

import { NextRequest, NextResponse } from 'next/server';
import { AgenticOrchestrator, getSessionManager } from '@/lib/agent';
import { UserInput, AgentState } from '@/types';
import { validateProvider } from '@/lib/llm';
import { isAbortError, getStreamEventBus } from '@/lib/streaming';


/**
 * Execute agent with automatic resume on rate limit
 */
async function executeAgent(sessionId: string): Promise<void> {
  const sessionManager = getSessionManager();

  // 🔧 FIX: Add retry logic for session lookup (handles timing issues)
  let session = sessionManager.getSession(sessionId);
  if (!session) {
    // Wait a bit and retry (session might be in the process of being created)
    await new Promise(resolve => setTimeout(resolve, 100));
    session = sessionManager.getSession(sessionId);
  }

  if (!session) {
    console.error('[API] ❌ Session not found:', sessionId);
    return;
  }

  if (sessionManager.isExecuting(sessionId)) {
    console.log('[API] ⏸️ Already executing:', sessionId);
    return;
  }

  try {
    sessionManager.resetAbortController(sessionId);
    sessionManager.setExecuting(sessionId, true);
    console.log('[API] ▶️ Starting execution:', sessionId);

    const agent = sessionManager.getOrRestoreAgent(sessionId);
    if (!agent) {
      throw new Error('Agent not found');
    }

    const finalState = await agent.execute();

    // Update state
    sessionManager.updateState(sessionId, finalState);
    sessionManager.setExecuting(sessionId, false);

    console.log('[API] ✅ Completed:', sessionId, '- Status:', finalState.status);

  } catch (error: any) {
    sessionManager.setExecuting(sessionId, false);

    const session = sessionManager.getSession(sessionId);
    if (isAbortError(error) || sessionManager.isAborted(sessionId)) {
      console.log('[API] 🛑 Aborted:', sessionId);
      if (session) {
        session.state.status = 'error';
        session.state.error = 'Stopped by user';
        session.state.currentStep = 'stopped';
        sessionManager.updateState(sessionId, session.state);
      }
      return;
    }

    console.error('[API] ❌ Error:', sessionId, error.message);

    if (session) {
      session.state.status = 'error';
      session.state.error = error.message;
      sessionManager.updateState(sessionId, session.state);
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON body' },
        { status: 400 }
      );
    }
    const { action, sessionId, userInput, feedback } = body;
    const sessionManager = getSessionManager();

    console.log('\n[API] 🔷', action, sessionId ? `[${sessionId.slice(-8)}]` : '');

    // Validate API key
    const validation = validateProvider();
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error || 'LLM provider not configured' },
        { status: 500 }
      );
    }

    // ============================================
    // START - Create new agent session
    // ============================================
    if (action === 'start') {
      if (!userInput) {
        return NextResponse.json(
          { success: false, error: 'userInput required' },
          { status: 400 }
        );
      }

      const { topic, department, semester, experience } = userInput as UserInput;
      if (!topic || !department || !semester || !experience) {
        return NextResponse.json(
          { success: false, error: 'Missing required fields' },
          { status: 400 }
        );
      }

      // Create session ID
      const newSessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;


      // REAL MODE: Create actual agent
      const agent = new AgenticOrchestrator(userInput, newSessionId);
      sessionManager.createSession(newSessionId, agent, userInput);

      // Verify session was created before returning
      if (!sessionManager.hasSession(newSessionId)) {
        console.error('[API] ❌ Failed to create session:', newSessionId);
        return NextResponse.json(
          { success: false, error: 'Failed to create session' },
          { status: 500 }
        );
      }

      console.log('[API] ✅ Created session:', newSessionId);

      // Start execution (non-blocking) asynchronously
      // Use setTimeout or Promise to ensure it runs after response is sent
      Promise.resolve().then(() => {
        console.log('[API] 🚀 Triggering async execution for:', newSessionId);
        executeAgent(newSessionId);
      });

      return NextResponse.json({
        success: true,
        sessionId: newSessionId,
        message: 'Agent started',
      });
    }

    // ============================================
    // STATUS - Get current state
    // ============================================
    if (action === 'status') {
      if (!sessionId) {
        return NextResponse.json(
          { success: false, error: 'sessionId required' },
          { status: 400 }
        );
      }

      if (!sessionManager.hasSession(sessionId)) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }

      const agent = sessionManager.getOrRestoreAgent(sessionId);
      if (!agent) {
        return NextResponse.json(
          { success: false, error: 'Agent not found' },
          { status: 404 }
        );
      }

      const currentState = agent.getState();
      const sections = agent.getSections();
      const isExecuting = sessionManager.isExecuting(sessionId);

      // Update stored state
      sessionManager.updateState(sessionId, currentState);

      // Log section statuses for debugging
      const sectionStatuses = sections.map(s => `${s.title}: ${s.status}`).join(', ');
      console.log('[API] 📊', sessionId.slice(-8), {
        status: currentState.status,
        step: currentState.currentStep,
        sections: sections.length,
        approved: sections.filter(s => s.status === 'approved').length,
        executing: isExecuting,
        sectionStatuses,
      });

      const draft = getStreamEventBus().getDraft(sessionId);

      return NextResponse.json({
        success: true,
        state: {
          ...currentState,
          conversationHistory: currentState.conversationHistory.map(msg => ({
            ...msg,
            timestamp: msg.timestamp instanceof Date
              ? msg.timestamp.toISOString()
              : msg.timestamp,
          })),
        },
        sections,
        isExecuting,
        streamingDraft: draft
          ? { toolName: draft.toolName, content: draft.content }
          : null,
        timestamp: new Date().toISOString(),
      });
    }

    // ============================================
    // FEEDBACK - User feedback on section
    // ============================================
    if (action === 'feedback') {
      if (!sessionId || !feedback) {
        return NextResponse.json(
          { success: false, error: 'sessionId and feedback required' },
          { status: 400 }
        );
      }

      if (!sessionManager.hasSession(sessionId)) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }

      console.log('[API] 💬 Feedback:', feedback.sectionId, feedback.approved);

      const agent = sessionManager.getOrRestoreAgent(sessionId);
      if (!agent) {
        return NextResponse.json(
          { success: false, error: 'Agent not found' },
          { status: 404 }
        );
      }


      // REAL MODE: Normal feedback handling
      // Access agent's internal state directly to update section status
      const agentState = agent['state'];
      const section = agentState.generatedSections.find(s => s.id === feedback.sectionId);

      if (section) {
        if (feedback.approved) {
          // Update the section status in the agent's internal state
          section.status = 'approved';
          console.log('[API] ✅ Approved:', feedback.sectionId);

          // Add approval message to conversation
          const conversation = agent['conversation'];
          if (conversation) {
            conversation.addUserMessage(
              `User approved: ${section.title}. Continue with the next section.`
            );
          }

          // Persist the updated state
          agent['persistState']();
          sessionManager.updateState(sessionId, agent.getState());
        } else {
          section.status = 'regenerating';
          console.log('[API] 🔄 Regenerating:', feedback.sectionId);

          // Store the feedback in section metadata for the orchestrator to use
          if (!section.metadata) {
            section.metadata = {
              generatedAt: new Date(),
              regenerationCount: 0,
            };
          }
          (section.metadata as any).userFeedback = feedback.comments || 'Improve this section';
          (section.metadata as any).requestedChanges = feedback.requestedChanges || [];

          // Persist the updated state
          agent['persistState']();
          sessionManager.updateState(sessionId, agent.getState());
        }
      }

      // Resume if not executing
      if (!sessionManager.isExecuting(sessionId)) {
        console.log('[API] ▶️ Resuming after feedback');
        sessionManager.resetAbortController(sessionId);
        executeAgent(sessionId);
      }


      return NextResponse.json({
        success: true,
        message: 'Feedback received',
      });
    }

    // ============================================
    // RESUME - Manually resume
    // ============================================
    if (action === 'resume') {
      if (!sessionId) {
        return NextResponse.json(
          { success: false, error: 'sessionId required' },
          { status: 400 }
        );
      }

      if (!sessionManager.hasSession(sessionId)) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }

      console.log('[API] ▶️ Manual resume:', sessionId);
      sessionManager.resetAbortController(sessionId);
      executeAgent(sessionId);

      return NextResponse.json({
        success: true,
        message: 'Agent resumed',
      });
    }

    // ============================================
    // GET_SECTIONS - Get all sections
    // ============================================
    if (action === 'get_sections') {
      if (!sessionId) {
        return NextResponse.json(
          { success: false, error: 'sessionId required' },
          { status: 400 }
        );
      }

      const agent = sessionManager.getOrRestoreAgent(sessionId);
      if (!agent) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }

      const sections = agent.getSections();

      return NextResponse.json({
        success: true,
        sections,
        count: sections.length,
      });
    }

    // ============================================
    // STOP - Abort in-flight LLM work (keep session for UI)
    // INTERVIEW: Browser Stop Generating button posts here.
    // This does NOT only hide a spinner — abortSession() cancels the
    // AbortSignal that Gemini generate/chat requests are listening to.
    // ============================================
    if (action === 'stop') {
      if (!sessionId) {
        return NextResponse.json(
          { success: false, error: 'sessionId required' },
          { status: 400 }
        );
      }

      if (!sessionManager.hasSession(sessionId)) {
        return NextResponse.json(
          { success: false, error: 'Session not found' },
          { status: 404 }
        );
      }

      // Real cancel: abort controller → Gemini request stops → SSE emits "stopped"
      const aborted = sessionManager.abortSession(sessionId, 'Stopped by user');
      console.log('[API] 🛑 Stopped:', sessionId, aborted);

      return NextResponse.json({
        success: true,
        message: 'Generation stopped',
        aborted,
      });
    }

    // Unknown action
    return NextResponse.json(
      { success: false, error: `Unknown action: ${action}` },
      { status: 400 }
    );

  } catch (error: any) {
    console.error('[API] ❌ Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal error' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const sessionManager = getSessionManager();
    const allSessions = sessionManager.getAllSessions();

    const sessions = Array.from(allSessions.entries()).map(([id, session]) => ({
      sessionId: id,
      status: session.state.status,
      currentStep: session.state.currentStep,
      sectionsGenerated: session.agent.getSections().length,
      isExecuting: session.isExecuting,
    }));

    return NextResponse.json({
      status: 'Agent API running',
      activeSessions: sessionManager.getSessionCount(),
      sessions,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}