import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { DistributionRunner } from '../../../src/distribution/runner.js';
import { DistributorRegistry } from '../../../src/distribution/registry.js';
import {
  DistributorError,
  type DistributionContext,
  type DistributionResult,
  type TestbriefDistributor,
} from '../../../src/distribution/types.js';
import type { GeneratedDocument } from '../../../src/types.js';

function makeDocument(): GeneratedDocument {
  return {
    content: '# doc',
    filePath: '.test-documentation/output/feature-test-instructions.md',
    testCases: [
      {
        id: 'TC-001',
        title: 'A',
        category: 'Funktional',
        priority: 'Hoch',
        sourceAcceptanceCriterion: '1.1',
        preconditions: [],
        steps: [],
        expectedResult: 'r',
        testData: [],
      },
    ],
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

class StubDistributor implements TestbriefDistributor {
  static calls = 0;
  readonly type = 'stub';
  readonly optionsSchema = z.object({}).strict();
  constructor(_: Record<string, unknown>) {}
  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    StubDistributor.calls += 1;
    if (ctx.dryRun) {
      return { type: 'stub', name: 'stub', status: 'dry-run', targets: [], attempts: 1 };
    }
    return { type: 'stub', name: 'stub', status: 'ok', targets: [], attempts: 1 };
  }
}

class FailingDistributor implements TestbriefDistributor {
  readonly type = 'failing';
  readonly optionsSchema = z.object({}).strict();
  constructor(_: Record<string, unknown>) {}
  async distribute(): Promise<DistributionResult> {
    throw new DistributorError('network', 'always fails', false);
  }
}

class RetryableDistributor implements TestbriefDistributor {
  static attemptsBeforeSuccess = 2;
  static observedAttempts = 0;
  readonly type = 'retryable';
  readonly optionsSchema = z.object({}).strict();
  constructor(_: Record<string, unknown>) {}
  async distribute(): Promise<DistributionResult> {
    RetryableDistributor.observedAttempts += 1;
    if (RetryableDistributor.observedAttempts < RetryableDistributor.attemptsBeforeSuccess) {
      throw new DistributorError('network', 'transient', true);
    }
    return { type: 'retryable', name: 'retryable', status: 'ok', targets: [], attempts: 1 };
  }
}

function buildRegistry(...entries: [string, new (opts: Record<string, unknown>) => TestbriefDistributor][]): DistributorRegistry {
  const reg = new DistributorRegistry();
  for (const [type, ctor] of entries) reg.register(type, ctor);
  return reg;
}

describe('DistributionRunner', () => {
  it('returns skipped when config.enabled is false', async () => {
    const runner = new DistributionRunner();
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: { enabled: false, globalDryRun: false, distributions: [] },
      projectRoot: '/tmp',
    });
    expect(r.status).toBe('skipped');
    expect(r.records).toEqual([]);
  });

  it('produces exactly one record per configured distribution', async () => {
    StubDistributor.calls = 0;
    const runner = new DistributionRunner(buildRegistry(['stub', StubDistributor]));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [
          { type: 'stub', name: 'a', options: {} },
          { type: 'stub', name: 'b', options: {} },
          { type: 'stub', name: 'c', options: {} },
        ],
      },
      projectRoot: '/tmp',
    });
    expect(r.records).toHaveLength(3);
    expect(r.records.every(rec => rec.status === 'ok')).toBe(true);
  });

  it('isolates failures: one failing distributor does not stop others', async () => {
    const runner = new DistributionRunner(buildRegistry(
      ['stub', StubDistributor],
      ['failing', FailingDistributor],
    ));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [
          { type: 'stub', options: {} },
          { type: 'failing', options: {}, retry: { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0 } },
          { type: 'stub', name: 'second', options: {} },
        ],
      },
      projectRoot: '/tmp',
    });
    expect(r.records).toHaveLength(3);
    expect(r.records[0].status).toBe('ok');
    expect(r.records[1].status).toBe('failed');
    expect(r.records[2].status).toBe('ok');
  });

  it('dry-run produces zero ok statuses', async () => {
    StubDistributor.calls = 0;
    const runner = new DistributionRunner(buildRegistry(['stub', StubDistributor]));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: true,
        distributions: [{ type: 'stub', options: {} }, { type: 'stub', name: 'b', options: {} }],
      },
      projectRoot: '/tmp',
    });
    expect(r.records.every(rec => rec.status === 'dry-run' || rec.status === 'skipped')).toBe(true);
  });

  it('skips entries with enabled=false', async () => {
    const runner = new DistributionRunner(buildRegistry(['stub', StubDistributor]));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [
          { type: 'stub', options: {}, enabled: false },
          { type: 'stub', name: 'b', options: {} },
        ],
      },
      projectRoot: '/tmp',
    });
    expect(r.records[0].status).toBe('skipped');
    expect(r.records[1].status).toBe('ok');
  });

  it('retries retryable errors up to maxAttempts', async () => {
    RetryableDistributor.observedAttempts = 0;
    RetryableDistributor.attemptsBeforeSuccess = 2;
    const runner = new DistributionRunner(buildRegistry(['retryable', RetryableDistributor]));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [
          {
            type: 'retryable',
            options: {},
            retry: { maxAttempts: 3, baseDelayMs: 0, maxDelayMs: 0 },
          },
        ],
      },
      projectRoot: '/tmp',
    });
    expect(r.records[0].status).toBe('ok');
    expect(RetryableDistributor.observedAttempts).toBe(2);
  });

  it('returns failed when retries are exhausted', async () => {
    RetryableDistributor.observedAttempts = 0;
    RetryableDistributor.attemptsBeforeSuccess = 99;
    const runner = new DistributionRunner(buildRegistry(['retryable', RetryableDistributor]));
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [
          {
            type: 'retryable',
            options: {},
            retry: { maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 0 },
          },
        ],
      },
      projectRoot: '/tmp',
    });
    expect(r.records[0].status).toBe('failed');
    expect(r.records[0].attempts).toBe(2);
  });

  it('reports adapter_load when an unknown type is configured', async () => {
    const runner = new DistributionRunner();
    const r = await runner.run({
      document: makeDocument(),
      feature: 'feature',
      config: {
        enabled: true,
        globalDryRun: false,
        distributions: [{ type: 'unknown-type', options: {} }],
      },
      projectRoot: '/tmp',
    });
    expect(r.records[0].status).toBe('failed');
    expect(r.records[0].error?.code).toBe('adapter_load');
  });
});
