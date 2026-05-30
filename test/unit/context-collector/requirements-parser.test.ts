import { describe, it, expect } from 'vitest';
import { parseRequirements } from '../../../src/context-collector/requirements-parser.js';

const SAMPLE_REQUIREMENTS = `# Requirements Document

## Introduction

Sample intro.

## Requirements

### Requirement 1: User Login

User Story: ...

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

describe('parseRequirements', () => {
  it('extracts all acceptance criteria across multiple requirements', () => {
    const criteria = parseRequirements(SAMPLE_REQUIREMENTS);
    expect(criteria).toHaveLength(5);
  });

  it('assigns sequential IDs in the form requirementId.index', () => {
    const criteria = parseRequirements(SAMPLE_REQUIREMENTS);
    expect(criteria[0].id).toBe('1.1');
    expect(criteria[1].id).toBe('1.2');
    expect(criteria[2].id).toBe('1.3');
    expect(criteria[3].id).toBe('2.1');
    expect(criteria[4].id).toBe('2.2');
  });

  it('captures requirement title for each criterion', () => {
    const criteria = parseRequirements(SAMPLE_REQUIREMENTS);
    expect(criteria[0].requirementTitle).toBe('User Login');
    expect(criteria[3].requirementTitle).toBe('Password Reset');
  });

  it('detects EARS patterns', () => {
    const criteria = parseRequirements(SAMPLE_REQUIREMENTS);
    expect(criteria[0].earsPattern).toBe('event-driven');
    expect(criteria[1].earsPattern).toBe('unwanted-behavior');
    expect(criteria[2].earsPattern).toBe('ubiquitous');
    expect(criteria[3].earsPattern).toBe('state-driven');
    expect(criteria[4].earsPattern).toBe('optional-feature');
  });

  it('computes a stable hash for each criterion', () => {
    const criteria = parseRequirements(SAMPLE_REQUIREMENTS);
    for (const c of criteria) {
      expect(c.hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('returns an empty array when no requirements are present', () => {
    expect(parseRequirements('# Empty document')).toEqual([]);
  });

  it('skips content inside code blocks', () => {
    const content = `### Requirement 1: Test
#### Acceptance Criteria

1. Real criterion.

\`\`\`
### Requirement 2: Fake (in code block)
#### Acceptance Criteria

1. Should be ignored.
\`\`\`
`;
    const criteria = parseRequirements(content);
    expect(criteria).toHaveLength(1);
    expect(criteria[0].text).toBe('Real criterion.');
  });

  it('handles multi-line criteria continuations', () => {
    const content = `### Requirement 1: Test
#### Acceptance Criteria

1. WHEN the user does X
   AND condition Y holds
   THEN the system does Z.
`;
    const criteria = parseRequirements(content);
    expect(criteria).toHaveLength(1);
    expect(criteria[0].text).toContain('AND condition Y holds');
    expect(criteria[0].text).toContain('THEN the system does Z');
  });
});
