'use client';

import { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';

interface MermaidDiagramProps {
  chart: string;
  className?: string;
}

// Track if mermaid has been initialized
let mermaidInitialized = false;

function initMermaid() {
  if (mermaidInitialized) return;
  
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'loose',
    flowchart: {
      useMaxWidth: true,
      htmlLabels: true,
      curve: 'basis',
      padding: 15,
    },
    themeVariables: {
      primaryColor: '#4F46E5',
      primaryTextColor: '#ffffff',
      primaryBorderColor: '#3730A3',
      lineColor: '#6366F1',
      secondaryColor: '#E0E7FF',
      tertiaryColor: '#F3F4F6',
      background: '#ffffff',
      mainBkg: '#EEF2FF',
      secondBkg: '#E0E7FF',
      border1: '#C7D2FE',
      border2: '#A5B4FC',
      arrowheadColor: '#4F46E5',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '14px',
      nodeBorder: '#4F46E5',
      clusterBkg: '#F5F3FF',
      clusterBorder: '#A78BFA',
      defaultLinkColor: '#6366F1',
      titleColor: '#1F2937',
      edgeLabelBackground: '#ffffff',
    },
  });
  
  mermaidInitialized = true;
}

export default function MermaidDiagram({ chart, className = '' }: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isMounted, setIsMounted] = useState(false);

  // Track when component is mounted
  useEffect(() => {
    setIsMounted(true);
    initMermaid();
    return () => setIsMounted(false);
  }, []);

  useEffect(() => {
    // Don't run until component is mounted
    if (!isMounted) return;
    
    const renderDiagram = async () => {
      if (!chart) {
        setIsLoading(false);
        setSvg('');
        return;
      }

      setIsLoading(true);
      setError('');

      try {
        // Clean up the chart string
        let cleanChart = chart.trim();
        
        // Remove markdown code block markers if present
        cleanChart = cleanChart.replace(/^```mermaid\s*/i, '').replace(/```\s*$/i, '').trim();
        cleanChart = cleanChart.replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();

        // Generate unique ID for this diagram
        const id = `mermaid-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        // Render the diagram
        const { svg: renderedSvg } = await mermaid.render(id, cleanChart);
        
        // Only update state if component is still mounted
        if (isMounted) {
          setSvg(renderedSvg);
        }
      } catch (err: any) {
        console.error('Mermaid rendering error:', err);
        if (isMounted) {
          setError(err.message || 'Failed to render diagram');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    renderDiagram();
  }, [chart, isMounted]);

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center p-8 bg-gray-50 rounded-lg border border-gray-200 ${className}`}>
        <div className="flex items-center space-x-3">
          <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-gray-600">Rendering diagram...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`p-4 bg-red-50 border border-red-200 rounded-lg ${className}`}>
        <p className="text-red-700 font-medium mb-2">⚠️ Failed to render diagram</p>
        <p className="text-red-600 text-sm">{error}</p>
        <details className="mt-3">
          <summary className="text-sm text-gray-600 cursor-pointer hover:text-gray-800">
            Show raw diagram code
          </summary>
          <pre className="mt-2 p-3 bg-gray-100 rounded text-xs overflow-x-auto whitespace-pre-wrap">
            {chart}
          </pre>
        </details>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className={`p-4 bg-gray-50 border border-gray-200 rounded-lg ${className}`}>
        <p className="text-gray-600">No diagram to display</p>
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      className={`mermaid-container bg-white p-6 rounded-lg border border-gray-200 overflow-x-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

