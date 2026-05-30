// Kiro Testbrief - Atlassian Authentication Helper
// Builds the Authorization header for Jira / Confluence (basic or bearer).

import { z } from 'zod';

export const AtlassianAuthSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('basic'),
      email: z.string().min(1),
      apiToken: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('bearer'),
      token: z.string().min(1),
    })
    .strict(),
]);

export type AtlassianAuth = z.infer<typeof AtlassianAuthSchema>;

export function authHeader(auth: AtlassianAuth): string {
  if (auth.kind === 'basic') {
    const encoded = Buffer.from(`${auth.email}:${auth.apiToken}`).toString('base64');
    return `Basic ${encoded}`;
  }
  return `Bearer ${auth.token}`;
}
