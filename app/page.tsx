'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { InputForm } from '@/components/shared';
import { UserInput } from '@/types';
import { Sparkles, Zap, Brain, Target } from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (userInput: UserInput) => {
    setIsLoading(true);
    setError('');

    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          userInput,
        }),
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to start agent');
      }

      // Navigate to generation page with session ID
      router.push(`/generate?session=${data.sessionId}`);
    } catch (err: any) {
      console.error('Error starting agent:', err);
      setError(err.message || 'Failed to start generation');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <header className="border-b bg-white/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Research Intro Agent</h1>
              <p className="text-sm text-gray-600">Powered by Agentic AI & MCP</p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-12">
        {/* Hero Section */}
        <div className="text-center mb-12">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Generate Research Introductions
            <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600">
              with Autonomous AI
            </span>
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            An agentic AI system that autonomously generates complete research paper introductions using intelligent tool orchestration
          </p>
        </div>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-6 mb-12 max-w-4xl mx-auto">
          <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <Brain className="w-6 h-6 text-blue-600" />
            </div>
            <h3 className="font-semibold text-gray-900 mb-2">Autonomous Agent</h3>
            <p className="text-sm text-gray-600">
              AI agent makes intelligent decisions about which tools to use and when
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200">
            <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center mb-4">
              <Zap className="w-6 h-6 text-purple-600" />
            </div>
            <h3 className="font-semibold text-gray-900 mb-2">MCP Tools</h3>
            <p className="text-sm text-gray-600">
              10 specialized tools exposed via Model Context Protocol for content generation
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow-sm border border-gray-200">
            <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center mb-4">
              <Target className="w-6 h-6 text-green-600" />
            </div>
            <h3 className="font-semibold text-gray-900 mb-2">Quality Validation</h3>
            <p className="text-sm text-gray-600">
              Automatic quality checks and user feedback loops for perfect results
            </p>
          </div>
        </div>

        {/* Input Form */}
        <div className="mb-8">
          <InputForm onSubmit={handleSubmit} isLoading={isLoading} />
        </div>



        {/* Error Display */}
        {error && (
          <div className="max-w-2xl mx-auto p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
            <p className="font-medium">Error:</p>
            <p>{error}</p>
          </div>
        )}

        {/* How It Works */}
        <div className="max-w-4xl mx-auto mt-16">
          <h3 className="text-2xl font-bold text-gray-900 mb-6 text-center">How It Works</h3>
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
            <div className="space-y-4">
              <div className="flex items-start">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold mr-4">
                  1
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900">Agent Initialization</h4>
                  <p className="text-gray-600">Agent receives your research topic and academic level</p>
                </div>
              </div>
              <div className="flex items-start">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold mr-4">
                  2
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900">Autonomous Tool Selection</h4>
                  <p className="text-gray-600">Agent autonomously decides which MCP tools to use via function calling</p>
                </div>
              </div>
              <div className="flex items-start">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold mr-4">
                  3
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900">Progressive Generation</h4>
                  <p className="text-gray-600">Each section is generated, validated, and presented for your approval</p>
                </div>
              </div>
              <div className="flex items-start">
                <div className="flex-shrink-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold mr-4">
                  4
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900">User Feedback Loop</h4>
                  <p className="text-gray-600">Approve sections or request regeneration with specific improvements</p>
                </div>
              </div>
              <div className="flex items-start">
                <div className="flex-shrink-0 w-8 h-8 bg-green-600 text-white rounded-full flex items-center justify-center font-bold mr-4">
                  5
                </div>
                <div>
                  <h4 className="font-semibold text-gray-900">Document Export</h4>
                  <p className="text-gray-600">Complete introduction exported as .docx for your research paper</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tech Stack */}
        <div className="max-w-4xl mx-auto mt-12 text-center">
          <p className="text-sm text-gray-500">
            Built with Next.js • OpenRouter • MCP • TypeScript • Tailwind CSS
          </p>
        </div>
      </main>
    </div>
  );
}