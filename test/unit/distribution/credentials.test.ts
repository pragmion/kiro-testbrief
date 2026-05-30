import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveCredentials } from '../../../src/distribution/credentials.js';
import { CredentialError } from '../../../src/distribution/types.js';

describe('resolveCredentials', () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = join(tmpdir(), `tb-cred-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('replaces a top-level ${VAR} reference with env value', async () => {
    const r = await resolveCredentials({ token: '${MY_TOKEN}' }, projectRoot, {
      env: { MY_TOKEN: 'secret-value' },
    });
    expect(r.options.token).toBe('secret-value');
    expect(r.resolvedSecretValues).toContain('secret-value');
  });

  it('replaces references nested in objects and arrays', async () => {
    const r = await resolveCredentials(
      {
        smtp: { user: '${USER}', pass: '${PASS}' },
        recipients: ['${RCPT_1}', 'plain@example.com'],
      },
      projectRoot,
      { env: { USER: 'u', PASS: 'p', RCPT_1: 'a@example.com' } },
    );
    expect((r.options.smtp as { user: string; pass: string }).user).toBe('u');
    expect((r.options.smtp as { user: string; pass: string }).pass).toBe('p');
    expect((r.options.recipients as string[])[0]).toBe('a@example.com');
    expect((r.options.recipients as string[])[1]).toBe('plain@example.com');
  });

  it('throws CredentialError on undefined references', async () => {
    await expect(
      resolveCredentials({ token: '${MISSING}' }, projectRoot, { env: {} }),
    ).rejects.toThrow(CredentialError);
  });

  it('warns about partial interpolation but leaves it as a literal', async () => {
    const r = await resolveCredentials(
      { url: 'prefix-${VAR}-suffix' },
      projectRoot,
      { env: { VAR: 'X' } },
    );
    expect(r.options.url).toBe('prefix-${VAR}-suffix');
    expect(r.warnings.some(w => /Partial credential interpolation/i.test(w))).toBe(true);
  });

  it('reads ${secrets.path} from .test-documentation/secrets.yaml', async () => {
    const docDir = join(projectRoot, '.test-documentation');
    await mkdir(docDir, { recursive: true });
    await writeFile(
      join(docDir, 'secrets.yaml'),
      'jira:\n  token: "abcd1234"\n',
    );
    await writeFile(join(projectRoot, '.gitignore'), '.test-documentation/secrets.yaml\n');

    const r = await resolveCredentials({ token: '${secrets.jira.token}' }, projectRoot, {
      env: {},
    });
    expect(r.options.token).toBe('abcd1234');
    expect(r.resolvedSecretValues).toContain('abcd1234');
  });

  it('warns when secrets.yaml is not gitignored', async () => {
    const docDir = join(projectRoot, '.test-documentation');
    await mkdir(docDir, { recursive: true });
    await writeFile(join(docDir, 'secrets.yaml'), 'foo: bar\n');
    await writeFile(join(projectRoot, '.gitignore'), 'node_modules\n');

    const r = await resolveCredentials({ x: 'literal' }, projectRoot, { env: {} });
    expect(r.warnings.some(w => /not listed in .gitignore/i.test(w))).toBe(true);
  });

  it('leaves non-string values untouched', async () => {
    const r = await resolveCredentials(
      { count: 42, flag: true, list: [1, 2] },
      projectRoot,
      { env: {} },
    );
    expect(r.options.count).toBe(42);
    expect(r.options.flag).toBe(true);
    expect(r.options.list).toEqual([1, 2]);
  });
});
