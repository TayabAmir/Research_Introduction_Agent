// app/api/regenerate/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const ADMIN_API_KEY = process.env.GEMINI_ADMIN_API_KEY || '';

// Section-specific prompts for better quality regeneration
const sectionPrompts: { [key: string]: string } = {
  fact: "A compelling, specific statistic or fact from recent research (2020+) that establishes the importance of this domain. Include source year in parentheses. Be specific and cite recent data. (50-80 words)",
  
  domain: "The primary academic domain and 2-3 specific sub-domains this research falls under. Format: 'Main Domain: Sub-domain 1, Sub-domain 2'. Be precise. (20-40 words)",
  
  motivation: "A clear, focused explanation of WHY this research is needed NOW. Include: (1) current limitations/gaps, (2) potential impact, (3) relevance to modern CS challenges. Use academic tone and be specific. (150-200 words)",
  
  problemStatement: "A precise problem definition with: (1) The specific problem being addressed, (2) What makes it challenging, (3) 2-3 focused research questions or objectives. Start with 'This research aims to...' Be clear and specific. (150-200 words)",
  
  literatureSurvey: "A structured summary of related work with: (1) 3-4 key existing approaches/papers with brief descriptions, (2) Their limitations, (3) How your approach differs. Use phrases like 'Recent work by...' or 'Existing solutions include...'. Be concrete. (200-250 words)",
  
  blockDiagram: "A detailed textual description of the system architecture in a step-by-step flow. Use numbered steps (1, 2, 3...) and describe each component clearly. Include: input, processing stages, algorithms/techniques used, and output. Make it detailed enough that someone could draw a diagram from this. (150-200 words)",
  
  proposedSolution: "A comprehensive methodology with: (1) Approach/algorithm overview, (2) Key technical components, (3) Implementation strategy, (4) Expected outcomes/results, (5) How success will be measured. Be specific about technologies/methods. (200-250 words)",
  
  paperStructure: "A detailed thesis outline with chapter numbers and specific section titles. Format as: 'Chapter 1: [Title] - [2-3 section names]; Chapter 2: [Title] - [2-3 section names]...' Include at least 5 chapters following standard MS thesis structure: Introduction, Literature Review, Methodology, Implementation/Results, Conclusion. (100-150 words)"
};

export async function POST(request: NextRequest) {
  try {
    const { idea, section, currentSections, useAdminKey, userApiKey } = await request.json();

    const apiKey = useAdminKey ? ADMIN_API_KEY : userApiKey;
    
    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'API key not configured' },
        { status: 400 }
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    const sectionGuidance = sectionPrompts[section] || "Generate improved content for this section (150-250 words).";

    const prompt = `You are an expert academic advisor for MS Computer Science thesis proposals.

Regenerate the "${section}" section for this research idea with FRESH, DIFFERENT content than the current version.

Original Research Idea: ${idea}

Current content for this section:
${currentSections[section]}

Requirements for the NEW version:
${sectionGuidance}

IMPORTANT:
- Write in clear, academic language suitable for MS-level research
- Be specific and focused - avoid vague or generic statements  
- Use concrete examples and technical details
- Make it DIFFERENT from the current version while maintaining quality
- Do NOT repeat the same information
- Return ONLY the section content, no JSON, no markdown formatting, just the text

Generate the new content now:`;

    const result = await model.generateContent(prompt);
    const content = result.response.text().trim();

    return NextResponse.json({
      success: true,
      content
    });

  } catch (error) {
    console.error('Regeneration error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to regenerate content' },
      { status: 500 }
    );
  }
}
