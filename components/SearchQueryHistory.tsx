'use client';

import { SearchQuery } from '@/types';
import { Search, Clock, FileText } from 'lucide-react';

interface SearchQueryHistoryProps {
  queries: SearchQuery[];
}

export default function SearchQueryHistory({ queries }: SearchQueryHistoryProps) {
  if (queries.length === 0) {
    return null;
  }

  return (
    <div className="bg-white rounded-lg shadow-md border-2 border-blue-200 p-4">
      <div className="flex items-center mb-3">
        <Search className="w-5 h-5 mr-2 text-blue-600" />
        <h3 className="text-lg font-bold text-gray-900">Search Query History</h3>
        <span className="ml-auto text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
          {queries.length} queries
        </span>
      </div>
      
      <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
        {queries.slice().reverse().map((query, idx) => (
          <div 
            key={idx}
            className="p-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 transition-colors"
          >
            <div className="flex items-start justify-between mb-1">
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900 line-clamp-2">
                  {query.query}
                </p>
                <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-600">
                  <div className="flex items-center">
                    <Clock className="w-3 h-3 mr-1" />
                    {new Date(query.timestamp).toLocaleTimeString()}
                  </div>
                  {query.papersFound !== undefined && (
                    <div className="flex items-center">
                      <FileText className="w-3 h-3 mr-1" />
                      {query.papersFound} papers
                    </div>
                  )}
                </div>
              </div>
              <span className="ml-2 px-2 py-0.5 rounded text-xs bg-blue-200 text-blue-800 font-medium">
                {query.toolName.replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        ))}
      </div>
      
      {queries.length === 0 && (
        <p className="text-sm text-gray-500 text-center py-4">
          No search queries yet
        </p>
      )}
    </div>
  );
}
