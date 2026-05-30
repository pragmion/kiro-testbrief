// Kiro Testbrief - Slack Distributor
// Posts to a Slack Incoming Webhook URL.
// Note: Slack incoming webhooks don't return a message ID, so the target
// is best-effort and not idempotent across runs.

import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';

export const SlackOptionsSchema = z
  .object({
    webhookUrl: z.string().url(),
    channelOverride: z.string().optional(),
    messageTemplate: z
      .string()
      .default('New test brief: *{{feature}}* — {{testCaseCount}} cases'),
  })
  .strict();

type SlackOptions = z.infer<typeof SlackOptionsSchema>;

export class SlackDistributor implements TestbriefDistributor {
  readonly type = 'slack';
  readonly optionsSchema = SlackOptionsSchema;
  private readonly options: SlackOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = SlackOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    const message = this.renderMessage(ctx);

    if (ctx.dryRun) {
      ctx.logger.info(`slack: would post message: ${message}`);
      return {
        type: this.type,
        name: 'slack',
        status: 'dry-run',
        targets: [],
        attempts: 1,
      };
    }

    const payload: Record<string, unknown> = { text: message };
    if (this.options.channelOverride) {
      payload.channel = this.options.channelOverride;
    }

    let response: Response;
    try {
      response = await fetch(this.options.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new DistributorError('network', `Slack request failed: ${message}`, true);
    }

    if (!response.ok) {
      const retryable = response.status >= 500 || response.status === 429;
      throw new DistributorError(
        retryable ? 'network' : 'auth',
        `Slack responded ${response.status} ${response.statusText}`,
        retryable,
      );
    }

    return {
      type: this.type,
      name: 'slack',
      status: 'ok',
      targets: [
        {
          kind: 'slack-message',
          channel: this.options.channelOverride,
        },
      ],
      attempts: 1,
    };
  }

  private renderMessage(ctx: DistributionContext): string {
    return this.options.messageTemplate
      .replace(/\{\{feature\}\}/g, ctx.feature)
      .replace(/\{\{testCaseCount\}\}/g, String(ctx.document.testCases.length))
      .replace(/\{\{filePath\}\}/g, ctx.document.filePath);
  }
}

export default SlackDistributor;
