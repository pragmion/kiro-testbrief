// Kiro Testbrief - Self-Improvement Integration
// Wraps @pragmion/kiro-learning to provide testbrief-specific learning helpers.
// Best-effort: never fails the main flow if learning is unavailable.

import { join } from 'node:path';
import type {
  EnrichmentTarget,
  FeedbackEntry,
  SkillCandidate,
  UsageStats,
} from '@pragmion/kiro-learning';
import { LearningEngine } from '@pragmion/kiro-learning';

const DEFAULT_STATE_FILE = '.test-documentation/learning-state.json';
const UNUSED_THRESHOLD_DAYS = 60;
const HIGH_USAGE_THRESHOLD = 5;

/**
 * Wraps the shared learning engine with testbrief-specific recording helpers.
 */
export class TestbriefLearning {
  private readonly engine: LearningEngine;
  private loaded = false;

  constructor(rootPath: string, statePath?: string) {
    const path = statePath ?? join(rootPath, DEFAULT_STATE_FILE);
    this.engine = new LearningEngine({ statePath: path });
  }

  /** Lazily load the persisted state. Idempotent. */
  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    await this.engine.load();
    this.loaded = true;
  }

  /** Persists the state to disk, applying internal pruning. */
  async save(): Promise<void> {
    await this.engine.save();
  }

  // ─── Recording API ────────────────────────────────────────────────────────

  /**
   * Records corrections a tester or developer made to a generated test case.
   * Use this when the user signals a generated TC was inaccurate.
   */
  async recordTestCaseCorrection(testCaseId: string, correction: string): Promise<void> {
    await this.ensureLoaded();
    await this.engine.recordFeedback(testCaseId, correction);
  }

  /** Records when a generated test document is accessed/loaded. */
  async recordDocumentUsage(documentPath: string): Promise<void> {
    await this.ensureLoaded();
    await this.engine.recordUsage(documentPath);
  }

  /**
   * Records a recurring testing pattern that emerges from usage
   * (e.g. testers consistently add additional steps to certain TC types).
   */
  async recordPattern(description: string, files: string[]): Promise<void> {
    if (files.length === 0) return;
    await this.ensureLoaded();
    await this.engine.recordPattern(description, files);
  }

  /**
   * Records when generated content violates a documented convention
   * (e.g. a test case missing a precondition required by a steering file).
   */
  async recordConventionViolation(
    steeringFile: string,
    rule: string,
    example: string,
  ): Promise<void> {
    await this.ensureLoaded();
    await this.engine.recordConventionViolation(steeringFile, rule, example);
  }

  // ─── Query API ────────────────────────────────────────────────────────────

  async getSuggestedSkills(): Promise<SkillCandidate[]> {
    await this.ensureLoaded();
    return this.engine.getSuggestedSkills();
  }

  async getEnrichmentTargets(): Promise<EnrichmentTarget[]> {
    await this.ensureLoaded();
    return this.engine.getEnrichmentTargets();
  }

  async getFeedbackForTestCase(testCaseId: string): Promise<FeedbackEntry[]> {
    await this.ensureLoaded();
    return this.engine.getFeedbackForSkill(testCaseId);
  }

  async getUsageStats(): Promise<UsageStats[]> {
    await this.ensureLoaded();
    return this.engine.getUsageStats();
  }

  async getUnusedDocuments(): Promise<UsageStats[]> {
    const stats = await this.getUsageStats();
    const cutoff = Date.now() - UNUSED_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
    return stats.filter(s => new Date(s.lastAccess).getTime() < cutoff);
  }

  async getHighUsageDocuments(): Promise<UsageStats[]> {
    const stats = await this.getUsageStats();
    return stats.filter(s => s.totalAccesses >= HIGH_USAGE_THRESHOLD);
  }

  /**
   * Builds a learning summary for inclusion in tool responses.
   */
  async getLearningSummary(): Promise<{
    suggestedSkills: SkillCandidate[];
    enrichmentTargets: EnrichmentTarget[];
    unusedDocuments: UsageStats[];
    highUsageDocuments: UsageStats[];
  }> {
    const [suggestedSkills, enrichmentTargets, unusedDocuments, highUsageDocuments] =
      await Promise.all([
        this.getSuggestedSkills(),
        this.getEnrichmentTargets(),
        this.getUnusedDocuments(),
        this.getHighUsageDocuments(),
      ]);
    return { suggestedSkills, enrichmentTargets, unusedDocuments, highUsageDocuments };
  }
}
