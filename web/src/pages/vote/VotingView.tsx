import { useEffect, useRef, useState } from 'react';
import type { Ack, HintView, MeState, OptionKey, RoundView } from '@nordlicht/shared';
import { Check, OptionList } from './OptionList';
import { Uebergang } from '../../components/Uebergang';
import { voteErrorText } from './text';
import { RolleKarte } from './RolleKarte';
import { RundenZeile, hintKey } from './Phases';

export interface VotingViewProps {
  round: RoundView;
  me: MeState;
  /** Eigener Rollenhinweis, steht über der Frage */
  hint?: HintView | null;
  connected: boolean;
  onVote: (option: OptionKey) => Promise<Ack>;
  initialSelected?: OptionKey | null;
  initialError?: string;
  initialSending?: boolean;
}

/** Abstimmung: auswählen, absenden, bis zum Schließen ändern. Neu mounten pro Runde (key). */
export function VotingView({ round, me, hint = null, connected, onVote, initialSelected, initialError, initialSending = false }: VotingViewProps) {
  const [selected, setSelected] = useState<OptionKey | null>(initialSelected !== undefined ? initialSelected : me.vote);
  const [sending, setSending] = useState(initialSending);
  const [error, setError] = useState<string | null>(initialError ? voteErrorText(initialError) : null);
  // Bestätigt, aber das neue `me` ist noch nicht da
  const [acked, setAcked] = useState<OptionKey | null>(null);
  // Kleiner Bildschirm mit Rollenhinweis: Rundenzeile weglassen, damit Antworten und Knopf ins Bild passen
  const [eng, setEng] = useState(false);

  // Neue Stimme vom Server (auch wenn `me` erst nach dem Laden kommt) übernimmt die Auswahl
  const lastVote = useRef(me.vote);
  useEffect(() => {
    if (me.vote === lastVote.current) return;
    lastVote.current = me.vote;
    setAcked(null);
    if (me.vote) setSelected(me.vote);
  }, [me.vote]);

  const voted = acked ?? me.vote;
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
    <div className={`vt-phase vt-abstimmung${eng ? ' ist-eng' : ''}`}>
      {!eng && <RundenZeile round={round} />}
      {/* Eigener Rollenhinweis über der Frage; drängt er die Antworten aus dem Bild, klappt er zu */}
      {hint && <RolleKarte hint={hint} merk={hintKey(round, hint)} klappbar onEng={() => setEng(true)} />}
      <div className="vt-frage">
        <h1 className="h2" id="vt-frage">
          {round.question}
        </h1>
      </div>

      <OptionList
        options={round.options}
        labelledBy="vt-frage"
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
        {/* Abstimmen → Bestätigung als Übergang: der Knopf blendet aus, der Kasten gleitet an derselben Stelle ein */}
        <Uebergang
          wert={{ voted, changed, selected, sending, error, connected }}
          schluessel={voted && !changed ? 'abgegeben' : 'knopf'}
          className="vt-aktion-inhalt"
          ausMs={320}
          einMs={200}
        >
          {(w) =>
            w.voted && !w.changed ? (
              <div className="vt-abgegeben">
                <Check />
                <div>
                  <p className="vt-abgegeben-titel">Ihre Stimme: {w.voted}</p>
                  <p className="sm">Bis die Abstimmung schließt, können Sie sie noch ändern.</p>
                </div>
              </div>
            ) : (
              <>
                {w.error ? null : w.voted ? (
                  <p className="sm vt-hinweis">
                    Ihre Stimme ist noch <b>{w.voted}</b>. Neue Wahl: <b>{w.selected}</b>.
                  </p>
                ) : (
                  <p className="sm vt-hinweis">{!w.selected ? 'Tippen Sie eine Antwort an.' : w.sending ? `Gewählt: ${w.selected}.` : `Gewählt: ${w.selected}. Jetzt absenden.`}</p>
                )}
                <button
                  className="btn"
                  type="button"
                  onClick={submit}
                  disabled={!w.selected || w.sending || !w.connected}
                  aria-busy={w.sending || undefined}
                >
                  {w.sending ? 'Wird gesendet …' : w.voted ? 'Stimme ändern' : 'Abstimmen'}
                </button>
              </>
            )
          }
        </Uebergang>
      </div>
    </div>
  );
}
