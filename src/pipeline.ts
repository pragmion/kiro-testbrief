// Kiro Testbrief - In-Process Pipeline
// Provides the analysis and generation pipeline as a reusable function,
// independent of the MCP server transport. Used by the server handlers,
// tests, and CLI scripts.

import { join, isAbsolute } from 'node:path';
import type {
  GenerateTestDocumentOutput,
  ResolvedConfig,
} from './types.js';
import { POWER_VERSION } from './types.js';
import { collectContext } from './context-collector/context-collector.js';
import { generateDocument } from './document-generator/document-generator.js';
import {
  buildManifestEntry,
  determineUpdate,
  loadManifest,
  saveManifest,
  upsertEntry,
} from './update-manager/update-manager.js';
import { loadConfig } from './config/config-manager.js';
import { safeWriteFile } from './utils/file-system.js';
import { TestbriefLearning } from './learning/learning-integration.js';
import { DistributionRunner } from './distribution/runner.js';
import { DistributorRegistry } from './distribution/registry.js';
import type { DistributionRecord } from './distribution/types.js';

export interface RunGenerationOptions {
  projectRoot: string;
  feature?: string;
  force?: boolean;
}

export interface RunGenerationResult {
  output: GenerateTestDocumentOutput;
  /** Best-effort learning summary (only present when learning is enabled and loadable). */
  learning?: Awaited<ReturnType<TestbriefLearning['getLearningSummary']>>;
}

/**
 * Runs the full pipeline: load config → collect context → determine update →
 * generate document → write file → update manifest → record learning.
 *
 * Never throws for normal user errors (no specs, no changes, parse errors etc.);
 * those are returned as a structured output. Only programming bugs propagate.
 */
export async function runGeneration(opts: RunGenerationOptions): Promise<RunGenerationResult> {
  const { projectRoot, feature, force = false } = opts;
  const warnings: string[] = [];
  const timestamp = new Date().toISOString();

  // 1. Load config
  const configResult = await loadConfig(projectRoot);
  warnings.push(...configResult.warnings);
  if (!configResult.valid) {
    return {
      output: {
        status: 'error',
        feature: feature ?? '',
        warnings: [
          ...warnings,
          ...configResult.errors.map(
            e => `Config error in field "${e.field}": ${e.message}` +
              (e.validOptions.length > 0 ? ` (valid: ${e.validOptions.join(', ')})` : ''),
          ),
        ],
        timestamp,
      },
    };
  }
  const config = configResult.config;

  // 2. Collect context
  const collected = await collectContext({ projectRoot, feature });
  if (collected.noSpecsFound) {
    return {
      output: {
        status: 'error',
        feature: feature ?? '',
        warnings: [
          ...warnings,
          `No spec files found for feature "${feature ?? '<auto>'}".` +
            (collected.availableFeatures && collected.availableFeatures.length > 0
              ? ` Available features: ${collected.availableFeatures.join(', ')}`
              : ' No features available under .kiro/specs/.'),
        ],
        timestamp,
      },
    };
  }
  const context = collected.context;
  warnings.push(...context.warnings.map(w => w.message));

  // 3. No criteria → cannot generate
  if (context.specs.requirements.length === 0) {
    return {
      output: {
        status: 'error',
        feature: context.feature,
        warnings: [
          ...warnings,
          'No acceptance criteria found — nothing to generate.',
        ],
        timestamp,
      },
    };
  }

  // 4. Determine update type
  const manifest = await loadManifest(projectRoot);
  const baseUpdate = determineUpdate(
    context.feature,
    context.specs.requirements,
    context.codeChanges.changedFiles.map(f => f.path).sort(),
    manifest,
  );
  const updateInfo = force
    ? { ...baseUpdate, needsUpdate: true, updateType: 'full' as const }
    : baseUpdate;

  if (!updateInfo.needsUpdate) {
    return {
      output: {
        status: 'no_changes',
        feature: context.feature,
        warnings: [...warnings, updateInfo.reason],
        timestamp,
      },
    };
  }

  // 5. Generate document
  const generation = await generateDocument({
    projectRoot,
    context,
    config,
    updateInfo,
  });
  warnings.push(...generation.warnings);

  // 6. Write file
  const absolutePath = resolveOutputPath(projectRoot, config, generation.document.filePath);
  const writeResult = await safeWriteFile(absolutePath, generation.document.content);
  if (writeResult.isError) {
    return {
      output: {
        status: 'error',
        feature: context.feature,
        warnings: [...warnings, `Failed to write document: ${writeResult.error.message}`],
        timestamp,
      },
    };
  }

  // 7. Run distributors (best-effort: failures don't abort the rest of the pipeline)
  let distributionRecords: ReadonlyArray<DistributionRecord> | undefined;
  if (config.distributions && config.distributions.enabled) {
    try {
      const previousEntry = manifest?.documents.find(d => d.feature === context.feature);
      const runner = new DistributionRunner(new DistributorRegistry());
      const report = await runner.run({
        document: generation.document,
        feature: context.feature,
        config: config.distributions,
        previousEntry,
        projectRoot,
      });
      distributionRecords = report.records;

      // Surface failures in warnings (without leaking secrets — the runner already redacts)
      for (const r of report.records) {
        if (r.status === 'failed') {
          warnings.push(`Distributor ${r.type}/${r.name} failed: ${r.error?.code} ${r.error?.message ?? ''}`.trim());
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warnings.push(`Distribution stage threw: ${message}`);
    }
  }

  // 8. Update manifest (now including any distribution targets)
  const entry = buildManifestEntry({
    feature: context.feature,
    filePath: generation.document.filePath,
    criteria: context.specs.requirements,
    testCases: generation.document.testCases,
    changedFiles: context.codeChanges.changedFiles,
    updateType: generation.document.updateType,
  });
  if (distributionRecords && distributionRecords.length > 0) {
    entry.distributions = distributionRecords;
  }
  const newManifest = upsertEntry(manifest, entry);
  await saveManifest(projectRoot, newManifest);

  // 9. Record learning (best-effort)
  let learning: Awaited<ReturnType<TestbriefLearning['getLearningSummary']>> | undefined;
  try {
    const tb = new TestbriefLearning(projectRoot);
    await tb.recordDocumentUsage(generation.document.filePath);
    learning = await tb.getLearningSummary();
    await tb.save();
  } catch {
    // Learning is optional — never block generation
  }

  return {
    output: {
      status: generation.document.updateType === 'full' ? 'generated' : 'updated',
      filePath: generation.document.filePath,
      feature: context.feature,
      testCaseCount: generation.document.testCases.length,
      updateType: generation.document.updateType,
      warnings,
      timestamp,
      distributions: distributionRecords,
    },
    learning,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function resolveOutputPath(projectRoot: string, _config: ResolvedConfig, relPath: string): string {
  if (isAbsolute(relPath)) return relPath;
  return join(projectRoot, relPath);
}

export const PIPELINE_VERSION = POWER_VERSION;
