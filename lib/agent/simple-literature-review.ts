// lib/agent/simple-literature-review.ts - Simplified Literature Review (No Qdrant)

import { getLLMProvider } from '@/lib/agent/llm-provider';
import { searchOpenAlex } from '@/lib/research/openalex-client';
import { ResearchPaper, ResearchPlan, LiteratureSurvey } from '@/types';
import { cleanJsonResponse } from '@/lib/mcp/tools/json-utils';

export interface SimpleLitReviewProgress {
    step: 'planning' | 'searching' | 'indexing' | 'analyzing' | 'generating' | 'completed' | 'error';
    message: string;
    papersFound?: number;
    plan?: ResearchPlan;
    papers?: ResearchPaper[];
    review?: LiteratureSurvey;
    error?: string;
}

export type ProgressCallback = (progress: SimpleLitReviewProgress) => void;

/**
 * Create a research plan for the literature review
 */
async function createResearchPlan(topic: string, problemStatement: string): Promise<ResearchPlan> {
    const llmProvider = getLLMProvider();

    const prompt = `Create a research plan for a literature review on:

Topic: ${topic}
Problem Statement: ${problemStatement}

Generate a JSON object with:
- keyQuestions: array of 5-6 specific research questions
- searchStrategies: array of 4-5 search queries to find relevant papers (use specific keywords but avoid complex BOOLEAN operators like AND/OR, avoid quotes unless searching for exact phrases)
- focusAreas: array of 3-4 key areas to focus on
- expectedPaperCount: number (aim for 20-30)
- researchDepth: "moderate"

Return ONLY valid JSON, no markdown.`;

    const response = await llmProvider.generate(prompt);
    const cleaned = cleanJsonResponse(response);
    return JSON.parse(cleaned);
}

/**
 * Search for papers using multiple queries
 */
async function searchPapers(searchStrategies: string[], maxPapersPerQuery: number = 10): Promise<ResearchPaper[]> {
    const allPapers: ResearchPaper[] = [];
    const seenIds = new Set<string>();

    // Use up to 4 search strategies
    const queries = searchStrategies.slice(0, 4);

    for (const query of queries) {
        console.log(`[SimpleLitReview] 🔍 Searching: "${query}"`);
        try {
            let papers = await searchOpenAlex(query, maxPapersPerQuery);

            // Fallback: If strict search returns 0, try simplified query
            if (papers.length === 0 && (query.includes('"') || query.includes(' AND '))) {
                const simplifiedQuery = query.replace(/['"]+/g, '').replace(/\s+AND\s+/g, ' ').trim();
                console.log(`[SimpleLitReview] ⚠️ Strict search failed, retrying with simplified query: "${simplifiedQuery}"`);
                papers = await searchOpenAlex(simplifiedQuery, maxPapersPerQuery);
            }

            for (const paper of papers) {
                if (!seenIds.has(paper.id)) {
                    seenIds.add(paper.id);
                    allPapers.push(paper);
                }
            }

            console.log(`[SimpleLitReview] Found ${papers.length} papers, ${allPapers.length} total unique`);
        } catch (err: any) {
            console.error(`[SimpleLitReview] Search failed for "${query}":`, err.message);
        }
    }

    return allPapers;
}

/**
 * Generate literature review from paper abstracts
 */
async function generateReview(
    topic: string,
    problemStatement: string,
    papers: ResearchPaper[]
): Promise<LiteratureSurvey> {
    const llmProvider = getLLMProvider();

    // Create summary of papers for the LLM
    const paperSummaries = papers.slice(0, 25).map((p, i) =>
        `[${i + 1}] "${p.title}" (${p.year || 'N/A'}) by ${p.authors?.slice(0, 2).join(', ') || 'Unknown'}
Abstract: ${p.abstract?.substring(0, 500) || 'No abstract available'}...`
    ).join('\n\n');

    const prompt = `Write a comprehensive literature review based on these papers:

Topic: ${topic}
Problem Statement: ${problemStatement}

Papers (${papers.length} total):
${paperSummaries}

Generate a literature review as JSON with:
- introduction: string (2-3 paragraphs introducing the topic and research landscape)
- themes: array of objects with { name: string, description: string, papers: string[] }
  - Include 3-5 major themes found in the literature
  - For each theme, list relevant paper titles
- gaps: array of strings (research gaps identified)
- futureDirections: array of strings (future research directions)
- conclusion: string (1-2 paragraphs summarizing key findings)
- references: array of { title: string, authors: string, year: number }

Return ONLY valid JSON, no markdown.`;

    const response = await llmProvider.generate(prompt);
    const cleaned = cleanJsonResponse(response);
    return JSON.parse(cleaned);
}

/**
 * Run simplified literature review workflow
 */
export async function runSimpleLiteratureReview(
    topic: string,
    problemStatement: string,
    onProgress?: ProgressCallback
): Promise<{
    plan: ResearchPlan;
    papers: ResearchPaper[];
    review: LiteratureSurvey;
}> {
    const progress = (step: SimpleLitReviewProgress['step'], message: string, extra?: Partial<SimpleLitReviewProgress>) => {
        const p: SimpleLitReviewProgress = { step, message, ...extra };
        console.log(`[SimpleLitReview] ${step}: ${message}`);
        onProgress?.(p);
    };

    try {
        // Step 1: Planning
        progress('planning', 'Creating research plan...');
        const plan = await createResearchPlan(topic, problemStatement);
        progress('planning', `Research plan created with ${plan.searchStrategies?.length || 0} search strategies`, { plan });

        // Step 2: Searching
        progress('searching', 'Searching for papers...');
        const papers = await searchPapers(plan.searchStrategies || [topic], 12);
        progress('searching', `Found ${papers.length} papers`, { papersFound: papers.length });

        // Step 3: Indexing (simulated - just a delay for UI consistency)
        progress('indexing', `Processing ${papers.length} papers...`);
        await new Promise(r => setTimeout(r, 500));
        progress('indexing', `${papers.length} papers processed`, { papers });

        // Step 4: Analyzing (simulated)
        progress('analyzing', 'Analyzing paper abstracts...');
        await new Promise(r => setTimeout(r, 500));
        progress('analyzing', 'Analysis complete');

        // Step 5: Generating
        progress('generating', 'Generating literature review...');
        const review = await generateReview(topic, problemStatement, papers);
        progress('generating', 'Literature review generated', { review });

        // Complete
        progress('completed', 'Literature review complete!', { plan, papers, review });

        return { plan, papers, review };

    } catch (error: any) {
        console.error('[SimpleLitReview] Error:', error);
        progress('error', error.message, { error: error.message });
        throw error;
    }
}
