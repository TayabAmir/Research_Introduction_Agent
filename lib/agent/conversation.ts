// lib/agent/conversation.ts

import { AgentMessage } from '@/types';

/**
 * Manages conversation history for the agent
 * Maintains context across multiple tool calls
 */
export class ConversationManager {
  private history: AgentMessage[];

  constructor(initialMessage?: string) {
    this.history = [];
    
    if (initialMessage) {
      this.addUserMessage(initialMessage);
    }
  }

  /**
   * Add a user message
   */
  addUserMessage(content: string) {
    this.history.push({
      role: 'user',
      content,
      timestamp: new Date(),
    });
  }

  /**
   * Add an assistant message
   */
  addAssistantMessage(
    content: string,
    functionCall?: { name: string; args: any; id?: string },
    geminiModelContent?: { role?: string; parts: any[] }
  ) {
    this.history.push({
      role: 'assistant',
      content,
      functionCall,
      geminiModelContent,
      timestamp: new Date(),
    });
  }

  /**
   * Add a function result
   */
  addFunctionResult(functionName: string, result: any, id?: string) {
    this.history.push({
      role: 'function',
      content: '',
      functionResult: {
        name: functionName,
        content: result,
        id,
      },
      timestamp: new Date(),
    });
  }

  /**
   * Get full conversation history
   */
  getHistory(): AgentMessage[] {
    return this.history;
  }

  /**
   * Get recent messages (last N)
   */
  getRecentMessages(count: number): AgentMessage[] {
    return this.history.slice(-count);
  }

  /**
   * Clear conversation history
   */
  clear() {
    this.history = [];
  }

  /**
   * Get conversation summary (for logging/debugging)
   */
  getSummary(): string {
    return this.history.map((msg, i) => {
      const time = msg.timestamp.toISOString();
      if (msg.role === 'function') {
        return `[${i}] ${time} FUNCTION_RESULT: ${msg.functionResult?.name}`;
      }
      if (msg.functionCall) {
        return `[${i}] ${time} ${msg.role.toUpperCase()}: ${msg.functionCall.name}()`;
      }
      return `[${i}] ${time} ${msg.role.toUpperCase()}: ${msg.content.substring(0, 50)}...`;
    }).join('\n');
  }

  /**
   * Export conversation to JSON
   */
  export(): string {
    return JSON.stringify(this.history, null, 2);
  }

  /**
   * Import conversation from JSON
   */
  import(json: string) {
    try {
      this.history = JSON.parse(json);
    } catch (error) {
      console.error('Failed to import conversation:', error);
      throw new Error('Invalid conversation JSON');
    }
  }
}