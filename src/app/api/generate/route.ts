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
  
  const prompt = `You are an expert academic advisor for MS Computer Science thesis proposals. Generate a well-structured research proposal based on the idea below.

IMPORTANT GUIDELINES:
- Write in clear, academic language suitable for MS-level research
- Be specific and focused - avoid vague or generic statements
- Each section should be concise but informative (150-250 words per section)
- Use concrete examples and technical details where appropriate
- Avoid repetition across sections

Research Idea: ${idea}

Generate ONLY valid JSON (no markdown code blocks, no additional text) with these exact keys:

{
  "fact": "A compelling, specific statistic or fact from recent research (2020+) that establishes the importance of this domain. Include source year in parentheses. (50-80 words)",
  
  "domain": "The primary academic domain and 2-3 specific sub-domains this research falls under. Format: 'Main Domain: Sub-domain 1, Sub-domain 2'. (20-40 words)",
  
  "motivation": "A clear, focused explanation of WHY this research is needed NOW. Include: (1) current limitations/gaps, (2) potential impact, (3) relevance to modern CS challenges. Use academic tone. (150-200 words)",
  
  "problemStatement": "A precise problem definition with: (1) The specific problem being addressed, (2) What makes it challenging, (3) 2-3 focused research questions or objectives. Start with 'This research aims to...' (150-200 words)",
  
  "literatureSurvey": "A structured summary of related work with: (1) 3-4 key existing approaches/papers with brief descriptions, (2) Their limitations, (3) How your approach differs. Use phrases like 'Recent work by...' or 'Existing solutions include...'. (200-250 words)",
  
  "blockDiagram": "A detailed textual description of the system architecture in a step-by-step flow. Use numbered steps (1, 2, 3...) and describe each component clearly. Include: input, processing stages, algorithms/techniques used, and output. Make it detailed enough that someone could draw a diagram from this. (150-200 words)",
  
  "proposedSolution": "A comprehensive methodology with: (1) Approach/algorithm overview, (2) Key technical components, (3) Implementation strategy, (4) Expected outcomes/results, (5) How success will be measured. Be specific about technologies/methods. (200-250 words)",
  
  "paperStructure": "A detailed thesis outline with chapter numbers and specific section titles. Format as: 'Chapter 1: [Title] - [2-3 section names]; Chapter 2: [Title] - [2-3 section names]...' Include at least 5 chapters following standard MS thesis structure: Introduction, Literature Review, Methodology, Implementation/Results, Conclusion. (100-150 words)"
}

CRITICAL: Return ONLY the JSON object, nothing else. Ensure all values are properly escaped strings.`;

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