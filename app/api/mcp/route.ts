// app/api/mcp/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { getMCPServer } from '@/lib/mcp/server';
import { submitUserFeedback } from '@/lib/mcp/tools/feedback';

/**
 * MCP Tool Execution Endpoint
 * Handles direct tool calls and user feedback submissions
 */

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, toolName, args, feedback } = body;

    console.log('[API/MCP] Request:', { action, toolName });

    const mcpServer = getMCPServer();

    // Handle user feedback submission
    if (action === 'submit_feedback') {
      const { sectionId, approved, comments, requestedChanges } = feedback;
      
      const success = submitUserFeedback(sectionId, {
        sectionId,
        approved,
        comments,
        requestedChanges,
      });

      if (!success) {
        return NextResponse.json(
          { error: 'No pending feedback request found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        message: 'Feedback submitted successfully',
      });
    }

    // Handle direct tool execution
    if (action === 'execute_tool') {
      if (!toolName) {
        return NextResponse.json(
          { error: 'Tool name is required' },
          { status: 400 }
        );
      }

      if (!mcpServer.hasTool(toolName)) {
        return NextResponse.json(
          { error: `Tool not found: ${toolName}` },
          { status: 404 }
        );
      }

      const result = await mcpServer.executeTool(toolName, args || {});

      if (!result.success) {
        return NextResponse.json(
          { error: result.error, metadata: result.metadata },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        data: result.data,
        metadata: result.metadata,
      });
    }

    // Get available tools
    if (action === 'list_tools') {
      const tools = mcpServer.getAvailableTools();
      return NextResponse.json({ tools });
    }

    return NextResponse.json(
      { error: 'Invalid action' },
      { status: 400 }
    );

  } catch (error) {
    console.error('[API/MCP] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const mcpServer = getMCPServer();
    const tools = mcpServer.getAvailableTools();
    
    return NextResponse.json({
      status: 'MCP Server running',
      availableTools: tools,
      toolCount: tools.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}