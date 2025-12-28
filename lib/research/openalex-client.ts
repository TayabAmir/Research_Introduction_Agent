// lib/research/openalex-client.ts - OpenAlex API Client
// OpenAlex is a free, open catalog of scholarly papers (200M+ papers)
// API: https://api.openalex.org
// Rate limit: 100,000 requests/day (free tier)

import { ResearchPaper } from '@/types';

interface OpenAlexWork {
  id: string;
  title: string;
  display_name: string;
  abstract?: string;
  authorships?: Array<{
    author: {
      display_name: string;
    };
  }>;
  publication_date?: string;
  publication_year?: number;
  primary_location?: {
    source?: {
      display_name?: string;
    };
  };
  locations?: Array<{
    landing_page_url?: string;
    pdf_url?: string;
  }>;
  cited_by_count?: number;
  doi?: string;
  concepts?: Array<{
    display_name: string;
    score: number;
  }>;
}

/**
 * Search OpenAlex API for research papers
 * OpenAlex is the successor to Microsoft Academic Graph
 */
export async function searchOpenAlex(
  query: string,
  maxResults: number = 20
): Promise<ResearchPaper[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    // OpenAlex search API
    const searchQuery = encodeURIComponent(query);
    const url = `https://api.openalex.org/works?search=${searchQuery}&per_page=${Math.min(maxResults, 200)}&sort=relevance_score:desc`;

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Research-Paper-Generator/1.0',
        'Accept': 'application/json',
      },
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      console.error('[OpenAlex] Failed to fetch:', response.status);
      return [];
    }

    const data = await response.json();
    const papers: ResearchPaper[] = [];

    if (data.results && Array.isArray(data.results)) {
      for (const work of data.results as OpenAlexWork[]) {
        if (work.title || work.display_name) {
          const authors = work.authorships?.map(a => a.author.display_name) || ['Unknown'];
          const year = work.publication_year ||
            (work.publication_date ? new Date(work.publication_date).getFullYear() : undefined);

          const pdfUrl = work.locations?.find(l => l.pdf_url)?.pdf_url;
          const landingUrl = work.locations?.find(l => l.landing_page_url)?.landing_page_url;

          papers.push({
            id: `openalex_${work.id.split('/').pop()}`,
            title: work.title || work.display_name,
            authors: authors,
            abstract: work.abstract || '',
            year: year,
            venue: work.primary_location?.source?.display_name,
            url: landingUrl,
            pdfUrl: pdfUrl,
            doi: work.doi,
            citations: work.cited_by_count,
            source: 'openalex' as any,
            publishedDate: work.publication_date,
          });
        }
      }
    }

    console.log(`[OpenAlex] Found ${papers.length} papers`);
    return papers;
  } catch (fetchError: any) {
    clearTimeout(timeoutId);
    if (fetchError.name === 'AbortError') {
      console.error('[OpenAlex] Request timeout after 10 seconds');
    } else {
      console.error('[OpenAlex] Error:', fetchError.message);
    }
    return [];
  }
}

/**
 * Get paper by OpenAlex ID
 */
export async function getOpenAlexPaper(openAlexId: string): Promise<ResearchPaper | null> {
  try {
    const url = `https://api.openalex.org/works/${openAlexId}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Research-Paper-Generator/1.0',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      return null;
    }

    const work = await response.json() as OpenAlexWork;

    const authors = work.authorships?.map(a => a.author.display_name) || ['Unknown'];
    const year = work.publication_year ||
      (work.publication_date ? new Date(work.publication_date).getFullYear() : undefined);

    const pdfUrl = work.locations?.find(l => l.pdf_url)?.pdf_url;
    const landingUrl = work.locations?.find(l => l.landing_page_url)?.landing_page_url;

    return {
      id: `openalex_${work.id.split('/').pop()}`,
      title: work.title || work.display_name,
      authors: authors,
      abstract: work.abstract || '',
      year: year,
      venue: work.primary_location?.source?.display_name,
      url: landingUrl,
      pdfUrl: pdfUrl,
      doi: work.doi,
      citations: work.cited_by_count,
      source: 'openalex' as any,
      publishedDate: work.publication_date,
    };
  } catch (error) {
    console.error('[OpenAlex] Error fetching paper:', error);
    return null;
  }
}

