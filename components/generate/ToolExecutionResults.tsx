'use client';

import { ToolExecutionResult } from '@/types';
import { CheckCircle, XCircle, Clock, Zap, FileText, Database, Search } from 'lucide-react';

interface ToolExecutionResultsProps {
  results: ToolExecutionResult[];
}

export default function ToolExecutionResults({ results }: ToolExecutionResultsProps) {
  if (results.length === 0) {
    return null;
  }

  const getToolIcon = (toolName: string) => {
    if (toolName.includes('search')) return Search;
    if (toolName.includes('index')) return Database;
    return Zap;
  };

  const getToolColor = (toolName: string) => {
    if (toolName.includes('search')) return 'text-blue-600';
    if (toolName.includes('index')) return 'text-green-600';
    if (toolName.includes('plan')) return 'text-purple-600';
    if (toolName.includes('generate')) return 'text-orange-600';
    return 'text-gray-600';
  };

  const formatExecutionTime = (ms?: number) => {
    if (!ms) return 'N/A';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  return (
    <div className="bg-white rounded-lg shadow-md border-2 border-purple-200 p-4">
      <div className="flex items-center mb-3">
        <Zap className="w-5 h-5 mr-2 text-purple-600" />
        <h3 className="text-lg font-bold text-gray-900">Tool Execution Results</h3>
        <span className="ml-auto text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
          {results.length} executions
        </span>
      </div>
      
      <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
        {results.slice().reverse().map((result, idx) => {
          const Icon = getToolIcon(result.toolName);
          const iconColor = getToolColor(result.toolName);
          
          return (
            <div 
              key={idx}
              className={`p-3 rounded-lg border ${
                result.success 
                  ? 'border-green-200 bg-green-50' 
                  : 'border-red-200 bg-red-50'
              } hover:shadow-sm transition-shadow`}
            >
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center flex-1">
                  <Icon className={`w-4 h-4 mr-2 ${iconColor}`} />
                  <span className="text-sm font-medium text-gray-900">
                    {result.toolName.replace(/_/g, ' ')}
                  </span>
                </div>
                {result.success ? (
                  <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                )}
              </div>
              
              <div className="grid grid-cols-2 gap-2 text-xs text-gray-600">
                {result.papersFound !== undefined && (
                  <div className="flex items-center">
                    <FileText className="w-3 h-3 mr-1" />
                    <span>{result.papersFound} papers found</span>
                  </div>
                )}
                {result.papersIndexed !== undefined && (
                  <div className="flex items-center">
                    <Database className="w-3 h-3 mr-1" />
                    <span>{result.papersIndexed} papers indexed</span>
                  </div>
                )}
                {result.executionTime && (
                  <div className="flex items-center">
                    <Clock className="w-3 h-3 mr-1" />
                    <span>{formatExecutionTime(result.executionTime)}</span>
                  </div>
                )}
                <div className="text-gray-500">
                  {new Date(result.timestamp).toLocaleTimeString()}
                </div>
              </div>
              
              {result.query && (
                <div className="mt-2 text-xs text-gray-600 italic">
                  Query: "{result.query.substring(0, 60)}..."
                </div>
              )}
              
              {result.error && (
                <div className="mt-2 text-xs text-red-600">
                  Error: {result.error}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
