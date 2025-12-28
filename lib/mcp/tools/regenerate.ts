// lib/mcp/tools/regenerate.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { REGENERATION_PROMPT } from '@/lib/prompts/system-prompts';
import { cleanJsonResponse } from './json-utils';

export async function regenerateWithImprovements(args: {
  sectionType: string;
  originalContent: string;
  feedback: string;
  context?: string;
}): Promise<any> {
  const { sectionType, originalContent, feedback, context } = args;
  
  console.log(`[MCP Tool] Regenerating ${sectionType} with improvements`);
  
  try {
    const llmProvider = getLLMProvider();

    let prompt = REGENERATION_PROMPT(originalContent, feedback, sectionType);
    
    // Add context if provided
    if (context) {
      prompt += `\n\nAdditional Context:\n${context}`;
    }

    console.log('prompt', prompt);
    
    const response = await llmProvider.generate(prompt);
    
    console.log('response', response);

    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const regeneratedContent = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] ${sectionType} regenerated successfully`);
    return regeneratedContent;
  } catch (error: any) {
    console.error('[MCP Tool] Regeneration failed:', error);
    throw new Error(`Failed to regenerate ${sectionType}: ${error.message}`);
  }
}