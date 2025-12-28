// lib/mcp/tools/problem.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { PROBLEM_STATEMENT_PROMPT } from '@/lib/prompts/system-prompts';
import { ProblemStatement } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function generateProblemStatement(args: {
  topic: string;
  motivation: string;
  experience: 'beginner' | 'intermediate' | 'advanced';
}): Promise<ProblemStatement> {
  const { topic, motivation, experience } = args;
  
  console.log(`[MCP Tool] Generating problem statement`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = PROBLEM_STATEMENT_PROMPT(topic, motivation, experience);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const problemStatement: ProblemStatement = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Problem statement generated successfully`);
    return problemStatement;
  } catch (error) {
    console.error('[MCP Tool] Problem statement generation failed:', error);
    throw new Error(`Failed to generate problem statement: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}