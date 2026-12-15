// Schutzschild der Phishing-Welle als SVG: Füllung von unten, Marke für "hält ab hier", Risse
import { useId, type Ref } from 'react';
import { zufall } from './uhr';

export const MAX_RISSE = 28;

// Form des Schilds im Raster 400 × 460; Füllung und Risse sind darauf zugeschnitten
const FORM = 'M200 14 L370 72 V214 C370 322 300 400 200 446 C100 400 30 322 30 214 V72 Z';
const OBEN = 14;
const UNTEN = 446;
export const SCHILD_HOEHE = UNTEN - OBEN;

/** y-Position der Marke für einen Anteil 0 bis 1 (von unten gemessen) */
export function markeY(anteil: number): number {
  return UNTEN - SCHILD_HOEHE * Math.min(1, Math.max(0, anteil));
}

// Risse: zufällige Zickzack-Linien mit Abzweig, immer gleich (fester Startwert)
const RISSE: string[] = (() => {
  const r = zufall(4242);
  const out: string[] = [];
  for (let i = 0; i < MAX_RISSE; i++) {
    // Start eher am Rand, weil Risse von außen kommen
    const winkel = r() * Math.PI * 2;
    let x = 200 + Math.cos(winkel) * (90 + r() * 70);
    let y = 230 + Math.sin(winkel) * (120 + r() * 70);
    let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    let richtung = winkel + Math.PI + (r() - 0.5) * 1.2;
    const schritte = 3 + Math.floor(r() * 3);
    let abzweig = '';
    for (let k = 0; k < schritte; k++) {
      const len = 16 + r() * 30;
      richtung += (r() - 0.5) * 1.4;
      x += Math.cos(richtung) * len;
      y += Math.sin(richtung) * len;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      if (k === 1) {
        const a = richtung + (r() > 0.5 ? 0.9 : -0.9);
        const l = 14 + r() * 20;
        abzweig = ` M${x.toFixed(1)} ${y.toFixed(1)} l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}`;
      }
    }
    out.push(d + abzweig);
  }
  return out;
})();

export interface SchildProps {
  /** Anteil für die Marke "hält ab hier", 0 bis 1 */
  marke: number;
  /** Startwerte für Füllung (0 bis 1) und Zahl der Risse; danach steuert der Bildaufbau über die Refs */
  fuellung?: number;
  risse?: number;
  fuellRef?: Ref<SVGRectElement>;
  risseRef?: Ref<SVGGElement>;
  rahmenRef?: Ref<SVGSVGElement>;
  markeText?: string;
  className?: string;
}

export function Schild({ marke, fuellung = 0, risse = 0, fuellRef, risseRef, rahmenRef, markeText, className }: SchildProps) {
  const id = useId().replace(/:/g, '');
  const y = markeY(marke);
  return (
    <svg ref={rahmenRef} className={`sg-schild${className ? ` ${className}` : ''}`} viewBox="0 0 520 460" aria-hidden="true">
      <defs>
        <clipPath id={`${id}-form`}>
          <path d={FORM} />
        </clipPath>
      </defs>
      <path className="sg-schild-grund" d={FORM} />
      <g clipPath={`url(#${id}-form)`}>
        <rect
          ref={fuellRef}
          className="sg-schild-fuellung"
          x="0"
          y={OBEN}
          width="400"
          height={SCHILD_HOEHE}
          style={{ transform: `scaleY(${Math.min(1, Math.max(0, fuellung))})` }}
        />
        {/* Waagerechte Linien geben der Fläche Struktur */}
        {Array.from({ length: 13 }, (_, i) => (
          <line key={i} className="sg-schild-raster" x1="0" x2="400" y1={OBEN + 32 * (i + 1)} y2={OBEN + 32 * (i + 1)} />
        ))}
        <g ref={risseRef} className="sg-schild-risse">
          {RISSE.map((d, i) => (
            <path key={i} d={d} className={i < risse ? 'ist-da' : undefined} />
          ))}
        </g>
      </g>
      <path className="sg-schild-rand" d={FORM} />
      {/* Marke: gestrichelte Linie quer durchs Schild, rechts daneben die Beschriftung */}
      <line className="sg-schild-marke" x1="22" x2="392" y1={y} y2={y} />
      {markeText && (
        <text className="sg-schild-marke-text" x="404" y={y + 11}>
          {markeText}
        </text>
      )}
    </svg>
  );
}

/** Wie viele Risse zu sehen sind: gemessen daran, wie viele Meldungen durchkommen dürfen, bevor das Schild bricht */
export function risseFuer(leaked: number, redTotal: number, target: number): number {
  if (leaked <= 0) return 0;
  const erlaubt = Math.max(0, redTotal - target);
  const anteil = leaked / (erlaubt + 1);
  return Math.min(MAX_RISSE, Math.max(1, Math.round(anteil * MAX_RISSE * 0.85)));
}
