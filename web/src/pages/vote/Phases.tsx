// Ruhige Phasen auf dem Handy: Lobby, Medium, Intro, nach dem Schließen, Auflösung, Bilanz
// Nur Typen aus @nordlicht/shared: so kommt kein Server-Code (Schema, Rechenlogik) ins Handy-Paket
import type {
  FinalView,
  GameSummaryView,
  HintView,
  KpiView,
  MeState,
  PublicState,
  ResolutionView,
  RoundView,
} from '@nordlicht/shared';
import { formatDelta, formatValue } from '../../lib/format';
import { RolleKarte } from './RolleKarte';
import { formatSeconds, formatThousands, roundLabel } from './text';

/** Rundenangabe über dem Inhalt: "Runde 3 von 5", daneben der Monat der Geschichte bzw. "zählt nicht" */
export function RundenZeile({ round }: { round: RoundView }) {
  return (
    <p className="vt-runde">
      <span className="cap cy">{roundLabel(round)}</span>
      {round.month && <span className="vt-monat">{round.month}</span>}
      {round.practice && <span className="chip">zählt nicht</span>}
    </p>
  );
}

/** Kennung eines Rollenhinweises: dieselbe Rolle in derselben Runde wird nur einmal hervorgehoben */
export function hintKey(round: RoundView, hint: HintView): string {
  return `${round.index}:${hint.label}`;
}

export function LobbyView({ me }: { me: MeState }) {
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <h1 className="h1">Sie sind dabei, {me.name}.</h1>
        <p className="lead">Schauen Sie jetzt auf die Leinwand. Sobald die erste Runde startet, stimmen Sie hier ab.</p>
      </div>
    </div>
  );
}

/** Zwischen zwei Phasen ohne eigenen Inhalt, z. B. kurz vor dem Spiel */
export function NachVornView() {
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <h1 className="h2">Bitte nach vorn schauen.</h1>
        <p className="lead">Gleich geht es hier weiter.</p>
      </div>
    </div>
  );
}

/**
 * media: Das Medium läuft nur auf dem Beamer (spart mobiles Datenvolumen), das Handy bittet nach vorn.
 * Hat die Runde Rollenhinweise, steht der eigene darunter.
 */
export function MediaPhase({ round, hint }: { round: RoundView; hint: HintView | null }) {
  return (
    <div className="vt-phase vt-medium vt-mitte">
      <RundenZeile round={round} />
      <div className="vt-medium-text">
        <h1 className="h2">Bitte nach vorn schauen.</h1>
        <p className="lead">{hint ? 'Lesen Sie hier Ihre Rolle. Die Frage kommt gleich.' : 'Gleich geht es hier weiter.'}</p>
      </div>
      {hint && <RolleKarte hint={hint} merk={hintKey(round, hint)} />}
    </div>
  );
}

/** intro: erst nur das Szenario, darunter der eigene Rollenhinweis. Frage und Antworten kommen mit der Abstimmung. */
export function IntroView({ round, hint }: { round: RoundView; hint: HintView | null }) {
  return (
    <div className="vt-phase vt-abstimmung vt-szenario">
      <div className="vt-frage">
        <RundenZeile round={round} />
        <h1 className="h2">{round.title}</h1>
        {round.situation && <p className="vt-szenario-text">{round.situation}</p>}
      </div>
      {hint && <RolleKarte hint={hint} merk={hintKey(round, hint)} />}
      <div className="vt-aktion">
        <p className="vt-warten" role="status">
          <span className="vt-punkt" aria-hidden="true" />
          Gleich kommt die Frage.
        </p>
      </div>
    </div>
  );
}

/** Eigene Stimme als Kasten: Buchstabe und Text der Antwort */
function EigeneStimme({ round, me, klein = false }: { round: RoundView; me: MeState; klein?: boolean }) {
  const mine = me.vote ? round.options.find((o) => o.key === me.vote) : undefined;
  if (!mine) return <p className="lead vt-ohne-stimme">Sie haben nicht abgestimmt.</p>;
  return (
    <div className={`vt-wahl${klein ? ' vt-wahl-klein' : ''}`}>
      <span className="vt-ltr" aria-hidden="true">{mine.key}</span>
      <div>
        <span className="cap">Ihre Stimme</span>
        <p className="vt-wahl-text">
          <span className="sr-only">{mine.key}, </span>
          {mine.label}
        </p>
      </div>
    </div>
  );
}

/** Nach dem Schließen (revealed, reaction): nur die eigene Stimme und der Hinweis auf die Leinwand */
export function AfterVoteView({ round, me }: { round: RoundView; me: MeState }) {
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <RundenZeile round={round} />
        <EigeneStimme round={round} me={me} />
        <p className="h2">Schauen Sie auf die Leinwand, dort sehen Sie den Verlauf.</p>
      </div>
    </div>
  );
}

/** resolution: eigene Stimme, Hinweis nach vorn, darunter die passenden Stände am Karrieremarkt */
export function ResolutionPhase({ round, me, resolution }: { round: RoundView; me: MeState; resolution: ResolutionView | null }) {
  const stands = resolution?.stands ?? [];
  return (
    <div className="vt-phase vt-mitte vt-aufloesung">
      <div className="stack">
        <RundenZeile round={round} />
        <EigeneStimme round={round} me={me} klein />
      </div>
      <p className="h2 vt-aufloesung-hinweis">Schauen Sie nach vorn, dort steht die Auflösung.</p>
      {stands.length > 0 && <Staende stands={stands} />}
    </div>
  );
}

function Staende({ stands }: { stands: string[] }) {
  return (
    <section className="vt-staende" aria-labelledby="vt-staende-kopf">
      <p className="cap vt-staende-kopf" id="vt-staende-kopf">
        Passende Stände am Karrieremarkt
      </p>
      <ul className="vt-staende-liste">
        {stands.map((s) => (
          <li key={s} className="vt-stand">
            {s}
          </li>
        ))}
      </ul>
    </section>
  );
}

function KpiRows({ rows }: { rows: { kpi: KpiView; i: number; delta: number; value: number; sub: string }[] }) {
  return (
    <ul className="vt-kpis">
      {rows.map(({ kpi, i, delta, value, sub }) => (
        <li key={kpi.key} className={`vt-kpi vt-kpi-${(i % 3) + 1}`}>
          <span className="vt-kpi-marke" aria-hidden="true" />
          <span className="vt-kpi-name">
            {kpi.label}
            <span className="vt-kpi-sub">
              {sub} {formatValue(value)}
            </span>
          </span>
          <span className={`vt-delta num ${delta > 0 ? 'ist-plus' : delta < 0 ? 'ist-minus' : 'ist-null'}`}>
            {formatDelta(delta)}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface Platz {
  rank: number;
  /** "214 Haken" bzw. "8,4 s" */
  wert: string;
}

function wertText(kind: GameSummaryView['kind'], value: number): string {
  return kind === 'tap' ? `${formatThousands(value)} Haken` : formatSeconds(value);
}

/**
 * Eigener Platz in einem Spiel: aus der Top 3 der Bilanz (Spielernummer), sonst aus `me.game`,
 * falls es genau ein Spiel dieser Art gibt. Ohne Angabe null.
 */
function eigenerPlatz(g: GameSummaryView, games: GameSummaryView[], me: MeState): Platz | null {
  if (g.skipped || !g.result) return null;
  const top = me.number != null ? g.result.top.find((e) => e.number === me.number) : undefined;
  if (top) return { rank: top.rank, wert: wertText(g.kind, top.value) };
  const mine = me.game;
  if (!mine || mine.kind !== g.kind || games.filter((x) => x.kind === g.kind).length !== 1) return null;
  if (mine.kind === 'tap' && mine.rank != null) return { rank: mine.rank, wert: wertText('tap', mine.taps) };
  if (mine.kind === 'phishing' && mine.ranked && mine.rank != null && mine.totalMs != null) {
    return { rank: mine.rank, wert: wertText('phishing', mine.totalMs) };
  }
  return null;
}

function spielStand(g: GameSummaryView): string {
  if (g.skipped || !g.result) return 'nicht gespielt';
  if (g.kind === 'phishing') return g.result.success ? 'Schild gehalten' : 'Schild gebrochen';
  return g.result.success ? 'Ziel erreicht' : 'Ziel verfehlt';
}

function SpielZeilen({ games, me }: { games: GameSummaryView[]; me: MeState }) {
  return (
    <section aria-labelledby="vt-spiele-kopf">
      <p className="cap vt-kpi-kopf" id="vt-spiele-kopf">
        Spiele
      </p>
      <ul className="vt-spiele">
        {games.map((g) => {
          const platz = eigenerPlatz(g, games, me);
          return (
            <li key={g.index} className={`vt-spiel${platz ? ' hat-platz' : ''}`}>
              <span className="vt-spiel-name">
                {g.title}
                <span className="vt-kpi-sub">{spielStand(g)}</span>
              </span>
              {platz && (
                <span className="vt-spiel-platz">
                  <span className="vt-spiel-rang num">Platz {platz.rank}</span>
                  <span className="vt-kpi-sub num">{platz.wert}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function FinalPhase({ final, kpis, me }: { final: FinalView; kpis: KpiView[]; me: MeState }) {
  const rows = kpis.map((kpi, i) => {
    const value = final.values[kpi.key] ?? kpi.value;
    return { kpi, i, delta: value - kpi.start, value, sub: 'Endstand' };
  });
  const games = final.games ?? [];
  return (
    <div className="vt-phase vt-ergebnis vt-bilanz">
      <div className="stack">
        <h1 className="h1">Danke fürs Mitspielen</h1>
        {final.ending && (
          <div className="vt-ende">
            <span className="cap">Das Ende</span>
            <p className="vt-ende-titel">{final.ending.title}</p>
            <p className="vt-ende-text">{final.ending.text}</p>
          </div>
        )}
      </div>
      <section aria-label="Endstand, Veränderung seit dem Start">
        <p className="cap vt-kpi-kopf">Veränderung seit dem Start</p>
        <KpiRows rows={rows} />
      </section>
      {games.length > 0 && <SpielZeilen games={games} me={me} />}
      <p className="sm vt-fuss-hinweis">Die ganze Bilanz steht auf der Leinwand.</p>
    </div>
  );
}

export function WaitingView({ status, state }: { status: string; state: PublicState | null }) {
  const offline = status === 'offline';
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        {state && <span className="cap cy">{state.title}</span>}
        <h1 className="h2">{offline ? 'Keine Verbindung' : 'Einen Moment'}</h1>
        <p className="lead">
          {offline
            ? 'Das Spiel ist gerade nicht erreichbar. Die Seite verbindet sich von selbst neu.'
            : 'Die Verbindung zum Spiel wird aufgebaut.'}
        </p>
      </div>
    </div>
  );
}
