// Inhalte der einzelnen Phasen. Alle Komponenten sind rein: sie zeigen nur, was im Zustand steht.
import type { DecisionView, PublicState } from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { FitChart } from './FitChart';
import { KpiMark, Letter } from './Parts';
import { QrCode } from './QrCode';
import { deltaClass, hasPracticeSlot, kpiClass, roundLabel, roundStatus, totalRounds } from './text';

/* ---------- Lobby ---------- */

export function LobbyPhase({ state, joinUrl }: { state: PublicState; joinUrl: string | null }) {
  // Das Publikum sieht keine Personenzahl, nur ob schon jemand dabei ist
  const someone = state.playerCount > 0;
  return (
    <div className="scr-lobby">
      <div className="scr-lobby-links">
        <p className="scr-eyebrow">Mandant: {state.client}</p>
        <h1 className="scr-lobby-titel">{state.title}</h1>
        <p className="scr-lobby-auf">Scannt den Code mit eurem Handy und gebt euren Vornamen ein.</p>
        <p className={`scr-zaehler${someone ? ' ist-dabei' : ''}`} aria-live="polite">
          {someone ? 'Die Ersten sind dabei' : 'Noch niemand dabei'}
        </p>
      </div>
      <div className="scr-lobby-qr">
        {joinUrl ? (
          <QrCode value={joinUrl} size={620} margin={4} />
        ) : (
          <div className="scr-qr scr-qr-leer scr-qr-gross">Der Code wird geladen.</div>
        )}
      </div>
    </div>
  );
}

/* ---------- intro, voting, closed, revealed, reaction ---------- */

/**
 * Eine Runde auf dem Beamer: schlanke Kopfzeile und darunter der Verlauf über die ganze Breite.
 * Alle Phasen einer Runde und alle Runden nutzen dieselbe Komponente, damit das Diagramm
 * eingehängt bleibt und der neue Punkt in revealed aus dem alten heraus wächst.
 */
export function RoundPhase({ state }: { state: PublicState }) {
  const round = state.round;
  return (
    <div className="scr-runde">
      <header className="scr-kopfzeile">
        {round && (
          <>
            <p className="scr-kopfzeile-runde">
              {roundLabel(round)}
              {round.practice && <span className="scr-badge">zählt nicht</span>}
            </p>
            <span className="scr-eyebrow-trenner" aria-hidden="true" />
            <h1 className="scr-kopfzeile-frage">{round.question}</h1>
          </>
        )}
        <p className="scr-kopfzeile-status" aria-live="polite">
          {roundStatus(state)}
        </p>
      </header>
      <FitChart
        history={state.history}
        kpis={state.kpis}
        totalRounds={totalRounds(state)}
        practice={hasPracticeSlot(state)}
        labelSize={60}
        axisSize={36}
      />
    </div>
  );
}

/* ---------- final ---------- */

/** Liste der Entscheidungen: eine Zeile pro gewerteter Runde, übersprungene Runden als „übersprungen“ */
function DecisionList({ decisions }: { decisions: DecisionView[] }) {
  return (
    <section className="scr-entscheidungen" aria-labelledby="scr-t-entscheidungen">
      <h2 className="scr-cap" id="scr-t-entscheidungen">
        Eure Entscheidungen
      </h2>
      <ol className="scr-entscheidungen-liste">
        {decisions.map((d) => (
          <li key={d.number} className={`scr-entscheidung${d.option ? '' : ' ist-uebersprungen'}`}>
            <span className="scr-entscheidung-runde">Runde {d.number}</span>
            {d.option ? (
              <>
                <Letter k={d.option} />
                <span className="scr-entscheidung-titel">{d.label}</span>
              </>
            ) : (
              <span className="scr-entscheidung-titel">übersprungen</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function FinalPhase({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  const rounds = totalRounds(state);
  return (
    <div className="scr-final">
      <header className="scr-final-kopf">
        <p className="scr-eyebrow">Bilanz nach {rounds === 1 ? 'einer Runde' : `${rounds} Runden`}</p>
        <h1 className="scr-ende-titel">{f.ending.title}</h1>
        <p className="scr-ende-text">{f.ending.text}</p>
      </header>
      <div className="scr-final-mitte">
        <FitChart
          className="scr-chart-final"
          history={state.history}
          kpis={state.kpis}
          totalRounds={rounds}
          practice={hasPracticeSlot(state)}
          labelSize={46}
          axisSize={30}
        />
        <div className="scr-final-rechts">
          <DecisionList decisions={f.decisions} />
        </div>
      </div>
      <div className="scr-leiste scr-leiste-ende" aria-label="Endstand der Kennzahlen, Veränderung seit Start">
        <span className="scr-leiste-titel">Endstand</span>
        {state.kpis.map((k, i) => {
          const v = f.values[k.key] ?? k.value;
          return (
            <span key={k.key} className={`scr-leiste-kpi ${kpiClass(i)}`}>
              <KpiMark />
              <span className="scr-leiste-name">{k.label}</span>
              <b className="scr-leiste-wert num">{formatValue(v)}</b>
              <span className={`scr-leiste-delta num ${deltaClass(v - k.start)}`}>{formatDelta(v - k.start)}</span>
            </span>
          );
        })}
        <span className="scr-leiste-fuss">seit Start</span>
      </div>
    </div>
  );
}

/* ---------- ohne Zustand ---------- */

export function WaitingView({ offline }: { offline?: boolean }) {
  return (
    <div className="scr-warten">
      <p className="scr-warten-titel">Gleich geht es los</p>
      <p className="scr-warten-text">
        {offline ? 'Keine Verbindung zum Spiel. Wir versuchen es weiter.' : 'Die Verbindung zum Spiel wird aufgebaut.'}
      </p>
    </div>
  );
}
