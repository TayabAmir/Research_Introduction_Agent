import { NextRequest, NextResponse } from 'next/server';
import { 
  Document, 
  Packer, 
  Paragraph, 
  HeadingLevel, 
  AlignmentType,
  TextRun,
  UnderlineType,
  BorderStyle
} from 'docx';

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

// Academic thesis-style section mapping
const sectionMapping = {
  fact: { chapter: 1, title: '1. BACKGROUND AND SIGNIFICANCE', subsection: '1.1 Key Facts' },
  domain: { chapter: 1, title: '1. BACKGROUND AND SIGNIFICANCE', subsection: '1.2 Research Domain' },
  motivation: { chapter: 1, title: '1. BACKGROUND AND SIGNIFICANCE', subsection: '1.3 Motivation' },
  problemStatement: { chapter: 2, title: '2. PROBLEM STATEMENT', subsection: '2.1 Problem Definition' },
  literatureSurvey: { chapter: 3, title: '3. LITERATURE REVIEW', subsection: '3.1 Related Work' },
  blockDiagram: { chapter: 4, title: '4. PROPOSED METHODOLOGY', subsection: '4.1 System Architecture' },
  proposedSolution: { chapter: 4, title: '4. PROPOSED METHODOLOGY', subsection: '4.2 Solution Approach' },
  paperStructure: { chapter: 5, title: '5. THESIS ORGANIZATION', subsection: '5.1 Chapter Outline' }
};

// Helper function to split text into paragraphs
function createParagraphsFromText(text: string, isBody: boolean = true): Paragraph[] {
  const paragraphs = text.split('\n').filter(p => p.trim().length > 0);
  
  return paragraphs.map(p => 
    new Paragraph({
      text: p.trim(),
      spacing: { 
        after: isBody ? 200 : 150,
        before: isBody ? 100 : 0,
        line: 360 // 1.5 line spacing
      },
      alignment: AlignmentType.JUSTIFIED,
      indent: { firstLine: 720 } // First line indent for academic style
    })
  );
}

export async function POST(request: NextRequest) {
  try {
    const { title, idea, sections } = await request.json() as DownloadRequest;

    // Group sections by chapter
    const chapterSections: { [key: number]: Array<{ key: string; value: string; subsection: string }> } = {};
    
    Object.entries(sections).forEach(([key, value]) => {
      const mapping = sectionMapping[key as keyof typeof sectionMapping];
      if (!chapterSections[mapping.chapter]) {
        chapterSections[mapping.chapter] = [];
      }
      chapterSections[mapping.chapter].push({ key, value, subsection: mapping.subsection });
    });

    // Create document children
    const docChildren: Paragraph[] = [];

    // Title Page
    docChildren.push(
      new Paragraph({
        text: title.toUpperCase(),
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 400, before: 2000 },
        bold: true
      }),
      new Paragraph({
        text: '',
        spacing: { after: 400 }
      }),
      new Paragraph({
        text: 'A Research Proposal',
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 }
      }),
      new Paragraph({
        text: 'For',
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 }
      }),
      new Paragraph({
        text: 'Master of Science in Computer Science',
        alignment: AlignmentType.CENTER,
        spacing: { after: 800 },
        bold: true
      }),
      new Paragraph({
        text: '',
        spacing: { after: 1200 }
      }),
      new Paragraph({
        text: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 }
      }),
      
      // Page break
      new Paragraph({
        text: '',
        pageBreakBefore: true
      })
    );

    // Abstract / Original Idea
    docChildren.push(
      new Paragraph({
        text: 'ABSTRACT',
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 400, before: 200 },
        bold: true
      }),
      new Paragraph({
        text: idea,
        spacing: { after: 600 },
        alignment: AlignmentType.JUSTIFIED,
        indent: { left: 720, right: 720 }
      }),
      
      // Page break
      new Paragraph({
        text: '',
        pageBreakBefore: true
      })
    );

    // Generate chapters
    const chapterTitles: { [key: number]: string } = {
      1: '1. BACKGROUND AND SIGNIFICANCE',
      2: '2. PROBLEM STATEMENT',
      3: '3. LITERATURE REVIEW',
      4: '4. PROPOSED METHODOLOGY',
      5: '5. THESIS ORGANIZATION'
    };

    Object.keys(chapterSections).sort().forEach(chapterNum => {
      const chapter = parseInt(chapterNum);
      const sectionsInChapter = chapterSections[chapter];
      
      // Chapter title (only once per chapter)
      docChildren.push(
        new Paragraph({
          text: chapterTitles[chapter],
          heading: HeadingLevel.HEADING_1,
          spacing: { after: 400, before: 400 },
          bold: true,
          pageBreakBefore: chapter > 1 // Page break before each chapter except first
        })
      );

      // Add all subsections for this chapter
      sectionsInChapter.forEach(({ key, value, subsection }) => {
        // Subsection heading
        docChildren.push(
          new Paragraph({
            text: subsection,
            heading: HeadingLevel.HEADING_2,
            spacing: { after: 300, before: 300 },
            bold: true
          })
        );

        // Subsection content
        docChildren.push(...createParagraphsFromText(value || 'Content not generated.'));
      });
    });

    // Create the document
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              margin: {
                top: 1440,    // 1 inch
                right: 1440,  // 1 inch
                bottom: 1440, // 1 inch
                left: 1440    // 1 inch
              }
            }
          },
          children: docChildren
        }
      ]
    });

    const buffer = await Packer.toBuffer(doc);

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${title.replace(/\s+/g, '_')}_Research_Proposal.docx"`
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