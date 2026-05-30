// Kiro Testbrief - Markdown Formatter
// Renders test cases and other sections into Markdown strings.

import type {
  AcceptanceCriterion,
  GeneratedTestCase,
  SupportedLanguage,
  TestDataReference,
  DocumentMetadata,
} from '../types.js';
import { getMessages, localizeCategory, localizePriority } from '../i18n/messages.js';
import { groupAndSort } from './prioritization.js';

/** Renders the document header comment with all metadata. */
export function renderHeaderComment(metadata: DocumentMetadata, language: SupportedLanguage): string {
  const m = getMessages(language);
  const updateLabel = metadata.updateType === 'full'
    ? m.fullGeneration
    : m.incrementalGeneration;

  const lines = [
    '<!--',
    `  ${m.generatedAt}: ${metadata.generatedAt}`,
    `  ${m.feature}: ${metadata.featureName}`,
    `  ${m.powerVersion}: ${metadata.powerVersion}`,
    `  ${m.specVersion}: ${metadata.specVersion}`,
    `  ${m.updateType}: ${updateLabel}`,
    `  ${m.lastUpdated}: ${metadata.lastUpdated}`,
    '-->',
  ];
  return lines.join('\n');
}

/** Renders the overview section content. */
export function renderOverview(
  feature: string,
  criteria: AcceptanceCriterion[],
  language: SupportedLanguage,
): string {
  const m = getMessages(language);
  const requirements = [...new Set(criteria.map(c => c.requirementTitle).filter(Boolean))];

  const lines = [
    m.overviewIntro(feature),
    '',
    m.scopeIntro,
  ];

  if (requirements.length > 0) {
    lines.push('');
    lines.push(`**${m.basedOnRequirements}:**`);
    lines.push('');
    for (const r of requirements) {
      lines.push(`- ${r}`);
    }
  }

  return lines.join('\n');
}

/** Renders a deduplicated list of preconditions across all test cases. */
export function renderPreconditions(
  testCases: GeneratedTestCase[],
  language: SupportedLanguage,
): string {
  const all = new Set<string>();
  for (const tc of testCases) {
    for (const p of tc.preconditions) {
      all.add(p);
    }
  }

  if (all.size === 0) {
    return getMessages(language).defaultPrecondition;
  }

  return [...all].map(p => `- ${p}`).join('\n');
}

/** Renders all test cases grouped by category and sorted by priority. */
export function renderTestCases(
  testCases: GeneratedTestCase[],
  language: SupportedLanguage,
): string {
  const m = getMessages(language);
  const groups = groupAndSort(testCases);
  const sections: string[] = [];

  for (const group of groups) {
    sections.push(`### ${localizeCategory(group.category, language)}`);
    sections.push('');
    for (const tc of group.testCases) {
      sections.push(renderTestCase(tc, language));
      sections.push('');
    }
  }

  if (sections.length === 0) {
    return `_${m.noTestData}_`;
  }

  return sections.join('\n').trimEnd();
}

function renderTestCase(tc: GeneratedTestCase, language: SupportedLanguage): string {
  const m = getMessages(language);
  const lines: string[] = [];

  lines.push(`#### ${tc.id} — ${tc.title}`);
  lines.push('');
  lines.push(`- **${m.category}**: ${localizeCategory(tc.category, language)}`);
  lines.push(`- **${m.priority}**: ${localizePriority(tc.priority, language)}`);
  lines.push(`- **${m.source}**: ${tc.sourceAcceptanceCriterion}`);
  lines.push('');

  if (tc.preconditions.length > 0) {
    lines.push(`**${m.testCasePreconditions}:**`);
    for (const p of tc.preconditions) {
      lines.push(`- ${p}`);
    }
    lines.push('');
  }

  lines.push(`**${m.steps}:**`);
  lines.push('');
  for (const s of tc.steps) {
    lines.push(`${s.number}. ${s.action}`);
  }
  lines.push('');

  lines.push(`**${m.expectedResult}:**`);
  lines.push('');
  lines.push(tc.expectedResult);

  return lines.join('\n');
}

/** Renders the test data section. */
export function renderTestData(
  testCases: GeneratedTestCase[],
  language: SupportedLanguage,
): string {
  const m = getMessages(language);

  // Aggregate test data references and group by data name
  const merged = new Map<string, TestDataReference>();
  for (const tc of testCases) {
    for (const ref of tc.testData) {
      const existing = merged.get(ref.name);
      if (existing) {
        const ids = new Set([...existing.usedInTestCases, ...ref.usedInTestCases]);
        existing.usedInTestCases = [...ids];
      } else {
        merged.set(ref.name, {
          name: ref.name,
          value: ref.value,
          description: ref.description,
          usedInTestCases: [...ref.usedInTestCases],
        });
      }
    }
  }

  if (merged.size === 0) {
    return `_${m.noTestData}_`;
  }

  const lines = [m.testDataIntro, ''];
  for (const ref of merged.values()) {
    const usedIn = ref.usedInTestCases.join(', ');
    lines.push(`- **${ref.name}**: \`${ref.value}\` — ${ref.description} (${usedIn})`);
  }

  return lines.join('\n');
}
