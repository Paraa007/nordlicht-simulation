// Inhalte der einzelnen Phasen. Alle Komponenten sind rein: sie zeigen nur, was im Zustand steht.
import type { FinalView, GameSummaryView, HeadlineView, PublicState } from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { FitChart } from './FitChart';
import { KpiMark } from './Parts';
import { QrCode } from './QrCode';
import { useFit } from './useFit';
import { ShareRows } from '../../components/ShareRows';
import { VoteBars } from '../../components/VoteBars';
import { AufLeinwand, TonFreigabeHinweis, TonGesperrt } from './media/Buehne';
import { MediaStage } from './media/MediaStage';
import { VideoBuehne } from './media/Video';
import { ZeitungsKopf } from './media/Zeitung';
import {
  HINT_LINE,
  STANDS_TITLE,
  chartSlots,
  deltaClass,
  gameOutcome,
  kpiClass,
  textKey,
  topValue,
  totalRounds,
  typedJoinAddress,
  visibleCounts,
} from './text';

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
        <p className="scr-lobby-auf">Scannen Sie den Code mit Ihrem Handy und geben Sie Ihren Vornamen ein.</p>
        <p className={`scr-zaehler${someone ? ' ist-dabei' : ''}`} aria-live="polite">
          {someone ? 'Die Ersten sind dabei' : 'Noch niemand dabei'}
        </p>
        {/* Nur für die Moderation am Beamer-Rechner: Browser spielen Ton erst nach einer Bedienung */}
        <TonFreigabeHinweis />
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

/* ---------- media ----------
   Unter der Kopfzeile nur das Medium der Runde, groß. */

export function MediaPhase({ state }: { state: PublicState }) {
  if (!state.media) return null;
  return <MediaStage media={state.media} play={state.mediaPlay} month={state.round?.month ?? null} />;
}

/* ---------- intro, voting, revealed, reaction ----------
   Die Rundenangabe steht in der Kopfzeile (RoundMark in Screen.tsx). Je Phase genau eine Hauptaussage:
   intro das Szenario, voting die Frage, revealed das Ergebnis neben dem Verlauf. */

/** Rollenhinweise: Die Texte stehen nur auf den Handys, der Beamer sagt nur, dass es sie gibt */
function HinweisZeile() {
  return (
    <p className="scr-hinweiszeile">
      <svg className="scr-hinweiszeile-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6.5" y="2.5" width="11" height="19" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M10.5 18.5h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {HINT_LINE}
    </p>
  );
}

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
        {round.hasHints && <HinweisZeile />}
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
          {round.hasHints && <HinweisZeile />}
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
          <FitChart
            history={state.history}
            kpis={state.kpis}
            slots={chartSlots(state)}
            totalRounds={totalRounds(state)}
            labelSize={50}
            axisSize={30}
          />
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

/* ---------- resolution ----------
   Bereichsmarke „Auflösung“, Rundentitel, groß der Text, darunter die Stichpunkte, unten die passenden
   Stände am Karrieremarkt. Hat die Auflösung nur Stände, tragen Titel und Stände die Folie allein. */

export function ResolutionPhase({ state }: { state: PublicState }) {
  const res = state.resolution;
  const round = state.round;
  const fit = useFit<HTMLDivElement>(
    `aufloesung|${round?.index}|${res?.text}|${res?.points.join('|')}|${res?.stands.join('|')}`,
    0.6,
  );
  if (!res) return null;
  const nurStaende = !res.text && res.points.length === 0;
  return (
    <div ref={fit.ref} style={fit.style} className="scr-flaeche">
      <section className={`scr-zentriert scr-aufloesung${nurStaende ? ' nur-staende' : ''}`} aria-labelledby="scr-t-aufloesung">
        <p className="scr-aufloesung-kopf">
          <span className="scr-aufloesung-marke" id="scr-t-aufloesung">
            Auflösung
          </span>
          {round && !nurStaende && <span className="scr-aufloesung-runde">{round.title}</span>}
        </p>
        {nurStaende && round && <h1 className="scr-aufloesung-titel">{round.title}</h1>}
        {res.text && <h1 className="scr-aufloesung-text">{res.text}</h1>}
        {res.points.length > 0 && (
          <div className="scr-punkte">
            {res.pointsTitle && <h2 className="scr-punkte-titel">{res.pointsTitle}</h2>}
            <ol className="scr-punkte-liste">
              {res.points.map((p, i) => (
                <li key={i} className="scr-punkt">
                  <span className="scr-punkt-nr num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {res.stands.length > 0 && <StaendeListe stands={res.stands} />}
      </section>
    </div>
  );
}

/** Passende Stände am Karrieremarkt als gut lesbare Marken */
export function StaendeListe({ stands }: { stands: string[] }) {
  return (
    <div className="scr-staende">
      <h2 className="scr-staende-titel">{STANDS_TITLE}</h2>
      <ul className="scr-staende-liste">
        {stands.map((s) => (
          <li key={s} className="scr-stand">
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- final ----------
   Oben die Schlagzeile im Zeitungs-Look und daneben die Siegerehrung der Spiele, darunter wie bisher
   Verlauf und „Ihre Abstimmungen“, unten der Endstand. Das Abschluss-Video liegt beim Abspielen über
   der ganzen Leinwand, nach „Stopp“ steht wieder die Bilanz da. */

/** Ihre Abstimmungen: je gewerteter Runde die Verteilung der Stimmen, übersprungene Runden als „übersprungen“ */
function RoundList({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  return (
    <section className="scr-abstimmungen" aria-labelledby="scr-t-abstimmungen">
      <h2 className="scr-cap" id="scr-t-abstimmungen">
        Ihre Abstimmungen
      </h2>
      <ShareRows rounds={f.rounds} size="screen" labelledBy="scr-t-abstimmungen" />
    </section>
  );
}

/** Schlagzeile der Bilanz wie eine Zeitungsseite: Zeitungskopf, darunter groß die Schlagzeile */
function Schlagzeile({ headline, ending }: { headline: HeadlineView; ending: FinalView['ending'] }) {
  return (
    <article className="scr-zeitung" aria-label={`${headline.source}: ${headline.title}`}>
      <ZeitungsKopf paper={headline.source} edition="Online-Ausgabe" zeit="Jahresrückblick" klein />
      <h1 className="scr-zeitung-titel">{headline.title}</h1>
      {ending && <p className="scr-zeitung-unter">{ending.title}</p>}
    </article>
  );
}

/** Siegerehrung: je gespieltem Spiel Titel, Erfolg, Platz 1 groß, Plätze 2 und 3 klein */
function Siegerehrung({ games }: { games: GameSummaryView[] }) {
  return (
    <section className="scr-sieger" aria-labelledby="scr-t-sieger">
      <h2 className="scr-cap" id="scr-t-sieger">
        Siegerehrung
      </h2>
      <ol className="scr-sieger-liste">
        {games.map((g) => {
          const r = g.result!;
          const erster = g.winner ?? r.top[0] ?? null;
          const weitere = r.top.filter((e) => e !== erster && e.rank > 1).slice(0, 2);
          return (
            <li key={g.index} className="scr-sieger-spiel">
              <p className="scr-sieger-kopf">
                <span className="scr-sieger-titel">{g.title}</span>
                <span className={`scr-sieger-erfolg ${r.success ? 'ist-ja' : 'ist-nein'}`}>{gameOutcome(g.kind, r)}</span>
              </p>
              {erster ? (
                <div className="scr-sieger-zeile">
                  <div className="scr-sieger-erster">
                    <p className="scr-sieger-person">
                      <span className="scr-sieger-platz num" aria-label="Platz 1">
                        1
                      </span>
                      <b className="scr-sieger-name">{erster.name}</b>
                      <span className="scr-sieger-nr">Nr. {erster.number}</span>
                    </p>
                    <p className="scr-sieger-wert num">{topValue(g.kind, erster)}</p>
                  </div>
                  {weitere.length > 0 && (
                    <ol className="scr-sieger-weitere">
                      {weitere.map((e) => (
                        <li key={e.rank}>
                          <span className="scr-sieger-rang num">{e.rank}.</span> {e.name}{' '}
                          <span className="scr-sieger-wert-klein num">{topValue(g.kind, e)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : (
                <p className="scr-sieger-leer">Ohne Platzierung</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function FinalPhase({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  const rounds = totalRounds(state);
  const games = f.games.filter((g) => !g.skipped && g.result);
  const media = f.media;
  const bilanz = `Bilanz nach ${rounds === 1 ? 'einer Runde' : `${rounds} Runden`}`;
  return (
    <div className="scr-final">
      <div className="scr-final-oben">
        {f.headline ? (
          <Schlagzeile headline={f.headline} ending={f.ending} />
        ) : f.ending ? (
          <header className="scr-final-kopf">
            <p className="scr-eyebrow">{bilanz}</p>
            <h1 className="scr-ende-titel">{f.ending.title}</h1>
            <p className="scr-ende-text">{f.ending.text}</p>
          </header>
        ) : (
          <h1 className="scr-ende-titel">{bilanz}</h1>
        )}
      </div>
      <div className="scr-final-mitte">
        <FitChart
          className="scr-chart-final"
          history={state.history}
          kpis={state.kpis}
          slots={chartSlots(state)}
          totalRounds={rounds}
          labelSize={40}
          axisSize={28}
        />
        <div className="scr-final-rechts">
          {games.length > 0 && <Siegerehrung games={games} />}
          <RoundList state={state} />
        </div>
      </div>
      <div className="scr-endstand" aria-label="Endstand der Kennzahlen, Veränderung seit Start">
        <p className="scr-endstand-titel">
          Endstand<span>seit Start</span>
        </p>
        <ul className="scr-endstand-liste">
          {state.kpis.map((k, i) => {
            const v = f.values[k.key] ?? k.value;
            return (
              <li key={k.key} className={`scr-endstand-kpi ${kpiClass(i)}`}>
                <span className="scr-endstand-name">
                  <KpiMark />
                  {k.label}
                </span>
                <span className="scr-endstand-zahlen">
                  <b className="scr-endstand-wert num">{formatValue(v)}</b>
                  <span className={`scr-endstand-delta num ${deltaClass(v - k.start)}`}>{formatDelta(v - k.start)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {/* Abschluss-Video: nur beim Abspielen sichtbar, dann über der ganzen Leinwand */}
      {media?.kind === 'video' && <VideoBuehne media={media} play={state.mediaPlay} inline={false} />}
      {media && media.kind !== 'video' && state.mediaPlay.playing && (
        <AufLeinwand>
          <div className="md-vollbild ist-an ist-karte">
            <MediaStage media={media} play={state.mediaPlay} />
          </div>
        </AufLeinwand>
      )}
      <TonGesperrt />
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
