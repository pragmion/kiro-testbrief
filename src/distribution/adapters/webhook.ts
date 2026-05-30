// Kiro Testbrief - Webhook Distributor
// POSTs (or PUTs) the generated document to a user-supplied URL.
// Maps 5xx and 429 to retryable; 4xx (except 429) to non-retryable.

import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';

export const WebhookOptionsSchema = z
  .object({
    url: z.string().url(),
    method: z.enum(['POST', 'PUT']).default('POST'),
    headers: z.record(z.string()).default({}),
    bodyFormat: z.enum(['markdown', 'json']).default('json'),
    timeoutMs: z.number().int().positive().max(60_000).default(10_000),
  })
  .strict();

type WebhookOptions = z.infer<typeof WebhookOptionsSchema>;

export class WebhookDistributor implements TestbriefDistributor {
  readonly type = 'webhook';
  readonly optionsSchema = WebhookOptionsSchema;
  private readonly options: WebhookOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = WebhookOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    if (ctx.dryRun) {
      ctx.logger.info(`webhook: would ${this.options.method} to ${this.options.url}`);
      return {
        type: this.type,
        name: 'webhook',
        status: 'dry-run',
        targets: [],
        attempts: 1,
      };
    }

    const body = this.buildBody(ctx);
    const headers = this.buildHeaders();
    const controller = AbortSignal.timeout(this.options.timeoutMs);

    let response: Response;
    try {
      response = await fetch(this.options.url, {
        method: this.options.method,
        headers,
        body,
        signal: controller,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Network errors / aborts are retryable
      throw new DistributorError('network', `Webhook request failed: ${message}`, true);
    }

    if (!response.ok) {
      const retryable = response.status >= 500 || response.status === 429;
      throw new DistributorError(
        retryable ? 'network' : 'auth',
        `Webhook responded ${response.status} ${response.statusText}`,
        retryable,
      );
    }

    return {
      type: this.type,
      name: 'webhook',
      status: 'ok',
      targets: [
        {
          kind: 'webhook-call',
          statusCode: response.status,
          receivedAt: new Date().toISOString(),
        },
      ],
      attempts: 1,
    };
  }

  private buildBody(ctx: DistributionContext): string {
    if (this.options.bodyFormat === 'markdown') {
      return ctx.document.content;
    }
    return JSON.stringify({
      feature: ctx.feature,
      filePath: ctx.document.filePath,
      content: ctx.document.content,
      testCases: ctx.document.testCases,
      metadata: ctx.document.metadata,
    });
  }

  private buildHeaders(): Record<string, string> {
    const base: Record<string, string> = {
      'Content-Type': this.options.bodyFormat === 'markdown' ? 'text/markdown' : 'application/json',
      'User-Agent': 'kiro-testbrief/1.0',
    };
    return { ...base, ...this.options.headers };
  }
}

export default WebhookDistributor;
