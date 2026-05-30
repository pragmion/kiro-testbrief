// Kiro Testbrief - Document Generator
// Orchestrates test-case generation, template resolution, and final Markdown
// composition. Produces a GeneratedDocument plus metadata.

import { join } from 'node:path';
import type {
  AcceptanceCriterion,
  DocumentMetadata,
  FeatureContext,
  GeneratedDocument,
  GeneratedTestCase,
  ManifestEntry,
  ResolvedConfig,
  TemplateData,
  UpdateInfo,
} from '../types.js';
import { POWER_VERSION } from '../types.js';
import { stableHash } from '../utils/hash.js';
import { loadTemplate, resolveTemplate } from '../template/template-engine.js';
import {
  renderHeaderComment,
  renderOverview,
  renderPreconditions,
  renderTestCases,
  renderTestData,
} from './markdown-formatter.js';
import { generateTestCases } from './test-case-generator.js';

export interface DocumentGenerationInput {
  projectRoot: string;
  context: FeatureContext;
  config: ResolvedConfig;
  updateInfo: UpdateInfo;
}

export interface DocumentGenerationResult {
  document: GeneratedDocument;
  warnings: string[];
}

/**
 * Generates a complete test document for the given feature context.
 *
 * For incremental updates, unchanged test cases are preserved verbatim from the
 * previous manifest entry's mapping (TC IDs stay stable).
 */
export async function generateDocument(
  input: DocumentGenerationInput,
): Promise<DocumentGenerationResult> {
  const { projectRoot, context, config, updateInfo } = input;
  const warnings: string[] = [];

  if (context.specs.requirements.length === 0) {
    throw new Error('No acceptance criteria found in context — cannot generate document.');
  }

  // Generate test cases (always full regeneration internally; incremental
  // preservation is handled by re-applying stable IDs from the previous entry).
  let testCases = generateTestCases(context.specs.requirements, { language: config.language });

  if (updateInfo.updateType === 'incremental' && updateInfo.previousEntry) {
    testCases = preserveStableIds(
      testCases,
      context.specs.requirements,
      updateInfo,
    );
  }

  // Load template (custom or default)
  const template = await loadTemplate(projectRoot, config.language, config.templatePath);
  warnings.push(...template.warnings);

  // Build template data
  const templateData = buildTemplateData(context, testCases, config);

  // Resolve placeholders
  const resolved = resolveTemplate(template.content, templateData);
  if (resolved.unresolvedPlaceholders.length > 0) {
    warnings.push(
      `Unknown placeholders in template: ${resolved.unresolvedPlaceholders.join(', ')}`,
    );
  }

  // Build metadata + header
  const now = new Date().toISOString();
  const metadata: DocumentMetadata = {
    generatedAt: now,
    featureName: context.feature,
    powerVersion: POWER_VERSION,
    specVersion: computeSpecVersionLocal(context.specs.requirements),
    updateType: updateInfo.updateType === 'none' ? 'full' : updateInfo.updateType,
    lastUpdated: now,
  };
  const header = renderHeaderComment(metadata, config.language);

  // Compose final content
  const content = `${header}\n\n${resolved.content}`;

  // File path
  const filePath = join(config.outputDir, `${context.feature}-test-instructions.md`);

  return {
    document: {
      content,
      filePath,
      testCases,
      updateType: metadata.updateType,
      metadata,
    },
    warnings,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function buildTemplateData(
  context: FeatureContext,
  testCases: GeneratedTestCase[],
  config: ResolvedConfig,
): TemplateData {
  const date = new Date().toISOString().slice(0, 10);
  const includeOverview = config.sections.includes('overview');
  const includePreconditions = config.sections.includes('preconditions');
  const includeTestCases = config.sections.includes('test_cases');
  const includeTestData = config.sections.includes('test_data');

  return {
    feature_name: context.feature,
    date,
    overview: includeOverview
      ? renderOverview(context.feature, context.specs.requirements, config.language)
      : '',
    preconditions: includePreconditions
      ? renderPreconditions(testCases, config.language)
      : '',
    test_cases: includeTestCases
      ? renderTestCases(testCases, config.language)
      : '',
    test_data: includeTestData
      ? renderTestData(testCases, config.language)
      : '',
  };
}

function computeSpecVersionLocal(criteria: AcceptanceCriterion[]): string {
  // Lightweight inline equivalent of update-manager's computeSpecVersion to
  // avoid a circular import. The two should produce identical results.
  const sorted = [...criteria].sort((a, b) => a.id.localeCompare(b.id));
  const concatenated = sorted.map(c => `${c.id}:${c.hash}`).join('|');
  return stableHash(concatenated);
}

/**
 * Re-applies stable test-case IDs from the previous manifest entry for criteria
 * whose hash hasn't changed. This keeps unchanged TC IDs identical across
 * regenerations, satisfying the incremental-update property.
 */
function preserveStableIds(
  generatedCases: GeneratedTestCase[],
  criteria: AcceptanceCriterion[],
  updateInfo: UpdateInfo,
): GeneratedTestCase[] {
  const previous = updateInfo.previousEntry;
  if (!previous) return generatedCases;

  const result: GeneratedTestCase[] = [];
  const usedIds = new Set<string>();

  // Group new cases by criterion
  const byCriterion = new Map<string, GeneratedTestCase[]>();
  for (const tc of generatedCases) {
    const arr = byCriterion.get(tc.sourceAcceptanceCriterion) ?? [];
    arr.push(tc);
    byCriterion.set(tc.sourceAcceptanceCriterion, arr);
  }

  // Walk criteria in their original order
  for (const c of criteria) {
    const newCases = byCriterion.get(c.id) ?? [];
    const previousMapping = previous.criteriaHashes[c.id];
    const isUnchanged = previousMapping && previousMapping.hash === c.hash;

    if (isUnchanged && previousMapping.testCaseIds.length === newCases.length) {
      // Reuse previous IDs
      newCases.forEach((tc, i) => {
        const stableId = previousMapping.testCaseIds[i];
        if (stableId && !usedIds.has(stableId)) {
          tc.id = stableId;
          usedIds.add(stableId);
        }
      });
    }

    result.push(...newCases);
  }

  return result;
}

/**
 * Constructs the absolute output path for a feature's test document
 * relative to the project root.
 */
export function getOutputPath(projectRoot: string, config: ResolvedConfig, feature: string): string {
  return join(projectRoot, config.outputDir, `${feature}-test-instructions.md`);
}

/**
 * Builds a manifest entry from a generation result. Re-export convenience
 * to keep server.ts thin.
 */
export type { ManifestEntry };
