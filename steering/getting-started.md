---
inclusion: manual
---

# Workflow: Erste Testdokument-Generierung

Diese Anleitung führt durch die erste Generierung eines Testdokuments mit Kiro Testbrief. Am Ende hast du eine Markdown-Datei mit kategorisierten, priorisierten Testfällen, die direkt für manuelle Tester nutzbar ist.

## Voraussetzungen

- Kiro Testbrief ist als Power installiert
- Dein Projekt enthält mindestens einen Spec unter `.kiro/specs/<feature>/` mit `requirements.md`

## Schritt 1: Optional — Konfiguration anlegen

Wenn du Defaults überschreiben möchtest (Sprache, Ausgabeverzeichnis, Detailgrad), lass eine Konfigurations-Datei erstellen:

```
configure mit:
  action: "init"
```

Die Datei wird unter `.test-documentation/config.yaml` angelegt. Defaults sind:

- `outputDir: .test-documentation/output/`
- `language: de`
- `detailLevel: mittel`
- alle Sections aktiv

Wenn dir die Defaults reichen, überspring diesen Schritt.

## Schritt 2: Optional — Custom Template

Möchtest du eine eigene Markdown-Struktur, lege ein Template unter `.test-documentation/template.md` ab. Verfügbare Platzhalter:

- `{{feature_name}}`, `{{date}}`
- `{{overview}}`, `{{preconditions}}`, `{{test_cases}}`, `{{test_data}}`

Unbekannte Platzhalter werden zu leeren Zeichenketten und in den Warnings gemeldet.

## Schritt 3: Verfügbare Features anzeigen

```
list_features
```

Du bekommst eine Liste aller Specs unter `.kiro/specs/` mit:

- Vorhandenen Dateien (requirements/design/tasks)
- Letztem Änderungsdatum
- Ob bereits ein Testdokument existiert

## Schritt 4: Testdokument generieren

Für ein konkretes Feature:

```
generate_test_document mit:
  feature: "<feature-name>"
```

Oder ohne Parameter — dann wird der zuletzt geänderte Spec verwendet:

```
generate_test_document
```

Die Generierung läuft folgende Phasen durch:

1. Spec-Dateien lesen (requirements/design/tasks)
2. EARS-Patterns erkennen und Acceptance Criteria parsen
3. Git-Diff seit letztem Commit analysieren
4. Manifest mit vorherigen Hashes vergleichen
5. Testfälle ableiten, kategorisieren, priorisieren
6. Markdown via Template auflösen und schreiben
7. Manifest aktualisieren

## Schritt 5: Ergebnis prüfen

Das Dokument liegt unter `<outputDir>/<feature-name>-test-instructions.md`. Es enthält:

- **Header-Kommentar** mit Generierungszeitpunkt, Feature, Power-Version, Spec-Stand und Update-Typ
- **Übersicht** mit Feature-Beschreibung und referenzierten Requirements
- **Vorbedingungen** (dedupliziert über alle Testfälle)
- **Testfälle** gruppiert nach Kategorie (Funktional → Fehlerbehandlung → Grenzwerte → Integration), innerhalb absteigend nach Priorität
- **Testdaten** (mit Referenzen auf Testfall-IDs)

## Schritt 6: Validierung

Öffne die generierte Datei und prüfe:

- Ist für jedes Acceptance Criterion mindestens ein Testfall enthalten?
- Stimmen die Prioritäten mit deiner Einschätzung überein?
- Sind IF/THEN-Patterns als Negativ-Testfälle in der Kategorie "Fehlerbehandlung" enthalten?
- Sind die Testschritte konkret genug für einen manuellen Tester?

Wenn nicht, hast du zwei Optionen:

1. **Spec präziser formulieren** und neu generieren (`force: true` falls keine strukturelle Änderung)
2. **Custom Template bauen** mit detaillierterem Aufbau

## Häufige Probleme

**"No spec files found"** — Der Feature-Name muss exakt einem Verzeichnis unter `.kiro/specs/` entsprechen. Tippfehler prüfen oder `list_features` aufrufen.

**Sehr generische Testfälle** — Die Acceptance Criteria sind wahrscheinlich zu kurz oder verwenden keine EARS-Patterns. Verwende explizit `WHEN … THEN …`, `IF … THEN …` oder `THE … SHALL …`.

**"No changes" obwohl du etwas geändert hast** — Whitespace-only-Änderungen werden ignoriert (Hashing normalisiert Whitespace). Nutze `force: true` um trotzdem neu zu generieren.

## Nächste Schritte

- Lies `hook-setup.md` für die automatische Generierung über Kiro Hooks
- Wenn das Self-Improvement-Feature aktiviert ist, lernt die Power über die Zeit aus deiner Nutzung
