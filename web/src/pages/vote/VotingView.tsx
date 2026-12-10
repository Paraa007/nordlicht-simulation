import { useEffect, useRef, useState } from 'react';
import type { Ack, MeState, OptionKey, RoundView, VoteView } from '@nordlicht/shared';
import { Check, OptionList } from './OptionList';
import { roundLabel, voteErrorText } from './text';

export interface VotingViewProps {
  round: RoundView;
  votes: VoteView;
  me: MeState;
  connected: boolean;
  onVote: (option: OptionKey) => Promise<Ack>;
  initialSelected?: OptionKey | null;
  initialError?: string;
  initialSending?: boolean;
}

function listJoin(keys: string[]): string {
  if (keys.length <= 1) return keys.join('');
  return `${keys.slice(0, -1).join(', ')} und ${keys[keys.length - 1]}`;
}

/** Abstimmung: auswählen, absenden, bis zum Schließen ändern. Neu mounten pro Runde und Stichwahl (key). */
export function VotingView({ round, votes, me, connected, onVote, initialSelected, initialError, initialSending = false }: VotingViewProps) {
  const allowed = votes.allowed;
  const [selected, setSelected] = useState<OptionKey | null>(
    initialSelected !== undefined ? initialSelected : me.vote && allowed.includes(me.vote) ? me.vote : null,
  );
  const [sending, setSending] = useState(initialSending);
  const [error, setError] = useState<string | null>(initialError ? voteErrorText(initialError) : null);
  // Bestätigt, aber das neue `me` ist noch nicht da
  const [acked, setAcked] = useState<OptionKey | null>(null);

  // Neue Stimme vom Server (auch wenn `me` erst nach dem Laden kommt) übernimmt die Auswahl
  const lastVote = useRef(me.vote);
  useEffect(() => {
    if (me.vote === lastVote.current) return;
    lastVote.current = me.vote;
    setAcked(null);
    if (me.vote && allowed.includes(me.vote)) setSelected(me.vote);
  }, [me.vote]); // allowed ändert sich nur mit neuem key

  const voted = acked ?? (me.vote && allowed.includes(me.vote) ? me.vote : null);
  const changed = voted !== null && selected !== null && selected !== voted;

  const submit = async () => {
    if (!selected || sending) return;
    setSending(true);
    setError(null);
    const r = await onVote(selected);
    setSending(false);
    if (r.ok) setAcked(selected);
    else setError(voteErrorText(r.error));
  };

  const pick = (key: OptionKey) => {
    if (sending) return;
    setSelected(key);
    setError(null);
  };

  return (
    <div className="vt-phase vt-abstimmung">
      <div className="vt-frage">
        <p className="vt-runde">
          <span className="cap cy">{roundLabel(round)}</span>
          {votes.runoff && <span className="chip cy vt-stichwahl">Stichwahl</span>}
        </p>
        <h1 className="h2" id="vt-frage">
          {round.question}
        </h1>
        {votes.runoff && <p className="sm">Nur noch {listJoin(allowed)} stehen zur Wahl. Stimm bitte noch einmal ab.</p>}
      </div>

      <OptionList
        options={round.options}
        labelledBy="vt-frage"
        allowed={allowed}
        selected={selected}
        voted={voted}
        onSelect={pick}
      />

      <div className="vt-aktion" aria-live="polite">
        {error && (
          <p className="alert err vt-fehler" role="alert">
            {error}
          </p>
        )}
        {voted && !changed ? (
          <div className="vt-abgegeben">
            <Check />
            <div>
              <p className="vt-abgegeben-titel">Deine Stimme: {voted}</p>
              <p className="sm">Bis die Abstimmung schließt, kannst du sie noch ändern.</p>
            </div>
          </div>
        ) : (
          <>
            {error ? null : voted ? (
              <p className="sm vt-hinweis">
                Deine Stimme ist noch <b>{voted}</b>. Neue Wahl: <b>{selected}</b>.
              </p>
            ) : (
              <p className="sm vt-hinweis">{!selected ? 'Tippe eine Option an.' : sending ? `Gewählt: ${selected}.` : `Gewählt: ${selected}. Jetzt absenden.`}</p>
            )}
            <button
              className="btn"
              type="button"
              onClick={submit}
              disabled={!selected || sending || !connected}
              aria-busy={sending || undefined}
            >
              {sending ? 'Wird gesendet …' : voted ? 'Stimme ändern' : 'Abstimmen'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
