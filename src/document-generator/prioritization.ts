// Kiro Testbrief - Prioritization & Categorization
// Maps EARS patterns to test priority and category, and sorts test cases.

import type { GeneratedTestCase, TestCategory, TestPriority, EarsPattern } from '../types.js';

const PRIORITY_ORDER: Record<TestPriority, number> = {
  Hoch: 3,
  Mittel: 2,
  Niedrig: 1,
};

interface PatternMapping {
  priority: TestPriority;
  category: TestCategory;
}

const PATTERN_MAPPING: Record<EarsPattern, PatternMapping> = {
  'ubiquitous': { priority: 'Hoch', category: 'Funktional' },
  'event-driven': { priority: 'Hoch', category: 'Funktional' },
  'unwanted-behavior': { priority: 'Mittel', category: 'Fehlerbehandlung' },
  'state-driven': { priority: 'Niedrig', category: 'Integration' },
  'optional-feature': { priority: 'Niedrig', category: 'Integration' },
  'complex': { priority: 'Niedrig', category: 'Integration' },
  'unknown': { priority: 'Mittel', category: 'Funktional' },
};

/** Returns the default priority for a given EARS pattern. */
export function priorityForPattern(pattern: EarsPattern): TestPriority {
  return PATTERN_MAPPING[pattern].priority;
}

/** Returns the default category for a given EARS pattern. */
export function categoryForPattern(pattern: EarsPattern): TestCategory {
  return PATTERN_MAPPING[pattern].category;
}

/**
 * Sorts test cases descending by priority while preserving relative order
 * for equal priorities (stable sort).
 */
export function sortByPriorityDescending(testCases: GeneratedTestCase[]): GeneratedTestCase[] {
  // JavaScript's Array.sort is stable in modern Node, but we add an index tiebreaker for safety
  return testCases
    .map((tc, idx) => ({ tc, idx }))
    .sort((a, b) => {
      const pDiff = PRIORITY_ORDER[b.tc.priority] - PRIORITY_ORDER[a.tc.priority];
      if (pDiff !== 0) return pDiff;
      return a.idx - b.idx;
    })
    .map(({ tc }) => tc);
}

/** Groups test cases by category and sorts within each group by priority. */
export function groupAndSort(
  testCases: GeneratedTestCase[],
): { category: TestCategory; testCases: GeneratedTestCase[] }[] {
  const categories: TestCategory[] = ['Funktional', 'Fehlerbehandlung', 'Grenzwerte', 'Integration'];
  const groups: { category: TestCategory; testCases: GeneratedTestCase[] }[] = [];

  for (const category of categories) {
    const inCategory = testCases.filter(tc => tc.category === category);
    if (inCategory.length === 0) continue;
    groups.push({
      category,
      testCases: sortByPriorityDescending(inCategory),
    });
  }

  return groups;
}
