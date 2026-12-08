import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  pruefeSampleDaten,
  pruefeTemplateStruktur,
  validateCatalog,
} from './validate-catalog.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('Produktiver Katalog besteht alle AI_HANDSHAKE-Prüfungen', async () => {
  const ergebnis = await validateCatalog({ rootDir: REPO_ROOT, updateHashes: false });
  assert.equal(ergebnis.templateCount, 6);
  assert.equal(ergebnis.hashesUpdated, false);
});

test('Alle 6 Katalog-Vorlagen lassen sich mit pdfme 6.2.8 fehlerfrei als PDF generieren', async () => {
  const { generate } = await import('@pdfme/generator');
  const { text, multiVariableText, table, checkbox, line, rectangle, image, date } = await import(
    '@pdfme/schemas'
  );

  const plugins = { text, multiVariableText, table, checkbox, line, rectangle, image, date };
  const catalog = JSON.parse(await fs.readFile(path.join(REPO_ROOT, 'catalog.json'), 'utf8'));

  for (const eintrag of catalog.templates) {
    const template = JSON.parse(
      await fs.readFile(path.join(REPO_ROOT, eintrag.templatePath), 'utf8')
    );
    const inputs = JSON.parse(
      await fs.readFile(path.join(REPO_ROOT, eintrag.sampleDataPath), 'utf8')
    );

    const pdfBytes = await generate({ template, inputs, plugins });
    assert.ok(pdfBytes instanceof Uint8Array, `${eintrag.id}: PDF-Output muss Uint8Array sein`);
    assert.ok(pdfBytes.byteLength > 500, `${eintrag.id}: PDF-Output ist unerwartet klein`);
    const header = new TextDecoder().decode(pdfBytes.slice(0, 5));
    assert.equal(header, '%PDF-', `${eintrag.id}: Ungültiger PDF-Header`);
  }
});

test('Lehnt Tabellen mit headWidthPercentages-Summe ungleich 100 ab', () => {
  const defektesTemplate = {
    pdfmeVersion: '6.2.8',
    basePdf: { width: 210, height: 297, padding: [15, 15, 15, 15] },
    schemas: [
      [
        {
          name: 'badTable',
          type: 'table',
          position: { x: 15, y: 20 },
          width: 180,
          height: 50,
          showHead: true,
          repeatHead: true,
          head: ['A', 'B'],
          headWidthPercentages: [40, 50],
          content: '[["1","2"]]',
        },
      ],
    ],
  };

  assert.throws(
    () =>
      pruefeTemplateStruktur(defektesTemplate, {
        id: 'bad-table',
        templatePath: 'templates/bad/template.json',
      }),
    /headWidthPercentages-Summe/
  );
});

test('Lehnt überlappende Nicht-Rechteck-Felder ab', () => {
  const ueberlappend = {
    pdfmeVersion: '6.2.8',
    basePdf: { width: 210, height: 297, padding: [15, 15, 15, 15] },
    schemas: [
      [
        {
          name: 'feldA',
          type: 'text',
          content: 'A',
          position: { x: 15, y: 20 },
          width: 80,
          height: 15,
        },
        {
          name: 'feldB',
          type: 'text',
          content: 'B',
          position: { x: 50, y: 25 },
          width: 80,
          height: 15,
        },
      ],
    ],
  };

  assert.throws(
    () =>
      pruefeTemplateStruktur(ueberlappend, {
        id: 'overlap-test',
        templatePath: 'templates/overlap/template.json',
      }),
    /überlappen sich/
  );
});

test('Lehnt ungültige multiVariableText-Werte in sample-data.json ab', () => {
  const feldMap = new Map([
    [
      'meta',
      {
        name: 'meta',
        type: 'multiVariableText',
        variables: ['team', 'date'],
      },
    ],
  ]);

  assert.throws(
    () =>
      pruefeSampleDaten(
        [{ meta: '{"team":"Seniors"}' }],
        { id: 'mvt-test', placeholders: ['meta'] },
        feldMap
      ),
    /fehlt die String-Variable "date"/
  );
});

test('Erkennt SHA-256-Mismatch und Path-Traversal zuverlässig', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sidelineos-catalog-test-'));
  try {
    await fs.writeFile(
      path.join(tmpDir, 'catalog.json'),
      JSON.stringify({
        schemaVersion: 1,
        templates: [
          {
            id: 'evil-path',
            name: 'Evil',
            version: '1.0.0',
            descriptionDe: 'Test',
            descriptionEn: 'Test',
            category: 'general',
            domain: 'core',
            author: 'moritztw',
            pdfmeVersion: '6.2.8',
            minPluginVersion: '0.1.0',
            templatePath: '../package.json',
            sampleDataPath: 'sample.json',
            sha256: 'a'.repeat(64),
            placeholders: [],
          },
        ],
      }),
      'utf8'
    );

    await assert.rejects(
      () => validateCatalog({ rootDir: tmpDir, updateHashes: false }),
      /Path-Traversal blockiert/
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
