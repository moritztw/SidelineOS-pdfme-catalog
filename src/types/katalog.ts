export type KatalogKategorie = 'roster' | 'gameday' | 'playbook' | 'attendance' | 'general';

export type ErlaubterSchemaTyp =
  | 'text'
  | 'multiVariableText'
  | 'table'
  | 'checkbox'
  | 'line'
  | 'rectangle'
  | 'image'
  | 'date';

export interface KatalogEintrag {
  id: string;
  name: string;
  version: string;
  descriptionDe: string;
  descriptionEn: string;
  category: KatalogKategorie;
  domain: string;
  author: string;
  pdfmeVersion: string;
  minPluginVersion: string;
  templatePath: string;
  sampleDataPath: string;
  sha256: string;
  placeholders: string[];
}

export interface KatalogIndex {
  schemaVersion: number;
  generatedAt: string;
  templates: KatalogEintrag[];
}

export interface BlankPdfDefinition {
  width: number;
  height: number;
  padding: [number, number, number, number];
}

export interface PdfmeSchemaFeld {
  name: string;
  type: ErlaubterSchemaTyp;
  position: { x: number; y: number };
  width: number;
  height: number;
  content?: string;
  readOnly?: boolean;
  fontSize?: number;
  fontColor?: string;
  alignment?: 'left' | 'center' | 'right';
  color?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  lineHeight?: number;
  text?: string;
  variables?: string[];
  format?: string;
  showHead?: boolean;
  repeatHead?: boolean;
  head?: string[];
  headWidthPercentages?: number[];
  [key: string]: unknown;
}

export interface PdfmeTemplateDefinition {
  basePdf: BlankPdfDefinition;
  pdfmeVersion: string;
  schemas: PdfmeSchemaFeld[][];
}

export type SampleDatensatz = Record<string, string>;

export interface GeladeneVorlage {
  eintrag: KatalogEintrag;
  template: PdfmeTemplateDefinition;
  sampleData: SampleDatensatz[];
}
