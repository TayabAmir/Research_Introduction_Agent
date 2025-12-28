// lib/mcp/tools/json-utils.ts

/**
 * Clean JSON response from LLM, handling various markdown code block formats
 * and extracting JSON from text that may contain explanatory content
 */
export function cleanJsonResponse(response: string): string {
  let cleaned = response.trim();
  
  // Remove markdown code blocks (handle various formats)
  cleaned = cleaned.replace(/^```json\s*/i, '');
  cleaned = cleaned.replace(/^```\s*/g, '');
  cleaned = cleaned.replace(/\s*```$/g, '');
  cleaned = cleaned.replace(/^json\s*\n?/i, '');
  
  // Extract JSON object/array from text that might have explanatory content
  // Find the first { or [ and extract the complete JSON structure
  const findJsonStart = (text: string): number => {
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '{' || text[i] === '[') {
        return i;
      }
    }
    return -1;
  };
  
  const extractJson = (text: string, start: number): string | null => {
    let depth = 0;
    let inString = false;
    let escapeNext = false;
    const startChar = text[start];
    const endChar = startChar === '{' ? '}' : ']';
    
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      
      if (escapeNext) {
        escapeNext = false;
        continue;
      }
      
      if (char === '\\') {
        escapeNext = true;
        continue;
      }
      
      if (char === '"') {
        inString = !inString;
        continue;
      }
      
      if (!inString) {
        if (char === startChar) {
          depth++;
        } else if (char === endChar) {
          depth--;
          if (depth === 0) {
            return text.substring(start, i + 1);
          }
        }
      }
    }
    
    return null;
  };
  
  const jsonStart = findJsonStart(cleaned);
  if (jsonStart !== -1) {
    const extracted = extractJson(cleaned, jsonStart);
    if (extracted) {
      cleaned = extracted;
    }
  }
  
  // Fix unescaped control characters in JSON strings
  // Only fix characters that are actually unescaped (not preceded by \)
  cleaned = cleaned.replace(/"((?:[^"\\]|\\.)*)"/g, (match, content) => {
    // Check if there are unescaped control characters
    let needsFixing = false;
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '\\') {
        i++; // Skip escaped character
        continue;
      }
      const code = content.charCodeAt(i);
      if (code >= 0 && code <= 31 && code !== 9 && code !== 10 && code !== 13) {
        // Control character that's not tab, newline, or carriage return
        needsFixing = true;
        break;
      }
      if (code === 10 || code === 13) {
        // Newline or carriage return - check if it's escaped
        if (i === 0 || content[i - 1] !== '\\') {
          needsFixing = true;
          break;
        }
      }
    }
    
    if (needsFixing) {
      // Rebuild the string with proper escaping
      let escaped = '';
      for (let i = 0; i < content.length; i++) {
        const char = content[i];
        if (char === '\\') {
          // Preserve existing escape sequences
          if (i + 1 < content.length) {
            escaped += char + content[i + 1];
            i++;
            continue;
          }
        }
        const code = char.charCodeAt(0);
        if (code >= 0 && code <= 31) {
          // Escape control characters
          if (code === 9) escaped += '\\t';
          else if (code === 10) escaped += '\\n';
          else if (code === 13) escaped += '\\r';
          else if (code === 12) escaped += '\\f';
          else if (code === 8) escaped += '\\b';
          else {
            escaped += '\\u' + ('0000' + code.toString(16)).slice(-4);
          }
        } else {
          escaped += char;
        }
      }
      return `"${escaped}"`;
    }
    
    return match;
  });
  
  return cleaned.trim();
}

