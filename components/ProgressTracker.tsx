'use client';

import { Section } from '@/types';
import { CheckCircle, Circle, Loader2 } from 'lucide-react';

interface ProgressTrackerProps {
  sections: Section[];
}

const SECTION_ORDER = [
  { type: 'domain_context', label: 'Domain Context', icon: '📚' },
  { type: 'motivation', label: 'Motivation', icon: '💡' },
  { type: 'problem_statement', label: 'Problem Statement', icon: '🎯' },
  { type: 'block_diagram', label: 'Block Diagram', icon: '📊' },
  { type: 'literature_survey', label: 'Literature Survey', icon: '📖' },
  { type: 'proposed_solution', label: 'Proposed Solution', icon: '✨' },
];

export default function ProgressTracker({ sections }: ProgressTrackerProps) {
  const getSectionStatus = (type: string) => {
    const section = sections.find(s => s.type === type);
    return section?.status || 'pending';
  };

  const getStatusIcon = (type: string) => {
    const status = getSectionStatus(type);
    
    switch (status) {
      case 'approved':
        return <CheckCircle className="w-5 h-5 text-green-600" />;
      case 'generating':
      case 'validating':
      case 'regenerating':
        return <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />;
      case 'awaiting_feedback':
        return <Circle className="w-5 h-5 text-yellow-600 fill-yellow-200" />;
      default:
        return <Circle className="w-5 h-5 text-gray-400" />;
    }
  };

  const getStatusColor = (type: string) => {
    const status = getSectionStatus(type);
    
    switch (status) {
      case 'approved':
        return 'bg-green-50 border-green-300';
      case 'generating':
      case 'validating':
      case 'regenerating':
        return 'bg-blue-50 border-blue-300';
      case 'awaiting_feedback':
        return 'bg-yellow-50 border-yellow-300';
      default:
        return 'bg-gray-50 border-gray-300';
    }
  };

  const completedCount = sections.filter(s => s.status === 'approved').length;
  const totalCount = SECTION_ORDER.length;
  const progressPercentage = (completedCount / totalCount) * 100;

  return (
    <div className="bg-white rounded-lg shadow-md border-2 border-gray-200 p-4">
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg font-bold text-gray-900">📋 Progress</h3>
          <span className="text-sm font-semibold text-gray-700">
            {completedCount}/{totalCount}
          </span>
        </div>
        
        {/* Progress Bar */}
        <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
          <div 
            className="bg-gradient-to-r from-blue-600 to-green-600 h-3 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progressPercentage}%` }}
          />
        </div>
        
        <p className="text-xs text-gray-500 mt-1 text-center">
          {progressPercentage.toFixed(0)}% Complete
        </p>
      </div>

      {/* Section List */}
      <div className="space-y-2">
        {SECTION_ORDER.map((item, index) => {
          const status = getSectionStatus(item.type);
          const isActive = status !== 'pending';
          
          return (
            <div 
              key={item.type}
              className={`flex items-center space-x-3 p-3 rounded-lg border-2 transition-all ${getStatusColor(item.type)} ${
                isActive ? 'shadow-sm' : ''
              }`}
            >
              <div className="flex-shrink-0">
                {getStatusIcon(item.type)}
              </div>
              
              <div className="flex-1 min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-lg">{item.icon}</span>
                  <p className={`text-sm font-medium ${
                    status === 'approved' ? 'text-green-900' :
                    isActive ? 'text-gray-900' : 'text-gray-500'
                  }`}>
                    {item.label}
                  </p>
                </div>
                
                {status !== 'pending' && status !== 'approved' && (
                  <p className="text-xs text-gray-600 mt-0.5">
                    {status === 'generating' && 'Generating content...'}
                    {status === 'validating' && 'Validating quality...'}
                    {status === 'awaiting_feedback' && 'Needs your review'}
                    {status === 'regenerating' && 'Applying feedback...'}
                  </p>
                )}
              </div>

              {status === 'approved' && (
                <div className="flex-shrink-0">
                  <span className="text-xs text-green-700 font-medium">✓</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary */}
      <div className="mt-4 pt-4 border-t border-gray-200">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="text-center p-2 bg-green-50 rounded">
            <p className="font-bold text-green-700">{completedCount}</p>
            <p className="text-gray-600">Completed</p>
          </div>
          <div className="text-center p-2 bg-blue-50 rounded">
            <p className="font-bold text-blue-700">{totalCount - completedCount}</p>
            <p className="text-gray-600">Remaining</p>
          </div>
        </div>
      </div>
    </div>
  );
}