// Kiro Testbrief - Email Distributor
// Sends the generated document via SMTP using nodemailer (lazy-loaded so
// projects that don't use email don't pay the install cost).

import { z } from 'zod';
import type {
  DistributionContext,
  DistributionResult,
  TestbriefDistributor,
} from '../types.js';
import { DistributorError } from '../types.js';

export const EmailOptionsSchema = z
  .object({
    smtp: z
      .object({
        host: z.string().min(1),
        port: z.number().int().positive().max(65_535),
        secure: z.boolean().default(true),
        user: z.string().min(1),
        password: z.string().min(1),
      })
      .strict(),
    from: z.string().email(),
    to: z.array(z.string().email()).min(1),
    subjectTemplate: z.string().default('Test Brief: {{feature}}'),
  })
  .strict();

type EmailOptions = z.infer<typeof EmailOptionsSchema>;

export class EmailDistributor implements TestbriefDistributor {
  readonly type = 'email';
  readonly optionsSchema = EmailOptionsSchema;
  private readonly options: EmailOptions;

  constructor(rawOptions: Record<string, unknown>) {
    this.options = EmailOptionsSchema.parse(rawOptions);
  }

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    const subject = this.options.subjectTemplate.replace(/\{\{feature\}\}/g, ctx.feature);

    if (ctx.dryRun) {
      ctx.logger.info(
        `email: would send "${subject}" to ${this.options.to.join(', ')}`,
      );
      return {
        type: this.type,
        name: 'email',
        status: 'dry-run',
        targets: [],
        attempts: 1,
      };
    }

    // Lazy-load nodemailer; treat missing dependency as a clear error
    let nodemailer: { createTransport: (cfg: unknown) => { sendMail: (msg: unknown) => Promise<{ messageId?: string }> } };
    try {
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - nodemailer is an optional peer dependency
      nodemailer = await import('nodemailer');
    } catch {
      throw new DistributorError(
        'invalid_options',
        'The email distributor requires the optional dependency `nodemailer`. Install it with: npm install nodemailer',
        false,
      );
    }

    const transporter = nodemailer.createTransport({
      host: this.options.smtp.host,
      port: this.options.smtp.port,
      secure: this.options.smtp.secure,
      auth: {
        user: this.options.smtp.user,
        pass: this.options.smtp.password,
      },
    });

    try {
      const info = await transporter.sendMail({
        from: this.options.from,
        to: this.options.to.join(', '),
        subject,
        text: ctx.document.content,
      });

      const messageId = info.messageId ?? `unknown-${Date.now()}`;

      return {
        type: this.type,
        name: 'email',
        status: 'ok',
        targets: [
          {
            kind: 'email-message',
            messageId,
            recipients: this.options.to,
          },
        ],
        attempts: 1,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new DistributorError('network', `Email send failed: ${message}`, true);
    }
  }
}

export default EmailDistributor;
