/**
 * How tools get onToken + AbortSignal without changing every tool file
 * -------------------------------------------------------------------------------
 * MCP tools just call:  llmProvider.generate(prompt)
 * They don't know about the UI.
 *
 * Before a tool runs, the orchestrator wraps it in runWithGenerationContext({
 *   signal, onToken, sessionId, toolName
 * }).
 *
 * Inside generate(), mergeGenerateOptions() reads that context and attaches:
 * - AbortSignal  → Stop Generating can cancel Gemini
 * - onToken      → each streamed chunk is forwarded to the event bus / UI
 *
 * We store context in:
 * 1) AsyncLocalStorage (ideal for async call chains)
 * 2) a Map fallback (Next.js sometimes drops ALS across boundaries)
 */

import { AsyncLocalStorage } from 'async_hooks';

export interface GenerateOptions {
  /** When aborted, Gemini HTTP request should stop. */
  signal?: AbortSignal;
  /** Called for every partial text chunk from the model. */
  onToken?: (token: string) => void;
}

export interface GenerationContext extends GenerateOptions {
  sessionId: string;
  toolName?: string;
}

const storage = new AsyncLocalStorage<GenerationContext>();

declare global {
  var __generationHooks: Map<string, GenerationContext> | undefined;
}

function hooksMap(): Map<string, GenerationContext> {
  if (!globalThis.__generationHooks) {
    globalThis.__generationHooks = new Map();
  }
  return globalThis.__generationHooks;
}

/**
 * Run an async function (usually MCP tool execution) with streaming/cancel context.
 * Anything called inside `fn` can read signal/onToken via mergeGenerateOptions().
 */
export function runWithGenerationContext<T>(
  context: GenerationContext,
  fn: () => Promise<T>
): Promise<T> {
  hooksMap().set(context.sessionId, context);
  return storage.run(context, async () => {
    try {
      return await fn();
    } finally {
      const current = hooksMap().get(context.sessionId);
      // Only clear if this run still owns the hooks (no newer tool started)
      if (current === context) {
        hooksMap().delete(context.sessionId);
      }
    }
  });
}

/** Current generation context for this async chain, if any. */
export function getGenerationContext(): GenerationContext | undefined {
  const fromAls = storage.getStore();
  if (fromAls) return fromAls;

  // Fallback: if exactly one active generation, use it
  const map = hooksMap();
  if (map.size === 1) {
    return map.values().next().value;
  }
  return undefined;
}

export function getGenerationContextForSession(
  sessionId: string
): GenerationContext | undefined {
  return hooksMap().get(sessionId) ?? storage.getStore();
}

/**
 * Merge explicit options with ambient generation context.
 * Explicit args win; otherwise fall back to orchestrator-provided signal/onToken.
 */
export function mergeGenerateOptions(
  options?: GenerateOptions
): GenerateOptions {
  const ctx = getGenerationContext();
  return {
    signal: options?.signal ?? ctx?.signal,
    onToken: options?.onToken ?? ctx?.onToken,
  };
}

/** Detect abort-related failures from fetch/SDK/DOMException. */
export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: string; message?: string; code?: string };
  if (err.name === 'AbortError' || err.code === 'ABORT_ERR') return true;
  const message = (err.message || '').toLowerCase();
  return (
    message.includes('aborted') ||
    message.includes('abort') ||
    message.includes('cancelled') ||
    message.includes('canceled')
  );
}
