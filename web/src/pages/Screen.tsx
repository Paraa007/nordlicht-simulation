import { useEffect, useState, type ReactNode } from 'react';
import type { PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { useGame } from '../lib/useGame';
import { fetchInfo } from '../lib/api';
import { EmptyCorner, JoinCorner, RoundMark } from './screen/Parts';
import { FinalPhase, LobbyPhase, QuestionPhase, ResultPhase, ScenarioPhase, WaitingView } from './screen/Phases';
import '../styles/screen.css';

export interface ScreenViewProps {
  state: PublicState;
  /** Beitritts-Adresse für den QR-Code; null, solange sie nicht geladen ist */
  joinUrl: string | null;
  /** Verbindung zum Server unterbrochen, der Zustand ist der zuletzt bekannte */
  offline?: boolean;
}

/** Beamer-Ansicht als reine Komponente: zeigt nur, was im Zustand steht. */
export function ScreenView({ state, joinUrl, offline = false }: ScreenViewProps) {
  const { phase } = state;

  // Jeder neue Schlüssel blendet kurz ein: Szenario, Frage und Verlauf einer Runde sind drei Bilder.
  // revealed und reaction teilen sich einen Schlüssel: Das Diagramm hängt sich dort einmal ein,
  // der neue Punkt wächst dabei aus dem vorigen heraus.
  let content: ReactNode;
  let key: string;
  const index = state.round?.index ?? -1;
  if (phase === 'lobby') {
    content = <LobbyPhase state={state} joinUrl={joinUrl} />;
    key = 'lobby';
  } else if (phase === 'final') {
    content = <FinalPhase state={state} />;
    key = 'final';
  } else if (phase === 'revealed' || phase === 'reaction') {
    content = <ResultPhase state={state} />;
    key = `verlauf-${index}`;
  } else if (phase === 'intro') {
    content = <ScenarioPhase state={state} />;
    key = `szenario-${index}`;
  } else {
    content = <QuestionPhase state={state} />;
    key = `frage-${index}`;
  }

  // Kopfzeile: Logo, Rundenangabe als Marke, rechts klein der QR-Code. In der Lobby steht der
  // QR-Code groß mit dem Session-Code im Inhalt, die Ecke bleibt leer.
  const round = phase === 'lobby' || phase === 'final' ? null : state.round;
  return (
    <Shell
      variant="screen"
      className={`scr scr-${phase}`}
      mitte={round ? <RoundMark round={round} /> : undefined}
      right={phase === 'lobby' ? <EmptyCorner offline={offline} /> : <JoinCorner joinUrl={joinUrl} offline={offline} />}
    >
      <div key={key} className="scr-phase">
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
  return <ScreenView state={state} joinUrl={joinUrl} offline={game.status === 'offline'} />;
}
