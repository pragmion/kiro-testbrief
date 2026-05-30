# <img src="https://cdn.jsdelivr.net/npm/lucide-static@latest/icons/clipboard-check.svg" width="28" height="28" alt="clipboard-check"> Kiro Testbrief

> A **Kiro Power** that auto-generates structured manual-test instructions from your Kiro specs.

[![Kiro Power](https://img.shields.io/badge/⚡_kiro-power-blueviolet)](https://kiro.dev)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](https://github.com/pragmion/kiro-testbrief/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/typescript-5.x-blue)](https://www.typescriptlang.org/)

---

**Specs already capture what your software should do. Testbrief turns them into the test instructions a manual tester actually needs.**

Kiro Testbrief is a **Kiro Power** (MCP server) that reads your `.kiro/specs/` files, applies EARS pattern detection to acceptance criteria, and produces a complete Markdown test document with categorized, prioritized test cases.

* **Spec-driven.** Every test case traces back to a specific acceptance criterion.
* **EARS-aware.** Ubiquitous, event-driven, unwanted-behavior, state-driven, and optional-feature patterns each map to a sensible test category and priority.
* **Incremental.** After the first run, only changed criteria are regenerated. Stable test-case IDs are preserved.
* **Git-aware.** Detects changed files since the last commit and includes them as test context.
* **Bilingual.** German or English output, configurable per project.
* **Self-improving.** Tracks document usage and corrections via `@pragmion/kiro-learning`.

## Quick Start

```bash
# Install via the Kiro Powers panel — or:
git clone https://github.com/pragmion/kiro-testbrief.git
cd kiro-testbrief
npm install && npm run build && npm run bundle
```

In Kiro:

> "Generate the test document for the login feature."

Or just:

> "Generate the test document."

(Auto-detects the most recently modified spec.)

## What You Get

For each acceptance criterion in your spec, Testbrief produces a test case with:

- **Stable ID** in the form `TC-NNN`
- **Title** and **source criterion reference**
- **Category** (Functional, Error Handling, Boundary, Integration)
- **Priority** (High, Medium, Low) — derived from the EARS pattern
- **Preconditions**, **numbered steps**, and **expected result**

Cases are grouped by category and sorted by priority within each group.

## Tools

| Tool | What it does |
|------|--------------|
| `generate_test_document` | Generate or incrementally update the test document for a feature |
| `list_features` | List all features under `.kiro/specs/` with their state |
| `configure` | Show, validate, or initialize the Testbrief configuration |

See [`POWER.md`](./POWER.md) for parameters, examples, and full output schemas.

## Configuration

Defaults work out of the box. To customize, run:

> "Configure kiro-testbrief — initialize a default config."

This writes `.test-documentation/config.yaml`:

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

## Hooks

Wire Testbrief into your workflow via Kiro hooks — for example to regenerate
the test document after each completed spec task, or whenever a spec file is
saved. See [`steering/hook-setup.md`](./steering/hook-setup.md) for ready-to-paste
hook configurations.

## Distribution

Generated test documents can be published automatically to the systems testers
actually use — Jira issues, Confluence pages, Slack notifications, email, generic
webhooks, or any custom adapter package. Configure them in
`.test-documentation/config.yaml`:

```yaml
distributions:
  enabled: true
  globalDryRun: false
  distributions:
    - type: confluence
      options:
        baseUrl: "${CONFLUENCE_BASE_URL}"
        auth:
          kind: basic
          email: "${CONFLUENCE_EMAIL}"
          apiToken: "${CONFLUENCE_TOKEN}"
        spaceKey: "${CONFLUENCE_SPACE}"

    - type: jira
      options:
        baseUrl: "${JIRA_BASE_URL}"
        auth:
          kind: basic
          email: "${JIRA_EMAIL}"
          apiToken: "${JIRA_TOKEN}"
        projectKey: "${JIRA_PROJECT_KEY}"

    - type: slack
      policy: { onlyChanged: true }
      options:
        webhookUrl: "${SLACK_WEBHOOK_URL}"
```

**Built-in adapters:** `jira`, `confluence`, `webhook`, `email`, `slack`, `file`.

**Credentials** are referenced via `${ENV_VAR}` or `${secrets.path.to.value}`
from a gitignored `.test-documentation/secrets.yaml`. Literal credential values
in `config.yaml` are flagged as warnings.

**External adapters** can be loaded from npm packages or local plugin paths via
`source: { kind: 'npm', package: '@scope/pkg' }` — useful for organization-internal
distributors that should not live in the public repo.

See [`POWER.md`](./POWER.md#distribution) for the full distribution spec.

## Steering Files

Two guides walk you through common workflows:

- `steering/getting-started.md` — first-time setup and configuration
- `steering/hook-setup.md` — automating regeneration with Kiro hooks

## Development

```bash
npm install        # Install dependencies
npm run build      # Compile TypeScript
npm run bundle     # Bundle the MCP server (dist/server.cjs)
npm test           # Run all tests (unit + property + integration)
npm start          # Start the MCP server over stdio
```

## License

MIT — Bruno Waßerer (pragmion)
