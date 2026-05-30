// Kiro Testbrief - Confluence Distributor
// Creates or updates a Confluence page (Cloud or Server). Idempotent:
// reuses the previous page ID from the manifest when the page still exists.

import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  DistributionTarget,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';
import { AtlassianAuthSchema, authHeader, type AtlassianAuth } from './atlassian-auth.js';

export const ConfluenceOptionsSchema = z
  .object({
    baseUrl: z.string().url(),
    auth: AtlassianAuthSchema,
    spaceKey: z.string().min(1),
    parentPageId: z.string().optional(),
    titleTemplate: z.string().default('Test Brief: {{feature}}'),
  })
  .strict();

type ConfluenceOptions = z.infer<typeof ConfluenceOptionsSchema>;

export class ConfluenceDistributor implements TestbriefDistributor {
  readonly type = 'confluence';
  readonly optionsSchema = ConfluenceOptionsSchema;
  private readonly options: ConfluenceOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = ConfluenceOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    const title = this.options.titleTemplate.replace(/\{\{feature\}\}/g, ctx.feature);
    const body = markdownToStorageFormat(ctx.document.content);

    const previousPage = ctx.previousTargets.find(t => t.kind === 'confluence-page');

    if (ctx.dryRun) {
      ctx.logger.info(
        previousPage
          ? `confluence: would update page ${previousPage.kind === 'confluence-page' ? previousPage.pageId : '?'} (${title})`
          : `confluence: would create page in space ${this.options.spaceKey} (${title})`,
      );
      return {
        type: this.type,
        name: 'confluence',
        status: 'dry-run',
        targets: previousPage ? [previousPage] : [],
        attempts: 1,
      };
    }

    let target: DistributionTarget;
    if (previousPage && previousPage.kind === 'confluence-page' && (await this.pageExists(previousPage.pageId))) {
      target = await this.updatePage(previousPage.pageId, title, body);
    } else {
      target = await this.createPage(title, body);
    }

    return {
      type: this.type,
      name: 'confluence',
      status: 'ok',
      targets: [target],
      attempts: 1,
    };
  }

  // ─── Confluence REST helpers ─────────────────────────────────────────────

  private apiUrl(path: string): string {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    return `${base}/wiki/rest/api${path}`;
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': authHeader(this.options.auth as AtlassianAuth),
    };
  }

  private async pageExists(pageId: string): Promise<boolean> {
    try {
      const res = await fetch(this.apiUrl(`/content/${encodeURIComponent(pageId)}`), {
        method: 'GET',
        headers: this.headers(),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async createPage(title: string, body: string): Promise<DistributionTarget> {
    const payload: Record<string, unknown> = {
      type: 'page',
      title,
      space: { key: this.options.spaceKey },
      body: {
        storage: { value: body, representation: 'storage' },
      },
    };
    if (this.options.parentPageId) {
      payload.ancestors = [{ id: this.options.parentPageId }];
    }

    const res = await this.fetchJson(this.apiUrl('/content'), 'POST', payload);
    const version = res.version as { number?: number } | undefined;
    return {
      kind: 'confluence-page',
      pageId: String(res.id),
      version: Number(version?.number ?? 1),
      url: this.pageUrl(res),
    };
  }

  private async updatePage(pageId: string, title: string, body: string): Promise<DistributionTarget> {
    const current = await this.fetchJson(
      `${this.apiUrl(`/content/${encodeURIComponent(pageId)}`)}?expand=version`,
      'GET',
    );
    const currentVersion = current.version as { number?: number } | undefined;
    const nextVersion = Number(currentVersion?.number ?? 1) + 1;

    const payload: Record<string, unknown> = {
      type: 'page',
      title,
      space: { key: this.options.spaceKey },
      version: { number: nextVersion },
      body: {
        storage: { value: body, representation: 'storage' },
      },
    };

    const res = await this.fetchJson(
      this.apiUrl(`/content/${encodeURIComponent(pageId)}`),
      'PUT',
      payload,
    );
    const updatedVersion = res.version as { number?: number } | undefined;
    return {
      kind: 'confluence-page',
      pageId: String(res.id),
      version: Number(updatedVersion?.number ?? nextVersion),
      url: this.pageUrl(res),
    };
  }

  private pageUrl(res: Record<string, unknown>): string {
    const links = res._links as Record<string, string> | undefined;
    const webui = links?.webui;
    const base = (links?.base ?? this.options.baseUrl).replace(/\/+$/, '');
    return webui ? `${base}${webui}` : `${base}/wiki/spaces/${this.options.spaceKey}/pages/${res.id}`;
  }

  private async fetchJson(
    url: string,
    method: 'GET' | 'POST' | 'PUT',
    body?: unknown,
  ): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: this.headers(),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new DistributorError('network', `Confluence request failed: ${message}`, true);
    }

    if (!res.ok) {
      const retryable = res.status >= 500 || res.status === 429;
      throw new DistributorError(
        retryable ? 'network' : (res.status === 401 || res.status === 403 ? 'auth' : 'invalid_options'),
        `Confluence ${method} ${url} responded ${res.status} ${res.statusText}`,
        retryable,
      );
    }

    return (await res.json()) as Record<string, unknown>;
  }
}

// ─── Markdown -> Confluence Storage Format ────────────────────────────────

/**
 * Minimal converter that wraps Markdown in a Confluence "info" macro and
 * preserves it as a code block. Confluence renders this clearly without
 * needing a full Markdown parser. For richer rendering, users can swap
 * in a custom converter via a future extension point.
 */
function markdownToStorageFormat(markdown: string): string {
  const escaped = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return [
    '<ac:structured-macro ac:name="code">',
    '<ac:parameter ac:name="language">markdown</ac:parameter>',
    `<ac:plain-text-body><![CDATA[${markdown.replace(/]]>/g, ']]]]><![CDATA[>')}]]></ac:plain-text-body>`,
    '</ac:structured-macro>',
    '<p><em>Source: kiro-testbrief</em></p>',
    `<!-- ${escaped.length} chars of markdown rendered above -->`,
  ].join('\n');
}

export default ConfluenceDistributor;
