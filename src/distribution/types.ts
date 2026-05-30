// Kiro Testbrief - Distribution Public Contract
// This module is the stable, semver-protected entry point that external
// adapter packages depend on. Breaking changes here require a major version
// bump of kiro-testbrief.

import type { ZodType } from 'zod';
import type { GeneratedDocument } from '../types.js';

// ─── Adapter Contract ──────────────────────────────────────────────────────

/**
 * The single contract every distributor must implement.
 *
 * Implementations:
 * - declare a `type` string (matched against config `distributions[].type`)
 * - declare a Zod schema for their options
 * - implement `distribute(ctx)` returning concrete target identifiers
 * - never perform network writes when `ctx.dryRun` is true
 * - throw only `DistributorError` (or its subclasses)
 */
export interface TestbriefDistributor {
  readonly type: string;
  readonly optionsSchema: ZodType<unknown>;
  distribute(ctx: DistributionContext): Promise<DistributionResult>;
}

/** Constructor signature used by the registry to instantiate adapters. */
export type DistributorConstructor = new (
  options: Record<string, unknown>,
) => TestbriefDistributor;

// ─── Distribution Context ──────────────────────────────────────────────────

/**
 * Per-call context passed to a distributor's `distribute` method.
 * The runner builds this from the resolved configuration and the document.
 */
export interface DistributionContext {
  readonly document: GeneratedDocument;
  readonly feature: string;
  readonly options: Record<string, unknown>;
  readonly previousTargets: ReadonlyArray<DistributionTarget>;
  readonly dryRun: boolean;
  readonly logger: RedactingLogger;
}

// ─── Distribution Result ───────────────────────────────────────────────────

/**
 * The outcome of running a single distributor.
 * `attempts` is set by the runner (adapters may leave it as 1).
 */
export interface DistributionResult {
  readonly type: string;
  readonly name: string;
  readonly status: DistributionStatus;
  readonly targets: ReadonlyArray<DistributionTarget>;
  readonly error?: { readonly code: string; readonly message: string };
  readonly attempts: number;
}

export type DistributionStatus = 'ok' | 'failed' | 'skipped' | 'dry-run';

// ─── Distribution Targets ──────────────────────────────────────────────────

/**
 * Discriminated union of concrete remote objects a distributor can produce.
 * Persisted in the manifest to enable idempotent updates on subsequent runs.
 */
export type DistributionTarget =
  | { readonly kind: 'confluence-page'; readonly pageId: string; readonly version: number; readonly url: string }
  | { readonly kind: 'jira-issue'; readonly issueKey: string; readonly tcId: string; readonly url: string }
  | { readonly kind: 'email-message'; readonly messageId: string; readonly recipients: ReadonlyArray<string> }
  | { readonly kind: 'slack-message'; readonly ts?: string; readonly channel?: string }
  | { readonly kind: 'webhook-call'; readonly statusCode: number; readonly receivedAt: string }
  | { readonly kind: 'file-copy'; readonly absolutePath: string };

// ─── Distribution Record (manifest) ────────────────────────────────────────

/**
 * One entry per configured distribution, stored on the ManifestEntry.
 */
export interface DistributionRecord {
  readonly type: string;
  readonly name: string;
  readonly lastDistributedAt: string;
  readonly status: DistributionStatus;
  readonly targets: ReadonlyArray<DistributionTarget>;
  readonly attempts: number;
  readonly error?: { readonly code: string; readonly message: string };
}

// ─── Distribution Report ───────────────────────────────────────────────────

/** Aggregate result returned by the runner for a single generation run. */
export interface DistributionReport {
  readonly status: 'completed' | 'skipped' | 'aborted';
  readonly records: ReadonlyArray<DistributionRecord>;
}

// ─── Configuration ─────────────────────────────────────────────────────────

export interface DistributionsConfig {
  readonly enabled: boolean;
  readonly globalDryRun: boolean;
  readonly distributions: ReadonlyArray<DistributionEntry>;
}

export interface DistributionEntry {
  readonly type: string;
  readonly name?: string;
  readonly enabled?: boolean;
  readonly policy?: ExecutionPolicy;
  readonly retry?: RetryPolicy;
  readonly source?: ExternalSourceDescriptor;
  readonly options: Record<string, unknown>;
}

export interface ExecutionPolicy {
  readonly onlyChanged?: boolean;
  readonly onUpdateOnly?: boolean;
  readonly dryRun?: boolean;
}

export interface RetryPolicy {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

export type ExternalSourceDescriptor =
  | { readonly kind: 'npm'; readonly package: string }
  | { readonly kind: 'local'; readonly path: string };

// ─── Logger ────────────────────────────────────────────────────────────────

/**
 * Logger interface every distributor receives.
 * Implementations must mask any registered secret value before output.
 */
export interface RedactingLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  debug(msg: string, meta?: Record<string, unknown>): void;
}

// ─── Errors ────────────────────────────────────────────────────────────────

/**
 * Base error every adapter should throw.
 * The runner inspects `code` and `retryable` to decide the next action.
 */
export class DistributorError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = 'DistributorError';
    this.code = code;
    this.retryable = retryable;
  }
}

/** Raised when a `${VAR}` reference cannot be resolved. */
export class CredentialError extends DistributorError {
  constructor(message: string) {
    super('credential', message, false);
    this.name = 'CredentialError';
  }
}

/** Raised when an external adapter cannot be loaded or has an invalid shape. */
export class AdapterLoadError extends DistributorError {
  constructor(code: string, message: string) {
    super(code, message, false);
    this.name = 'AdapterLoadError';
  }
}
