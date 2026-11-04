'use client';

import { ResearchPaper } from '@/types';
import { ExternalLink, FileText, Calendar, Users, Building, Quote } from 'lucide-react';

interface PaperCardProps {
  paper: ResearchPaper;
}

export default function PaperCard({ paper }: PaperCardProps) {
  const getSourceBadgeColor = (source: string) => {
    switch (source) {
      case 'arxiv':
        return 'bg-orange-100 text-orange-800 border-orange-300';
      case 'semantic_scholar':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'pubmed':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'ieee':
        return 'bg-red-100 text-red-800 border-red-300';
      case 'acm':
        return 'bg-purple-100 text-purple-800 border-purple-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const formatAuthors = (authors: string[]) => {
    if (authors.length === 0) return 'Unknown';
    if (authors.length === 1) return authors[0];
    if (authors.length <= 3) return authors.join(', ');
    return `${authors.slice(0, 2).join(', ')}, et al.`;
  };

  return (
    <div className="bg-white rounded-lg shadow-md border border-gray-200 hover:shadow-lg transition-shadow p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0 mr-2"> {/* Added min-w-0 and margin */}
          <h3 className="text-lg font-bold text-gray-900 mb-2 line-clamp-2 break-words">
            {paper.title}
          </h3>
          <div className="flex items-center flex-wrap gap-3 text-sm text-gray-600 mb-2">
            {paper.authors && paper.authors.length > 0 && (
              <div className="flex items-center">
                <Users className="w-4 h-4 mr-1 flex-shrink-0" />
                <span className="line-clamp-1">{formatAuthors(paper.authors)}</span>
              </div>
            )}
            {paper.year && (
              <div className="flex items-center">
                <Calendar className="w-4 h-4 mr-1 flex-shrink-0" />
                <span>{paper.year}</span>
              </div>
            )}
            {paper.venue && (
              <div className="flex items-center">
                <Building className="w-4 h-4 mr-1 flex-shrink-0" />
                <span className="line-clamp-1">{paper.venue}</span>
              </div>
            )}
          </div>
        </div>
        <div className={`px-2 py-1 rounded text-xs font-medium border whitespace-nowrap ${getSourceBadgeColor(paper.source)}`}>
          {paper.source.replace('_', ' ').toUpperCase()}
        </div>
      </div>

      {/* Abstract */}
      {paper.abstract && (
        <div className="mb-4 flex-grow">
          <div className="flex items-start">
            <Quote className="w-4 h-4 text-gray-400 mr-2 mt-1 flex-shrink-0" />
            <p className="text-sm text-gray-700 line-clamp-4">
              {paper.abstract}
            </p>
          </div>
        </div>
      )}

      {/* Metadata & Actions - Adjusted layout for better spacing */}
      <div className="mt-auto pt-4 border-t border-gray-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex flex-col gap-2 text-xs text-gray-500 min-w-0 w-full sm:w-auto">
            {paper.citations !== undefined && (
              <span className="flex items-center">
                <FileText className="w-3 h-3 mr-1" />
                {paper.citations} citations
              </span>
            )}
            {paper.doi && (
              <span className="font-mono break-all text-xs bg-gray-50 px-2 py-1 rounded border border-gray-100 w-fit max-w-full">
                DOI: {paper.doi}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto">
            {paper.pdfUrl && (
              <a
                href={paper.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-900 px-3 py-1.5 rounded-md text-sm font-medium transition-colors"
              >
                <FileText className="w-4 h-4 mr-1.5" />
                PDF
              </a>
            )}
            {paper.url && (
              <a
                href={paper.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center bg-gray-50 text-gray-700 hover:bg-gray-100 hover:text-gray-900 px-3 py-1.5 rounded-md text-sm font-medium transition-colors border border-gray-200"
              >
                <ExternalLink className="w-4 h-4 mr-1.5" />
                View
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

