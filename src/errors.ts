// Kiro Testbrief - Error Hierarchy

export type ErrorCategory =
  | 'filesystem'
  | 'parse'
  | 'validation'
  | 'git'
  | 'template'
  | 'internal';

/**
 * Base error class for all errors thrown by Kiro Testbrief.
 * Each error carries a stable code, a category, a timestamp, and optional context.
 */
export abstract class TestbriefError extends Error {
  abstract readonly code: string;
  abstract readonly category: ErrorCategory;
  readonly timestamp: string;
  readonly context: Record<string, unknown>;

  constructor(message: string, context: Record<string, unknown> = {}) {
    super(message);
    this.name = this.constructor.name;
    this.timestamp = new Date().toISOString();
    this.context = context;
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      category: this.category,
      timestamp: this.timestamp,
      context: this.context,
    };
  }
}

/** File system access failure (read/write/mkdir). */
export class FileSystemError extends TestbriefError {
  readonly code = 'FS_ERROR';
  readonly category = 'filesystem' as const;
  readonly path: string;
  readonly operation: 'read' | 'write' | 'mkdir';

  constructor(
    message: string,
    path: string,
    operation: 'read' | 'write' | 'mkdir',
    context: Record<string, unknown> = {},
  ) {
    super(message, { ...context, path, operation });
    this.path = path;
    this.operation = operation;
  }
}

/** Validation of tool parameters or configuration values failed. */
export class ValidationError extends TestbriefError {
  readonly code = 'VALIDATION_ERROR';
  readonly category = 'validation' as const;
  readonly invalidFields: { field: string; value: unknown; validOptions: string[] }[];

  constructor(
    message: string,
    invalidFields: { field: string; value: unknown; validOptions: string[] }[],
    context: Record<string, unknown> = {},
  ) {
    super(message, { ...context, invalidFields });
    this.invalidFields = invalidFields;
  }
}

/** Parsing of a file (YAML, JSON, Markdown) failed. */
export class ParseError extends TestbriefError {
  readonly code = 'PARSE_ERROR';
  readonly category = 'parse' as const;
  readonly filePath: string;
  readonly format: 'yaml' | 'json' | 'markdown';

  constructor(
    message: string,
    filePath: string,
    format: 'yaml' | 'json' | 'markdown',
    context: Record<string, unknown> = {},
  ) {
    super(message, { ...context, filePath, format });
    this.filePath = filePath;
    this.format = format;
  }
}

/** Git operation failed (no repo, git not installed, command failed). */
export class GitError extends TestbriefError {
  readonly code = 'GIT_ERROR';
  readonly category = 'git' as const;
  readonly reason: 'no_repo' | 'not_installed' | 'command_failed';

  constructor(
    message: string,
    reason: 'no_repo' | 'not_installed' | 'command_failed',
    context: Record<string, unknown> = {},
  ) {
    super(message, { ...context, reason });
    this.reason = reason;
  }
}

/** Template loading or processing failed. */
export class TemplateError extends TestbriefError {
  readonly code = 'TEMPLATE_ERROR';
  readonly category = 'template' as const;
  readonly templatePath: string;
  readonly reason: 'not_readable' | 'empty' | 'invalid_syntax';

  constructor(
    message: string,
    templatePath: string,
    reason: 'not_readable' | 'empty' | 'invalid_syntax',
    context: Record<string, unknown> = {},
  ) {
    super(message, { ...context, templatePath, reason });
    this.templatePath = templatePath;
    this.reason = reason;
  }
}

/** Internal/unexpected runtime error. */
export class InternalError extends TestbriefError {
  readonly code = 'INTERNAL_ERROR';
  readonly category = 'internal' as const;

  constructor(message: string, context: Record<string, unknown> = {}) {
    super(message, context);
  }
}
