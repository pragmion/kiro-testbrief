import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runGeneration } from '../../src/pipeline.js';

const SAMPLE_SPEC = `# Requirements Document

## Requirements

### Requirement 1: Sample

#### Acceptance Criteria

1. WHEN the user does X, THEN the system reacts.
2. IF input is invalid, THEN reject the request.
`;

describe('Pipeline + distribution integration', () => {
  let projectRoot: string;
  let outputFile: string;

  beforeEach(async () => {
    projectRoot = join(tmpdir(), `tb-dist-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(join(projectRoot, '.kiro', 'specs', 'sample'), { recursive: true });
    await writeFile(
      join(projectRoot, '.kiro', 'specs', 'sample', 'requirements.md'),
      SAMPLE_SPEC,
    );
    outputFile = join(projectRoot, 'dist-target.md');
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('runs the file distributor and writes content to the target path', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      `language: en
distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: file
      options:
        destinationPath: "${outputFile}"
        mode: copy
`,
    );

    const result = await runGeneration({ projectRoot, feature: 'sample' });
    expect(result.output.status).toBe('generated');
    expect(result.output.distributions).toBeDefined();
    expect(result.output.distributions).toHaveLength(1);
    expect(result.output.distributions![0].status).toBe('ok');
    expect(result.output.distributions![0].targets[0]).toMatchObject({
      kind: 'file-copy',
      absolutePath: outputFile,
    });

    const content = await readFile(outputFile, 'utf-8');
    expect(content).toContain('Test Cases');
  });

  it('records distribution failures without aborting the pipeline', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    // Use an unknown adapter type → failure
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      `distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: nope
      options: {}
`,
    );

    const result = await runGeneration({ projectRoot, feature: 'sample' });
    expect(result.output.status).toBe('generated');
    expect(result.output.distributions).toBeDefined();
    expect(result.output.distributions![0].status).toBe('failed');
    expect(result.output.distributions![0].error?.code).toBe('adapter_load');
    // Local file write must have happened despite the failure
    expect(result.output.filePath).toBeTruthy();
  });

  it('runs in dry-run mode without writing the distribution target', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      `distributions:
  enabled: true
  globalDryRun: true
  distributions:
    - type: file
      options:
        destinationPath: "${outputFile}"
        mode: copy
`,
    );

    const result = await runGeneration({ projectRoot, feature: 'sample' });
    expect(result.output.distributions![0].status).toBe('dry-run');

    // Verify the target file does not exist
    let exists = true;
    try {
      await readFile(outputFile);
    } catch {
      exists = false;
    }
    expect(exists).toBe(false);
  });

  it('preserves manifest distributions across runs', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      `distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: file
      options:
        destinationPath: "${outputFile}"
        mode: copy
`,
    );

    await runGeneration({ projectRoot, feature: 'sample' });

    // Read the manifest and verify it captured the distribution
    const manifestPath = join(projectRoot, '.test-documentation', 'manifest.json');
    const manifestContent = await readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestContent);
    expect(manifest.documents[0].distributions).toBeDefined();
    expect(manifest.documents[0].distributions).toHaveLength(1);
    expect(manifest.documents[0].distributions[0].type).toBe('file');
  });

  it('rejects literal credentials in environment-only references', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      `distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: webhook
      options:
        url: "\${MISSING_WEBHOOK_URL}"
`,
    );

    const result = await runGeneration({ projectRoot, feature: 'sample' });
    // Pipeline still produces a document, but the distributor failed on credential resolution
    expect(result.output.status).toBe('generated');
    expect(result.output.distributions![0].status).toBe('failed');
    expect(result.output.distributions![0].error?.code).toBe('credential');
  });

  it('produces no distributions output when config has no distributions block', async () => {
    const result = await runGeneration({ projectRoot, feature: 'sample' });
    expect(result.output.distributions).toBeUndefined();
  });
});
