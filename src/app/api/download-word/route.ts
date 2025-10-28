import { NextRequest, NextResponse } from 'next/server';
import { Document, Packer, Paragraph, HeadingLevel, AlignmentType } from 'docx';

interface DownloadRequest {
  title: string;
  idea: string;
  sections: {
    fact: string;
    domain: string;
    motivation: string;
    problemStatement: string;
    literatureSurvey: string;
    blockDiagram: string;
    proposedSolution: string;
    paperStructure: string;
  };
}

const sectionLabels = {
  fact: 'Fact',
  domain: 'Domain',
  motivation: 'Motivation',
  problemStatement: 'Problem Statement',
  literatureSurvey: 'Literature Survey',
  blockDiagram: 'Block Diagram',
  proposedSolution: 'Proposed Solution & Results',
  paperStructure: 'Paper Structure'
};

export async function POST(request: NextRequest) {
  try {
    const { title, idea, sections } = await request.json() as DownloadRequest;

    const doc = new Document({
      sections: [
        {
          children: [
            // Title
            new Paragraph({
              text: title,
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 }
            }),

            // Original Idea
            new Paragraph({
              text: 'Original Idea',
              heading: HeadingLevel.HEADING_2,
              spacing: { before: 200, after: 200 }
            }),

            new Paragraph({
              text: idea,
              spacing: { after: 400 }
            }),

            // Sections
            ...(Object.entries(sections).flatMap(([key, value]) => [
              new Paragraph({
                text: sectionLabels[key as keyof typeof sectionLabels],
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 200, after: 200 }
              }),

              new Paragraph({
                text: value || 'No content generated',
                spacing: { after: 400 }
              })
            ]))
          ]
        }
      ]
    });

    const buffer = await Packer.toBuffer(doc);

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${title.replace(/\s+/g, '_')}_research_idea.docx"`
      }
    });

  } catch (error: any) {
    console.error('Word download error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to generate Word document' },
      { status: 500 }
    );
  }
}