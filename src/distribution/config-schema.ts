// Kiro Testbrief - DistributionsConfig Zod Schema
// Validates the top-level shape, uniqueness of (type, name) pairs, and
// rejects path-traversal in `local` plugin sources.

import { z } from 'zod';

const TYPE_REGEX = /^[a-z][a-z0-9-]*$/;

const ExecutionPolicySchema = z
  .object({
    onlyChanged: z.boolean().optional(),
    onUpdateOnly: z.boolean().optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();

const RetryPolicySchema = z
  .object({
    maxAttempts: z.number().int().min(1).max(10),
    baseDelayMs: z.number().int().min(0).max(60_000),
    maxDelayMs: z.number().int().min(0).max(60_000),
  })
  .strict()
  .refine(r => r.maxDelayMs >= r.baseDelayMs, {
    message: 'maxDelayMs must be >= baseDelayMs',
    path: ['maxDelayMs'],
  });

const ExternalSourceSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('npm'),
      package: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('local'),
      path: z
        .string()
        .min(1)
        .refine(p => !p.split(/[/\\]/).some(seg => seg === '..'), {
          message: 'Local plugin path may not contain `..` segments',
        }),
    })
    .strict(),
]);

const DistributionEntrySchema = z
  .object({
    type: z.string().regex(TYPE_REGEX, {
      message: 'type must match /^[a-z][a-z0-9-]*$/',
    }),
    name: z.string().min(1).optional(),
    enabled: z.boolean().optional(),
    policy: ExecutionPolicySchema.optional(),
    retry: RetryPolicySchema.optional(),
    source: ExternalSourceSchema.optional(),
    options: z.record(z.unknown()).default({}),
  })
  .strict();

export const DistributionsConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    globalDryRun: z.boolean().default(false),
    distributions: z.array(DistributionEntrySchema).default([]),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    const seen = new Set<string>();
    cfg.distributions.forEach((entry, idx) => {
      const key = `${entry.type}::${entry.name ?? entry.type}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['distributions', idx],
          message: `Duplicate distribution (type, name) pair: ${entry.type}/${entry.name ?? entry.type}`,
        });
      }
      seen.add(key);
    });
  });

/**
 * Parses the raw `distributions` block from the user's config.yaml.
 * Returns the validated config or null when the block is absent.
 */
export function parseDistributionsConfig(raw: unknown): {
  config: z.infer<typeof DistributionsConfigSchema> | null;
  errors: { field: string; message: string }[];
} {
  if (raw === undefined || raw === null) {
    return { config: null, errors: [] };
  }

  const result = DistributionsConfigSchema.safeParse(raw);
  if (!result.success) {
    return {
      config: null,
      errors: result.error.issues.map(i => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    };
  }

  return { config: result.data, errors: [] };
}
