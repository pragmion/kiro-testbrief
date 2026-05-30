// Kiro Testbrief - Internationalization
// Provides localized strings for generated documents in supported languages.

import type { SupportedLanguage } from '../types.js';

export interface Messages {
  // Document headings
  documentTitle: (feature: string) => string;
  overview: string;
  preconditions: string;
  testCases: string;
  testData: string;

  // Test case fields
  testCaseId: string;
  title: string;
  category: string;
  priority: string;
  source: string;
  steps: string;
  expectedResult: string;
  testCasePreconditions: string;

  // Categories
  categoryFunctional: string;
  categoryErrorHandling: string;
  categoryBoundary: string;
  categoryIntegration: string;

  // Priorities
  priorityHigh: string;
  priorityMedium: string;
  priorityLow: string;

  // Header text
  generatedAt: string;
  feature: string;
  powerVersion: string;
  specVersion: string;
  updateType: string;
  lastUpdated: string;
  fullGeneration: string;
  incrementalGeneration: string;

  // Body text
  defaultPrecondition: string;
  noTestData: string;
  testDataIntro: string;
  overviewIntro: (feature: string) => string;
  scopeIntro: string;
  basedOnRequirements: string;

  // Test step phrasing
  testStepPositive: (action: string) => string;
  testStepNegative: (condition: string) => string;
  expectedResultPositive: (outcome: string) => string;
  expectedResultNegative: (outcome: string) => string;
}

const DE_MESSAGES: Messages = {
  documentTitle: (f) => `Testanweisungen: ${f}`,
  overview: 'Übersicht',
  preconditions: 'Vorbedingungen',
  testCases: 'Testfälle',
  testData: 'Testdaten',

  testCaseId: 'ID',
  title: 'Titel',
  category: 'Kategorie',
  priority: 'Priorität',
  source: 'Quelle',
  steps: 'Testschritte',
  expectedResult: 'Erwartetes Ergebnis',
  testCasePreconditions: 'Vorbedingungen',

  categoryFunctional: 'Funktional',
  categoryErrorHandling: 'Fehlerbehandlung',
  categoryBoundary: 'Grenzwerte',
  categoryIntegration: 'Integration',

  priorityHigh: 'Hoch',
  priorityMedium: 'Mittel',
  priorityLow: 'Niedrig',

  generatedAt: 'Generiert am',
  feature: 'Feature',
  powerVersion: 'Power-Version',
  specVersion: 'Spec-Stand',
  updateType: 'Generierungsart',
  lastUpdated: 'Letzte Aktualisierung',
  fullGeneration: 'vollständig',
  incrementalGeneration: 'inkrementell',

  defaultPrecondition: 'Das System ist gestartet und in einem definierten Ausgangszustand.',
  noTestData: 'Keine spezifischen Testdaten erforderlich.',
  testDataIntro: 'Die folgenden Testdaten werden in den Testfällen referenziert:',
  overviewIntro: (f) => `Dieses Dokument enthält manuelle Testanweisungen für das Feature **${f}**.`,
  scopeIntro: 'Die Testfälle decken die in den Acceptance Criteria definierten Funktionalitäten ab.',
  basedOnRequirements: 'Basierend auf den Acceptance Criteria der Spec',

  testStepPositive: (action) => `Führe folgende Aktion aus: ${action}`,
  testStepNegative: (condition) => `Löse folgende Bedingung aus: ${condition}`,
  expectedResultPositive: (outcome) => `Das System verhält sich wie folgt: ${outcome}`,
  expectedResultNegative: (outcome) =>
    `Das System reagiert mit folgendem Fehlerverhalten: ${outcome}`,
};

const EN_MESSAGES: Messages = {
  documentTitle: (f) => `Test Instructions: ${f}`,
  overview: 'Overview',
  preconditions: 'Preconditions',
  testCases: 'Test Cases',
  testData: 'Test Data',

  testCaseId: 'ID',
  title: 'Title',
  category: 'Category',
  priority: 'Priority',
  source: 'Source',
  steps: 'Test Steps',
  expectedResult: 'Expected Result',
  testCasePreconditions: 'Preconditions',

  categoryFunctional: 'Functional',
  categoryErrorHandling: 'Error Handling',
  categoryBoundary: 'Boundary',
  categoryIntegration: 'Integration',

  priorityHigh: 'High',
  priorityMedium: 'Medium',
  priorityLow: 'Low',

  generatedAt: 'Generated at',
  feature: 'Feature',
  powerVersion: 'Power version',
  specVersion: 'Spec version',
  updateType: 'Generation type',
  lastUpdated: 'Last updated',
  fullGeneration: 'full',
  incrementalGeneration: 'incremental',

  defaultPrecondition: 'The system is running and in a defined initial state.',
  noTestData: 'No specific test data required.',
  testDataIntro: 'The following test data is referenced by the test cases:',
  overviewIntro: (f) => `This document contains manual test instructions for the **${f}** feature.`,
  scopeIntro: 'The test cases cover the functionality defined in the acceptance criteria.',
  basedOnRequirements: 'Based on the acceptance criteria of the spec',

  testStepPositive: (action) => `Perform the following action: ${action}`,
  testStepNegative: (condition) => `Trigger the following condition: ${condition}`,
  expectedResultPositive: (outcome) => `The system behaves as follows: ${outcome}`,
  expectedResultNegative: (outcome) =>
    `The system reacts with the following error behavior: ${outcome}`,
};

export function getMessages(language: SupportedLanguage): Messages {
  return language === 'en' ? EN_MESSAGES : DE_MESSAGES;
}

export function localizeCategory(
  category: 'Funktional' | 'Fehlerbehandlung' | 'Grenzwerte' | 'Integration',
  language: SupportedLanguage,
): string {
  const m = getMessages(language);
  switch (category) {
    case 'Funktional': return m.categoryFunctional;
    case 'Fehlerbehandlung': return m.categoryErrorHandling;
    case 'Grenzwerte': return m.categoryBoundary;
    case 'Integration': return m.categoryIntegration;
  }
}

export function localizePriority(
  priority: 'Hoch' | 'Mittel' | 'Niedrig',
  language: SupportedLanguage,
): string {
  const m = getMessages(language);
  switch (priority) {
    case 'Hoch': return m.priorityHigh;
    case 'Mittel': return m.priorityMedium;
    case 'Niedrig': return m.priorityLow;
  }
}
