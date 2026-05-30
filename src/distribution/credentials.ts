// Kiro Testbrief - Credential Resolver
// Walks an arbitrary tree of options and replaces ${VAR} or ${secrets.path}
// references with values from process.env / .test-documentation/secrets.yaml.
//
// Only fully-bracketed values like "${VAR}" are resolved. Partial interpolation
// like "prefix-${VAR}-suffix" is intentionally left as a literal — adapters
// that need string concatenation must do it via separate fields.

import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { CredentialError } from './types.js';
import { safeReadFile, pathExists } from '../utils/file-system.js';

const REFERENCE_PATTERN = /^\$\{([a-zA-Z_][\w.]*)\}$/;
const SECRETS_PATH = '.test-documentation/secrets.yaml';

export interface ResolvedOptions {
  /** The fully resolved options tree (no ${...} references remain). */
  readonly options: Record<string, unknown>;
  /** Set of values that came from env or secrets — used by the redactor. */
  readonly resolvedSecretValues: ReadonlyArray<string>;
  /** Warnings (e.g. partial interpolation found, secrets.yaml not gitignored). */
  readonly warnings: ReadonlyArray<string>;
}

export interface ResolverEnvironment {
  /** Env source. Defaults to `process.env`; injectable for tests. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Resolves credential references in `rawOptions` against env vars and
 * the gitignored secrets.yaml. Throws `CredentialError` if any required
 * reference is missing.
 */
export async function resolveCredentials(
  rawOptions: unknown,
  projectRoot: string,
  envOverride?: ResolverEnvironment,
): Promise<ResolvedOptions> {
  const env = envOverride?.env ?? process.env;
  const warnings: string[] = [];
  const resolvedValues = new Set<string>();

  // Load secrets.yaml once if present
  const secretsTree = await loadSecrets(projectRoot, warnings);

  const walk = (value: unknown, path: string): unknown => {
    if (typeof value === 'string') {
      // Detect partial interpolation and warn (but leave literal)
      if (
        value.includes('${') &&
        value.includes('}') &&
        !REFERENCE_PATTERN.test(value)
      ) {
        warnings.push(
          `Partial credential interpolation at ${path} is not supported; leaving as literal: "${value}".`,
        );
        return value;
      }

      const match = value.match(REFERENCE_PATTERN);
      if (!match) return value;

      const ref = match[1];
      const resolved = resolveReference(ref, env, secretsTree);

      if (resolved === undefined) {
        throw new CredentialError(
          `Unresolved credential reference \${${ref}} at ${path}`,
        );
      }

      resolvedValues.add(resolved);
      return resolved;
    }

    if (Array.isArray(value)) {
      return value.map((v, i) => walk(v, `${path}[${i}]`));
    }

    if (value !== null && typeof value === 'object') {
      const result: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        result[k] = walk(v, `${path}.${k}`);
      }
      return result;
    }

    return value;
  };

  const resolved = walk(rawOptions, '$');
  if (resolved === null || typeof resolved !== 'object' || Array.isArray(resolved)) {
    throw new CredentialError(
      'Resolved options must be an object at the top level',
    );
  }

  return {
    options: resolved as Record<string, unknown>,
    resolvedSecretValues: [...resolvedValues],
    warnings,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function resolveReference(
  ref: string,
  env: NodeJS.ProcessEnv,
  secretsTree: Record<string, unknown>,
): string | undefined {
  if (ref.startsWith('secrets.')) {
    const path = ref.slice('secrets.'.length);
    return lookupSecretsPath(secretsTree, path);
  }
  return env[ref];
}

function lookupSecretsPath(
  tree: Record<string, unknown>,
  path: string,
): string | undefined {
  const parts = path.split('.');
  let current: unknown = tree;
  for (const part of parts) {
    if (current && typeof current === 'object' && !Array.isArray(current)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

async function loadSecrets(
  projectRoot: string,
  warnings: string[],
): Promise<Record<string, unknown>> {
  const path = join(projectRoot, SECRETS_PATH);
  if (!(await pathExists(path))) return {};

  // Check gitignore status
  const gitignorePath = join(projectRoot, '.gitignore');
  if (await pathExists(gitignorePath)) {
    const gitignore = await safeReadFile(gitignorePath);
    if (!gitignore.isError) {
      const ignored = gitignore.value
        .split('\n')
        .some(line => line.trim().includes('.test-documentation/secrets.yaml')
          || line.trim() === '.test-documentation/'
          || line.trim() === '.test-documentation');
      if (!ignored) {
        warnings.push(
          `${SECRETS_PATH} exists but is not listed in .gitignore — secrets may be committed!`,
        );
      }
    }
  } else {
    warnings.push(
      `${SECRETS_PATH} exists but no .gitignore was found — secrets may be committed!`,
    );
  }

  const result = await safeReadFile(path);
  if (result.isError) return {};

  try {
    const parsed = parseYaml(result.value);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      warnings.push(`${SECRETS_PATH} root must be a YAML mapping; ignoring file.`);
      return {};
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push(`Failed to parse ${SECRETS_PATH}: ${message}`);
    return {};
  }
}
