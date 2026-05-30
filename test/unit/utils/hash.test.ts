import { describe, it, expect } from 'vitest';
import { sha256, normalizeForHash, stableHash } from '../../../src/utils/hash.js';

describe('sha256', () => {
  it('produces a 64-char lowercase hex digest', () => {
    const h = sha256('hello');
    expect(h).toHaveLength(64);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic', () => {
    expect(sha256('hello')).toBe(sha256('hello'));
  });

  it('produces different digests for different inputs', () => {
    expect(sha256('hello')).not.toBe(sha256('world'));
  });
});

describe('normalizeForHash', () => {
  it('converts CRLF to LF', () => {
    expect(normalizeForHash('a\r\nb\r\n')).toBe('a\nb');
  });

  it('strips trailing whitespace per line', () => {
    expect(normalizeForHash('a   \nb\t\n')).toBe('a\nb');
  });

  it('trims leading and trailing whitespace overall', () => {
    expect(normalizeForHash('  hello  ')).toBe('hello');
  });
});

describe('stableHash', () => {
  it('produces identical hashes for whitespace-equivalent strings', () => {
    expect(stableHash('hello\r\n')).toBe(stableHash('hello'));
    expect(stableHash('hello   ')).toBe(stableHash('hello'));
  });

  it('is sensitive to actual content changes', () => {
    expect(stableHash('hello')).not.toBe(stableHash('world'));
  });
});
