import { NextRequest, NextResponse } from 'next/server';
import { Document, Packer, Paragraph, HeadingLevel, AlignmentType } from 'docx';

const ADMIN_API_KEY = process.env.GEMINI_ADMIN_API_KEY || 'AIzaSyD8NUdDkZguhrLqaZn1kWT4yqgzIz7nbwU';
const GEMINI_MODEL = 'gemini-2.5-flash';
const API_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

interface GenerationRequest {
  idea: string;
  useAdminKey: boolean;
  userApiKey?: string;
}

interface Section {
  fact: string;
  domain: string;
  motivation: string;
  problemStatement: string;
  literatureSurvey: string;
  blockDiagram: string;
  proposedSolution: string;
  paperStructure: string;
}

const log = (level: 'INFO' | 'ERROR' | 'WARN', message: string, data?: any) => {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] [${level}]`;
  
  if (data) {
    console.log(`${prefix} ${message}`, data);
  } else {
    console.log(`${prefix} ${message}`);
  }
};

const validateInput = (idea: string): { valid: boolean; error?: string } => {
  if (!idea) {
    return { valid: false, error: 'Idea is required' };
  }
  
  if (idea.trim().length < 10) {
    return { valid: false, error: 'Idea must be at least 10 characters long' };
  }
  
  if (idea.length > 5000) {
    return { valid: false, error: 'Idea must be less than 5000 characters' };
  }
  
  return { valid: true };
};

const generateContent = async (prompt: string, apiKey: string): Promise<string> => {
  log('INFO', 'Calling Gemini API', { endpoint: API_ENDPOINT });
  
  const response = await fetch(`${API_ENDPOINT}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 4096,
      }
    }),
  });

  if (!response.ok) {
    const errorData = await response.json();
    const errorMessage = errorData.error?.message || 'Unknown API error';
    log('ERROR', 'API request failed', { 
      status: response.status, 
      error: errorMessage 
    });
    throw new Error(errorMessage);
  }

  const data = await response.json();
  
  if (!data.candidates?.[0]?.content?.parts?.[0]?.text) {
    log('WARN', 'Unexpected API response structure', data);
    throw new Error('Invalid response structure from API');
  }

  const finishReason = data.candidates[0]?.finishReason;
  if (finishReason === 'MAX_TOKENS') {
    log('WARN', 'Response truncated due to MAX_TOKENS limit', {
      finishReason,
      usageMetadata: data.usageMetadata
    });
  }

  return data.candidates[0].content.parts[0].text.trim();
};

const generateTitle = async (idea: string, apiKey: string): Promise<string> => {
  log('INFO', 'Generating title from idea');
  
  const prompt = `Extract a concise, academic research paper title from this idea. 
Return ONLY the title (2-10 words), no additional text or formatting:

Idea: ${idea}`;

  try {
    const title = await generateContent(prompt, apiKey);
    log('INFO', 'Title generated successfully', { title });
    return title;
  } catch (error) {
    log('ERROR', 'Title generation failed', error);
    throw error;
  }
};

const generateSections = async (idea: string, apiKey: string): Promise<Section> => {
  log('INFO', 'Generating research sections');
  
  const prompt = `You are an expert research advisor. Based on the following idea, generate a detailed research proposal with these 8 sections in valid JSON format.

Idea: ${idea}

Generate ONLY valid JSON (no markdown, no code blocks) with exactly these keys:
{
  "fact": "A key fact or statistic that supports this research area",
  "domain": "The primary domain/field this research belongs to",
  "motivation": "Why this research is important and needed",
  "problemStatement": "Clear problem definition and research questions",
  "literatureSurvey": "Summary of related work and existing solutions",
  "blockDiagram": "Description of system architecture or proposed approach",
  "proposedSolution": "Detailed solution methodology and expected results",
  "paperStructure": "Proposed paper structure (chapters/sections)"
}`;

  try {
    const response = await generateContent(prompt, apiKey);
    log('INFO', 'Raw sections response received', { length: response.length });
    
    // Clean and parse JSON
    const cleaned = response
      .replace(/```json\n?/g, '')
      .replace(/```\n?/g, '')
      .trim();
    
    log('INFO', 'Attempting to parse JSON response');
    
    let sections: Section;
    try {
      // Try direct parse first
      sections = JSON.parse(cleaned);
      log('INFO', 'Direct JSON parse successful');
    } catch (parseError) {
      log('WARN', 'Direct parse failed, attempting extraction', {
        error: parseError instanceof Error ? parseError.message : 'Unknown'
      });
      
      // If direct parse fails, extract JSON object if wrapped in other text
      // Use a more robust approach: find first { and match to last }
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      
      if (firstBrace === -1 || lastBrace === -1 || firstBrace >= lastBrace) {
        log('ERROR', 'No JSON object found in response', { 
          cleanedLength: cleaned.length,
          firstChars: cleaned.substring(0, 100),
          firstBrace,
          lastBrace
        });
        throw new Error('No valid JSON object found in response');
      }
      
      const jsonString = cleaned.substring(firstBrace, lastBrace + 1);
      log('INFO', 'Extracted JSON substring', { 
        length: jsonString.length,
        start: firstBrace,
        end: lastBrace
      });
      
      try {
        sections = JSON.parse(jsonString);
        log('INFO', 'Extracted JSON parse successful');
      } catch (extractError) {
        log('ERROR', 'Failed to parse extracted JSON', { 
          error: extractError instanceof Error ? extractError.message : 'Unknown',
          jsonLength: jsonString.length,
          jsonPreview: jsonString.substring(0, 200)
        });
        throw extractError;
      }
    }
    
    // Validate all required keys exist
    const requiredKeys: (keyof Section)[] = [
      'fact', 'domain', 'motivation', 'problemStatement',
      'literatureSurvey', 'blockDiagram', 'proposedSolution', 'paperStructure'
    ];
    
    const missingKeys = requiredKeys.filter(key => !sections[key]);
    if (missingKeys.length > 0) {
      log('WARN', 'Missing sections in response', { missingKeys });
    }
    
    log('INFO', 'Sections generated and parsed successfully', {
      keys: Object.keys(sections),
      charCounts: Object.fromEntries(
        Object.entries(sections).map(([k, v]) => [k, (v as string).length])
      )
    });
    return sections;
  } catch (error) {
    log('ERROR', 'Sections generation failed', error);
    throw error;
  }
};

export async function POST(request: NextRequest) {
  try {
    log('INFO', '========== NEW GENERATION REQUEST ==========');
    
    const body = await request.json() as GenerationRequest;
    const { idea, useAdminKey, userApiKey } = body;

    log('INFO', 'Request received', { useAdminKey });

    // Validate input
    const validation = validateInput(idea);
    if (!validation.valid) {
      log('WARN', 'Input validation failed', { error: validation.error });
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    // Select API key
    const apiKey = useAdminKey ? ADMIN_API_KEY : userApiKey;
    if (!apiKey) {
      log('ERROR', 'No API key available');
      return NextResponse.json(
        { success: false, error: 'API key not configured' },
        { status: 400 }
      );
    }

    log('INFO', 'API key selected', { source: useAdminKey ? 'admin' : 'user' });

    // Generate title
    const title = await generateTitle(idea, apiKey);

    // Generate sections
    const sections = await generateSections(idea, apiKey);

    log('INFO', '========== GENERATION COMPLETED SUCCESSFULLY ==========');
    
    return NextResponse.json({
      success: true,
      title,
      sections
    });

  } catch (error: any) {
    log('ERROR', '========== GENERATION FAILED ==========', error);
    
    const errorMessage = error?.message || 'Internal server error';
    const statusCode = error?.message?.includes('API') ? 400 : 500;

    return NextResponse.json(
      {
        success: false,
        error: errorMessage
      },
      { status: statusCode }
    );
  }
}