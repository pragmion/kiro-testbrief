// Kiro Testbrief - MCP Server
// Entry point: registers tools and connects via stdio transport.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { join } from 'node:path';
import {
  POWER_NAME,
  POWER_VERSION,
} from './types.js';
import type {
  ConfigureOutput,
  FeatureInfo,
  ListFeaturesOutput,
} from './types.js';
import { runGeneration } from './pipeline.js';
import { detectLatestFeature } from './context-collector/context-collector.js';
import { initConfig, loadConfig } from './config/config-manager.js';
import {
  getModificationTime,
  listSubdirectories,
  pathExists,
} from './utils/file-system.js';

// ─── Input Schemas ──────────────────────────────────────────────────────────

const GenerateTestDocumentSchema = {
  feature: z.string().optional().describe('Feature name (subdirectory under .kiro/specs/). If omitted, the most recently modified spec is used.'),
  force: z.boolean().optional().describe('Force a full regeneration even if no changes are detected (default: false).'),
  rootPath: z.string().optional().describe('Project root directory (default: cwd).'),
};

const ListFeaturesSchema = {
  rootPath: z.string().optional().describe('Project root directory (default: cwd).'),
};

const ConfigureSchema = {
  action: z.enum(['show', 'validate', 'init']).describe('show: print resolved config; validate: check current config; init: scaffold a default config file.'),
  rootPath: z.string().optional().describe('Project root directory (default: cwd).'),
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeProgressReporter(server: McpServer) {
  return async (message: string, progress: number, total: number) => {
    try {
      await (server as unknown as { server: { notification: (n: unknown) => Promise<void> } })
        .server.notification({
          method: 'notifications/progress',
          params: { progressToken: 'testbrief', progress, total, message },
        });
    } catch {
      // Best-effort: ignore notification errors
    }
  };
}

function asJsonText(payload: unknown): { content: [{ type: 'text'; text: string }] } {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

// ─── generate_test_document handler ────────────────────────────────────────

async function handleGenerate(
  params: { feature?: string; force?: boolean; rootPath?: string },
  server: McpServer,
): Promise<{ content: [{ type: 'text'; text: string }] }> {
  const rootPath = params.rootPath ?? process.cwd();
  const reportProgress = makeProgressReporter(server);

  await reportProgress('Resolving feature', 5, 100);
  await reportProgress('Collecting context', 25, 100);
  await reportProgress('Determining update type', 50, 100);
  await reportProgress('Generating document', 75, 100);

  const result = await runGeneration({
    projectRoot: rootPath,
    feature: params.feature,
    force: params.force,
  });

  await reportProgress('Done', 100, 100);

  const payload: Record<string, unknown> = { ...result.output };
  if (result.learning) {
    payload.learning = result.learning;
  }
  return asJsonText(payload);
}

// ─── list_features handler ─────────────────────────────────────────────────

async function handleListFeatures(
  params: { rootPath?: string },
): Promise<{ content: [{ type: 'text'; text: string }] }> {
  const rootPath = params.rootPath ?? process.cwd();
  const specsRoot = join(rootPath, '.kiro', 'specs');
  const features = await listSubdirectories(specsRoot);

  const featureInfos: FeatureInfo[] = [];
  for (const name of features) {
    const reqPath = join(specsRoot, name, 'requirements.md');
    const designPath = join(specsRoot, name, 'design.md');
    const tasksPath = join(specsRoot, name, 'tasks.md');

    const [hasReq, hasDesign, hasTasks] = await Promise.all([
      pathExists(reqPath),
      pathExists(designPath),
      pathExists(tasksPath),
    ]);

    const mtimes = await Promise.all([
      getModificationTime(reqPath),
      getModificationTime(designPath),
      getModificationTime(tasksPath),
    ]);
    const validMtimes = mtimes.filter((m): m is string => m !== null);
    const lastModified = validMtimes.length > 0
      ? validMtimes.sort().at(-1) ?? new Date(0).toISOString()
      : new Date(0).toISOString();

    // Try to load config to find the actual output dir
    const cfg = await loadConfig(rootPath);
    const outputDir = cfg.config.outputDir;
    const testDocPath = join(rootPath, outputDir, `${name}-test-instructions.md`);
    const hasTestDocument = await pathExists(testDocPath);

    featureInfos.push({
      name,
      hasRequirements: hasReq,
      hasDesign,
      hasTasks,
      lastModified,
      hasTestDocument,
    });
  }

  // Sort newest first
  featureInfos.sort((a, b) => b.lastModified.localeCompare(a.lastModified));

  const output: ListFeaturesOutput = {
    features: featureInfos,
    specsPath: specsRoot,
  };
  return asJsonText(output);
}

// ─── configure handler ─────────────────────────────────────────────────────

async function handleConfigure(
  params: { action: 'show' | 'validate' | 'init'; rootPath?: string },
): Promise<{ content: [{ type: 'text'; text: string }] }> {
  const rootPath = params.rootPath ?? process.cwd();

  if (params.action === 'init') {
    const result = await initConfig(rootPath);
    const output: ConfigureOutput = {
      status: 'created',
      configPath: result.path,
      warnings: result.warnings,
    };
    return asJsonText(output);
  }

  const cfg = await loadConfig(rootPath);

  if (params.action === 'show') {
    const output: ConfigureOutput = {
      status: 'shown',
      config: cfg.config,
      warnings: cfg.warnings,
    };
    return asJsonText(output);
  }

  // validate
  const output: ConfigureOutput = {
    status: cfg.valid && cfg.errors.length === 0 ? 'valid' : 'invalid',
    config: cfg.config,
    errors: cfg.errors,
    warnings: cfg.warnings,
  };
  return asJsonText(output);
}

// ─── Detect latest as utility (also exposed for autodiscovery) ─────────────

export { detectLatestFeature };

// ─── Server Setup ──────────────────────────────────────────────────────────

const server = new McpServer({
  name: POWER_NAME,
  version: POWER_VERSION,
});

server.tool(
  'generate_test_document',
  'Generates a manual-test-instructions document for a Kiro feature spec. Auto-detects the most recently modified spec when no feature is given.',
  GenerateTestDocumentSchema,
  async (params) => {
    try {
      return await handleGenerate(params as Parameters<typeof handleGenerate>[0], server);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text' as const, text: `Error generating test document: ${message}` }],
        isError: true,
      };
    }
  },
);

server.tool(
  'list_features',
  'Lists all features that have a spec under .kiro/specs/ along with their file presence, modification time, and whether a test document already exists.',
  ListFeaturesSchema,
  async (params) => {
    try {
      return await handleListFeatures(params as Parameters<typeof handleListFeatures>[0]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text' as const, text: `Error listing features: ${message}` }],
        isError: true,
      };
    }
  },
);

server.tool(
  'configure',
  'Manages testbrief configuration. Actions: "show" (print resolved config), "validate" (check for errors), "init" (write a default config file).',
  ConfigureSchema,
  async (params) => {
    try {
      return await handleConfigure(params as Parameters<typeof handleConfigure>[0]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text' as const, text: `Error configuring: ${message}` }],
        isError: true,
      };
    }
  },
);

// ─── Start ─────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Fatal error:', err);
  process.exit(1);
});
