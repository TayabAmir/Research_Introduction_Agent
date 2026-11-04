// lib/llm/provider.ts

import { getOpenRouterClient, OpenRouterClient } from './openrouter-client';
import { getGeminiClient, GeminiClient } from './gemini-client';
import { OpenRouterResponse, GeminiResponse } from '@/types';
import {
  GenerateOptions,
  mergeGenerateOptions,
} from '@/lib/streaming';

// Unified response type
export type LLMResponse = OpenRouterResponse | GeminiResponse;

// Unified interface for LLM providers
export interface LLMProvider {
  chat(messages: any[], tools?: any[], options?: GenerateOptions): Promise<LLMResponse>;
  generate(prompt: string, options?: GenerateOptions): Promise<string>;
}

// Provider type
export type ProviderType = 'openrouter' | 'gemini';

/**
 * Get the configured provider type from environment variable
 */
export function getProviderType(): ProviderType {
  const provider = process.env.LLM_PROVIDER?.toLowerCase();
  if (provider === 'openrouter') {
    return 'openrouter';
  }
  // Default to gemini
  return 'gemini';
}

/**
 * Helper function to check if error indicates all Gemini keys are exhausted
 */
function isAllKeysExhaustedError(error: any): boolean {
  if (!error?.message) return false;
  const message = error.message.toLowerCase();
  
  // Check for explicit "all keys exhausted" message
  const explicitMatch = (
    message.includes('all') &&
    message.includes('api keys') &&
    (message.includes('rate limits') || message.includes('rate limit')) &&
    (message.includes('reached') || message.includes('exhausted'))
  );
  
  if (explicitMatch) return true;
  
  // Check for "Failed after X attempts" with rate limit/quota errors
  // This happens when all keys hit the same quota (e.g., daily quota shared across keys)
  const failedAfterAttempts = message.includes('failed after') && message.includes('attempts');
  const hasQuotaError = (
    message.includes('quota') ||
    message.includes('429') ||
    message.includes('rate limit') ||
    message.includes('too many requests')
  );
  
  return failedAfterAttempts && hasQuotaError;
}

/**
 * Fallback wrapper that automatically switches to OpenRouter when Gemini keys are exhausted
 * Uses singleton pattern to maintain fallback state across all calls
 */
class FallbackLLMProvider implements LLMProvider {
  private geminiClient: GeminiClient;
  private openRouterClient: OpenRouterClient;
  private useFallback: boolean = false; // Track if we've switched to fallback

  constructor() {
    this.geminiClient = getGeminiClient();
    this.openRouterClient = getOpenRouterClient();
  }

  /**
   * Check if all Gemini keys are exhausted
   */
  private areAllKeysExhausted(): boolean {
    try {
      const keyStatus = this.geminiClient.getKeyStatus();
      return keyStatus.activeCount === 0 && keyStatus.total > 0;
    } catch {
      return false;
    }
  }

  /**
   * Check if we should use OpenRouter fallback
   */
  private shouldUseFallback(): boolean {
    if (this.useFallback) return true;
    if (this.areAllKeysExhausted()) {
      this.useFallback = true;
      return true;
    }
    return false;
  }

  /**
   * Handle fallback logic for both chat and generate methods
   */
  private async handleFallback<T>(
    geminiCall: () => Promise<T>,
    openRouterCall: () => Promise<T>
  ): Promise<T> {
    // Check if we should use fallback (either already switched or all keys exhausted)
    if (this.shouldUseFallback()) {
      console.warn('⚠️ Using OpenRouter fallback (Gemini keys exhausted)');
      return openRouterCall();
    }

    try {
      return await geminiCall();
    } catch (error: any) {
      // Check if all Gemini keys are exhausted (might have happened during the call)
      if (isAllKeysExhaustedError(error) || this.areAllKeysExhausted()) {
        this.useFallback = true;
        console.warn('⚠️ All Gemini keys exhausted, automatically switching to OpenRouter fallback');
        return openRouterCall();
      }
      
      // Other errors, throw as-is
      throw error;
    }
  }

  async chat(
    messages: any[],
    tools?: any[],
    options?: GenerateOptions
  ): Promise<LLMResponse> {
    const merged = mergeGenerateOptions(options);
    return this.handleFallback(
      () => this.geminiClient.chat(messages, tools, merged),
      () => this.openRouterClient.chat(messages, tools, merged)
    );
  }

  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const merged = mergeGenerateOptions(options);
    return this.handleFallback(
      () => this.geminiClient.generate(prompt, merged),
      () => this.openRouterClient.generate(prompt, merged)
    );
  }
}

// Singleton instance for FallbackLLMProvider to maintain state across all calls
let fallbackProviderInstance: FallbackLLMProvider | null = null;

/**
 * Get the appropriate LLM provider based on configuration
 * If Gemini is configured and all keys are exhausted, automatically falls back to OpenRouter
 * Uses singleton pattern to maintain fallback state across all calls
 */
export function getLLMProvider(): LLMProvider {
  const providerType = getProviderType();
  
  if (providerType === 'gemini') {
    // Use singleton fallback wrapper for Gemini to enable automatic OpenRouter fallback
    if (!fallbackProviderInstance) {
      fallbackProviderInstance = new FallbackLLMProvider();
    }
    return fallbackProviderInstance;
  }
  
  return getOpenRouterClient();
}

/**
 * Validate that the configured provider has API keys
 */
export function validateProvider(): { valid: boolean; provider: ProviderType; error?: string } {
  const providerType = getProviderType();
  
  if (providerType === 'gemini') {
    const isValid = GeminiClient.validateApiKey();
    return {
      valid: isValid,
      provider: 'gemini',
      error: isValid ? undefined : 'No Gemini API keys found. Set GEMINI_API_KEY (and optionally GEMINI_API_KEY_2, etc.)',
    };
  }
  
  const isValid = OpenRouterClient.validateApiKey();
  return {
    valid: isValid,
    provider: 'openrouter',
    error: isValid ? undefined : 'OPENROUTER_API_KEY not configured',
  };
}
