// lib/mcp/tools/feedback.ts

import { UserFeedback } from '@/types';
/**
 * Get user feedback on a generated section
 * This tool returns a signal that the agent should pause and wait for user input
 */
export async function getUserFeedback(args: {
  sectionId: string;
  sectionType: string;
  content: any;
}): Promise<{
  action: 'wait_for_user';
  message: string;
  sectionId: string;
}> {
  const { sectionId, sectionType, content } = args;
  
  console.log(`[MCP Tool] Requesting user feedback for: ${sectionType}`);
  
  // Return a signal that tells the agent to pause and wait for user input
  return {
    action: 'wait_for_user',
    message: `Please review the ${sectionType} section and provide feedback. Approve to continue or request changes.`,
    sectionId: sectionId
  };
}

/**
 * Process user feedback once received
 * This would be called by the frontend after user provides feedback
 */
export async function processUserFeedback(
  feedback: UserFeedback
): Promise<{
  approved: boolean;
  needsRegeneration: boolean;
  changes?: string[];
}> {
  const { approved, comments, requestedChanges } = feedback;
  
  console.log(`[MCP Tool] Processing user feedback - Approved: ${approved}`);
  
  return {
    approved,
    needsRegeneration: !approved && (requestedChanges?.length ?? 0) > 0,
    changes: requestedChanges
  };
}