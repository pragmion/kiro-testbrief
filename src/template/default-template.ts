// Kiro Testbrief - Default Template
// The fallback template used when no custom .test-documentation/template.md exists.

import type { SupportedLanguage } from '../types.js';

const DE_TEMPLATE = `# {{feature_name}}

> Generiert am {{date}}

## Übersicht

{{overview}}

## Vorbedingungen

{{preconditions}}

## Testfälle

{{test_cases}}

## Testdaten

{{test_data}}
`;

const EN_TEMPLATE = `# {{feature_name}}

> Generated on {{date}}

## Overview

{{overview}}

## Preconditions

{{preconditions}}

## Test Cases

{{test_cases}}

## Test Data

{{test_data}}
`;

export function getDefaultTemplate(language: SupportedLanguage): string {
  return language === 'en' ? EN_TEMPLATE : DE_TEMPLATE;
}
