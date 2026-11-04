// types/index.ts

// User Input Types
export interface UserInput {
  topic: string;
  department: string;
  semester: number;
  experience: 'beginner' | 'intermediate' | 'advanced';
}

// Section Types
export type SectionType =
  | 'domain_context'
  | 'motivation'
  | 'problem_statement'
  | 'block_diagram'
  | 'literature_survey'
  | 'literature_review'
  | 'proposed_solution';

export interface Section {
  id: string;
  type: SectionType;
  title: string;
  content: string;
  status: 'pending' | 'generating' | 'validating' | 'awaiting_feedback' | 'approved' | 'regenerating';
  metadata?: {
    generatedAt: Date;
    regenerationCount: number;
    validationScore?: number;
  };
}

// Domain Context Structure
export interface DomainContext {
  overview: string;
  keyFacts: string[];
  keyTerms: string[];
  relevantFields: string[];
}

// Motivation Structure
export interface Motivation {
  problemBackground: string;
  whyItMatters: string;
  currentGaps: string[];
}

// Problem Statement Structure
export interface ProblemStatement {
  mainProblem: string;
  subProblems: string[];
  scope: string;
  objectives: string[];
}

// Block Diagram Structure
export interface BlockDiagram {
  description: string;
  mermaidCode?: string; // Mermaid.js flowchart syntax for visual diagram
  components: {
    name: string;
    type: 'input' | 'process' | 'output' | 'storage';
    description: string;
  }[];
  dataFlow: {
    from: string;
    to: string;
    data: string;
  }[];
}

// Literature Survey Structure
export interface LiteratureSurvey {
  existingApproaches: {
    title: string;
    authors: string;
    year: number;
    methodology: string;
    limitations: string;
  }[];
  researchGaps: string[];
  summary: string;
}

// Proposed Solution Structure
export interface ProposedSolution {
  approach: string;
  methodology: string;
  keyFeatures: string[];
  advantages: string[];
  expectedOutcomes: string[];
}

// Agent Message Types
export interface AgentMessage {
  role: 'user' | 'assistant' | 'function';
  content: string;
  functionCall?: {
    name: string;
    args: any;
    /** Gemini 3+ function call id — must match functionResponse.id */
    id?: string;
  };
  functionResult?: {
    name: string;
    content: any;
    /** Echo of the Gemini functionCall.id */
    id?: string;
  };
  /**
   * Exact model candidate content from Gemini (includes thought signatures).
   * Preferred when rebuilding Gemini conversation history.
   */
  geminiModelContent?: {
    role?: string;
    parts: any[];
  };
  timestamp: Date;
}

// Agent State
export interface AgentState {
  goal: string;
  currentStep: string;
  conversationHistory: AgentMessage[];
  generatedSections: Section[];
  userInput: UserInput;
  status: 'idle' | 'thinking' | 'executing_tool' | 'awaiting_user' | 'completed' | 'error';
  error?: string;
  metadata?: Record<string, any>; // For storing retry counts, etc.
}

// MCP Tool Definition
export interface MCPTool {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, {
      type: string;
      description: string;
      enum?: string[];
    }>;
    required: string[];
  };
  handler: (args: any) => Promise<any>;
}

// Tool Execution Result
export interface ToolExecutionResult {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: {
    executionTime: number;
    toolName: string;
  };
}

// Quality Validation Result
export interface ValidationResult {
  isValid: boolean;
  score: number;
  feedback: string[];
  suggestions: string[];
}

// User Feedback
export interface UserFeedback {
  sectionId: string;
  approved: boolean;
  comments?: string;
  requestedChanges?: string[];
}

// Document Export Format
export interface ResearchDocument {
  metadata: {
    topic: string;
    department: string;
    semester: number;
    experience: string;
    generatedAt: Date;
  };
  sections: {
    domainContext: DomainContext;
    motivation: Motivation;
    problemStatement: ProblemStatement;
    blockDiagram: BlockDiagram;
    literatureSurvey: LiteratureSurvey;
    proposedSolution: ProposedSolution;
  };
}

// OpenRouter Function Call Types
export interface OpenRouterFunctionCall {
  name: string;
  args: Record<string, any>;
}

export interface OpenRouterResponse {
  text?: string;
  functionCall?: OpenRouterFunctionCall;
  finishReason: string;
}

// Gemini Function Call Types
export interface GeminiFunctionCall {
  name: string;
  args: Record<string, any>;
  id?: string;
}

export interface GeminiResponse {
  text?: string;
  functionCall?: GeminiFunctionCall;
  /** Preserve full model candidate for Gemini 3 thought signatures */
  rawModelContent?: {
    role?: string;
    parts: any[];
  };
  finishReason: string;
}

// Research Paper Types
export interface ResearchPaper {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  year?: number;
  venue?: string;
  url?: string;
  pdfUrl?: string;
  doi?: string;
  citations?: number;
  source: 'arxiv' | 'semantic_scholar' | 'pubmed' | 'ieee' | 'acm' | 'openalex';
  keywords?: string[];
  publishedDate?: string;
}

export interface PaperSearchResult {
  papers: ResearchPaper[];
  totalResults: number;
  query: string;
  sources: string[];
  searchTime: number;
}

// Literature Review Agent Types
export interface ResearchQuestion {
  question: string;
  status: 'pending' | 'researching' | 'answered';
  papersFound?: number;
}

export interface ResearchPlan {
  keyQuestions: string[];
  searchStrategies: string[];
  focusAreas: string[];
  expectedPaperCount: number;
  researchDepth: 'shallow' | 'moderate' | 'deep';
}

export interface SearchQuery {
  query: string;
  timestamp: Date;
  papersFound?: number;
  toolName: string;
}

export interface ToolExecutionResult {
  toolName: string;
  timestamp: Date;
  success: boolean;
  papersFound?: number;
  papersIndexed?: number;
  query?: string;
  executionTime?: number;
  error?: string;
}

export interface IterationSummary {
  iterationNumber: number;
  timestamp: Date;
  toolsUsed: string[];
  papersFound: number;
  papersIndexed: number;
  questionsAsked?: string[];
  status: string;
}

export interface LiteratureReviewAgentState extends AgentState {
  researchPlan?: ResearchPlan;
  questions: ResearchQuestion[];
  papersRetrieved: number;
  iterationCount: number;
  currentQuestion?: string;
  searchQueries: SearchQuery[];
  toolResults: ToolExecutionResult[];
  iterationSummaries: IterationSummary[];
  indexedPaperIds: string[];
}