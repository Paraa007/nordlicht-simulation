import { useEffect, useState } from 'react';
import type { HistoryPoint, KpiView } from '@nordlicht/shared';
import { formatValue } from '../lib/format';

export interface KpiChartProps {
  /** Punkte bis zur Runde, deren Verlauf zuletzt gezeigt wurde; jeder Punkt sitzt an der Achsenposition mit seinem label */
  history: HistoryPoint[];
  /** Namen, Reihenfolge und Farben der Linien (Farben --kpi-1 bis --kpi-3 aus app.css) */
  kpis: KpiView[];
  /** Alle Beschriftungen der x-Achse von Anfang an; sonst aus totalRounds und practice gebildet */
  slots?: string[];
  /** Zahl gewerteter Runden, Standard 5 */
  totalRounds?: number;
  /**
   * Proberunde als eigener Achsenpunkt nach "Start", Standard true. Sie steht nur im Diagramm,
   * solange noch keine gewertete Runde einen Punkt hat; danach verschwinden Spalte und Linie.
   */
  practice?: boolean;
  /** Maße des Zeichenbereichs (viewBox), das SVG skaliert auf die Breite des Elternelements */
  width?: number;
  height?: number;
  /** Schriftgröße des Werts am Linienende; der Name ist 62 % davon */
  labelSize?: number;
  /** Schriftgröße der Achsen */
  axisSize?: number;
  /**
   * @deprecated Wird nicht mehr ausgewertet: Die y-Achse steht fest von 0 bis 100 und ist in
   * Zehnerschritten beschriftet. Bleibt nur, damit bestehende Aufrufe weiter kompilieren.
   */
  domain?: [number, number];
}

const Y_MIN = 0;
const Y_MAX = 100;
const Y_STEP = 10;
/** Dauer, in der eine Linie vom alten zum neuen Punkt wächst */
const GROW_MS = 1200;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// Grobe Textbreite für Open Sans, reicht für Ränder und Abstände
const textWidth = (s: string, size: number, factor = 0.56) => s.length * size * factor;

function defaultSlots(totalRounds: number, practice: boolean): string[] {
  const out = ['Start'];
  if (practice) out.push('Probe');
  for (let i = 1; i <= totalRounds; i++) out.push(`Runde ${i}`);
  return out;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/* ---------- Monotone kubische Interpolation ---------- */

/**
 * Steigungen nach Steffen (wie d3 curveMonotoneX): Die Kurve läuft exakt durch die Punkte und
 * überschwingt nie; zwischen zwei Punkten bleibt sie zwischen deren Werten.
 */
function tangents(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  if (n < 2) return xs.map(() => 0);
  const h: number[] = [];
  const s: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1]! - xs[i]!);
    s.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!));
  }
  if (n === 2) return [s[0]!, s[0]!];
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const s0 = s[i - 1]!;
    const s1 = s[i]!;
    const p = (s0 * h[i]! + s1 * h[i - 1]!) / (h[i - 1]! + h[i]!);
    m[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  m[0] = (3 * s[0]! - m[1]!) / 2;
  m[n - 1] = (3 * s[n - 2]! - m[n - 2]!) / 2;
  return m;
}

type Bez = [number, number, number, number, number, number, number, number];

/** Kurvenstücke als kubische Bézier; x läuft darin linear, also entspricht t dem Anteil der Breite */
function segments(xs: number[], ys: number[]): Bez[] {
  const m = tangents(xs, ys);
  const out: Bez[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i]!;
    const x1 = xs[i + 1]!;
    const y0 = ys[i]!;
    const y1 = ys[i + 1]!;
    const d = (x1 - x0) / 3;
    out.push([x0, y0, x0 + d, y0 + m[i]! * d, x1 - d, y1 - m[i + 1]! * d, x1, y1]);
  }
  return out;
}

/** Linker Teil eines Bézierstücks bis t (de Casteljau) */
function splitLeft(b: Bez, t: number): Bez {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = b;
  const l = (a: number, c: number) => a + (c - a) * t;
  const ax = l(x0, x1), ay = l(y0, y1);
  const bx = l(x1, x2), by = l(y1, y2);
  const cx = l(x2, x3), cy = l(y2, y3);
  const dx = l(ax, bx), dy = l(ay, by);
  const ex = l(bx, cx), ey = l(by, cy);
  return [x0, y0, ax, ay, dx, dy, l(dx, ex), l(dy, ey)];
}

/** Kurve bis zur Spitze bei x = tipX: SVG-Pfad und Endpunkt */
function curveTo(xs: number[], ys: number[], tipX: number): { d: string; x: number; y: number } {
  const r = (v: number) => Math.round(v * 10) / 10;
  if (xs.length === 0) return { d: '', x: tipX, y: 0 };
  let d = `M${r(xs[0]!)} ${r(ys[0]!)}`;
  let end = { x: xs[0]!, y: ys[0]! };
  for (const seg of segments(xs, ys)) {
    if (seg[0] >= tipX - 0.01) break;
    const t = Math.min(1, (tipX - seg[0]) / (seg[6] - seg[0]));
    const b = t < 1 ? splitLeft(seg, t) : seg;
    d += `C${r(b[2])} ${r(b[3])} ${r(b[4])} ${r(b[5])} ${r(b[6])} ${r(b[7])}`;
    end = { x: b[6], y: b[7] };
    if (t < 1) break;
  }
  return { d, ...end };
}

/* ---------- Abstände bei gleichen Werten ---------- */

/**
 * Verteilt Positionen mit Mindestabstand gap in der gegebenen Reihenfolge. Was weit genug
 * auseinanderliegt, bleibt, wo es ist; zu dicht liegende Gruppen werden um ihre Mitte aufgefächert.
 */
function spread(want: number[], gap: number, lo = -Infinity, hi = Infinity): number[] {
  type Group = { from: number; n: number; sum: number; top: number };
  const place = (g: Group) => {
    const span = (g.n - 1) * gap;
    g.top = Math.min(Math.max(g.sum / g.n - span / 2, lo), Math.max(lo, hi - span));
  };
  const groups: Group[] = [];
  want.forEach((w, i) => {
    const g: Group = { from: i, n: 1, sum: w, top: w };
    place(g);
    groups.push(g);
    for (;;) {
      const b = groups[groups.length - 1]!;
      const a = groups[groups.length - 2];
      if (!a || a.top + a.n * gap <= b.top + 1e-6) break;
      a.n += b.n;
      a.sum += b.sum;
      groups.pop();
      place(a);
    }
  });
  const out: number[] = [];
  for (const g of groups) for (let k = 0; k < g.n; k++) out.push(g.top + k * gap);
  return out;
}

/** Ordnet Werte (kleines y oben), fächert sie auf und gibt sie in der Ausgangsreihenfolge zurück */
function spreadInOrder(ys: number[], gap: number, lo?: number, hi?: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const placed = spread(
    order.map((o) => o.y),
    gap,
    lo,
    hi,
  );
  const out = new Array<number>(ys.length).fill(0);
  order.forEach((o, k) => (out[o.i] = placed[k]!));
  return out;
}

/* ---------- Bewegung ---------- */

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUCED_MOTION).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(REDUCED_MOTION);
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

interface Pt {
  label: string;
  practice: boolean;
  values: number[];
}

/** Wachstum: Punkte vor base stehen, der Rest wächst von Punkt base-1 bis zum letzten Punkt */
interface Grow {
  key: string;
  pts: Pt[];
  base: number;
  p: number;
}

const samePt = (a: Pt | undefined, b: Pt | undefined) =>
  !!a && !!b && a.label === b.label && a.values.length === b.values.length && a.values.every((v, i) => v === b.values[i]);

/** Verlauf der Kennzahlen über die Runden. Ein neuer Punkt wächst beim Erscheinen aus dem alten heraus. */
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
}: KpiChartProps) {
  // Proberunde nur, solange noch keine gewertete Runde einen Punkt hat
  const scored = history.some((p, i) => i > 0 && !p.practice);
  const practiceLabels = new Set(history.filter((p) => p.practice).map((p) => p.label));
  if (practice) practiceLabels.add('Probe');
  const shown = scored ? history.filter((p) => !p.practice) : history;
  const valueOf = (p: HistoryPoint | undefined, k: KpiView) => p?.values[k.key] ?? k.start;
  const pts: Pt[] = shown.map((p) => ({ label: p.label, practice: !!p.practice, values: kpis.map((k) => valueOf(p, k)) }));

  // Achse: alle vorgesehenen Punkte; Verlaufspunkte werden über ihr label zugeordnet, damit eine
  // übersprungene Runde eine Lücke lässt, statt die Punkte nach links zu schieben
  let slotLabels = [...(slots ?? defaultSlots(totalRounds, practice && !scored))];
  if (scored) slotLabels = slotLabels.filter((s) => !practiceLabels.has(s));
  for (const p of pts) if (!slotLabels.includes(p.label)) slotLabels.push(p.label);
  const n = Math.max(slotLabels.length, 2);
  const slotOf = pts.map((p) => slotLabels.indexOf(p.label));
  const last = pts.length - 1;
  const lastSlot = slotOf[last] ?? 0;

  /* ----- Wachsen: neuer Punkt gegenüber dem vorigen Stand ----- */
  const reduced = useReducedMotion();
  const key = `${kpis.map((k) => k.key).join(',')}|${pts.map((p) => `${p.label}:${p.values.join(',')}`).join('|')}`;
  const [grow, setGrow] = useState<Grow>(() => ({ key, pts, base: Math.max(1, last), p: last >= 1 ? 0 : 1 }));
  if (grow.key !== key) {
    let base = 0;
    while (base < pts.length && samePt(grow.pts[base], pts[base])) base++;
    setGrow({ key, pts, base, p: base === 0 || base >= pts.length ? 1 : 0 });
  }
  const growKey = grow.key;
  const growDone = grow.p >= 1 || reduced;
  useEffect(() => {
    if (growDone) return;
    let raf = 0;
    let t0 = -1;
    const tick = (t: number) => {
      if (t0 < 0) t0 = t;
      const p = Math.min(1, (t - t0) / GROW_MS);
      setGrow((g) => (g.key === growKey ? { ...g, p } : g));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [growKey, growDone]);
  const animating = grow.key === key && !growDone;
  // Die Linie wächst vom Punkt anchor (letzter bekannter Punkt) bis zum letzten Punkt
  const anchor = animating ? Math.max(0, Math.min(grow.base, last) - 1) : last;
  const e = animating ? ease(grow.p) : 1;

  /* ----- Größen ----- */
  const nameSize = Math.round(labelSize * 0.62);
  const labelGap = Math.round(labelSize * 0.35);
  const stroke = Math.max(3, Math.round(labelSize / 7.5));
  const dot = Math.max(4, Math.round(stroke * 0.95));
  const tipDot = Math.round(stroke * 1.35);
  const lineGap = Math.round(stroke * 1.7); // Abstand paralleler Linien bei gleichen Werten
  const labelOffset = tipDot + Math.round(labelSize * 0.45);
  const endLabelW = Math.max(
    0,
    ...kpis.map((k, i) => textWidth(formatValue(pts[last]?.values[i] ?? k.start), labelSize, 0.6) + labelGap * 0.5 + textWidth(k.label, nameSize, 0.55)),
  );

  // y-Achse: Zahlen rechtsbündig links der Achse, kurze Striche nach links
  const yFont = axisSize;
  const tickLen = Math.round(axisSize * 0.35);
  const yLabelW = textWidth(String(Y_MAX), yFont, 0.6);
  const padL = Math.ceil(yLabelW + tickLen + axisSize * 0.4);
  // Abstand des ersten Punkts von der y-Achse
  const inset = Math.round(Math.max(axisSize * 1.2, tipDot * 2.5));
  const x0 = padL + inset;
  const padT = Math.round(Math.max(labelSize * 0.6, yFont * 0.7));
  const padB = Math.round(axisSize * 2.2);
  const plotH = Math.max(40, height - padT - padB);
  const yAt = (v: number) => padT + (1 - (Math.min(Y_MAX, Math.max(Y_MIN, v)) - Y_MIN) / (Y_MAX - Y_MIN)) * plotH;
  const yBottom = padT + plotH;

  // x-Achse: rechts halbe letzte Beschriftung; Platz für die Endbeschriftungen hinter dem letzten Punkt
  const padR = Math.max(16, textWidth(slotLabels[n - 1] ?? '', axisSize) / 2 + 8);
  let step = (width - padR - x0) / (n - 1);
  if (last >= 0 && lastSlot > 0) step = Math.min(step, (width - 4 - labelOffset - endLabelW - x0) / lastSlot);
  step = Math.max(step, 8);
  const xAt = (i: number) => x0 + i * step;

  // Beschriftung der x-Achse: "Runde 3", bei Platzmangel "R3", sonst nur "3"
  const fitFont = (labels: string[]) => Math.min(axisSize, (step * 0.8) / (Math.max(...labels.map((s) => s.length), 1) * 0.56));
  let axis = [...slotLabels];
  let axisFont = fitFont(axis);
  if (axisFont < axisSize * 0.95) {
    axis = slotLabels.map((s) => s.replace(/^Runde\s+/, 'R'));
    axisFont = fitFont(axis.slice(1));
    if (axisFont < axisSize * 0.85) {
      axis = slotLabels.map((s) => s.replace(/^Runde\s+/, ''));
      axisFont = fitFont(axis.slice(1));
    }
  }

  // "Start" ist länger als die Rundennummern: rückt bei Platzmangel nach links, bleibt aber im Bild
  const startW = textWidth(axis[0] ?? '', axisFont, 0.58);
  const nextW = textWidth(axis[1] ?? '', axisFont, 0.58);
  const startX = Math.max(startW / 2 + 2, Math.min(x0, xAt(1) - nextW / 2 - axisFont * 0.4 - startW / 2));

  // Zahlen der y-Achse: jede Zehnerstufe, bei kleiner Höhe nur jede zweite (die Striche bleiben)
  const yTicks: number[] = [];
  for (let v = Y_MIN; v <= Y_MAX; v += Y_STEP) yTicks.push(v);
  const labelEvery = (plotH / yTicks.length) * 1.1 >= yFont * 1.45 ? 1 : 2;

  /* ----- Linien ----- */
  const xs = slotOf.map((s) => xAt(s));
  // Bei gleichen Werten liegen die Linien sonst genau übereinander: je Punkt minimal auffächern.
  // Ausnahme ist der gemeinsame Startpunkt: Dort beginnen alle Linien genau beim Startwert.
  const sharedStart = pts.length > 0 && kpis.length > 1 && (pts[0]?.values ?? []).every((v) => v === pts[0]?.values[0]);
  const drawY = kpis.map(() => new Array<number>(pts.length).fill(0));
  pts.forEach((p, j) => {
    const exact = p.values.map((v) => yAt(v));
    const ys = j === 0 && sharedStart && pts.length > 1 ? exact : spreadInOrder(exact, lineGap);
    ys.forEach((y, i) => (drawY[i]![j] = y));
  });
  const fromX = xs[anchor] ?? x0;
  const tipX = last > anchor ? fromX + ((xs[last] ?? fromX) - fromX) * e : (xs[last] ?? x0);
  const lines = kpis.map((k, i) => {
    const c = curveTo(xs, drawY[i]!, tipX);
    // Zahl am Linienende zählt mit: Wert auf der unverschobenen Kurve an der Spitze
    const vals = pts.map((p) => p.values[i] ?? k.start);
    const v = last > anchor ? curveTo(xs, vals, tipX).y : (vals[last] ?? k.start);
    return { k, i, ...c, value: v };
  });
  const isProbe = pts[last]?.practice ?? false;

  // Endbeschriftungen ohne Überlappung, mit dem Linienende mitgezogen
  const minGap = labelSize * 1.05;
  const labelYs = spreadInOrder(
    lines.map((l) => l.y),
    minGap,
    Math.max(labelSize * 0.55, padT - labelSize * 0.1),
    yBottom,
  );
  const labelX = tipX + labelOffset;
  const startValue = kpis[0]?.start;

  return (
    <svg
      className="kc"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Verlauf: ${kpis.map((k, i) => `${k.label} ${formatValue(pts[last]?.values[i] ?? k.start)}`).join(', ')}`}
    >
      {/* Styleguide: keine Gitterlinien; nur Achsen, kurze Striche und Zahlen */}
      <line className="kc-achse" x1={padL} x2={padL} y1={yAt(Y_MAX)} y2={yBottom} />
      {yTicks.map((v, i) => (
        <g key={`y${v}`}>
          <line className="kc-tick" x1={padL - tickLen} x2={padL} y1={yAt(v)} y2={yAt(v)} />
          {i % labelEvery === 0 && (
            <text className="kc-y num" x={padL - tickLen - axisSize * 0.25} y={yAt(v)} textAnchor="end" dominantBaseline="central" fontSize={yFont}>
              {v}
            </text>
          )}
        </g>
      ))}
      {startValue !== undefined && (
        // Endet am Linienende, damit sie nicht durch die Endbeschriftungen läuft
        <line className="kc-startlinie" x1={padL} x2={last > 0 ? tipX : xAt(n - 1)} y1={yAt(startValue)} y2={yAt(startValue)} />
      )}
      <line className="kc-achse" x1={padL} x2={xAt(n - 1) + Math.min(step / 2, inset)} y1={yBottom} y2={yBottom} />

      {axis.map((label, i) => {
        const reached = slotOf.some((s, j) => s === i && xs[j]! <= tipX + 0.5);
        return (
          <g key={`x${i}`}>
            <line className="kc-tick" x1={xAt(i)} x2={xAt(i)} y1={yBottom} y2={yBottom + tickLen} />
            <text
              className={`kc-x${reached ? ' ist-erreicht' : ''}${practiceLabels.has(slotLabels[i] ?? '') ? ' ist-probe' : ''}`}
              x={i === 0 ? startX : xAt(i)}
              y={yBottom + axisSize * 1.5}
              textAnchor="middle"
              fontSize={axisFont}
            >
              {label}
            </text>
          </g>
        );
      })}

      {/* Linien je Kennzahl: ein durchgehender, weicher Pfad; die Proberunde gestrichelt */}
      {lines.map(({ k, i, d }) => (
        <g key={k.key} className={`kc-reihe kc-k${(i % 3) + 1}`}>
          {d && pts.length > 1 && <path className={`kc-linie${isProbe ? ' kc-linie-probe' : ''}`} d={d} strokeWidth={stroke} />}
          {pts.map((p, j) =>
            j < last && xs[j]! <= tipX + 0.5 && !(j === 0 && sharedStart) ? (
              <circle
                key={`p${j}`}
                className={`kc-punkt${p.practice ? ' kc-punkt-probe' : ''}`}
                cx={xs[j]}
                cy={drawY[i]![j]}
                r={dot}
                strokeWidth={Math.max(2, stroke * 0.5)}
              />
            ) : null,
          )}
        </g>
      ))}

      {/* Gemeinsamer Startpunkt: eine neutrale Marke statt drei übereinanderliegender */}
      {sharedStart && last > 0 && (
        <circle className="kc-punkt-start" cx={xs[0]} cy={drawY[0]?.[0]} r={dot + 1} strokeWidth={Math.max(2, stroke * 0.5)} />
      )}

      {/* Endmarken über allen Linien, damit keine Linie eine andere Marke verdeckt */}
      {last >= 0 &&
        lines.map(({ k, i, x, y }) => (
          <circle
            key={`e${k.key}`}
            className={`kc-punkt kc-punkt-ende kc-k${(i % 3) + 1}${isProbe ? ' kc-punkt-probe' : ''}`}
            cx={x}
            cy={y}
            r={tipDot}
            strokeWidth={Math.max(2, stroke * 0.6)}
          />
        ))}

      {/* Endbeschriftungen: Wert groß, Name daneben; eine kurze Linie zeigt auf die Marke, wenn sie verschoben ist */}
      {last >= 0 &&
        lines.map(({ k, i, x, y, value }) => {
          const ly = labelYs[i] ?? y;
          return (
            <g key={`l${k.key}`} className={`kc-ende kc-k${(i % 3) + 1}`}>
              {Math.abs(ly - y) > stroke && (
                <line className="kc-zeiger" x1={x + tipDot + 3} y1={y} x2={labelX - 6} y2={ly} />
              )}
              <text className="kc-label" x={labelX} y={ly} dominantBaseline="central">
                <tspan className="kc-wert num" fontSize={labelSize}>
                  {formatValue(value)}
                </tspan>
                <tspan className="kc-name" fontSize={nameSize} dx={labelGap * 0.5}>
                  {k.label}
                </tspan>
              </text>
            </g>
          );
        })}
    </svg>
  );
}
