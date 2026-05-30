// Kiro Testbrief - Jira Distributor
// Creates one Jira issue per generated test case. Stable mapping by TC ID:
// re-runs reuse the previous issue key when the issue still exists.

import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  DistributionTarget,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';
import { AtlassianAuthSchema, authHeader, type AtlassianAuth } from './atlassian-auth.js';
import type { GeneratedTestCase } from '../../types.js';

export const JiraOptionsSchema = z
  .object({
    baseUrl: z.string().url(),
    auth: AtlassianAuthSchema,
    projectKey: z.string().regex(/^[A-Z][A-Z0-9_]+$/),
    issueType: z.string().default('Test'),
    labels: z.array(z.string()).default([]),
    customFields: z.record(z.unknown()).default({}),
  })
  .strict();

type JiraOptions = z.infer<typeof JiraOptionsSchema>;

export class JiraDistributor implements TestbriefDistributor {
  readonly type = 'jira';
  readonly optionsSchema = JiraOptionsSchema;
  private readonly options: JiraOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = JiraOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    // Build tcId -> previous issue key map
    const previousByTc = new Map<string, string>();
    for (const target of ctx.previousTargets) {
      if (target.kind === 'jira-issue') {
        previousByTc.set(target.tcId, target.issueKey);
      }
    }

    const newTargets: DistributionTarget[] = [];

    for (const tc of ctx.document.testCases) {
      const previousKey = previousByTc.get(tc.id);

      if (ctx.dryRun) {
        newTargets.push({
          kind: 'jira-issue',
          issueKey: previousKey ?? '<new>',
          tcId: tc.id,
          url: previousKey ? this.issueUrl(previousKey) : '<dry-run>',
        });
        continue;
      }

      const exists = previousKey ? await this.issueExists(previousKey) : false;
      if (exists && previousKey) {
        await this.updateIssue(previousKey, this.buildPayload(tc, ctx));
        newTargets.push({
          kind: 'jira-issue',
          issueKey: previousKey,
          tcId: tc.id,
          url: this.issueUrl(previousKey),
        });
      } else {
        const created = await this.createIssue(this.buildPayload(tc, ctx));
        newTargets.push({
          kind: 'jira-issue',
          issueKey: created.key,
          tcId: tc.id,
          url: this.issueUrl(created.key),
        });
      }
    }

    return {
      type: this.type,
      name: 'jira',
      status: ctx.dryRun ? 'dry-run' : 'ok',
      targets: newTargets,
      attempts: 1,
    };
  }

  // ─── Jira REST helpers ───────────────────────────────────────────────────

  private apiUrl(path: string): string {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    return `${base}/rest/api/3${path}`;
  }

  private issueUrl(key: string): string {
    const base = this.options.baseUrl.replace(/\/+$/, '');
    return `${base}/browse/${key}`;
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': authHeader(this.options.auth as AtlassianAuth),
    };
  }

  private buildPayload(tc: GeneratedTestCase, ctx: DistributionContext): Record<string, unknown> {
    const description = this.buildDescription(tc);
    return {
      fields: {
        project: { key: this.options.projectKey },
        issuetype: { name: this.options.issueType },
        summary: `[${tc.id}] ${tc.title}`,
        description,
        labels: ['kiro-testbrief', `feature-${ctx.feature}`, ...this.options.labels],
        ...this.options.customFields,
      },
    };
  }

  private buildDescription(tc: GeneratedTestCase): Record<string, unknown> {
    // Atlassian Document Format (ADF) — simple plain-text version
    const lines: string[] = [
      `Category: ${tc.category}`,
      `Priority: ${tc.priority}`,
      `Source AC: ${tc.sourceAcceptanceCriterion}`,
      '',
      'Preconditions:',
      ...tc.preconditions.map(p => `  - ${p}`),
      '',
      'Steps:',
      ...tc.steps.map(s => `  ${s.number}. ${s.action}`),
      '',
      'Expected Result:',
      `  ${tc.expectedResult}`,
    ];

    return {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: lines.join('\n') }],
        },
      ],
    };
  }

  private async issueExists(key: string): Promise<boolean> {
    try {
      const res = await fetch(this.apiUrl(`/issue/${encodeURIComponent(key)}`), {
        method: 'GET',
        headers: this.headers(),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async createIssue(payload: Record<string, unknown>): Promise<{ key: string }> {
    const res = await this.fetchJson(this.apiUrl('/issue'), 'POST', payload);
    if (typeof res.key !== 'string') {
      throw new DistributorError('unknown', 'Jira create response missing issue key', false);
    }
    return { key: res.key };
  }

  private async updateIssue(key: string, payload: Record<string, unknown>): Promise<void> {
    await this.fetchJson(
      this.apiUrl(`/issue/${encodeURIComponent(key)}`),
      'PUT',
      payload,
    );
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
      throw new DistributorError('network', `Jira request failed: ${message}`, true);
    }

    if (!res.ok) {
      const retryable = res.status >= 500 || res.status === 429;
      throw new DistributorError(
        retryable
          ? 'network'
          : res.status === 401 || res.status === 403
            ? 'auth'
            : 'invalid_options',
        `Jira ${method} responded ${res.status} ${res.statusText}`,
        retryable,
      );
    }

    if (res.status === 204 || res.headers.get('content-length') === '0') {
      return {};
    }
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
}

export default JiraDistributor;
