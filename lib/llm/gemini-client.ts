// lib/llm/gemini-client.ts
// Uses the current Google GenAI SDK (@google/genai).
// The legacy @google/generative-ai package is incompatible with Gemini 3.6:
// - API rejects role: 'function'
// - Legacy SDK rejects role: 'user' + functionResponse
// Official Gemini 3 docs: functionResponse goes on role 'user', with matching call id,
// and the previous model candidate content should be preserved (thought signatures).

import { GoogleGenAI, Type } from '@google/genai';
import type { Content, FunctionDeclaration, Part } from '@google/genai';
import { GeminiResponse } from '@/types';
import { getApiKeyRotator } from '@/lib/llm/gemini/api-key-rotator';
import {
  GenerateOptions,
  isAbortError,
  mergeGenerateOptions,
} from '@/lib/streaming';

const GEMINI_MODEL = 'gemini-3.6-flash';

/** JSON Schema "type" strings → @google/genai Type enum */
function mapJsonSchemaType(type?: string): Type {
  switch ((type || 'STRING').toUpperCase()) {
    case 'OBJECT':
      return Type.OBJECT;
    case 'ARRAY':
      return Type.ARRAY;
    case 'NUMBER':
      return Type.NUMBER;
    case 'INTEGER':
      return Type.INTEGER;
    case 'BOOLEAN':
      return Type.BOOLEAN;
    default:
      return Type.STRING;
  }
}

/**
 * Recursively convert JSON-schema-ish property defs into Gemini Schema objects.
 * Arrays must include `items` or Gemini 3.6 returns INVALID_ARGUMENT.
 */
function convertJsonSchemaProperty(value: any): Record<string, any> {
  const schemaType = mapJsonSchemaType(value?.type);
  const schema: Record<string, any> = {
    type: schemaType,
  };

  if (value?.description) {
    schema.description = value.description;
  }
  if (value?.enum) {
    schema.enum = value.enum;
  }

  if (schemaType === Type.ARRAY) {
    schema.items = value?.items
      ? convertJsonSchemaProperty(value.items)
      : { type: Type.STRING };
  }

  if (schemaType === Type.OBJECT) {
    const nestedProps = value?.properties || {};
    const properties: Record<string, any> = {};
    for (const [key, nested] of Object.entries(nestedProps)) {
      properties[key] = convertJsonSchemaProperty(nested);
    }
    schema.properties = properties;
    if (value?.required) {
      schema.required = value.required;
    }
  }

  return schema;
}

function normalizeFunctionResponsePayload(content: unknown): Record<string, unknown> {
  if (content !== undefined && content !== null && typeof content === 'object' && !Array.isArray(content)) {
    return content as Record<string, unknown>;
  }
  return { result: content ?? '' };
}

export class GeminiClient {
  private maxRetries = 3;
  private readonly model = GEMINI_MODEL;

  private getClient(): GoogleGenAI {
    const apiKey = getApiKeyRotator().getCurrentKey();
    return new GoogleGenAI({ apiKey });
  }

  /**
   * Convert our MCP/OpenRouter-style tool defs into Gemini FunctionDeclarations
   */
  private convertTools(tools?: any[]): FunctionDeclaration[] | undefined {
    if (!tools || tools.length === 0) return undefined;

    return tools.map((tool) => {
      const properties: Record<string, any> = {};
      const rawProps = tool.parameters?.properties || {};

      for (const [key, value] of Object.entries(rawProps) as [string, any][]) {
        properties[key] = convertJsonSchemaProperty(value);
      }

      return {
        name: tool.name,
        description: tool.description || '',
        parameters: {
          type: Type.OBJECT,
          properties,
          required: tool.parameters?.required || [],
        },
      } satisfies FunctionDeclaration;
    });
  }

  /**
   * Convert app AgentMessage history into Gemini Contents.
   * Gemini 3.6 rules:
   * - roles: user | model only
   * - tool results: role user + functionResponse (+ id when available)
   * - prefer preserved model candidate content when present (thought signatures)
   */
  private convertMessagesToContents(messages: any[]): Content[] {
    const contents: Content[] = [];

    for (const msg of messages) {
      // Prefer exact model candidate content from a prior Gemini turn
      if (msg.geminiModelContent?.parts?.length) {
        contents.push({
          role: 'model',
          parts: msg.geminiModelContent.parts as Part[],
        });
        continue;
      }

      if (msg.role === 'function' || msg.functionResult) {
        const name = msg.functionResult?.name || 'unknown_tool';
        const functionResponse: Record<string, unknown> = {
          name,
          response: normalizeFunctionResponsePayload(msg.functionResult?.content),
        };
        const id = msg.functionResult?.id || msg.functionCall?.id;
        if (id) functionResponse.id = id;

        contents.push({
          role: 'user',
          parts: [{ functionResponse: functionResponse as any }],
        });
        continue;
      }

      if (msg.functionCall) {
        const parts: Part[] = [];
        // Avoid pre-tool chatter when possible; Gemini 3 can be strict about it
        const functionCall: Record<string, unknown> = {
          name: msg.functionCall.name,
          args: msg.functionCall.args || {},
        };
        if (msg.functionCall.id) {
          functionCall.id = msg.functionCall.id;
        }
        parts.push({ functionCall: functionCall as any });
        contents.push({ role: 'model', parts });
        continue;
      }

      const text = typeof msg.content === 'string' ? msg.content.trim() : '';
      if (!text && !msg.functionCall && !msg.functionResult) {
        // Gemini 3.6 drops empty turns; skip them so we don't create invalid history
        continue;
      }

      contents.push({
        role: msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: text || msg.content || '' }],
      });
    }

    return this.ensureEndsWithUserTurn(contents);
  }

  /**
   * Gemini 3.6 rejects GenerateContent requests whose last turn is role=model.
   * Always end with a user turn (functionResponse counts as user).
   */
  private ensureEndsWithUserTurn(contents: Content[]): Content[] {
    if (contents.length === 0) {
      return [
        {
          role: 'user',
          parts: [{ text: 'Continue with the next step toward the research introduction.' }],
        },
      ];
    }

    const last = contents[contents.length - 1];
    if (last.role === 'model') {
      contents.push({
        role: 'user',
        parts: [
          {
            text: 'Continue. Call the appropriate tool now if one is needed; otherwise proceed with the next step.',
          },
        ],
      });
    }

    return contents;
  }

  /**
   * INTERVIEW: Agent "thinking" turn (tool selection)
   * -------------------------------------------------
   * Used by orchestrator.think() with function declarations.
   * Kept non-streaming for tool calling (model returns a functionCall object).
   * Still receives AbortSignal so Stop works during thinking too.
   *
   * Long prose for sections is streamed in generate(), not here.
   */
  async chat(
    messages: any[],
    tools?: any[],
    options?: GenerateOptions
  ): Promise<GeminiResponse> {
    const { signal } = mergeGenerateOptions(options);
    const rotator = getApiKeyRotator();
    let lastError: any = null;
    const functionDeclarations = this.convertTools(tools);

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        if (signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        const keyStatus = rotator.getStatus();
        console.log(
          `🤖 Gemini API call (Key ${keyStatus.index}/${keyStatus.total}, Attempt ${attempt + 1}, model ${this.model})...`
        );

        const ai = this.getClient();
        const contents = this.convertMessagesToContents(messages);
        console.log(
          `🧾 Gemini contents: ${contents.length} turns, last role=${contents[contents.length - 1]?.role}`
        );

        const response = await ai.models.generateContent({
          model: this.model,
          contents,
          config: {
            ...(functionDeclarations
              ? {
                  tools: [{ functionDeclarations }],
                  // We execute MCP tools ourselves
                  automaticFunctionCalling: { disable: true },
                }
              : {}),
            abortSignal: signal,
          },
        });

        rotator.markAsSuccessful();
        console.log('✅ Gemini API call successful');

        const functionCall = response.functionCalls?.[0];
        if (functionCall?.name) {
          const modelContent = response.candidates?.[0]?.content;
          return {
            functionCall: {
              name: functionCall.name,
              args: (functionCall.args || {}) as Record<string, any>,
              id: functionCall.id,
            },
            rawModelContent: modelContent
              ? {
                  role: modelContent.role || 'model',
                  parts: modelContent.parts || [],
                }
              : undefined,
            finishReason: 'FUNCTION_CALL',
          };
        }

        return {
          text: response.text || '',
          finishReason: 'STOP',
        };
      } catch (error: any) {
        if (isAbortError(error) || signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        lastError = error;
        console.error(`❌ Gemini API error (attempt ${attempt + 1}):`, error.message);

        if (rotator.isRateLimitError(error)) {
          console.log('⚠️ Rate limit detected, rotating to next API key...');
          rotator.markAsRateLimited(error.message);

          if (rotator.getStatus().activeCount > 0) {
            console.log('🔄 Retrying with next available key...');
            continue;
          }

          throw new Error(
            `All ${rotator.getStatus().total} API keys have reached their rate limits. ` +
              `Please wait approximately 1 hour for the limits to reset, or add more API keys.`
          );
        }

        throw new Error(`Gemini API call failed: ${error.message}`);
      }
    }

    throw new Error(
      `Failed after ${this.maxRetries} attempts with different API keys. ` +
        `Last error: ${lastError?.message || 'Unknown error'}`
    );
  }

  /**
   * INTERVIEW: Where LLM tokens are actually streamed
   * -------------------------------------------------
   * MCP section tools call this (not chat) to write long content.
   *
   * How:
   * 1. mergeGenerateOptions() picks up AbortSignal + onToken from orchestrator context
   * 2. generateContentStream() returns an async iterable of chunks from Gemini
   * 3. Each chunk's text is appended locally AND passed to onToken(text)
   * 4. onToken → StreamEventBus → SSE → StreamingDraft in the browser
   * 5. If user hits Stop, signal.aborted becomes true and we throw AbortError
   *
   * Returns the FULL string when done (tools still parse complete JSON).
   */
  async generate(prompt: string, options?: GenerateOptions): Promise<string> {
    // Pull cancel signal + token callback from ambient generation context if not passed in
    const { signal, onToken } = mergeGenerateOptions(options);
    const rotator = getApiKeyRotator();
    let lastError: any = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        // Honor Stop Generating before we even hit the network
        if (signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        const keyStatus = rotator.getStatus();
        console.log(
          `🤖 Gemini generate (Key ${keyStatus.index}/${keyStatus.total}, model ${this.model})...`
        );

        const ai = this.getClient();
        // SDK-level streaming — not buffered into one big response first
        const stream = await ai.models.generateContentStream({
          model: this.model,
          contents: prompt,
          config: {
            // Real cancel: aborting this signal cancels the Gemini HTTP request
            abortSignal: signal,
          },
        });

        let response = '';
        let emittedTokens = 0;
        if (onToken) {
          console.log('📡 Gemini streaming with onToken callback');
        } else {
          console.warn('⚠️ Gemini streaming WITHOUT onToken — UI will not get live tokens');
        }

        // Partial output loop: yield tokens to UI as they arrive
        for await (const chunk of stream) {
          if (signal?.aborted) {
            throw new DOMException('Generation aborted', 'AbortError');
          }
          const text = chunk.text || '';
          if (text) {
            response += text;
            onToken?.(text); // ← this is what makes the UI update live
            emittedTokens += 1;
            if (emittedTokens === 1) {
              console.log('📡 First token emitted to UI callback');
            }
          }
        }

        console.log(
          `📡 Gemini stream finished (${emittedTokens} chunks, ${response.length} chars)`
        );

        rotator.markAsSuccessful();
        console.log('✅ Gemini generate successful');
        return response;
      } catch (error: any) {
        if (isAbortError(error) || signal?.aborted) {
          throw new DOMException('Generation aborted', 'AbortError');
        }

        lastError = error;
        console.error(`❌ Gemini generate error (attempt ${attempt + 1}):`, error.message);

        if (rotator.isRateLimitError(error)) {
          console.log('⚠️ Rate limit detected, rotating to next API key...');
          rotator.markAsRateLimited(error.message);

          if (rotator.getStatus().activeCount > 0) {
            console.log('🔄 Retrying with next available key...');
            continue;
          }

          throw new Error(
            `All ${rotator.getStatus().total} API keys have reached their rate limits. ` +
              `Please wait approximately 1 hour for the limits to reset.`
          );
        }

        throw new Error(`Gemini generation failed: ${error.message}`);
      }
    }

    throw new Error(
      `Failed after ${this.maxRetries} attempts. Last error: ${lastError?.message || 'Unknown error'}`
    );
  }

  getKeyStatus() {
    return getApiKeyRotator().getStatus();
  }

  resetAllKeys() {
    getApiKeyRotator().resetAllKeys();
  }

  static validateApiKey(): boolean {
    try {
      return getApiKeyRotator().getStatus().total > 0;
    } catch {
      return false;
    }
  }

  static getModelName(): string {
    return GEMINI_MODEL;
  }
}

let geminiClient: GeminiClient | null = null;

export function getGeminiClient(): GeminiClient {
  if (!geminiClient) {
    geminiClient = new GeminiClient();
  }
  return geminiClient;
}
