// Kiro Testbrief - Design Parser
// Extracts interface definitions, data model descriptions, and error handling
// sections from a design.md file.

import type { DesignInfo } from '../types.js';

interface Section {
  heading: string;
  level: number;
  content: string[];
}

/**
 * Parses a design.md file content and extracts relevant subsections for testing.
 */
export function parseDesign(content: string): DesignInfo {
  const sections = extractSections(content);

  const interfaces = collectMatchingSections(sections, [
    /components?\s+and\s+interfaces?/i,
    /interfaces?/i,
    /api\s+contract/i,
    /tools?$/i,
  ]);

  const dataModels = collectMatchingSections(sections, [
    /data\s+models?/i,
    /entit(y|ies)/i,
    /schemas?/i,
    /types?$/i,
  ]);

  const errorHandling = collectMatchingSections(sections, [
    /error\s+handling/i,
    /errors?$/i,
    /failure\s+modes?/i,
    /resilien(ce|cy)/i,
  ]);

  return {
    interfaces,
    dataModels,
    errorHandling,
  };
}

// ─── Internal ──────────────────────────────────────────────────────────────

function extractSections(content: string): Section[] {
  const lines = content.split('\n');
  const sections: Section[] = [];

  let current: Section | null = null;
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');

    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      if (current) current.content.push(line);
      continue;
    }

    if (!inCodeBlock) {
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        if (current) sections.push(current);
        current = {
          heading: headingMatch[2].trim(),
          level: headingMatch[1].length,
          content: [],
        };
        continue;
      }
    }

    if (current) current.content.push(line);
  }

  if (current) sections.push(current);
  return sections;
}

function collectMatchingSections(sections: Section[], patterns: RegExp[]): string[] {
  const matched: string[] = [];

  for (const section of sections) {
    if (patterns.some(p => p.test(section.heading))) {
      const body = section.content.join('\n').trim();
      if (body.length > 0) {
        matched.push(`## ${section.heading}\n\n${body}`);
      } else {
        matched.push(`## ${section.heading}`);
      }
    }
  }

  return matched;
}
