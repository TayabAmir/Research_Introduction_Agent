'use client'
import { useState } from 'react';
import { Sparkles, Settings, RotateCw, Copy, Download, FileText, Loader2 } from 'lucide-react';

export default function ResearchIdeaGenerator() {
  const [ideaText, setIdeaText] = useState('');
  const [title, setTitle] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [useAdminKey, setUseAdminKey] = useState(true);
  const [userApiKey, setUserApiKey] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  
  const [sections, setSections] = useState({
    fact: '',
    domain: '',
    motivation: '',
    problemStatement: '',
    literatureSurvey: '',
    blockDiagram: '',
    proposedSolution: '',
    paperStructure: ''
  });

  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [error, setError] = useState<string>('');

  const sectionLabels = {
    fact: 'Fact',
    domain: 'Domain',
    motivation: 'Motivation',
    problemStatement: 'Problem Statement',
    literatureSurvey: 'Literature Survey',
    blockDiagram: 'Block Diagram',
    proposedSolution: 'Proposed Solution & Results',
    paperStructure: 'Paper Structure'
  };

  const generateAllSections = async () => {
    if (!ideaText.trim()) return;
    
    setIsGenerating(true);
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: ideaText,
          useAdminKey,
          userApiKey: useAdminKey ? undefined : userApiKey
        })
      });

      const data = await response.json();
      
      if (data.success) {
        setTitle(data.title);
        setSections(data.sections);
      }
    } catch (error) {
      console.error('Generation failed:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const regenerateSection = async (sectionName: string) => {
    setRegenerating(sectionName);
    try {
      const response = await fetch('/api/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: ideaText,
          section: sectionName,
          currentSections: sections,
          useAdminKey,
          userApiKey: useAdminKey ? undefined : userApiKey
        })
      });

      const data = await response.json();
      
      if (data.success) {
        setSections(prev => ({
          ...prev,
          [sectionName]: data.content
        }));
      }
    } catch (error) {
      console.error('Regeneration failed:', error);
    } finally {
      setRegenerating(null);
    }
  };

  const copySection = (content: string) => {
    navigator.clipboard.writeText(content);
  };

  const downloadAsWord = async () => {
    setIsDownloading(true);
    try {
      const response = await fetch('/api/download-word', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          idea: ideaText,
          sections
        })
      });

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.replace(/\s+/g, '_')}_research_idea.docx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Download failed:', error);
    } finally {
      setIsDownloading(false);
    }
  };

  const downloadAll = () => {
    const content = `
# ${title}

## Original Idea
${ideaText}

${Object.entries(sections).map(([key, value]) => `
## ${sectionLabels[key as keyof typeof sectionLabels]}
${value}
`).join('\n')}
    `.trim();

    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/\s+/g, '_')}_research_idea.md`;
    a.click();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Sparkles className="w-8 h-8 text-indigo-600" />
            <h1 className="text-2xl font-bold text-gray-900">Research Idea Generator</h1>
          </div>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 hover:bg-gray-100 rounded-lg transition"
          >
            <Settings className="w-6 h-6 text-gray-600" />
          </button>
        </div>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold mb-4">API Key Settings</h2>
            
            <div className="space-y-4">
              <label className="flex items-center gap-3">
                <input
                  type="radio"
                  checked={useAdminKey}
                  onChange={() => setUseAdminKey(true)}
                  className="w-4 h-4"
                />
                <span className="text-gray-700">Use Administrator Gemini API Key (Recommended)</span>
              </label>

              <label className="flex items-center gap-3">
                <input
                  type="radio"
                  checked={!useAdminKey}
                  onChange={() => setUseAdminKey(false)}
                  className="w-4 h-4"
                />
                <span className="text-gray-700">Use My Own Gemini API Key</span>
              </label>

              {!useAdminKey && (
                <input
                  type="password"
                  value={userApiKey}
                  onChange={(e) => setUserApiKey(e.target.value)}
                  placeholder="Enter your Gemini API key"
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Input Section */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Enter Your Idea</h2>
          <textarea
            value={ideaText}
            onChange={(e) => setIdeaText(e.target.value)}
            placeholder="Paste or type your research idea here... (e.g., I want to build a system that predicts traffic congestion using AI)"
            className="text-black  w-full h-40 px-4 py-3 border rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
          />
          
          <button
            onClick={generateAllSections}
            disabled={!ideaText.trim() || isGenerating}
            className="mt-4 px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium transition"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                Generate Research Idea
              </>
            )}
          </button>
        </div>

        {/* Title Display */}
        {title && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <h2 className="text-2xl font-bold text-indigo-900">{title}</h2>
          </div>
        )}

        {/* Download Buttons */}
        {title && (
          <div className="mb-6 flex justify-end gap-3">
            <button
              onClick={downloadAsWord}
              disabled={isDownloading}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2 transition font-medium"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <FileText className="w-5 h-5" />
                  Download Word
                </>
              )}
            </button>
            
            <button
              onClick={downloadAll}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2 transition font-medium"
            >
              <Download className="w-5 h-5" />
              Download Markdown
            </button>
          </div>
        )}

        {/* Sections Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Object.entries(sections).map(([key, value]) => (
            <div key={key} className="bg-white rounded-lg shadow-md p-6">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  {sectionLabels[key as keyof typeof sectionLabels]}
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => copySection(value)}
                    className="p-2 hover:bg-gray-100 rounded transition"
                    title="Copy"
                  >
                    <Copy className="w-4 h-4 text-gray-600" />
                  </button>
                  <button
                    onClick={() => regenerateSection(key)}
                    disabled={regenerating === key || !value}
                    className="p-2 hover:bg-gray-100 rounded transition disabled:opacity-50"
                    title="Regenerate"
                  >
                    {regenerating === key ? (
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                    ) : (
                      <RotateCw className="w-4 h-4 text-gray-600" />
                    )}
                  </button>
                </div>
              </div>
              
              <div className="prose prose-sm max-w-none">
                {value ? (
                  <p className="text-gray-700 whitespace-pre-wrap">{value}</p>
                ) : (
                  <p className="text-gray-400 italic">Generate sections to see content here</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}