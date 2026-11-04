// app/api/key-status/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { validateProvider, getProviderType } from '@/lib/llm';
import { getGeminiClient, GeminiClient } from '@/lib/llm';

export async function GET(request: NextRequest) {
  try {
    const providerType = getProviderType();
    const validation = validateProvider();

    if (providerType === 'gemini') {
      const geminiClient = getGeminiClient();
      const keyStatus = geminiClient.getKeyStatus();
      const model = GeminiClient.getModelName();

      return NextResponse.json({
        success: true,
        status: {
          provider: 'Gemini',
          model,
          configured: validation.valid,
          message: validation.valid 
            ? `Gemini API configured with ${keyStatus.total} API key(s) (${keyStatus.activeCount} active)` 
            : validation.error || 'GEMINI_API_KEY not configured',
          keyStatus: validation.valid ? {
            total: keyStatus.total,
            active: keyStatus.activeCount,
            current: keyStatus.index,
            details: keyStatus.details,
          } : undefined,
        },
      });
    }

    // OpenRouter
    const model = process.env.OPENROUTER_MODEL || 'z-ai/glm-4.5-air:free';

    return NextResponse.json({
      success: true,
      status: {
        provider: 'OpenRouter',
        model,
        configured: validation.valid,
        message: validation.valid 
          ? `OpenRouter API configured with model: ${model}` 
          : validation.error || 'OPENROUTER_API_KEY not configured',
      },
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message,
    }, { status: 500 });
  }
}