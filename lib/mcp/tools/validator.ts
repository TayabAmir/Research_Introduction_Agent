// lib/mcp/tools/validator.ts

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { VALIDATION_PROMPT, REGENERATION_PROMPT } from '@/lib/prompts/system-prompts';
import { ValidationResult } from '@/types';
import { cleanJsonResponse } from './json-utils';

export async function validateSectionQuality(args: {
  section: string;
  sectionType: string;
  criteria: string;
}): Promise<ValidationResult> {
  const { section, sectionType, criteria } = args;
  
  console.log(`[MCP Tool] Validating ${sectionType} quality`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = VALIDATION_PROMPT(section, sectionType, criteria);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const validationResult: ValidationResult = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Validation completed - Score: ${validationResult.score}/10`);
    return validationResult;
  } catch (error) {
    console.error('[MCP Tool] Validation failed:', error);
    throw new Error(`Failed to validate section: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function regenerateWithImprovements(args: {
  originalSection: string;
  feedback: string;
  sectionType: string;
}): Promise<any> {
  const { originalSection, feedback, sectionType } = args;
  
  console.log(`[MCP Tool] Regenerating ${sectionType} with improvements`);
  
  try {
    const llmProvider = getLLMProvider();
    const prompt = REGENERATION_PROMPT(originalSection, feedback, sectionType);
    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    const improvedSection = JSON.parse(cleanedResponse);
    
    console.log(`[MCP Tool] Section regenerated successfully`);
    return improvedSection;
  } catch (error) {
    console.error('[MCP Tool] Regeneration failed:', error);
    throw new Error(`Failed to regenerate section: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}