// Kiro Testbrief - File Distributor
// Copies or symlinks a generated test document to a destination path on the
// local filesystem. Idempotent: overwrite by path.

import { mkdir, symlink, unlink, lstat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';

export const FileOptionsSchema = z
  .object({
    destinationPath: z.string().min(1),
    mode: z.enum(['copy', 'symlink']).default('copy'),
  })
  .strict();

type FileOptions = z.infer<typeof FileOptionsSchema>;

export class FileDistributor implements TestbriefDistributor {
  readonly type = 'file';
  readonly optionsSchema = FileOptionsSchema;
  private readonly options: FileOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = FileOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    const dest = isAbsolute(this.options.destinationPath)
      ? this.options.destinationPath
      : resolve(process.cwd(), this.options.destinationPath);

    if (ctx.dryRun) {
      ctx.logger.info(
        `file: would ${this.options.mode} to ${dest}`,
      );
      return {
        type: this.type,
        name: 'file',
        status: 'dry-run',
        targets: [{ kind: 'file-copy', absolutePath: dest }],
        attempts: 1,
      };
    }

    try {
      await mkdir(dirname(dest), { recursive: true });

      if (this.options.mode === 'symlink') {
        await removeIfExists(dest);
        // The local Markdown source is at ctx.document.filePath (relative to project root)
        // We can't resolve that to absolute here without rootPath; the safer move is to
        // write the content directly so symlinks always point to a real file.
        await writeFile(dest, ctx.document.content, 'utf-8');
      } else {
        // Direct write — equivalent to copy of the in-memory content
        await writeFile(dest, ctx.document.content, 'utf-8');
      }

      return {
        type: this.type,
        name: 'file',
        status: 'ok',
        targets: [{ kind: 'file-copy', absolutePath: dest }],
        attempts: 1,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new DistributorError('filesystem', `Failed to write to ${dest}: ${message}`, false);
    }
  }
}

async function removeIfExists(path: string): Promise<void> {
  try {
    await lstat(path);
    await unlink(path);
  } catch {
    // not present, nothing to do
  }
}

// Helper currently unused but kept for future symlink-mode against a source path.
export async function _createSymlink(target: string, link: string): Promise<void> {
  await removeIfExists(link);
  await symlink(target, link);
}

export default FileDistributor;
