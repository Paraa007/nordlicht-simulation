import type { ControlGameView, GameKind, GameLive, KpiView, PublicState, TopEntry } from '@nordlicht/shared';
import { formatDelta } from '../../lib/format';
import { useJetzt } from './useJetzt';
import { gameKindLabel, successLabel, topValue, zahl } from './text';

export interface GameBlockProps {
  state: PublicState;
  game: ControlGameView;
  /** Live-Kanal `game` (etwa fünfmal pro Sekunde); gilt nur, wenn index passt */
  live: GameLive | null;
  /** Serverzeit ≈ Date.now() + serverOffset */
  serverOffset: number;
  /** Rangliste im Block zeigen (Handy); auf dem Laptop steht sie als GameRanking in der rechten Spalte */
  showRanking?: boolean;
}

/** "Sieger:in Spiel 1: Mia, Spieler 7" */
export function winnerLine(number: number, top: TopEntry): string {
  return `Sieger:in Spiel ${number}: ${top.name}, Spieler ${top.number}`;
}

/** Platz 1 groß, Platz 2 und 3 kleiner darunter. Für Ergebnis und Bilanz. */
export function Podium({ kind, gameNumber, top, live = false }: { kind: GameKind; gameNumber: number; top: TopEntry[]; live?: boolean }) {
  const [first, ...rest] = top;
  if (!first) {
    return (
      <p className="ctl-notiz">
        {live ? 'Noch niemand auf der Rangliste.' : 'Keine Platzierung, niemand kam in die Rangliste.'}
      </p>
    );
  }
  return (
    <div className="ctl-podest">
      <p className="ctl-sieger">
        <span className="ctl-sieger-marke">{live ? 'Platz 1 gerade' : `Sieger:in Spiel ${gameNumber}`}</span>
        <span className="ctl-sieger-name">
          {first.name}, <span className="num">Spieler {first.number}</span>
        </span>
        <span className="ctl-sieger-wert num">{topValue(kind, first.value)}</span>
      </p>
      {rest.length > 0 && (
        <ol className="ctl-plaetze" start={2}>
          {rest.map((t) => (
            <li key={t.number}>
              <span className="ctl-platz num">{t.rank}.</span> {t.name}, <span className="num">Spieler {t.number}</span>
              <span className="ctl-platz-wert num">{topValue(kind, t.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function effectsLine(effects: Record<string, number>, kpis: KpiView[]): string {
  const parts = kpis.filter((k) => effects[k.key]).map((k) => `${k.label} ${formatDelta(effects[k.key] ?? 0)}`);
  return parts.length ? parts.join(', ') : 'keine';
}

function rankingTitle(state: PublicState, game: ControlGameView): string {
  if (state.phase === 'game_result') return 'Für die Preisübergabe';
  return game.kind === 'tap' ? 'Top 3 gerade' : 'Schnellste fertige Läufe';
}

/** Rangliste als eigener Block (Laptop, rechte Spalte): live die Spitze, nach dem Ende die Sieger:innen */
export function GameRanking({ state, game }: { state: PublicState; game: ControlGameView }) {
  if (state.phase !== 'game_live' && state.phase !== 'game_result') return null;
  const result = state.phase === 'game_result' ? game.result : null;
  if (state.phase === 'game_result' && !result) return null;
  return (
    <section className="ctl-block ctl-rangliste" aria-labelledby="ctl-t-rangliste">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-rangliste">
          {rankingTitle(state, game)}
        </h2>
        <span className="ctl-spiel-art">Spiel {game.number}</span>
      </div>
      <Podium kind={game.kind} gameNumber={game.number} top={result ? result.top : game.top} live={!result} />
    </section>
  );
}

/** Spielblock in game_intro, game_live und game_result */
export function GameBlock({ state, game, live, serverOffset, showRanking = true }: GameBlockProps) {
  const phase = state.phase;
  const running = phase === 'game_live';
  const now = useJetzt(running) + serverOffset;

  const l = live && live.index === game.index ? live : null;
  const participants = l?.participants ?? game.participants;
  const target = l?.target ?? game.target;
  const value = l?.value ?? game.value;
  const leaked = l?.leaked ?? game.leaked;
  const done = l?.done ?? game.done;
  const startsAt = l?.startsAt ?? game.startsAt;
  const endsAt = l?.endsAt ?? game.endsAt;
  const redTotal = state.game?.index === game.index ? state.game.redTotal : null;
  const tap = game.kind === 'tap';
  const result = game.result;

  const countdown = running && startsAt !== null && now < startsAt;
  const over = running && (l?.over || (endsAt !== null && now >= endsAt));
  const restMs = endsAt !== null ? Math.max(0, endsAt - Math.max(now, startsAt ?? now)) : null;
  const fill = target > 0 ? Math.min(1, value / target) : 0;

  return (
    <section className={`ctl-block ctl-spiel ist-${phase}`} aria-labelledby="ctl-t-spiel">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-spiel">
          Spiel {game.number}: {game.title}
        </h2>
        <span className="ctl-zaehlung ctl-spiel-art">{gameKindLabel(game.kind)}</span>
      </div>

      {phase === 'game_intro' && (
        <>
          <dl className="ctl-werte">
            <div>
              <dt>Jetzt dabei</dt>
              <dd className="num">{zahl(participants)}</dd>
            </div>
            <div>
              <dt>{tap ? 'Ziel (Vorschau)' : 'Nötig fürs Schild (Vorschau)'}</dt>
              <dd className="num">
                {zahl(target)}
                <small>{tap ? ' Haken' : redTotal !== null ? ` von ${zahl(redTotal)} Meldungen` : ' Meldungen'}</small>
              </dd>
            </div>
          </dl>
          <p className="ctl-notiz">
            Das Ziel richtet sich nach allen, die beim Start dabei sind. Wer später beitritt, spielt nicht mit.
          </p>
        </>
      )}

      {phase === 'game_live' && (
        <>
          <p className={`ctl-spiel-lage${over ? ' ist-aus' : countdown ? ' ist-countdown' : ''}`} role="status">
            {countdown
              ? `Countdown: ${Math.max(1, Math.ceil((startsAt! - now) / 1000))}`
              : over
                ? 'Zeit um, die Auswertung folgt gleich'
                : 'Läuft'}
          </p>
          <div className="ctl-spiel-stand">
            <p className="ctl-spiel-zahl num">
              {zahl(value)}
              <small> von {zahl(target)}</small>
            </p>
            <p className="ctl-spiel-zahl-text">{tap ? 'Haken gesammelt' : 'rote Meldungen abgewehrt'}</p>
            <i className="ctl-spiel-balken" aria-hidden="true">
              <b style={{ transform: `scaleX(${Math.round(fill * 1000) / 1000})` }} />
            </i>
          </div>
          <dl className="ctl-werte">
            <div>
              <dt>Restzeit</dt>
              <dd className="num">{restMs === null ? 'offen' : `${Math.ceil(restMs / 1000)} s`}</dd>
            </div>
            <div>
              <dt>Teilnehmende</dt>
              <dd className="num">{zahl(participants)}</dd>
            </div>
            {!tap && (
              <>
                <div>
                  <dt>Durchgekommen</dt>
                  <dd className="num">{zahl(leaked)}</dd>
                </div>
                <div>
                  <dt>Fertig</dt>
                  <dd className="num">
                    {zahl(done)}
                    <small> von {zahl(participants)}</small>
                  </dd>
                </div>
              </>
            )}
          </dl>
          {showRanking && (
            <>
              <h3 className="ctl-unter">{rankingTitle(state, game)}</h3>
              <Podium kind={game.kind} gameNumber={game.number} top={game.top} live />
            </>
          )}
        </>
      )}

      {phase === 'game_result' && result && (
        <>
          <p className={`ctl-spiel-ergebnis ${result.success ? 'ist-gut' : 'ist-schlecht'}`}>
            {successLabel(game.kind, result.success)}
          </p>
          <p className="ctl-spiel-meldung">{result.message}</p>
          <dl className="ctl-werte">
            <div>
              <dt>{tap ? 'Haken' : 'Abgewehrt'}</dt>
              <dd className="num">
                {zahl(result.value)}
                <small> von {zahl(result.target)}</small>
              </dd>
            </div>
            {!tap && result.missed !== null && (
              <div>
                <dt>Durchgekommen</dt>
                <dd className="num">{zahl(result.missed)}</dd>
              </div>
            )}
            <div>
              <dt>Teilnehmende</dt>
              <dd className="num">{zahl(result.participants)}</dd>
            </div>
          </dl>
          <p className="ctl-notiz">Wirkung: {effectsLine(result.effects, state.kpis)}</p>
          {showRanking && (
            <>
              <h3 className="ctl-unter">{rankingTitle(state, game)}</h3>
              <Podium kind={game.kind} gameNumber={game.number} top={result.top} />
            </>
          )}
        </>
      )}
      {phase === 'game_result' && !result && <p className="ctl-notiz">Die Auswertung kommt gleich.</p>}
    </section>
  );
}
