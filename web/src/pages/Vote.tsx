import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Ack, MeState, OptionKey, PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { InitialBadge } from '../components/InitialBadge';
import { Uebergang } from '../components/Uebergang';
import { useGame, type GameStatus } from '../lib/useGame';
import { getSessionCode } from '../lib/auth';
import { CodeView } from './vote/CodeView';
import { JoinView } from './vote/JoinView';
import { VotingView } from './vote/VotingView';
import { AfterVoteView, FinalPhase, IntroView, LobbyView, WaitingView } from './vote/Phases';
import { normalizeCode, type CodeError } from './vote/text';
import '../styles/vote.css';

/** Anfangszustände, die sonst erst durch Bedienung entstehen. Nur für Vorschau und Tests. */
export interface VotePreset {
  name?: string;
  joinError?: string;
  selected?: OptionKey | null;
  voteError?: string;
  sending?: boolean;
  /** Vorbelegung der Code-Eingabe */
  code?: string;
}

/** Code-Eingabe statt Spiel: kein Code bekannt, Code abgelehnt oder Verbindung mit neuem Code läuft */
export interface CodeEntry {
  error: CodeError | null;
  /** Der Code galt für einen früheren Durchgang */
  stale: boolean;
  busy: boolean;
}

export interface VoteViewProps {
  state: PublicState | null;
  me: MeState | null;
  status: GameStatus;
  onJoin: (name: string) => Promise<Ack>;
  onVote: (option: OptionKey) => Promise<Ack>;
  /** Abgetippter Session-Code */
  onCode: (code: string) => void;
  /** Session-Code aus der Adresse (`?s=`). Fehlt er oder passt er nicht zum laufenden Durchgang, geht es zur Code-Eingabe. */
  joinCode?: string;
  /** Gesetzt: Code-Eingabe zeigen statt des Spiels */
  codeEntry?: CodeEntry | null;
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

function Body({ state, me, status, onJoin, onVote, onCode, joinCode, codeEntry, preset }: VoteViewProps): ReactNode {
  if (codeEntry) {
    return (
      <CodeView
        key="code"
        stale={codeEntry.stale}
        error={codeEntry.error}
        busy={codeEntry.busy}
        initialCode={preset?.code ?? (codeEntry.stale ? '' : joinCode)}
        onSubmit={onCode}
      />
    );
  }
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
        onCode={onCode}
        initialName={preset?.name}
        initialError={preset?.joinError}
      />
    );
  }

  const { phase, round, votes } = state;
  if (phase === 'final' && state.final) return <FinalPhase final={state.final} kpis={state.kpis} />;
  if (!round || phase === 'lobby') return <LobbyView me={me} />;
  if (phase === 'intro') return <IntroView round={round} />;
  if (phase === 'voting' && votes) {
    return (
      <VotingView
        key={round.index}
        round={round}
        me={me}
        connected={connected}
        onVote={onVote}
        initialSelected={preset?.selected}
        initialError={preset?.voteError}
        initialSending={preset?.sending}
      />
    );
  }
  // revealed und reaction: nur die eigene Stimme, der Verlauf steht auf der Leinwand
  return <AfterVoteView round={round} me={me} />;
}

/** Handy-Ansicht ohne Verbindung: bekommt Zustand und Aktionen von außen. */
export function VoteView(props: VoteViewProps) {
  const { state, me, status, codeEntry } = props;
  const joined = !codeEntry && !!me?.joined;
  const right = joined ? (
    <>
      {me.number != null && <span className="vt-nr">Spieler {me.number}</span>}
      <InitialBadge name={me.name} size={36} />
    </>
  ) : null;
  // Neuer Schlüssel: der alte Zustand blendet aus, dann der neue ein (Uebergang.tsx);
  // revealed und reaction sehen auf dem Handy gleich aus
  const phase = state?.phase === 'revealed' || state?.phase === 'reaction' ? 'danach' : state?.phase;
  const viewKey = codeEntry ? 'code' : !joined ? 'join' : `${phase}-${state?.round?.index ?? ''}`;

  return (
    <Shell variant="phone" right={right} className="vt">
      {state && !codeEntry && <ConnectionBanner status={status} />}
      <Uebergang wert={props} schluessel={viewKey} className="vt-inhalt" ausMs={320} einMs={380}>
        {(p) => <Body {...p} />}
      </Uebergang>
    </Shell>
  );
}

/** Schreibt den Session-Code als `?s=` in die Adresse, ohne die Seite neu zu laden */
function writeCodeToUrl(code: string) {
  const params = new URLSearchParams(window.location.search);
  params.set('s', code);
  window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`);
}

/** /vote: verbindet VoteView mit dem Server. Ohne QR-Code tippt man den Session-Code von der Leinwand ab. */
export default function Vote() {
  const [code, setCode] = useState(() => normalizeCode(getSessionCode()));
  const [submitted, setSubmitted] = useState(false);
  const game = useGame('player', code);
  // "Einen Moment" auf der Code-Eingabe nur, bis der Server den abgetippten Code angenommen oder abgelehnt hat
  useEffect(() => {
    if (game.status !== 'connecting' && game.status !== 'need-code') setSubmitted(false);
  }, [game.status]);
  // War das Gerät mit diesem Code schon im Spiel, ist ein abgelehnter Code ein vorbeigegangener Durchgang
  const wasIn = useRef<string | null>(null);
  if (game.me?.joined && game.state?.sessionCode === code) wasIn.current = code;

  const onCode = (next: string) => {
    const c = normalizeCode(next);
    writeCodeToUrl(c);
    setSubmitted(true);
    if (c === code) game.reconnect();
    else setCode(c);
  };

  const rejected = game.status === 'code-error' || game.status === 'rate-limited';
  const stale = rejected && wasIn.current === code;
  const busy = submitted && game.status === 'connecting';
  const codeEntry: CodeEntry | null =
    !code || game.status === 'need-code' || rejected || busy
      ? {
          error: game.status === 'rate-limited' ? 'rate' : game.status === 'code-error' && !stale ? 'code' : null,
          stale,
          busy,
        }
      : null;

  return (
    <VoteView
      state={game.state}
      me={game.me}
      status={game.status}
      onJoin={game.join}
      onVote={game.vote}
      onCode={onCode}
      joinCode={code}
      codeEntry={codeEntry}
    />
  );
}
