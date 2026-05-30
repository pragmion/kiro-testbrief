// Kiro Testbrief - Update Manager
// Maintains a manifest of generated test documents and decides whether
// changes warrant a full re-generation, an incremental update, or none.

import { join } from 'node:path';
import type {
  AcceptanceCriterion,
  ChangedFile,
  CriterionHashEntry,
  GeneratedTestCase,
  Manifest,
  ManifestEntry,
  UpdateInfo,
} from '../types.js';
import { POWER_VERSION } from '../types.js';
import { safeReadFile, safeWriteFile } from '../utils/file-system.js';
import { stableHash } from '../utils/hash.js';

const MANIFEST_PATH = join('.test-documentation', 'manifest.json');
const HISTORY_LIMIT = 10;

/**
 * Loads the manifest from .test-documentation/manifest.json.
 * Returns null if the file is missing or unreadable.
 */
export async function loadManifest(projectRoot: string): Promise<Manifest | null> {
  const path = join(projectRoot, MANIFEST_PATH);
  const result = await safeReadFile(path);
  if (result.isError) return null;

  try {
    const parsed = JSON.parse(result.value) as Manifest;
    if (!parsed || parsed.version !== '1.0' || !Array.isArray(parsed.documents)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Saves the manifest to .test-documentation/manifest.json.
 * Returns true on success, false on I/O failure.
 */
export async function saveManifest(projectRoot: string, manifest: Manifest): Promise<boolean> {
  const path = join(projectRoot, MANIFEST_PATH);
  const result = await safeWriteFile(path, JSON.stringify(manifest, null, 2));
  return !result.isError;
}

/**
 * Computes a stable spec version hash from a list of acceptance criteria.
 */
export function computeSpecVersion(criteria: AcceptanceCriterion[]): string {
  const sorted = [...criteria].sort((a, b) => a.id.localeCompare(b.id));
  const concatenated = sorted.map(c => `${c.id}:${c.hash}`).join('|');
  return stableHash(concatenated);
}

/**
 * Determines whether a feature needs a regeneration and what type
 * (full, incremental, or none).
 */
export function determineUpdate(
  feature: string,
  currentCriteria: AcceptanceCriterion[],
  changedFiles: string[],
  manifest: Manifest | null,
): UpdateInfo {
  const previous = manifest?.documents.find(d => d.feature === feature);

  // No previous entry → full generation
  if (!previous) {
    return {
      needsUpdate: true,
      updateType: 'full',
      changedCriteria: currentCriteria.map(c => c.id),
      addedCriteria: currentCriteria.map(c => c.id),
      removedCriteria: [],
      reason: 'No previous test document — full generation.',
    };
  }

  // Compare spec versions and changed files
  const currentSpecVersion = computeSpecVersion(currentCriteria);
  const filesChanged = !sameStringArray(previous.changedFiles, changedFiles);
  const specChanged = previous.specVersion !== currentSpecVersion;

  if (!specChanged && !filesChanged) {
    return {
      needsUpdate: false,
      updateType: 'none',
      changedCriteria: [],
      addedCriteria: [],
      removedCriteria: [],
      reason: 'No changes detected since last generation.',
      previousEntry: previous,
    };
  }

  // Identify added/removed/changed criteria
  const previousIds = new Set(Object.keys(previous.criteriaHashes));
  const currentIds = new Set(currentCriteria.map(c => c.id));

  const added = [...currentIds].filter(id => !previousIds.has(id));
  const removed = [...previousIds].filter(id => !currentIds.has(id));
  const changed = currentCriteria
    .filter(c => previousIds.has(c.id) && previous.criteriaHashes[c.id].hash !== c.hash)
    .map(c => c.id);

  // Structural change → full regeneration
  if (added.length > 0 || removed.length > 0) {
    return {
      needsUpdate: true,
      updateType: 'full',
      changedCriteria: changed,
      addedCriteria: added,
      removedCriteria: removed,
      reason: 'Acceptance criteria added or removed — full regeneration required.',
      previousEntry: previous,
    };
  }

  // Hash-only changes → incremental
  return {
    needsUpdate: true,
    updateType: 'incremental',
    changedCriteria: changed,
    addedCriteria: [],
    removedCriteria: [],
    reason:
      changed.length > 0
        ? `${changed.length} acceptance criteria changed — incremental update.`
        : 'Code changes detected — incremental update.',
    previousEntry: previous,
  };
}

/**
 * Builds a manifest entry for a successfully generated document.
 */
export function buildManifestEntry(input: {
  feature: string;
  filePath: string;
  criteria: AcceptanceCriterion[];
  testCases: GeneratedTestCase[];
  changedFiles: ChangedFile[];
  updateType: 'full' | 'incremental';
}): ManifestEntry {
  const criteriaHashes: Record<string, CriterionHashEntry> = {};
  for (const c of input.criteria) {
    const testCaseIds = input.testCases
      .filter(tc => tc.sourceAcceptanceCriterion === c.id)
      .map(tc => tc.id);
    criteriaHashes[c.id] = { hash: c.hash, testCaseIds };
  }

  return {
    feature: input.feature,
    filePath: input.filePath,
    generatedAt: new Date().toISOString(),
    specVersion: computeSpecVersion(input.criteria),
    powerVersion: POWER_VERSION,
    updateType: input.updateType,
    criteriaHashes,
    changedFiles: input.changedFiles.map(f => f.path).sort(),
  };
}

/**
 * Inserts or updates a manifest entry for the given feature.
 * Keeps a rolling history (up to HISTORY_LIMIT) by retaining the previous entry
 * before overwrite (in the same `documents` array sorted by feature name + time).
 */
export function upsertEntry(manifest: Manifest | null, entry: ManifestEntry): Manifest {
  const base: Manifest = manifest && manifest.version === '1.0'
    ? { version: '1.0', documents: [...manifest.documents] }
    : { version: '1.0', documents: [] };

  // Remove any existing entry for the same feature + filePath; keep older ones from other features
  const others = base.documents.filter(
    d => !(d.feature === entry.feature && d.filePath === entry.filePath),
  );

  const next: Manifest = {
    version: '1.0',
    documents: [...others, entry],
  };

  // Keep size manageable
  if (next.documents.length > HISTORY_LIMIT * 5) {
    // Trim oldest by generatedAt
    next.documents.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
    next.documents.splice(HISTORY_LIMIT * 5);
  }

  return next;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}
