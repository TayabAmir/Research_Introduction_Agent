'use client';

/**
 * INTERVIEW: Partial output UI
 * ----------------------------
 * While Gemini is still generating, we don't wait for the full JSON section.
 * Each SSE `token` event appends into `content`, and this component re-renders
 * so the user sees text grow live (with a blinking caret).
 *
 * Before the first token arrives we show a meaningful loading state
 * (what section, what the model is doing) instead of a blank wait.
 */

import { forwardRef, useEffect, useRef } from 'react';
import { Loader2, Sparkles, BookOpen, Lightbulb, AlertCircle, Workflow, Library, Puzzle, Search, RefreshCw } from 'lucide-react';

/** Map internal MCP tool names to human labels for the panel header. */
const TOOL_LABELS: Record<string, string> = {
  generate_domain_facts: 'Domain Context',
  generate_motivation: 'Motivation',
  generate_problem_statement: 'Problem Statement',
  create_block_diagram: 'Block Diagram',
  survey_literature: 'Literature Survey',
  propose_solution: 'Proposed Solution',
  regenerate_with_improvements: 'Regenerating section',
  research_existing_papers: 'Researching papers',
  next: 'Next section',
};

/** Friendly copy shown before the first streamed token arrives. */
const TOOL_WAITING: Record<
  string,
  { title: string; description: string; steps: string[] }
> = {
  generate_domain_facts: {
    title: 'Writing domain context',
    description:
      'The model is drafting an overview of your research field — key facts, terms, and related areas.',
    steps: [
      'Gathering domain overview',
      'Listing key facts and terms',
      'Mapping related research fields',
    ],
  },
  generate_motivation: {
    title: 'Writing motivation',
    description:
      'Building why this problem matters — background, real-world impact, and current gaps.',
    steps: [
      'Framing the problem background',
      'Explaining why it matters',
      'Identifying current gaps',
    ],
  },
  generate_problem_statement: {
    title: 'Writing problem statement',
    description:
      'Turning your topic into a clear problem: main question, sub-problems, scope, and objectives.',
    steps: [
      'Defining the main problem',
      'Breaking out sub-problems',
      'Setting scope and objectives',
    ],
  },
  create_block_diagram: {
    title: 'Designing system diagram',
    description:
      'Sketching how the system fits together — components, data flow, and a Mermaid diagram.',
    steps: [
      'Identifying system components',
      'Mapping data flow',
      'Generating diagram markup',
    ],
  },
  survey_literature: {
    title: 'Writing literature survey',
    description:
      'Summarizing existing approaches, their limits, and where your work can contribute.',
    steps: [
      'Reviewing existing approaches',
      'Noting limitations',
      'Highlighting research gaps',
    ],
  },
  propose_solution: {
    title: 'Proposing a solution',
    description:
      'Outlining an approach, methodology, key features, and expected outcomes for your intro.',
    steps: [
      'Drafting the approach',
      'Describing methodology',
      'Listing features and outcomes',
    ],
  },
  regenerate_with_improvements: {
    title: 'Improving this section',
    description:
      'Rewriting the section using your feedback while keeping the same structure.',
    steps: [
      'Reading your feedback',
      'Revising the draft',
      'Preparing the updated section',
    ],
  },
  research_existing_papers: {
    title: 'Researching papers',
    description:
      'Looking up related work so later sections have stronger academic context.',
    steps: [
      'Searching related topics',
      'Collecting useful references',
      'Summarizing findings',
    ],
  },
  next: {
    title: 'Preparing the next section',
    description:
      'The agent is choosing the next tool and starting generation. Live text will appear here shortly.',
    steps: [
      'Planning the next step',
      'Calling the generation tool',
      'Waiting for the model stream',
    ],
  },
};

const TOOL_ICONS: Record<string, typeof BookOpen> = {
  generate_domain_facts: BookOpen,
  generate_motivation: Lightbulb,
  generate_problem_statement: AlertCircle,
  create_block_diagram: Workflow,
  survey_literature: Library,
  propose_solution: Puzzle,
  regenerate_with_improvements: RefreshCw,
  research_existing_papers: Search,
  next: Sparkles,
};

interface StreamingDraftProps {
  toolName?: string;
  content: string;
  isStreaming: boolean;
}

const StreamingDraft = forwardRef<HTMLDivElement, StreamingDraftProps>(
  function StreamingDraft({ toolName, content, isStreaming }, ref) {
    const preRef = useRef<HTMLPreElement>(null);
    const key = toolName && TOOL_WAITING[toolName] ? toolName : 'next';
    const waiting = TOOL_WAITING[key];
    const Icon = TOOL_ICONS[key] || Sparkles;

    // Keep the newest tokens visible as the draft grows
    useEffect(() => {
      if (!isStreaming && !content) return;
      preRef.current?.scrollTo({
        top: preRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }, [content, isStreaming]);

    // Hidden when idle — nothing to show
    if (!isStreaming && !content) return null;

    const label = toolName
      ? TOOL_LABELS[toolName] || toolName.replace(/_/g, ' ')
      : 'Generating';

    const showWaiting = isStreaming && !content;

    return (
      <div
        ref={ref}
        className="bg-white rounded-lg shadow-lg border-2 border-blue-400 overflow-hidden scroll-mt-24"
      >
        <div className="flex items-center justify-between px-4 py-3 bg-blue-50 border-b border-blue-200">
          <div className="flex items-center gap-2 text-blue-900 font-semibold">
            {isStreaming ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{isStreaming ? `Streaming: ${label}` : `Draft: ${label}`}</span>
          </div>
          {isStreaming && (
            <span className="text-xs text-blue-600 font-medium animate-pulse">
              {showWaiting ? 'connecting to model…' : 'live tokens'}
            </span>
          )}
        </div>

        {showWaiting ? (
          // Meaningful loading state before Time-to-First-Token
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-blue-100 p-2 text-blue-700">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">{waiting.title}</p>
                <p className="text-sm text-gray-600 mt-1 leading-relaxed">
                  {waiting.description}
                </p>
              </div>
            </div>

            <ul className="space-y-2 pl-1">
              {waiting.steps.map((step, index) => (
                <li
                  key={step}
                  className="flex items-center gap-2 text-sm text-gray-700"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      index === 0
                        ? 'bg-blue-500 animate-pulse'
                        : 'bg-gray-300'
                    }`}
                  />
                  <span className={index === 0 ? 'text-blue-800 font-medium' : ''}>
                    {step}
                    {index === 0 ? '…' : ''}
                  </span>
                </li>
              ))}
            </ul>

            <p className="text-xs text-gray-500 border-t border-gray-100 pt-3">
              Tokens will appear below as soon as the model starts responding.
              You can click <span className="font-medium">Stop Generating</span> anytime.
            </p>
          </div>
        ) : (
          <pre
            ref={preRef}
            className="p-4 text-sm text-gray-800 whitespace-pre-wrap font-mono max-h-96 overflow-y-auto leading-relaxed"
          >
            {content}
            {isStreaming && (
              <span className="inline-block w-2 h-4 ml-0.5 bg-blue-500 animate-pulse align-middle" />
            )}
          </pre>
        )}
      </div>
    );
  }
);

export default StreamingDraft;
