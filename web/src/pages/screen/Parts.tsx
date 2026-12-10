// Kleine Bausteine, die mehrere Phasen teilen
import type { KpiView, OptionKey } from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { QrCode } from './QrCode';
import { deltaClass, kpiClass } from './text';

/** Buchstabe einer Option als Kachel */
export function Letter({ k, size = 'm', className }: { k: OptionKey | null; size?: 's' | 'm' | 'l'; className?: string }) {
  return (
    <span className={`scr-ltr scr-ltr-${size}${k ? '' : ' ist-leer'}${className ? ` ${className}` : ''}`} aria-label={k ? undefined : 'übersprungen'}>
      {k ?? '–'}
    </span>
  );
}

/** Farbmarke einer Kennzahl, gleiche Farbe wie ihre Linie im Diagramm */
export function KpiMark() {
  return <i className="scr-marke" aria-hidden="true" />;
}

/** Ecke oben rechts in allen Phasen außer der Lobby: kleiner QR-Code */
export function JoinCorner({ joinUrl, offline }: { joinUrl: string | null; offline?: boolean }) {
  return (
    <div className="scr-ecke">
      <div className="scr-ecke-text">
        {offline ? (
          <span className="scr-ecke-offline">Verbindung unterbrochen</span>
        ) : (
          <>
            <span className="scr-ecke-frage">Noch nicht dabei?</span>
            <span className="scr-ecke-hinweis">Code scannen</span>
          </>
        )}
      </div>
      {joinUrl ? <QrCode value={joinUrl} size={128} margin={3} /> : <div className="scr-qr scr-qr-leer scr-qr-klein" />}
    </div>
  );
}

/** Leere Ecke gleicher Höhe, damit das Logo beim Phasenwechsel nicht springt */
export function EmptyCorner() {
  return <div className="scr-ecke" aria-hidden="true" />;
}

/** Ecke oben rechts in der Lobby: Session-Code */
export function SessionCorner({ code, offline }: { code: string; offline?: boolean }) {
  return (
    <div className="scr-ecke scr-ecke-code">
      <span className="scr-ecke-hinweis">{offline ? 'Verbindung unterbrochen' : 'Session-Code'}</span>
      <span className="scr-ecke-wert num">{code}</span>
    </div>
  );
}

/** Schmale Leiste mit dem aktuellen Stand, wenn das Diagramm nicht zu sehen ist */
export function KpiStrip({ kpis, practice }: { kpis: KpiView[]; practice: boolean }) {
  return (
    <div className="scr-leiste" aria-label="Aktueller Stand der Kennzahlen">
      <span className="scr-leiste-titel">{practice ? 'Probestand' : 'Stand'}</span>
      {kpis.map((k, i) => (
        <span key={k.key} className={`scr-leiste-kpi ${kpiClass(i)}`}>
          <KpiMark />
          <span className="scr-leiste-name">{k.label}</span>
          <b className="scr-leiste-wert num">{formatValue(k.value)}</b>
          <span className={`scr-leiste-delta num ${deltaClass(k.delta)}`}>{formatDelta(k.delta)}</span>
        </span>
      ))}
      <span className="scr-leiste-fuss">seit Start</span>
    </div>
  );
}
