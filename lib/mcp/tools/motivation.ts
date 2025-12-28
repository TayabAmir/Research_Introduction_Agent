// lib/mcp/tools/motivation.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { MOTIVATION_PROMPT } from '@/lib/prompts/system-prompts';
import { Motivation } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function generateMotivation(args: {
  topic: string;
  domainContext: string;
  experience: 'beginner' | 'intermediate' | 'advanced';
}): Promise<Motivation> {
  const { topic, domainContext, experience } = args;
  
  console.log(`[MCP Tool] Generating motivation for ${experience} level`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = MOTIVATION_PROMPT(topic, domainContext, experience);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const motivation: Motivation = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Motivation generated successfully`);
    return motivation;
  } catch (error) {
    console.error('[MCP Tool] Motivation generation failed:', error);
    throw new Error(`Failed to generate motivation: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}