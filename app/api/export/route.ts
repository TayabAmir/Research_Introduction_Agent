// app/api/export/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { Packer } from 'docx';
import { generateDocument } from '@/lib/document/generator';

/**
 * Export endpoint for downloading generated research introduction as .docx
 */

export async function POST(req: NextRequest) {
  try {
    const { sections, userInput } = await req.json();

    if (!sections || !Array.isArray(sections)) {
      return NextResponse.json(
        { error: 'Sections array is required' },
        { status: 400 }
      );
    }

    if (!userInput) {
      return NextResponse.json(
        { error: 'User input is required' },
        { status: 400 }
      );
    }

    console.log('[API/Export] Generating document for:', userInput.topic);

    // Generate the document
    const doc = generateDocument(sections, userInput);

    // Convert to buffer
    const buffer = await Packer.toBuffer(doc);

    // Generate filename
    const filename = `research-intro-${userInput.topic.toLowerCase().replace(/\s+/g, '-')}.docx`;

    // Return as downloadable file
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': buffer.length.toString(),
      },
    });

  } catch (error) {
    console.error('[API/Export] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate document' },
      { status: 500 }
    );
  }
}