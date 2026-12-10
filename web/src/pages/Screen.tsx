import { useEffect, useState, type ReactNode } from 'react';
import type { PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { useGame } from '../lib/useGame';
import { fetchInfo } from '../lib/api';
import { EmptyCorner, JoinCorner, KpiStrip, SessionCorner } from './screen/Parts';
import { FinalPhase, LobbyPhase, QuestionPhase, ReactionPhase, RevealPhase, WaitingView } from './screen/Phases';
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
  const chartVisible = phase === 'revealed' || phase === 'final';
  const showStrip = phase !== 'lobby' && !chartVisible && state.kpis.length > 0;

  let content: ReactNode;
  switch (phase) {
    case 'lobby':
      content = <LobbyPhase state={state} joinUrl={joinUrl} />;
      break;
    case 'intro':
    case 'voting':
    case 'closed':
      content = <QuestionPhase state={state} />;
      break;
    case 'revealed':
      content = <RevealPhase state={state} />;
      break;
    case 'reaction':
      content = state.reaction ? <ReactionPhase state={state} /> : <RevealPhase state={state} />;
      break;
    case 'final':
      content = <FinalPhase state={state} />;
      break;
  }

  // Neuer Schlüssel pro Phase und Runde: der Inhalt blendet kurz ein. Stichwahl zählt als neue Abstimmung.
  const key = `${phase}:${state.round?.index ?? '-'}:${state.votes?.runoff ? 'r' : ''}`;

  return (
    <Shell
      variant="screen"
      className={`scr scr-${phase}`}
      right={
        phase === 'lobby' ? (
          <SessionCorner code={state.sessionCode} offline={offline} />
        ) : (
          <JoinCorner joinUrl={joinUrl} offline={offline} />
        )
      }
    >
      <div key={key} className="scr-phase">
        {content}
      </div>
      {showStrip && <KpiStrip kpis={state.kpis} practice={!!state.round?.practice} />}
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
