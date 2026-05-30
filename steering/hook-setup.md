---
inclusion: manual
---

# Workflow: Automatische Testdokument-Generierung mit Hooks

Diese Anleitung zeigt, wie du Kiro Testbrief automatisch auslöst — entweder nach Abschluss einer Spec-Task oder beim Speichern einer Spec-Datei.

## Schritt 1: Hook-Datei anlegen

Hooks sind JSON-Dateien unter `.kiro/hooks/` in deinem Projekt mit der Endung `.kiro.hook`. Lege das Verzeichnis an, falls noch nicht vorhanden, und erstelle dort die folgenden Dateien.

### Auto-Generate nach abgeschlossener Task

Datei: `.kiro/hooks/auto-generate-on-task-complete.kiro.hook`

```json
{
  "version": "1.0.0",
  "enabled": true,
  "name": "Auto-Generate Test Document",
  "description": "After a spec task completes, regenerate or update the test document.",
  "when": {
    "type": "postTaskExecution"
  },
  "then": {
    "type": "askAgent",
    "prompt": "A spec task has just completed. Call the kiro-testbrief power's generate_test_document tool with no parameters so it auto-detects the most recently modified feature. If the result is 'no_changes', do nothing. Otherwise summarize the result (status, test case count, file path)."
  }
}
```

### Regenerate beim Speichern einer Spec-Datei

Datei: `.kiro/hooks/regenerate-on-spec-change.kiro.hook`

```json
{
  "version": "1.0.0",
  "enabled": true,
  "name": "Regenerate Test Document on Spec Change",
  "description": "When a spec file is saved, regenerate the corresponding test document.",
  "when": {
    "type": "fileEdited",
    "patterns": [".kiro/specs/**/*.md"]
  },
  "then": {
    "type": "askAgent",
    "prompt": "A spec file just changed. Determine the feature name from the file path (.kiro/specs/<feature>/...) and call the kiro-testbrief power's generate_test_document tool with that feature name."
  }
}
```

## Schritt 2: Hooks verifizieren

Nach dem Anlegen findest du beide Hooks in der Kiro IDE:

1. Öffne die **Agent Hooks** Ansicht im Kiro Sidebar
2. Beide Hooks sollten als **enabled** angezeigt werden

Falls Hooks nicht erscheinen: **Reload Window** über die Command Palette (`Cmd+Shift+P` → "Reload Window").

## Schritt 3: Hooks anpassen

Häufige Anpassungen:

**Hook für ein bestimmtes Feature einschränken**

Editiere den Prompt im Hook und gib explizit den Feature-Namen mit:

```json
"prompt": "Call kiro-testbrief's generate_test_document with feature='login-flow'."
```

**Force-Regenerierung erzwingen**

Ändere den Prompt so, dass `force: true` mitgegeben wird.

## Schritt 4: Eigene Hooks bauen

Du kannst Testbrief auch in andere Workflows einbinden. Beispiele:

**Vor jedem Commit**

```json
{
  "version": "1.0.0",
  "enabled": true,
  "name": "Pre-Commit Test Document Sync",
  "when": {
    "type": "userTriggered"
  },
  "then": {
    "type": "askAgent",
    "prompt": "Run kiro-testbrief's generate_test_document for all features with changed specs since the last commit."
  }
}
```

**Bei jeder Antwort des Agents**

```json
{
  "when": { "type": "agentStop" },
  "then": {
    "type": "askAgent",
    "prompt": "If the agent just modified files under .kiro/specs/, call generate_test_document for the affected feature."
  }
}
```

## Häufige Probleme

**Hook feuert, aber generiert nichts** — Der Agent muss tatsächlich `generate_test_document` aufrufen. Prüfe den Hook-Output: Wenn die Aufrufe fehlen, ist der Prompt zu unspezifisch.

**Endlosschleife** — Wenn der Hook auf `fileEdited` hört und Testbrief eine Datei in `.kiro/` schreibt, könnte das den Hook erneut triggern. Stelle sicher, dass `outputDir` außerhalb von `.kiro/` liegt (Default: `.test-documentation/output/`).

**Hook deaktiviert sich** — Kiro deaktiviert manchmal automatisch Hooks, wenn deren MCP-Server beim Aufruf crasht. Prüfe, ob der Power-Server läuft (Powers-Panel) und reaktiviere den Hook manuell.

## Verwandte Themen

- `getting-started.md` — Erste manuelle Generierung
- POWER.md — Vollständige Tool-Dokumentation
