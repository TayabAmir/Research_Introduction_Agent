// lib/mcp/tools/diagram.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { BLOCK_DIAGRAM_PROMPT } from '@/lib/prompts/system-prompts';
import { BlockDiagram } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function createBlockDiagram(args: {
  problemStatement: string;
  proposedApproach?: string;
}): Promise<BlockDiagram> {
  const { problemStatement, proposedApproach = 'A modular, scalable system architecture' } = args;
  
  console.log(`[MCP Tool] Creating block diagram`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = BLOCK_DIAGRAM_PROMPT(problemStatement, proposedApproach);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const blockDiagram: BlockDiagram = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Block diagram created successfully`);
    return blockDiagram;
  } catch (error) {
    console.error('[MCP Tool] Block diagram creation failed:', error);
    throw new Error(`Failed to create block diagram: ${error.message}`);
  }
}