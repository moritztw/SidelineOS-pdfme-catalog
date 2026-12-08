import { Check, Copy, Download, Eye, Grid2x2, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BeispieldatenEditor } from './components/BeispieldatenEditor';
import { LayoutRasterVorschau } from './components/LayoutRasterVorschau';
import {
  formatBezeichnung,
  generierePdfBytes,
  KATALOG_INDEX,
  KATEGORIE_LABELS,
  kurzFormat,
  ladeAlleVorlagen,
  pruefeVorlageLokal,
} from './lib/katalogDaten';
import type { KatalogKategorie, SampleDatensatz } from './types/katalog';

type AnsichtTab = 'vorschau' | 'beispieldaten' | 'schema' | 'vertrag';
type VorschauModus = 'pdf' | 'raster';

const KATEGORIE_FILTER: Array<KatalogKategorie | 'alle'> = [
  'alle',
  'roster',
  'gameday',
  'playbook',
  'attendance',
  'general',
];

const NAV_PUNKTE: Array<{ id: AnsichtTab; label: string }> = [
  { id: 'vorschau', label: 'Vorschau' },
  { id: 'beispieldaten', label: 'Beispieldaten' },
  { id: 'schema', label: 'Schema' },
  { id: 'vertrag', label: 'Vertrag' },
];

const VALIDIERUNGS_BEFEHL =
  'node scripts/validate-catalog.mjs --update-hashes && node scripts/validate-catalog.mjs';
const RAW_KATALOG_URL =
  'https://raw.githubusercontent.com/moritztw/sidelineos-pdfme-catalog/main/catalog.json';

export default function App() {
  const vorlagen = useMemo(() => ladeAlleVorlagen(), []);
  const pruefBerichte = useMemo(() => vorlagen.map(pruefeVorlageLokal), [vorlagen]);

  const [aktiveAnsicht, setAktiveAnsicht] = useState<AnsichtTab>('vorschau');
  const [suchbegriff, setSuchbegriff] = useState('');
  const [kategorieFilter, setKategorieFilter] = useState<KatalogKategorie | 'alle'>('alle');
  const [gewaehlteId, setGewaehlteId] = useState<string>(vorlagen[0]?.eintrag.id ?? '');

  const [vorschauModus, setVorschauModus] = useState<VorschauModus>('pdf');
  const [zeigeFeldrahmen, setZeigeFeldrahmen] = useState(true);
  const [kopiertSchluessel, setKopiertSchluessel] = useState<string | null>(null);

  const [datenProVorlage, setDatenProVorlage] = useState<Record<string, SampleDatensatz>>(() => {
    const initial: Record<string, SampleDatensatz> = {};
    for (const v of vorlagen) {
      initial[v.eintrag.id] = { ...(v.sampleData[0] ?? {}) };
    }
    return initial;
  });

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfGroesseKb, setPdfGroesseKb] = useState<number | null>(null);
  const [pdfLaedt, setPdfLaedt] = useState(false);
  const [pdfFehler, setPdfFehler] = useState<string | null>(null);

  const gefilterteVorlagen = useMemo(() => {
    const query = suchbegriff.trim().toLowerCase();
    return vorlagen.filter(({ eintrag }) => {
      if (kategorieFilter !== 'alle' && eintrag.category !== kategorieFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        eintrag.name.toLowerCase().includes(query) ||
        eintrag.id.toLowerCase().includes(query) ||
        eintrag.descriptionDe.toLowerCase().includes(query)
      );
    });
  }, [vorlagen, suchbegriff, kategorieFilter]);

  const aktiveVorlage = useMemo(
    () => vorlagen.find((v) => v.eintrag.id === gewaehlteId) ?? vorlagen[0],
    [vorlagen, gewaehlteId]
  );

  const aktuellerDatensatz = useMemo(
    () =>
      aktiveVorlage
        ? (datenProVorlage[aktiveVorlage.eintrag.id] ?? aktiveVorlage.sampleData[0] ?? {})
        : {},
    [aktiveVorlage, datenProVorlage]
  );

  useEffect(() => {
    if (!aktiveVorlage) {
      return;
    }

    let abgebrochen = false;
    let erzeugteUrl: string | null = null;

    const timer = window.setTimeout(async () => {
      setPdfLaedt(true);
      setPdfFehler(null);
      try {
        const bytes = await generierePdfBytes(aktiveVorlage.template, aktuellerDatensatz);
        if (abgebrochen) {
          return;
        }
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        erzeugteUrl = URL.createObjectURL(blob);
        setPdfUrl((vorherige) => {
          if (vorherige) {
            URL.revokeObjectURL(vorherige);
          }
          return erzeugteUrl;
        });
        setPdfGroesseKb(Math.max(1, Math.round(bytes.byteLength / 1024)));
      } catch (err) {
        if (!abgebrochen) {
          setPdfFehler(
            err instanceof Error ? err.message : 'PDF konnte nicht generiert werden.'
          );
        }
      } finally {
        if (!abgebrochen) {
          setPdfLaedt(false);
        }
      }
    }, 180);

    return () => {
      abgebrochen = true;
      window.clearTimeout(timer);
    };
  }, [aktiveVorlage, aktuellerDatensatz]);

  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  const handleFeldAendern = (feldName: string, wert: string) => {
    if (!aktiveVorlage) {
      return;
    }
    const id = aktiveVorlage.eintrag.id;
    setDatenProVorlage((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {}),
        [feldName]: wert,
      },
    }));
  };

  const handleZuruecksetzen = () => {
    if (!aktiveVorlage) {
      return;
    }
    const id = aktiveVorlage.eintrag.id;
    setDatenProVorlage((prev) => ({
      ...prev,
      [id]: { ...(aktiveVorlage.sampleData[0] ?? {}) },
    }));
  };

  const handlePdfDownload = async () => {
    if (!aktiveVorlage) {
      return;
    }
    try {
      const bytes = await generierePdfBytes(aktiveVorlage.template, aktuellerDatensatz);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${aktiveVorlage.eintrag.id}-v${aktiveVorlage.eintrag.version}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setPdfFehler(err instanceof Error ? err.message : 'PDF-Export fehlgeschlagen.');
    }
  };

  const handleKopieren = async (schluessel: string, inhalt: string) => {
    try {
      await navigator.clipboard.writeText(inhalt);
      setKopiertSchluessel(schluessel);
      window.setTimeout(() => {
        setKopiertSchluessel((aktiv) => (aktiv === schluessel ? null : aktiv));
      }, 1800);
    } catch {
      setKopiertSchluessel(null);
    }
  };

  if (!aktiveVorlage) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-600">
        Keine Vorlagen in catalog.json gefunden.
      </div>
    );
  }

  const schemaFelder = aktiveVorlage.template.schemas[0] ?? [];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setAktiveAnsicht('vorschau');
          }}
          className="shrink-0 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap"
        >
          SidelineOS PDFme-Katalog
        </a>

        <nav
          aria-label="Hauptnavigation"
          className="flex items-center gap-6 overflow-x-auto text-sm font-medium text-slate-600"
        >
          {NAV_PUNKTE.map((punkt) => {
            const aktiv = aktiveAnsicht === punkt.id;
            return (
              <button
                key={punkt.id}
                type="button"
                onClick={() => setAktiveAnsicht(punkt.id)}
                className={`shrink-0 border-b-2 py-5 whitespace-nowrap transition-colors ${
                  aktiv
                    ? 'border-[#1e3a8a] text-slate-900'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {punkt.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={handlePdfDownload}
            disabled={pdfLaedt}
            className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[#1e3a8a] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#172e6e] disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            PDF herunterladen
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 border-b border-slate-200 bg-white lg:w-72 lg:border-r lg:border-b-0">
          <div className="border-b border-slate-200 p-4">
            <label className="relative block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={suchbegriff}
                onChange={(e) => setSuchbegriff(e.target.value)}
                placeholder="Vorlage suchen..."
                aria-label="Vorlage suchen"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1e3a8a] focus:bg-white focus:outline-none"
              />
            </label>

            <div className="mt-3 flex flex-wrap gap-1">
              {KATEGORIE_FILTER.map((kat) => {
                const aktiv = kategorieFilter === kat;
                return (
                  <button
                    key={kat}
                    type="button"
                    onClick={() => setKategorieFilter(kat)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      aktiv
                        ? 'bg-[#1e3a8a] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {KATEGORIE_LABELS[kat]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {gefilterteVorlagen.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                <p>Keine Vorlage entspricht dem aktuellen Filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSuchbegriff('');
                    setKategorieFilter('alle');
                  }}
                  className="mt-2 font-medium text-[#1e3a8a] hover:underline"
                >
                  Filter zurücksetzen
                </button>
              </div>
            ) : (
              gefilterteVorlagen.map(({ eintrag, template }) => {
                const ausgewaehlt = eintrag.id === aktiveVorlage.eintrag.id;
                return (
                  <button
                    key={eintrag.id}
                    type="button"
                    onClick={() => setGewaehlteId(eintrag.id)}
                    className={`block w-full px-4 py-3.5 text-left transition-colors ${
                      ausgewaehlt ? 'bg-slate-100/90' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`truncate text-sm font-semibold ${
                          ausgewaehlt ? 'text-[#1e3a8a]' : 'text-slate-900'
                        }`}
                      >
                        {eintrag.name}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                        v{eintrag.version}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {eintrag.descriptionDe}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>{KATEGORIE_LABELS[eintrag.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{kurzFormat(template)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{eintrag.placeholders.length} Felder</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-slate-200 bg-white px-6 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 text-balance">
                  {aktiveVorlage.eintrag.name}
                </h1>
                <p className="mt-1 max-w-3xl text-sm text-slate-600">
                  {aktiveVorlage.eintrag.descriptionDe}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-slate-500 tabular-nums">
                  <span>{aktiveVorlage.eintrag.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>v{aktiveVorlage.eintrag.version}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBezeichnung(aktiveVorlage.template)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Domain: {aktiveVorlage.eintrag.domain}</span>
                  <span aria-hidden="true">·</span>
                  <span>SHA-256: {aktiveVorlage.eintrag.sha256.slice(0, 12)}</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleKopieren(
                      'template-json',
                      JSON.stringify(aktiveVorlage.template, null, 2)
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  {kopiertSchluessel === 'template-json' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {kopiertSchluessel === 'template-json'
                    ? 'template.json kopiert'
                    : 'template.json kopieren'}
                </button>
              </div>
            </div>
          </div>

          {aktiveAnsicht === 'vorschau' && (
            <div className="grid flex-1 grid-cols-1 xl:grid-cols-12">
              <section className="flex min-h-[680px] flex-col border-b border-slate-200 xl:col-span-8 xl:border-r xl:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
                  <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setVorschauModus('pdf')}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        vorschauModus === 'pdf'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      PDF-Ansicht (pdfme 6.2.8)
                    </button>
                    <button
                      type="button"
                      onClick={() => setVorschauModus('raster')}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        vorschauModus === 'raster'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Layout-Raster (mm)
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    {vorschauModus === 'raster' && (
                      <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-slate-700">
                        <input
                          type="checkbox"
                          checked={zeigeFeldrahmen}
                          onChange={(e) => setZeigeFeldrahmen(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-[#1e3a8a]"
                        />
                        Feldrahmen & Druckrand
                      </label>
                    )}
                    <span className="font-mono tabular-nums">
                      {pdfLaedt
                        ? 'PDF wird erzeugt...'
                        : pdfGroesseKb !== null
                          ? `PDF ${pdfGroesseKb} KB`
                          : 'Bereit'}
                    </span>
                  </div>
                </div>

                {pdfFehler && (
                  <div
                    role="alert"
                    className="border-b border-red-200 bg-red-50 px-5 py-3 text-xs text-red-800"
                  >
                    <strong>Render-Fehler:</strong> {pdfFehler}
                  </div>
                )}

                <div className="flex flex-1 flex-col bg-slate-100/80">
                  {vorschauModus === 'pdf' ? (
                    pdfUrl ? (
                      <iframe
                        title={`PDF-Vorschau ${aktiveVorlage.eintrag.name}`}
                        src={`${pdfUrl}#toolbar=1&navpanes=0`}
                        className="min-h-[640px] w-full flex-1 border-0 bg-slate-200"
                      />
                    ) : (
                      <div className="flex min-h-[640px] flex-1 items-center justify-center text-sm text-slate-500">
                        PDF-Dokument wird mit pdfme 6.2.8 erzeugt...
                      </div>
                    )
                  ) : (
                    <LayoutRasterVorschau
                      template={aktiveVorlage.template}
                      datensatz={aktuellerDatensatz}
                      zeigeFeldrahmen={zeigeFeldrahmen}
                    />
                  )}
                </div>
              </section>

              <section className="bg-white xl:col-span-4">
                <BeispieldatenEditor
                  felder={schemaFelder}
                  datensatz={aktuellerDatensatz}
                  onAendern={handleFeldAendern}
                  onZuruecksetzen={handleZuruecksetzen}
                  kompakt
                />
              </section>
            </div>
          )}

          {aktiveAnsicht === 'beispieldaten' && (
            <div className="grid flex-1 grid-cols-1 lg:grid-cols-2">
              <section className="border-b border-slate-200 bg-white lg:border-r lg:border-b-0">
                <BeispieldatenEditor
                  felder={schemaFelder}
                  datensatz={aktuellerDatensatz}
                  onAendern={handleFeldAendern}
                  onZuruecksetzen={handleZuruecksetzen}
                />
              </section>
              <section className="flex flex-col bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">sample-data.json</h2>
                    <p className="font-mono text-xs text-slate-500">
                      {aktiveVorlage.eintrag.sampleDataPath}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleKopieren(
                        'sample-json',
                        JSON.stringify([aktuellerDatensatz], null, 2)
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50"
                  >
                    {kopiertSchluessel === 'sample-json' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {kopiertSchluessel === 'sample-json' ? 'Kopiert' : 'JSON kopieren'}
                  </button>
                </div>
                <pre className="flex-1 overflow-auto bg-slate-50 p-5 font-mono text-xs leading-relaxed text-slate-800">
                  {JSON.stringify([aktuellerDatensatz], null, 2)}
                </pre>
              </section>
            </div>
          )}

          {aktiveAnsicht === 'schema' && (
            <div className="flex-1 space-y-6 p-6">
              <section className="overflow-hidden border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Schema-Felder ({schemaFelder.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Alle Koordinaten in Millimetern auf BlankPdf ({aktiveVorlage.template.basePdf.width} ×{' '}
                    {aktiveVorlage.template.basePdf.height} mm)
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-4 py-2.5 font-semibold">Feldname</th>
                        <th className="px-4 py-2.5 font-semibold">Typ</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Position (X / Y)</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Größe (B × H)</th>
                        <th className="px-4 py-2.5 font-semibold">Modus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schemaFelder.map((feld) => (
                        <tr key={feld.name} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                            {feld.name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">{feld.type}</td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                            {feld.position.x} mm / {feld.position.y} mm
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                            {feld.width} × {feld.height} mm
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {feld.readOnly ? 'Statisch (readOnly)' : 'Dynamischer Platzhalter'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="overflow-hidden border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Rohdefinition ({aktiveVorlage.eintrag.templatePath})
                  </h2>
                </div>
                <pre className="max-h-[420px] overflow-auto bg-slate-50 p-5 font-mono text-xs leading-relaxed text-slate-800">
                  {JSON.stringify(aktiveVorlage.template, null, 2)}
                </pre>
              </section>
            </div>
          )}

          {aktiveAnsicht === 'vertrag' && (
            <div className="flex-1 space-y-6 p-6">
              <section className="overflow-hidden border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Katalog-Übersicht (schemaVersion {KATALOG_INDEX.schemaVersion})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Prüfung gegen AI_HANDSHAKE.md für alle {vorlagen.length} Vorlagen
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-4 py-2.5 font-semibold">ID</th>
                        <th className="px-4 py-2.5 font-semibold">Kategorie</th>
                        <th className="px-4 py-2.5 font-semibold">Format</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Version</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Platzhalter</th>
                        <th className="px-4 py-2.5 font-semibold">SHA-256</th>
                        <th className="px-4 py-2.5 font-semibold">Prüfung</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vorlagen.map(({ eintrag, template }, idx) => {
                        const bericht = pruefBerichte[idx];
                        return (
                          <tr key={eintrag.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                              {eintrag.id}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">
                              {KATEGORIE_LABELS[eintrag.category]} ({eintrag.category})
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600 tabular-nums">
                              {template.basePdf.width} × {template.basePdf.height} mm
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {eintrag.version}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                              {eintrag.placeholders.length}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                              {eintrag.sha256.slice(0, 16)}…
                            </td>
                            <td
                              className={`px-4 py-2.5 font-medium ${
                                bericht?.gueltig ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {bericht?.gueltig ? 'Valide' : bericht?.hinweise.join(' ')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Pflicht-Validierung vor jedem Commit
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleKopieren('cmd', VALIDIERUNGS_BEFEHL)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
                    >
                      {kopiertSchluessel === 'cmd' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {kopiertSchluessel === 'cmd' ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="mt-3 overflow-x-auto bg-slate-50 p-3 font-mono text-xs text-slate-800">
                    {VALIDIERUNGS_BEFEHL}
                  </pre>
                </div>

                <div className="border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      SidelineOS Katalog-URL (Branch main)
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleKopieren('raw-url', RAW_KATALOG_URL)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
                    >
                      {kopiertSchluessel === 'raw-url' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {kopiertSchluessel === 'raw-url' ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="mt-3 overflow-x-auto bg-slate-50 p-3 font-mono text-xs text-slate-800">
                    {RAW_KATALOG_URL}
                  </pre>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
