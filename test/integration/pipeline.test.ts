import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runGeneration } from '../../src/pipeline.js';
import { loadManifest } from '../../src/update-manager/update-manager.js';

const SAMPLE_SPEC = `# Requirements Document

## Introduction

Sample feature for integration testing.

## Requirements

### Requirement 1: User Login

User Story: As a user...

#### Acceptance Criteria

1. WHEN the user submits valid credentials, THEN the system grants access.
2. IF the password is wrong, THEN an error message is shown.
3. THE system SHALL lock the account after 5 failed attempts.

### Requirement 2: Password Reset

User Story: ...

#### Acceptance Criteria

1. WHILE the reset token is valid, the user can change the password.
2. WHERE 2FA is enabled, an additional code is required.
`;

describe('Pipeline integration', () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = join(tmpdir(), `kiro-testbrief-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
    await mkdir(join(projectRoot, '.kiro', 'specs', 'login-feature'), { recursive: true });
    await writeFile(
      join(projectRoot, '.kiro', 'specs', 'login-feature', 'requirements.md'),
      SAMPLE_SPEC,
    );
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it('generates a full test document on first run', async () => {
    const result = await runGeneration({ projectRoot, feature: 'login-feature' });
    expect(result.output.status).toBe('generated');
    expect(result.output.feature).toBe('login-feature');
    expect(result.output.testCaseCount).toBeGreaterThanOrEqual(5);
    expect(result.output.updateType).toBe('full');
    expect(result.output.filePath).toBeTruthy();
  });

  it('writes the document to the configured output directory', async () => {
    const result = await runGeneration({ projectRoot, feature: 'login-feature' });
    const fullPath = join(projectRoot, result.output.filePath ?? '');
    const content = await readFile(fullPath, 'utf-8');

    expect(content).toContain('Generiert am');
    expect(content).toContain('login-feature');
    expect(content).toContain('Übersicht');
    expect(content).toContain('Vorbedingungen');
    expect(content).toContain('Testfälle');
    expect(content).toContain('Testdaten');
  });

  it('contains test cases for every acceptance criterion', async () => {
    const result = await runGeneration({ projectRoot, feature: 'login-feature' });
    const content = await readFile(join(projectRoot, result.output.filePath!), 'utf-8');

    // 5 ACs → at least 5 TC IDs in the document
    const tcMatches = content.match(/TC-\d{3}/g) ?? [];
    expect(new Set(tcMatches).size).toBeGreaterThanOrEqual(5);
  });

  it('produces "no_changes" on second run with no changes', async () => {
    await runGeneration({ projectRoot, feature: 'login-feature' });
    const second = await runGeneration({ projectRoot, feature: 'login-feature' });
    expect(second.output.status).toBe('no_changes');
  });

  it('regenerates fully when force=true', async () => {
    await runGeneration({ projectRoot, feature: 'login-feature' });
    const forced = await runGeneration({ projectRoot, feature: 'login-feature', force: true });
    expect(forced.output.status).toBe('generated');
    expect(forced.output.updateType).toBe('full');
  });

  it('writes a manifest after generation', async () => {
    await runGeneration({ projectRoot, feature: 'login-feature' });
    const manifest = await loadManifest(projectRoot);
    expect(manifest).not.toBeNull();
    expect(manifest!.documents).toHaveLength(1);
    expect(manifest!.documents[0].feature).toBe('login-feature');
    expect(Object.keys(manifest!.documents[0].criteriaHashes).length).toBe(5);
  });

  it('returns an error when no specs exist for the feature', async () => {
    const result = await runGeneration({ projectRoot, feature: 'nonexistent' });
    expect(result.output.status).toBe('error');
    expect(result.output.warnings.some(w => /No spec files found/i.test(w))).toBe(true);
  });

  it('auto-detects the feature when none is given', async () => {
    const result = await runGeneration({ projectRoot });
    expect(result.output.feature).toBe('login-feature');
    expect(result.output.status).toBe('generated');
  });

  it('emits English content when configured', async () => {
    await mkdir(join(projectRoot, '.test-documentation'), { recursive: true });
    await writeFile(
      join(projectRoot, '.test-documentation', 'config.yaml'),
      'language: en\n',
    );

    const result = await runGeneration({ projectRoot, feature: 'login-feature' });
    const content = await readFile(join(projectRoot, result.output.filePath!), 'utf-8');
    expect(content).toContain('Generated on');
    expect(content).toContain('Overview');
    expect(content).toContain('Preconditions');
    expect(content).toContain('Test Cases');
    expect(content).toContain('Test Data');
  });

  it('produces an incremental update when a single criterion changes', async () => {
    await runGeneration({ projectRoot, feature: 'login-feature' });

    // Modify one criterion text
    const modified = SAMPLE_SPEC.replace(
      'WHEN the user submits valid credentials, THEN the system grants access.',
      'WHEN the user submits valid credentials, THEN the system grants access immediately.',
    );
    await writeFile(
      join(projectRoot, '.kiro', 'specs', 'login-feature', 'requirements.md'),
      modified,
    );

    const second = await runGeneration({ projectRoot, feature: 'login-feature' });
    expect(second.output.status).toBe('updated');
    expect(second.output.updateType).toBe('incremental');
  });

  it('does a full regeneration when a criterion is added', async () => {
    await runGeneration({ projectRoot, feature: 'login-feature' });

    // Add a new criterion
    const expanded = SAMPLE_SPEC.replace(
      '3. THE system SHALL lock the account after 5 failed attempts.',
      '3. THE system SHALL lock the account after 5 failed attempts.\n4. THE system SHALL log all attempts.',
    );
    await writeFile(
      join(projectRoot, '.kiro', 'specs', 'login-feature', 'requirements.md'),
      expanded,
    );

    const second = await runGeneration({ projectRoot, feature: 'login-feature' });
    expect(second.output.updateType).toBe('full');
  });
});
