// Kiro Testbrief - Distribution Public Entry Point
// Re-exports the stable surface that external adapter packages depend on.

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
} from './types.js';

export { DistributorError, CredentialError, AdapterLoadError } from './types.js';
