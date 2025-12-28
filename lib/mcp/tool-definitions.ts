// lib/mcp/tool-definitions.ts - FIXED: Removed validation tool

/**
 * Tool definitions for OpenRouter-compatible function calling
 * These define what tools the agent can use
 */
export const TOOL_DEFINITIONS: Array<{
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
}> = [
    {
      name: 'research_existing_papers',
      description: 'Research existing academic papers and current developments on a topic',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic to investigate',
          },
        },
        required: ['topic'],
      },
    },
    {
      name: 'generate_domain_facts',
      description: 'Generate comprehensive domain context and key facts for a research topic',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic',
          },
          department: {
            type: 'string',
            description: 'Academic department (e.g., Computer Science)',
          },
          semester: {
            type: 'number',
            description: 'Semester number (1-8)',
          },
          experience: {
            type: 'string',
            description: 'Experience level',
            enum: ['beginner', 'intermediate', 'advanced'],
          },
        },
        required: ['topic', 'department', 'semester', 'experience'],
      },
    },
    {
      name: 'generate_motivation',
      description: 'Generate a compelling motivation section explaining why the research matters',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic',
          },
          domainContext: {
            type: 'string',
            description: 'Previously generated domain context',
          },
          experience: {
            type: 'string',
            description: 'Experience level',
            enum: ['beginner', 'intermediate', 'advanced'],
          },
        },
        required: ['topic', 'domainContext', 'experience'],
      },
    },
    {
      name: 'generate_problem_statement',
      description: 'Generate a precise problem statement for the research',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic',
          },
          motivation: {
            type: 'string',
            description: 'Previously generated motivation section',
          },
          experience: {
            type: 'string',
            description: 'Experience level',
            enum: ['beginner', 'intermediate', 'advanced'],
          },
        },
        required: ['topic', 'motivation', 'experience'],
      },
    },
    {
      name: 'create_block_diagram',
      description: 'Create a system block diagram description',
      parameters: {
        type: 'object' as const,
        properties: {
          problemStatement: {
            type: 'string',
            description: 'The problem statement',
          },
          proposedApproach: {
            type: 'string',
            description: 'Brief description of proposed approach (optional)',
          },
        },
        required: ['problemStatement'],
      },
    },
    {
      name: 'survey_literature',
      description: 'Generate a literature survey of existing research',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic',
          },
          problemStatement: {
            type: 'string',
            description: 'The problem statement',
          },
        },
        required: ['topic', 'problemStatement'],
      },
    },
    {
      name: 'propose_solution',
      description: 'Propose a solution approach for the research problem',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'The research topic',
          },
          problemStatement: {
            type: 'string',
            description: 'The problem statement',
          },
          literature: {
            type: 'string',
            description: 'Literature survey findings',
          },
          experience: {
            type: 'string',
            description: 'Experience level',
            enum: ['beginner', 'intermediate', 'advanced'],
          },
        },
        required: ['topic', 'problemStatement', 'literature', 'experience'],
      },
    },
    {
      name: 'regenerate_with_improvements',
      description: 'Regenerate a section based on user feedback (ONLY use if user explicitly requests changes)',
      parameters: {
        type: 'object' as const,
        properties: {
          sectionType: {
            type: 'string',
            description: 'Type of section to regenerate',
            enum: [
              'domain_context',
              'motivation',
              'problem_statement',
              'block_diagram',
              'literature_survey',
              'proposed_solution',
            ],
          },
          originalContent: {
            type: 'string',
            description: 'Original section content as JSON',
          },
          feedback: {
            type: 'string',
            description: 'User feedback on what to improve',
          },
          context: {
            type: 'string',
            description: 'Additional context if needed (optional)',
          },
        },
        required: ['sectionType', 'originalContent', 'feedback'],
      },
    },
    {
      name: 'create_literature_review_plan',
      description: 'Create a comprehensive research plan for literature review - generates key questions, search strategies, and focus areas',
      parameters: {
        type: 'object' as const,
        properties: {
          topic: {
            type: 'string',
            description: 'Research topic',
          },
          problemStatement: {
            type: 'string',
            description: 'Problem statement to guide the research plan',
          },
          existingPapersCount: {
            type: 'number',
            description: 'Number of papers already found (optional)',
          },
        },
        required: ['topic', 'problemStatement'],
      },
    },
    {
      name: 'search_more_papers',
      description: 'Search for additional papers using OpenAlex and other sources - allows iterative paper discovery based on research questions',
      parameters: {
        type: 'object' as const,
        properties: {
          query: {
            type: 'string',
            description: 'Search query to find relevant papers',
          },
          maxResults: {
            type: 'number',
            description: 'Maximum number of papers to return (default: 20)',
          },
          sources: {
            type: 'array',
            description: 'Sources to search (default: ["openalex"])',
            items: { type: 'string' },
          },
        },
        required: ['query'],
      },
    },
    // ❌ REMOVED: validate_section_quality 
    // ❌ REMOVED: get_user_feedback (user feedback happens via UI, not tool)
  ];