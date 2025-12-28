// lib/mcp/tools/research.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { RESEARCH_PROMPT } from '@/lib/prompts/system-prompts';

export async function researchExistingPapers(args: { topic: string }): Promise<string> {
  const { topic } = args;
  
  console.log(`[MCP Tool] Researching existing papers on: ${topic}`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = RESEARCH_PROMPT(topic);
    const research = await llmProvider.generate(prompt);
    
    console.log(`[MCP Tool] Research completed`);
    return research;
  } catch (error: any) {
    console.error('[MCP Tool] Research failed:', error);
    throw new Error(`Failed to research papers: ${error.message}`);
  }
}