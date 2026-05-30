// Kiro Testbrief - EARS Pattern Detection
// Detects the EARS (Easy Approach to Requirements Syntax) pattern of an
// acceptance criterion based on its leading keywords.

import type { EarsPattern, TestCategory, TestPriority } from '../types.js';

interface PatternRule {
  pattern: EarsPattern;
  matches: (text: string) => boolean;
  priority: TestPriority;
  category: TestCategory;
}

/** Tests if the text starts with a keyword (case-insensitive) followed by whitespace. */
function startsWithKeyword(text: string, keyword: string): boolean {
  const re = new RegExp(`^\\s*${keyword}\\s+`, 'i');
  return re.test(text);
}

/** Tests if the text contains multiple EARS keywords (complex pattern). */
function isComplex(text: string): boolean {
  const lowered = text.toLowerCase();
  let keywordCount = 0;
  for (const kw of ['when ', 'if ', 'while ', 'where ']) {
    if (lowered.includes(kw)) keywordCount++;
  }
  return keywordCount >= 2;
}

const PATTERN_RULES: PatternRule[] = [
  // Order matters: check complex first, then specific patterns
  {
    pattern: 'unwanted-behavior',
    matches: (t) => startsWithKeyword(t, 'IF') && /\bTHEN\b/i.test(t),
    priority: 'Mittel',
    category: 'Fehlerbehandlung',
  },
  {
    pattern: 'event-driven',
    matches: (t) => startsWithKeyword(t, 'WHEN') && /\bTHEN\b/i.test(t),
    priority: 'Hoch',
    category: 'Funktional',
  },
  {
    pattern: 'state-driven',
    matches: (t) => startsWithKeyword(t, 'WHILE'),
    priority: 'Niedrig',
    category: 'Integration',
  },
  {
    pattern: 'optional-feature',
    matches: (t) => startsWithKeyword(t, 'WHERE'),
    priority: 'Niedrig',
    category: 'Integration',
  },
  {
    pattern: 'ubiquitous',
    matches: (t) => startsWithKeyword(t, 'THE') && /\bSHALL\b/i.test(t),
    priority: 'Hoch',
    category: 'Funktional',
  },
];

export interface PatternMatch {
  pattern: EarsPattern;
  priority: TestPriority;
  category: TestCategory;
}

/**
 * Detects the EARS pattern of an acceptance criterion.
 * Returns the matched pattern with its associated default priority and category.
 * Falls back to 'unknown' (Mittel/Funktional) when no pattern matches.
 */
export function detectEarsPattern(text: string): PatternMatch {
  // Complex pattern wins if multiple keywords are present
  if (isComplex(text)) {
    return { pattern: 'complex', priority: 'Niedrig', category: 'Integration' };
  }

  for (const rule of PATTERN_RULES) {
    if (rule.matches(text)) {
      return {
        pattern: rule.pattern,
        priority: rule.priority,
        category: rule.category,
      };
    }
  }

  return { pattern: 'unknown', priority: 'Mittel', category: 'Funktional' };
}

/**
 * Extracts the trigger condition from an event-driven or unwanted-behavior pattern.
 * For "WHEN X THEN Y" returns "X"; for "IF X THEN Y" returns "X".
 */
export function extractTriggerCondition(text: string): string | null {
  const match = text.match(/^\s*(?:WHEN|IF)\s+(.+?)\s+THEN\s+/i);
  return match ? match[1].trim() : null;
}

/**
 * Extracts the expected outcome from an event-driven or unwanted-behavior pattern.
 * For "WHEN X THEN Y" returns "Y"; for "IF X THEN Y" returns "Y".
 */
export function extractOutcome(text: string): string | null {
  const match = text.match(/\bTHEN\s+(.+?)$/i);
  return match ? match[1].trim().replace(/\.$/, '') : null;
}

/**
 * Extracts the action from a ubiquitous pattern.
 * For "THE X SHALL Y" returns "Y".
 */
export function extractUbiquitousAction(text: string): string | null {
  const match = text.match(/^\s*THE\s+.+?\s+SHALL\s+(.+?)$/i);
  return match ? match[1].trim().replace(/\.$/, '') : null;
}
