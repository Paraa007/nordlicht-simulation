// Inhalte der einzelnen Phasen. Alle Komponenten sind rein: sie zeigen nur, was im Zustand steht.
import type { PublicState } from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { FitChart } from './FitChart';
import { KpiMark } from './Parts';
import { QrCode } from './QrCode';
import { useFit } from './useFit';
import { ShareRows } from '../../components/ShareRows';
import { VoteBars } from '../../components/VoteBars';
import { deltaClass, kpiClass, textKey, totalRounds, typedJoinAddress, visibleCounts } from './text';

/* ---------- Lobby ---------- */

export function LobbyPhase({ state, joinUrl }: { state: PublicState; joinUrl: string | null }) {
  // Das Publikum sieht keine Personenzahl, nur ob schon jemand dabei ist
  const someone = state.playerCount > 0;
  const address = typedJoinAddress(joinUrl);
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
          <QrCode value={joinUrl} size={440} margin={4} />
        ) : (
          <div className="scr-qr scr-qr-leer scr-qr-gross">Der Code wird geladen.</div>
        )}
        {/* Ohne Kamera: Adresse abtippen und den Session-Code eingeben (kein Passwort auf der Leinwand) */}
        <div className="scr-lobby-code">
          <p className="scr-lobby-code-zeile">
            <span className="scr-lobby-code-wort">Session-Code</span>
            <b className="scr-lobby-code-wert num">{state.sessionCode}</b>
          </p>
          <p className="scr-lobby-code-weg">
            Oder {address ? <b className="scr-lobby-adresse">{address}</b> : '/vote'} öffnen und Code eingeben
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------- intro, voting, revealed, reaction ----------
   Die Rundenangabe steht in der Kopfzeile (RoundMark in Screen.tsx). Je Phase genau eine Hauptaussage:
   intro das Szenario, voting die Frage, revealed das Ergebnis neben dem Verlauf. */

/** intro: nur das Szenario, groß und ruhig. Frage und Optionen kommen erst mit der Abstimmung. */
export function ScenarioPhase({ state }: { state: PublicState }) {
  const round = state.round;
  // Lange Texte: erst umbrechen, dann kleiner, nie abschneiden
  const fit = useFit<HTMLDivElement>(`szenario|${textKey(state)}`);
  if (!round) return null;
  return (
    <div ref={fit.ref} style={fit.style} className="scr-flaeche">
      <section className="scr-zentriert scr-szenario" aria-labelledby="scr-t-szenario">
        <p className="scr-bereich">Situation</p>
        <h1 className="scr-szenario-titel" id="scr-t-szenario">
          {round.title}
        </h1>
        <p className="scr-szenario-text">{round.situation}</p>
      </section>
    </div>
  );
}

/**
 * voting: groß die Frage, darunter die Optionen als gleich hohe Karten in einem festen Raster:
 * Buchstabe, Text mit Balken, rechts der Anteil in Prozent (keine Personenzahlen).
 */
export function QuestionPhase({ state }: { state: PublicState }) {
  const round = state.round;
  const counts = visibleCounts(state);
  const fit = useFit<HTMLDivElement>(`frage|${textKey(state)}`);
  if (!round) return null;
  return (
    <div ref={fit.ref} style={fit.style} className="scr-flaeche">
      <section className="scr-zentriert scr-frage" aria-labelledby="scr-t-frage">
        <div className="scr-frage-kopf">
          <p className="scr-bereich">Frage · {round.title}</p>
          <h1 className="scr-frage-titel" id="scr-t-frage">
            {round.question}
          </h1>
        </div>
        <div className="scr-optionen">
          <VoteBars options={round.options} counts={counts} anzeige="prozent" />
        </div>
      </section>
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
  const fit = useFit<HTMLDivElement>(`ergebnis|${textKey(state)}`);
  return (
    <div className="scr-runde">
      <div className="scr-verlauf-raster">
        <div ref={fit.ref} style={fit.style} className="scr-flaeche scr-ergebnis-flaeche">
          <section className="scr-zentriert scr-ergebnis" aria-labelledby="scr-t-ergebnis">
            <p className="scr-bereich" id="scr-t-ergebnis">
              Ergebnis der Abstimmung
            </p>
            {round && <h1 className="scr-ergebnis-frage">{round.question}</h1>}
            {round && (
              <div className="scr-optionen">
                <VoteBars options={round.options} counts={null} shares={shares} anzeige="prozent" />
              </div>
            )}
            {noVotes && <p className="scr-ergebnis-hinweis">Keine Stimmen, die Werte bleiben.</p>}
          </section>
        </div>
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
