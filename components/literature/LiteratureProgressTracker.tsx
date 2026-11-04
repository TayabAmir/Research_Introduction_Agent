'use client';

import { CheckCircle, Circle, Loader2, Search, Database, FileText, Sparkles } from 'lucide-react';

interface LiteratureProgressTrackerProps {
  currentStep: 'planning' | 'searching' | 'indexing' | 'analyzing' | 'generating' | 'completed' | 'initializing' | 'thinking' | string;
  papersFound?: number;
  currentQuestion?: string;
  iterationCount?: number;
}

const STEPS = [
  { id: 'planning', label: 'Creating Research Plan', icon: Sparkles, description: 'Generating key questions and search strategies' },
  { id: 'searching', label: 'Searching Papers', icon: Search, description: 'Fetching papers from APIs' },
  { id: 'indexing', label: 'Indexing in RAG', icon: Database, description: 'Storing papers in vector database' },
  { id: 'analyzing', label: 'Analyzing Papers', icon: FileText, description: 'Extracting key information and identifying gaps' },
  { id: 'generating', label: 'Generating Review', icon: Sparkles, description: 'Creating literature review' },
];

export default function LiteratureProgressTracker({
  currentStep,
  papersFound,
  currentQuestion,
  iterationCount
}: LiteratureProgressTrackerProps) {
  const getStepIndex = (step: string) => {
    // Map special steps to actual step IDs
    if (step === 'initializing' || step === 'thinking') {
      return 0; // Map to 'planning' step
    }

    // Handle executing_* steps - extract the tool name and map to appropriate step
    if (step.startsWith('executing_')) {
      const toolName = step.replace('executing_', '');
      if (toolName === 'create_literature_review_plan') {
        return 0; // planning
      } else if (toolName === 'search_more_papers') {
        return 1; // searching
      } else if (toolName === 'search_papers_with_rag') {
        return 3; // analyzing
      } else if (toolName === 'index_additional_papers' || toolName === 'index_papers_in_rag') {
        return 2; // indexing
      } else if (toolName === 'generate_literature_review_with_rag') {
        return 4; // generating
      }
      // Default to current step if we can't determine
      return 0;
    }

    const index = STEPS.findIndex(s => s.id === step);
    return index >= 0 ? index : 0; // Default to 0 if step not found
  };

  const currentStepIndex = getStepIndex(currentStep);

  // Log unexpected steps for debugging
  if (currentStepIndex === 0 && currentStep !== 'planning' && currentStep !== 'initializing' && currentStep !== 'thinking' && !currentStep.startsWith('executing_')) {
    console.warn('[LiteratureProgressTracker] Unexpected currentStep value:', currentStep, '- mapped to index 0');
  }

  // Calculate completed steps: if completed, all steps are done; otherwise, completed steps = current step index
  // (when on step N, steps 0 to N-1 are completed, so we're working on step N)
  // Add defensive guard to prevent negative values
  const completedSteps = currentStep === 'completed' ? STEPS.length : Math.max(0, currentStepIndex);

  // Debug logging for step transitions (can be removed after debugging)
  if (typeof window !== 'undefined' && (window as any).__lastLitProgressStep !== currentStep) {
    console.log('[LiteratureProgressTracker] Step transition:', (window as any).__lastLitProgressStep, '->', currentStep, '| Index:', currentStepIndex, '| Completed:', completedSteps);
    (window as any).__lastLitProgressStep = currentStep;
  }

  return (
    <div className="bg-white rounded-lg shadow-md border-2 border-gray-200 p-4">
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg font-bold text-gray-900">📚 Literature Review Progress</h3>
          <span className="text-sm font-semibold text-gray-700">
            {completedSteps}/{STEPS.length}
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
          <div
            className="bg-gradient-to-r from-purple-600 to-pink-600 h-3 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${(completedSteps / STEPS.length) * 100}%` }}
          />
        </div>

        <p className="text-xs text-gray-500 mt-1 text-center">
          {Math.round((completedSteps / STEPS.length) * 100)}% Complete
        </p>
      </div>

      {/* Steps List */}
      <div className="space-y-2">
        {STEPS.map((step, index) => {
          // Use the actual array index for step comparison
          const stepIndex = index;
          const isCompleted = stepIndex < completedSteps;
          // Check if current step matches this step (handle executing_* steps)
          const currentStepMapped = getStepIndex(currentStep) === stepIndex;
          const isActive = currentStepMapped && currentStep !== 'completed';
          const isPending = stepIndex > currentStepIndex;

          const Icon = step.icon;

          return (
            <div
              key={step.id}
              className={`flex items-center space-x-3 p-3 rounded-lg border-2 transition-all ${isCompleted
                  ? 'bg-green-50 border-green-300 shadow-sm'
                  : isActive
                    ? 'bg-purple-50 border-purple-300 shadow-sm'
                    : 'bg-gray-50 border-gray-300'
                }`}
            >
              <div className="flex-shrink-0">
                {isCompleted ? (
                  <CheckCircle className="w-5 h-5 text-green-600" />
                ) : isActive ? (
                  <Loader2 className="w-5 h-5 text-purple-600 animate-spin" />
                ) : (
                  <Circle className="w-5 h-5 text-gray-400" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center space-x-2">
                  <Icon className={`w-4 h-4 ${isCompleted ? 'text-green-600' : isActive ? 'text-purple-600' : 'text-gray-400'
                    }`} />
                  <p className={`text-sm font-medium ${isCompleted ? 'text-green-900' : isActive ? 'text-purple-900' : 'text-gray-500'
                    }`}>
                    {step.label}
                  </p>
                </div>

                {isActive && (
                  <p className="text-xs text-purple-600 mt-0.5">
                    {step.description}
                    {step.id === 'searching' && papersFound !== undefined && ` (${papersFound} found)`}
                    {step.id === 'analyzing' && currentQuestion && (
                      <span className="block mt-1 italic">Q: {currentQuestion.substring(0, 60)}...</span>
                    )}
                    {iterationCount !== undefined && iterationCount > 0 && (
                      <span className="block mt-1 text-xs">Iteration {iterationCount}</span>
                    )}
                  </p>
                )}
              </div>

              {isCompleted && (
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
          {papersFound !== undefined && (
            <div className="text-center p-2 bg-purple-50 rounded">
              <p className="font-bold text-purple-700">{papersFound}</p>
              <p className="text-gray-600">Papers Found</p>
            </div>
          )}
          {iterationCount !== undefined && iterationCount > 0 && (
            <div className="text-center p-2 bg-blue-50 rounded">
              <p className="font-bold text-blue-700">{iterationCount}</p>
              <p className="text-gray-600">Iterations</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

