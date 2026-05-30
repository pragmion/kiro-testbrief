// Kiro Testbrief - Shared Types

// ─── EARS Patterns ──────────────────────────────────────────────────────────

export type EarsPattern =
  | 'ubiquitous'           // THE system SHALL...
  | 'event-driven'         // WHEN ... THEN ...
  | 'unwanted-behavior'    // IF ... THEN ...
  | 'state-driven'         // WHILE ...
  | 'optional-feature'     // WHERE ...
  | 'complex'              // Combination
  | 'unknown';

// ─── Acceptance Criteria ────────────────────────────────────────────────────

export interface AcceptanceCriterion {
  id: string;              // e.g. "1.1", "3.2"
  requirementId: string;   // e.g. "1", "3"
  requirementTitle: string;
  text: string;
  earsPattern: EarsPattern;
  hash: string;            // SHA-256 of text
}

// ─── Spec Context ───────────────────────────────────────────────────────────

export interface DesignInfo {
  interfaces: string[];
  dataModels: string[];
  errorHandling: string[];
}

export interface TaskStatus {
  id: string;
  title: string;
  completed: boolean;
}

export interface SpecContext {
  requirements: AcceptanceCriterion[];
  designInfo: DesignInfo;
  taskStatus: TaskStatus[];
  availableFiles: string[];
  missingFiles: string[];
}

// ─── Code Change Context ────────────────────────────────────────────────────

export interface ChangedFile {
  path: string;
  changeType: 'added' | 'modified' | 'deleted';
}

export interface ExtractedInterface {
  filePath: string;
  name: string;
  signature: string;
}

export interface CodeChangeContext {
  available: boolean;
  changedFiles: ChangedFile[];
  publicInterfaces: ExtractedInterface[];
  configChanges: string[];
}

// ─── Warnings ───────────────────────────────────────────────────────────────

export interface ContextWarning {
  type: 'missing_file' | 'parse_error' | 'no_git' | 'no_changes' | 'no_repo';
  message: string;
  path?: string;
}

// ─── Feature Context ────────────────────────────────────────────────────────

export interface FeatureContext {
  feature: string;
  specs: SpecContext;
  codeChanges: CodeChangeContext;
  warnings: ContextWarning[];
}

// ─── Test Cases ─────────────────────────────────────────────────────────────

export type TestCategory = 'Funktional' | 'Fehlerbehandlung' | 'Grenzwerte' | 'Integration';
export type TestPriority = 'Hoch' | 'Mittel' | 'Niedrig';

export interface TestStep {
  number: number;
  action: string;
}

export interface TestDataReference {
  name: string;
  value: string;
  description: string;
  usedInTestCases: string[];
}

export interface GeneratedTestCase {
  id: string;                          // e.g. "TC-001"
  title: string;
  category: TestCategory;
  priority: TestPriority;
  sourceAcceptanceCriterion: string;   // AC-ID reference
  preconditions: string[];
  steps: TestStep[];
  expectedResult: string;
  testData: TestDataReference[];
}

// ─── Generated Document ─────────────────────────────────────────────────────

export interface DocumentMetadata {
  generatedAt: string;       // ISO-8601
  featureName: string;
  powerVersion: string;
  specVersion: string;
  updateType: 'full' | 'incremental';
  lastUpdated: string;       // ISO-8601
}

export interface GeneratedDocument {
  content: string;
  filePath: string;
  testCases: GeneratedTestCase[];
  updateType: 'full' | 'incremental';
  metadata: DocumentMetadata;
}

// ─── Configuration ──────────────────────────────────────────────────────────

export type SupportedLanguage = 'de' | 'en';
export type DetailLevel = 'minimal' | 'mittel' | 'ausführlich';
export type IncludedSection = 'overview' | 'preconditions' | 'test_cases' | 'test_data';

export interface ResolvedConfig {
  outputDir: string;
  language: SupportedLanguage;
  sections: IncludedSection[];
  detailLevel: DetailLevel;
  templatePath?: string;
  /** Optional distribution configuration; absent means "no distribution". */
  distributions?: import('./distribution/types.js').DistributionsConfig;
}

export interface ConfigValidationError {
  field: string;
  value: unknown;
  validOptions: string[];
  message: string;
}

export interface ConfigValidationResult {
  valid: boolean;
  config: ResolvedConfig;
  errors: ConfigValidationError[];
  warnings: string[];
}

// ─── Manifest ───────────────────────────────────────────────────────────────

import type { DistributionRecord } from './distribution/types.js';

export interface CriterionHashEntry {
  hash: string;
  testCaseIds: string[];
}

export interface ManifestEntry {
  feature: string;
  generatedAt: string;
  filePath: string;
  specVersion: string;
  powerVersion: string;
  updateType: 'full' | 'incremental';
  criteriaHashes: Record<string, CriterionHashEntry>;
  changedFiles: string[];
  /** Optional: present when at least one distributor ran. */
  distributions?: ReadonlyArray<DistributionRecord>;
}

export interface Manifest {
  version: '1.0';
  documents: ManifestEntry[];
}

// ─── Update Info ────────────────────────────────────────────────────────────

export interface UpdateInfo {
  needsUpdate: boolean;
  updateType: 'full' | 'incremental' | 'none';
  changedCriteria: string[];
  addedCriteria: string[];
  removedCriteria: string[];
  reason: string;
  previousEntry?: ManifestEntry;
}

// ─── Template ───────────────────────────────────────────────────────────────

export interface TemplateData {
  feature_name: string;
  date: string;
  overview: string;
  preconditions: string;
  test_cases: string;
  test_data: string;
}

export interface LoadedTemplate {
  source: 'custom' | 'default';
  content: string;
  path?: string;
  warnings: string[];
}

export interface ResolvedTemplate {
  content: string;
  unresolvedPlaceholders: string[];
}

// ─── Tool Outputs ───────────────────────────────────────────────────────────

export type GenerateStatus = 'generated' | 'updated' | 'no_changes' | 'error';

export interface GenerateTestDocumentOutput {
  status: GenerateStatus;
  filePath?: string;
  feature: string;
  testCaseCount?: number;
  updateType?: 'full' | 'incremental';
  warnings: string[];
  timestamp: string;
  /** Optional: present when distributions were configured and ran. */
  distributions?: ReadonlyArray<DistributionRecord>;
}

export interface FeatureInfo {
  name: string;
  hasRequirements: boolean;
  hasDesign: boolean;
  hasTasks: boolean;
  lastModified: string;
  hasTestDocument: boolean;
}

export interface ListFeaturesOutput {
  features: FeatureInfo[];
  specsPath: string;
}

export interface ConfigureOutput {
  status: 'valid' | 'invalid' | 'created' | 'shown';
  config?: ResolvedConfig;
  errors?: ConfigValidationError[];
  warnings?: string[];
  configPath?: string;
}

// ─── MCP Error Response ─────────────────────────────────────────────────────

export interface McpErrorResponse {
  content: [{ type: 'text'; text: string }];
  isError: true;
  _meta?: {
    errorCode: string;
    toolName: string;
    invalidParams?: { name: string; reason: string; expected: string }[];
    availableFeatures?: string[];
  };
}

// ─── Power Constants ────────────────────────────────────────────────────────

export const POWER_NAME = 'kiro-testbrief';
export const POWER_VERSION = '1.0.0';
