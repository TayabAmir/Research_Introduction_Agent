'use client';

import { IterationSummary as IterationSummaryType } from '@/types';
import { RefreshCw, FileText, Database, CheckCircle } from 'lucide-react';

interface IterationSummaryProps {
  summaries: IterationSummaryType[];
}

export default function IterationSummary({ summaries }: IterationSummaryProps) {
  if (summaries.length === 0) {
    return null;
  }

  return (
    <div className="bg-white rounded-lg shadow-md border-2 border-indigo-200 p-4">
      <div className="flex items-center mb-3">
        <RefreshCw className="w-5 h-5 mr-2 text-indigo-600" />
        <h3 className="text-lg font-bold text-gray-900">Iteration Progress</h3>
        <span className="ml-auto text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
          {summaries.length} iterations
        </span>
      </div>
      
      <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar">
        {summaries.slice().reverse().map((summary, idx) => (
          <div 
            key={idx}
            className="p-3 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 transition-colors"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center">
                <span className="text-sm font-bold text-indigo-900 mr-2">
                  Iteration {summary.iterationNumber}
                </span>
                <span className="text-xs text-gray-500">
                  {new Date(summary.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                summary.status === 'completed' 
                  ? 'bg-green-200 text-green-800'
                  : summary.status === 'executing_tool'
                  ? 'bg-blue-200 text-blue-800'
                  : 'bg-gray-200 text-gray-800'
              }`}>
                {summary.status.replace(/_/g, ' ')}
              </span>
            </div>
            
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-gray-700">Tools:</span>
                {summary.toolsUsed.map((tool, i) => (
                  <span 
                    key={i}
                    className="px-2 py-0.5 bg-indigo-200 text-indigo-800 rounded text-xs"
                  >
                    {tool.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
              
              {(summary.papersFound > 0 || summary.papersIndexed > 0) && (
                <div className="flex items-center gap-4 text-gray-600">
                  {summary.papersFound > 0 && (
                    <div className="flex items-center">
                      <FileText className="w-3 h-3 mr-1" />
                      <span>{summary.papersFound} found</span>
                    </div>
                  )}
                  {summary.papersIndexed > 0 && (
                    <div className="flex items-center">
                      <Database className="w-3 h-3 mr-1" />
                      <span>{summary.papersIndexed} indexed</span>
                    </div>
                  )}
                </div>
              )}
              
              {summary.questionsAsked && summary.questionsAsked.length > 0 && (
                <div className="text-gray-600">
                  <span className="font-medium">Questions:</span>
                  <ul className="list-disc list-inside ml-2 mt-0.5">
                    {summary.questionsAsked.map((q, i) => (
                      <li key={i} className="line-clamp-1">{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
