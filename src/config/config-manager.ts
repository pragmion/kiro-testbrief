// Kiro Testbrief - Configuration Manager
// Loads, validates, and merges configuration from .test-documentation/config.{yaml,json}.

import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import type {
  ResolvedConfig,
  SupportedLanguage,
  DetailLevel,
  IncludedSection,
  ConfigValidationResult,
  ConfigValidationError,
} from '../types.js';
import { safeReadFile, safeWriteFile } from '../utils/file-system.js';
import { parseDistributionsConfig } from '../distribution/config-schema.js';

// ─── Defaults ──────────────────────────────────────────────────────────────

export const DEFAULT_CONFIG: ResolvedConfig = {
  outputDir: '.test-documentation/output/',
  language: 'de',
  sections: ['overview', 'preconditions', 'test_cases', 'test_data'],
  detailLevel: 'mittel',
};

// ─── Schemas ───────────────────────────────────────────────────────────────

const SUPPORTED_LANGUAGES: SupportedLanguage[] = ['de', 'en'];
const DETAIL_LEVELS: DetailLevel[] = ['minimal', 'mittel', 'ausführlich'];
const INCLUDED_SECTIONS: IncludedSection[] = ['overview', 'preconditions', 'test_cases', 'test_data'];

const ConfigSchema = z.object({
  outputDir: z.string().min(1).optional(),
  language: z.enum(['de', 'en']).optional(),
  sections: z.array(z.enum(['overview', 'preconditions', 'test_cases', 'test_data'])).optional(),
  detailLevel: z.enum(['minimal', 'mittel', 'ausführlich']).optional(),
  templatePath: z.string().min(1).optional(),
  distributions: z.unknown().optional(),
}).strict();

// ─── Public API ────────────────────────────────────────────────────────────

const CONFIG_DIR = '.test-documentation';
const CONFIG_FILENAMES = ['config.yaml', 'config.yml', 'config.json'];

/**
 * Loads and resolves the configuration for a project.
 * Returns the resolved config (merged with defaults) and any validation warnings/errors.
 */
export async function loadConfig(projectRoot: string): Promise<ConfigValidationResult> {
  const errors: ConfigValidationError[] = [];
  const warnings: string[] = [];

  // Try each candidate path
  let parsedContent: unknown = null;
  let foundPath: string | null = null;

  for (const filename of CONFIG_FILENAMES) {
    const path = join(projectRoot, CONFIG_DIR, filename);
    const result = await safeReadFile(path);

    if (result.isError) continue;

    foundPath = path;
    try {
      parsedContent = filename.endsWith('.json')
        ? JSON.parse(result.value)
        : (parseYaml(result.value) ?? {});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warnings.push(`Failed to parse ${path}: ${message} — using defaults.`);
      parsedContent = null;
    }
    break;
  }

  // No file found → return defaults
  if (foundPath === null || parsedContent === null) {
    return { valid: true, config: DEFAULT_CONFIG, errors, warnings };
  }

  // Validate
  const result = ConfigSchema.safeParse(parsedContent);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const fieldPath = issue.path.join('.');
      const validOptions = extractValidOptions(issue, fieldPath);
      errors.push({
        field: fieldPath || '<root>',
        value: getValueAtPath(parsedContent, issue.path),
        validOptions,
        message: issue.message,
      });
    }
    return { valid: false, config: DEFAULT_CONFIG, errors, warnings };
  }

  // Merge with defaults
  const config: ResolvedConfig = {
    outputDir: result.data.outputDir ?? DEFAULT_CONFIG.outputDir,
    language: result.data.language ?? DEFAULT_CONFIG.language,
    sections: result.data.sections ?? DEFAULT_CONFIG.sections,
    detailLevel: result.data.detailLevel ?? DEFAULT_CONFIG.detailLevel,
    templatePath: result.data.templatePath,
  };

  // Parse the optional distributions block
  if (result.data.distributions !== undefined) {
    const distResult = parseDistributionsConfig(result.data.distributions);
    if (distResult.errors.length > 0) {
      for (const e of distResult.errors) {
        errors.push({
          field: `distributions.${e.field}`,
          value: undefined,
          validOptions: [],
          message: e.message,
        });
      }
      return { valid: false, config, errors, warnings };
    }
    if (distResult.config) {
      config.distributions = distResult.config;
    }
  }

  return { valid: true, config, errors, warnings };
}

/**
 * Creates a default configuration file at .test-documentation/config.yaml.
 * Returns the absolute path to the created file.
 */
export async function initConfig(projectRoot: string): Promise<{ path: string; warnings: string[] }> {
  const path = join(projectRoot, CONFIG_DIR, 'config.yaml');
  const content = `# Kiro Testbrief Configuration
# Place at: .test-documentation/config.yaml

outputDir: ".test-documentation/output/"
language: de              # de | en
detailLevel: mittel       # minimal | mittel | ausführlich
sections:
  - overview
  - preconditions
  - test_cases
  - test_data

# Optional: custom Markdown template (with {{placeholders}})
# templatePath: ".test-documentation/template.md"
`;

  const result = await safeWriteFile(path, content);
  if (result.isError) {
    return { path, warnings: [`Could not create config file: ${result.error.message}`] };
  }

  return { path, warnings: [] };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function extractValidOptions(issue: z.ZodIssue, _fieldPath: string): string[] {
  if (issue.code === 'invalid_enum_value' && 'options' in issue) {
    return issue.options as string[];
  }
  // Fallback for known fields
  return getKnownOptions(issue.path);
}

function getKnownOptions(path: (string | number)[]): string[] {
  const last = path[path.length - 1];
  if (last === 'language') return SUPPORTED_LANGUAGES;
  if (last === 'detailLevel') return DETAIL_LEVELS;
  if (typeof last === 'number' && path[path.length - 2] === 'sections') return INCLUDED_SECTIONS;
  return [];
}

function getValueAtPath(obj: unknown, path: (string | number)[]): unknown {
  let current: unknown = obj;
  for (const key of path) {
    if (current && typeof current === 'object') {
      current = (current as Record<string, unknown>)[String(key)];
    } else {
      return undefined;
    }
  }
  return current;
}
