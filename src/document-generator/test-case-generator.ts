// Kiro Testbrief - Test Case Generator
// Derives test cases from acceptance criteria, including positive and negative
// variants depending on the EARS pattern.

import type {
  AcceptanceCriterion,
  GeneratedTestCase,
  TestStep,
  TestDataReference,
  SupportedLanguage,
} from '../types.js';
import {
  extractTriggerCondition,
  extractOutcome,
  extractUbiquitousAction,
} from '../context-collector/ears-pattern.js';
import { priorityForPattern, categoryForPattern } from './prioritization.js';
import { getMessages } from '../i18n/messages.js';

interface GenerationOptions {
  language: SupportedLanguage;
}

interface GenerationContext {
  counter: { value: number };
  language: SupportedLanguage;
}

/**
 * Generates test cases from a list of acceptance criteria.
 * Guarantees at least one test case per criterion.
 */
export function generateTestCases(
  criteria: AcceptanceCriterion[],
  options: GenerationOptions,
): GeneratedTestCase[] {
  const ctx: GenerationContext = {
    counter: { value: 0 },
    language: options.language,
  };

  const result: GeneratedTestCase[] = [];

  for (const criterion of criteria) {
    const cases = generateForCriterion(criterion, ctx);
    result.push(...cases);
  }

  return result;
}

// ─── Per-Pattern Generation ────────────────────────────────────────────────

function generateForCriterion(
  criterion: AcceptanceCriterion,
  ctx: GenerationContext,
): GeneratedTestCase[] {
  switch (criterion.earsPattern) {
    case 'unwanted-behavior':
      return [generateNegativeCase(criterion, ctx)];
    case 'event-driven':
      return [generatePositiveEventCase(criterion, ctx)];
    case 'ubiquitous':
      return [generateUbiquitousCase(criterion, ctx)];
    case 'state-driven':
    case 'optional-feature':
      return [generatePositiveCase(criterion, ctx)];
    case 'complex': {
      // Complex patterns get both a positive and a negative case
      return [
        generatePositiveCase(criterion, ctx),
        generateNegativeCase(criterion, ctx),
      ];
    }
    case 'unknown':
    default:
      return [generatePositiveCase(criterion, ctx)];
  }
}

// ─── Builders ───────────────────────────────────────────────────────────────

function nextId(ctx: GenerationContext): string {
  ctx.counter.value += 1;
  return `TC-${String(ctx.counter.value).padStart(3, '0')}`;
}

function buildTitle(criterion: AcceptanceCriterion, suffix?: string): string {
  const base = criterion.requirementTitle || `Requirement ${criterion.requirementId}`;
  return suffix ? `${base} — ${suffix} (${criterion.id})` : `${base} (${criterion.id})`;
}

function defaultPreconditions(ctx: GenerationContext): string[] {
  return [getMessages(ctx.language).defaultPrecondition];
}

function buildSteps(actions: string[]): TestStep[] {
  return actions.map((action, i) => ({ number: i + 1, action }));
}

function generatePositiveEventCase(
  criterion: AcceptanceCriterion,
  ctx: GenerationContext,
): GeneratedTestCase {
  const m = getMessages(ctx.language);
  const trigger = extractTriggerCondition(criterion.text) ?? criterion.text;
  const outcome = extractOutcome(criterion.text) ?? criterion.text;

  return {
    id: nextId(ctx),
    title: buildTitle(criterion),
    category: categoryForPattern(criterion.earsPattern),
    priority: priorityForPattern(criterion.earsPattern),
    sourceAcceptanceCriterion: criterion.id,
    preconditions: defaultPreconditions(ctx),
    steps: buildSteps([m.testStepPositive(trigger)]),
    expectedResult: m.expectedResultPositive(outcome),
    testData: defaultTestData(criterion),
  };
}

function generateNegativeCase(
  criterion: AcceptanceCriterion,
  ctx: GenerationContext,
): GeneratedTestCase {
  const m = getMessages(ctx.language);
  const trigger = extractTriggerCondition(criterion.text) ?? criterion.text;
  const outcome = extractOutcome(criterion.text) ?? criterion.text;

  return {
    id: nextId(ctx),
    title: buildTitle(criterion, m.categoryErrorHandling),
    category: 'Fehlerbehandlung',
    priority: priorityForPattern(criterion.earsPattern),
    sourceAcceptanceCriterion: criterion.id,
    preconditions: defaultPreconditions(ctx),
    steps: buildSteps([m.testStepNegative(trigger)]),
    expectedResult: m.expectedResultNegative(outcome),
    testData: defaultTestData(criterion),
  };
}

function generateUbiquitousCase(
  criterion: AcceptanceCriterion,
  ctx: GenerationContext,
): GeneratedTestCase {
  const m = getMessages(ctx.language);
  const action = extractUbiquitousAction(criterion.text) ?? criterion.text;

  return {
    id: nextId(ctx),
    title: buildTitle(criterion),
    category: categoryForPattern(criterion.earsPattern),
    priority: priorityForPattern(criterion.earsPattern),
    sourceAcceptanceCriterion: criterion.id,
    preconditions: defaultPreconditions(ctx),
    steps: buildSteps([m.testStepPositive(`Verify: ${action}`)]),
    expectedResult: m.expectedResultPositive(action),
    testData: defaultTestData(criterion),
  };
}

function generatePositiveCase(
  criterion: AcceptanceCriterion,
  ctx: GenerationContext,
): GeneratedTestCase {
  const m = getMessages(ctx.language);

  return {
    id: nextId(ctx),
    title: buildTitle(criterion),
    category: categoryForPattern(criterion.earsPattern),
    priority: priorityForPattern(criterion.earsPattern),
    sourceAcceptanceCriterion: criterion.id,
    preconditions: defaultPreconditions(ctx),
    steps: buildSteps([m.testStepPositive(criterion.text)]),
    expectedResult: m.expectedResultPositive(criterion.text),
    testData: defaultTestData(criterion),
  };
}

function defaultTestData(_criterion: AcceptanceCriterion): TestDataReference[] {
  // Test data is derived/aggregated at the document level; per-case we attach none by default.
  // Generators can be extended later to mine values from the criterion text.
  return [];
}
