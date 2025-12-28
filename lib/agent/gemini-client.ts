// lib/agent/gemini-client.ts

import { GoogleGenerativeAI, FunctionDeclaration, Tool } from '@google/generative-ai';
import { GeminiResponse, GeminiFunctionCall } from '@/types';
import { getApiKeyRotator } from '@/lib/gemini/api-key-rotator';

export class GeminiClient {
  private maxRetries = 3; // Max retries with different keys

  /**
   * Get current API key from rotator
   */
  private getGenAI(): GoogleGenerativeAI {
    const rotator = getApiKeyRotator();
    const apiKey = rotator.getCurrentKey();
    return new GoogleGenerativeAI(apiKey);
  }

  /**
   * Initialize model with function calling capabilities
   */
  private initializeModel(tools?: FunctionDeclaration[]) {
    const genAI = this.getGenAI();
    
    if (tools && tools.length > 0) {
      return genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
        tools: [{ functionDeclarations: tools }],
      });
    } else {
      return genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
      });
    }
  }

  /**
   * Convert tool definitions to Gemini format
   */
  private convertToolsToGeminiFormat(tools?: any[]): FunctionDeclaration[] | undefined {
    if (!tools || tools.length === 0) {
      return undefined;
    }

    return tools.map(tool => ({
      name: tool.name,
      description: tool.description || '',
      parameters: {
        type: tool.parameters?.type || 'object',
        properties: tool.parameters?.properties || {},
        required: tool.parameters?.required || [],
      },
    }));
  }

  /**
   * Send a message to Gemini with automatic key rotation on rate limits
   */
  async chat(messages: any[], tools?: any[]): Promise<GeminiResponse> {
    const rotator = getApiKeyRotator();
    let lastError: any = null;
    const geminiTools = this.convertToolsToGeminiFormat(tools);

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const keyStatus = rotator.getStatus();
        console.log(`🤖 Gemini API call (Key ${keyStatus.index}/${keyStatus.total}, Attempt ${attempt + 1})...`);

        // Initialize model with current key
        const model = this.initializeModel(geminiTools);

        // Convert messages to Gemini format
        const geminiHistory = this.convertMessagesToGeminiFormat(messages.slice(0, -1));
        const lastMessage = messages[messages.length - 1];

        // Start chat session
        const chat = model.startChat({
          history: geminiHistory,
        });

        // Send last message
        const result = await chat.sendMessage(lastMessage.content);
        const response = result.response;

        // Mark key as successful
        rotator.markAsSuccessful();
        console.log('✅ Gemini API call successful');

        // Check if function call was made
        const functionCall = response.functionCalls?.()?.[0];
        
        if (functionCall) {
          return {
            functionCall: {
              name: functionCall.name,
              args: functionCall.args || {},
            },
            finishReason: 'FUNCTION_CALL',
          };
        }

        // Regular text response
        return {
          text: response.text(),
          finishReason: 'STOP',
        };

      } catch (error: any) {
        lastError = error;
        console.error(`❌ Gemini API error (attempt ${attempt + 1}):`, error.message);

        // Check if it's a rate limit error
        if (rotator.isRateLimitError(error)) {
          console.log('⚠️ Rate limit detected, rotating to next API key...');
          rotator.markAsRateLimited(error.message);
          
          // If we still have active keys, retry immediately
          if (rotator.getStatus().activeCount > 0) {
            console.log('🔄 Retrying with next available key...');
            continue;
          } else {
            // All keys exhausted
            throw new Error(
              `All ${rotator.getStatus().total} API keys have reached their rate limits. ` +
              `Please wait approximately 1 hour for the limits to reset, or add more API keys.`
            );
          }
        } else {
          // Non-rate-limit error, throw immediately
          throw new Error(`Gemini API call failed: ${error.message}`);
        }
      }
    }

    // Max retries reached
    throw new Error(
      `Failed after ${this.maxRetries} attempts with different API keys. ` +
      `Last error: ${lastError?.message || 'Unknown error'}`
    );
  }

  /**
   * Generate content without function calling with key rotation
   */
  async generate(prompt: string): Promise<string> {
    const rotator = getApiKeyRotator();
    let lastError: any = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const keyStatus = rotator.getStatus();
        console.log(`🤖 Gemini generate (Key ${keyStatus.index}/${keyStatus.total})...`);

        const genAI = this.getGenAI();
        const model = genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
        });

        const result = await model.generateContent(prompt);
        const response = result.response;
        
        rotator.markAsSuccessful();
        console.log('✅ Gemini generate successful');
        
        return response.text();

      } catch (error: any) {
        lastError = error;
        console.error(`❌ Gemini generate error (attempt ${attempt + 1}):`, error.message);

        if (rotator.isRateLimitError(error)) {
          console.log('⚠️ Rate limit detected, rotating to next API key...');
          rotator.markAsRateLimited(error.message);
          
          if (rotator.getStatus().activeCount > 0) {
            console.log('🔄 Retrying with next available key...');
            continue;
          } else {
            throw new Error(
              `All ${rotator.getStatus().total} API keys have reached their rate limits. ` +
              `Please wait approximately 1 hour for the limits to reset.`
            );
          }
        } else {
          throw new Error(`Gemini generation failed: ${error.message}`);
        }
      }
    }

    throw new Error(
      `Failed after ${this.maxRetries} attempts. Last error: ${lastError?.message || 'Unknown error'}`
    );
  }

  /**
   * Convert our message format to Gemini's format
   */
  private convertMessagesToGeminiFormat(messages: any[]) {
    return messages.map(msg => {
      if (msg.role === 'function') {
        return {
          role: 'function',
          parts: [{
            functionResponse: {
              name: msg.functionResult?.name,
              response: { content: msg.functionResult?.content },
            },
          }],
        };
      }

      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      };
    });
  }

  /**
   * Get current API key status
   */
  getKeyStatus() {
    const rotator = getApiKeyRotator();
    return rotator.getStatus();
  }

  /**
   * Manually reset all API keys (for testing)
   */
  resetAllKeys() {
    const rotator = getApiKeyRotator();
    rotator.resetAllKeys();
  }

  /**
   * Validate API keys are available
   */
  static validateApiKey(): boolean {
    try {
      const rotator = getApiKeyRotator();
      return rotator.getStatus().total > 0;
    } catch {
      return false;
    }
  }
}

// Singleton instance
let geminiClient: GeminiClient | null = null;

export function getGeminiClient(): GeminiClient {
  if (!geminiClient) {
    geminiClient = new GeminiClient();
  }
  return geminiClient;
}
