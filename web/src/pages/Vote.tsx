import type { ReactNode } from 'react';
import type { Ack, MeState, OptionKey, PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { InitialBadge } from '../components/InitialBadge';
import { PasswordGate } from '../components/PasswordGate';
import { useGame, type GameStatus } from '../lib/useGame';
import { getSessionCode } from '../lib/auth';
import { JoinView } from './vote/JoinView';
import { VotingView } from './vote/VotingView';
import { ClosedView, FinalPhase, IntroView, LobbyView, RevealedView, WaitingView } from './vote/Phases';
import '../styles/vote.css';

/** Anfangszustände, die sonst erst durch Bedienung entstehen. Nur für Vorschau und Tests. */
export interface VotePreset {
  name?: string;
  joinError?: string;
  selected?: OptionKey | null;
  voteError?: string;
  sending?: boolean;
}

export interface VoteViewProps {
  state: PublicState | null;
  me: MeState | null;
  status: GameStatus;
  onJoin: (name: string) => Promise<Ack>;
  onVote: (option: OptionKey) => Promise<Ack>;
  /** Session-Code aus der Adresse (`?s=`). Fehlt er oder passt er nicht zum laufenden Durchgang, ist der QR-Code veraltet. */
  joinCode?: string;
  preset?: VotePreset;
}

function ConnectionBanner({ status }: { status: GameStatus }) {
  if (status !== 'offline' && status !== 'connecting') return null;
  return (
    <p className={`vt-verbindung${status === 'offline' ? ' ist-offline' : ''}`} role="status">
      <span className="vt-punkt" aria-hidden="true" />
      {status === 'offline' ? 'Keine Verbindung. Verbinde neu …' : 'Verbindung wird aufgebaut …'}
    </p>
  );
}

function Body({ state, me, status, onJoin, onVote, joinCode, preset }: VoteViewProps): ReactNode {
  if (!state || !me) return <WaitingView status={status} state={state} />;
  const connected = status === 'connected';

  if (!me.joined) {
    const stale = joinCode === undefined ? null : joinCode === '' ? 'missing' : joinCode !== state.sessionCode ? 'old' : null;
    return (
      <JoinView
        key={state.sessionCode}
        title={state.title}
        stale={stale}
        connected={connected}
        onJoin={onJoin}
        initialName={preset?.name}
        initialError={preset?.joinError}
      />
    );
  }

  const { phase, round, votes } = state;
  if (phase === 'final' && state.final) return <FinalPhase final={state.final} kpis={state.kpis} />;
  if (!round || phase === 'lobby') return <LobbyView me={me} playerCount={state.playerCount} />;
  if (phase === 'intro') return <IntroView round={round} />;
  if (phase === 'voting' && votes) {
    return (
      <VotingView
        key={`${round.index}-${votes.runoff ? 'stichwahl' : 'wahl'}`}
        round={round}
        votes={votes}
        me={me}
        connected={connected}
        onVote={onVote}
        initialSelected={preset?.selected}
        initialError={preset?.voteError}
        initialSending={preset?.sending}
      />
    );
  }
  if ((phase === 'revealed' || phase === 'reaction') && state.reveal) {
    return <RevealedView round={round} reveal={state.reveal} votes={votes} kpis={state.kpis} />;
  }
  return <ClosedView round={round} me={me} />;
}

/** Handy-Ansicht ohne Verbindung: bekommt Zustand und Aktionen von außen. */
export function VoteView(props: VoteViewProps) {
  const { state, me, status } = props;
  const joined = !!me?.joined;
  const right = joined ? (
    <>
      {me.number != null && <span className="vt-nr">Spieler {me.number}</span>}
      <InitialBadge name={me.name} size={36} />
    </>
  ) : null;
  // Neuer key blendet die Phase sanft ein; revealed und reaction sehen auf dem Handy gleich aus
  const phase = state?.phase === 'reaction' ? 'revealed' : state?.phase;
  const viewKey = !joined ? 'join' : `${phase}-${state?.round?.index ?? ''}`;

  return (
    <Shell variant="phone" right={right} className="vt">
      {state && <ConnectionBanner status={status} />}
      <div className="vt-inhalt" key={viewKey}>
        <Body {...props} />
      </div>
    </Shell>
  );
}

/** /vote: verbindet VoteView mit dem Server */
export default function Vote() {
  const game = useGame('player');
  if (game.status === 'auth-error') {
    return (
      <Shell variant="phone">
        <PasswordGate onSubmit={game.setPassword} wrong={game.hasPassword} />
      </Shell>
    );
  }
  return (
    <VoteView
      state={game.state}
      me={game.me}
      status={game.status}
      onJoin={game.join}
      onVote={game.vote}
      joinCode={getSessionCode()}
    />
  );
}
