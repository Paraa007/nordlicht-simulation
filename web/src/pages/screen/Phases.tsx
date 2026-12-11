// Inhalte der einzelnen Phasen. Alle Komponenten sind rein: sie zeigen nur, was im Zustand steht.
import type { PublicState } from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { FitChart } from './FitChart';
import { KpiMark } from './Parts';
import { QrCode } from './QrCode';
import { useFit } from './useFit';
import { ShareRows } from '../../components/ShareRows';
import { VoteBars } from '../../components/VoteBars';
import { deltaClass, kpiClass, roundLabel, roundStatus, textKey, totalRounds, visibleCounts } from './text';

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

/* ---------- intro, voting, revealed, reaction ---------- */

/** Kopfzeile jeder Runde: "Runde 2 von 5" bzw. "Proberunde" mit "zählt nicht", rechts ein kurzer Status */
function RoundHeader({ state }: { state: PublicState }) {
  const round = state.round;
  return (
    <header className="scr-kopfzeile">
      {round && (
        <p className="scr-kopfzeile-runde">
          {roundLabel(round)}
          {round.practice && <span className="scr-badge">zählt nicht</span>}
        </p>
      )}
      <p className="scr-kopfzeile-status" aria-live="polite">
        {roundStatus(state)}
      </p>
    </header>
  );
}

/**
 * intro und voting: Situation, groß die Frage und darunter die Optionen. In voting wächst
 * je Option ein Balken mit dem Anteil in Prozent (keine Personenzahlen). Im intro stehen die Balken
 * schon unsichtbar da, damit beim Öffnen der Abstimmung nichts verrutscht.
 */
export function QuestionPhase({ state }: { state: PublicState }) {
  const round = state.round;
  const counts = visibleCounts(state);
  // Lange Texte: erst umbrechen, dann kleiner, nie abschneiden
  const fit = useFit<HTMLDivElement>(textKey(state));
  return (
    <div className="scr-runde">
      <RoundHeader state={state} />
      {round && (
        <div ref={fit.ref} style={fit.style} className="scr-frage">
          <div className="scr-frage-text">
            <p className="scr-situation">{round.situation}</p>
            <h1 className="scr-frage-titel">{round.question}</h1>
          </div>
          <div className={`scr-optionen${counts ? '' : ' ist-ohne-balken'}`}>
            <VoteBars options={round.options} counts={counts} anzeige="prozent" />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * revealed (und reaction): links schmal das Ergebnis der Abstimmung, je Option der Anteil in Prozent,
 * keine Option hervorgehoben; rechts groß der Verlauf. Jede Stimme wirkt anteilig auf die Kennzahlen. Das Diagramm wird hier neu eingehängt; der neue Punkt der Runde wächst
 * dabei aus dem vorigen heraus. Die Proberunde hat keinen Punkt: Das Diagramm bleibt im Startzustand.
 */
export function ResultPhase({ state }: { state: PublicState }) {
  const round = state.round;
  const shares = state.reveal?.shares ?? null;
  // Ohne Stimmen stehen alle Anteile auf 0, die Kennzahlen bleiben
  const noVotes = !!shares && shares.every((s) => s.percent === 0);
  const practice = !!round?.practice;
  const fit = useFit<HTMLElement>(textKey(state));
  return (
    <div className="scr-runde">
      <RoundHeader state={state} />
      <div className="scr-verlauf-raster">
        <section ref={fit.ref} style={fit.style} className="scr-ergebnis" aria-labelledby="scr-t-ergebnis">
          <h2 className="scr-cap" id="scr-t-ergebnis">
            Ergebnis der Abstimmung
          </h2>
          {round && <p className="scr-ergebnis-frage">{round.question}</p>}
          {round && <VoteBars options={round.options} counts={null} shares={shares} anzeige="prozent" />}
          {noVotes && <p className="scr-ergebnis-hinweis">Keine Stimmen, die Werte bleiben.</p>}
        </section>
        <div className="scr-verlauf">
          <FitChart history={state.history} kpis={state.kpis} totalRounds={totalRounds(state)} labelSize={50} axisSize={30} />
          {practice && (
            <div className="scr-verlauf-probe">
              <p className="scr-verlauf-probe-titel">Proberunde, zählt nicht</p>
              <p className="scr-verlauf-probe-text">Der Verlauf beginnt mit Runde 1.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- final ---------- */

/** Eure Abstimmungen: je gewerteter Runde die Verteilung der Stimmen, übersprungene Runden als „übersprungen“ */
function RoundList({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  return (
    <section className="scr-abstimmungen" aria-labelledby="scr-t-abstimmungen">
      <h2 className="scr-cap" id="scr-t-abstimmungen">
        Eure Abstimmungen
      </h2>
      <ShareRows rounds={f.rounds} size="screen" labelledBy="scr-t-abstimmungen" />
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
          labelSize={46}
          axisSize={30}
        />
        <div className="scr-final-rechts">
          <RoundList state={state} />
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
