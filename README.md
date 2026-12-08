# sidelineos-pdfme-catalog

Offizieller Grundstamm-Katalog an PDF-Templates (`pdfme` `6.2.8`) für das SidelineOS-Plugin **[sidelineos-pdfme](https://github.com/moritztw/sidelineos-pdfme)**.

## Struktur

```text
├── .github/workflows/validate.yml  # Automatische Schema- & SHA-256-Prüfung bei jedem Push/PR
├── AI_HANDSHAKE.md                 # Verbindliche Gestaltungs- & Vertragsregeln
├── catalog.json                    # Katalog-Index (schemaVersion: 1)
├── scripts/
│   ├── validate-catalog.mjs        # Zero-Dependency-Prüfskript (--update-hashes)
│   └── validate-catalog.test.mjs   # Automatisierte Validierungs- & PDF-Render-Tests
└── templates/
    ├── roster-default/             # Team-Kaderliste (A4 Hochformat, roster)
    ├── gameday-sheet/              # Spieltags-Checkliste (A4 Hochformat, gameday)
    ├── playbook-page/              # Playbook-Einzelseite (A4 Hochformat, playbook)
    ├── attendance-sheet/           # Trainings-Anwesenheitsliste (A4 Hochformat, attendance)
    ├── club-notice/                # Vereinsmitteilung & Aushang (A4 Hochformat, general)
    └── depth-chart/                # Depth Chart (A4 Querformat 297×210, roster)
```

## Neues Template pflegen

1. Ordner `templates/<template-id>/` mit `template.json` und `sample-data.json` anlegen (Regeln siehe `AI_HANDSHAKE.md`).
2. Eintrag in `catalog.json` ergänzen (`id`, `version`, `category`, `domain`, `pdfmeVersion: "6.2.8"`, `minPluginVersion: "0.1.0"`, `placeholders`, `templatePath`, `sampleDataPath`).
3. Hashes aktualisieren und Katalog prüfen (Pflicht vor jedem Commit):

```bash
node scripts/validate-catalog.mjs --update-hashes && node scripts/validate-catalog.mjs
```

4. Optional lokale Test-Suite ausführen (inkl. echtem `pdfme 6.2.8` PDF-Rendering):

```bash
node --test scripts/validate-catalog.test.mjs
```

## Einbindung in SidelineOS

Standard-Katalog-URL im System-Admin (`/admin/system/pdfme-catalog`):
`https://raw.githubusercontent.com/moritztw/sidelineos-pdfme-catalog/main/catalog.json`
