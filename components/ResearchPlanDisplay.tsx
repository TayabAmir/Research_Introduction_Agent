import { Target } from 'lucide-react';
import { ResearchPlan } from '@/types';

interface ResearchPlanDisplayProps {
    plan: ResearchPlan;
}

export default function ResearchPlanDisplay({ plan }: ResearchPlanDisplayProps) {
    if (!plan) return null;

    return (
        <div className="bg-white rounded-lg shadow-md border-2 border-blue-200 p-6">
            <div className="flex items-center mb-4">
                <div className="p-2 bg-blue-100 rounded-lg mr-3">
                    <Target className="w-6 h-6 text-blue-600" />
                </div>
                <h3 className="text-xl font-bold text-gray-900">Research Plan</h3>
            </div>

            <div className="space-y-4">
                <div>
                    <p className="text-sm font-semibold text-gray-700 mb-2">Key Research Questions ({plan.keyQuestions.length}):</p>
                    <ul className="text-sm text-gray-600 space-y-2 bg-gray-50 p-4 rounded-lg border border-gray-100">
                        {plan.keyQuestions.map((q, i) => (
                            <li key={i} className="flex items-start">
                                <span className="mr-2 text-blue-500 font-bold">•</span>
                                <span>{q}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                    <div>
                        <p className="text-sm font-semibold text-gray-700 mb-2">Focus Areas:</p>
                        <div className="flex flex-wrap gap-2">
                            {plan.focusAreas.map((area, i) => (
                                <span key={i} className="text-xs bg-blue-100 text-blue-800 px-3 py-1 rounded-full border border-blue-200">
                                    {area}
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-end justify-end">
                        <div className="text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded border border-gray-200">
                            <span className="font-semibold">Target:</span> {plan.expectedPaperCount} papers | <span className="font-semibold">Depth:</span> {plan.researchDepth}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
