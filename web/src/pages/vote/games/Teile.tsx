// Kleine Bausteine, die beide Spiele teilen
import type { GameView } from '@nordlicht/shared';

/** "Spiel 1 von 2", optional mit Zusatz wie "Ergebnis" */
export function SpielKopf({ game, zusatz }: { game: GameView; zusatz?: string }) {
  return (
    <p className="vt-runde">
      <span className="cap cy">
        Spiel {game.number} von {game.total}
        {zusatz ? ` · ${zusatz}` : ''}
      </span>
    </p>
  );
}

export function HakenSymbol() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
      <path d="M4.5 12.5l5 5L19.5 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WarnSymbol() {
  return (
    <svg className="vg-warn" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
      <path className="vg-warn-grund" d="M12 2.8L1.6 21h20.8L12 2.8z" />
      <path className="vg-warn-zeichen" d="M12 9.5v5.2" strokeWidth="2.4" strokeLinecap="round" />
      <circle className="vg-warn-punkt" cx="12" cy="17.8" r="1.35" />
    </svg>
  );
}

/** Hinweis nach vorn auf die Leinwand */
export function NachVorn({ text = 'Schauen Sie nach vorn auf die Leinwand.' }: { text?: string }) {
  return <p className="vg-nach-vorn">{text}</p>;
}

/** Wer nicht mitspielt (später beigetreten) oder noch auf Spieldaten wartet */
export function Zuschauen({ warten = false }: { warten?: boolean }) {
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        {warten ? (
          <p className="vt-warten" role="status">
            <span className="vt-punkt" aria-hidden="true" />
            Einen Moment.
          </p>
        ) : (
          <>
            <h1 className="h2">Das Spiel läuft schon.</h1>
            <p className="lead">Beim nächsten Spiel sind Sie dabei. Bis dahin: Schauen Sie nach vorn auf die Leinwand.</p>
          </>
        )}
      </div>
    </div>
  );
}
