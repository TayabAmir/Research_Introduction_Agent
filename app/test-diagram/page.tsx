'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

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

// Sample Mermaid diagrams to test
const sampleDiagrams = {
  resourceManagement: `flowchart TD
    subgraph Input["📥 Data Input Layer"]
        A[Sensor Data Collection]
        B[External APIs]
        C[User Input]
    end
    
    subgraph Processing["⚙️ Processing Layer"]
        D[Data Preprocessing]
        E[ML Model Engine]
        F{Decision Engine}
    end
    
    subgraph Storage["💾 Storage"]
        G[(Database)]
        H[(Cache)]
    end
    
    subgraph Output["📤 Output Layer"]
        I[Dashboard]
        J[Alerts & Notifications]
        K[API Responses]
    end
    
    A --> D
    B --> D
    C --> D
    D --> G
    D --> E
    G --> E
    E --> F
    F -->|Optimize| I
    F -->|Alert| J
    F -->|Respond| K
    H --> E`,

  simpleFlow: `flowchart LR
    A[Start] --> B{Is it working?}
    B -->|Yes| C[Great!]
    B -->|No| D[Debug]
    D --> B
    C --> E[End]`,

  populationAnalysis: `flowchart TD
    A[Census Data Collection] --> B[Data Cleaning & Validation]
    B --> C[(Population Database)]
    C --> D[Statistical Analysis Module]
    D --> E{Growth Rate Analysis}
    E -->|High Growth| F[Resource Planning]
    E -->|Stable| G[Maintenance Mode]
    E -->|Decline| H[Policy Recommendations]
    F --> I[Report Generation]
    G --> I
    H --> I
    I --> J[Dashboard Visualization]
    
    subgraph ML Pipeline
        K[Feature Engineering]
        L[Prediction Model]
        M[Trend Forecasting]
    end
    
    C --> K
    K --> L
    L --> M
    M --> E`,

  ecommerce: `flowchart TB
    subgraph Frontend
        A[User Interface]
        B[Shopping Cart]
    end
    
    subgraph Backend
        C[API Gateway]
        D[Auth Service]
        E[Product Service]
        F[Order Service]
        G[Payment Service]
    end
    
    subgraph Data
        H[(Products DB)]
        I[(Orders DB)]
        J[(Users DB)]
    end
    
    A --> C
    B --> C
    C --> D
    C --> E
    C --> F
    C --> G
    D --> J
    E --> H
    F --> I
    G -->|Process| F`,
};

export default function TestDiagramPage() {
  const [selectedDiagram, setSelectedDiagram] = useState<keyof typeof sampleDiagrams>('resourceManagement');
  const [customCode, setCustomCode] = useState('');
  const [useCustom, setUseCustom] = useState(false);

  const currentChart = useCustom ? customCode : sampleDiagrams[selectedDiagram];

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-md sticky top-0 z-10 shadow-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center text-gray-600 hover:text-gray-900 transition-colors">
              <ArrowLeft className="w-5 h-5 mr-2" />
              Back to Home
            </Link>
            <h1 className="text-xl font-bold text-gray-900">🔬 Mermaid Diagram Test</h1>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          {/* Info Banner */}
          <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 mb-8">
            <h2 className="font-semibold text-indigo-900 mb-2">✨ Test Page for Block Diagram Rendering</h2>
            <p className="text-indigo-700 text-sm">
              This page lets you preview how Mermaid diagrams will look in your research paper's Block Diagram section.
              Select a sample diagram or write your own Mermaid code!
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-8">
            {/* Left: Controls */}
            <div className="space-y-6">
              {/* Sample Selector */}
              <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
                <h3 className="font-semibold text-gray-900 mb-4">📊 Sample Diagrams</h3>
                <div className="space-y-2">
                  {Object.keys(sampleDiagrams).map((key) => (
                    <button
                      key={key}
                      onClick={() => {
                        setSelectedDiagram(key as keyof typeof sampleDiagrams);
                        setUseCustom(false);
                      }}
                      className={`w-full text-left px-4 py-3 rounded-lg transition-all ${
                        !useCustom && selectedDiagram === key
                          ? 'bg-indigo-100 border-2 border-indigo-500 text-indigo-900'
                          : 'bg-gray-50 border-2 border-transparent hover:bg-gray-100 text-gray-700'
                      }`}
                    >
                      <span className="font-medium capitalize">
                        {key.replace(/([A-Z])/g, ' $1').trim()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Code Editor */}
              <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-gray-900">✏️ Custom Mermaid Code</h3>
                  <button
                    onClick={() => setUseCustom(!useCustom)}
                    className={`px-3 py-1 rounded-full text-sm font-medium transition-all ${
                      useCustom
                        ? 'bg-indigo-600 text-white'
                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                    }`}
                  >
                    {useCustom ? 'Active' : 'Use Custom'}
                  </button>
                </div>
                <textarea
                  value={customCode}
                  onChange={(e) => {
                    setCustomCode(e.target.value);
                    setUseCustom(true);
                  }}
                  placeholder={`flowchart TD
    A[Start] --> B[Process]
    B --> C[End]`}
                  className="w-full h-64 px-4 py-3 border-2 border-gray-200 rounded-lg font-mono text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                />
              </div>
            </div>

            {/* Right: Preview */}
            <div className="space-y-6">
              <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
                <h3 className="font-semibold text-gray-900 mb-4">🎨 Diagram Preview</h3>
                {currentChart ? (
                  <MermaidDiagram chart={currentChart} className="min-h-[300px]" />
                ) : (
                  <div className="flex items-center justify-center h-64 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
                    <p className="text-gray-500">Enter Mermaid code to see preview</p>
                  </div>
                )}
              </div>

              {/* Current Code Display */}
              <div className="bg-gray-900 rounded-lg shadow-md p-6">
                <h3 className="font-semibold text-gray-100 mb-3">📝 Current Mermaid Code</h3>
                <pre className="text-green-400 text-sm overflow-x-auto whitespace-pre-wrap font-mono">
                  {currentChart || 'No code'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

