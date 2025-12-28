// app/api/literature-review/papers/route.ts - Fetch papers from Session state
import { NextRequest, NextResponse } from 'next/server';
import { getSessionManager } from '@/lib/agent/session-manager';
import { ResearchPaper } from '@/types';

/**
 * Get all papers for a session from session state
 */
export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const sessionId = searchParams.get('session');

    if (!sessionId) {
      return NextResponse.json(
        { success: false, error: 'sessionId is required' },
        { status: 400 }
      );
    }

    console.log(`[LitReview Papers API] Fetching papers for session: ${sessionId.slice(-8)}`);

    // Get papers from Session Manager
    try {
      const sessionManager = getSessionManager();
      const sessionKey = `litreview_${sessionId}`;
      const session = sessionManager.getSession(sessionKey as any);

      // Check metadata for papers
      if (session && session.state.metadata?.papers && Array.isArray(session.state.metadata.papers) && session.state.metadata.papers.length > 0) {
        console.log(`[LitReview Papers API] Found ${session.state.metadata.papers.length} papers in session state`);
        return NextResponse.json({
          success: true,
          papers: session.state.metadata.papers,
          totalPapers: session.state.metadata.papers.length,
          totalChunks: 0,
          source: 'session_state'
        });
      }

      // No papers found in session
      return NextResponse.json({
        success: true,
        papers: [],
        totalPapers: 0,
        totalChunks: 0,
        source: 'session_state'
      });
    } catch (e) {
      console.warn('[LitReview Papers API] Error checking session state:', e);
      return NextResponse.json({
        success: true,
        papers: [],
        totalPapers: 0,
        totalChunks: 0,
        source: 'session_state'
      });
    }

  } catch (error: any) {
    console.error('[LitReview Papers API] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch papers' },
      { status: 500 }
    );
  }
}
