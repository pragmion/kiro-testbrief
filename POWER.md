# Kiro Testbrief

A Kiro Power that auto-generates structured manual-test instructions from your Kiro specs.

## Overview

Kiro Testbrief reads `.kiro/specs/{feature}/requirements.md`, `design.md` and `tasks.md`, applies EARS pattern detection to acceptance criteria, and produces a complete Markdown test document with categorized, prioritized test cases. It supports incremental updates (only changed criteria are regenerated, stable test-case IDs are preserved), Git-aware change detection, custom templates, and German or English output.

## Tools

### `generate_test_document`

Generates or updates a test document for a Kiro feature spec.

**Parameters:**

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `feature` | string | most-recently-modified spec | Feature name (subdirectory under `.kiro/specs/`) |
| `force` | boolean | `false` | Force a full regeneration even if no changes are detected |
| `rootPath` | string | `cwd` | Project root directory |

**Example:**

```json
{
  "feature": "login-flow",
  "force": false
}
```

**Returns:**

```json
{
  "status": "generated",
  "filePath": ".test-documentation/output/login-flow-test-instructions.md",
  "feature": "login-flow",
  "testCaseCount": 12,
  "updateType": "full",
  "warnings": [],
  "timestamp": "2026-05-30T08:00:00.000Z",
  "learning": {
    "suggestedSkills": [],
    "enrichmentTargets": [],
    "unusedDocuments": [],
    "highUsageDocuments": []
  }
}
```

---

### `list_features`

Lists all features that have a spec under `.kiro/specs/`, including which spec files exist, their last modification time, and whether a test document has already been generated.

**Parameters:**

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `rootPath` | string | `cwd` | Project root directory |

**Example:**

```json
{}
```

**Returns:**

```json
{
  "features": [
    {
      "name": "login-flow",
      "hasRequirements": true,
      "hasDesign": true,
      "hasTasks": true,
      "lastModified": "2026-05-30T07:30:00.000Z",
      "hasTestDocument": true
    }
  ],
  "specsPath": "/path/to/project/.kiro/specs"
}
```

---

### `configure`

Manages the Testbrief configuration at `.test-documentation/config.{yaml,json}`.

**Parameters:**

| Name | Type | Description |
|------|------|-------------|
| `action` | string | One of: `show`, `validate`, `init` |
| `rootPath` | string | Project root directory (default: `cwd`) |

**Example: Initialize a default config**

```json
{ "action": "init" }
```

**Returns:**

- `status` — `valid`, `invalid`, `created`, or `shown`
- `config` — the resolved configuration (for `show`/`validate`)
- `errors` — validation errors with field name, value, and valid options
- `configPath` — path of the file created (for `init`)

## EARS Pattern Detection

Test cases are derived from acceptance criteria according to their EARS pattern:

| Pattern | Trigger | Generated Case | Priority | Category |
|---------|---------|----------------|----------|----------|
| **Ubiquitous** | `THE … SHALL …` | Positive | High | Functional |
| **Event-driven** | `WHEN … THEN …` | Positive | High | Functional |
| **Unwanted-behavior** | `IF … THEN …` | Negative | Medium | Error Handling |
| **State-driven** | `WHILE …` | Positive | Low | Integration |
| **Optional-feature** | `WHERE …` | Positive | Low | Integration |
| **Complex** | multiple keywords | Positive + Negative | Low | Integration |
| **Unknown** | no match | Positive | Medium | Functional |

## Configuration

Default configuration (no file required):

```yaml
outputDir: ".test-documentation/output/"
language: de              # de | en
detailLevel: mittel       # minimal | mittel | ausführlich
sections:
  - overview
  - preconditions
  - test_cases
  - test_data
```

Run `configure` with `action: "init"` to scaffold a starter file.

## Custom Templates

Place a Markdown template at `.test-documentation/template.md` to customize document structure. Available placeholders:

- `{{feature_name}}` — feature name from `.kiro/specs/<feature>/`
- `{{date}}` — generation date (YYYY-MM-DD)
- `{{overview}}` — feature overview section
- `{{preconditions}}` — deduplicated preconditions
- `{{test_cases}}` — categorized, prioritized test cases
- `{{test_data}}` — referenced test data

Unknown placeholders are replaced with empty strings and reported as warnings.

## Incremental Updates

After the first generation, Testbrief tracks acceptance-criterion hashes in `.test-documentation/manifest.json`. On subsequent runs:

- **No changes** → no file is written
- **Criterion text changed** → incremental update preserves stable TC-IDs for unchanged criteria
- **Criterion added or removed** → full regeneration
- **Force regeneration** → set `force: true`

## Hooks

You can wire Testbrief into your workflow via Kiro hooks. Two example configurations
that fit common workflows:

**Auto-Generate after each task**

```json
{
  "version": "1.0.0",
  "enabled": true,
  "name": "Auto-Generate Test Document",
  "when": { "type": "postTaskExecution" },
  "then": {
    "type": "askAgent",
    "prompt": "Call kiro-testbrief's generate_test_document tool with no parameters."
  }
}
```

**Regenerate on spec change**

```json
{
  "version": "1.0.0",
  "enabled": true,
  "name": "Regenerate Test Document on Spec Change",
  "when": {
    "type": "fileEdited",
    "patterns": [".kiro/specs/**/*.md"]
  },
  "then": {
    "type": "askAgent",
    "prompt": "Call kiro-testbrief's generate_test_document for the feature whose spec was just edited."
  }
}
```

Save these as `.kiro.hook` files under `.kiro/hooks/` in your project. See
`steering/hook-setup.md` for more details.

## Distribution

Generated test documents can be published automatically to the targets testers
actually use. Configure distributors in `.test-documentation/config.yaml`:

```yaml
distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: <built-in or external>
      name: <optional disambiguator>
      enabled: true
      policy:
        onlyChanged: false
        onUpdateOnly: false
        dryRun: false
      retry:
        maxAttempts: 3
        baseDelayMs: 500
        maxDelayMs: 5000
      source:
        kind: npm | local
        package: "@scope/pkg"
        path: "./plugins/foo"
      options:
        # adapter-specific
```

### Built-in adapters

| Type         | Mapping                                                  | Idempotency                                  |
|--------------|----------------------------------------------------------|----------------------------------------------|
| `jira`       | 1 document → N issues (one per test case)                | Stable per `tcId`; existing issues updated   |
| `confluence` | 1 document → 1 page                                      | Existing page updated; same `pageId`         |
| `webhook`    | 1 document → 1 HTTP request                              | Best-effort; depends on receiver             |
| `email`      | 1 document → 1 message per recipient list                | Subject contains feature; receiver de-dupes  |
| `slack`      | 1 document → 1 incoming-webhook post                     | Best-effort                                  |
| `file`       | 1 document → 1 file written to a destination path        | Overwrite by path                            |

### Adapter options

#### `jira`

```yaml
options:
  baseUrl: "${JIRA_BASE_URL}"
  auth:
    kind: basic                # or "bearer"
    email: "${JIRA_EMAIL}"
    apiToken: "${JIRA_TOKEN}"
  projectKey: "${JIRA_PROJECT_KEY}"
  issueType: Test              # default: "Test"
  labels: [test, qa]
  customFields: {}
```

#### `confluence`

```yaml
options:
  baseUrl: "${CONFLUENCE_BASE_URL}"
  auth:
    kind: basic
    email: "${CONFLUENCE_EMAIL}"
    apiToken: "${CONFLUENCE_TOKEN}"
  spaceKey: "${CONFLUENCE_SPACE}"
  parentPageId: "${CONFLUENCE_PARENT_ID}"
  titleTemplate: "Test Brief: {{feature}}"
```

#### `webhook`

```yaml
options:
  url: "${WEBHOOK_URL}"
  method: POST
  headers: { "X-Source": "kiro-testbrief" }
  bodyFormat: json
  timeoutMs: 10000
```

#### `email`

```yaml
options:
  smtp:
    host: "${SMTP_HOST}"
    port: 465
    secure: true
    user: "${SMTP_USER}"
    password: "${SMTP_PASSWORD}"
  from: "qa@example.com"
  to: ["tester1@example.com", "tester2@example.com"]
  subjectTemplate: "Test Brief: {{feature}}"
```

> Note: requires the optional dependency `nodemailer`.

#### `slack`

```yaml
options:
  webhookUrl: "${SLACK_WEBHOOK_URL}"
  channelOverride: "#qa-channel"
  messageTemplate: "New test brief: *{{feature}}* — {{testCaseCount}} cases"
```

#### `file`

```yaml
options:
  destinationPath: "/path/to/output.md"
  mode: copy                   # copy | symlink
```

### Credentials

Credentials are resolved at runtime from environment variables or a gitignored
`.test-documentation/secrets.yaml`. Two reference forms are supported, both
as **fully-bracketed** strings:

```yaml
auth:
  apiToken: "${JIRA_TOKEN}"           # env var
  apiToken: "${secrets.jira.token}"   # secrets.yaml
```

Partial interpolation like `"prefix-${VAR}-suffix"` is intentionally not resolved.

`secrets.yaml`:

```yaml
secrets:
  jira:
    token: "real-token"
```

### Dry-run

Set `globalDryRun: true` (or `policy.dryRun: true` per entry) to verify
configuration without making any network writes. Distributors will log the
operation they would have performed and report `status: dry-run`.

### Failure isolation

The local Markdown file is always written first. Distribution failures are
recorded in the run report but never abort the rest of the pipeline or other
distributors.

### External adapters

External adapter packages (private to your organization) can be loaded by
package name or local path. Implement the `TestbriefDistributor` interface
exported from `kiro-testbrief`:

```typescript
import { z } from 'zod';
import type {
  TestbriefDistributor,
  DistributionContext,
  DistributionResult,
} from 'kiro-testbrief';

const Options = z.object({ endpoint: z.string().url(), apiKey: z.string() }).strict();

export default class MyDistributor implements TestbriefDistributor {
  readonly type = 'my-internal-tool';
  readonly optionsSchema = Options;

  constructor(private readonly options: z.infer<typeof Options>) {}

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    if (ctx.dryRun) {
      ctx.logger.info('would post to ' + this.options.endpoint);
      return { type: this.type, name: this.type, status: 'dry-run', targets: [], attempts: 1 };
    }
    // ...real distribution work...
    return { type: this.type, name: this.type, status: 'ok', targets: [], attempts: 1 };
  }
}
```

Reference it from config:

```yaml
distributions:
  - type: my-internal-tool
    source:
      kind: npm
      package: "@my-org/testbrief-internal-distributor"
    options: { ... }
```

Local plugin paths reject `..` segments and absolute paths outside the project root.

### Manifest persistence

After each run, distribution outcomes are recorded in
`.test-documentation/manifest.json`. The manifest stores the concrete target
identifiers (Confluence page IDs, Jira issue keys per `tcId`, etc.) so the
next run can update existing remote objects rather than create duplicates.

## Self-Improvement

Testbrief integrates with [`@pragmion/kiro-learning`](https://github.com/pragmion/kiro-learning) to track:

- **Document usage** — which test documents are loaded most often
- **Test-case corrections** — feedback when generated cases need adjustment
- **Convention violations** — when generated content drifts from documented standards
- **Recurring patterns** — emerging testing patterns that warrant a new skill

The learning state lives at `.test-documentation/learning-state.json`. Nothing leaves your machine.

## Installation

### Via Kiro Powers Panel

1. Open Kiro
2. Open the **Powers** panel
3. Click **Add Power** → **From URL**
4. Paste `https://github.com/pragmion/kiro-testbrief`

### Manual

```bash
git clone https://github.com/pragmion/kiro-testbrief.git
cd kiro-testbrief
npm install
npm run build
npm run bundle
```

Then add to `.kiro/settings/mcp.json`:

```json
{
  "mcpServers": {
    "kiro-testbrief": {
      "command": "node",
      "args": ["/path/to/kiro-testbrief/dist/server.cjs"]
    }
  }
}
```

## License

MIT — Bruno Waßerer (pragmion)
