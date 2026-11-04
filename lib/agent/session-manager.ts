// lib/agent/session-manager.ts
// SHARED SESSION STORAGE - Single source of truth

import { AgenticOrchestrator } from './orchestrator';
import { AgentState, UserInput } from '@/types';
import { getStreamEventBus } from '@/lib/streaming';

interface SessionData {
  agent: AgenticOrchestrator;
  state: AgentState;
  userInput: UserInput;
  isExecuting: boolean;
  /**
   * INTERVIEW: per-session cancel handle.
   * Stop Generating → abortSession() → this.abortController.abort()
   * → Gemini requests that received this.signal stop for real.
   */
  abortController: AbortController;
}

/**
 * Centralized session storage
 * In production, replace with Redis or similar
 */
class SessionManager {
  private sessions = new Map<string, SessionData>();

  /**
   * Create a new session
   */
  createSession(
    sessionId: string,
    agent: AgenticOrchestrator,
    userInput: UserInput
  ): void {
    const state = agent.getState();
    
    this.sessions.set(sessionId, {
      agent,
      state,
      userInput,
      isExecuting: false,
      abortController: new AbortController(),
    });
    
    console.log('[SessionManager] ✅ Created session:', sessionId);
  }

  /**
   * Hand this signal into Gemini generate/chat so Stop can cancel the HTTP call.
   */
  getAbortSignal(sessionId: string): AbortSignal | undefined {
    return this.sessions.get(sessionId)?.abortController.signal;
  }

  /** True after the user clicked Stop Generating for this session. */
  isAborted(sessionId: string): boolean {
    return this.sessions.get(sessionId)?.abortController.signal.aborted ?? false;
  }

  /**
   * After Stop, the old controller stays aborted forever.
   * Before Approve/Regenerate resumes the agent, create a fresh controller.
   */
  resetAbortController(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (!session.abortController.signal.aborted) return;
    session.abortController = new AbortController();
    this.sessions.set(sessionId, session);
  }

  /**
   * INTERVIEW: real cancel path for Stop Generating
   * -----------------------------------------------
   * 1. abort() the session AbortController → in-flight Gemini calls see signal.aborted
   * 2. Mark agent state stopped (UI can show a banner)
   * 3. Emit SSE `stopped` so the live stream updates immediately
   * 4. Keep the session (don't delete) so completed sections remain on screen
   */
  abortSession(sessionId: string, reason = 'Stopped by user'): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    if (!session.abortController.signal.aborted) {
      session.abortController.abort(reason);
    }

    session.isExecuting = false;
    session.state.status = 'error';
    session.state.error = reason;
    session.state.currentStep = 'stopped';
    this.sessions.set(sessionId, session);

    getStreamEventBus().emit(sessionId, {
      type: 'stopped',
      message: reason,
      status: 'error',
      currentStep: 'stopped',
    });

    console.log('[SessionManager] 🛑 Aborted session:', sessionId);
    return true;
  }

  /**
   * Get session data
   */
  getSession(sessionId: string): SessionData | null {
    return this.sessions.get(sessionId) || null;
  }

  /**
   * Get agent for session
   */
  getAgent(sessionId: string): AgenticOrchestrator | null {
    const session = this.sessions.get(sessionId);
    return session?.agent || null;
  }

  /**
   * Get or restore agent (with state recovery)
   */
  getOrRestoreAgent(sessionId: string): AgenticOrchestrator | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    
    // If agent exists, return it
    if (session.agent) {
      console.log('[SessionManager] 🔄 Restoring existing agent:', sessionId);
      return session.agent;
    }
    
    // Agent was lost - recreate with saved state
    console.log('[SessionManager] 🆕 Recreating agent with saved state:', sessionId);
    const newAgent = new AgenticOrchestrator(
      session.userInput,
      sessionId,
      session.state
    );
    
    session.agent = newAgent;
    this.sessions.set(sessionId, session);
    return newAgent;
  }

  /**
   * Update session state
   * If session doesn't exist, creates it (useful for literature review sessions)
   */
  updateState(sessionId: string, state: AgentState): void {
    let session = this.sessions.get(sessionId);
    if (session) {
      session.state = state;
      this.sessions.set(sessionId, session);
      console.log('[SessionManager] 💾 Updated state:', sessionId);
    } else {
      // Session doesn't exist - create it (for literature review or other cases)
      // Note: This creates a minimal session without an agent
      this.sessions.set(sessionId, {
        agent: null as any, // Will be set later if needed
        state: state,
        userInput: (state as any).userInput || {
          topic: (state as any).metadata?.topic || '',
          department: '',
          semester: 1,
          experience: 'intermediate',
        },
        isExecuting: false,
        abortController: new AbortController(),
      });
      console.log('[SessionManager] 💾 Created new session with state:', sessionId);
    }
  }

  /**
   * Update session agent
   */
  updateAgent(sessionId: string, agent: AgenticOrchestrator): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.agent = agent;
      session.state = agent.getState();
      this.sessions.set(sessionId, session);
      console.log('[SessionManager] 🔄 Updated agent:', sessionId);
    }
  }

  /**
   * Mark session as executing
   */
  setExecuting(sessionId: string, isExecuting: boolean): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.isExecuting = isExecuting;
      this.sessions.set(sessionId, session);
    }
  }

  /**
   * Check if session is executing
   */
  isExecuting(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    return session?.isExecuting || false;
  }

  /**
   * Delete session
   */
  deleteSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (session && !session.abortController.signal.aborted) {
      session.abortController.abort('Session deleted');
    }
    getStreamEventBus().clear(sessionId);
    const deleted = this.sessions.delete(sessionId);
    if (deleted) {
      console.log('[SessionManager] 🗑️ Deleted session:', sessionId);
    }
    return deleted;
  }

  /**
   * Get all sessions
   */
  getAllSessions(): Map<string, SessionData> {
    return this.sessions;
  }

  /**
   * Get session count
   */
  getSessionCount(): number {
    return this.sessions.size;
  }

  /**
   * Check if session exists
   */
  hasSession(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }
}

// Singleton instance - use globalThis to persist across Next.js hot reloads
declare global {
  var __sessionManager: SessionManager | undefined;
}

/**
 * Get the singleton session manager
 * Uses globalThis to persist across Next.js module reloads in development
 */
export function getSessionManager(): SessionManager {
  if (!globalThis.__sessionManager) {
    globalThis.__sessionManager = new SessionManager();
    console.log('[SessionManager] 🚀 Initialized');
  }
  return globalThis.__sessionManager;
}