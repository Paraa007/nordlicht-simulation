// Spielbilder für den Beamer: Einstieg für die Phasen game_intro, game_live und game_result.
// Eingebunden in Screen.tsx: <GameStage state={state} live={live} />
import type { GameLive, PublicState } from '@nordlicht/shared';
import { PhishErgebnis, PhishIntro, PhishLive } from './PhishSpiel';
import { TapErgebnis, TapIntro, TapLive } from './TapSpiel';
import { useRuhig, useServerUhr, type Uhr } from './uhr';
import '../../../styles/screen-games.css';

export interface GameStageProps {
  state: PublicState;
  /** Live-Stand aus dem Kanal `game`; null außerhalb von game_live und bis zur ersten Nachricht */
  live: GameLive | null;
  /** Nur für die Vorschau: ersetzt die Serverzeit (Zeitraffer, Standbilder). Ohne Angabe gilt serverNow plus Versatz. */
  jetzt?: Uhr;
}

/**
 * Zeigt das Spiel der laufenden Runde. Alle Zeiten rechnen mit der Serverzeit (Versatz aus serverNow von
 * state.game und live). Wird die Seite mitten im Spiel neu geladen, zeichnet sie aus state.game weiter,
 * bis der nächste Live-Stand kommt.
 */
export function GameStage({ state, live, jetzt }: GameStageProps) {
  const game = state.game;
  // Live-Nachrichten einer anderen Spielrunde verwerfen (Spezifikation 11.8)
  const passend = live && game && live.index === game.index ? live : null;
  const uhr = useServerUhr(game, passend, jetzt);
  const ruhig = useRuhig();

  if (!game) {
    return (
      <div className="sg sg-leer">
        <p className="sg-leer-text">Das Spiel wird vorbereitet.</p>
      </div>
    );
  }

  const tap = game.kind === 'tap';
  const phase = state.phase;
  let inhalt;
  if (phase === 'game_result' && game.result) {
    inhalt = tap ? (
      <TapErgebnis game={game} result={game.result} kpis={state.kpis} ruhig={ruhig} />
    ) : (
      <PhishErgebnis game={game} result={game.result} kpis={state.kpis} ruhig={ruhig} />
    );
  } else if (phase === 'game_live' || phase === 'game_result') {
    // game_result ohne Ergebnis kommt nicht vor; dann bleibt das laufende Bild stehen
    inhalt = tap ? (
      <TapLive game={game} live={passend} uhr={uhr} ruhig={ruhig} />
    ) : (
      <PhishLive game={game} live={passend} uhr={uhr} ruhig={ruhig} />
    );
  } else {
    inhalt = tap ? <TapIntro game={game} /> : <PhishIntro game={game} />;
  }

  // Neuer Schlüssel je Phase und Spielstart: Countdown, Töne und Zähler beginnen frisch
  const schluessel = `${game.index}-${phase === 'game_result' && !game.result ? 'game_live' : phase}-${game.startsAt ?? 0}`;
  return (
    <div className={`sg sg-${game.kind} sg-${phase}`} key={schluessel}>
      {inhalt}
    </div>
  );
}

export default GameStage;
