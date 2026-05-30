import { describe, it, expect } from 'vitest';
import {
  detectEarsPattern,
  extractTriggerCondition,
  extractOutcome,
  extractUbiquitousAction,
} from '../../../src/context-collector/ears-pattern.js';

describe('detectEarsPattern', () => {
  it('identifies ubiquitous patterns (THE ... SHALL ...)', () => {
    const r = detectEarsPattern('THE system SHALL store user preferences.');
    expect(r.pattern).toBe('ubiquitous');
    expect(r.priority).toBe('Hoch');
    expect(r.category).toBe('Funktional');
  });

  it('identifies event-driven patterns (WHEN ... THEN ...)', () => {
    const r = detectEarsPattern('WHEN the user clicks save, THEN the file is written.');
    expect(r.pattern).toBe('event-driven');
    expect(r.priority).toBe('Hoch');
    expect(r.category).toBe('Funktional');
  });

  it('identifies unwanted-behavior patterns (IF ... THEN ...)', () => {
    const r = detectEarsPattern('IF the input is invalid, THEN an error is shown.');
    expect(r.pattern).toBe('unwanted-behavior');
    expect(r.priority).toBe('Mittel');
    expect(r.category).toBe('Fehlerbehandlung');
  });

  it('identifies state-driven patterns (WHILE ...)', () => {
    const r = detectEarsPattern('WHILE the user is authenticated, the dashboard is accessible.');
    expect(r.pattern).toBe('state-driven');
    expect(r.priority).toBe('Niedrig');
    expect(r.category).toBe('Integration');
  });

  it('identifies optional-feature patterns (WHERE ...)', () => {
    const r = detectEarsPattern('WHERE the user has admin role, additional tools are available.');
    expect(r.pattern).toBe('optional-feature');
    expect(r.category).toBe('Integration');
  });

  it('identifies complex patterns when multiple keywords appear', () => {
    const r = detectEarsPattern('WHEN the user logs in IF MFA is enabled THEN show prompt.');
    expect(r.pattern).toBe('complex');
    expect(r.category).toBe('Integration');
  });

  it('returns "unknown" for unrecognized patterns', () => {
    const r = detectEarsPattern('Some arbitrary requirement text without keywords.');
    expect(r.pattern).toBe('unknown');
    expect(r.priority).toBe('Mittel');
    expect(r.category).toBe('Funktional');
  });

  it('handles case-insensitive keywords', () => {
    expect(detectEarsPattern('when X then Y').pattern).toBe('event-driven');
    expect(detectEarsPattern('if X then Y').pattern).toBe('unwanted-behavior');
  });
});

describe('extractTriggerCondition', () => {
  it('extracts the condition from event-driven patterns', () => {
    expect(extractTriggerCondition('WHEN the user clicks save THEN the file is written'))
      .toBe('the user clicks save');
  });

  it('extracts the condition from unwanted-behavior patterns', () => {
    expect(extractTriggerCondition('IF the input is invalid THEN an error is shown'))
      .toBe('the input is invalid');
  });

  it('returns null when no trigger pattern is present', () => {
    expect(extractTriggerCondition('THE system SHALL do X')).toBeNull();
  });
});

describe('extractOutcome', () => {
  it('extracts the outcome from event-driven patterns', () => {
    expect(extractOutcome('WHEN X THEN the file is written'))
      .toBe('the file is written');
  });

  it('strips trailing periods', () => {
    expect(extractOutcome('IF X THEN an error is shown.'))
      .toBe('an error is shown');
  });
});

describe('extractUbiquitousAction', () => {
  it('extracts the action from THE/SHALL patterns', () => {
    expect(extractUbiquitousAction('THE system SHALL store user preferences.'))
      .toBe('store user preferences');
  });

  it('returns null for non-ubiquitous patterns', () => {
    expect(extractUbiquitousAction('WHEN X THEN Y')).toBeNull();
  });
});
