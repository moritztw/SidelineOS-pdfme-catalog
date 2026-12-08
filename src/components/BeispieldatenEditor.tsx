import { RotateCcw } from 'lucide-react';
import type { PdfmeSchemaFeld, SampleDatensatz } from '../types/katalog';

interface BeispieldatenEditorProps {
  felder: PdfmeSchemaFeld[];
  datensatz: SampleDatensatz;
  onAendern: (feldName: string, wert: string) => void;
  onZuruecksetzen: () => void;
  kompakt?: boolean;
}

export function BeispieldatenEditor({
  felder,
  datensatz,
  onAendern,
  onZuruecksetzen,
  kompakt = false,
}: BeispieldatenEditorProps) {
  const dynamischeFelder = felder.filter((feld) => feld.readOnly !== true);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Beispieldaten</h2>
          <p className="text-xs text-slate-500">
            Änderungen aktualisieren die PDF-Vorschau direkt
          </p>
        </div>
        <button
          type="button"
          onClick={onZuruecksetzen}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Zurücksetzen
        </button>
      </div>

      <div className={`flex-1 space-y-4 overflow-y-auto ${kompakt ? 'p-4' : 'p-5'}`}>
        {dynamischeFelder.map((feld) => {
          const aktuellerWert = datensatz[feld.name] ?? '';

          if (feld.type === 'checkbox') {
            const aktiviert = aktuellerWert === 'true';
            return (
              <label
                key={feld.name}
                className="flex cursor-pointer items-center justify-between border-b border-slate-100 pb-3"
              >
                <div>
                  <span className="block font-mono text-xs font-medium text-slate-800">
                    {feld.name}
                  </span>
                  <span className="text-xs text-slate-500">checkbox · String (&quot;true&quot;/&quot;false&quot;)</span>
                </div>
                <input
                  type="checkbox"
                  checked={aktiviert}
                  onChange={(e) => onAendern(feld.name, e.target.checked ? 'true' : 'false')}
                  className="h-4 w-4 rounded border-slate-300 text-[#1e3a8a] focus:ring-[#1e3a8a]"
                />
              </label>
            );
          }

          if (feld.type === 'multiVariableText') {
            let obj: Record<string, string> = {};
            try {
              obj = JSON.parse(aktuellerWert) as Record<string, string>;
            } catch {
              obj = {};
            }
            const variablen = feld.variables ?? Object.keys(obj);

            return (
              <div key={feld.name} className="space-y-2 border-b border-slate-100 pb-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-slate-800">{feld.name}</span>
                  <span className="text-xs text-slate-500">multiVariableText</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {variablen.map((varName) => (
                    <label key={varName} className="block">
                      <span className="mb-1 block font-mono text-[11px] text-slate-500">
                        {varName}
                      </span>
                      <input
                        type="text"
                        value={obj[varName] ?? ''}
                        onChange={(e) => {
                          const aktualisiert = { ...obj, [varName]: e.target.value };
                          onAendern(feld.name, JSON.stringify(aktualisiert));
                        }}
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1e3a8a] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          }

          const istMehrzeilig =
            feld.type === 'table' || aktuellerWert.includes('\n') || feld.height >= 30;

          return (
            <label key={feld.name} className="block border-b border-slate-100 pb-3.5">
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-medium text-slate-800">{feld.name}</span>
                <span className="text-xs text-slate-500">
                  {feld.type}
                  {feld.type === 'date' ? ' (YYYY/MM/DD)' : ''}
                </span>
              </div>
              {istMehrzeilig ? (
                <textarea
                  rows={feld.type === 'table' ? 5 : 4}
                  value={aktuellerWert}
                  onChange={(e) => onAendern(feld.name, e.target.value)}
                  className={`w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#1e3a8a] focus:outline-none ${
                    feld.type === 'table' ? 'font-mono' : ''
                  }`}
                />
              ) : (
                <input
                  type="text"
                  value={aktuellerWert}
                  onChange={(e) => onAendern(feld.name, e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1e3a8a] focus:outline-none"
                />
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
