// lib/mcp/tools/create-research-plan.ts - Create research plan for literature review

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { cleanJsonResponse } from './json-utils';

export interface ResearchPlan {
  keyQuestions: string[];
  searchStrategies: string[];
  focusAreas: string[];
  expectedPaperCount: number;
  researchDepth: 'shallow' | 'moderate' | 'deep';
}

export interface CreateResearchPlanResult {
  plan: ResearchPlan;
  reasoning: string;
}

/**
 * Create a research plan for literature review
 * Analyzes topic and problem statement to generate key questions and search strategies
 */
export async function createLiteratureReviewPlan(args: {
  topic: string;
  problemStatement: string;
  existingPapersCount?: number;
}): Promise<CreateResearchPlanResult> {
  const { topic, problemStatement, existingPapersCount = 0 } = args;
  
  console.log(`[MCP Tool] Creating research plan for: ${topic}`);
  
  try {
    const llmProvider = getLLMProvider();
    
    const prompt = `You are a research assistant creating a comprehensive research plan for a literature review.

Topic: ${topic}

Problem Statement:
${problemStatement}

Existing Papers Already Found: ${existingPapersCount}

Create a detailed research plan that includes:

1. KEY QUESTIONS (5-8 questions):
   - Questions that need to be answered through literature review
   - Questions about methods, approaches, limitations, recent advances
   - Questions that will guide paper search and analysis
   - Each question should be specific and researchable

2. SEARCH STRATEGIES (4-6 strategies):
   - Different search queries to find relevant papers
   - Variations of the topic with different keywords
   - Related terms, synonyms, and domain-specific terminology
   - Recent advances, state-of-the-art, comparative studies

3. FOCUS AREAS (3-5 areas):
   - Key aspects of the topic to focus on
   - Important sub-domains or related fields
   - Methodological approaches to explore
   - Application domains or use cases

4. EXPECTED PAPER COUNT:
   - Estimate how many papers would be needed for comprehensive review
   - Consider: ${existingPapersCount} papers already found
   - Typical range: 15-30 papers for a good literature review

5. RESEARCH DEPTH:
   - "shallow": Basic overview, 15-20 papers
   - "moderate": Comprehensive review, 20-30 papers
   - "deep": Extensive deep dive, 30-50+ papers

Format as JSON with keys: keyQuestions, searchStrategies, focusAreas, expectedPaperCount, researchDepth.

Also provide a brief reasoning (2-3 sentences) explaining the plan.`;

    const response = await llmProvider.generate(prompt);
    
    // Parse JSON response
    const cleanedResponse = cleanJsonResponse(response);
    
    // Try to extract plan and reasoning separately
    let plan: ResearchPlan;
    let reasoning = 'Research plan created based on topic and problem statement.';
    
    try {
      const parsed = JSON.parse(cleanedResponse);
      if (parsed.plan) {
        plan = parsed.plan;
        reasoning = parsed.reasoning || reasoning;
      } else {
        plan = parsed;
      }
    } catch {
      // If parsing fails, try to extract just the plan
      plan = JSON.parse(cleanedResponse);
    }
    
    // Validate plan structure
    if (!plan.keyQuestions || !Array.isArray(plan.keyQuestions)) {
      throw new Error('Invalid plan: missing keyQuestions array');
    }
    if (!plan.searchStrategies || !Array.isArray(plan.searchStrategies)) {
      throw new Error('Invalid plan: missing searchStrategies array');
    }
    if (!plan.focusAreas || !Array.isArray(plan.focusAreas)) {
      throw new Error('Invalid plan: missing focusAreas array');
    }
    
    console.log(`[MCP Tool] Research plan created with ${plan.keyQuestions.length} questions`);
    
    return {
      plan,
      reasoning,
    };
  } catch (error: any) {
    console.error('[MCP Tool] Research plan creation failed:', error);
    throw new Error(`Failed to create research plan: ${error.message}`);
  }
}
