---
inclusion: manual
---

# Workflow: Distribution einrichten

Diese Anleitung führt durch das Veröffentlichen generierter Testdokumente in externe Systeme — Jira, Confluence, Slack, Email, Webhook oder eigene Adapter.

## Schritt 1: Distribution-Block in der Konfiguration anlegen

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
```

## Schritt 2: Credentials sicher hinterlegen

Es gibt zwei Wege:

**Option A: Environment-Variablen** (empfohlen für CI):

```bash
export CONFLUENCE_TOKEN=...
```

**Option B: Lokale `secrets.yaml`** (gitignored):

```yaml
# .test-documentation/secrets.yaml
secrets:
  confluence:
    token: "real-token-value"
```

Dann referenzieren mit `"${secrets.confluence.token}"`.

**Wichtig:** Beide Wege sind gleichwertig — die Power lehnt **literale** Credentials in `config.yaml` ab. Jeder Wert muss als `${...}`-Referenz angegeben werden.

## Schritt 3: Trockenlauf

Bevor du gegen Produktivsysteme schreibst, prüfe die Konfiguration:

```yaml
distributions:
  enabled: true
  globalDryRun: true   # ← alle Distributors loggen nur, schreiben nichts
  distributions:
    - ...
```

Oder pro Distributor:

```yaml
distributions:
  - type: jira
    policy: { dryRun: true }
    options: ...
```

Im Output siehst du `status: dry-run` und detaillierte Log-Einträge zu den Operationen, die ausgeführt worden wären.

## Schritt 4: Stable Mapping prüfen

Nach dem ersten echten Lauf landet ein Eintrag in `.test-documentation/manifest.json` mit den konkreten Target-IDs (z.B. `pageId: "12345"` für Confluence, `issueKey: "QA-42"` pro Test-Case für Jira). Beim nächsten Re-Run werden diese IDs verwendet — keine Duplikate.

Wenn du ein Target manuell löschst (Page in Confluence weg, Issue in Jira gelöscht), erkennt der Adapter beim nächsten Lauf, dass die ID ungültig ist, und legt automatisch ein neues Target an.

## Schritt 5: Pro-Distributor-Policy

Steuere fein, wann ein Distributor läuft:

| Policy            | Verhalten                                              |
|-------------------|--------------------------------------------------------|
| `enabled: false`  | Distributor wird komplett übersprungen                 |
| `onlyChanged`     | Skip beim allerersten Lauf (kein Baseline vorhanden)   |
| `onUpdateOnly`    | Skip bei vollständigen Neugenerierungen                |
| `dryRun`          | Pro-Distributor-Trockenlauf                            |

Beispiel: Slack soll nur bei Änderungen feuern (nicht bei jedem manuellen Re-Run):

```yaml
- type: slack
  policy: { onlyChanged: true }
  options: ...
```

## Schritt 6: Eigene Adapter (optional)

Für interne Systeme, die nicht in der öffentlichen Power leben sollen, schreibst du ein eigenes npm-Paket oder einen lokalen Plugin-Pfad. Das Adapter-Modul implementiert `TestbriefDistributor` aus `kiro-testbrief`:

```typescript
import { z } from 'zod';
import type {
  TestbriefDistributor,
  DistributionContext,
  DistributionResult,
} from 'kiro-testbrief';

const Options = z.object({
  endpoint: z.string().url(),
  apiKey: z.string(),
}).strict();

export default class MyAdapter implements TestbriefDistributor {
  readonly type = 'my-tool';
  readonly optionsSchema = Options;
  constructor(private readonly options: z.infer<typeof Options>) {}

  async distribute(ctx: DistributionContext): Promise<DistributionResult> {
    if (ctx.dryRun) {
      ctx.logger.info('would publish to ' + this.options.endpoint);
      return { type: this.type, name: this.type, status: 'dry-run', targets: [], attempts: 1 };
    }
    // dein Code
    return { type: this.type, name: this.type, status: 'ok', targets: [], attempts: 1 };
  }
}
```

Konfiguration:

```yaml
distributions:
  - type: my-tool
    source: { kind: npm, package: "@my-org/testbrief-mytool" }
    options:
      endpoint: "${MY_TOOL_ENDPOINT}"
      apiKey: "${MY_TOOL_TOKEN}"
```

## Häufige Probleme

**`status: failed` mit `error.code: 'credential'`** — Eine `${...}`-Referenz konnte nicht aufgelöst werden. Prüfe Environment-Variablen oder den Pfad in `secrets.yaml`.

**`status: failed` mit `error.code: 'auth'`** — Authentifizierung gegen das Zielsystem fehlgeschlagen (401/403). Token prüfen.

**`status: failed` mit `error.code: 'invalid_options'`** — Die Adapter-Optionen verletzen das Zod-Schema. Die Fehlermeldung listet das problematische Feld.

**Confluence-Page wird neu erstellt statt aktualisiert** — Die `pageId` aus dem Manifest existiert remote nicht mehr (gelöscht oder umbenannt). Der Adapter legt automatisch eine neue Page an. Wenn du das nicht willst, restoriere die Page oder lösche den Eintrag aus `manifest.json`.

**Jira-Issues werden dupliziert** — Tritt nur auf, wenn `manifest.json` zwischen Läufen verloren geht (z.B. nicht versioniert oder gitignored). Lösung: `manifest.json` versionieren ODER alle vorherigen Issues per Hand archivieren bevor du erneut generierst.

## Verwandte Themen

- `getting-started.md` — Erste Generierung
- `hook-setup.md` — Hooks für automatische Auslösung
- POWER.md — Vollständige Adapter-Optionen und Public-API
