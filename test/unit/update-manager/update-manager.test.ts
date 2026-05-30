import { describe, it, expect } from 'vitest';
import {
  determineUpdate,
  computeSpecVersion,
  buildManifestEntry,
  upsertEntry,
} from '../../../src/update-manager/update-manager.js';
import type { AcceptanceCriterion, GeneratedTestCase, Manifest, ManifestEntry } from '../../../src/types.js';
import { stableHash } from '../../../src/utils/hash.js';

const ac = (id: string, text: string): AcceptanceCriterion => ({
  id,
  requirementId: id.split('.')[0],
  requirementTitle: 'T',
  text,
  earsPattern: 'unknown',
  hash: stableHash(text),
});

const tc = (id: string, source: string): GeneratedTestCase => ({
  id,
  title: 't',
  category: 'Funktional',
  priority: 'Mittel',
  sourceAcceptanceCriterion: source,
  preconditions: [],
  steps: [],
  expectedResult: 'r',
  testData: [],
});

describe('computeSpecVersion', () => {
  it('produces stable hashes regardless of input order', () => {
    const a = [ac('1.1', 'A'), ac('1.2', 'B')];
    const b = [ac('1.2', 'B'), ac('1.1', 'A')];
    expect(computeSpecVersion(a)).toBe(computeSpecVersion(b));
  });

  it('changes when a criterion text changes', () => {
    const a = [ac('1.1', 'A')];
    const b = [ac('1.1', 'A modified')];
    expect(computeSpecVersion(a)).not.toBe(computeSpecVersion(b));
  });
});

describe('determineUpdate', () => {
  it('returns full when no manifest exists', () => {
    const u = determineUpdate('feature-x', [ac('1.1', 'A')], [], null);
    expect(u.updateType).toBe('full');
    expect(u.needsUpdate).toBe(true);
  });

  it('returns none when nothing changed', () => {
    const criteria = [ac('1.1', 'A')];
    const entry = buildManifestEntry({
      feature: 'feature-x',
      filePath: 'out.md',
      criteria,
      testCases: [tc('TC-001', '1.1')],
      changedFiles: [],
      updateType: 'full',
    });
    const manifest: Manifest = { version: '1.0', documents: [entry] };

    const u = determineUpdate('feature-x', criteria, [], manifest);
    expect(u.needsUpdate).toBe(false);
    expect(u.updateType).toBe('none');
  });

  it('returns incremental when an existing criterion changed', () => {
    const oldCriteria = [ac('1.1', 'A')];
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria: oldCriteria,
      testCases: [tc('TC-001', '1.1')],
      changedFiles: [],
      updateType: 'full',
    });
    const manifest: Manifest = { version: '1.0', documents: [entry] };

    const newCriteria = [ac('1.1', 'A modified')];
    const u = determineUpdate('f', newCriteria, [], manifest);
    expect(u.needsUpdate).toBe(true);
    expect(u.updateType).toBe('incremental');
    expect(u.changedCriteria).toEqual(['1.1']);
  });

  it('returns full when criteria are added', () => {
    const oldCriteria = [ac('1.1', 'A')];
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria: oldCriteria,
      testCases: [tc('TC-001', '1.1')],
      changedFiles: [],
      updateType: 'full',
    });
    const manifest: Manifest = { version: '1.0', documents: [entry] };

    const newCriteria = [ac('1.1', 'A'), ac('1.2', 'B')];
    const u = determineUpdate('f', newCriteria, [], manifest);
    expect(u.updateType).toBe('full');
    expect(u.addedCriteria).toEqual(['1.2']);
  });

  it('returns full when criteria are removed', () => {
    const oldCriteria = [ac('1.1', 'A'), ac('1.2', 'B')];
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria: oldCriteria,
      testCases: [tc('TC-001', '1.1'), tc('TC-002', '1.2')],
      changedFiles: [],
      updateType: 'full',
    });
    const manifest: Manifest = { version: '1.0', documents: [entry] };

    const newCriteria = [ac('1.1', 'A')];
    const u = determineUpdate('f', newCriteria, [], manifest);
    expect(u.updateType).toBe('full');
    expect(u.removedCriteria).toEqual(['1.2']);
  });

  it('returns incremental when only changed-files differ', () => {
    const criteria = [ac('1.1', 'A')];
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria,
      testCases: [tc('TC-001', '1.1')],
      changedFiles: [],
      updateType: 'full',
    });
    const manifest: Manifest = { version: '1.0', documents: [entry] };

    const u = determineUpdate('f', criteria, ['src/foo.ts'], manifest);
    expect(u.needsUpdate).toBe(true);
    expect(u.updateType).toBe('incremental');
  });
});

describe('buildManifestEntry', () => {
  it('persists a hash and TC-ID mapping per criterion', () => {
    const criteria = [ac('1.1', 'A'), ac('1.2', 'B')];
    const cases = [tc('TC-001', '1.1'), tc('TC-002', '1.1'), tc('TC-003', '1.2')];
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria,
      testCases: cases,
      changedFiles: [],
      updateType: 'full',
    });

    expect(entry.criteriaHashes['1.1'].testCaseIds).toEqual(['TC-001', 'TC-002']);
    expect(entry.criteriaHashes['1.2'].testCaseIds).toEqual(['TC-003']);
    expect(entry.criteriaHashes['1.1'].hash).toBe(criteria[0].hash);
  });

  it('uses ISO-8601 timestamps', () => {
    const entry = buildManifestEntry({
      feature: 'f',
      filePath: 'out.md',
      criteria: [],
      testCases: [],
      changedFiles: [],
      updateType: 'full',
    });
    expect(entry.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('upsertEntry', () => {
  const newEntry = (feature: string, filePath: string): ManifestEntry => ({
    feature,
    filePath,
    generatedAt: new Date().toISOString(),
    specVersion: 'v',
    powerVersion: '1.0.0',
    updateType: 'full',
    criteriaHashes: {},
    changedFiles: [],
  });

  it('creates a new manifest when none exists', () => {
    const m = upsertEntry(null, newEntry('f', 'out.md'));
    expect(m.version).toBe('1.0');
    expect(m.documents).toHaveLength(1);
  });

  it('replaces an existing entry for the same feature+filePath', () => {
    const initial: Manifest = {
      version: '1.0',
      documents: [newEntry('f', 'out.md')],
    };
    const updated = upsertEntry(initial, newEntry('f', 'out.md'));
    expect(updated.documents).toHaveLength(1);
  });

  it('keeps entries for other features', () => {
    const initial: Manifest = {
      version: '1.0',
      documents: [newEntry('a', 'a.md'), newEntry('b', 'b.md')],
    };
    const updated = upsertEntry(initial, newEntry('a', 'a.md'));
    expect(updated.documents).toHaveLength(2);
    expect(updated.documents.some(d => d.feature === 'b')).toBe(true);
  });
});
