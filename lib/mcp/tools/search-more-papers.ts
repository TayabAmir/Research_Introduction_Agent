// lib/mcp/tools/search-more-papers.ts - Search for additional papers using OpenAlex/arXiv

import { ResearchPaper, PaperSearchResult } from '@/types';
import { searchOpenAlex } from '@/lib/research/openalex-client';

export interface SearchMorePapersResult {
  papers: ResearchPaper[];
  query: string;
  totalFound: number;
  sources: string[];
}

/**
 * Search for additional papers using OpenAlex and other sources
 * Allows agent to iteratively search for more papers based on questions
 */
export async function searchMorePapers(args: {
  query: string;
  maxResults?: number;
  sources?: string[];
}): Promise<SearchMorePapersResult> {
  const { query, maxResults = 20, sources = ['openalex'] } = args;

  console.log(`[MCP Tool] Searching for more papers: "${query}"`);

  if (!query || query.trim().length === 0) {
    throw new Error('Search query is required');
  }

  try {
    const allPapers: ResearchPaper[] = [];
    const sourceResults: Record<string, number> = {};

    // Search OpenAlex (primary source)
    if (sources.includes('openalex')) {
      try {
        const openalexPapers = await searchOpenAlex(query, maxResults);
        allPapers.push(...openalexPapers);
        sourceResults.openalex = openalexPapers.length;
        console.log(`[MCP Tool] OpenAlex: Found ${openalexPapers.length} papers`);
      } catch (err: any) {
        console.error('[MCP Tool] OpenAlex search failed:', err.message);
        sourceResults.openalex = 0;
      }
    }

    // Remove duplicates based on paper ID
    const uniquePapers = new Map<string, ResearchPaper>();
    for (const paper of allPapers) {
      if (!uniquePapers.has(paper.id)) {
        uniquePapers.set(paper.id, paper);
      }
    }

    const finalPapers = Array.from(uniquePapers.values());

    console.log(`[MCP Tool] Found ${finalPapers.length} unique papers (from ${allPapers.length} total)`);

    return {
      papers: finalPapers,
      query,
      totalFound: finalPapers.length, // Papers found in THIS search
      sources: Object.keys(sourceResults),
    };
  } catch (error: any) {
    console.error('[MCP Tool] Paper search failed:', error);
    throw new Error(`Failed to search papers: ${error.message}`);
  }
}
