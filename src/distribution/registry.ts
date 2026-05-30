// Kiro Testbrief - Distributor Registry
// Resolves a `type` string to an adapter constructor. Built-ins are
// registered statically; external adapters are loaded via dynamic import().

import { isAbsolute, resolve as pathResolve, relative } from 'node:path';
import { pathExists } from '../utils/file-system.js';
import type {
  DistributorConstructor,
  ExternalSourceDescriptor,
  TestbriefDistributor,
} from './types.js';
import { AdapterLoadError } from './types.js';
import { ConfluenceDistributor } from './adapters/confluence.js';
import { EmailDistributor } from './adapters/email.js';
import { FileDistributor } from './adapters/file.js';
import { JiraDistributor } from './adapters/jira.js';
import { SlackDistributor } from './adapters/slack.js';
import { WebhookDistributor } from './adapters/webhook.js';

export class DistributorRegistry {
  private readonly builtIns = new Map<string, DistributorConstructor>();

  constructor() {
    this.builtIns.set('confluence', ConfluenceDistributor);
    this.builtIns.set('email', EmailDistributor);
    this.builtIns.set('file', FileDistributor);
    this.builtIns.set('jira', JiraDistributor);
    this.builtIns.set('slack', SlackDistributor);
    this.builtIns.set('webhook', WebhookDistributor);
  }

  /** Registers (or replaces) a distributor type. Useful for tests. */
  register(type: string, ctor: DistributorConstructor): void {
    this.builtIns.set(type, ctor);
  }

  list(): readonly string[] {
    return [...this.builtIns.keys()].sort();
  }

  /**
   * Resolves a distributor type to a constructor. If `source` is given,
   * dynamically imports the adapter from npm or a local path.
   */
  async resolve(
    type: string,
    source: ExternalSourceDescriptor | undefined,
    projectRoot: string,
  ): Promise<DistributorConstructor> {
    if (source) {
      return this.loadExternal(source, projectRoot);
    }

    const ctor = this.builtIns.get(type);
    if (!ctor) {
      throw new AdapterLoadError(
        'adapter_load',
        `No built-in distributor registered for type "${type}". Provide a \`source\` to load an external adapter.`,
      );
    }
    return ctor;
  }

  private async loadExternal(
    source: ExternalSourceDescriptor,
    projectRoot: string,
  ): Promise<DistributorConstructor> {
    let modulePath: string;

    if (source.kind === 'npm') {
      modulePath = source.package;
    } else {
      // Reject path traversal even though Zod also catches `..` segments
      if (source.path.split(/[/\\]/).some(seg => seg === '..')) {
        throw new AdapterLoadError(
          'invalid_source',
          'Local adapter path may not contain `..` segments',
        );
      }

      const absolute = isAbsolute(source.path)
        ? source.path
        : pathResolve(projectRoot, source.path);

      // Defense-in-depth: ensure the resolved path stays under projectRoot
      const rel = relative(projectRoot, absolute);
      if (rel.startsWith('..') || isAbsolute(rel)) {
        throw new AdapterLoadError(
          'invalid_source',
          'Local adapter path resolves outside the project root',
        );
      }

      if (!(await pathExists(absolute))) {
        throw new AdapterLoadError(
          'adapter_load',
          `Local adapter path does not exist: ${source.path}`,
        );
      }
      modulePath = absolute;
    }

    let mod: unknown;
    try {
      mod = await import(modulePath);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new AdapterLoadError(
        'adapter_load',
        `Failed to import adapter from "${source.kind === 'npm' ? source.package : source.path}": ${message}`,
      );
    }

    const ctor = extractConstructor(mod);
    if (!ctor) {
      throw new AdapterLoadError(
        'adapter_load',
        `Module did not export a TestbriefDistributor-compatible class`,
      );
    }
    return ctor;
  }
}

function extractConstructor(mod: unknown): DistributorConstructor | null {
  if (mod === null || typeof mod !== 'object') return null;
  const obj = mod as Record<string, unknown>;

  // Try default export first, then a named `Distributor`, then any exported class
  const candidates: unknown[] = [obj.default, obj.Distributor];
  for (const value of Object.values(obj)) {
    if (typeof value === 'function') candidates.push(value);
  }

  for (const candidate of candidates) {
    if (typeof candidate === 'function' && looksLikeDistributorCtor(candidate as DistributorConstructor)) {
      return candidate as DistributorConstructor;
    }
  }
  return null;
}

function looksLikeDistributorCtor(ctor: DistributorConstructor): boolean {
  try {
    // Try instantiating with empty options just to check shape; if it throws on
    // schema validation we still know the prototype has `distribute`/`type`.
    const proto = (ctor as { prototype?: Partial<TestbriefDistributor> }).prototype;
    return !!proto && typeof proto.distribute === 'function';
  } catch {
    return false;
  }
}
