// Kleine Bausteine, die mehrere Phasen teilen
import type { RoundView } from '@nordlicht/shared';
import { QrCode } from './QrCode';
import { Wechseltext } from '../../components/Wechseltext';
import { roundLabel } from './text';

/** Farbmarke einer Kennzahl, gleiche Farbe wie ihre Linie im Diagramm */
export function KpiMark() {
  return <i className="scr-marke" aria-hidden="true" />;
}

/** Rundenangabe in der Kopfzeile, rechts neben dem Logo: "Runde 2 von 5" bzw. "Proberunde" mit "zählt nicht" */
export function RoundMark({ round }: { round: RoundView }) {
  return (
    <p className="scr-rundenmarke">
      {/* Beim Rundenwechsel gleitet die alte Angabe nach oben hinaus, die neue kommt von unten */}
      <Wechseltext className="scr-rundenmarke-text" text={roundLabel(round)} />
      {round.practice && <span className="scr-badge">zählt nicht</span>}
    </p>
  );
}

/** Ecke oben rechts in allen Phasen außer der Lobby: klein und zurückgenommen der QR-Code */
export function JoinCorner({ joinUrl, offline }: { joinUrl: string | null; offline?: boolean }) {
  return (
    <div className="scr-ecke">
      {offline ? (
        <span className="scr-ecke-offline">Verbindung unterbrochen</span>
      ) : (
        <span className="scr-ecke-frage">Noch nicht dabei?</span>
      )}
      {joinUrl ? <QrCode value={joinUrl} size={112} margin={3} /> : <div className="scr-qr scr-qr-leer scr-qr-klein" />}
    </div>
  );
}

/** Leere Ecke gleicher Höhe, damit das Logo beim Phasenwechsel nicht springt */
export function EmptyCorner({ offline }: { offline?: boolean } = {}) {
  return (
    <div className="scr-ecke" aria-hidden={offline ? undefined : true}>
      {offline && <span className="scr-ecke-offline">Verbindung unterbrochen</span>}
    </div>
  );
}
