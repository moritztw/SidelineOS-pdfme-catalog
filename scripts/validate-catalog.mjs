import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const DOMAIN_REGEX = /^[a-z0-9-]+$/;
const SEMVER_REGEX = /^\d+\.\d+\.\d+$/;
const SHA256_REGEX = /^[a-f0-9]{64}$/;
const ERWARTETE_PDFME_VERSION = '6.2.8';

export const KATEGORIEN = new Set(['roster', 'gameday', 'playbook', 'attendance', 'general']);
export const ERLAUBTE_SCHEMA_TYPEN = new Set([
  'text',
  'multiVariableText',
  'table',
  'checkbox',
  'line',
  'rectangle',
  'image',
  'date',
]);

const A4_FORMATE = [
  { width: 210, height: 297 },
  { width: 297, height: 210 },
];

export function pruefeRelativenPfad(rootDir, pfad, feldname) {
  if (typeof pfad !== 'string' || !pfad || pfad.startsWith('/') || pfad.includes('\\')) {
    throw new Error(`Ungültiger Pfad in ${feldname}: ${String(pfad)}`);
  }
  const voll = path.resolve(rootDir, pfad);
  if (!voll.startsWith(rootDir + path.sep)) {
    throw new Error(`Path-Traversal blockiert in ${feldname}: ${pfad}`);
  }
  return voll;
}

function pruefeJson2dStringArray(wert, kontext, erwarteteSpalten) {
  if (typeof wert !== 'string') {
    throw new Error(`${kontext} muss ein JSON-String eines 2D-String-Arrays sein.`);
  }
  let geparst;
  try {
    geparst = JSON.parse(wert);
  } catch {
    throw new Error(`${kontext} enthält ungültiges JSON.`);
  }
  if (!Array.isArray(geparst)) {
    throw new Error(`${kontext} muss ein 2D-Array sein.`);
  }
  for (const [zeilenIndex, zeile] of geparst.entries()) {
    if (!Array.isArray(zeile) || zeile.some((zelle) => typeof zelle !== 'string')) {
      throw new Error(`${kontext} Zeile ${zeilenIndex + 1} muss ausschließlich Strings enthalten.`);
    }
    if (typeof erwarteteSpalten === 'number' && zeile.length !== erwarteteSpalten) {
      throw new Error(
        `${kontext} Zeile ${zeilenIndex + 1} hat ${zeile.length} Spalten statt ${erwarteteSpalten}.`
      );
    }
  }
}

function pruefeJsonObjektString(wert, kontext, variablen = []) {
  if (typeof wert !== 'string') {
    throw new Error(`${kontext} muss ein JSON-String-Objekt sein.`);
  }
  let geparst;
  try {
    geparst = JSON.parse(wert);
  } catch {
    throw new Error(`${kontext} enthält ungültiges JSON.`);
  }
  if (!geparst || typeof geparst !== 'object' || Array.isArray(geparst)) {
    throw new Error(`${kontext} muss ein JSON-Objekt repräsentieren.`);
  }
  for (const variable of variablen) {
    if (!(variable in geparst) || typeof geparst[variable] !== 'string') {
      throw new Error(`${kontext} fehlt die String-Variable "${variable}".`);
    }
  }
}

function rechteckeUeberlappen(a, b) {
  const toleranz = 0.05;
  return (
    a.x < b.x + b.width - toleranz &&
    a.x + a.width > b.x + toleranz &&
    a.y < b.y + b.height - toleranz &&
    a.y + a.height > b.y + toleranz
  );
}

export function pruefeTemplateStruktur(templateJson, eintrag) {
  const kontext = `${eintrag.id} (${eintrag.templatePath})`;

  if (templateJson.pdfmeVersion !== ERWARTETE_PDFME_VERSION) {
    throw new Error(`${kontext}: pdfmeVersion muss "${ERWARTETE_PDFME_VERSION}" sein.`);
  }

  const basePdf = templateJson.basePdf;
  if (!basePdf || typeof basePdf !== 'object' || Array.isArray(basePdf)) {
    throw new Error(`${kontext}: basePdf muss ein BlankPdf-Objekt in mm sein.`);
  }

  const gueltigesA4 = A4_FORMATE.some(
    (format) => format.width === basePdf.width && format.height === basePdf.height
  );
  if (!gueltigesA4) {
    throw new Error(
      `${kontext}: basePdf muss A4 Hochformat (210x297) oder Querformat (297x210) sein.`
    );
  }

  if (
    !Array.isArray(basePdf.padding) ||
    basePdf.padding.length !== 4 ||
    basePdf.padding.some((wert) => typeof wert !== 'number' || wert < 0)
  ) {
    throw new Error(`${kontext}: basePdf.padding muss aus 4 nicht-negativen Zahlen bestehen.`);
  }

  if (!Array.isArray(templateJson.schemas) || templateJson.schemas.length === 0) {
    throw new Error(`${kontext}: schemas muss ein nicht-leeres Seiten-Array sein.`);
  }

  const [padTop, padRight, padBottom, padLeft] = basePdf.padding;
  const maxX = basePdf.width - padRight;
  const maxY = basePdf.height - padBottom;

  const feldMap = new Map();

  for (const [seitenIndex, seite] of templateJson.schemas.entries()) {
    if (!Array.isArray(seite)) {
      throw new Error(`${kontext}: Seite ${seitenIndex + 1} in schemas ist kein Array.`);
    }

    const pruefbareBoxen = [];

    for (const feld of seite) {
      if (!feld || typeof feld !== 'object' || typeof feld.name !== 'string' || !feld.name) {
        throw new Error(`${kontext}: Jedes Schema-Feld benötigt einen nicht-leeren Namen.`);
      }
      if (feldMap.has(feld.name)) {
        throw new Error(`${kontext}: Doppelter Feldname "${feld.name}".`);
      }
      if (!ERLAUBTE_SCHEMA_TYPEN.has(feld.type)) {
        throw new Error(
          `${kontext}: Nicht registrierter Schema-Typ "${feld.type}" bei Feld "${feld.name}".`
        );
      }

      const x = feld.position?.x;
      const y = feld.position?.y;
      const width = feld.width;
      const height = feld.height;

      if (
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        typeof width !== 'number' ||
        typeof height !== 'number' ||
        width <= 0 ||
        height <= 0
      ) {
        throw new Error(`${kontext}: Ungültige Geometrie bei Feld "${feld.name}".`);
      }

      if (x < padLeft - 0.05 || y < padTop - 0.05 || x + width > maxX + 0.05 || y + height > maxY + 0.05) {
        throw new Error(
          `${kontext}: Feld "${feld.name}" überschreitet den druckbaren A4-Seitenbereich.`
        );
      }

      if ((feld.type === 'line' || feld.type === 'rectangle') && feld.readOnly !== true) {
        throw new Error(
          `${kontext}: Strukturelement "${feld.name}" (${feld.type}) muss readOnly: true setzen.`
        );
      }

      if (feld.type === 'table') {
        if (feld.showHead !== true || feld.repeatHead !== true) {
          throw new Error(`${kontext}: Tabelle "${feld.name}" benötigt showHead: true und repeatHead: true.`);
        }
        if (!Array.isArray(feld.head) || feld.head.length === 0) {
          throw new Error(`${kontext}: Tabelle "${feld.name}" benötigt ein nicht-leeres head-Array.`);
        }
        if (
          !Array.isArray(feld.headWidthPercentages) ||
          feld.headWidthPercentages.length !== feld.head.length
        ) {
          throw new Error(
            `${kontext}: Tabelle "${feld.name}" headWidthPercentages muss zu head passen.`
          );
        }
        const summe = feld.headWidthPercentages.reduce((acc, n) => acc + Number(n), 0);
        if (Math.abs(summe - 100) > 1e-6) {
          throw new Error(
            `${kontext}: Tabelle "${feld.name}" headWidthPercentages-Summe ist ${summe} statt 100.`
          );
        }
        pruefeJson2dStringArray(
          feld.content,
          `${kontext} Feld "${feld.name}".content`,
          feld.head.length
        );
      }

      if (feld.type === 'multiVariableText') {
        if (!Array.isArray(feld.variables) || feld.variables.length === 0) {
          throw new Error(`${kontext}: multiVariableText "${feld.name}" benötigt variables.`);
        }
        pruefeJsonObjektString(
          feld.content,
          `${kontext} Feld "${feld.name}".content`,
          feld.variables
        );
      }

      if (feld.type === 'checkbox' && feld.content !== 'true' && feld.content !== 'false') {
        throw new Error(`${kontext}: Checkbox "${feld.name}" muss content "true" oder "false" haben.`);
      }

      // Rechteck-Rahmen mit readOnly: true dienen gezielt als Container um Innenfelder.
      if (feld.type !== 'rectangle') {
        const box = { name: feld.name, x, y, width, height };
        for (const vorhanden of pruefbareBoxen) {
          if (rechteckeUeberlappen(box, vorhanden)) {
            throw new Error(
              `${kontext}: Felder "${vorhanden.name}" und "${box.name}" überlappen sich.`
            );
          }
        }
        pruefbareBoxen.push(box);
      }

      feldMap.set(feld.name, feld);
    }
  }

  return feldMap;
}

export function pruefeSampleDaten(sampleJson, eintrag, feldMap) {
  if (!Array.isArray(sampleJson) || sampleJson.length === 0) {
    throw new Error(`sample-data.json für ${eintrag.id} muss ein nicht-leeres Array sein.`);
  }

  for (const [index, datensatz] of sampleJson.entries()) {
    if (!datensatz || typeof datensatz !== 'object' || Array.isArray(datensatz)) {
      throw new Error(`sample-data.json[${index}] für ${eintrag.id} muss ein Objekt sein.`);
    }

    for (const platzhalter of eintrag.placeholders) {
      const wert = datensatz[platzhalter];
      const feld = feldMap.get(platzhalter);
      const kontext = `${eintrag.id} sample-data[${index}].${platzhalter}`;

      if (typeof wert !== 'string' || wert.trim().length === 0) {
        throw new Error(`${kontext} fehlt oder ist kein nicht-leerer String.`);
      }

      if (feld.type === 'table') {
        pruefeJson2dStringArray(wert, kontext, feld.head.length);
      } else if (feld.type === 'multiVariableText') {
        pruefeJsonObjektString(wert, kontext, feld.variables);
      } else if (feld.type === 'checkbox' && wert !== 'true' && wert !== 'false') {
        throw new Error(`${kontext} muss "true" oder "false" sein.`);
      }
    }
  }
}

export async function validateCatalog(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? path.resolve(import.meta.dirname, '..'));
  const updateHashes = Boolean(options.updateHashes);
  const catalogPath = path.join(rootDir, 'catalog.json');

  const raw = await fs.readFile(catalogPath, 'utf8');
  const catalog = JSON.parse(raw);

  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.templates)) {
    throw new Error('catalog.json benötigt schemaVersion=1 und ein templates-Array.');
  }

  const ids = new Set();
  let geaendert = false;

  for (const eintrag of catalog.templates) {
    if (!SLUG_REGEX.test(eintrag.id)) {
      throw new Error(`Ungültige Template-ID: ${eintrag.id}`);
    }
    if (ids.has(eintrag.id)) {
      throw new Error(`Doppelte Template-ID: ${eintrag.id}`);
    }
    ids.add(eintrag.id);

    for (const pflichtFeld of ['name', 'descriptionDe', 'descriptionEn', 'author']) {
      if (typeof eintrag[pflichtFeld] !== 'string' || eintrag[pflichtFeld].trim().length === 0) {
        throw new Error(`Pflichtfeld "${pflichtFeld}" fehlt bei ${eintrag.id}.`);
      }
    }

    if (!SEMVER_REGEX.test(eintrag.version)) {
      throw new Error(`Ungültige Version bei ${eintrag.id}: ${eintrag.version}`);
    }
    if (!KATEGORIEN.has(eintrag.category)) {
      throw new Error(`Ungültige Kategorie bei ${eintrag.id}: ${eintrag.category}`);
    }
    if (!DOMAIN_REGEX.test(eintrag.domain ?? '')) {
      throw new Error(`Ungültige Domain bei ${eintrag.id}: ${eintrag.domain}`);
    }
    if (eintrag.pdfmeVersion !== ERWARTETE_PDFME_VERSION) {
      throw new Error(
        `Ungültige pdfmeVersion bei ${eintrag.id}: ${eintrag.pdfmeVersion} (erwartet ${ERWARTETE_PDFME_VERSION})`
      );
    }
    if (!SEMVER_REGEX.test(eintrag.minPluginVersion ?? '')) {
      throw new Error(`Ungültige minPluginVersion bei ${eintrag.id}: ${eintrag.minPluginVersion}`);
    }

    const templatePfad = pruefeRelativenPfad(rootDir, eintrag.templatePath, `${eintrag.id}.templatePath`);
    const templateBuf = await fs.readFile(templatePfad);
    const sha256 = crypto.createHash('sha256').update(templateBuf).digest('hex');

    if (updateHashes) {
      if (eintrag.sha256 !== sha256) {
        eintrag.sha256 = sha256;
        geaendert = true;
      }
    } else {
      if (!SHA256_REGEX.test(eintrag.sha256)) {
        throw new Error(`Ungültiges SHA-256-Format bei ${eintrag.id}`);
      }
      if (eintrag.sha256 !== sha256) {
        throw new Error(
          `SHA-256-Mismatch bei ${eintrag.id}: catalog.json=${eintrag.sha256}, tatsächlich=${sha256}`
        );
      }
    }

    const templateJson = JSON.parse(templateBuf.toString('utf8'));
    const feldMap = pruefeTemplateStruktur(templateJson, eintrag);

    if (!Array.isArray(eintrag.placeholders)) {
      throw new Error(`placeholders fehlt bei ${eintrag.id}.`);
    }

    const platzhalterSet = new Set(eintrag.placeholders);
    for (const platzhalter of platzhalterSet) {
      const feld = feldMap.get(platzhalter);
      if (!feld) {
        throw new Error(
          `Platzhalter "${platzhalter}" in ${eintrag.id} fehlt in ${eintrag.templatePath}`
        );
      }
      if (feld.readOnly === true) {
        throw new Error(
          `Platzhalter "${platzhalter}" in ${eintrag.id} ist readOnly: true und gehört nicht in placeholders.`
        );
      }
    }

    for (const [feldName, feld] of feldMap.entries()) {
      if (feld.readOnly !== true && !platzhalterSet.has(feldName)) {
        throw new Error(
          `Dynamisches Feld "${feldName}" aus ${eintrag.templatePath} fehlt in catalog.json -> placeholders.`
        );
      }
    }

    const samplePfad = pruefeRelativenPfad(rootDir, eintrag.sampleDataPath, `${eintrag.id}.sampleDataPath`);
    const sampleJson = JSON.parse(await fs.readFile(samplePfad, 'utf8'));
    pruefeSampleDaten(sampleJson, eintrag, feldMap);
  }

  if (updateHashes && geaendert) {
    await fs.writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  }

  return {
    templateCount: catalog.templates.length,
    hashesUpdated: geaendert,
  };
}

async function runCli() {
  const updateHashes = process.argv.includes('--update-hashes');
  const ergebnis = await validateCatalog({ updateHashes });
  if (ergebnis.hashesUpdated) {
    console.log('catalog.json SHA-256-Hashes aktualisiert.');
  }
  console.log(`Katalog valide: ${ergebnis.templateCount} Templates geprüft.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('Katalog-Validierung fehlgeschlagen:', err.message);
    process.exitCode = 1;
  });
}
