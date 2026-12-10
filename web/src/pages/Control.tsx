import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ControlAction, ControlState, OptionKey, PublicState } from '@nordlicht/shared';
import { DecisionRows } from '../components/DecisionRows';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { VoteBars } from '../components/VoteBars';
import { useGame, type GameStatus } from '../lib/useGame';
import { getControlPin } from '../lib/auth';
import { formatDelta, formatValue } from '../lib/format';
import { ConfirmRow, CONFIRM_MS } from './control/ConfirmRow';
import { ControlChart } from './control/ControlChart';
import { Namensliste } from './control/Namensliste';
import { PinForm } from './control/PinForm';
import { ResetDialog } from './control/ResetDialog';
import { RoundProgress } from './control/RoundProgress';
import { useSchmal } from './control/useSchmal';
import {
  ackMessage,
  castLabel,
  castVotes,
  listKeys,
  openTie,
  phaseLabel,
  pinMessage,
  roundLabel,
} from './control/text';
import '../styles/control.css';

/** Wie lange eine Fehlerzeile stehen bleibt */
const ERROR_MS = 6000;
/** So lange wartet die Seite nach dem Verbinden auf die Anmeldung mit gespeicherter PIN */
const AUTO_AUTH_MS = 3000;
/** So lange sperren sich Weiter und Zurück nach dem Auslösen, gegen Doppeltipp */
const STEP_LOCK_MS = 500;

export type ConfirmKey = 'reset' | 'skip' | 'clear' | `override:${OptionKey}`;

/* ---------- Rahmen ---------- */

export function ControlFrame({
  connection,
  docked = false,
  children,
}: {
  connection?: GameStatus;
  /** Handy-Ansicht: Inhalt scrollt in sich, Weiter steht darunter fest */
  docked?: boolean;
  children: ReactNode;
}) {
  const away = connection === 'offline' || connection === 'connecting';
  const schmal = useSchmal();
  return (
    <div className={`ctl-root${schmal ? ' ist-schmal' : ''}`}>
      <Shell
        variant="phone"
        className={docked ? 'ctl-main-dock' : undefined}
        right={
          <div className="ctl-kopf-rechts">
            {connection && connection !== 'auth-error' && (
              <span className={`ctl-verbindung${away ? ' ist-weg' : ''}`}>
                {connection === 'connected' ? 'Verbunden' : connection === 'connecting' ? 'Verbinde …' : 'Getrennt'}
              </span>
            )}
            <span className="kopf-titel">Moderation</span>
          </div>
        }
      >
        {children}
      </Shell>
    </div>
  );
}

/* ---------- Ansicht nach der Anmeldung (rein, ohne Verbindung) ---------- */

export interface ControlViewProps {
  state: PublicState | null;
  control: ControlState;
  onAction: (action: ControlAction) => void;
  /** Eine Aktion läuft: alle Knöpfe gesperrt */
  busy: boolean;
  /** Fehler aus dem letzten Ack, verschwindet von selbst */
  error: string | null;
  /** Verbindungsstand für Kopfzeile und Sperre */
  connection?: GameStatus;
  /** Nur für die Vorschau: Rückfrage, die beim Start offen ist */
  initialConfirm?: ConfirmKey | null;
  /** Nur für die Vorschau: Namensliste beim Start aufgeklappt */
  initialNamesOpen?: boolean;
}

function isTyping(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}

export function ControlView({
  state,
  control,
  onAction,
  busy,
  error,
  connection = 'connected',
  initialConfirm = null,
  initialNamesOpen = false,
}: ControlViewProps) {
  const schmal = useSchmal();
  const [confirm, setConfirm] = useState<ConfirmKey | null>(initialConfirm);
  const resetButton = useRef<HTMLButtonElement>(null);
  const stepLockedUntil = useRef(0);
  const offline = connection !== 'connected';
  const locked = busy || offline;

  // Rückfrage fällt nach 4 Sekunden von selbst zurück, die Reset-Ebene bleibt bis zur Wahl offen
  useEffect(() => {
    if (!confirm || confirm === 'reset') return;
    const t = window.setTimeout(() => setConfirm(null), CONFIRM_MS);
    return () => window.clearTimeout(t);
  }, [confirm]);

  // Wechselt Phase, Runde oder Session, gilt eine offene Rückfrage nicht mehr
  const context = `${state?.sessionCode}|${state?.phase}|${state?.round?.index}`;
  const lastContext = useRef(context);
  useEffect(() => {
    if (lastContext.current === context) return;
    lastContext.current = context;
    setConfirm(null);
  }, [context]);

  const act = (action: ControlAction) => {
    setConfirm(null);
    if (!locked) onAction(action);
  };

  // Weiter und Zurück sperren sich nach dem Auslösen kurz selbst. Der Server antwortet oft schneller als
  // ein Doppeltipp dauert; ohne Sperre träfe der zweite Tipp schon den neuen Knopf (öffnen, dann schließen).
  const step = (type: 'next' | 'back') => {
    if (locked) return;
    const now = performance.now();
    if (now < stepLockedUntil.current) return;
    stepLockedUntil.current = now + STEP_LOCK_MS;
    act({ type });
  };

  // Tastatur: Pfeil rechts oder Leertaste = Weiter, Pfeil links = Zurück, Escape schließt die Rückfrage
  const keys = useRef({ canNext: false, canBack: false, confirmOpen: false, step, close: () => setConfirm(null) });
  keys.current = {
    canNext: control.canNext && !locked,
    canBack: control.canBack && !locked,
    confirmOpen: confirm !== null,
    step,
    close: () => setConfirm(null),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const k = keys.current;
      if (e.key === 'Escape') {
        if (k.confirmOpen) k.close();
        return;
      }
      const next = e.key === 'ArrowRight' || e.key === ' ';
      const back = e.key === 'ArrowLeft';
      if (!next && !back) return;
      if (k.confirmOpen || isTyping(document.activeElement)) return;
      // Verhindert auch, dass die Leertaste zusätzlich einen fokussierten Knopf auslöst
      e.preventDefault();
      if (e.repeat) return;
      if (next && k.canNext) k.step('next');
      if (back && k.canBack) k.step('back');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!state) {
    return (
      <ControlFrame connection={connection}>
        <p className="ctl-warten">Warte auf den Spielstand …</p>
      </ControlFrame>
    );
  }

  const tie = openTie(state);
  const noVotes = state.phase === 'closed' && !state.votes?.winner && !tie;
  let hint: string | null = null;
  if (tie) {
    hint = `Gleichstand zwischen ${listKeys(tie)}. Legt unter „Eingreifen“ eine Option fest, dann kommt der Verlauf.`;
  } else if (noVotes) {
    hint = 'Es gibt keine Stimme. Legt unter „Eingreifen“ eine Option fest oder überspringt die Runde.';
  } else if (state.phase === 'final') {
    hint = 'Das Spiel ist zu Ende. Für den nächsten Durchgang setzt ihr unter „Session“ zurück.';
  }

  /* ----- Bausteine, auf dem Laptop und auf dem Handy dieselben ----- */

  const offlineNote = offline && (
    <p className="alert err" role="status">
      Die Verbindung zum Server ist unterbrochen. Die Seite verbindet sich von selbst neu, bis dahin sind die Knöpfe gesperrt.
    </p>
  );

  const where = (
    <section className="ctl-wo" aria-label="Stand">
      <div className="ctl-wo-zeile">
        <span className="ctl-runde">{roundLabel(state)}</span>
        <span className="ctl-phase">{phaseLabel(state)}</span>
      </div>
      {state.round && (
        <p className="ctl-frage">
          <b>{state.round.title}.</b> {state.round.question}
        </p>
      )}
      <RoundProgress state={state} />
    </section>
  );

  const buttons = (
    <div className="ctl-knopfzeile">
      <button
        type="button"
        className="btn ghost ctl-zurueck"
        onClick={() => step('back')}
        disabled={locked || !control.canBack}
        aria-keyshortcuts="ArrowLeft"
      >
        <span aria-hidden="true">←</span> Zurück
      </button>
      <button
        type="button"
        className="btn ctl-weiter"
        onClick={() => step('next')}
        disabled={locked || !control.canNext}
        aria-keyshortcuts="ArrowRight Space"
      >
        <span className="ctl-weiter-text">{control.nextLabel || 'Weiter'}</span>
        {offline ? (
          <span className="ctl-weiter-sperre">Gesperrt, keine Verbindung</span>
        ) : (
          <span className="ctl-taste" aria-hidden="true">
            Pfeil rechts oder Leertaste
          </span>
        )}
      </button>
    </div>
  );

  const errorLine = <div aria-live="assertive">{error && <p className="alert err ctl-fehler">{error}</p>}</div>;

  const middle =
    state.phase === 'lobby' ? (
      <LobbyBlock state={state} />
    ) : state.phase === 'final' ? (
      <FinalBlock state={state} />
    ) : (
      <VotesBlock state={state} control={control} />
    );

  const optionList = (large: boolean) =>
    state.round && (
      <ul className={`ctl-optionen${large ? ' ist-gross' : ''}`}>
        {state.round.options.map((o) => {
          const key: ConfirmKey = `override:${o.key}`;
          return (
            <li key={o.key}>
              {confirm === key ? (
                <ConfirmRow
                  question={`Option ${o.key} festlegen?`}
                  detail={`${o.label}. ${state.phase === 'voting' ? 'Die Abstimmung wird damit geschlossen, danach kommt der Verlauf.' : 'Sie gilt dann als Entscheidung der Runde, danach kommt der Verlauf.'}`}
                  confirmLabel={`${o.key} festlegen`}
                  disabled={locked || !control.canOverride}
                  onConfirm={() => act({ type: 'override', option: o.key })}
                  onCancel={() => setConfirm(null)}
                />
              ) : (
                <button
                  type="button"
                  className={`ctl-option${state.votes?.winner === o.key ? ' ist-sieger' : ''}`}
                  onClick={() => setConfirm(key)}
                  disabled={locked || !control.canOverride}
                >
                  <span className="ctl-option-ltr">{o.key}</span>
                  <span className="ctl-option-text" title={o.label}>
                    {o.label}
                  </span>
                  <span className="ctl-option-aktion">festlegen</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    );

  const override = (
    <div>
      <span className="feld-label">Option festlegen</span>
      {optionList(false)}
      {!control.canOverride && (
        <p className="ctl-klein">Geht während der Abstimmung und bei Gleichstand. Im Verlauf erst mit Zurück.</p>
      )}
    </div>
  );

  const skip = (
    <div className="ctl-gefahr">
      {confirm === 'skip' ? (
        <ConfirmRow
          question="Runde wirklich überspringen?"
          detail="Sie bleibt ohne Entscheidung und ändert keine Kennzahl."
          confirmLabel="Überspringen"
          tone="gefahr"
          disabled={locked || !control.canSkip}
          onConfirm={() => act({ type: 'skipRound' })}
          onCancel={() => setConfirm(null)}
        />
      ) : (
        <button
          type="button"
          className="btn ghost ctl-leise"
          onClick={() => setConfirm('skip')}
          disabled={locked || !control.canSkip}
        >
          Runde überspringen
        </button>
      )}
    </div>
  );

  const sessionData = (
    <>
      <dl className="ctl-daten">
        <div>
          <dt>Code</dt>
          <dd className="num">{state.sessionCode}</dd>
        </div>
        <div>
          <dt>Beigetreten im laufenden Durchgang</dt>
          <dd className="ctl-daten-gross num">{state.playerCount}</dd>
        </div>
      </dl>
      <Namensliste
        participants={control.participants}
        currentCode={state.sessionCode}
        clearOpen={confirm === 'clear'}
        onAskClear={() => setConfirm('clear')}
        onCancelClear={() => setConfirm(null)}
        onClear={() => act({ type: 'clearParticipants' })}
        locked={locked}
        initialOpen={initialNamesOpen}
      />
    </>
  );

  const reset = (
    <div className="ctl-gefahr">
      <button
        type="button"
        className="btn ghost ctl-leise"
        onClick={() => setConfirm('reset')}
        disabled={locked}
        aria-haspopup="dialog"
        ref={resetButton}
      >
        Neuer Durchgang (Reset)
      </button>
      <p className="ctl-klein">
        Setzt das Spiel zurück in die Lobby. Danach fragt die Seite, ob es einen neuen QR-Code gibt.
      </p>
    </div>
  );

  const resetDialog = confirm === 'reset' && (
    <ResetDialog
      disabled={locked}
      onChoose={(newCode) => act({ type: 'reset', newCode })}
      onCancel={() => setConfirm(null)}
      returnFocus={resetButton}
    />
  );

  /* ----- Handy: Stand oben, Weiter unten angeheftet, alles Weitere aufklappbar ----- */

  if (schmal) {
    // Muss die Moderation entscheiden, rückt "Option festlegen" direkt unter die Stimmen
    const decide = (tie !== null || noVotes) && control.canOverride;
    let phoneHint: string | null = null;
    if (tie) {
      phoneHint = `Gleichstand zwischen ${listKeys(tie)}. Weiter bleibt gesperrt, bis ihr eine Option festlegt. Danach kommt der Verlauf.`;
    } else if (noVotes) {
      phoneHint = 'Es gibt keine Stimme. Weiter bleibt gesperrt, bis ihr eine Option festlegt. Überspringen geht unter „Eingreifen“.';
    } else if (state.phase === 'final') {
      phoneHint = 'Das Spiel ist zu Ende. Für den nächsten Durchgang setzt ihr unter „Neuer Durchgang (Reset)“ zurück.';
    }

    return (
      <ControlFrame connection={connection} docked>
        <div className="ctl ctl-handy">
          {offlineNote}
          {where}
          {!decide && phoneHint && <p className="alert note ctl-hinweis">{phoneHint}</p>}
          {middle}
          {decide && (
            <section className="ctl-block ctl-entscheiden" aria-labelledby="ctl-t-entscheiden">
              <h2 className="ctl-entscheiden-titel" id="ctl-t-entscheiden">
                Nächster Schritt: Option festlegen
              </h2>
              <p className="ctl-entscheiden-text">{phoneHint}</p>
              {optionList(true)}
            </section>
          )}
          <KpiBlock state={state} />
          {state.phase !== 'lobby' && (
            <Section id="ctl-a-verlauf" title="Verlauf" info="wie auf dem Beamer">
              <ControlChart state={state} bare />
            </Section>
          )}
          {state.round && (
            <Section id="ctl-a-eingreifen" title="Eingreifen" info={decide ? 'Überspringen' : 'Festlegen, überspringen'}>
              <div className="ctl-aktionen">
                {!decide && override}
                {skip}
              </div>
            </Section>
          )}
          <Section
            id="ctl-a-session"
            title="Session und Namen"
            info={`${state.sessionCode} · ${state.playerCount} dabei`}
            initialOpen={initialNamesOpen || initialConfirm === 'clear'}
          >
            {sessionData}
          </Section>
          <Section id="ctl-a-reset" title="Neuer Durchgang (Reset)">
            {reset}
          </Section>
        </div>
        <div className="ctl-dock">
          {errorLine}
          {buttons}
        </div>
        {resetDialog}
      </ControlFrame>
    );
  }

  /* ----- Laptop: zwei Spalten, alles offen ----- */

  return (
    <ControlFrame connection={connection}>
      <div className="ctl">
        <div className="ctl-spalte">
          {offlineNote}

          {/* 1. Wo wir sind */}
          {where}

          {/* 2. Weiter und Zurück */}
          <section className="ctl-steuerung" aria-label="Ablauf">
            {buttons}
            {hint && <p className="alert note ctl-hinweis">{hint}</p>}
            {errorLine}
          </section>

          {/* 3. Stimmen, in Lobby und Bilanz stattdessen Beitritt und Ergebnis */}
          {middle}

          {/* 3a. Verlauf wie auf dem Beamer, ab Spielstart */}
          {state.phase !== 'lobby' && <ControlChart state={state} />}
        </div>

        <div className="ctl-spalte">
          {/* 4. Eingreifen, nur während einer Runde */}
          {state.round && (
            <section className="ctl-block" aria-labelledby="ctl-t-eingreifen">
              <div className="ctl-block-kopf">
                <h2 className="ctl-titel" id="ctl-t-eingreifen">
                  Eingreifen
                </h2>
              </div>
              <div className="ctl-aktionen">
                {override}
                {skip}
              </div>
            </section>
          )}

          {/* 5. Spätfolge (nur wenn eine wirkt) */}
          <KpiBlock state={state} />

          {/* 6. Session */}
          <section className="ctl-block" aria-labelledby="ctl-t-session">
            <div className="ctl-block-kopf">
              <h2 className="ctl-titel" id="ctl-t-session">
                Session
              </h2>
            </div>
            {sessionData}
            {reset}
          </section>
        </div>
      </div>
      {resetDialog}
    </ControlFrame>
  );
}

/** Aufklappbarer Abschnitt auf dem Handy, anfangs zu. Der Titel ist ein Knopf mit aria-expanded. */
function Section({
  id,
  title,
  info,
  initialOpen = false,
  children,
}: {
  id: string;
  title: string;
  /** Kurzer Stand rechts im Titel, auch im zugeklappten Zustand sichtbar */
  info?: string;
  initialOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <section id={id} className={`ctl-block ctl-klapp${open ? ' ist-offen' : ''}`}>
      <h2 className="ctl-klapp-titel">
        <button
          type="button"
          className="ctl-klapp-knopf"
          aria-expanded={open}
          aria-controls={`${id}-inhalt`}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="ctl-klapp-name">{title}</span>
          {info && <span className="ctl-klapp-info">{info}</span>}
        </button>
      </h2>
      <div id={`${id}-inhalt`} className="ctl-klapp-inhalt" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/* ---------- Blöcke ---------- */

function VotesBlock({ state, control }: { state: PublicState; control: ControlState }) {
  const round = state.round;
  if (!round) return null;
  const votes = state.votes;
  const started = state.phase !== 'intro';
  const cast = castVotes(state, control);
  const winner = votes?.winner ?? null;
  const winnerLabel = winner ? round.options.find((o) => o.key === winner)?.label : null;

  let result: ReactNode = null;
  if (winner && state.phase !== 'voting') {
    result = (
      <>
        Entscheidung: <b>{winner}</b>, {winnerLabel}
        {votes?.overridden && <span className="ctl-klein-inline"> (von Hand festgelegt)</span>}
      </>
    );
  }

  return (
    <section className={`ctl-block ctl-stimmen${started ? '' : ' ist-ruhend'}`} aria-labelledby="ctl-t-stimmen">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-stimmen">
          Stimmen
        </h2>
        <span className="ctl-zaehlung">
          {started ? castLabel(cast, state.playerCount) : 'Die Abstimmung beginnt mit Weiter.'}
        </span>
      </div>
      <VoteBars
        options={round.options}
        counts={control.counts}
        winner={winner}
        tie={votes?.tie ?? null}
        size="phone"
      />
      {result && <p className="ctl-ergebnis">{result}</p>}
    </section>
  );
}

function LobbyBlock({ state }: { state: PublicState }) {
  return (
    <section className="ctl-block" aria-labelledby="ctl-t-beitritt">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-beitritt">
          Beitritt
        </h2>
      </div>
      <p className="ctl-gross num">{state.playerCount}</p>
      <p className="ctl-notiz">
        {state.playerCount === 1 ? 'Person ist' : 'Personen sind'} beigetreten. Der QR-Code steht auf dem Beamer.
      </p>
    </section>
  );
}

function FinalBlock({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  return (
    <section className="ctl-block" aria-labelledby="ctl-t-bilanz">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-bilanz">
          Ergebnis
        </h2>
        <span className="ctl-zaehlung">Durchschnitt {f.average.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</span>
      </div>
      <p className="ctl-ende">{f.ending.title}</p>
      <p className="ctl-ende-text">{f.ending.text}</p>
      <h3 className="cap cy ctl-ents-kopf" id="ctl-t-entscheidungen">
        Eure Entscheidungen
      </h3>
      <DecisionRows decisions={f.decisions} labelledBy="ctl-t-entscheidungen" />
    </section>
  );
}

function KpiBlock({ state }: { state: PublicState }) {
  const reveal = state.reveal;
  if (!reveal || reveal.delayed.length === 0) return null;
  return (
    <section className="ctl-block" aria-labelledby="ctl-t-spaetfolge">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-spaetfolge">
          Spätfolge in dieser Runde
        </h2>
      </div>
      {(

        <ul className="ctl-spaet">
          {reveal.delayed.map((d, i) => (
            <li key={i} className="warnung-box">
              <b className="ist-warnung">Spätfolge</b> aus „{d.fromRoundTitle}“ (Option {d.fromOption}): {d.text}{' '}
              <span className="num">
                {state.kpis
                  .filter((k) => d.effects[k.key])
                  .map((k) => `${k.label} ${formatDelta(d.effects[k.key] ?? 0)}`)
                  .join(', ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- Seite mit Verbindung ---------- */

export default function Control() {
  const game = useGame('control');
  const { controlAction, controlAuth } = game;

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<{ text: string; id: number } | null>(null);

  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  // Mit gespeicherter PIN meldet useGame sich selbst an; bis dahin kein PIN-Feld zeigen
  const [autoWait, setAutoWait] = useState(() => !!getControlPin());

  useEffect(() => {
    if (!autoWait || game.status !== 'connected') return;
    const t = window.setTimeout(() => setAutoWait(false), AUTO_AUTH_MS);
    return () => window.clearTimeout(t);
  }, [autoWait, game.status]);

  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), ERROR_MS);
    return () => window.clearTimeout(t);
  }, [error]);

  const onAction = useCallback(
    async (action: ControlAction) => {
      if (busyRef.current) return; // schützt vor Doppelklick, bevor busy gerendert ist
      busyRef.current = true;
      setBusy(true);
      try {
        const r = await controlAction(action);
        if (!r.ok) setError({ text: ackMessage(r.error), id: Date.now() });
        else setError(null);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [controlAction],
  );

  const submitPin = useCallback(
    async (pin: string) => {
      setPinBusy(true);
      setPinError(null);
      const r = await controlAuth(pin);
      setPinBusy(false);
      if (!r.ok) setPinError(pinMessage(r.error));
    },
    [controlAuth],
  );

  if (game.status === 'auth-error') {
    return (
      <ControlFrame>
        <PasswordGate onSubmit={game.setPassword} wrong={game.hasPassword} />
      </ControlFrame>
    );
  }

  if (game.control) {
    return (
      <ControlView
        state={game.state}
        control={game.control}
        onAction={onAction}
        busy={busy}
        error={error?.text ?? null}
        connection={game.status}
      />
    );
  }

  const note =
    game.status === 'connecting'
      ? 'Verbinde mit dem Server …'
      : game.status === 'offline'
        ? 'Keine Verbindung zum Server. Die Seite versucht es weiter.'
        : null;

  return (
    <ControlFrame connection={game.status}>
      {autoWait && game.status !== 'offline' ? (
        <p className="ctl-warten">Anmeldung läuft …</p>
      ) : (
        <PinForm onSubmit={submitPin} busy={pinBusy} disabled={game.status !== 'connected'} error={pinError} note={note} />
      )}
    </ControlFrame>
  );
}
