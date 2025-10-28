// app/api/regenerate/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const ADMIN_API_KEY = process.env.GEMINI_ADMIN_API_KEY || '';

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

    const prompt = `
Regenerate the "${section}" section for this research idea with fresh content.

Original Idea: ${idea}

Current content for context:
${JSON.stringify(currentSections, null, 2)}

Generate a NEW version of the "${section}" section (150-300 words) that is different from the current version but maintains academic quality.

Return ONLY the section content, no JSON, no markdown, just the text.
`;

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
