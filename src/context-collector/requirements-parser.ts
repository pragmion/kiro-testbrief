// Kiro Testbrief - Requirements Parser
// Extracts acceptance criteria from a requirements.md file.

import type { AcceptanceCriterion } from '../types.js';
import { stableHash } from '../utils/hash.js';
import { detectEarsPattern } from './ears-pattern.js';

interface ParsedRequirement {
  id: string;
  title: string;
  criteria: string[];
}

/**
 * Parses a requirements.md file content into structured acceptance criteria.
 *
 * Expected format:
 *   ### Requirement N: Title
 *   #### Acceptance Criteria
 *   1. Criterion text
 *   2. Another criterion
 */
export function parseRequirements(content: string): AcceptanceCriterion[] {
  const requirements = extractRequirements(content);
  const criteria: AcceptanceCriterion[] = [];

  for (const req of requirements) {
    req.criteria.forEach((text, index) => {
      const criterionId = `${req.id}.${index + 1}`;
      const pattern = detectEarsPattern(text);
      criteria.push({
        id: criterionId,
        requirementId: req.id,
        requirementTitle: req.title,
        text,
        earsPattern: pattern.pattern,
        hash: stableHash(text),
      });
    });
  }

  return criteria;
}

// ─── Internal Parsing ──────────────────────────────────────────────────────

/**
 * Walks the file and emits all completed requirement blocks with their criteria.
 */
function extractRequirements(content: string): ParsedRequirement[] {
  const lines = content.split('\n');
  const result: ParsedRequirement[] = [];

  let current: ParsedRequirement | null = null;
  let inAcceptanceSection = false;
  let inCodeBlock = false;
  let pendingCriterion: string[] = [];

  const flushCriterion = () => {
    if (current && pendingCriterion.length > 0) {
      const text = pendingCriterion.join(' ').trim();
      if (text.length > 0) {
        current.criteria.push(text);
      }
      pendingCriterion = [];
    }
  };

  const closeRequirement = () => {
    flushCriterion();
    if (current) {
      result.push(current);
      current = null;
    }
    inAcceptanceSection = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    // "### Requirement N: Title"
    const reqMatch = trimmed.match(/^###\s+Requirement\s+(\d+(?:\.\d+)?)\s*:\s*(.+)$/i);
    if (reqMatch) {
      closeRequirement();
      current = {
        id: reqMatch[1],
        title: reqMatch[2].trim(),
        criteria: [],
      };
      continue;
    }

    // "#### Acceptance Criteria"
    if (/^####\s+Acceptance\s+Criteria/i.test(trimmed)) {
      flushCriterion();
      inAcceptanceSection = true;
      continue;
    }

    // Any other level-4+ heading ends the acceptance section
    if (inAcceptanceSection && /^####+\s+/.test(trimmed) && !/Acceptance\s+Criteria/i.test(trimmed)) {
      flushCriterion();
      inAcceptanceSection = false;
      continue;
    }

    if (!inAcceptanceSection || !current) continue;

    // Numbered list item: "1. text" or "1) text"
    const listMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (listMatch) {
      flushCriterion();
      pendingCriterion.push(listMatch[1].trim());
      continue;
    }

    // Continuation of a multi-line criterion
    if (pendingCriterion.length > 0) {
      if (trimmed.length === 0) {
        flushCriterion();
      } else if (/^#+\s/.test(trimmed) || /^[-*]\s/.test(trimmed)) {
        flushCriterion();
      } else {
        pendingCriterion.push(trimmed);
      }
    }
  }

  closeRequirement();
  return result;
}
