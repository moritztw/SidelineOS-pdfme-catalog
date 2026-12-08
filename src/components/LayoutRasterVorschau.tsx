import type { PdfmeSchemaFeld, PdfmeTemplateDefinition, SampleDatensatz } from '../types/katalog';

interface LayoutRasterVorschauProps {
  template: PdfmeTemplateDefinition;
  datensatz: SampleDatensatz;
  zeigeFeldrahmen: boolean;
}

function loeseMultiVariableText(feld: PdfmeSchemaFeld, rohWert: string): string {
  const basisText = feld.text ?? '';
  try {
    const werte = JSON.parse(rohWert) as Record<string, string>;
    return basisText.replace(/\{([^}]+)\}/g, (_, key: string) => werte[key] ?? `{${key}}`);
  } catch {
    return rohWert || basisText;
  }
}

function formatiereDatum(rohWert: string, format?: string): string {
  const teile = rohWert.split('/');
  if (teile.length === 3 && format === 'dd.MM.yyyy') {
    return `${teile[2]}.${teile[1]}.${teile[0]}`;
  }
  return rohWert;
}

function parseTabellenZeilen(rohWert: string): string[][] {
  try {
    const parsed = JSON.parse(rohWert);
    return Array.isArray(parsed) ? (parsed as string[][]) : [];
  } catch {
    return [];
  }
}

export function LayoutRasterVorschau({
  template,
  datensatz,
  zeigeFeldrahmen,
}: LayoutRasterVorschauProps) {
  const { width: seitenBreite, height: seitenHoehe, padding } = template.basePdf;
  const [padTop, padRight, padBottom, padLeft] = padding;
  const felder = template.schemas[0] ?? [];
  const istQuerformat = seitenBreite > seitenHoehe;

  return (
    <div className="flex flex-col items-center justify-start overflow-auto bg-slate-100/80 p-6">
      <div
        className="relative bg-white shadow-sm ring-1 ring-slate-200"
        style={{
          width: istQuerformat ? '100%' : 'min(100%, 640px)',
          maxWidth: istQuerformat ? '860px' : '640px',
          aspectRatio: `${seitenBreite} / ${seitenHoehe}`,
        }}
      >
        {zeigeFeldrahmen && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border border-dashed border-slate-300"
            style={{
              left: `${(padLeft / seitenBreite) * 100}%`,
              top: `${(padTop / seitenHoehe) * 100}%`,
              right: `${(padRight / seitenBreite) * 100}%`,
              bottom: `${(padBottom / seitenHoehe) * 100}%`,
            }}
          />
        )}

        {felder.map((feld) => {
          const left = `${(feld.position.x / seitenBreite) * 100}%`;
          const top = `${(feld.position.y / seitenHoehe) * 100}%`;
          const width = `${(feld.width / seitenBreite) * 100}%`;
          const height = `${(feld.height / seitenHoehe) * 100}%`;
          const wert = feld.readOnly ? (feld.content ?? '') : (datensatz[feld.name] ?? feld.content ?? '');

          if (feld.type === 'line') {
            return (
              <div
                key={feld.name}
                className="absolute"
                style={{
                  left,
                  top,
                  width,
                  height: '1px',
                  backgroundColor: feld.color || '#cbd5e1',
                }}
              />
            );
          }

          if (feld.type === 'rectangle') {
            return (
              <div
                key={feld.name}
                className="absolute"
                style={{
                  left,
                  top,
                  width,
                  height,
                  backgroundColor: feld.color || 'transparent',
                  border: `${Math.max(1, (feld.borderWidth ?? 0.4) * 2)}px solid ${feld.borderColor || '#cbd5e1'}`,
                  borderRadius: `${(feld.radius ?? 0) * 2}px`,
                }}
              />
            );
          }

          if (feld.type === 'checkbox') {
            const aktiv = wert === 'true';
            return (
              <div
                key={feld.name}
                className="absolute flex items-center justify-center rounded-[2px] border text-[10px] font-bold"
                style={{
                  left,
                  top,
                  width,
                  height,
                  borderColor: feld.color || '#1e3a8a',
                  backgroundColor: aktiv ? feld.color || '#1e3a8a' : '#ffffff',
                  color: '#ffffff',
                }}
                title={`${feld.name}: ${wert}`}
              >
                {aktiv ? '✓' : ''}
              </div>
            );
          }

          if (feld.type === 'table') {
            const kopf = feld.head ?? [];
            const breiten = feld.headWidthPercentages ?? [];
            const zeilen = parseTabellenZeilen(wert);
            return (
              <div
                key={feld.name}
                className={`absolute overflow-hidden ${zeigeFeldrahmen ? 'ring-1 ring-blue-500/40' : ''}`}
                style={{ left, top, width, minHeight: height }}
              >
                <table className="w-full border-collapse text-left text-[9px] leading-tight">
                  <thead>
                    <tr className="bg-[#1e3a8a] text-white">
                      {kopf.map((spalte, idx) => (
                        <th
                          key={spalte}
                          className="border border-slate-300/40 px-1.5 py-1 font-semibold"
                          style={{ width: `${breiten[idx] ?? 100 / kopf.length}%` }}
                        >
                          {spalte}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {zeilen.map((zeile, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        {zeile.map((zelle, cIdx) => (
                          <td
                            key={cIdx}
                            className="border border-slate-200 px-1.5 py-1 text-slate-900"
                          >
                            {zelle}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          const anzeigeText =
            feld.type === 'multiVariableText'
              ? loeseMultiVariableText(feld, wert)
              : feld.type === 'date'
                ? formatiereDatum(wert, feld.format)
                : wert;

          const skalierteSchrift = Math.max(7.5, (feld.fontSize ?? 10) * (istQuerformat ? 0.88 : 0.92));

          return (
            <div
              key={feld.name}
              className={`absolute overflow-hidden whitespace-pre-wrap ${
                zeigeFeldrahmen && !feld.readOnly ? 'bg-blue-50/40 ring-1 ring-blue-400/50' : ''
              }`}
              style={{
                left,
                top,
                width,
                height,
                fontSize: `${skalierteSchrift}px`,
                lineHeight: feld.lineHeight ?? 1.25,
                color: feld.fontColor || '#0f172a',
                textAlign: feld.alignment ?? 'left',
              }}
              title={`${feld.name} (${feld.type}, x:${feld.position.x} y:${feld.position.y} mm)`}
            >
              {anzeigeText}
            </div>
          );
        })}
      </div>

      <p className="mt-3 font-mono text-xs text-slate-500 tabular-nums">
        Seitenformat {seitenBreite} × {seitenHoehe} mm · Rand [{padding.join(', ')}] mm · Nutzfläche{' '}
        {seitenBreite - padLeft - padRight} × {seitenHoehe - padTop - padBottom} mm
      </p>
    </div>
  );
}
