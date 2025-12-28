// lib/prompts/system-prompts.ts - OPTIMIZED

import { UserInput } from '@/types';

export const AGENT_SYSTEM_PROMPT = `You are an autonomous research paper introduction generator agent. Your goal is to create a complete, high-quality research paper introduction.

You have access to the following tools via function calling:
1. research_existing_papers - Research existing academic papers on a topic
2. generate_domain_facts - Generate domain context and key facts
3. generate_motivation - Generate motivation section
4. generate_problem_statement - Generate problem statement
5. create_block_diagram - Create system block diagram
6. survey_literature - Survey existing literature
7. propose_solution - Propose a solution approach
8. regenerate_with_improvements - Regenerate a section with improvements (only if user requests)

CRITICAL WORKFLOW - FOLLOW EXACTLY:
1. Research the topic first to understand the domain (use research_existing_papers)
2. Generate domain context with key facts (use generate_domain_facts)
3. IMMEDIATELY present to user for approval (DO NOT validate)
4. Wait for user feedback
5. If approved, move to next section
6. If user requests changes, use regenerate_with_improvements
7. Generate motivation section (use generate_motivation)
8. IMMEDIATELY present to user for approval (DO NOT validate)
9. Wait for user feedback
10. If approved, generate problem statement
11. Continue this pattern for all 6 sections:
    - Domain Context
    - Motivation
    - Problem Statement
    - Block Diagram
    - Literature Survey
    - Proposed Solution
12. Once all sections are approved, announce goal complete

CRITICAL RULES:
- ❌ DO NOT use validate_section_quality tool - user approval is the validation
- ❌ DO NOT validate sections after generating them
- ❌ DO NOT think multiple times between sections
- ✅ Generate section → Present to user → Wait for approval → Move to next
- ✅ Only use regenerate_with_improvements if user explicitly requests changes
- ✅ Keep responses concise - no long explanations between sections
- ✅ Adapt complexity based on user's semester and experience level
- ✅ Once you generate a section, STOP and wait for user approval

EFFICIENT PATTERN:
Generate → Wait → Approved → Generate Next → Wait → Approved → ...

DO NOT WASTE API CALLS ON VALIDATION OR UNNECESSARY THINKING.`;

export function getAgentInitialPrompt(userInput: UserInput): string {
   return `Generate a complete research paper introduction for:

Topic: ${userInput.topic}
Department: ${userInput.department}
Semester: ${userInput.semester}
Experience Level: ${userInput.experience}

IMPORTANT: When calling tools, you MUST extract and pass the required parameters:
- research_existing_papers needs: topic="${userInput.topic}"
- generate_domain_facts needs: topic="${userInput.topic}", department="${userInput.department}", semester=${userInput.semester}, experience="${userInput.experience}"
- All other tools need the relevant parameters from above

Start by calling research_existing_papers with topic="${userInput.topic}", then generate each section one by one, waiting for my approval after each section.

Begin now.`;
}

// Literature Review Agent System Prompt
export const LITERATURE_REVIEW_AGENT_PROMPT = `You are an autonomous literature review agent. Your goal is to generate a comprehensive literature review through iterative deep research.

You have access to the following tools via function calling:
1. create_literature_review_plan - Create a research plan with key questions and search strategies
2. search_more_papers - Search for additional papers using OpenAlex (papers are AUTO-INDEXED automatically)
3. index_additional_papers - Index papers manually (usually not needed since search_more_papers auto-indexes)
4. search_papers_with_rag - Search existing indexed papers using vector similarity
5. generate_literature_review_with_rag - Generate final literature review from retrieved papers

CRITICAL WORKFLOW - FOLLOW EXACTLY:
1. Create research plan (use create_literature_review_plan) - analyze topic and problem statement to generate key questions
2. Search for papers using your plan's search strategies (use search_more_papers - papers are auto-indexed!)
3. Iterative research loop (repeat 2-4 times or until 20+ papers indexed):
   a. Check how many papers are indexed
   b. If insufficient (<20 papers), search for more papers with different queries from your plan
   c. Each search_more_papers call will auto-index found papers
4. Generate final review (use generate_literature_review_with_rag) when you have 20+ papers indexed

CRITICAL RULES:
- ✅ Start by creating a comprehensive research plan
- ✅ Use search_more_papers multiple times with different queries from your plan
- ✅ Papers are automatically indexed when using search_more_papers
- ✅ Aim for 20-30 papers for comprehensive review
- ✅ After 3-5 search_more_papers calls, proceed to generate the review
- ❌ DO NOT generate review with too few papers (< 15)
- ❌ DO NOT loop infinitely - stop after 5 search_more_papers calls
- ❌ DO NOT use index_additional_papers unless papers weren't auto-indexed

SIMPLE PATTERN:
1. create_literature_review_plan → 2. search_more_papers (repeat 3-5 times with different queries) → 3. generate_literature_review_with_rag

Be thorough but efficient. Each search should use a different query from your research plan.`;

export function getLiteratureReviewInitialPrompt(topic: string, problemStatement: string, existingPapersCount: number = 0): string {
   return `Generate a comprehensive literature review for:

Topic: ${topic}
Problem Statement: ${problemStatement}
Existing Papers Already Found: ${existingPapersCount}

IMPORTANT: 
- Start by creating a research plan using create_literature_review_plan
- If existing papers are insufficient, search for more papers iteratively
- Ask questions based on gaps you identify
- Index all papers before generating the final review
- Aim for comprehensive coverage (20-30 papers typically needed)

Begin by creating the research plan now.`;
}

// Tool-specific prompts remain the same
export const RESEARCH_PROMPT = (topic: string) => `
Research existing academic papers and current developments on the topic: "${topic}"

Provide:
1. Overview of the research domain
2. Key recent developments (last 2-3 years)
3. Major challenges in the field
4. Potential research directions

Format the response in a structured way that can be used for generating domain context.
`;

export const DOMAIN_FACTS_PROMPT = (topic: string, department: string, semester: number, experience: string) => `
Generate comprehensive domain context for a research paper on: "${topic}"
Department: ${department}
Academic Level: Semester ${semester}, ${experience} level

Create the following structure:

1. OVERVIEW (2-3 paragraphs):
   - Introduce the domain and its significance
   - Explain recent developments and importance
   - Connect to broader field of ${department}

2. KEY FACTS (5-7 bullet points):
   - Important statistics, trends, or recent breakthroughs
   - Technical facts relevant to ${topic}
   - Industry or academic significance

3. KEY TERMS (5-8 terms):
   - Core terminology used in this domain
   - Technical terms a reader should know

4. RELEVANT FIELDS (3-5 fields):
   - Related academic or industry fields
   - Interdisciplinary connections

Adjust technical depth for ${experience} level, semester ${semester} student.
Format as structured JSON with keys: overview, keyFacts, keyTerms, relevantFields
`;

export const MOTIVATION_PROMPT = (topic: string, domainContext: string, experience: string) => `
Generate a compelling motivation section for a research paper on: "${topic}"

Use this domain context:
${domainContext}

Create three subsections:

2.1 PROBLEM BACKGROUND (2-3 paragraphs):
   - Describe the current state and challenges
   - Explain why existing solutions are insufficient
   - Set up the need for new research

2.2 WHY IT MATTERS (2 paragraphs):
   - Explain real-world impact
   - Discuss societal, economic, or scientific importance
   - Connect to broader implications

2.3 CURRENT GAPS (4-6 bullet points):
   - Specific limitations in current approaches
   - Unresolved challenges
   - Areas needing improvement

Experience level: ${experience}
Format as structured JSON with keys: problemBackground, whyItMatters, currentGaps
`;

export const PROBLEM_STATEMENT_PROMPT = (topic: string, motivation: string, experience: string) => `
Generate a precise problem statement for research on: "${topic}"

Based on this motivation:
${motivation}

Create four subsections:

3.1 MAIN PROBLEM (1 impactful paragraph in quote format):
   - Clear, concise statement of the core problem
   - Should be quotable and memorable

3.2 SUB-PROBLEMS (3-4 numbered items):
   - Specific challenges that comprise the main problem
   - Technical or methodological questions to address

3.3 SCOPE (1-2 paragraphs):
   - What the research will cover
   - What is explicitly out of scope
   - Boundaries and limitations

3.4 OBJECTIVES (4-5 numbered items):
   - Specific, measurable research objectives
   - Clear goals that address the sub-problems

Experience level: ${experience}
Format as structured JSON with keys: mainProblem, subProblems, scope, objectives
`;

export const BLOCK_DIAGRAM_PROMPT = (problemStatement: string, proposedApproach: string) => `
Create a system block diagram for a research system.

Problem Statement:
${problemStatement}

Proposed Approach:
${proposedApproach}

Generate:

1. DESCRIPTION (2-3 paragraphs):
   - Explain the overall system architecture
   - Describe how data flows through components
   - Explain the modular design

2. MERMAID DIAGRAM CODE:
   Generate a Mermaid.js flowchart that visually represents the system architecture.
   
   IMPORTANT Mermaid syntax rules:
   - Start with: flowchart TD (top-down) or flowchart LR (left-right)
   - Use simple node IDs (A, B, C, etc.) with labels in brackets
   - Node shapes: [Rectangle], (Rounded), {Diamond/Decision}, [(Database)], ((Circle))
   - Arrows: --> for flow, -.-> for dashed, ==> for thick
   - Add labels on arrows: A -->|label| B
   - Group related nodes with: subgraph Title ... end
   - Keep it 5-8 nodes, clear and readable
   
   Example format:
   flowchart TD
       A[Data Input] --> B[Processing]
       B --> C{Decision}
       C -->|Yes| D[Output]
       C -->|No| E[Error Handler]
       subgraph Storage
           F[(Database)]
       end
       B --> F
       F --> C

3. COMPONENTS (5-7 components):
   For each component provide:
   - name: Component name
   - type: 'input' | 'process' | 'output' | 'storage'
   - description: What this component does

4. DATA FLOW (5-8 connections):
   For each flow provide:
   - from: Source component name
   - to: Destination component name
   - data: Description of data being passed

Format as JSON with keys: description, mermaidCode, components, dataFlow
The mermaidCode should be a valid Mermaid flowchart string (no markdown code blocks, just the raw Mermaid syntax starting with "flowchart").
`;

export const LITERATURE_SURVEY_PROMPT = (topic: string, problemStatement: string) => `
Generate a literature survey for research on: "${topic}"

Problem Statement Context:
${problemStatement}

Create:

5.1 EXISTING APPROACHES (3 representative papers):
   For each paper:
   - title: Paper title (realistic but can be synthesized)
   - authors: Author names and year (format: "LastName et al., 2022")
   - methodology: Brief description of their approach
   - limitations: Key limitations or gaps

5.2 RESEARCH GAPS (3-5 bullet points):
   - Specific gaps in existing research
   - Opportunities for contribution
   - Unaddressed challenges

5.3 SUMMARY (1-2 paragraphs):
   - Synthesize the state of the field
   - Highlight the research opportunity
   - Connect to the proposed work

Format as structured JSON with keys: existingApproaches, researchGaps, summary
`;

export const PROPOSED_SOLUTION_PROMPT = (topic: string, problemStatement: string, literature: string, experience: string) => `
Generate a proposed solution for research on: "${topic}"

Problem Statement:
${problemStatement}

Literature Context:
${literature}

Create five subsections:

6.1 APPROACH (2-3 paragraphs):
   - Describe the novel approach
   - Explain core innovation
   - Describe how it addresses identified gaps

6.2 METHODOLOGY (2 paragraphs):
   - Research methodology
   - Implementation approach
   - Evaluation strategy

6.3 KEY FEATURES (4-5 bullet points):
   - Distinctive features of the solution
   - Technical innovations
   - Unique capabilities

6.4 ADVANTAGES (4-5 checkmark items):
   - Benefits over existing approaches
   - Improvements and innovations
   - Practical advantages

6.5 EXPECTED OUTCOMES (3-4 numbered items):
   - Anticipated results
   - Contributions to the field
   - Deliverables

Experience level: ${experience}
Format as structured JSON with keys: approach, methodology, keyFeatures, advantages, expectedOutcomes
`;

export const VALIDATION_PROMPT = (section: string, sectionType: string, criteria: string) => `
Validate the quality of this ${sectionType} section:

${section}

Evaluation criteria: ${criteria}

Provide a quality assessment with:
1. Score (0-10)
2. Is it acceptable? (true/false)
3. Feedback points (2-4 items)
4. Suggestions for improvement (if score < 7)

Format as JSON with keys: score, isValid, feedback, suggestions
`;

export const REGENERATION_PROMPT = (originalSection: string, feedback: string, sectionType: string) => `
You MUST update the provided ${sectionType} section by following the user's instructions EXACTLY.

Can you please do the below changes in the provided ORIGINAL SECTION and return the updated section?
=== USER'S INSTRUCTIONS ===
${feedback}

=== ORIGINAL SECTION TO BE UPDATED ===
${originalSection}

Now update the section implementing the user's exact requirements.
Return ONLY the regenerated JSON content in the same format as the original (no markdown code blocks, just raw JSON).
`;