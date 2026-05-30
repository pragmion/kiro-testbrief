// Kiro Testbrief - Context Collector
// Orchestrates all sub-collectors (specs + git) and assembles a FeatureContext.

import { join } from 'node:path';
import type {
  FeatureContext,
  SpecContext,
  ContextWarning,
} from '../types.js';
import { safeReadFile, listSubdirectories, getModificationTime } from '../utils/file-system.js';
import { parseRequirements } from './requirements-parser.js';
import { parseDesign } from './design-parser.js';
import { parseTasks } from './tasks-parser.js';
import { analyzeGitChanges } from './git-analyzer.js';

const SPECS_DIR = '.kiro/specs';

export interface CollectorOptions {
  /** Project root absolute path. */
  projectRoot: string;
  /** Feature name (subdirectory under .kiro/specs/). If undefined, the latest is auto-detected. */
  feature?: string;
  /** Skip git analysis (for tests / pure spec runs). */
  skipGit?: boolean;
}

export interface CollectorResult {
  context: FeatureContext;
  /** True when no spec files at all were found for the feature. */
  noSpecsFound: boolean;
  /** Available feature names (only populated when noSpecsFound is true). */
  availableFeatures?: string[];
}

/**
 * Collects spec and code-change context for a given feature.
 * Auto-detects the most recently modified feature when no name is given.
 */
export async function collectContext(opts: CollectorOptions): Promise<CollectorResult> {
  const { projectRoot, skipGit = false } = opts;
  const warnings: ContextWarning[] = [];

  // Resolve feature name
  let feature = opts.feature;
  if (!feature) {
    const auto = await detectLatestFeature(projectRoot);
    if (!auto) {
      const available = await listSubdirectories(join(projectRoot, SPECS_DIR));
      return {
        context: emptyContext(''),
        noSpecsFound: true,
        availableFeatures: available,
      };
    }
    feature = auto;
  }

  const specsRoot = join(projectRoot, SPECS_DIR, feature);
  const requirementsPath = join(specsRoot, 'requirements.md');
  const designPath = join(specsRoot, 'design.md');
  const tasksPath = join(specsRoot, 'tasks.md');

  const availableFiles: string[] = [];
  const missingFiles: string[] = [];

  // Read all three files
  const reqResult = await safeReadFile(requirementsPath);
  if (reqResult.isError) {
    missingFiles.push(requirementsPath);
    warnings.push({
      type: 'missing_file',
      message: `Requirements file not found: ${requirementsPath}`,
      path: requirementsPath,
    });
  } else {
    availableFiles.push(requirementsPath);
  }

  const designResult = await safeReadFile(designPath);
  if (designResult.isError) {
    missingFiles.push(designPath);
    warnings.push({
      type: 'missing_file',
      message: `Design file not found: ${designPath}`,
      path: designPath,
    });
  } else {
    availableFiles.push(designPath);
  }

  const tasksResult = await safeReadFile(tasksPath);
  if (tasksResult.isError) {
    missingFiles.push(tasksPath);
    warnings.push({
      type: 'missing_file',
      message: `Tasks file not found: ${tasksPath}`,
      path: tasksPath,
    });
  } else {
    availableFiles.push(tasksPath);
  }

  // No spec files at all → return empty result
  if (availableFiles.length === 0) {
    const available = await listSubdirectories(join(projectRoot, SPECS_DIR));
    return {
      context: {
        feature,
        specs: emptySpecContext(availableFiles, missingFiles),
        codeChanges: {
          available: false,
          changedFiles: [],
          publicInterfaces: [],
          configChanges: [],
        },
        warnings,
      },
      noSpecsFound: true,
      availableFeatures: available,
    };
  }

  // Parse what we have
  const requirements = reqResult.isError ? [] : parseRequirementsSafe(reqResult.value, warnings);
  const designInfo = designResult.isError
    ? { interfaces: [], dataModels: [], errorHandling: [] }
    : parseDesignSafe(designResult.value, warnings);
  const taskStatus = tasksResult.isError ? [] : parseTasksSafe(tasksResult.value, warnings);

  const specs: SpecContext = {
    requirements,
    designInfo,
    taskStatus,
    availableFiles,
    missingFiles,
  };

  // Git analysis (best-effort)
  let codeChanges = {
    available: false,
    changedFiles: [],
    publicInterfaces: [],
    configChanges: [],
  } as FeatureContext['codeChanges'];

  if (!skipGit) {
    const gitResult = await analyzeGitChanges(projectRoot);
    codeChanges = gitResult.context;
    warnings.push(...gitResult.warnings);
  }

  return {
    context: {
      feature,
      specs,
      codeChanges,
      warnings,
    },
    noSpecsFound: false,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function emptyContext(feature: string): FeatureContext {
  return {
    feature,
    specs: emptySpecContext([], []),
    codeChanges: {
      available: false,
      changedFiles: [],
      publicInterfaces: [],
      configChanges: [],
    },
    warnings: [],
  };
}

function emptySpecContext(available: string[], missing: string[]): SpecContext {
  return {
    requirements: [],
    designInfo: { interfaces: [], dataModels: [], errorHandling: [] },
    taskStatus: [],
    availableFiles: available,
    missingFiles: missing,
  };
}

function parseRequirementsSafe(content: string, warnings: ContextWarning[]) {
  try {
    return parseRequirements(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push({
      type: 'parse_error',
      message: `Failed to parse requirements: ${message}`,
    });
    return [];
  }
}

function parseDesignSafe(content: string, warnings: ContextWarning[]) {
  try {
    return parseDesign(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push({
      type: 'parse_error',
      message: `Failed to parse design: ${message}`,
    });
    return { interfaces: [], dataModels: [], errorHandling: [] };
  }
}

function parseTasksSafe(content: string, warnings: ContextWarning[]) {
  try {
    return parseTasks(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push({
      type: 'parse_error',
      message: `Failed to parse tasks: ${message}`,
    });
    return [];
  }
}

/**
 * Detects the feature with the most recent modification time across its spec files.
 */
export async function detectLatestFeature(projectRoot: string): Promise<string | null> {
  const specsRoot = join(projectRoot, SPECS_DIR);
  const features = await listSubdirectories(specsRoot);
  if (features.length === 0) return null;

  let latest: { feature: string; mtime: number } | null = null;

  for (const feature of features) {
    const mtimes = await Promise.all(
      ['requirements.md', 'design.md', 'tasks.md'].map(async (name) => {
        const path = join(specsRoot, feature, name);
        const iso = await getModificationTime(path);
        return iso ? new Date(iso).getTime() : -Infinity;
      }),
    );
    const max = Math.max(...mtimes);
    if (max === -Infinity) continue;
    if (latest === null || max > latest.mtime) {
      latest = { feature, mtime: max };
    }
  }

  return latest?.feature ?? null;
}
