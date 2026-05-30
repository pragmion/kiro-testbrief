// Kiro Testbrief - Hashing Utilities

import { createHash } from 'node:crypto';

/** Returns the lowercase hex SHA-256 digest of the given input string. */
export function sha256(input: string): string {
  return createHash('sha256').update(input, 'utf-8').digest('hex');
}

/** Normalizes whitespace in a string before hashing to ensure stable hashes. */
export function normalizeForHash(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\s+$/gm, '').trim();
}

/** Computes a stable hash for a string with whitespace normalization. */
export function stableHash(input: string): string {
  return sha256(normalizeForHash(input));
}
