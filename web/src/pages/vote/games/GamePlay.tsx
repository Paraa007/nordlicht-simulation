// Die zwei Spiele auf dem Handy (Spezifikation 11.6 bis 11.8). Eingebunden von Vote.tsx in den Phasen
// game_intro, game_live und game_result. Die Sendefunktionen kommen unverändert aus useGame.
import { useEffect, useLayoutEffect } from 'react';
import type { Ack, GameLive, MeState, PhishRun, PublicState } from '@nordlicht/shared';
import { PhishErgebnis, PhishIntro, PhishLive } from './PhishGame';
import { TapErgebnis, TapIntro, TapLive } from './TapGame';
import { Zuschauen } from './Teile';
import { laufSchluessel, stoppeLaeufe } from './phishLauf';
import { uhrProbe } from './uhr';
import '../../../styles/vote-games.css';

export interface GamePlayProps {
  state: PublicState;
  me: MeState;
  live: GameLive | null;
  sendTaps: (taps: number) => void;
  sendPhish: (closed: number, leaked: number) => void;
  sendPhishDone: (run: PhishRun) => Promise<Ack>;
}

export function GamePlay({ state, me, live, sendTaps, sendPhish, sendPhishDone }: GamePlayProps) {
  const game = state.game;
  const phase = state.phase;
  // Live-Stand nur von dieser Spielrunde
  const meinLive = game && live && live.index === game.index ? live : null;
  const uhrKey = game ? `${state.sessionCode}|${game.index}` : '';

  // Uhrabgleich bei jeder neuen Serverzeit (state.game und Kanal game)
  useLayoutEffect(() => {
    if (game) uhrProbe(game.serverNow, uhrKey);
  }, [game?.serverNow, uhrKey]);
  useLayoutEffect(() => {
    if (meinLive) uhrProbe(meinLive.serverNow, uhrKey);
  }, [meinLive?.serverNow, uhrKey]);

  // Phishing-Läufe gibt es nur in game_live dieses Spiels; alles andere hält sofort an (Ende, Zurück, Neustart)
  const laufKey = game && phase === 'game_live' && game.kind === 'phishing' && game.startsAt != null
    ? laufSchluessel(state.sessionCode, game.index, game.startsAt)
    : null;
  useEffect(() => {
    stoppeLaeufe(laufKey);
  }, [laufKey]);

  if (!game) return <Zuschauen warten />;
  const tap = game.kind === 'tap';

  if (phase === 'game_intro') return tap ? <TapIntro game={game} /> : <PhishIntro game={game} />;
  if (phase === 'game_result') return tap ? <TapErgebnis game={game} me={me} /> : <PhishErgebnis game={game} me={me} />;
  if (phase !== 'game_live') return <Zuschauen warten />;
  return tap ? (
    <TapLive key={game.startsAt ?? 'x'} game={game} me={me} live={meinLive} sessionCode={state.sessionCode} sendTaps={sendTaps} />
  ) : (
    <PhishLive game={game} me={me} live={meinLive} sessionCode={state.sessionCode} sendPhish={sendPhish} sendPhishDone={sendPhishDone} />
  );
}
