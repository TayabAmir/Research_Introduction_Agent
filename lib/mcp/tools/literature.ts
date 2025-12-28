// lib/mcp/tools/literature.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { LITERATURE_SURVEY_PROMPT } from '@/lib/prompts/system-prompts';
import { LiteratureSurvey } from '@/types';
import { cleanJsonResponse } from './json-utils';
export async function surveyLiterature(args: {
  topic: string;
  problemStatement: string;
}): Promise<LiteratureSurvey> {
  const { topic, problemStatement } = args;
  
  console.log(`[MCP Tool] Surveying literature for: ${topic}`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = LITERATURE_SURVEY_PROMPT(topic, problemStatement);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const literatureSurvey: LiteratureSurvey = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Literature survey completed successfully`);
    return literatureSurvey;
  } catch (error) {
    console.error('[MCP Tool] Literature survey failed:', error);
    throw new Error(`Failed to survey literature: ${error.message}`);
  }
}