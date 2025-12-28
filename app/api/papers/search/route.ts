// app/api/papers/search/route.ts - Search papers from multiple APIs
// Enhanced with OpenAlex and multi-query strategy based on modern AI research tools

import { NextRequest, NextResponse } from 'next/server';
import { ResearchPaper, PaperSearchResult } from '@/types';
import { searchOpenAlex } from '@/lib/research/openalex-client';

/**
 * Search arXiv API
 */
async function searchArxiv(query: string, maxResults: number = 20): Promise<ResearchPaper[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
  
  try {
    const searchQuery = encodeURIComponent(`all:${query}`);
    // Use HTTPS for better reliability
    const url = `https://export.arxiv.org/api/query?search_query=${searchQuery}&start=0&max_results=${maxResults}`;
    
    const response = await fetch(url, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      console.error('[ArXiv] Failed to fetch:', response.status);
      return [];
    }
    
    const xmlText = await response.text();
    const papers: ResearchPaper[] = [];
    
    // Parse XML (simplified - in production use proper XML parser)
    const entryMatches = xmlText.matchAll(/<entry>([\s\S]*?)<\/entry>/g);
    
    for (const match of entryMatches) {
      const entry = match[1];
      const titleMatch = entry.match(/<title>(.*?)<\/title>/s);
      const summaryMatch = entry.match(/<summary>(.*?)<\/summary>/s);
      const authorMatches = entry.matchAll(/<name>(.*?)<\/name>/g);
      const idMatch = entry.match(/<id>(.*?)<\/id>/);
      const publishedMatch = entry.match(/<published>(.*?)<\/published>/);
      const linkMatches = entry.matchAll(/<link[^>]*href="([^"]*)"[^>]*>/g);
      
      const authors: string[] = [];
      for (const authorMatch of authorMatches) {
        authors.push(authorMatch[1].trim());
      }
      
      const links: string[] = [];
      for (const linkMatch of linkMatches) {
        links.push(linkMatch[1]);
      }
      
      const pdfUrl = links.find(l => l.includes('pdf')) || links[0];
      const absUrl = links.find(l => l.includes('abs')) || links[0];
      
      if (titleMatch && summaryMatch && idMatch) {
        const year = publishedMatch ? new Date(publishedMatch[1]).getFullYear() : undefined;
        
        papers.push({
          id: `arxiv_${idMatch[1].split('/').pop()}`,
          title: titleMatch[1].replace(/\s+/g, ' ').trim(),
          authors: authors.length > 0 ? authors : ['Unknown'],
          abstract: summaryMatch[1].replace(/\s+/g, ' ').trim(),
          year,
          url: absUrl,
          pdfUrl,
          source: 'arxiv',
          publishedDate: publishedMatch ? publishedMatch[1] : undefined,
        });
      }
    }
    
    console.log(`[ArXiv] Found ${papers.length} papers`);
    return papers;
  } catch (fetchError: any) {
    clearTimeout(timeoutId);
    if (fetchError.name === 'AbortError') {
      console.error('[ArXiv] Request timeout after 10 seconds');
    } else {
      console.error('[ArXiv] Error:', fetchError.message);
    }
    return [];
  }
}

/**
 * Search Semantic Scholar API
 */
async function searchSemanticScholar(query: string, maxResults: number = 20): Promise<ResearchPaper[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
  
  try {
    // Semantic Scholar API (free tier, no key required for basic search)
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${maxResults}&fields=title,authors,year,abstract,url,venue,citationCount,doi`;
    
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Research-Paper-Generator/1.0',
      },
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      console.error('[Semantic Scholar] Failed to fetch:', response.status);
      return [];
    }
    
    const data = await response.json();
    const papers: ResearchPaper[] = [];
    
    if (data.data && Array.isArray(data.data)) {
      for (const paper of data.data) {
        if (paper.title && paper.abstract) {
          papers.push({
            id: `semantic_${paper.paperId || Math.random().toString(36)}`,
            title: paper.title,
            authors: paper.authors?.map((a: any) => a.name || 'Unknown') || ['Unknown'],
            abstract: paper.abstract || '',
            year: paper.year,
            venue: paper.venue,
            url: paper.url,
            doi: paper.doi,
            citations: paper.citationCount,
            source: 'semantic_scholar',
          });
        }
      }
    }
    
    console.log(`[Semantic Scholar] Found ${papers.length} papers`);
    return papers;
  } catch (fetchError: any) {
    clearTimeout(timeoutId);
    if (fetchError.name === 'AbortError') {
      console.error('[Semantic Scholar] Request timeout after 10 seconds');
    } else {
      console.error('[Semantic Scholar] Error:', fetchError.message);
    }
    return [];
  }
}

/**
 * Main search endpoint - searches multiple APIs
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, maxResults = 30, sources = ['openalex', 'arxiv', 'semantic_scholar'] } = body;
    
    if (!query || typeof query !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Query parameter is required' },
        { status: 400 }
      );
    }
    
    console.log(`[Paper Search] Searching for: "${query}"`);
    const startTime = Date.now();
    
    // Generate query variations for better coverage (like Perplexity/Deep Research)
    const queryVariations = [
      query,
      `${query} methods`,
      `${query} approaches`,
      `recent ${query}`,
    ];
    
    const allPapers: ResearchPaper[] = [];
    const sourceResults: Record<string, number> = {};
    
    // Search all APIs in parallel with timeout protection
    const searchPromises: Promise<void>[] = [];
    const resultsPerSource = Math.ceil(maxResults / sources.length);
    
    // Search OpenAlex (recommended - most comprehensive)
    if (sources.includes('openalex')) {
      searchPromises.push(
        searchOpenAlex(query, resultsPerSource)
          .then(openalexPapers => {
            allPapers.push(...openalexPapers);
            sourceResults.openalex = openalexPapers.length;
          })
          .catch(err => {
            console.error('[Paper Search] OpenAlex search failed:', err);
            sourceResults.openalex = 0;
          })
      );
    }
    
    // Search ArXiv
    if (sources.includes('arxiv')) {
      searchPromises.push(
        searchArxiv(query, resultsPerSource)
          .then(arxivPapers => {
            allPapers.push(...arxivPapers);
            sourceResults.arxiv = arxivPapers.length;
          })
          .catch(err => {
            console.error('[Paper Search] ArXiv search failed:', err);
            sourceResults.arxiv = 0;
          })
      );
    }
    
    // Search Semantic Scholar
    if (sources.includes('semantic_scholar')) {
      searchPromises.push(
        searchSemanticScholar(query, resultsPerSource)
          .then(semanticPapers => {
            allPapers.push(...semanticPapers);
            sourceResults.semantic_scholar = semanticPapers.length;
          })
          .catch(err => {
            console.error('[Paper Search] Semantic Scholar search failed:', err);
            sourceResults.semantic_scholar = 0;
          })
      );
    }
    
    // Wait for all searches to complete (with overall timeout)
    await Promise.race([
      Promise.all(searchPromises),
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Overall search timeout after 25 seconds')), 25000)
      ),
    ]).catch(err => {
      console.warn('[Paper Search] Search timeout or error:', err);
      // Continue with whatever results we have
    });
    
    // Remove duplicates based on title similarity
    const uniquePapers = removeDuplicates(allPapers);
    
    // Sort by relevance (year, citations, etc.)
    const sortedPapers = uniquePapers
      .sort((a, b) => {
        // Prioritize papers with citations
        if (a.citations && b.citations) {
          return b.citations - a.citations;
        }
        if (a.citations) return -1;
        if (b.citations) return 1;
        // Then by year (newer first)
        if (a.year && b.year) {
          return b.year - a.year;
        }
        return 0;
      })
      .slice(0, maxResults);
    
    const searchTime = Date.now() - startTime;
    
    const result: PaperSearchResult = {
      papers: sortedPapers,
      totalResults: sortedPapers.length,
      query,
      sources: Object.keys(sourceResults),
      searchTime,
    };
    
    console.log(`[Paper Search] Found ${sortedPapers.length} unique papers in ${searchTime}ms`);
    
    return NextResponse.json({
      success: true,
      ...result,
    });
    
  } catch (error: any) {
    console.error('[Paper Search] Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to search papers' },
      { status: 500 }
    );
  }
}

/**
 * Remove duplicate papers based on title similarity
 */
function removeDuplicates(papers: ResearchPaper[]): ResearchPaper[] {
  const seen = new Set<string>();
  const unique: ResearchPaper[] = [];
  
  for (const paper of papers) {
    // Normalize title for comparison
    const normalizedTitle = paper.title.toLowerCase().trim().replace(/[^\w\s]/g, '');
    
    if (!seen.has(normalizedTitle)) {
      seen.add(normalizedTitle);
      unique.push(paper);
    }
  }
  
  return unique;
}

