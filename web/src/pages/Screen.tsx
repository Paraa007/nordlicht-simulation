import { useEffect, useState, type ReactNode } from 'react';
import type { GameLive, PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { useGame } from '../lib/useGame';
import { fetchInfo } from '../lib/api';
import { useUebergang } from '../components/Uebergang';
import { EmptyCorner, GameMark, JoinCorner, RoundMark } from './screen/Parts';
import {
  FinalPhase,
  LobbyPhase,
  MediaPhase,
  QuestionPhase,
  ResolutionPhase,
  ResultPhase,
  ScenarioPhase,
  WaitingView,
} from './screen/Phases';
import { GameStage } from './screen/games/GameStage';
import '../styles/screen.css';
import '../styles/screen-media.css';

export interface ScreenViewProps {
  state: PublicState;
  /** Beitritts-Adresse für den QR-Code; null, solange sie nicht geladen ist */
  joinUrl: string | null;
  /** Verbindung zum Server unterbrochen, der Zustand ist der zuletzt bekannte */
  offline?: boolean;
  /** Live-Stand des laufenden Spiels (Kanal `game`), nur in game_live */
  live?: GameLive | null;
}

/** Schlüssel des Inhalts: Medium, Szenario, Frage, Verlauf und Auflösung einer Runde sind eigene Bilder.
 *  revealed und reaction teilen sich einen Schlüssel: Das Diagramm hängt sich dort einmal ein, der neue
 *  Punkt wächst dabei aus dem vorigen heraus. Jede Spielphase ist ein eigenes Bild. */
function phaseKey(state: PublicState): string {
  const index = state.round?.index ?? -1;
  switch (state.phase) {
    case 'lobby':
      return 'lobby';
    case 'final':
      return 'final';
    case 'media':
      return `medium-${index}`;
    case 'revealed':
    case 'reaction':
      return `verlauf-${index}`;
    case 'resolution':
      return `aufloesung-${index}`;
    case 'intro':
      return `szenario-${index}`;
    case 'game_intro':
    case 'game_live':
    case 'game_result':
      return `spiel-${state.game?.index ?? -1}-${state.phase}`;
    default:
      return `frage-${index}`;
  }
}

const SPIELPHASEN = new Set<PublicState['phase']>(['game_intro', 'game_live', 'game_result']);

/** Beamer-Ansicht als reine Komponente: zeigt nur, was im Zustand steht. */
export function ScreenView({ state: liveState, joinUrl, offline = false, live = null }: ScreenViewProps) {
  // Neuer Schlüssel: der alte Inhalt blendet aus (--ux-aus), erst dann kommt der neue (--ux-ein).
  // Bis dahin zeigen Inhalt und Rundenangabe den vorigen Stand; Kopf- und Fußzeile bleiben stehen.
  const u = useUebergang(liveState, phaseKey(liveState), { ausMs: 380, einMs: 500 });
  const state = u.wert;
  const { phase } = state;
  const spiel = SPIELPHASEN.has(phase);

  let content: ReactNode;
  if (phase === 'lobby') content = <LobbyPhase state={state} joinUrl={joinUrl} />;
  else if (phase === 'final') content = <FinalPhase state={state} />;
  else if (phase === 'media') content = <MediaPhase state={state} />;
  else if (phase === 'resolution') content = <ResolutionPhase state={state} />;
  else if (spiel) content = <GameStage state={state} live={live} />;
  else if (phase === 'revealed' || phase === 'reaction') content = <ResultPhase state={state} />;
  else if (phase === 'intro') content = <ScenarioPhase state={state} />;
  else content = <QuestionPhase state={state} />;

  // Kopfzeile: Logo, Rundenangabe (bzw. Spielangabe) mit Monat als Marke, rechts klein der QR-Code.
  // In der Lobby steht der QR-Code groß mit dem Session-Code im Inhalt, die Ecke bleibt leer.
  const round = phase === 'lobby' || phase === 'final' ? null : state.round;
  const game = spiel ? state.game : null;
  return (
    <Shell
      variant="screen"
      className={`scr scr-${phase}`}
      mitte={round ? <RoundMark round={round} /> : game ? <GameMark game={game} /> : undefined}
      right={phase === 'lobby' ? <EmptyCorner offline={offline} /> : <JoinCorner joinUrl={joinUrl} offline={offline} />}
    >
      <div
        key={u.schluessel}
        ref={u.ref}
        className={`scr-phase${u.raus ? ' ist-raus' : ''}`}
        onAnimationEnd={u.onAnimationEnd}
        aria-hidden={u.raus || undefined}
      >
        {content}
      </div>
    </Shell>
  );
}

/** /screen: verbindet sich als Beamer, holt die QR-Adresse und zeigt ScreenView. */
export default function Screen() {
  const game = useGame('screen');
  const state = game.state;
  const code = state?.sessionCode ?? null;
  const [joinUrl, setJoinUrl] = useState<string | null>(null);

  // Bei jedem neuen Session-Code die Beitritts-Adresse neu holen; bei Fehlern alle 3 s erneut versuchen
  useEffect(() => {
    setJoinUrl(null);
    if (!code) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      fetchInfo()
        .then((info) => {
          if (alive) setJoinUrl(info.joinUrl);
        })
        .catch(() => {
          if (alive) timer = setTimeout(load, 3000);
        });
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [code]);

  if (game.status === 'auth-error') {
    return (
      <Shell variant="screen" className="scr" right={<EmptyCorner />}>
        <PasswordGate onSubmit={game.setPassword} wrong={game.hasPassword} />
      </Shell>
    );
  }
  if (!state) {
    return (
      <Shell variant="screen" className="scr" right={<EmptyCorner />}>
        <WaitingView offline={game.status === 'offline'} />
      </Shell>
    );
  }
  return <ScreenView state={state} joinUrl={joinUrl} offline={game.status === 'offline'} live={game.live} />;
}
