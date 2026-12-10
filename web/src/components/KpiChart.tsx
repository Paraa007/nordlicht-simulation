import type { HistoryPoint, KpiView } from '@nordlicht/shared';
import { formatValue } from '../lib/format';

export interface KpiChartProps {
  /** Punkte bis zur zuletzt aufgelösten Runde; jeder Punkt sitzt an der Achsenposition mit seinem label */
  history: HistoryPoint[];
  /** Namen, Reihenfolge und Farben der Linien (1. Pacific, 2. Hellblau, 3. Weiß) */
  kpis: KpiView[];
  /** Alle Beschriftungen der x-Achse von Anfang an; sonst aus totalRounds und practice gebildet */
  slots?: string[];
  /** Zahl gewerteter Runden, Standard 5 */
  totalRounds?: number;
  /** Proberunde als eigener Achsenpunkt nach "Start", Standard true */
  practice?: boolean;
  /** Maße des Zeichenbereichs (viewBox), das SVG skaliert auf die Breite des Elternelements */
  width?: number;
  height?: number;
  /** Schriftgröße des Werts am Linienende; der Name ist 62 % davon */
  labelSize?: number;
  /** Schriftgröße der x-Achse */
  axisSize?: number;
  /** Wertebereich der y-Achse, Standard 0 bis 100 (wird nicht beschriftet) */
  domain?: [number, number];
}

// Grobe Textbreite für Open Sans, reicht für Ränder und Abstände
const textWidth = (s: string, size: number, factor = 0.56) => s.length * size * factor;

function defaultSlots(totalRounds: number, practice: boolean): string[] {
  const out = ['Start'];
  if (practice) out.push('Probe');
  for (let i = 1; i <= totalRounds; i++) out.push(`Runde ${i}`);
  return out;
}

/** Verlauf der Kennzahlen über die Runden. Neue Abschnitte zeichnen sich beim Erscheinen ein. */
export function KpiChart({
  history,
  kpis,
  slots,
  totalRounds = 5,
  practice = true,
  width = 1600,
  height = 720,
  labelSize = 56,
  axisSize = 30,
  domain = [0, 100],
}: KpiChartProps) {
  // Achse: alle vorgesehenen Punkte; Verlaufspunkte werden über ihr label zugeordnet, damit eine
  // übersprungene Runde oder Proberunde eine Lücke lässt, statt die Punkte nach links zu schieben
  const slotLabels = [...(slots ?? defaultSlots(totalRounds, practice))];
  for (const p of history) if (!slotLabels.includes(p.label)) slotLabels.push(p.label);
  const n = Math.max(slotLabels.length, 2);
  const slotOf = history.map((p) => slotLabels.indexOf(p.label));
  const pointAt = (i: number) => history.find((p) => p.label === slotLabels[i]);
  // Angezeigte Beschriftungen, werden bei Platzmangel gekürzt
  let axis = [...slotLabels];

  const last = history.length - 1;
  const lastPoint = history[last];
  const lastSlot = slotOf[last] ?? 0;
  const valueOf = (p: HistoryPoint | undefined, k: KpiView) => p?.values[k.key] ?? k.start;

  // Größen von Linien, Punkten und Endbeschriftungen
  const nameSize = Math.round(labelSize * 0.62);
  const labelGap = Math.round(labelSize * 0.35);
  const stroke = Math.max(3, Math.round(labelSize / 9));
  const dot = stroke * 1.6;
  // Beschriftung beginnt mit Abstand hinter dem (größeren) letzten Punkt samt Rand
  const labelOffset = dot * 1.5 + stroke * 0.4 + Math.round(labelSize * 0.3);
  const endLabelW = Math.max(
    0,
    ...kpis.map(
      (k) =>
        textWidth(formatValue(valueOf(lastPoint, k)), labelSize, 0.6) + labelGap * 0.5 + textWidth(k.label, nameSize, 0.52),
    ),
  );

  // Ränder: links halbe Startbeschriftung, rechts halbe letzte Achsenbeschriftung. Platz für die
  // Endbeschriftungen gibt es nur, wenn sie hinter dem letzten Punkt sonst nicht ins Bild passen.
  const padL = Math.max(16, textWidth(axis[0] ?? '', axisSize) / 2 + 8);
  const padR = Math.max(16, textWidth(axis[n - 1] ?? '', axisSize) / 2 + 8);
  const labelRoom = width - 4 - labelOffset - endLabelW - padL;
  let plotW = width - padL - padR;
  if (lastPoint && lastSlot > 0) plotW = Math.min(plotW, (labelRoom * (n - 1)) / lastSlot);
  const padT = Math.round(labelSize * 0.7);
  const padB = Math.round(axisSize * 2.2);
  const plotH = height - padT - padB;
  const [d0, d1] = domain;

  const xAt = (i: number) => padL + (i * plotW) / (n - 1);
  // Achsenschrift verkleinern, wenn die Beschriftungen sonst ineinanderlaufen
  // und bei Platzmangel "Runde 3" zu "R3" kürzen
  // (mit sichtbarem Abstand dazwischen; lieber "R3" in voller Größe als "Runde 3" klein und gedrängt)
  const fitFont = (labels: string[]) =>
    Math.min(axisSize, ((plotW / (n - 1)) * 0.8) / (Math.max(...labels.map((s) => s.length), 1) * 0.56));
  let axisFont = fitFont(axis);
  if (axisFont < axisSize * 0.95) {
    axis = axis.map((s) => s.replace(/^Runde\s+/, 'R'));
    axisFont = fitFont(axis.slice(1));
  }
  const yAt = (v: number) => padT + (1 - (Math.min(d1, Math.max(d0, v)) - d0) / (d1 - d0)) * plotH;
  const xOf = (j: number) => xAt(slotOf[j] ?? j);

  // Vorgänger eines Punkts: Probe hängt am Punkt davor, gewertete Punkte am letzten gewerteten Punkt.
  // Fehlt dazwischen eine Runde, läuft die Linie ohne Unterbrechung über die leere Position.
  const prevIndex = (j: number) => {
    if (history[j]?.practice) return j - 1;
    for (let i = j - 1; i >= 0; i--) if (!history[i]?.practice) return i;
    return -1;
  };

  // Endbeschriftungen ohne Überlappung: von oben nach unten schieben, dann in den Rahmen zurück
  const minGap = labelSize * 1.05;
  const labels = kpis
    .map((k, idx) => {
      const v = valueOf(lastPoint, k);
      return { k, idx, v, py: yAt(v), ly: yAt(v) };
    })
    .sort((a, b) => a.py - b.py);
  for (let i = 1; i < labels.length; i++) {
    labels[i]!.ly = Math.max(labels[i]!.ly, labels[i - 1]!.ly + minGap);
  }
  const maxY = padT + plotH;
  const overflow = (labels[labels.length - 1]?.ly ?? 0) - maxY;
  if (overflow > 0) for (const l of labels) l.ly -= overflow;
  const minY = labelSize * 0.5;
  if (labels[0] && labels[0].ly < minY) {
    labels[0].ly = minY;
    for (let i = 1; i < labels.length; i++) labels[i]!.ly = Math.max(labels[i]!.ly, labels[i - 1]!.ly + minGap);
  }

  const startValue = kpis[0]?.start;
  const grid = [0.25, 0.5, 0.75].map((f) => padT + f * plotH);

  return (
    <svg
      className="kc"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Verlauf: ${kpis.map((k) => `${k.label} ${formatValue(valueOf(lastPoint, k))}`).join(', ')}`}
    >
      {/* Raster und Achsen, ohne Zahlen an der y-Achse */}
      {grid.map((y) => (
        <line key={y} className="kc-raster" x1={padL} x2={padL + plotW} y1={y} y2={y} />
      ))}
      {startValue !== undefined && (
        // Endet am letzten Punkt, damit sie nicht durch die Endbeschriftungen läuft
        <line className="kc-startlinie" x1={padL} x2={lastPoint && last > 0 ? xOf(last) : padL + plotW} y1={yAt(startValue)} y2={yAt(startValue)} />
      )}
      <line className="kc-achse" x1={padL} x2={padL} y1={padT} y2={padT + plotH} />
      <line className="kc-achse" x1={padL} x2={padL + plotW} y1={padT + plotH} y2={padT + plotH} />

      {axis.map((label, i) => (
        <g key={i}>
          <line className="kc-tick" x1={xAt(i)} x2={xAt(i)} y1={padT + plotH} y2={padT + plotH + axisSize * 0.35} />
          <text
            className={`kc-x${pointAt(i) ? ' ist-erreicht' : ''}${pointAt(i)?.practice || (!pointAt(i) && slotLabels[i] === 'Probe') ? ' ist-probe' : ''}`}
            x={xAt(i)}
            y={padT + plotH + axisSize * 1.5}
            textAnchor="middle"
            fontSize={axisFont}
          >
            {label}
          </text>
        </g>
      ))}

      {/* Linien je Kennzahl; key bleibt stabil, also animiert nur ein neu erscheinender Abschnitt */}
      {kpis.map((k, idx) => (
        <g key={k.key} className={`kc-reihe kc-k${(idx % 3) + 1}`}>
          {history.map((p, j) => {
            const from = j > 0 ? prevIndex(j) : -1;
            if (from < 0) return null;
            return (
              <line
                key={`s${j}`}
                className={p.practice ? 'kc-seg kc-seg-probe' : 'kc-seg'}
                pathLength={1}
                x1={xOf(from)}
                y1={yAt(valueOf(history[from], k))}
                x2={xOf(j)}
                y2={yAt(valueOf(p, k))}
                strokeWidth={stroke}
              />
            );
          })}
          {history.map((p, j) => (
            <circle
              key={`p${j}`}
              className={`kc-punkt${p.practice ? ' kc-punkt-probe' : ''}${j > 0 ? ' kc-punkt-neu' : ''}`}
              cx={xOf(j)}
              cy={yAt(valueOf(p, k))}
              r={j === last ? dot * 1.5 : dot}
              strokeWidth={stroke * 0.8}
            />
          ))}
        </g>
      ))}

      {/* Endbeschriftungen: Wert groß, Name daneben; wandern mit dem letzten Punkt */}
      {lastPoint &&
        labels.map(({ k, idx, v, ly }) => (
          <g
            key={k.key}
            className={`kc-ende kc-k${(idx % 3) + 1}`}
            style={{ transform: `translate(${xOf(last) + labelOffset}px, ${ly}px)` }}
          >
            <text className="kc-label" x={0} y={0} dominantBaseline="central">
              <tspan className="kc-wert num" fontSize={labelSize}>
                {formatValue(v)}
              </tspan>
              <tspan className="kc-name" fontSize={nameSize} dx={labelGap * 0.5}>
                {k.label}
              </tspan>
            </text>
          </g>
        ))}
    </svg>
  );
}
