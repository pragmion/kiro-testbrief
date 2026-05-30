import { describe, it, expect } from 'vitest';
import { resolveTemplate } from '../../../src/template/template-engine.js';
import type { TemplateData } from '../../../src/types.js';

const data: TemplateData = {
  feature_name: 'Login',
  date: '2026-05-30',
  overview: 'OV',
  preconditions: 'PC',
  test_cases: 'TC',
  test_data: 'TD',
};

describe('resolveTemplate', () => {
  it('replaces all known placeholders', () => {
    const tpl = '# {{feature_name}}\nDate: {{date}}\n## Overview\n{{overview}}\n';
    const r = resolveTemplate(tpl, data);
    expect(r.content).toContain('# Login');
    expect(r.content).toContain('Date: 2026-05-30');
    expect(r.content).toContain('OV');
    expect(r.unresolvedPlaceholders).toEqual([]);
  });

  it('handles whitespace inside placeholders', () => {
    const r = resolveTemplate('{{ feature_name }}', data);
    expect(r.content).toBe('Login');
  });

  it('replaces all six known placeholders', () => {
    const tpl = '{{feature_name}}|{{date}}|{{overview}}|{{preconditions}}|{{test_cases}}|{{test_data}}';
    const r = resolveTemplate(tpl, data);
    expect(r.content).toBe('Login|2026-05-30|OV|PC|TC|TD');
  });

  it('replaces unknown placeholders with empty string and reports them', () => {
    const tpl = 'Hello {{unknown_field}}!';
    const r = resolveTemplate(tpl, data);
    expect(r.content).toBe('Hello !');
    expect(r.unresolvedPlaceholders).toEqual(['unknown_field']);
  });

  it('reports each unknown placeholder once', () => {
    const tpl = '{{foo}} {{foo}} {{bar}}';
    const r = resolveTemplate(tpl, data);
    expect(r.unresolvedPlaceholders.sort()).toEqual(['bar', 'foo']);
  });

  it('leaves non-placeholder text intact', () => {
    const tpl = '## Section\n\nNo placeholders here.';
    const r = resolveTemplate(tpl, data);
    expect(r.content).toBe('## Section\n\nNo placeholders here.');
  });
});
