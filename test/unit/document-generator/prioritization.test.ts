import { describe, it, expect } from 'vitest';
import {
  priorityForPattern,
  categoryForPattern,
  sortByPriorityDescending,
  groupAndSort,
} from '../../../src/document-generator/prioritization.js';
import type { GeneratedTestCase } from '../../../src/types.js';

const tc = (overrides: Partial<GeneratedTestCase>): GeneratedTestCase => ({
  id: 'TC-001',
  title: 't',
  category: 'Funktional',
  priority: 'Mittel',
  sourceAcceptanceCriterion: '1.1',
  preconditions: [],
  steps: [],
  expectedResult: 'r',
  testData: [],
  ...overrides,
});

describe('priorityForPattern', () => {
  it('maps EARS patterns to priorities per spec', () => {
    expect(priorityForPattern('ubiquitous')).toBe('Hoch');
    expect(priorityForPattern('event-driven')).toBe('Hoch');
    expect(priorityForPattern('unwanted-behavior')).toBe('Mittel');
    expect(priorityForPattern('state-driven')).toBe('Niedrig');
    expect(priorityForPattern('optional-feature')).toBe('Niedrig');
    expect(priorityForPattern('complex')).toBe('Niedrig');
    expect(priorityForPattern('unknown')).toBe('Mittel');
  });
});

describe('categoryForPattern', () => {
  it('maps EARS patterns to categories per spec', () => {
    expect(categoryForPattern('ubiquitous')).toBe('Funktional');
    expect(categoryForPattern('event-driven')).toBe('Funktional');
    expect(categoryForPattern('unwanted-behavior')).toBe('Fehlerbehandlung');
    expect(categoryForPattern('state-driven')).toBe('Integration');
    expect(categoryForPattern('optional-feature')).toBe('Integration');
    expect(categoryForPattern('complex')).toBe('Integration');
    expect(categoryForPattern('unknown')).toBe('Funktional');
  });
});

describe('sortByPriorityDescending', () => {
  it('sorts Hoch > Mittel > Niedrig', () => {
    const cases = [
      tc({ id: 'TC-001', priority: 'Niedrig' }),
      tc({ id: 'TC-002', priority: 'Hoch' }),
      tc({ id: 'TC-003', priority: 'Mittel' }),
    ];
    const sorted = sortByPriorityDescending(cases);
    expect(sorted.map(c => c.id)).toEqual(['TC-002', 'TC-003', 'TC-001']);
  });

  it('preserves stable order for equal priorities', () => {
    const cases = [
      tc({ id: 'TC-001', priority: 'Hoch' }),
      tc({ id: 'TC-002', priority: 'Hoch' }),
      tc({ id: 'TC-003', priority: 'Mittel' }),
      tc({ id: 'TC-004', priority: 'Hoch' }),
    ];
    const sorted = sortByPriorityDescending(cases);
    expect(sorted.map(c => c.id)).toEqual(['TC-001', 'TC-002', 'TC-004', 'TC-003']);
  });
});

describe('groupAndSort', () => {
  it('groups by category and sorts within each group', () => {
    const cases = [
      tc({ id: 'TC-001', category: 'Funktional', priority: 'Mittel' }),
      tc({ id: 'TC-002', category: 'Fehlerbehandlung', priority: 'Mittel' }),
      tc({ id: 'TC-003', category: 'Funktional', priority: 'Hoch' }),
      tc({ id: 'TC-004', category: 'Integration', priority: 'Niedrig' }),
    ];
    const groups = groupAndSort(cases);

    expect(groups.map(g => g.category)).toEqual(['Funktional', 'Fehlerbehandlung', 'Integration']);
    expect(groups[0].testCases.map(c => c.id)).toEqual(['TC-003', 'TC-001']);
  });

  it('omits empty categories', () => {
    const cases = [tc({ category: 'Funktional' })];
    const groups = groupAndSort(cases);
    expect(groups).toHaveLength(1);
    expect(groups[0].category).toBe('Funktional');
  });
});
