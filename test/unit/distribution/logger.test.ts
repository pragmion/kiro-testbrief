import { describe, it, expect } from 'vitest';
import { createRedactingLogger, redact, type BaseLogger } from '../../../src/distribution/logger.js';

function recordingLogger(): { base: BaseLogger; messages: string[]; metas: unknown[] } {
  const messages: string[] = [];
  const metas: unknown[] = [];
  const push = (msg: string, meta?: Record<string, unknown>) => {
    messages.push(msg);
    metas.push(meta);
  };
  return {
    base: { info: push, warn: push, error: push, debug: push },
    messages,
    metas,
  };
}

describe('redact', () => {
  it('replaces a registered secret value', () => {
    expect(redact('the token is supersecret', ['supersecret']))
      .toBe('the token is ***');
  });

  it('ignores secrets shorter than 4 characters', () => {
    expect(redact('value: abc', ['abc'])).toBe('value: abc');
  });

  it('redacts Bearer tokens', () => {
    expect(redact('Authorization: Bearer abcdefghijk', []))
      .toContain('***');
  });

  it('redacts JWTs', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxMjM0NTY3ODkw.SflKxwRJSMeKKF';
    expect(redact(`token=${jwt}`, [])).not.toContain(jwt);
  });

  it('redacts Basic auth headers', () => {
    expect(redact('Authorization: Basic dXNlcjpwYXNzd29yZA==', []))
      .toContain('***');
  });
});

describe('createRedactingLogger', () => {
  it('passes through non-secret messages', () => {
    const { base, messages } = recordingLogger();
    const log = createRedactingLogger(['secretvalue'], base);
    log.info('hello world');
    expect(messages).toEqual(['hello world']);
  });

  it('redacts secret values in messages', () => {
    const { base, messages } = recordingLogger();
    const log = createRedactingLogger(['secretvalue'], base);
    log.warn('the password is secretvalue');
    expect(messages[0]).toBe('the password is ***');
  });

  it('redacts secret values in meta objects', () => {
    const { base, metas } = recordingLogger();
    const log = createRedactingLogger(['hush'], base);
    log.info('tag', { token: 'hush', other: 'plain' });
    expect((metas[0] as { token: string }).token).toBe('***');
    expect((metas[0] as { other: string }).other).toBe('plain');
  });
});
