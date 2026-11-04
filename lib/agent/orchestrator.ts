// lib/agent/orchestrator.ts - FIXED: Prevents duplicate section generation

import { getLLMProvider } from '@/lib/llm';
import { ConversationManager } from './conversation';
import { getMCPServer } from '@/lib/mcp';
import { getSessionManager } from './session-manager';
import { AGENT_SYSTEM_PROMPT, getAgentInitialPrompt } from '@/lib/prompts/system-prompts';
import { UserInput, AgentState, Section } from '@/types';
import {
  isAbortError,
  runWithGenerationContext,
  getStreamEventBus,
} from '@/lib/streaming';

export class AgenticOrchestrator {
  private llmProvider = getLLMProvider();
  private mcpServer: ReturnType<typeof getMCPServer>;
  private conversation: ConversationManager;
  private state: AgentState;
  private maxIterations = 50;
  private sessionId: string;

  constructor(userInput: UserInput, sessionId: string, existingState?: AgentState) {
    this.sessionId = sessionId;
    // Create session-specific MCP server for session isolation
    this.mcpServer = getMCPServer(sessionId);
    
    if (existingState) {
      console.log('[Agent] 🔄 Restoring state:', sessionId);
      
      this.state = existingState;
      this.conversation = new ConversationManager();
      
      if (existingState.conversationHistory && existingState.conversationHistory.length > 0) {
        this.conversation.import(JSON.stringify(existingState.conversationHistory));
        console.log('[Agent] 💬 Restored', existingState.conversationHistory.length, 'messages');
      }
    } else {
      console.log('[Agent] 🆕 Creating new state:', sessionId);
      this.conversation = new ConversationManager();
      this.state = {
        goal: 'Generate complete research paper introduction',
        currentStep: 'initializing',
        conversationHistory: [],
        generatedSections: [],
        userInput,
        status: 'idle',
      };
    }
  }

  async execute(): Promise<AgentState> {
    console.log('[Agent] 🚀 Starting/Resuming...');
    console.log('[Agent] 📍 Step:', this.state.currentStep);
    console.log('[Agent] 📊 Sections:', this.state.generatedSections.length);
    
    // ✅ FIX 1: Check if we have unapproved sections FIRST
    const unapprovedSections = this.state.generatedSections.filter(
      s => s.status === 'awaiting_feedback'
    );
    
    if (unapprovedSections.length > 0) {
      console.log('[Agent] ⏸️ Waiting for user approval on', unapprovedSections.length, 'sections');
      this.state.status = 'awaiting_user';
      this.persistState();
      return this.getState();
    }
    
    // ✅ NEW: Check for sections that need regeneration with user feedback
    const regeneratingSections = this.state.generatedSections.filter(
      s => s.status === 'regenerating'
    );
    
    if (regeneratingSections.length > 0) {
      const sectionToRegenerate = regeneratingSections[0];
      const userFeedback = (sectionToRegenerate.metadata as any)?.userFeedback || 'Improve this section';
      
      console.log('[Agent] 🔄 Regenerating section with user feedback:', sectionToRegenerate.type);
      console.log('[Agent] 💬 User feedback:', userFeedback);
      
      this.state.status = 'thinking';

      const sessionManager = getSessionManager();
      const streamBus = getStreamEventBus();
      const signal = sessionManager.getAbortSignal(this.sessionId);
      const toolName = 'regenerate_with_improvements';

      streamBus.emit(this.sessionId, {
        type: 'tool_start',
        toolName,
        status: 'executing_tool',
        currentStep: `executing_${toolName}`,
      });
      
      // Directly call regenerate_with_improvements tool (streamed + cancellable)
      const regenerateResult = await runWithGenerationContext(
        {
          sessionId: this.sessionId,
          toolName,
          signal,
          onToken: (token) => {
            streamBus.emit(this.sessionId, {
              type: 'token',
              toolName,
              content: token,
            });
          },
        },
        () =>
          this.mcpServer.executeTool(toolName, {
            sectionType: sectionToRegenerate.type,
            originalContent: sectionToRegenerate.content,
            feedback: userFeedback,
            context: `Topic: ${this.state.userInput.topic}, Department: ${this.state.userInput.department}`,
          })
      );

      streamBus.emit(this.sessionId, {
        type: 'tool_end',
        toolName,
        status: regenerateResult.success ? 'executing_tool' : 'error',
        message: regenerateResult.success ? undefined : regenerateResult.error,
      });
      
      if (regenerateResult.success && regenerateResult.data) {
        // Update the section with regenerated content (modifies in place)
        this.updateStateFromToolResult('regenerate_with_improvements', regenerateResult.data, sectionToRegenerate.type);
        
        // The section was updated in place, so sectionToRegenerate still points to the correct object
        // Clear the user feedback from metadata since regeneration is complete
        if (sectionToRegenerate.metadata) {
          delete (sectionToRegenerate.metadata as any).userFeedback;
          delete (sectionToRegenerate.metadata as any).requestedChanges;
        }
        
        console.log('[Agent] ✅ Section regenerated with improvements, new content applied');
      } else {
        console.error('[Agent] ❌ Regeneration failed:', regenerateResult.error);
        // Fallback: set back to awaiting_feedback so user can try again
        sectionToRegenerate.status = 'awaiting_feedback';
        // Clear the feedback so user can provide new feedback
        if (sectionToRegenerate.metadata) {
          delete (sectionToRegenerate.metadata as any).userFeedback;
          delete (sectionToRegenerate.metadata as any).requestedChanges;
        }
      }
      
      this.state.status = 'awaiting_user';
      this.persistState();
      streamBus.emit(this.sessionId, {
        type: 'done',
        status: this.state.status,
        currentStep: this.state.currentStep,
      });
      return this.getState();
    }
    
    this.state.status = 'thinking';
    
    // Add system prompt ONLY if conversation is empty
    if (this.conversation.getHistory().length === 0) {
      const systemMessage = AGENT_SYSTEM_PROMPT;
      const initialPrompt = getAgentInitialPrompt(this.state.userInput);
      this.conversation.addUserMessage(`${systemMessage}\n\n${initialPrompt}`);
      console.log('[Agent] 📝 Added system prompt');
    } else {
      console.log('[Agent] ✅ Resuming (', this.conversation.getHistory().length, 'messages)');
      
      // ✅ FIX 2: Tell agent what sections are already done and which to generate next
      const approvedSections = this.state.generatedSections
        .filter(s => s.status === 'approved')
        .map(s => s.type);
      
      if (approvedSections.length > 0) {
        console.log('[Agent] 📋 Already approved:', approvedSections.join(', '));
        
        // Define section order
        const sectionOrder: string[] = [
          'domain_context',
          'motivation',
          'problem_statement',
          'block_diagram',
          'literature_survey',
          'proposed_solution'
        ];
        
        // Find the next section to generate
        const nextSectionIndex = sectionOrder.findIndex(type => !approvedSections.includes(type));
        const nextSection = nextSectionIndex !== -1 ? sectionOrder[nextSectionIndex] : null;
        
        if (nextSection) {
          const sectionNames: Record<string, string> = {
            'domain_context': 'Domain Context',
            'motivation': 'Motivation',
            'problem_statement': 'Problem Statement',
            'block_diagram': 'Block Diagram',
            'literature_survey': 'Literature Survey',
            'proposed_solution': 'Proposed Solution'
          };
          
          const toolMap: Record<string, string> = {
            'domain_context': 'generate_domain_facts',
            'motivation': 'generate_motivation',
            'problem_statement': 'generate_problem_statement',
            'block_diagram': 'create_block_diagram',
            'literature_survey': 'survey_literature',
            'proposed_solution': 'propose_solution'
          };
          
          console.log(`[Agent] ➡️ Next section to generate: ${sectionNames[nextSection]}`);
          
          this.conversation.addUserMessage(
            `IMPORTANT: The following sections have been approved: ${approvedSections.map(s => sectionNames[s] || s).join(', ')}. ` +
            `Now you MUST generate the ${sectionNames[nextSection]} section using the ${toolMap[nextSection]} tool. ` +
            `DO NOT regenerate already approved sections. ` +
            `Call ${toolMap[nextSection]} immediately to generate the next section.`
          );
        } else {
          // All sections done
          this.conversation.addUserMessage(
            `All sections have been approved. Announce that the goal is complete.`
          );
        }
      }
    }

    const existingIterations = Math.floor(this.conversation.getHistory().length / 2);
    let iterations = existingIterations;
    
    console.log(`[Agent] 🔢 Starting from iteration ${iterations}`);
    
    const sessionManager = getSessionManager();
    const streamBus = getStreamEventBus();

    try {
      while (iterations < this.maxIterations) {
        if (sessionManager.isAborted(this.sessionId)) {
          console.log('[Agent] 🛑 Aborted before iteration');
          this.state.status = 'error';
          this.state.error = 'Stopped by user';
          this.state.currentStep = 'stopped';
          this.persistState();
          break;
        }

        iterations++;
        console.log(`\n[Agent] 🔄 Iteration ${iterations}/${this.maxIterations}`);
        
        this.persistState();
        streamBus.emit(this.sessionId, {
          type: 'status',
          status: this.state.status,
          currentStep: this.state.currentStep,
        });
        
        try {
          const decision = await this.think();
          
          // ✅ FIX 3: Handle function call with duplicate check
          if (decision.functionCall) {
            const toolName = decision.functionCall.name;
            
            // Check if this is a generation tool that would create a duplicate
            const generationTools = [
              'generate_domain_facts',
              'generate_motivation',
              'generate_problem_statement',
              'create_block_diagram',
              'survey_literature',
              'propose_solution'
            ];
            
            if (generationTools.includes(toolName)) {
              const sectionTypeMap: Record<string, string> = {
                'generate_domain_facts': 'domain_context',
                'generate_motivation': 'motivation',
                'generate_problem_statement': 'problem_statement',
                'create_block_diagram': 'block_diagram',
                'survey_literature': 'literature_survey',
                'propose_solution': 'proposed_solution',
              };
              
              const sectionType = sectionTypeMap[toolName];
              
              // Check if this section already exists and is awaiting feedback or approved
              const existingSection = this.state.generatedSections.find(
                s => s.type === sectionType && 
                     (s.status === 'awaiting_feedback' || s.status === 'approved')
              );
              
              if (existingSection) {
                console.log(`[Agent] ⚠️ Section ${sectionType} already exists with status ${existingSection.status}`);
                console.log(`[Agent] 🚫 Skipping duplicate generation`);
                
                // Tell agent to move on
                this.conversation.addAssistantMessage(
                  `I notice the ${sectionType} section already exists. Moving to the next section.`
                );
                this.conversation.addUserMessage(
                  `Correct. Section ${sectionType} is already done. Generate the next section.`
                );
                continue; // Skip this iteration
              }
            }
            
            // ✅ FIX: Prevent repeated research calls
            if (toolName === 'research_existing_papers') {
              // Count how many times research has been called (including this one)
              const researchCalls = this.conversation.getHistory().filter(
                msg => msg.functionCall?.name === 'research_existing_papers'
              ).length;
              
              if (researchCalls > 0 && this.state.generatedSections.length === 0) {
                // Research already done, guide agent to generate first section
                console.log('[Agent] ⚠️ Research already completed, skipping duplicate call and guiding to generate domain context');
                this.conversation.addAssistantMessage(
                  'Research is already complete. I will now generate the Domain Context section using the research findings.'
                );
                this.conversation.addUserMessage(
                  'Proceed to generate the Domain Context section.'
                );
                continue; // Skip this tool call and let agent generate section
              }
            }
            
            this.state.status = 'executing_tool';
            await this.executeTool(decision.functionCall, {
              geminiModelContent: (decision as any).rawModelContent,
            });
            this.persistState();
            
            // ✅ FIX: After research completes, guide agent to generate first section
            // Gemini 3.6 requires the next request to end on a user turn, so always
            // pair assistant guidance with a user follow-up before the next think().
            if (toolName === 'research_existing_papers' && this.state.generatedSections.length === 0) {
              console.log('[Agent] 📋 Research complete, guiding to generate domain context');
              this.conversation.addAssistantMessage(
                'Research completed successfully. Now I will generate the Domain Context section based on the research findings.'
              );
              this.conversation.addUserMessage(
                'Proceed to generate the Domain Context section using generate_domain_facts.'
              );
            }
            
            // ✅ FIX 4: After generating, IMMEDIATELY check and stop
            const newUnapproved = this.state.generatedSections.filter(
              s => s.status === 'awaiting_feedback'
            );
            
            if (newUnapproved.length > 0) {
              console.log('[Agent] ⏸️ Section generated, waiting for user approval');
              this.state.status = 'awaiting_user';
              this.state.currentStep = 'awaiting_user_approval';
              this.persistState();
              break; // ← EXIT IMMEDIATELY, don't continue!
            }
            
            // Only continue if no sections need approval
            continue;
          }
          
          // Check if goal complete
          if (this.isGoalComplete(decision.text || '')) {
            console.log('[Agent] ✅ Goal achieved!');
            this.state.status = 'completed';
            this.state.currentStep = 'completed';
            this.persistState();
            break;
          }
          
          // Agent is thinking (text only, no tool call yet)
          // Gemini 3.6 forbids requests that end on a model turn, so add a user nudge.
          if (decision.text) {
            this.conversation.addAssistantMessage(decision.text);
            this.conversation.addUserMessage(
              'Continue. Call the next required tool now.'
            );
            this.state.currentStep = 'thinking';
            continue;
          }
          
        } catch (error: any) {
          if (isAbortError(error) || sessionManager.isAborted(this.sessionId)) {
            console.log('[Agent] 🛑 Generation aborted by user');
            this.state.status = 'error';
            this.state.error = 'Stopped by user';
            this.state.currentStep = 'stopped';
            this.persistState();
            streamBus.emit(this.sessionId, {
              type: 'stopped',
              message: 'Stopped by user',
              status: 'error',
              currentStep: 'stopped',
            });
            return this.getState();
          }

          console.error('[Agent] ❌ Iteration error:', error.message);
          
          // Check for rate limit with automatic retry
          if (this.isRateLimitError(error.message)) {
            const maxRetries = 5;
            const baseDelay = 2000; // 2 seconds
            
            if (!this.state.metadata) {
              this.state.metadata = {};
            }
            
            const retryCount = (this.state.metadata as any).rateLimitRetries || 0;
            
            if (retryCount < maxRetries) {
              // Exponential backoff: 2s, 4s, 8s, 16s, 32s
              const delay = baseDelay * Math.pow(2, retryCount);
              
              console.log(`[Agent] 🔄 Rate limit hit - retry ${retryCount + 1}/${maxRetries} after ${delay}ms`);
              (this.state.metadata as any).rateLimitRetries = retryCount + 1;
              
              // Wait before retrying
              await new Promise(resolve => setTimeout(resolve, delay));
              
              // Don't increment iteration counter, retry the same iteration
              iterations--;
              continue;
            } else {
              // Max retries reached
              console.error('[Agent] ❌ Max rate limit retries reached');
              this.state.error = 'Rate limit exceeded. Please try again later or use a different API key.';
              this.state.status = 'error';
              this.persistState();
              return this.getState();
            }
          }
          
          throw error;
        }
        
        // Reset retry counter on successful iteration
        if (this.state.metadata) {
          (this.state.metadata as any).rateLimitRetries = 0;
        }
      }
      
      if (iterations >= this.maxIterations) {
        console.warn('[Agent] ⚠️ Max iterations reached');
        this.state.error = 'Maximum iterations reached';
        this.state.status = 'error';
        this.persistState();
      }
      
    } catch (error: any) {
      if (isAbortError(error) || sessionManager.isAborted(this.sessionId)) {
        console.log('[Agent] 🛑 Execution aborted by user');
        this.state.error = 'Stopped by user';
        this.state.status = 'error';
        this.state.currentStep = 'stopped';
        this.persistState();
        streamBus.emit(this.sessionId, {
          type: 'stopped',
          message: 'Stopped by user',
          status: 'error',
          currentStep: 'stopped',
        });
      } else {
        console.error('[Agent] ❌ Execution error:', error);
        this.state.error = error.message;
        this.state.status = 'error';
        this.persistState();
        streamBus.emit(this.sessionId, {
          type: 'error',
          message: error.message,
          status: 'error',
        });
      }
    }
    
    console.log('[Agent] 🏁 Execution paused/complete');
    if (
      this.state.status === 'completed' ||
      this.state.status === 'awaiting_user'
    ) {
      streamBus.emit(this.sessionId, {
        type: 'done',
        status: this.state.status,
        currentStep: this.state.currentStep,
      });
    }
    return this.getState();
  }

  /**
   * Check if error is rate limit related
   */
  private isRateLimitError(message: string): boolean {
    return message.includes('rate limit') || 
           message.includes('quota') ||
           message.includes('429') ||
           message.includes('Resource exhausted') ||
           message.includes('Too Many Requests');
  }

  private persistState() {
    this.state.conversationHistory = this.conversation.getHistory();
    const sessionManager = getSessionManager();
    sessionManager.updateState(this.sessionId, { ...this.state });
  }

  /**
   * Ask the LLM which tool to call next (non-streaming function calling).
   * Passes AbortSignal so Stop also works while the model is "thinking".
   */
  private async think() {
    console.log('[Agent] 🧠 Thinking...');
    this.state.currentStep = 'thinking';
    
    const toolDefinitions = this.mcpServer.getToolDefinitions();
    const history = this.conversation.getHistory();
    const sessionManager = getSessionManager();
    const signal = sessionManager.getAbortSignal(this.sessionId);
    
    const response = await this.llmProvider.chat(history, toolDefinitions, { signal });
    return response;
  }

  /**
   * INTERVIEW: Bridge from agent tool call → live UI tokens
   * -------------------------------------------------------
   * When the model chooses e.g. generate_domain_facts:
   * 1. Emit tool_start (UI shows Streaming panel)
   * 2. Wrap tool execution in runWithGenerationContext
   *    - signal: session AbortSignal (Stop Generating)
   *    - onToken: each Gemini chunk → StreamEventBus → SSE → browser
   * 3. MCP tool code itself stays unchanged; it just calls llm.generate(prompt)
   * 4. Emit tool_end when finished; section_ready comes from updateStateFromToolResult
   */
  private async executeTool(
    functionCall: { name: string; args: any; id?: string },
    meta?: { geminiModelContent?: { role?: string; parts: any[] } }
  ) {
    const { name, args, id } = functionCall;
    
    console.log(`[Agent] 🛠️ Tool: ${name}`);
    this.state.currentStep = `executing_${name}`;
    
    // Add assistant message with function call (+ Gemini candidate for thought signatures)
    this.conversation.addAssistantMessage(
      `Calling ${name} function`,
      functionCall,
      meta?.geminiModelContent
    );

    const sessionManager = getSessionManager();
    const streamBus = getStreamEventBus();
    const signal = sessionManager.getAbortSignal(this.sessionId);

    // Tell the UI which section/tool is about to stream
    streamBus.emit(this.sessionId, {
      type: 'tool_start',
      toolName: name,
      status: 'executing_tool',
      currentStep: this.state.currentStep,
    });

    // Tools inherit onToken + AbortSignal via generation context (no tool code changes)
    const result = await runWithGenerationContext(
      {
        sessionId: this.sessionId,
        toolName: name,
        signal,
        onToken: (token) => {
          // Partial output path: token → bus → SSE → StreamingDraft
          streamBus.emit(this.sessionId, {
            type: 'token',
            toolName: name,
            content: token,
          });
        },
      },
      () => this.mcpServer.executeTool(name, args)
    );

    streamBus.emit(this.sessionId, {
      type: 'tool_end',
      toolName: name,
      status: result.success ? 'executing_tool' : 'error',
      message: result.success ? undefined : result.error,
    });
    
    if (!result.success) {
      console.error(`[Agent] ❌ Tool failed:`, result.error);
      this.conversation.addFunctionResult(
        name,
        {
          error: result.error,
          success: false,
        },
        id
      );
      return;
    }
    
    console.log(`[Agent] ✅ Tool success`);
    
    this.conversation.addFunctionResult(name, result.data, id);
    this.updateStateFromToolResult(name, result.data);
  }

  private updateStateFromToolResult(toolName: string, data: any, overrideSectionType?: string) {
    const sectionTypeMap: Record<string, string> = {
      'generate_domain_facts': 'domain_context',
      'generate_motivation': 'motivation',
      'generate_problem_statement': 'problem_statement',
      'create_block_diagram': 'block_diagram',
      'survey_literature': 'literature_survey',
      'propose_solution': 'proposed_solution',
    };
    
    // Use override section type for regeneration, otherwise use map
    const sectionType = overrideSectionType || sectionTypeMap[toolName];
    
    if (sectionType && data) {
      // 🔧 FIX: Safely handle data that might already be stringified
      let contentString: string;
      
      if (typeof data === 'string') {
        // Already a string, use as-is
        contentString = data;
      } else if (typeof data === 'object') {
        // Convert object to JSON string
        contentString = JSON.stringify(data, null, 2);
      } else {
        // Fallback for other types
        contentString = String(data);
      }
      
      const existingIndex = this.state.generatedSections.findIndex(
        s => s.type === sectionType
      );
      
      if (existingIndex >= 0) {
        // ✅ FIX: Update existing section IN PLACE - preserve the ID!
        const existingSection = this.state.generatedSections[existingIndex];
        console.log(`[Agent] 🔄 Updating section: ${sectionType} (ID: ${existingSection.id})`);
        
        existingSection.content = contentString;
        existingSection.status = 'awaiting_feedback';
        existingSection.metadata = {
          generatedAt: new Date(),
          regenerationCount: (existingSection.metadata?.regenerationCount || 0) + 1,
        };
        
        console.log(`[Agent] ✅ Section updated with new content (regeneration #${existingSection.metadata.regenerationCount})`);
      } else {
        // Create new section only if it doesn't exist
      const section: Section = {
        id: `${sectionType}_${Date.now()}`,
        type: sectionType as any,
        title: this.getSectionTitle(sectionType),
        content: contentString,
          status: 'awaiting_feedback',
        metadata: {
          generatedAt: new Date(),
            regenerationCount: 0,
        },
      };
      
        console.log(`[Agent] ➕ Added new section: ${sectionType}`);
        this.state.generatedSections.push(section);
      }

      const readySection = this.state.generatedSections.find(s => s.type === sectionType);
      if (readySection) {
        getStreamEventBus().emit(this.sessionId, {
          type: 'section_ready',
          toolName,
          sectionId: readySection.id,
          status: 'awaiting_user',
          currentStep: 'awaiting_user_approval',
        });
      }
    }
  }

  private getSectionTitle(sectionType: string): string {
    const titles: Record<string, string> = {
      'domain_context': '1. Domain Context',
      'motivation': '2. Motivation',
      'problem_statement': '3. Problem Statement',
      'block_diagram': '4. System Block Diagram',
      'literature_survey': '5. Literature Survey',
      'proposed_solution': '6. Proposed Solution',
    };
    
    return titles[sectionType] || sectionType;
  }

  private isGoalComplete(text: string): boolean {
    // Check if all sections are approved
    const allApproved = this.state.generatedSections.length === 6 &&
                       this.state.generatedSections.every(s => s.status === 'approved');
    
    if (allApproved) {
      return true;
    }
    
    const completionPhrases = [
      'goal achieved',
      'goal complete',
      'all sections approved',
      'research introduction complete',
      'generation complete',
    ];
    
    const lowerText = text.toLowerCase();
    return completionPhrases.some(phrase => lowerText.includes(phrase));
  }

  getState(): AgentState {
    this.state.conversationHistory = this.conversation.getHistory();
    return { ...this.state };
  }

  getSections(): Section[] {
    return [...this.state.generatedSections];
  }
}