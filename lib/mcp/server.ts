// lib/mcp/server.ts - FIXED: Removed validation and feedback tools

import { MCPTool, ToolExecutionResult } from '@/types';
import { TOOL_DEFINITIONS } from './tool-definitions';

// Import only the tools we want to expose
import { researchExistingPapers } from './tools/research';
import { generateDomainFacts } from './tools/domain';
import { generateMotivation } from './tools/motivation';
import { generateProblemStatement } from './tools/problem';
import { createBlockDiagram } from './tools/diagram';
import { surveyLiterature } from './tools/literature';
import { proposeSolution } from './tools/solution';
import { regenerateWithImprovements } from './tools/regenerate';
import { createLiteratureReviewPlan } from './tools/create-research-plan';
import { searchMorePapers } from './tools/search-more-papers';
// ❌ NOT IMPORTING: validateSectionQuality, getUserFeedback
// ❌ REMOVED: Qdrant RAG tools (indexPapersInRAG, searchPapersWithRAG, generateLiteratureReviewWithRAG, indexAdditionalPapers)

/**
 * MCP Server - Tool Provider for the Agentic AI
 * Exposes only essential tools (no validation/feedback)
 */
export class MCPServer {
  private tools: Map<string, (args: any) => Promise<any>>;
  private sessionId?: string;

  constructor(sessionId?: string) {
    this.sessionId = sessionId;

    // Register ONLY the tools we want the agent to use
    this.tools = new Map([
      ['research_existing_papers', researchExistingPapers],
      ['generate_domain_facts', generateDomainFacts],
      ['generate_motivation', generateMotivation],
      ['generate_problem_statement', generateProblemStatement],
      ['create_block_diagram', createBlockDiagram],
      ['survey_literature', surveyLiterature],
      ['propose_solution', proposeSolution],
      ['regenerate_with_improvements', regenerateWithImprovements],
      // Literature Review Tools
      ['create_literature_review_plan', createLiteratureReviewPlan],
      ['search_more_papers', searchMorePapers],
      // ❌ REMOVED: Qdrant RAG tools (index_papers_in_rag, search_papers_with_rag, generate_literature_review_with_rag, index_additional_papers)
      // ❌ REMOVED: validate_section_quality
      // ❌ REMOVED: get_user_feedback
    ]);

    console.log(`[MCP Server] Initialized with ${this.tools.size} tools (validation/feedback removed)${sessionId ? ` for session: ${sessionId.slice(-8)}` : ''}`);
  }

  /**
   * Set session ID for session-based isolation
   */
  setSessionId(sessionId: string): void {
    this.sessionId = sessionId;
  }

  /**
   * Get all tool definitions for OpenRouter-compatible function calling
   */
  getToolDefinitions() {
    return TOOL_DEFINITIONS;
  }

  /**
   * Execute a tool by name with arguments
   * Automatically injects sessionId as collectionName for RAG tools
   */
  async executeTool(toolName: string, args: any): Promise<ToolExecutionResult> {
    const startTime = Date.now();

    console.log(`[MCP Server] Executing tool: ${toolName}`);

    const handler = this.tools.get(toolName);

    if (!handler) {
      console.error(`[MCP Server] ❌ Tool not found: ${toolName}`);
      return {
        success: false,
        error: `Tool not found: ${toolName}`,
        metadata: {
          executionTime: Date.now() - startTime,
          toolName,
        },
      };
    }

    try {
      const result = await handler(args);
      const executionTime = Date.now() - startTime;

      console.log(`[MCP Server] ✅ Tool executed successfully in ${executionTime}ms`);

      return {
        success: true,
        data: result,
        metadata: {
          executionTime,
          toolName,
        },
      };
    } catch (error: any) {
      const executionTime = Date.now() - startTime;

      console.error(`[MCP Server] ❌ Tool execution failed:`, error.message);

      return {
        success: false,
        error: error.message,
        metadata: {
          executionTime,
          toolName,
        },
      };
    }
  }

  /**
   * Check if a tool exists
   */
  hasTool(toolName: string): boolean {
    return this.tools.has(toolName);
  }

  /**
   * Get list of available tool names
   */
  getAvailableTools(): string[] {
    return Array.from(this.tools.keys());
  }
}

// Session-based instances
const mcpServerCache = new Map<string, MCPServer>();

export function getMCPServer(sessionId?: string): MCPServer {
  // If no sessionId, use a default instance (for backward compatibility)
  if (!sessionId) {
    const defaultKey = 'default';
    if (!mcpServerCache.has(defaultKey)) {
      mcpServerCache.set(defaultKey, new MCPServer());
    }
    return mcpServerCache.get(defaultKey)!;
  }

  // Create or get session-specific instance
  if (!mcpServerCache.has(sessionId)) {
    mcpServerCache.set(sessionId, new MCPServer(sessionId));
  }

  return mcpServerCache.get(sessionId)!;
}