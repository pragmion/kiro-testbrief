import { describe, it, expect } from 'vitest';
import { generateTestCases } from '../../../src/document-generator/test-case-generator.js';
import type { AcceptanceCriterion } from '../../../src/types.js';
import { stableHash } from '../../../src/utils/hash.js';

const ac = (overrides: Partial<AcceptanceCriterion>): AcceptanceCriterion => ({
  id: '1.1',
  requirementId: '1',
  requirementTitle: 'Sample',
  text: 'THE system SHALL behave correctly.',
  earsPattern: 'ubiquitous',
  hash: stableHash('THE system SHALL behave correctly.'),
  ...overrides,
});

describe('generateTestCases', () => {
  it('generates at least one test case per acceptance criterion', () => {
    const criteria = [
      ac({ id: '1.1', earsPattern: 'event-driven', text: 'WHEN X THEN Y.' }),
      ac({ id: '1.2', earsPattern: 'ubiquitous', text: 'THE system SHALL Z.' }),
      ac({ id: '2.1', earsPattern: 'unwanted-behavior', text: 'IF A THEN B.' }),
    ];
    const cases = generateTestCases(criteria, { language: 'de' });
    expect(cases.length).toBeGreaterThanOrEqual(criteria.length);

    for (const c of criteria) {
      const matching = cases.filter(tc => tc.sourceAcceptanceCriterion === c.id);
      expect(matching.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('assigns IDs in TC-NNN format with sequential numbering', () => {
    const criteria = [ac({ id: '1.1' }), ac({ id: '1.2' })];
    const cases = generateTestCases(criteria, { language: 'de' });
    expect(cases[0].id).toBe('TC-001');
    expect(cases[1].id).toBe('TC-002');
    for (const c of cases) {
      expect(c.id).toMatch(/^TC-\d{3}$/);
    }
  });

  it('produces a Fehlerbehandlung test case for unwanted-behavior patterns', () => {
    const criteria = [ac({
      id: '1.1',
      earsPattern: 'unwanted-behavior',
      text: 'IF input is invalid THEN reject the request.',
    })];
    const cases = generateTestCases(criteria, { language: 'de' });
    expect(cases[0].category).toBe('Fehlerbehandlung');
  });

  it('produces both positive and negative cases for complex patterns', () => {
    const criteria = [ac({
      id: '1.1',
      earsPattern: 'complex',
      text: 'WHEN X IF Y THEN Z.',
    })];
    const cases = generateTestCases(criteria, { language: 'de' });
    expect(cases.length).toBe(2);
  });

  it('every test case has required fields', () => {
    const criteria = [ac({})];
    const cases = generateTestCases(criteria, { language: 'de' });
    for (const c of cases) {
      expect(c.id).toBeTruthy();
      expect(c.title).toBeTruthy();
      expect(c.sourceAcceptanceCriterion).toBeTruthy();
      expect(c.preconditions.length).toBeGreaterThan(0);
      expect(c.steps.length).toBeGreaterThan(0);
      expect(c.expectedResult).toBeTruthy();
    }
  });

  it('English language produces English text', () => {
    const criteria = [ac({})];
    const cases = generateTestCases(criteria, { language: 'en' });
    expect(cases[0].preconditions[0]).toMatch(/system is running/i);
  });

  it('German language produces German text', () => {
    const criteria = [ac({})];
    const cases = generateTestCases(criteria, { language: 'de' });
    expect(cases[0].preconditions[0]).toMatch(/system ist gestartet/i);
  });
});
