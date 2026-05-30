// Kiro Testbrief - Distribution Runner
// Iterates configured distributions, isolates failures, applies retry
// policy, and aggregates results into a DistributionReport.

import type { GeneratedDocument, ManifestEntry } from '../types.js';
import { resolveCredentials } from './credentials.js';
import { createRedactingLogger, redact } from './logger.js';
import { DistributorRegistry } from './registry.js';
import type {
  DistributionEntry,
  DistributionRecord,
  DistributionReport,
  DistributionsConfig,
  DistributionStatus,
  DistributionTarget,
  RetryPolicy,
} from './types.js';
import { DistributorError } from './types.js';

const DEFAULT_RETRY: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 500,
  maxDelayMs: 5_000,
};

export interface DistributionRunInput {
  document: GeneratedDocument;
  feature: string;
  config: DistributionsConfig;
  previousEntry?: ManifestEntry;
  projectRoot: string;
  /** Override env for tests. */
  env?: NodeJS.ProcessEnv;
}

export class DistributionRunner {
  constructor(private readonly registry: DistributorRegistry = new DistributorRegistry()) {}

  async run(input: DistributionRunInput): Promise<DistributionReport> {
    const { document, feature, config, previousEntry, projectRoot } = input;

    if (!config.enabled) {
      return { status: 'skipped', records: [] };
    }

    const records: DistributionRecord[] = [];

    for (const entry of config.distributions) {
      const record = await this.runOne(
        entry,
        document,
        feature,
        previousEntry,
        config.globalDryRun,
        projectRoot,
        input.env,
      );
      records.push(record);
    }

    return { status: 'completed', records };
  }

  // ─── Per-entry execution ─────────────────────────────────────────────────

  private async runOne(
    entry: DistributionEntry,
    document: GeneratedDocument,
    feature: string,
    previousEntry: ManifestEntry | undefined,
    globalDryRun: boolean,
    projectRoot: string,
    env: NodeJS.ProcessEnv | undefined,
  ): Promise<DistributionRecord> {
    const entryName = entry.name ?? entry.type;
    const now = new Date().toISOString();

    // Policy gating
    if (entry.enabled === false) {
      return makeRecord(entry.type, entryName, 'skipped', 0, now, [], { code: 'disabled', message: 'enabled=false' });
    }

    const isFullRegen = document.updateType === 'full';
    if (entry.policy?.onlyChanged && isFullRegen && !previousEntry) {
      return makeRecord(entry.type, entryName, 'skipped', 0, now, [], { code: 'no_baseline', message: 'onlyChanged set, no prior baseline' });
    }
    if (entry.policy?.onUpdateOnly && isFullRegen) {
      return makeRecord(entry.type, entryName, 'skipped', 0, now, [], { code: 'on_update_only', message: 'onUpdateOnly set on full regeneration' });
    }

    const dryRun = globalDryRun || entry.policy?.dryRun === true;

    // Adapter resolution
    let Ctor;
    try {
      Ctor = await this.registry.resolve(entry.type, entry.source, projectRoot);
    } catch (err) {
      return makeFailure(entry.type, entryName, err, 0, now, []);
    }

    // Credential resolution
    let resolved;
    try {
      resolved = await resolveCredentials(entry.options, projectRoot, { env: env ?? process.env });
    } catch (err) {
      return makeFailure(entry.type, entryName, err, 0, now, []);
    }

    // Adapter instantiation (also runs Zod validation)
    let instance;
    try {
      instance = new Ctor(resolved.options);
    } catch (err) {
      // Zod ZodError or any constructor-time issue
      return makeFailure(entry.type, entryName, err, 0, now, [], 'invalid_options');
    }

    // Find previous targets
    const previousTargets = findPreviousTargets(previousEntry, entry.type, entryName);

    // Build the redacting logger for this run
    const logger = createRedactingLogger(resolved.resolvedSecretValues);

    const ctx = {
      document,
      feature,
      options: resolved.options,
      previousTargets,
      dryRun,
      logger,
    };

    // Retry loop
    const retry = entry.retry ?? DEFAULT_RETRY;
    let attempt = 0;
    let lastError: unknown;
    while (attempt < retry.maxAttempts) {
      attempt += 1;
      try {
        const result = await instance.distribute(ctx);
        return {
          type: result.type,
          name: result.name,
          lastDistributedAt: now,
          status: result.status,
          targets: result.targets,
          attempts: attempt,
          error: result.error,
        };
      } catch (err) {
        lastError = err;
        if (!isRetryable(err) || attempt >= retry.maxAttempts) break;
        const delay = Math.min(retry.baseDelayMs * 2 ** (attempt - 1), retry.maxDelayMs);
        await sleep(delay);
      }
    }

    return makeFailure(entry.type, entryName, lastError, attempt, now, [], undefined, resolved.resolvedSecretValues);
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function findPreviousTargets(
  previousEntry: ManifestEntry | undefined,
  type: string,
  name: string,
): ReadonlyArray<DistributionTarget> {
  if (!previousEntry?.distributions) return [];
  const match = previousEntry.distributions.find(d => d.type === type && d.name === name);
  return match?.targets ?? [];
}

export function isRetryable(error: unknown): boolean {
  if (error instanceof DistributorError) return error.retryable;
  // Unknown errors are conservatively non-retryable to avoid hammering targets
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

function makeRecord(
  type: string,
  name: string,
  status: DistributionStatus,
  attempts: number,
  now: string,
  targets: ReadonlyArray<DistributionTarget>,
  error?: { code: string; message: string },
): DistributionRecord {
  return {
    type,
    name,
    lastDistributedAt: now,
    status,
    targets,
    attempts,
    error,
  };
}

function makeFailure(
  type: string,
  name: string,
  err: unknown,
  attempts: number,
  now: string,
  targets: ReadonlyArray<DistributionTarget>,
  forcedCode?: string,
  redactValues: ReadonlyArray<string> = [],
): DistributionRecord {
  let code = forcedCode ?? 'unknown';
  let message = err instanceof Error ? err.message : String(err);

  if (err instanceof DistributorError) {
    code = forcedCode ?? err.code;
  } else if (forcedCode === undefined && hasZodIssues(err)) {
    code = 'invalid_options';
  }

  message = redact(message, redactValues);

  return {
    type,
    name,
    lastDistributedAt: now,
    status: 'failed',
    targets,
    attempts,
    error: { code, message },
  };
}

function hasZodIssues(err: unknown): boolean {
  return (
    err !== null &&
    typeof err === 'object' &&
    'issues' in err &&
    Array.isArray((err as { issues?: unknown }).issues)
  );
}
