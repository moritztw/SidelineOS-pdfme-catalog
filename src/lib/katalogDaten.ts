import type { Template } from '@pdfme/common';
import { generate } from '@pdfme/generator';
import {
  checkbox,
  date,
  image,
  line,
  multiVariableText,
  rectangle,
  table,
  text,
} from '@pdfme/schemas';
import rawCatalog from '../../catalog.json';
import type {
  GeladeneVorlage,
  KatalogIndex,
  KatalogKategorie,
  PdfmeTemplateDefinition,
  SampleDatensatz,
} from '../types/katalog';

const templateModuleMap = import.meta.glob<PdfmeTemplateDefinition>(
  '../../templates/*/template.json',
  { eager: true, import: 'default' }
);

const sampleModuleMap = import.meta.glob<SampleDatensatz[]>(
  '../../templates/*/sample-data.json',
  { eager: true, import: 'default' }
);

export const KATEGORIE_LABELS: Record<KatalogKategorie | 'alle', string> = {
  alle: 'Alle',
  roster: 'Kader',
  gameday: 'Spieltag',
  playbook: 'Playbook',
  attendance: 'Anwesenheit',
  general: 'Allgemein',
};

export const PDFME_PLUGINS = {
  text,
  multiVariableText,
  table,
  checkbox,
  line,
  rectangle,
  image,
  date,
};

export const KATALOG_INDEX = rawCatalog as KatalogIndex;

export function ladeAlleVorlagen(): GeladeneVorlage[] {
  return KATALOG_INDEX.templates.map((eintrag) => {
    const templateKey = `../../${eintrag.templatePath}`;
    const sampleKey = `../../${eintrag.sampleDataPath}`;
    const template = templateModuleMap[templateKey];
    const sampleData = sampleModuleMap[sampleKey];

    if (!template || !sampleData) {
      throw new Error(`Vorlagendateien für "${eintrag.id}" konnten nicht geladen werden.`);
    }

    return {
      eintrag,
      template,
      sampleData,
    };
  });
}

export function formatBezeichnung(template: PdfmeTemplateDefinition): string {
  const { width, height } = template.basePdf;
  if (width === 210 && height === 297) {
    return 'A4 Hochformat (210 × 297 mm)';
  }
  if (width === 297 && height === 210) {
    return 'A4 Querformat (297 × 210 mm)';
  }
  return `${width} × ${height} mm`;
}

export function kurzFormat(template: PdfmeTemplateDefinition): string {
  const { width, height } = template.basePdf;
  return width > height ? 'A4 Quer' : 'A4 Hoch';
}

export async function generierePdfBytes(
  template: PdfmeTemplateDefinition,
  datensatz: SampleDatensatz
): Promise<Uint8Array> {
  return generate({
    template: template as unknown as Template,
    inputs: [datensatz],
    plugins: PDFME_PLUGINS,
  });
}

export interface PruefZusammenfassung {
  id: string;
  gueltig: boolean;
  hinweise: string[];
  feldAnzahl: number;
  dynamischeFelder: number;
  tabellenOk: boolean;
}

export function pruefeVorlageLokal(vorlage: GeladeneVorlage): PruefZusammenfassung {
  const hinweise: string[] = [];
  const felder = vorlage.template.schemas.flat();
  const dynamische = felder.filter((f) => f.readOnly !== true);
  let tabellenOk = true;

  if (vorlage.eintrag.pdfmeVersion !== '6.2.8' || vorlage.template.pdfmeVersion !== '6.2.8') {
    hinweise.push('pdfmeVersion weicht von 6.2.8 ab.');
  }

  for (const feld of felder) {
    if (feld.type === 'table') {
      const summe = (feld.headWidthPercentages ?? []).reduce((a, b) => a + b, 0);
      if (Math.abs(summe - 100) > 1e-6) {
        tabellenOk = false;
        hinweise.push(`Tabelle ${feld.name}: Spaltensumme ${summe}% statt 100%.`);
      }
    }
  }

  const feldNamen = new Set(dynamische.map((f) => f.name));
  for (const p of vorlage.eintrag.placeholders) {
    if (!feldNamen.has(p)) {
      hinweise.push(`Platzhalter "${p}" fehlt als dynamisches Feld.`);
    }
  }

  return {
    id: vorlage.eintrag.id,
    gueltig: hinweise.length === 0,
    hinweise,
    feldAnzahl: felder.length,
    dynamischeFelder: dynamische.length,
    tabellenOk,
  };
}
