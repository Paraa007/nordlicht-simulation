// Kleine Bausteine, die mehrere Phasen teilen
import { QrCode } from './QrCode';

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
