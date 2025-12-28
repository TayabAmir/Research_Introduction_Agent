// lib/mcp/tools/domain.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { DOMAIN_FACTS_PROMPT } from '@/lib/prompts/system-prompts';
import { DomainContext } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function generateDomainFacts(args: {
  topic: string;
  department: string;
  semester: number;
  experience: 'beginner' | 'intermediate' | 'advanced';
}): Promise<DomainContext> {
  const { topic, department, semester, experience } = args;
  
  console.log(`[MCP Tool] Generating domain facts for: ${topic} (${department}, Semester ${semester}, ${experience})`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = DOMAIN_FACTS_PROMPT(topic, department, semester, experience);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const domainContext: DomainContext = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Domain context generated successfully`);
    return domainContext;
  } catch (error) {
    console.error('[MCP Tool] Domain facts generation failed:', error);
    throw new Error(`Failed to generate domain facts: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}