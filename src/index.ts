// Kiro Testbrief - Public API
// Re-exports the in-process pipeline and types for use as a library.

export { runGeneration } from './pipeline.js';
export type { RunGenerationOptions, RunGenerationResult } from './pipeline.js';

export { collectContext, detectLatestFeature } from './context-collector/context-collector.js';
export { generateDocument } from './document-generator/document-generator.js';
export { generateTestCases } from './document-generator/test-case-generator.js';
export {
  groupAndSort,
  priorityForPattern,
  categoryForPattern,
  sortByPriorityDescending,
} from './document-generator/prioritization.js';
export {
  determineUpdate,
  computeSpecVersion,
  buildManifestEntry,
  loadManifest,
  saveManifest,
} from './update-manager/update-manager.js';
export { loadConfig, initConfig, DEFAULT_CONFIG } from './config/config-manager.js';
export { TestbriefLearning } from './learning/learning-integration.js';
export { detectEarsPattern } from './context-collector/ears-pattern.js';
export { parseRequirements } from './context-collector/requirements-parser.js';
export { parseTasks } from './context-collector/tasks-parser.js';
export { parseDesign } from './context-collector/design-parser.js';

export type * from './types.js';
export {
  TestbriefError,
  FileSystemError,
  ValidationError,
  ParseError,
  GitError,
  TemplateError,
  InternalError,
} from './errors.js';

// Distribution public surface
export type {
  TestbriefDistributor,
  DistributorConstructor,
  DistributionContext,
  DistributionResult,
  DistributionStatus,
  DistributionTarget,
  DistributionRecord,
  DistributionReport,
  DistributionsConfig,
  DistributionEntry,
  ExecutionPolicy,
  RetryPolicy,
  ExternalSourceDescriptor,
  RedactingLogger,
} from './distribution/types.js';
export {
  DistributorError,
  CredentialError,
  AdapterLoadError,
} from './distribution/types.js';
export { DistributorRegistry } from './distribution/registry.js';
export { DistributionRunner } from './distribution/runner.js';
