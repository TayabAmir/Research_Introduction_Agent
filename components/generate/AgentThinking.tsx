'use client';

import { AgentState, AgentMessage } from '@/types';
import { Brain, Loader2, CheckCircle, XCircle, Zap, AlertCircle, MessageSquare, Search, FileText, Target } from 'lucide-react';
import { useEffect, useState } from 'react';

interface AgentThinkingProps {
  state: AgentState;
  realPaperCount?: number;
}

interface WorkflowStep {
  timestamp: Date;
  type: 'thinking' | 'tool_call' | 'tool_result' | 'validation' | 'user_feedback';
  content: string;
  icon: any;
  color: string;
  toolName?: string;
}

// Tool name to description mapping
const TOOL_DESCRIPTIONS: Record<string, { icon: any; description: string; emoji: string }> = {
  'research_existing_papers': {
    icon: Search,
    description: 'Researching existing papers and developments',
    emoji: '🔍'
  },
  'generate_domain_facts': {
    icon: FileText,
    description: 'Generating domain context with key facts',
    emoji: '📚'
  },
  'generate_motivation': {
    icon: Target,
    description: 'Creating motivation section',
    emoji: '💡'
  },
  'generate_problem_statement': {
    icon: AlertCircle,
    description: 'Formulating problem statement',
    emoji: '🎯'
  },
  'create_block_diagram': {
    icon: FileText,
    description: 'Designing system block diagram',
    emoji: '📊'
  },
  'survey_literature': {
    icon: Search,
    description: 'Surveying existing literature',
    emoji: '📖'
  },
  'propose_solution': {
    icon: Brain,
    description: 'Proposing research solution',
    emoji: '✨'
  },
  'validate_section_quality': {
    icon: CheckCircle,
    description: 'Validating section quality',
    emoji: '✅'
  },
  'get_user_feedback': {
    icon: MessageSquare,
    description: 'Waiting for user feedback',
    emoji: '💬'
  },
  'regenerate_with_improvements': {
    icon: Loader2,
    description: 'Regenerating with improvements',
    emoji: '🔄'
  },
  'create_literature_review_plan': {
    icon: Target,
    description: 'Creating research plan for literature review',
    emoji: '📋'
  },
  'search_more_papers': {
    icon: Search,
    description: 'Searching for additional papers',
    emoji: '🔍'
  },
  'index_additional_papers': {
    icon: FileText,
    description: 'Indexing additional papers in vector database',
    emoji: '💾'
  },
  'search_papers_with_rag': {
    icon: Search,
    description: 'Searching indexed papers using RAG',
    emoji: '🔎'
  },
  'generate_literature_review_with_rag': {
    icon: Brain,
    description: 'Generating literature review with RAG',
    emoji: '✨'
  },
};

export default function AgentThinking({ state, realPaperCount }: AgentThinkingProps) {
  const [workflowSteps, setWorkflowSteps] = useState<WorkflowStep[]>([]);

  // Convert conversation history to workflow steps
  useEffect(() => {
    const steps: WorkflowStep[] = [];

    (state.conversationHistory || []).forEach((msg: AgentMessage) => {
      if (msg.role === 'assistant' && msg.functionCall) {
        // Agent decided to call a tool
        const toolName = msg.functionCall.name;
        const toolInfo = TOOL_DESCRIPTIONS[toolName] || {
          icon: Zap,
          description: toolName,
          emoji: '⚡'
        };

        steps.push({
          timestamp: msg.timestamp,
          type: 'tool_call',
          content: `${toolInfo.emoji} Calling: ${toolName.replace(/_/g, ' ')}`,
          icon: toolInfo.icon,
          color: 'text-blue-600',
          toolName: toolName,
        });
      } else if (msg.role === 'function' && msg.functionResult) {
        // Tool executed and returned result
        const toolName = msg.functionResult.name;
        const toolResult = msg.functionResult.content;
        const toolInfo = TOOL_DESCRIPTIONS[toolName] || {
          icon: CheckCircle,
          description: 'Tool completed',
          emoji: '✅'
        };

        // Build detailed description based on tool result
        let description = toolInfo.description;

        // Add paper counts for search/index tools
        if (toolName === 'search_more_papers' || toolName === 'search_papers_with_rag') {
          const papersFound = toolResult?.papers?.length || toolResult?.totalFound || 0;
          description += ` - Found ${papersFound} papers`;
        } else if (toolName === 'index_additional_papers' || toolName === 'index_papers_in_rag') {
          const papersIndexed = toolResult?.indexed || 0;
          description += ` - Indexed ${papersIndexed} papers`;
        } else if (toolName === 'create_literature_review_plan') {
          const questionsCount = toolResult?.plan?.keyQuestions?.length || 0;
          description += ` - ${questionsCount} questions generated`;
        } else if (toolName === 'generate_literature_review_with_rag') {
          const papersUsed = toolResult?.papersUsed || 0;
          description += ` - Using ${papersUsed} papers`;
        }

        steps.push({
          timestamp: msg.timestamp,
          type: 'tool_result',
          content: `${toolInfo.emoji} ${description}`,
          icon: toolInfo.icon,
          color: 'text-green-600',
          toolName: toolName,
        });
      } else if (msg.role === 'assistant' && msg.content) {
        // Agent is thinking
        const content = msg.content.toLowerCase();

        if (content.includes('validate') || content.includes('quality') || content.includes('check')) {
          steps.push({
            timestamp: msg.timestamp,
            type: 'validation',
            content: '🔍 Analyzing quality of generated content...',
            icon: AlertCircle,
            color: 'text-yellow-600',
          });
        } else if (content.includes('user') || content.includes('feedback') || content.includes('approval')) {
          steps.push({
            timestamp: msg.timestamp,
            type: 'user_feedback',
            content: '💬 Presenting section for your review',
            icon: MessageSquare,
            color: 'text-purple-600',
          });
        } else {
          // Extract meaningful part of agent's thinking
          let thinkingContent = msg.content.substring(0, 120);
          if (msg.content.length > 120) thinkingContent += '...';

          steps.push({
            timestamp: msg.timestamp,
            type: 'thinking',
            content: `🧠 ${thinkingContent}`,
            icon: Brain,
            color: 'text-gray-700',
          });
        }
      }
    });

    setWorkflowSteps(steps);
  }, [state.conversationHistory]);

  const getStatusIcon = () => {
    switch (state.status) {
      case 'thinking':
        return <Brain className="w-6 h-6 text-blue-600 animate-pulse" />;
      case 'executing_tool':
        return <Loader2 className="w-6 h-6 text-purple-600 animate-spin" />;
      case 'completed':
        return <CheckCircle className="w-6 h-6 text-green-600" />;
      case 'error':
        return <XCircle className="w-6 h-6 text-red-600" />;
      case 'awaiting_user':
        return <MessageSquare className="w-6 h-6 text-yellow-600 animate-pulse" />;
      default:
        return <Brain className="w-6 h-6 text-gray-400" />;
    }
  };

  const getStatusText = () => {
    switch (state.status) {
      case 'thinking':
        return 'Agent is thinking...';
      case 'executing_tool':
        return 'Executing MCP tool';
      case 'awaiting_user':
        return '⏸ Waiting for your feedback';
      case 'completed':
        return '✓ Generation complete!';
      case 'error':
        return '✗ Error occurred';
      case 'idle':
        return 'Initializing...';
      default:
        return state.status;
    }
  };

  const getStatusColor = () => {
    switch (state.status) {
      case 'thinking':
        return 'bg-blue-50 border-blue-200';
      case 'executing_tool':
        return 'bg-purple-50 border-purple-200';
      case 'awaiting_user':
        return 'bg-yellow-50 border-yellow-200';
      case 'completed':
        return 'bg-green-50 border-green-200';
      case 'error':
        return 'bg-red-50 border-red-200';
      default:
        return 'bg-gray-50 border-gray-200';
    }
  };

  const getCurrentActivity = () => {
    if (state.status === 'thinking') {
      return '🧠 Analyzing context and planning next steps...';
    }
    if (state.status === 'executing_tool') {
      const tool = state.currentStep.replace('executing_', '');
      const toolInfo = TOOL_DESCRIPTIONS[tool];
      return toolInfo ? `⚡ ${toolInfo.description}` : `Executing ${tool}`;
    }
    if (state.status === 'awaiting_user') {
      return '⏸ Ready for your review and approval';
    }
    return state.currentStep || 'Processing...';
  };

  // Check if this is a literature review agent state
  const isLiteratureReview = 'papersRetrieved' in state;
  const totalSections = isLiteratureReview ? 1 : 6; // Literature review has 1 section
  const completedSections = (state.generatedSections || []).filter(s => s.status === 'approved').length;
  const progressPercentage = isLiteratureReview
    ? (completedSections > 0 ? 100 : 0)
    : (completedSections / totalSections) * 100;

  return (
    <div className="space-y-4">
      {/* Main Status Card */}
      <div className={`border-2 rounded-lg p-4 ${getStatusColor()} transition-colors duration-300`}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-3">
            {getStatusIcon()}
            <div>
              <p className="font-bold text-gray-900 text-lg">{getStatusText()}</p>
              <p className="text-sm text-gray-600">{getCurrentActivity()}</p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-xs text-gray-500 uppercase font-medium">Progress</p>
            <p className="text-3xl font-bold text-gray-900">{completedSections}/{totalSections}</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-gray-200 rounded-full h-2 mt-3 overflow-hidden">
          <div
            className="bg-gradient-to-r from-blue-600 to-purple-600 h-2 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progressPercentage}%` }}
          />
        </div>

        {state.error && (
          <div className="mt-3 p-3 bg-red-100 border border-red-300 rounded text-sm text-red-700">
            <p className="font-medium">⚠️ Error:</p>
            <p>{state.error}</p>
          </div>
        )}
      </div>

      {/* Agent Workflow Timeline */}
      {workflowSteps.length > 0 && (
        <div className="bg-white rounded-lg border-2 border-gray-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-900 uppercase flex items-center">
              <Zap className="w-4 h-4 mr-2 text-blue-600" />
              Agent Activity Timeline
            </h3>
            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">
              {workflowSteps.length} actions
            </span>
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto custom-scrollbar">
            {workflowSteps.slice().reverse().map((step, idx) => {
              const Icon = step.icon;
              return (
                <div
                  key={idx}
                  className="flex items-start space-x-3 p-3 rounded-lg hover:bg-gray-50 transition-colors border border-transparent hover:border-gray-200"
                >
                  <div className="flex-shrink-0 mt-0.5">
                    <Icon className={`w-4 h-4 ${step.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900 font-medium leading-snug">
                      {step.content}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {new Date(step.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Current Tool Execution Details */}
      {state.status === 'executing_tool' && (
        <div className="bg-purple-50 border-2 border-purple-200 rounded-lg p-4 shadow-sm">
          <div className="flex items-start space-x-3">
            <Loader2 className="w-5 h-5 text-purple-600 animate-spin flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-purple-900 mb-1">🔧 MCP Tool in Progress</p>
              <p className="text-sm text-purple-700">
                The agent is using the <span className="font-mono bg-purple-100 px-2 py-0.5 rounded text-xs">
                  {state.currentStep.replace('executing_', '')}
                </span> tool to generate content. This typically takes 10-30 seconds.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Awaiting User Feedback */}
      {state.status === 'awaiting_user' && (
        <div className="bg-yellow-50 border-2 border-yellow-200 rounded-lg p-4 shadow-sm animate-pulse">
          <div className="flex items-start space-x-3">
            <MessageSquare className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-yellow-900 mb-1">👋 Your Input Needed</p>
              <p className="text-sm text-yellow-700">
                The agent has generated a section and needs your approval. Review the section below and approve or request regeneration.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Statistics Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white border border-gray-200 rounded-lg p-3 text-center shadow-sm">
          <p className="text-2xl font-bold text-blue-600">
            {(state.conversationHistory || []).filter(m => m.functionCall).length}
          </p>
          <p className="text-xs text-gray-600 uppercase font-medium">MCP Calls</p>
        </div>
        {!isLiteratureReview && (
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center shadow-sm">
            <p className="text-2xl font-bold text-green-600">
              {(state.generatedSections || []).filter(s => s.status === 'approved').length}
            </p>
            <p className="text-xs text-gray-600 uppercase font-medium">Approved</p>
          </div>
        )}
        {isLiteratureReview && (
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center shadow-sm">
            <p className="text-2xl font-bold text-purple-600">
              {realPaperCount !== undefined ? realPaperCount : ((state as any).papersRetrieved || 0)}
            </p>
            <p className="text-xs text-gray-600 uppercase font-medium">Papers</p>
          </div>
        )}
        {isLiteratureReview && (
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center shadow-sm">
            <p className="text-2xl font-bold text-orange-600">
              {(state as any).iterationCount || 0}
            </p>
            <p className="text-xs text-gray-600 uppercase font-medium">Iterations</p>
          </div>
        )}
        {!isLiteratureReview && (
          <div className="bg-white border border-gray-200 rounded-lg p-3 text-center shadow-sm">
            <p className="text-2xl font-bold text-purple-600">
              {(state.conversationHistory || []).length}
            </p>
            <p className="text-xs text-gray-600 uppercase font-medium">Total Actions</p>
          </div>
        )}
      </div>

      {/* Agent Goal */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 rounded-lg p-4 shadow-sm">
        <p className="text-xs text-gray-600 uppercase font-medium mb-1.5 flex items-center">
          <Target className="w-3 h-3 mr-1" />
          Agent Goal
        </p>
        <p className="text-sm font-semibold text-gray-900 leading-relaxed">{state.goal}</p>
      </div>
    </div>
  );
}