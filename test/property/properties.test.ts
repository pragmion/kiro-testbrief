import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parseRequirements } from '../../src/context-collector/requirements-parser.js';
import { parseTasks } from '../../src/context-collector/tasks-parser.js';
import { generateTestCases } from '../../src/document-generator/test-case-generator.js';
import { resolveTemplate } from '../../src/template/template-engine.js';
import { groupAndSort } from '../../src/document-generator/prioritization.js';
import { detectEarsPattern } from '../../src/context-collector/ears-pattern.js';
import {
  determineUpdate,
  buildManifestEntry,
  computeSpecVersion,
} from '../../src/update-manager/update-manager.js';
import type { AcceptanceCriterion, GeneratedTestCase, Manifest, TemplateData } from '../../src/types.js';
import { stableHash } from '../../src/utils/hash.js';

// ─── Generators ────────────────────────────────────────────────────────────

const criterionTextArb = fc.oneof(
  fc.constantFrom(
    'WHEN the user does X THEN the system reacts.',
    'IF the input is invalid THEN reject the request.',
    'THE system SHALL persist data correctly.',
    'WHILE the connection is open, messages are received.',
    'WHERE 2FA is enabled, an extra step is required.',
  ),
  fc.string({ minLength: 10, maxLength: 100 }).map(s => `WHEN ${s} THEN the result is correct.`),
);

const acArb = fc
  .tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 5 }), criterionTextArb)
  .map(([reqId, idx, text]): AcceptanceCriterion => {
    const ears = detectEarsPattern(text);
    return {
      id: `${reqId}.${idx}`,
      requirementId: String(reqId),
      requirementTitle: `R${reqId}`,
      text,
      earsPattern: ears.pattern,
      hash: stableHash(text),
    };
  });

// Generate distinct ACs (no duplicate IDs)
const acsArb = fc.array(acArb, { minLength: 1, maxLength: 8 })
  .map(arr => {
    const seen = new Set<string>();
    return arr.filter(a => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
  })
  .filter(arr => arr.length >= 1);

// ─── Property 1: Acceptance criteria extraction is round-trip-stable ──────

describe('Property: parseRequirements is stable', () => {
  it('produces hashes that depend only on the text', () => {
    fc.assert(
      fc.property(criterionTextArb, (text) => {
        const md = `### Requirement 1: T\n#### Acceptance Criteria\n\n1. ${text}\n`;
        const a = parseRequirements(md);
        const b = parseRequirements(md);
        expect(a[0]?.hash).toBe(b[0]?.hash);
      }),
    );
  });
});

// ─── Property 2: Task status reflects checkbox markers exactly ────────────

describe('Property: parseTasks reflects checkbox state', () => {
  it('returns completed=true exactly when [x] is used', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { minLength: 1, maxLength: 10 }),
        fc.array(fc.string({ minLength: 1, maxLength: 20 }).filter(s => /\S/.test(s)), { minLength: 10, maxLength: 10 }),
        (states, titles) => {
          const lines = states.map((s, i) => `- [${s ? 'x' : ' '}] ${i + 1} ${titles[i] ?? `task${i}`}`);
          const result = parseTasks(lines.join('\n'));
          expect(result).toHaveLength(states.length);
          for (let i = 0; i < states.length; i++) {
            expect(result[i].completed).toBe(states[i]);
          }
        },
      ),
    );
  });
});

// ─── Property 3: Template placeholder resolution is total ─────────────────

describe('Property: resolveTemplate is total', () => {
  it('replaces every known placeholder regardless of surrounding context', () => {
    const data: TemplateData = {
      feature_name: 'F', date: 'D', overview: 'O',
      preconditions: 'P', test_cases: 'TC', test_data: 'TD',
    };
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom('feature_name', 'date', 'overview', 'preconditions', 'test_cases', 'test_data'),
          { minLength: 1, maxLength: 6 },
        ),
        (placeholders) => {
          const tpl = placeholders.map(p => `{{${p}}}`).join('|');
          const r = resolveTemplate(tpl, data);
          expect(r.content).not.toContain('{{');
          expect(r.unresolvedPlaceholders).toEqual([]);
        },
      ),
    );
  });

  it('reports unknown placeholders without throwing', () => {
    const data: TemplateData = {
      feature_name: 'F', date: 'D', overview: 'O',
      preconditions: 'P', test_cases: 'TC', test_data: 'TD',
    };
    fc.assert(
      fc.property(
        fc.array(
          fc.string({ minLength: 1, maxLength: 20 })
            .filter(s => /^[a-z][a-z_]*$/.test(s) && !['feature_name', 'date', 'overview', 'preconditions', 'test_cases', 'test_data'].includes(s)),
          { minLength: 1, maxLength: 5 },
        ),
        (unknownNames) => {
          const tpl = unknownNames.map(n => `{{${n}}}`).join('|');
          const r = resolveTemplate(tpl, data);
          for (const name of unknownNames) {
            expect(r.unresolvedPlaceholders).toContain(name);
          }
        },
      ),
    );
  });
});

// ─── Property 4: Test cases preserve referential integrity ────────────────

describe('Property: generateTestCases produces ≥1 case per AC', () => {
  it('every criterion is covered by at least one test case', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        for (const c of criteria) {
          const matching = cases.filter(tc => tc.sourceAcceptanceCriterion === c.id);
          expect(matching.length).toBeGreaterThanOrEqual(1);
        }
      }),
    );
  });
});

describe('Property: TC IDs are unique within a generation run', () => {
  it('no duplicate IDs are produced', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        const ids = cases.map(c => c.id);
        const unique = new Set(ids);
        expect(unique.size).toBe(ids.length);
      }),
    );
  });
});

describe('Property: TC IDs match TC-NNN format', () => {
  it('all generated IDs follow the pattern', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        for (const c of cases) {
          expect(c.id).toMatch(/^TC-\d{3,}$/);
        }
      }),
    );
  });
});

// ─── Property 5: groupAndSort is stable and complete ──────────────────────

describe('Property: groupAndSort preserves all cases', () => {
  it('every input case appears in exactly one group', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        const groups = groupAndSort(cases);
        const flat = groups.flatMap(g => g.testCases);
        expect(flat.length).toBe(cases.length);

        const ids = new Set(flat.map(c => c.id));
        for (const c of cases) {
          expect(ids.has(c.id)).toBe(true);
        }
      }),
    );
  });

  it('cases within a group are sorted by priority descending', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        const groups = groupAndSort(cases);
        const order = { Hoch: 3, Mittel: 2, Niedrig: 1 } as const;
        for (const group of groups) {
          for (let i = 1; i < group.testCases.length; i++) {
            expect(order[group.testCases[i - 1].priority])
              .toBeGreaterThanOrEqual(order[group.testCases[i].priority]);
          }
        }
      }),
    );
  });
});

// ─── Property 6: determineUpdate change-detection is correct ──────────────

describe('Property: determineUpdate detects changes correctly', () => {
  it('returns "none" when criteria and changedFiles are unchanged', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases = generateTestCases(criteria, { language: 'de' });
        const entry = buildManifestEntry({
          feature: 'f',
          filePath: 'out.md',
          criteria,
          testCases: cases,
          changedFiles: [],
          updateType: 'full',
        });
        const manifest: Manifest = { version: '1.0', documents: [entry] };
        const u = determineUpdate('f', criteria, [], manifest);
        expect(u.needsUpdate).toBe(false);
        expect(u.updateType).toBe('none');
      }),
    );
  });

  it('returns "full" when criteria are added or removed', () => {
    fc.assert(
      fc.property(
        acsArb.filter(a => a.length >= 2),
        (criteria) => {
          const cases = generateTestCases(criteria, { language: 'de' });
          const entry = buildManifestEntry({
            feature: 'f',
            filePath: 'out.md',
            criteria,
            testCases: cases,
            changedFiles: [],
            updateType: 'full',
          });
          const manifest: Manifest = { version: '1.0', documents: [entry] };

          // Remove one criterion → structural change
          const reduced = criteria.slice(0, -1);
          const u = determineUpdate('f', reduced, [], manifest);
          expect(u.needsUpdate).toBe(true);
          expect(u.updateType).toBe('full');
          expect(u.removedCriteria.length).toBeGreaterThan(0);
        },
      ),
    );
  });
});

// ─── Property 7: computeSpecVersion is stable under reordering ────────────

describe('Property: computeSpecVersion ignores input order', () => {
  it('produces equal hashes for permutations of the same criteria', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const reversed = [...criteria].reverse();
        expect(computeSpecVersion(criteria)).toBe(computeSpecVersion(reversed));
      }),
    );
  });
});

// ─── Property 8: Test data referential integrity ──────────────────────────

describe('Property: Test data references valid TC IDs only', () => {
  it('every referenced TC ID exists in the generated case list', () => {
    fc.assert(
      fc.property(acsArb, (criteria) => {
        const cases: GeneratedTestCase[] = generateTestCases(criteria, { language: 'de' });
        const ids = new Set(cases.map(c => c.id));
        for (const c of cases) {
          for (const ref of c.testData) {
            for (const tcId of ref.usedInTestCases) {
              expect(ids.has(tcId)).toBe(true);
            }
          }
        }
      }),
    );
  });
});
