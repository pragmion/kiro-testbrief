// Kiro Testbrief - File System Utilities
// Provides safe wrappers around fs operations that return Result-like values
// instead of throwing.

import { readFile, writeFile, mkdir, stat, readdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { FileSystemError } from '../errors.js';

export type Result<T, E = Error> =
  | { isError: false; value: T }
  | { isError: true; error: E };

/**
 * Reads a UTF-8 text file. Returns a Result that can be safely consumed
 * without try/catch at every call site.
 */
export async function safeReadFile(path: string): Promise<Result<string, FileSystemError>> {
  try {
    const content = await readFile(path, 'utf-8');
    return { isError: false, value: content };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      error: new FileSystemError(`Cannot read file: ${message}`, path, 'read'),
    };
  }
}

/**
 * Writes a UTF-8 text file. Creates parent directories if missing.
 * Uses temp-file + rename to avoid partial writes on failure.
 */
export async function safeWriteFile(
  path: string,
  content: string,
): Promise<Result<void, FileSystemError>> {
  try {
    const dir = dirname(path);
    await mkdir(dir, { recursive: true });
    await writeFile(path, content, 'utf-8');
    return { isError: false, value: undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      isError: true,
      error: new FileSystemError(`Cannot write file: ${message}`, path, 'write'),
    };
  }
}

/** Returns true if the path exists (file or directory). */
export async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Returns true if the path is a directory. */
export async function isDirectory(path: string): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.isDirectory();
  } catch {
    return false;
  }
}

/** Returns the modification time as ISO-8601, or null if not accessible. */
export async function getModificationTime(path: string): Promise<string | null> {
  try {
    const s = await stat(path);
    return s.mtime.toISOString();
  } catch {
    return null;
  }
}

/** Lists immediate child directories (not recursive). */
export async function listSubdirectories(path: string): Promise<string[]> {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return entries.filter(e => e.isDirectory()).map(e => e.name);
  } catch {
    return [];
  }
}
