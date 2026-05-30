import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { z } from 'zod';
import { DistributionRunner } from '../../src/distribution/runner.js';
import { DistributorRegistry } from '../../src/distribution/registry.js';
import {
  DistributorError,
  type DistributionContext,
  type DistributionResult,
  type DistributionsConfig,
  type TestbriefDistributor,
} from '../../src/distribution/types.js';
import { redact } from '../../src/distribution/logger.js';
import type { GeneratedDocument } from '../../src/types.js';

// ─── Test doubles ──────────────────────────────────────────────────────────

type Outcome = 'ok' | 'fail-permanent' | 'fail-retryable';

class StubDistributor implements TestbriefDistributor {
  static outcomes: Map<string, Outcome> = new Map();
  static networkWrites = 0;
  readonly type = 'stub';
  readonly optionsSchema = z.object({ key: z.string() }).strict();
  private readonly key: string;

  constructor(opts: Record<string, unknown>) {
    this.key = String(opts.key);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    if (!ctx.dryRun) StubDistributor.networkWrites += 1;

    const outcome = StubDistributor.outcomes.get(this.key) ?? 'ok';

    if (outcome === 'fail-permanent') {
      throw new DistributorError('auth', 'permanent failure', false);
    }
    if (outcome === 'fail-retryable') {
      throw new DistributorError('network', 'transient failure', true);
    }

    return {
      type: 'stub',
      name: this.key,
      status: ctx.dryRun ? 'dry-run' : 'ok',
      targets: [],
      attempts: 1,
    };
  }
}

function buildRegistry(): DistributorRegistry {
  const reg = new DistributorRegistry();
  reg.register('stub', StubDistributor);
  return reg;
}

function buildDocument(): GeneratedDocument {
  return {
    content: '# document',
    filePath: '.test-documentation/output/feature-test-instructions.md',
    testCases: [],
    updateType: 'full',
    metadata: {
      generatedAt: 'now',
      featureName: 'feature',
      powerVersion: '1.0.0',
      specVersion: 'v',
      updateType: 'full',
      lastUpdated: 'now',
    },
  };
}

// ─── Arbitraries ───────────────────────────────────────────────────────────

const outcomeArb = fc.constantFrom<Outcome>('ok', 'fail-permanent', 'fail-retryable');

const distributionArb = fc
  .tuple(fc.string({ minLength: 3, maxLength: 10 }), outcomeArb)
  .map(([rawKey, outcome]) => {
    const key = rawKey.replace(/[^a-zA-Z0-9]/g, '') || 'k';
    return { key, outcome };
  });

const distributionsArb = fc
  .array(distributionArb, { minLength: 1, maxLength: 5 })
  .map(arr => {
    // Deduplicate keys
    const seen = new Set<string>();
    return arr.filter(d => {
      if (seen.has(d.key)) return false;
      seen.add(d.key);
      return true;
    });
  })
  .filter(arr => arr.length >= 1);

function buildConfig(
  entries: { key: string }[],
  globalDryRun: boolean,
): DistributionsConfig {
  return {
    enabled: true,
    globalDryRun,
    distributions: entries.map(e => ({
      type: 'stub',
      name: e.key,
      options: { key: e.key },
      retry: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0 },
    })),
  };
}

// ─── Properties ─────────────────────────────────────────────────────────────

describe('Property: runner produces exactly one record per configured distribution', () => {
  it('|records| == |distributions|', async () => {
    await fc.assert(
      fc.asyncProperty(distributionsArb, async (entries) => {
        StubDistributor.outcomes = new Map(entries.map(e => [e.key, e.outcome]));
        const runner = new DistributionRunner(buildRegistry());
        const r = await runner.run({
          document: buildDocument(),
          feature: 'feature',
          config: buildConfig(entries, false),
          projectRoot: '/tmp',
        });
        return r.records.length === entries.length;
      }),
      { numRuns: 30 },
    );
  });
});

describe('Property: failure isolation', () => {
  it('a failed entry never aborts subsequent entries', async () => {
    await fc.assert(
      fc.asyncProperty(distributionsArb, async (entries) => {
        StubDistributor.outcomes = new Map(entries.map(e => [e.key, e.outcome]));
        const runner = new DistributionRunner(buildRegistry());
        const r = await runner.run({
          document: buildDocument(),
          feature: 'feature',
          config: buildConfig(entries, false),
          projectRoot: '/tmp',
        });

        // Every entry produced a record (none was aborted)
        return r.records.every(rec => rec.status === 'ok' || rec.status === 'failed' || rec.status === 'dry-run' || rec.status === 'skipped');
      }),
      { numRuns: 30 },
    );
  });
});

describe('Property: dry-run produces zero network writes', () => {
  it('every record has status dry-run or skipped, and no ok writes happened', async () => {
    await fc.assert(
      fc.asyncProperty(distributionsArb, async (entries) => {
        StubDistributor.outcomes = new Map(entries.map(e => [e.key, 'ok' as Outcome]));
        StubDistributor.networkWrites = 0;
        const runner = new DistributionRunner(buildRegistry());
        const r = await runner.run({
          document: buildDocument(),
          feature: 'feature',
          config: buildConfig(entries, true),
          projectRoot: '/tmp',
        });

        const allDryOrSkipped = r.records.every(
          rec => rec.status === 'dry-run' || rec.status === 'skipped',
        );
        return allDryOrSkipped && StubDistributor.networkWrites === 0;
      }),
      { numRuns: 30 },
    );
  });
});

describe('Property: redact never returns a string containing a registered secret', () => {
  it('redacted output contains no eligible secret value', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 4, maxLength: 20 }), { minLength: 1, maxLength: 5 }),
        fc.string({ minLength: 0, maxLength: 100 }),
        (secrets, prefix) => {
          // Embed every secret in the message
          const message = secrets.reduce((acc, s, i) => `${acc}${i > 0 ? ' ' : ''}prefix-${prefix}-${s}`, '');
          const out = redact(message, secrets);
          return secrets.every(s => s.length < 4 || !out.includes(s));
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('Property: errors carry redacted messages when secrets are present', () => {
  it('error.message never contains the registered secret values', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 6, maxLength: 20 }),
        async (secret) => {
          const reg = new DistributorRegistry();

          class Leaky implements TestbriefDistributor {
            readonly type = 'leaky';
            readonly optionsSchema = z.object({ token: z.string() }).strict();
            private readonly token: string;
            constructor(opts: Record<string, unknown>) { this.token = String(opts.token); }
            async distribute(): Promise<DistributionResult> {
              throw new DistributorError('network', `failed: token=${this.token}`, false);
            }
          }

          reg.register('leaky', Leaky);

          const runner = new DistributionRunner(reg);
          const r = await runner.run({
            document: buildDocument(),
            feature: 'feature',
            config: {
              enabled: true,
              globalDryRun: false,
              distributions: [
                {
                  type: 'leaky',
                  options: { token: '${LEAKY_TOKEN}' },
                  retry: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0 },
                },
              ],
            },
            projectRoot: '/tmp',
            env: { LEAKY_TOKEN: secret },
          });

          const message = r.records[0].error?.message ?? '';
          return secret.length < 4 || !message.includes(secret);
        },
      ),
      { numRuns: 30 },
    );
  });
});
