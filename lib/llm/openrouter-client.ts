// lib/llm/openrouter-client.ts

import { OpenRouter } from "@openrouter/sdk";
import { OpenRouterResponse, OpenRouterFunctionCall } from '@/types';
import {
  GenerateOptions,
  isAbortError,
  mergeGenerateOptions,
} from '@/lib/streaming';

// OpenRouter-compatible tool format
interface OpenRouterTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: string;
      properties: Record<string, any>;
      required?: string[];
    };
  };
}

// OpenRouter-compatible message format
interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | 'function' | 'tool';
  content: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
  tool_call_id?: string;
  toolCallId?: string;
}

export class OpenRouterClient {
  private client: OpenRouter;
  private model: string;

  constructor() {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY environment variable is not set');
    }

    this.client = new OpenRouter({ apiKey });
    // Using the free model as specified in the user's example
    this.model = process.env.OPENROUTER_MODEL || 'z-ai/glm-4.5-air:free';
  }

  /**
   * Convert tool definitions to OpenRouter format
   */
  private convertToolsToOpenRouterFormat(tools?: any[]): OpenRouterTool[] | undefined {
    if (!tools || tools.length === 0) {
      return undefined;
    }

    return tools.map(tool => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description || '',
        parameters: {
          type: tool.parameters?.type || 'object',
          properties: tool.parameters?.properties || {},
          required: tool.parameters?.required || [],
        },
      },
    }));
  }

  /**
   * Convert our message format to OpenRouter format
   */
  private convertMessagesToOpenRouterFormat(messages: any[]): OpenRouterMessage[] {
    const converted: OpenRouterMessage[] = [];
    // Track tool calls and ensure each has exactly one result
    const pendingToolCalls = new Map<string, string>(); // Maps tool call ID to function name
    const processedToolResults = new Set<string>(); // Track which tool calls have results

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      
      // Handle function call messages (assistant calling a tool)
      if (msg.functionCall) {
        // Generate a consistent tool call ID
        const toolCallId = `call_${msg.functionCall.name}_${i}`;
        pendingToolCalls.set(toolCallId, msg.functionCall.name);
        
        const content = msg.content || `Calling ${msg.functionCall.name} function`;
        
        converted.push({
          role: 'assistant' as const,
          content: content,
          tool_calls: [{
            id: toolCallId,
            type: 'function' as const,
            function: {
              name: msg.functionCall.name,
              arguments: JSON.stringify(msg.functionCall.args),
            },
          }],
        });
        continue;
      }

      // Handle function result messages (tool response)
      if (msg.role === 'function' && msg.functionResult) {
        // Find the corresponding tool call ID
        // Look for the most recent unprocessed tool call with this function name
        let toolCallId: string | undefined = undefined;
        
        // Search backwards through converted messages to find the matching unprocessed tool call
        for (let j = converted.length - 1; j >= 0; j--) {
          const prevMsg = converted[j];
          if (prevMsg.role === 'assistant' && prevMsg.tool_calls) {
            for (const tc of prevMsg.tool_calls) {
              if (tc.function.name === msg.functionResult.name && !processedToolResults.has(tc.id)) {
                toolCallId = tc.id;
                break;
              }
            }
            if (toolCallId) break;
          }
        }
        
        // If we still can't find a match, skip this tool result to avoid the error
        if (!toolCallId) {
          console.warn(`⚠️ Skipping tool result for ${msg.functionResult.name} - no matching unprocessed tool call found`);
          continue;
        }
        
        // Mark this tool call as processed
        processedToolResults.add(toolCallId);
        pendingToolCalls.delete(toolCallId);
        
        // Include both "tool_call_id" and "toolCallId" for OpenRouter compatibility
        converted.push({
          role: 'tool' as const,
          name: msg.functionResult.name,
          content: typeof msg.functionResult.content === 'string' 
            ? msg.functionResult.content 
            : JSON.stringify(msg.functionResult.content),
          tool_call_id: toolCallId,
          toolCallId: toolCallId,
        });
        continue;
      }

      // Regular messages
      const messageContent = msg.content || (msg.role === 'assistant' ? 'Thinking...' : 'User message');
      converted.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: messageContent,
      });
    }

    // Log warning if there are pending tool calls without results
    if (pendingToolCalls.size > 0) {
      console.warn(`⚠️ Found ${pendingToolCalls.size} tool calls without results:`, Array.from(pendingToolCalls.values()));
    }

    // Debug logging in development
    if (process.env.NODE_ENV === 'development') {
      console.log('📋 Converted messages:', converted.map((m, idx) => ({
        index: idx,
        role: m.role,
        hasToolCalls: !!m.tool_calls,
        toolCallCount: m.tool_calls?.length || 0,
        hasToolCallId: !!(m as any).toolCallId,
      })));
    }

    return converted;
  }

  /**
   * Send a chat message with function calling support
   * Includes automatic retry logic for transient failures
   */
  async chat(
    messages: any[],
    tools?: any[],
    options?: GenerateOptions
  ): Promise<OpenRouterResponse> {
    const { signal } = mergeGenerateOptions(options);
    const maxRetries = 3;
    const baseDelay = 1000; // 1 second
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        if (attempt > 0) {
          const delay = baseDelay * Math.pow(2, attempt - 1); // Exponential backoff: 1s, 2s, 4s
          console.log(`🔄 Retry attempt ${attempt}/${maxRetries} after ${delay}ms...`);
          await new Promise((resolve, reject) => {
            const timer = setTimeout(resolve, delay);
            signal?.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                reject(new DOMException('Generation aborted', 'AbortError'));
              },
              { once: true }
            );
          });
        }
        
        console.log('🤖 OpenRouter API call...', {
          model: this.model,
          messageCount: messages.length,
          toolCount: tools?.length || 0,
          attempt: attempt + 1,
        });

        const openRouterMessages = this.convertMessagesToOpenRouterFormat(messages);
        const openRouterTools = this.convertToolsToOpenRouterFormat(tools);

      // Log request details for debugging (without sensitive data)
      if (process.env.NODE_ENV === 'development') {
        console.log('📤 Request details:', {
          model: this.model,
          messageCount: openRouterMessages.length,
          toolCount: openRouterTools?.length || 0,
          lastMessageRole: openRouterMessages[openRouterMessages.length - 1]?.role,
        });
      }

      let response = '';
      let functionCall: OpenRouterFunctionCall | undefined = undefined;
      let functionCallArgsString = '';
      let finishReason = 'stop';

      // ALWAYS use non-streaming when tools are present (tools not supported in streaming)
      const useStreaming = !openRouterTools || openRouterTools.length === 0;
      
      try {
        const nonStreamResponse = await this.client.chat.send(
          {
            model: this.model,
            messages: openRouterMessages as any,
            tools: openRouterTools,
            stream: false, // Always false when tools are present
          },
          signal ? { signal } : undefined
        );

        const choice = nonStreamResponse.choices?.[0];
        if (choice) {
          // Handle text response
          if (choice.message?.content) {
            const content = choice.message.content;
            response = typeof content === 'string' ? content : JSON.stringify(content);
          }

          // Handle tool calls
          if (choice.message?.toolCalls && choice.message.toolCalls.length > 0) {
            const toolCall = choice.message.toolCalls[0];
            if (toolCall.function) {
              functionCall = {
                name: toolCall.function.name || '',
                args: toolCall.function.arguments ? JSON.parse(toolCall.function.arguments) : {},
              };
            }
          }

          finishReason = choice.finishReason || 'stop';

          // Usage information
          if (nonStreamResponse.usage) {
            console.log('📊 Usage:', {
              promptTokens: nonStreamResponse.usage.promptTokens,
              completionTokens: nonStreamResponse.usage.completionTokens,
            });
          }
        }
      } catch (nonStreamError: any) {
        // If tools are present, NEVER use streaming mode (tools not supported in streaming)
        if (openRouterTools && openRouterTools.length > 0) {
          console.error('❌ Non-streaming failed with tools - cannot fallback to streaming (tools not supported)');
          throw nonStreamError;
        }
        
        // Only try streaming as fallback if NO tools are present and streaming is allowed
        if (!useStreaming) {
          throw nonStreamError;
        }
        
        console.warn('⚠️ Non-streaming failed, trying streaming mode (no tools):', nonStreamError.message);
        
        try {
          const stream = await this.client.chat.send(
            {
              model: this.model,
              messages: openRouterMessages as any,
              // No tools in streaming mode
              stream: true,
              streamOptions: {
                includeUsage: true,
              },
            },
            signal ? { signal } : undefined
          );

          for await (const chunk of stream) {
            if (signal?.aborted) {
              throw new DOMException('Generation aborted', 'AbortError');
            }

            const delta = chunk.choices?.[0]?.delta;

            if (delta?.content) {
              const content = delta.content;
              response += typeof content === 'string' ? content : JSON.stringify(content);
            }

            // Check for tool calls
            if (delta?.toolCalls && delta.toolCalls.length > 0) {
              const toolCall = delta.toolCalls[0];
              if (toolCall.function) {
                if (!functionCall) {
                  functionCall = {
                    name: toolCall.function.name || '',
                    args: {},
                  };
                }

                // Accumulate function arguments as string (they come in chunks)
                if (toolCall.function.arguments) {
                  functionCallArgsString += toolCall.function.arguments;
                }
              }
            }

            // Check finish reason
            if (chunk.choices?.[0]?.finishReason) {
              finishReason = chunk.choices[0].finishReason;
            }

            // Usage information (optional, for logging)
            if (chunk.usage) {
              console.log('📊 Usage:', {
                promptTokens: chunk.usage.promptTokens,
                completionTokens: chunk.usage.completionTokens,
              });
            }
          }
        } catch (streamError: any) {
          // Both methods failed, throw the original error
          throw nonStreamError;
        }
      }

      console.log('✅ OpenRouter API call successful');

      // If we have a function call, parse the accumulated arguments and return it
      if (functionCall && functionCall.name) {
        // Only parse functionCallArgsString if args haven't been populated yet
        // (Non-streaming mode populates args immediately, streaming accumulates in functionCallArgsString)
        if (!functionCall.args || Object.keys(functionCall.args).length === 0) {
          try {
            functionCall.args = functionCallArgsString 
              ? JSON.parse(functionCallArgsString) 
              : {};
          } catch (error) {
            console.error('Failed to parse function call arguments:', error);
            functionCall.args = {};
          }
        }

        return {
          functionCall,
          finishReason: 'FUNCTION_CALL',
        };
      }

      // Return text response
      return {
        text: response,
        finishReason: finishReason === 'tool_calls' ? 'FUNCTION_CALL' : 'STOP',
      };
      
      } catch (error: any) {
        if (isAbortError(error) || signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        // Extract error code early for retryability check
        let extractedErrorCode: number | undefined = undefined;
        
        // Try to extract error code from body first (for 500 errors)
        if (error.body && typeof error.body === 'string') {
          try {
            // Clean up and extract JSON
            const bodyStr = error.body.trim();
            const jsonMatch = bodyStr.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const body = JSON.parse(jsonMatch[0]);
              if (body.error?.code) {
                extractedErrorCode = body.error.code;
              }
            }
          } catch {
            // Ignore parsing errors
          }
        }
        
        // Also check error.status/code
        if (!extractedErrorCode) {
          extractedErrorCode = error.status || error.code;
        }
        
        // Create error object with extracted code for retryability check
        const errorForRetryCheck = {
          ...error,
          status: extractedErrorCode || error.status,
          code: extractedErrorCode || error.code,
        };
        
        // Check if this is a retryable error
        const isRetryable = this.isRetryableError(errorForRetryCheck);
        
        if (isRetryable && attempt < maxRetries) {
          // Will retry on next iteration
          console.warn(`⚠️ Retryable error (attempt ${attempt + 1}/${maxRetries + 1}):`, error.message);
          if (extractedErrorCode) {
            console.warn(`   Error code: ${extractedErrorCode} (will retry)`);
          }
          continue;
        }
        
        // Not retryable or max retries reached - process and throw error
        if (attempt >= maxRetries) {
          console.error(`❌ Max retries (${maxRetries}) reached for OpenRouter API call`);
        }
        
        // Log full error details for debugging
        console.error('❌ OpenRouter API error details:', {
          message: error.message,
          status: error.status,
          extractedErrorCode,
          statusText: error.statusText,
          response: error.response,
          body: error.body,
          data: error.data,
          error: error.error,
        });

        // Try to extract more detailed error message
        let errorMessage = error.message || 'Unknown error';
        let errorCode: number | undefined = extractedErrorCode;
        
        // Check for error in response body
        if (error.body) {
          try {
            // Clean up the body - remove leading/trailing whitespace and newlines
            let bodyStr = typeof error.body === 'string' ? error.body.trim() : JSON.stringify(error.body);
            
            // Try to extract JSON from the end of the string (in case there's whitespace before)
            const jsonMatch = bodyStr.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              bodyStr = jsonMatch[0];
            }
            
            const body = JSON.parse(bodyStr);
            
            // Extract the most helpful message from metadata.raw if available
            if (body.error?.metadata?.raw) {
              errorMessage = body.error.metadata.raw;
            } else if (body.error?.message) {
              errorMessage = body.error.message;
            } else if (body.message) {
              errorMessage = body.message;
            }
            
            // Extract error code
            if (body.error?.code) {
              errorCode = body.error.code;
            }
          } catch (parseError) {
            // If parsing fails, try to extract error message from string
            if (typeof error.body === 'string') {
              // Try to find JSON error in the string
              const jsonMatch = error.body.match(/\{"error":\{[^}]*"message":"([^"]+)"[^}]*\}/);
              if (jsonMatch && jsonMatch[1]) {
                errorMessage = jsonMatch[1];
              } else {
                // Use the body as string, but clean it up
                errorMessage = error.body.trim().replace(/\n\s+/g, ' ');
              }
            }
          }
        }

        // Check for error in response data
        if (error.data?.error?.metadata?.raw) {
          errorMessage = error.data.error.metadata.raw;
        } else if (error.data?.error?.message) {
          errorMessage = error.data.error.message;
        } else if (error.data?.message) {
          errorMessage = error.data.message;
        }

        // Check error.error object
        if (error.error?.code) {
          errorCode = error.error.code;
        }
        
        // Also check error.status if available
        if (error.status && !errorCode) {
          errorCode = error.status;
        }
        
        // Check if error code is in the message (for cases where body parsing failed)
        if (!errorCode) {
          const codeMatch = errorMessage.match(/\b(4\d{2}|5\d{2})\b/);
          if (codeMatch) {
            errorCode = parseInt(codeMatch[1]);
          }
        }

        // Provide helpful context for common errors
        const lowerMessage = errorMessage.toLowerCase();
        if (errorCode === 429 || lowerMessage.includes('rate limit') || lowerMessage.includes('rate-limited')) {
          errorMessage = `Rate limit: ${errorMessage}. You can add your own API key at https://openrouter.ai/settings/integrations to avoid shared rate limits, or try a different model.`;
        } else if (errorCode === 500 || lowerMessage.includes('internal server error')) {
          errorMessage = `OpenRouter server error (500): ${errorMessage}. This is usually temporary. The agent will retry automatically. If it persists, try a different model via OPENROUTER_MODEL env var.`;
        } else if (lowerMessage.includes('privacy') || lowerMessage.includes('data policy')) {
          errorMessage = `Privacy/data policy settings required. Please configure at https://openrouter.ai/settings/privacy. Original: ${errorMessage}`;
        } else if (lowerMessage.includes('model') && (lowerMessage.includes('not found') || lowerMessage.includes('unavailable') || lowerMessage.includes('temporarily'))) {
          errorMessage = `Model issue: ${errorMessage}. Try a different model via OPENROUTER_MODEL env var (e.g., 'meta-llama/llama-3.2-3b-instruct:free' or 'google/gemma-2-2b-it:free').`;
        } else if (errorCode === 401 || lowerMessage.includes('unauthorized')) {
          errorMessage = `Invalid API key. Please check your OPENROUTER_API_KEY. Original: ${errorMessage}`;
        }

        throw new Error(`OpenRouter API call failed: ${errorMessage}`);
      }
    }
    
    // This should never be reached, but TypeScript requires it
    throw new Error('OpenRouter API call failed: Max retries exceeded');
  }

  /**
   * Check if an error is retryable (transient failures that might succeed on retry)
   */
  /**
   * Check if an error is retryable (transient errors that might succeed on retry)
   */
  private isRetryableError(error: any): boolean {
    const errorMessage = error?.message || error?.toString() || '';
    const errorCode = error?.status || error?.code;
    const lowerMessage = errorMessage.toLowerCase();
    
    // Retryable errors:
    // - Network errors (timeout, connection issues)
    // - 5xx server errors (temporary server issues)
    // - Rate limits (429) - though we have separate handling for this
    // - Provider errors that might be transient
    
    if (errorCode === 429) {
      // Rate limit - handled separately in orchestrator, but can retry
      return true;
    }
    
    if (errorCode >= 500 && errorCode < 600) {
      // Server errors - retryable
      return true;
    }
    
    // Network/connection errors
    if (
      lowerMessage.includes('timeout') ||
      lowerMessage.includes('network') ||
      lowerMessage.includes('connection') ||
      lowerMessage.includes('econnreset') ||
      lowerMessage.includes('enotfound') ||
      lowerMessage.includes('econnrefused')
    ) {
      return true;
    }
    
    // Transient provider errors
    if (
      lowerMessage.includes('provider returned error') &&
      !lowerMessage.includes('tools are not supported') &&
      !lowerMessage.includes('invalid') &&
      !lowerMessage.includes('unauthorized')
    ) {
      // Some provider errors might be transient
      return true;
    }
    
    // Non-retryable errors:
    // - 4xx client errors (bad request, unauthorized, etc.)
    // - Invalid API key
    // - Model not found
    // - Tools not supported (configuration issue, not transient)
    
    return false;
  }

  /**
   * Generate content without function calling.
   * Streams tokens to onToken when provided (or inherited from generation context).
   */
  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    const { signal, onToken } = mergeGenerateOptions(options);

    try {
      if (signal?.aborted) {
        throw new DOMException('Generation aborted', 'AbortError');
      }

      console.log('🤖 OpenRouter generate...');

      const stream = await this.client.chat.send(
        {
          model: this.model,
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
          stream: true,
          streamOptions: {
            includeUsage: true,
          },
        },
        signal ? { signal } : undefined
      );

      let response = '';

      for await (const chunk of stream) {
        if (signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        const content = chunk.choices?.[0]?.delta?.content;
        if (content) {
          const text = typeof content === 'string' ? content : String(content);
          response += text;
          onToken?.(text);
        }

        // Usage information (optional, for logging)
        if (chunk.usage) {
          console.log('📊 Usage:', {
            promptTokens: chunk.usage.promptTokens,
            completionTokens: chunk.usage.completionTokens,
          });
        }
      }

      console.log('✅ OpenRouter generate successful');
      return response;

    } catch (error: any) {
      if (isAbortError(error) || signal?.aborted) {
        throw new DOMException('Generation aborted', 'AbortError');
      }

      // Log full error details for debugging
      console.error('❌ OpenRouter generate error details:', {
        message: error.message,
        status: error.status,
        statusText: error.statusText,
        response: error.response,
        body: error.body,
        data: error.data,
        error: error.error,
      });

      // Try to extract more detailed error message
      let errorMessage = error.message || 'Unknown error';
      let errorCode: number | undefined = undefined;
      
      // Check for error in response body
      if (error.body) {
        try {
          const body = typeof error.body === 'string' ? JSON.parse(error.body) : error.body;
          
          // Extract the most helpful message from metadata.raw if available
          if (body.error?.metadata?.raw) {
            errorMessage = body.error.metadata.raw;
          } else if (body.error?.message) {
            errorMessage = body.error.message;
          } else if (body.message) {
            errorMessage = body.message;
          }
          
          // Extract error code
          if (body.error?.code) {
            errorCode = body.error.code;
          }
        } catch {
          // If parsing fails, use the body as string
          if (typeof error.body === 'string') {
            errorMessage = error.body;
          }
        }
      }

      // Check for error in response data
      if (error.data?.error?.metadata?.raw) {
        errorMessage = error.data.error.metadata.raw;
      } else if (error.data?.error?.message) {
        errorMessage = error.data.error.message;
      } else if (error.data?.message) {
        errorMessage = error.data.message;
      }

      // Check error.error object
      if (error.error?.code) {
        errorCode = error.error.code;
      }

      // Provide helpful context for common errors
      const lowerMessage = errorMessage.toLowerCase();
      if (errorCode === 429 || lowerMessage.includes('rate limit') || lowerMessage.includes('rate-limited')) {
        errorMessage = `Rate limit: ${errorMessage}. You can add your own API key at https://openrouter.ai/settings/integrations to avoid shared rate limits, or try a different model.`;
      } else if (lowerMessage.includes('privacy') || lowerMessage.includes('data policy')) {
        errorMessage = `Privacy/data policy settings required. Please configure at https://openrouter.ai/settings/privacy. Original: ${errorMessage}`;
      } else if (lowerMessage.includes('model') && (lowerMessage.includes('not found') || lowerMessage.includes('unavailable') || lowerMessage.includes('temporarily'))) {
        errorMessage = `Model issue: ${errorMessage}. Try a different model via OPENROUTER_MODEL env var (e.g., 'meta-llama/llama-3.2-3b-instruct:free' or 'google/gemma-2-2b-it:free').`;
      } else if (errorCode === 401 || lowerMessage.includes('unauthorized')) {
        errorMessage = `Invalid API key. Please check your OPENROUTER_API_KEY. Original: ${errorMessage}`;
      }

      throw new Error(`OpenRouter generation failed: ${errorMessage}`);
    }
  }

  /**
   * Validate API key is available
   */
  static validateApiKey(): boolean {
    return !!process.env.OPENROUTER_API_KEY;
  }
}

// Singleton instance
let openRouterClient: OpenRouterClient | null = null;

export function getOpenRouterClient(): OpenRouterClient {
  if (!openRouterClient) {
    openRouterClient = new OpenRouterClient();
  }
  return openRouterClient;
}

