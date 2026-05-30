// Kiro Testbrief - Git Analyzer
// Identifies changed files since the last commit and extracts public interfaces
// from changed source files. Falls back gracefully when no Git repo is present.

import { readFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { simpleGit, type SimpleGit } from 'simple-git';
import type {
  ChangedFile,
  CodeChangeContext,
  ContextWarning,
  ExtractedInterface,
} from '../types.js';

const SOURCE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.go', '.java', '.kt', '.rs', '.rb', '.cs', '.php', '.swift',
]);

const CONFIG_PATTERNS = [
  /\.config\./,
  /^\.env(\..+)?$/,
  /\.ya?ml$/,
  /^[^/]*\.json$/,
];

interface GitAnalyzerResult {
  context: CodeChangeContext;
  warnings: ContextWarning[];
}

/**
 * Analyzes Git status and diff to identify changed files and configuration changes.
 */
export async function analyzeGitChanges(projectRoot: string): Promise<GitAnalyzerResult> {
  const warnings: ContextWarning[] = [];

  const git = simpleGit(projectRoot);

  // Check if it's a git repo
  let isRepo = false;
  try {
    isRepo = await git.checkIsRepo();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push({
      type: 'no_git',
      message: `Git is not available or not installed: ${message}`,
    });
    return {
      context: {
        available: false,
        changedFiles: [],
        publicInterfaces: [],
        configChanges: [],
      },
      warnings,
    };
  }

  if (!isRepo) {
    warnings.push({
      type: 'no_repo',
      message: `No Git repository found at ${projectRoot}; skipping code change analysis.`,
    });
    return {
      context: {
        available: false,
        changedFiles: [],
        publicInterfaces: [],
        configChanges: [],
      },
      warnings,
    };
  }

  // Collect changed files
  const changedFiles = await collectChangedFiles(git);
  if (changedFiles.length === 0) {
    warnings.push({
      type: 'no_changes',
      message: 'No code changes detected since last commit.',
    });
  }

  const configChanges = changedFiles
    .filter(c => isConfigPath(c.path))
    .map(c => c.path);

  const publicInterfaces = await extractPublicInterfaces(projectRoot, changedFiles);

  return {
    context: {
      available: true,
      changedFiles,
      publicInterfaces,
      configChanges,
    },
    warnings,
  };
}

// ─── Helpers ───────────────────────────────────────────────────────────────

async function collectChangedFiles(
  git: SimpleGit,
): Promise<ChangedFile[]> {
  const result: ChangedFile[] = [];
  const seen = new Set<string>();

  try {
    const status = await git.status();
    for (const f of status.created) addFile(result, seen, f, 'added');
    for (const f of status.not_added) addFile(result, seen, f, 'added');
    for (const f of status.modified) addFile(result, seen, f, 'modified');
    for (const f of status.deleted) addFile(result, seen, f, 'deleted');
    for (const f of status.staged) {
      // Staged may overlap with modified/created; keep first classification
      addFile(result, seen, f, 'modified');
    }
    for (const r of status.renamed) {
      addFile(result, seen, r.to, 'modified');
    }
  } catch {
    // Status failed — treat as no changes
  }

  return result;
}

function addFile(
  list: ChangedFile[],
  seen: Set<string>,
  path: string,
  changeType: 'added' | 'modified' | 'deleted',
): void {
  if (seen.has(path)) return;
  seen.add(path);
  list.push({ path, changeType });
}

function isConfigPath(path: string): boolean {
  const name = basename(path);
  return CONFIG_PATTERNS.some(p => p.test(name));
}

function isSourceFile(path: string): boolean {
  for (const ext of SOURCE_EXTENSIONS) {
    if (path.endsWith(ext)) return true;
  }
  return false;
}

async function extractPublicInterfaces(
  projectRoot: string,
  files: ChangedFile[],
): Promise<ExtractedInterface[]> {
  const result: ExtractedInterface[] = [];

  for (const file of files) {
    if (file.changeType === 'deleted') continue;
    if (!isSourceFile(file.path)) continue;

    const fullPath = join(projectRoot, file.path);
    let content: string;
    try {
      content = await readFile(fullPath, 'utf-8');
    } catch {
      continue;
    }

    const interfaces = extractFromContent(content, file.path);
    result.push(...interfaces);
  }

  return result;
}

function extractFromContent(content: string, filePath: string): ExtractedInterface[] {
  const result: ExtractedInterface[] = [];
  const lines = content.split('\n');

  // Heuristic patterns for TS/JS public surface
  const patterns: { regex: RegExp; capture: number }[] = [
    { regex: /^\s*export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/, capture: 1 },
    { regex: /^\s*export\s+(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, capture: 1 },
    { regex: /^\s*export\s+interface\s+([A-Za-z_$][\w$]*)/, capture: 1 },
    { regex: /^\s*export\s+type\s+([A-Za-z_$][\w$]*)/, capture: 1 },
    { regex: /^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*[:=]/, capture: 1 },
    { regex: /^\s*export\s+enum\s+([A-Za-z_$][\w$]*)/, capture: 1 },
  ];

  for (const line of lines) {
    for (const { regex, capture } of patterns) {
      const match = line.match(regex);
      if (match) {
        result.push({
          filePath,
          name: match[capture],
          signature: line.trim(),
        });
        break;
      }
    }
  }

  return result;
}
