import { describe, it, expect } from 'vitest';
import { parseDistributionsConfig } from '../../../src/distribution/config-schema.js';

describe('parseDistributionsConfig', () => {
  it('returns null when input is undefined', () => {
    const r = parseDistributionsConfig(undefined);
    expect(r.config).toBeNull();
    expect(r.errors).toEqual([]);
  });

  it('parses a minimal valid block with defaults', () => {
    const r = parseDistributionsConfig({});
    expect(r.config).not.toBeNull();
    expect(r.config!.enabled).toBe(true);
    expect(r.config!.globalDryRun).toBe(false);
    expect(r.config!.distributions).toEqual([]);
  });

  it('accepts a full distributions array', () => {
    const r = parseDistributionsConfig({
      enabled: true,
      globalDryRun: false,
      distributions: [
        {
          type: 'webhook',
          name: 'main',
          options: { url: 'https://example.com/hook' },
        },
        {
          type: 'slack',
          options: { webhookUrl: 'https://hooks.slack.com/x' },
        },
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.config!.distributions).toHaveLength(2);
  });

  it('rejects invalid type pattern', () => {
    const r = parseDistributionsConfig({
      distributions: [{ type: 'Bad-Type', options: {} }],
    });
    expect(r.config).toBeNull();
    expect(r.errors.some(e => e.message.includes('type must match'))).toBe(true);
  });

  it('rejects duplicate (type, name) pairs', () => {
    const r = parseDistributionsConfig({
      distributions: [
        { type: 'webhook', name: 'one', options: {} },
        { type: 'webhook', name: 'one', options: {} },
      ],
    });
    expect(r.config).toBeNull();
    expect(r.errors.some(e => e.message.includes('Duplicate'))).toBe(true);
  });

  it('treats absent name as the type for uniqueness checks', () => {
    const r = parseDistributionsConfig({
      distributions: [
        { type: 'slack', options: {} },
        { type: 'slack', options: {} },
      ],
    });
    expect(r.config).toBeNull();
    expect(r.errors.some(e => e.message.includes('Duplicate'))).toBe(true);
  });

  it('rejects local source with .. segments', () => {
    const r = parseDistributionsConfig({
      distributions: [
        {
          type: 'custom',
          source: { kind: 'local', path: '../../etc/passwd' },
          options: {},
        },
      ],
    });
    expect(r.config).toBeNull();
    expect(r.errors.some(e => e.message.includes('..'))).toBe(true);
  });

  it('rejects retry with maxDelayMs < baseDelayMs', () => {
    const r = parseDistributionsConfig({
      distributions: [
        {
          type: 'webhook',
          retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 500 },
          options: {},
        },
      ],
    });
    expect(r.config).toBeNull();
    expect(r.errors.some(e => e.message.includes('maxDelayMs must be >='))).toBe(true);
  });

  it('rejects retry.maxAttempts above the upper bound', () => {
    const r = parseDistributionsConfig({
      distributions: [
        {
          type: 'webhook',
          retry: { maxAttempts: 99, baseDelayMs: 0, maxDelayMs: 0 },
          options: {},
        },
      ],
    });
    expect(r.config).toBeNull();
  });
});
