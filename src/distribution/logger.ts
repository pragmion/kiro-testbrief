// Kiro Testbrief - Redacting Logger
// Wraps a base console logger and masks any registered secret value or
// well-known sensitive pattern (Bearer / Basic / JWT) before output.

import type { RedactingLogger } from './types.js';

const MASK = '***';
const MIN_REDACT_LEN = 4;

const SENSITIVE_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-+/=]{8,}/g,
  /Authorization:\s*Basic\s+[A-Za-z0-9+/=]{8,}/gi,
  /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,}\.[A-Za-z0-9_\-]{5,}\b/g,
];

export interface BaseLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  debug(msg: string, meta?: Record<string, unknown>): void;
}

/**
 * Builds a redacting logger that masks the supplied secret values plus
 * common token shapes. Pass an empty array if no secrets are known.
 */
export function createRedactingLogger(
  secretValues: ReadonlyArray<string>,
  base: BaseLogger = consoleLogger,
): RedactingLogger {
  const eligible = secretValues.filter(v => v.length >= MIN_REDACT_LEN);

  const redactValue = (input: unknown): unknown => {
    if (typeof input === 'string') return redactString(input, eligible);
    if (Array.isArray(input)) return input.map(redactValue);
    if (input !== null && typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        out[k] = redactValue(v);
      }
      return out;
    }
    return input;
  };

  const redactMeta = (meta?: Record<string, unknown>): Record<string, unknown> | undefined => {
    if (!meta) return meta;
    return redactValue(meta) as Record<string, unknown>;
  };

  return {
    info: (msg, meta) => base.info(redactString(msg, eligible), redactMeta(meta)),
    warn: (msg, meta) => base.warn(redactString(msg, eligible), redactMeta(meta)),
    error: (msg, meta) => base.error(redactString(msg, eligible), redactMeta(meta)),
    debug: (msg, meta) => base.debug(redactString(msg, eligible), redactMeta(meta)),
  };
}

/**
 * Pure helper exposed for use by other components (manifest writer,
 * error reporter) that need to redact strings without a full logger.
 */
export function redact(input: string, secretValues: ReadonlyArray<string>): string {
  const eligible = secretValues.filter(v => v.length >= MIN_REDACT_LEN);
  return redactString(input, eligible);
}

// ─── Internals ─────────────────────────────────────────────────────────────

function redactString(input: string, eligible: ReadonlyArray<string>): string {
  let out = input;
  for (const value of eligible) {
    if (out.includes(value)) {
      out = splitAndJoin(out, value, MASK);
    }
  }
  for (const re of SENSITIVE_PATTERNS) {
    out = out.replace(re, MASK);
  }
  return out;
}

/** String replace-all without regex escaping headaches. */
function splitAndJoin(haystack: string, needle: string, replacement: string): string {
  if (needle.length === 0) return haystack;
  return haystack.split(needle).join(replacement);
}

const consoleLogger: BaseLogger = {
  // eslint-disable-next-line no-console
  info: (msg, meta) => meta ? console.error(`[info] ${msg}`, meta) : console.error(`[info] ${msg}`),
  // eslint-disable-next-line no-console
  warn: (msg, meta) => meta ? console.error(`[warn] ${msg}`, meta) : console.error(`[warn] ${msg}`),
  // eslint-disable-next-line no-console
  error: (msg, meta) => meta ? console.error(`[error] ${msg}`, meta) : console.error(`[error] ${msg}`),
  // Debug suppressed unless explicitly opted into via env
  debug: (msg, meta) => {
    if (process.env.TESTBRIEF_DEBUG) {
      // eslint-disable-next-line no-console
      meta ? console.error(`[debug] ${msg}`, meta) : console.error(`[debug] ${msg}`);
    }
  },
};
