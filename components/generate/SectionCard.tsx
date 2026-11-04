// components/generate/SectionCard.tsx - FIXED: Handles all content formats safely with markdown support

'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Section } from '@/types';
import { CheckCircle, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';

// Dynamically import MermaidDiagram to avoid SSR issues
const MermaidDiagram = dynamic(() => import('@/components/shared/MermaidDiagram'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center p-8 bg-gray-50 rounded-lg border border-gray-200">
      <div className="flex items-center space-x-3">
        <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <span className="text-gray-600">Loading diagram renderer...</span>
      </div>
    </div>
  ),
});

interface SectionCardProps {
  section: Section;
  onApprove: (sectionId: string) => void;
  onRegenerate: (sectionId: string, feedback: string) => void;
  isLocked?: boolean;
}

/**
 * Clean text by removing unwanted JSON-like formatting (square brackets and quotes)
 * and render markdown bold (**text**) as HTML
 */
function cleanAndRenderText(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }

  // Remove leading/trailing square brackets and quotes if they wrap the entire content
  let cleaned = text.trim();
  
  // Check if the entire text is wrapped in square brackets and quotes like ["text"] or ['text']
  // Using [\s\S] instead of . with 's' flag for compatibility
  const jsonArrayMatch = cleaned.match(/^\[["']([\s\S]+)["']\]$/);
  if (jsonArrayMatch) {
    cleaned = jsonArrayMatch[1];
  }
  
  // Check if wrapped in just quotes
  const quoteMatch = cleaned.match(/^["']([\s\S]+)["']$/);
  if (quoteMatch) {
    cleaned = quoteMatch[1];
  }
  
  // Remove markdown blockquote syntax ("> " or ">" at the start of lines)
  // This handles both single-line and multi-line blockquotes
  // Match "> " or ">" at the start of a line (with or without space)
  cleaned = cleaned.replace(/^>\s*/gm, '');
  
  // Render markdown bold (**text**) to HTML
  cleaned = cleaned.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  
  return cleaned;
}

/**
 * Strip leading numbers and periods from text (e.g., "1. Text" -> "Text")
 * Useful for ordered lists where the browser already provides numbering
 */
function stripLeadingNumber(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }
  // Remove leading number followed by period and optional space (e.g., "1. ", "2.  ", "10. ")
  return text.replace(/^\d+\.\s*/, '').trim();
}

/**
 * Render text with markdown support
 */
function renderTextWithMarkdown(text: string): React.ReactElement {
  const cleaned = cleanAndRenderText(text);
  return <span dangerouslySetInnerHTML={{ __html: cleaned }} />;
}

/**
 * Render text with markdown support and strip leading numbers (for ordered lists)
 */
function renderTextWithMarkdownNoNumber(text: string): React.ReactElement {
  const stripped = stripLeadingNumber(text);
  const cleaned = cleanAndRenderText(stripped);
  return <span dangerouslySetInnerHTML={{ __html: cleaned }} />;
}

/**
 * Convert camelCase or other formats to proper readable title
 * e.g., "populationIn2023" → "Population In 2023"
 *       "waysToReducePopulation" → "Ways To Reduce Population"
 *       "2020-2024 ICPC winners" → "2020-2024 ICPC Winners" (stays mostly as-is)
 */
function formatFieldNameAsTitle(fieldName: string): string {
  // If it already has spaces, just capitalize first letter of each word
  if (fieldName.includes(' ')) {
    return fieldName
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
  
  // Handle camelCase: insert space before capital letters and numbers
  // e.g., "populationIn2023" → "population In 2023"
  const withSpaces = fieldName
    .replace(/([a-z])([A-Z])/g, '$1 $2')  // camelCase to spaces
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')   // letter followed by number
    .replace(/(\d)([a-zA-Z])/g, '$1 $2');  // number followed by letter
  
  // Capitalize first letter of each word
  return withSpaces
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Render any extra/custom fields that aren't part of the standard structure
 * This allows users to add custom fields via regeneration feedback
 */
function renderExtraFields(data: any, knownFields: string[]): React.ReactElement | null {
  const extraFields = Object.keys(data).filter(key => !knownFields.includes(key));
  
  if (extraFields.length === 0) return null;
  
  return (
    <>
      {extraFields.map((fieldName, index) => {
        const value = data[fieldName];
        
        // Format the field name as a proper readable title
        const displayName = formatFieldNameAsTitle(fieldName);
        
        return (
          <div key={index}>
            <h4 className="font-semibold text-gray-700 mb-2">{displayName}</h4>
            {Array.isArray(value) ? (
              <ul className="list-disc list-inside space-y-1 text-gray-600">
                {value.map((item: any, i: number) => (
                  <li key={i} className="whitespace-pre-wrap leading-relaxed">
                    {typeof item === 'string' 
                      ? renderTextWithMarkdown(item) 
                      : renderTextWithMarkdown(JSON.stringify(item))}
                  </li>
                ))}
              </ul>
            ) : typeof value === 'string' ? (
              <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                {renderTextWithMarkdown(value)}
              </p>
            ) : (
              <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                {renderTextWithMarkdown(JSON.stringify(value, null, 2))}
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}

export default function SectionCard({ section, onApprove, onRegenerate, isLocked = false }: SectionCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);

  const handleApprove = () => {
    onApprove(section.id);
  };

  const handleRegenerate = () => {
    if (feedback.trim()) {
      onRegenerate(section.id, feedback);
      setFeedback('');
      setShowFeedback(false);
    }
  };

  const renderContent = () => {
    try {
      // 🔧 FIX: Handle both string and object content
      let data;

      if (typeof section.content === 'string') {
        // Try to parse if it's a JSON string
        try {
          data = JSON.parse(section.content);
        } catch {
          // If parsing fails, treat it as plain text
          return (
            <div className="p-4 bg-gray-50 rounded">
              <p className="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed">
                {renderTextWithMarkdown(section.content)}
              </p>
            </div>
          );
        }
      } else {
        // Already an object
        data = section.content;
      }

      // 🔧 FIX: Additional safety check
      if (!data || typeof data !== 'object') {
        const contentStr = typeof section.content === 'string' 
          ? section.content 
          : JSON.stringify(section.content, null, 2);
        return (
          <div className="p-4 bg-gray-50 rounded">
            <p className="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed">
              {renderTextWithMarkdown(contentStr)}
            </p>
          </div>
        );
      }

      switch (section.type) {
        case 'domain_context':
          return (
            <div className="space-y-4">
              {data.overview && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Overview</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.overview === 'string' 
                      ? renderTextWithMarkdown(data.overview) 
                      : renderTextWithMarkdown(JSON.stringify(data.overview))}
                  </p>
                </div>
              )}
              {data.keyFacts && Array.isArray(data.keyFacts) && data.keyFacts.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Key Facts</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    {data.keyFacts.map((fact: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof fact === 'string' 
                          ? renderTextWithMarkdown(fact) 
                          : renderTextWithMarkdown(JSON.stringify(fact))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.keyTerms && Array.isArray(data.keyTerms) && data.keyTerms.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Key Terms</h4>
                  <div className="flex flex-wrap gap-2">
                    {data.keyTerms.map((term: any, i: number) => (
                      <span key={i} className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm">
                        {typeof term === 'string' ? term : JSON.stringify(term)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {data.relevantFields && Array.isArray(data.relevantFields) && data.relevantFields.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Relevant Fields</h4>
                  <p className="text-gray-600">
                    {data.relevantFields.map((field: any) =>
                      typeof field === 'string' ? field : JSON.stringify(field)
                    ).join(', ')}
                  </p>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['overview', 'keyFacts', 'keyTerms', 'relevantFields'])}
            </div>
          );

        case 'motivation':
          return (
            <div className="space-y-4">
              {data.problemBackground && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Problem Background</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.problemBackground === 'string' 
                      ? renderTextWithMarkdown(data.problemBackground) 
                      : renderTextWithMarkdown(JSON.stringify(data.problemBackground))}
                  </p>
                </div>
              )}
              {data.whyItMatters && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Why It Matters</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.whyItMatters === 'string' 
                      ? renderTextWithMarkdown(data.whyItMatters) 
                      : renderTextWithMarkdown(JSON.stringify(data.whyItMatters))}
                  </p>
                </div>
              )}
              {data.currentGaps && Array.isArray(data.currentGaps) && data.currentGaps.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Current Gaps</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    {data.currentGaps.map((gap: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof gap === 'string' 
                          ? renderTextWithMarkdown(gap) 
                          : renderTextWithMarkdown(JSON.stringify(gap))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['problemBackground', 'whyItMatters', 'currentGaps'])}
            </div>
          );

        case 'problem_statement':
          return (
            <div className="space-y-4">
              {data.mainProblem && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Main Problem</h4>
                  <blockquote className="border-l-4 border-blue-500 pl-4 italic text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.mainProblem === 'string' 
                      ? renderTextWithMarkdown(data.mainProblem) 
                      : renderTextWithMarkdown(JSON.stringify(data.mainProblem))}
                  </blockquote>
                </div>
              )}
              {data.subProblems && Array.isArray(data.subProblems) && data.subProblems.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Sub-Problems</h4>
                  <ol className="list-decimal list-inside space-y-1 text-gray-600">
                    {data.subProblems.map((prob: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof prob === 'string' 
                          ? renderTextWithMarkdownNoNumber(prob) 
                          : renderTextWithMarkdownNoNumber(JSON.stringify(prob))}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {data.scope && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Scope</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.scope === 'string' 
                      ? renderTextWithMarkdown(data.scope) 
                      : renderTextWithMarkdown(JSON.stringify(data.scope))}
                  </p>
                </div>
              )}
              {data.objectives && Array.isArray(data.objectives) && data.objectives.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Objectives</h4>
                  <ol className="list-decimal list-inside space-y-1 text-gray-600">
                    {data.objectives.map((obj: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof obj === 'string' 
                          ? renderTextWithMarkdownNoNumber(obj) 
                          : renderTextWithMarkdownNoNumber(JSON.stringify(obj))}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['mainProblem', 'subProblems', 'scope', 'objectives'])}
            </div>
          );

        case 'block_diagram':
          return (
            <div className="space-y-6">
              {data.description && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Description</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.description === 'string' 
                      ? renderTextWithMarkdown(data.description) 
                      : renderTextWithMarkdown(JSON.stringify(data.description))}
                  </p>
                </div>
              )}
              
              {/* Visual Block Diagram using Mermaid */}
              {data.mermaidCode && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-3">System Architecture Diagram</h4>
                  <MermaidDiagram 
                    chart={data.mermaidCode} 
                    className="shadow-sm"
                  />
                </div>
              )}
              
              {data.components && Array.isArray(data.components) && data.components.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Components</h4>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Name</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                          <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Description</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {data.components.map((comp: any, i: number) => (
                          <tr key={i}>
                            <td className="px-4 py-2 text-sm text-gray-900">{comp?.name || 'N/A'}</td>
                            <td className="px-4 py-2 text-sm text-gray-600">{comp?.type || 'N/A'}</td>
                            <td className="px-4 py-2 text-sm text-gray-600">{comp?.description || 'N/A'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['description', 'mermaidCode', 'components', 'dataFlow'])}
            </div>
          );

        case 'literature_survey':
        case 'literature_review':
          return (
            <div className="space-y-6">
              {/* Introduction */}
              {data.introduction && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Introduction</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {renderTextWithMarkdown(data.introduction)}
                  </p>
                </div>
              )}

              {/* Themes */}
              {data.themes && Array.isArray(data.themes) && data.themes.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-3">Key Themes</h4>
                  <div className="space-y-4">
                    {data.themes.map((theme: any, i: number) => (
                      <div key={i} className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                        <h5 className="font-bold text-gray-800 text-base">{theme.name}</h5>
                        <p className="text-sm text-gray-600 mt-1 mb-3 leading-relaxed whitespace-pre-wrap">
                          {typeof theme.description === 'string' 
                            ? renderTextWithMarkdown(theme.description) 
                            : theme.description}
                        </p>
                        {theme.papers && Array.isArray(theme.papers) && theme.papers.length > 0 && (
                          <div className="bg-white p-3 rounded border border-gray-200">
                            <p className="text-xs font-semibold text-gray-500 mb-1 uppercase tracking-wider">Cited Papers</p>
                            <ul className="text-sm text-gray-600 space-y-1">
                              {theme.papers.map((p: string, j: number) => (
                                <li key={j} className="flex items-start">
                                  <span className="mr-2 text-purple-500">•</span>
                                  <span>{p}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Gaps (New Schema) */}
              {data.gaps && Array.isArray(data.gaps) && data.gaps.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Research Gaps</h4>
                  <ul className="list-disc list-inside space-y-2 text-gray-600 bg-orange-50 p-4 rounded-lg border border-orange-100">
                    {data.gaps.map((gap: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof gap === 'string' 
                          ? renderTextWithMarkdown(gap) 
                          : renderTextWithMarkdown(JSON.stringify(gap))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Future Directions */}
              {data.futureDirections && Array.isArray(data.futureDirections) && data.futureDirections.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Future Directions</h4>
                  <ul className="list-disc list-inside space-y-2 text-gray-600 bg-blue-50 p-4 rounded-lg border border-blue-100">
                    {data.futureDirections.map((dir: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof dir === 'string' 
                          ? renderTextWithMarkdown(dir) 
                          : renderTextWithMarkdown(JSON.stringify(dir))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Conclusion */}
              {data.conclusion && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Conclusion</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {renderTextWithMarkdown(data.conclusion)}
                  </p>
                </div>
              )}

              {/* References */}
              {data.references && Array.isArray(data.references) && data.references.length > 0 && (
                <div className="border-t pt-4 mt-6">
                  <h4 className="font-semibold text-gray-700 mb-3">References</h4>
                  <div className="grid grid-cols-1 gap-2 text-sm text-gray-500">
                    {data.references.map((ref: any, i: number) => (
                      <div key={i} className="pl-4 border-l-2 border-gray-200">
                        <span className="font-medium text-gray-700">{ref.title}</span>
                        {ref.authors && <span> - {ref.authors}</span>}
                        {ref.year && <span> ({ref.year})</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Legacy Support (Existing Approaches) */}
              {data.existingApproaches && Array.isArray(data.existingApproaches) && data.existingApproaches.length > 0 && !data.themes && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Existing Approaches</h4>
                  {data.existingApproaches.map((paper: any, i: number) => (
                    <div key={i} className="mb-4 p-3 bg-gray-50 rounded">
                      <p className="font-medium text-gray-900">
                        {typeof paper?.title === 'string' ? paper.title : paper?.title ? JSON.stringify(paper.title) : 'Untitled'}
                      </p>
                      <p className="text-sm text-gray-600 italic">
                        {typeof paper?.authors === 'string' ? paper.authors : paper?.authors ? JSON.stringify(paper.authors) : 'Unknown'}
                        {' '}({paper?.year || 'N/A'})
                      </p>
                      {paper?.methodology && (
                        <p className="text-sm text-gray-600 mt-2 whitespace-pre-wrap leading-relaxed">
                          <strong>Methodology:</strong>{' '}
                          {typeof paper.methodology === 'string' 
                            ? renderTextWithMarkdown(paper.methodology) 
                            : JSON.stringify(paper.methodology)}
                        </p>
                      )}
                      {paper?.limitations && (
                        <p className="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed">
                          <strong>Limitations:</strong>{' '}
                          {typeof paper.limitations === 'string' 
                            ? renderTextWithMarkdown(paper.limitations) 
                            : JSON.stringify(paper.limitations)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {/* Legacy Support (Research Gaps - Old Schema) */}
              {data.researchGaps && Array.isArray(data.researchGaps) && data.researchGaps.length > 0 && !data.gaps && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Research Gaps</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    {data.researchGaps.map((gap: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof gap === 'string' 
                          ? renderTextWithMarkdown(gap) 
                          : renderTextWithMarkdown(JSON.stringify(gap))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* Legacy Support (Summary) */}
              {data.summary && !data.conclusion && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Summary</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.summary === 'string' 
                      ? renderTextWithMarkdown(data.summary) 
                      : renderTextWithMarkdown(JSON.stringify(data.summary))}
                  </p>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['introduction', 'themes', 'gaps', 'futureDirections', 'conclusion', 'references', 'existingApproaches', 'researchGaps', 'summary'])}
            </div>
          );

        case 'proposed_solution':
          return (
            <div className="space-y-4">
              {data.description && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Description</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.description === 'string' 
                      ? renderTextWithMarkdown(data.description) 
                      : renderTextWithMarkdown(JSON.stringify(data.description))}
                  </p>
                </div>
              )}
              {data.approach && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Approach</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.approach === 'string' 
                      ? renderTextWithMarkdown(data.approach) 
                      : renderTextWithMarkdown(JSON.stringify(data.approach))}
                  </p>
                </div>
              )}
              {data.methodology && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Methodology</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.methodology === 'string' 
                      ? renderTextWithMarkdown(data.methodology) 
                      : renderTextWithMarkdown(JSON.stringify(data.methodology))}
                  </p>
                </div>
              )}
              {data.coreInnovation && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Core Innovation</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.coreInnovation === 'string' 
                      ? renderTextWithMarkdown(data.coreInnovation) 
                      : renderTextWithMarkdown(JSON.stringify(data.coreInnovation))}
                  </p>
                </div>
              )}
              {data.gapAddressing && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Gap Addressing</h4>
                  <p className="text-gray-600 whitespace-pre-wrap leading-relaxed">
                    {typeof data.gapAddressing === 'string' 
                      ? renderTextWithMarkdown(data.gapAddressing) 
                      : renderTextWithMarkdown(JSON.stringify(data.gapAddressing))}
                  </p>
                </div>
              )}
              {data.keyFeatures && Array.isArray(data.keyFeatures) && data.keyFeatures.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Key Features</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    {data.keyFeatures.map((feature: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof feature === 'string' 
                          ? renderTextWithMarkdown(feature) 
                          : renderTextWithMarkdown(JSON.stringify(feature))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.advantages && Array.isArray(data.advantages) && data.advantages.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Advantages</h4>
                  <ul className="space-y-1 text-gray-600">
                    {data.advantages.map((adv: any, i: number) => (
                      <li key={i} className="flex items-start">
                        <CheckCircle className="w-4 h-4 text-green-600 mr-2 mt-0.5 flex-shrink-0" />
                        <span className="whitespace-pre-wrap leading-relaxed">
                          {typeof adv === 'string' 
                            ? renderTextWithMarkdown(adv) 
                            : renderTextWithMarkdown(JSON.stringify(adv))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.expectedOutcomes && Array.isArray(data.expectedOutcomes) && data.expectedOutcomes.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-700 mb-2">Expected Outcomes</h4>
                  <ol className="list-decimal list-inside space-y-1 text-gray-600">
                    {data.expectedOutcomes.map((outcome: any, i: number) => (
                      <li key={i} className="whitespace-pre-wrap leading-relaxed">
                        {typeof outcome === 'string' 
                          ? renderTextWithMarkdownNoNumber(outcome) 
                          : renderTextWithMarkdownNoNumber(JSON.stringify(outcome))}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {/* Render any extra/custom fields added by user feedback */}
              {renderExtraFields(data, ['description', 'approach', 'methodology', 'coreInnovation', 'gapAddressing', 'keyFeatures', 'advantages', 'expectedOutcomes'])}
            </div>
          );

        default:
          return (
            <div className="p-4 bg-gray-50 rounded">
              <p className="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                {renderTextWithMarkdown(JSON.stringify(data, null, 2))}
              </p>
            </div>
          );
      }
    } catch (error) {
      // If anything fails, show error with raw content
      console.error('SectionCard render error:', error);
      return (
        <div className="space-y-2">
          <div className="p-4 bg-yellow-50 border border-yellow-200 rounded">
            <p className="text-yellow-800 font-medium text-sm">
              ⚠️ Unable to parse section content
            </p>
            <p className="text-xs text-yellow-700 mt-1">
              Error: {error instanceof Error ? error.message : 'Unknown error'}
            </p>
          </div>
          <div className="p-4 bg-gray-50 rounded">
            <p className="text-xs text-gray-500 mb-2">Raw content:</p>
            <p className="text-sm text-gray-600 whitespace-pre-wrap overflow-x-auto max-h-96 leading-relaxed">
              {typeof section.content === 'string' 
                ? renderTextWithMarkdown(section.content) 
                : renderTextWithMarkdown(JSON.stringify(section.content, null, 2))}
            </p>
          </div>
        </div>
      );
    }
  };

  const getStatusBadge = () => {
    // Hide approved badge for specialized literature review as requested
    if (section.type === 'literature_review' && section.status === 'approved') {
      return null;
    }

    switch (section.status) {
      case 'approved':
        return <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-medium">✓ Approved</span>;
      case 'generating':
        return <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium">⚡ Generating...</span>;
      case 'validating':
        return <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-sm font-medium">🔍 Validating...</span>;
      case 'awaiting_feedback':
        return <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-sm font-medium">⏸ Awaiting Feedback</span>;
      case 'regenerating':
        return <span className="px-3 py-1 bg-orange-100 text-orange-700 rounded-full text-sm font-medium">🔄 Regenerating...</span>;
      default:
        return <span className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-sm font-medium">⏳ Pending</span>;
    }
  };

  return (
    <div className="border-2 border-gray-200 rounded-lg bg-white shadow-md hover:shadow-lg transition-shadow">
      <div
        className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 transition-colors"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center space-x-3">
          <h3 className="text-lg font-bold text-gray-900">{section.title}</h3>
          {getStatusBadge()}
        </div>
        <button className="text-gray-400 hover:text-gray-600 transition-colors">
          {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </button>
      </div>

      {isExpanded && (
        <div className="px-4 pb-4 space-y-4">
          <div className="border-t pt-4">
            {renderContent()}
          </div>

          {!isLocked && section.status !== 'approved' && (
            <div className="flex space-x-3 pt-4 border-t">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleApprove();
                }}
                className="flex-1 bg-green-600 text-white py-2.5 px-4 rounded-lg hover:bg-green-700 flex items-center justify-center transition-colors font-medium shadow-sm hover:shadow-md"
              >
                <CheckCircle className="w-4 h-4 mr-2" />
                Approve
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowFeedback(!showFeedback);
                }}
                className="flex-1 bg-amber-600 text-white py-2.5 px-4 rounded-lg hover:bg-amber-700 flex items-center justify-center transition-colors font-medium shadow-sm hover:shadow-md"
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Suggest Improvements
              </button>
            </div>
          )}

          {showFeedback && (
            <div className="space-y-3 pt-3 bg-amber-50 p-4 rounded-lg border border-amber-200 mt-2">
              <div className="flex items-center space-x-2 text-amber-800">
                <RefreshCw className="w-4 h-4" />
                <span className="font-semibold text-sm">What would you like to improve?</span>
              </div>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="e.g., Add more technical details, simplify the language, include specific examples, focus more on recent developments..."
                className="w-full px-3 py-2 border-2 border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition bg-white text-gray-800"
                rows={3}
                onClick={(e) => e.stopPropagation()}
              />
              <div className="flex space-x-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowFeedback(false);
                    setFeedback('');
                  }}
                  className="flex-1 bg-gray-200 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-300 transition-colors font-medium"
                >
                  Cancel
                </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleRegenerate();
                }}
                disabled={!feedback.trim()}
                  className="flex-1 bg-amber-600 text-white py-2 px-4 rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium shadow-sm hover:shadow-md flex items-center justify-center"
              >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Regenerate with Changes
              </button>
              </div>
            </div>
          )}

          {section.metadata && (
            <div className="text-xs text-gray-500 pt-3 border-t flex items-center justify-between flex-wrap gap-2">
              <span>Generated: {new Date(section.metadata.generatedAt).toLocaleString()}</span>
              <span>Regenerations: {section.metadata.regenerationCount || 0}</span>
              {section.metadata.validationScore && (
                <span>Quality: {section.metadata.validationScore}/100</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
