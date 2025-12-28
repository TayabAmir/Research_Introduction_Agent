// lib/mcp/tools/solution.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { PROPOSED_SOLUTION_PROMPT } from '@/lib/prompts/system-prompts';
import { ProposedSolution } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function proposeSolution(args: {
  topic: string;
  problemStatement: string;
  literature: string;
  experience: 'beginner' | 'intermediate' | 'advanced';
}): Promise<ProposedSolution> {
  const { topic, problemStatement, literature, experience } = args;
  
  console.log(`[MCP Tool] Proposing solution based on context`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = PROPOSED_SOLUTION_PROMPT(topic, problemStatement, literature, experience);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const proposedSolution: ProposedSolution = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Solution proposal generated successfully`);
    return proposedSolution;
  } catch (error) {
    console.error('[MCP Tool] Solution proposal failed:', error);
    throw new Error(`Failed to propose solution: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}