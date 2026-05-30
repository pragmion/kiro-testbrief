// Kiro Testbrief - Template Engine
// Loads custom or default Markdown templates and resolves {{placeholders}}.

import { join } from 'node:path';
import type {
  LoadedTemplate,
  ResolvedTemplate,
  SupportedLanguage,
  TemplateData,
} from '../types.js';
import { safeReadFile } from '../utils/file-system.js';
import { getDefaultTemplate } from './default-template.js';

const KNOWN_PLACEHOLDERS = new Set([
  'feature_name',
  'date',
  'test_cases',
  'preconditions',
  'test_data',
  'overview',
]);

/**
 * Loads the template for a project. Tries the custom path first, then falls back
 * to the bundled default template.
 *
 * Returns warnings when the custom template is unreadable or empty (instead of
 * throwing), so callers can decide how to surface the issue.
 */
export async function loadTemplate(
  projectRoot: string,
  language: SupportedLanguage,
  customPath?: string,
): Promise<LoadedTemplate> {
  const warnings: string[] = [];
  const path = customPath ?? join(projectRoot, '.test-documentation', 'template.md');

  // Only attempt the custom path if explicitly configured
  // (we don't want to silently ignore a default template at .test-documentation/template.md
  //  if it exists, so we always check)
  const result = await safeReadFile(path);
  if (!result.isError) {
    if (result.value.trim().length === 0) {
      warnings.push(`Custom template at ${path} is empty — falling back to default template.`);
      return {
        source: 'default',
        content: getDefaultTemplate(language),
        warnings,
      };
    }
    return {
      source: 'custom',
      content: result.value,
      path,
      warnings,
    };
  }

  // No custom template (or unreadable) — silent fallback when path is the implicit default
  if (customPath) {
    warnings.push(`Custom template at ${path} is not readable — using default template.`);
  }

  return {
    source: 'default',
    content: getDefaultTemplate(language),
    warnings,
  };
}

/**
 * Resolves a template by replacing all {{placeholder}} occurrences with the
 * corresponding TemplateData fields. Unknown placeholders are replaced with an
 * empty string and reported in `unresolvedPlaceholders`.
 */
export function resolveTemplate(template: string, data: TemplateData): ResolvedTemplate {
  const unresolved = new Set<string>();

  const content = template.replace(/\{\{\s*([a-zA-Z_][\w]*)\s*\}\}/g, (_match, name: string) => {
    if (KNOWN_PLACEHOLDERS.has(name)) {
      const value = (data as unknown as Record<string, string>)[name];
      return value ?? '';
    }
    unresolved.add(name);
    return '';
  });

  return {
    content,
    unresolvedPlaceholders: [...unresolved],
  };
}
