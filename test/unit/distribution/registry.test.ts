import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DistributorRegistry } from '../../../src/distribution/registry.js';
import { AdapterLoadError } from '../../../src/distribution/types.js';

describe('DistributorRegistry', () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = join(tmpdir(), `tb-reg-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('lists all built-in adapters', () => {
    const reg = new DistributorRegistry();
    const list = reg.list();
    expect(list).toContain('jira');
    expect(list).toContain('confluence');
    expect(list).toContain('webhook');
    expect(list).toContain('email');
    expect(list).toContain('slack');
    expect(list).toContain('file');
  });

  it('resolves built-in types', async () => {
    const reg = new DistributorRegistry();
    const ctor = await reg.resolve('webhook', undefined, projectRoot);
    expect(typeof ctor).toBe('function');
  });

  it('throws AdapterLoadError for unknown built-in types without source', async () => {
    const reg = new DistributorRegistry();
    await expect(reg.resolve('unknown', undefined, projectRoot))
      .rejects.toThrow(AdapterLoadError);
  });

  it('rejects local source paths with .. segments', async () => {
    const reg = new DistributorRegistry();
    await expect(
      reg.resolve('custom', { kind: 'local', path: '../../etc/passwd' }, projectRoot),
    ).rejects.toThrow(/\.\./);
  });

  it('rejects local paths that resolve outside project root', async () => {
    const reg = new DistributorRegistry();
    await expect(
      reg.resolve('custom', { kind: 'local', path: '/etc/passwd' }, projectRoot),
    ).rejects.toThrow(/outside the project root/);
  });

  it('rejects nonexistent local plugin paths', async () => {
    const reg = new DistributorRegistry();
    await expect(
      reg.resolve('custom', { kind: 'local', path: 'nope.mjs' }, projectRoot),
    ).rejects.toThrow(/does not exist/);
  });

  it('loads a valid local plugin', async () => {
    // Write a small CJS plugin (using .cjs extension so Node loads it as CJS)
    // Plugin shape only requires `prototype.distribute` to be a function.
    const pluginPath = join(projectRoot, 'plugin.cjs');
    await writeFile(
      pluginPath,
      `
        class TestPlugin {
          constructor(opts) { this.opts = opts; }
          get type() { return 'test'; }
          get optionsSchema() { return { parse: (x) => x }; }
          async distribute() {
            return { type: 'test', name: 'test', status: 'ok', targets: [], attempts: 1 };
          }
        }
        module.exports = TestPlugin;
        module.exports.default = TestPlugin;
      `,
    );

    const reg = new DistributorRegistry();
    const ctor = await reg.resolve('test', { kind: 'local', path: 'plugin.cjs' }, projectRoot);
    expect(typeof ctor).toBe('function');

    const instance = new ctor({});
    expect(instance.type).toBe('test');
  });

  it('rejects a local plugin that does not export a distributor', async () => {
    const pluginPath = join(projectRoot, 'broken.cjs');
    await writeFile(pluginPath, `module.exports = { hello: 'world' };\n`);

    const reg = new DistributorRegistry();
    await expect(
      reg.resolve('broken', { kind: 'local', path: 'broken.cjs' }, projectRoot),
    ).rejects.toThrow(/TestbriefDistributor/);
  });
});
