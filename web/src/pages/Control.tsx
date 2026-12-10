import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ControlAction, ControlState, OptionKey, PublicState } from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { VoteBars } from '../components/VoteBars';
import { useGame, type GameStatus } from '../lib/useGame';
import { getControlPin } from '../lib/auth';
import { formatDelta, formatValue } from '../lib/format';
import { ConfirmRow, CONFIRM_MS } from './control/ConfirmRow';
import { PinForm } from './control/PinForm';
import { RoundProgress } from './control/RoundProgress';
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

export type ConfirmKey = 'reset' | 'skip' | `override:${OptionKey}`;

/* ---------- Rahmen ---------- */

export function ControlFrame({ connection, children }: { connection?: GameStatus; children: ReactNode }) {
  const away = connection === 'offline' || connection === 'connecting';
  return (
    <div className="ctl-root">
      <Shell
        variant="phone"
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
}: ControlViewProps) {
  const [confirm, setConfirm] = useState<ConfirmKey | null>(initialConfirm);
  const offline = connection !== 'connected';
  const locked = busy || offline;

  // Rückfrage fällt nach 4 Sekunden von selbst zurück
  useEffect(() => {
    if (!confirm) return;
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

  // Tastatur: Pfeil rechts oder Leertaste = Weiter, Pfeil links = Zurück, Escape schließt die Rückfrage
  const keys = useRef({ canNext: false, canBack: false, confirmOpen: false, onAction, close: () => setConfirm(null) });
  keys.current = {
    canNext: control.canNext && !locked,
    canBack: control.canBack && !locked,
    confirmOpen: confirm !== null,
    onAction,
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
      if (next && k.canNext) k.onAction({ type: 'next' });
      if (back && k.canBack) k.onAction({ type: 'back' });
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
    hint = `Gleichstand zwischen ${listKeys(tie)}. Weiter geht es erst mit einer Entscheidung: Startet unter „Eingreifen“ eine Stichwahl oder legt eine Option fest.`;
  } else if (noVotes) {
    hint = 'Es gibt keine Stimme. Legt unter „Eingreifen“ eine Option fest oder überspringt die Runde.';
  } else if (state.phase === 'final') {
    hint = 'Das Spiel ist zu Ende. Für den nächsten Durchgang setzt ihr unter „Session“ zurück.';
  }

  return (
    <ControlFrame connection={connection}>
      <div className="ctl">
        <div className="ctl-spalte">
          {offline && (
            <p className="alert err" role="status">
              Die Verbindung zum Server ist unterbrochen. Die Seite verbindet sich von selbst neu, bis dahin sind die Knöpfe gesperrt.
            </p>
          )}

          {/* 1. Wo wir sind */}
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

          {/* 2. Weiter und Zurück */}
          <section className="ctl-steuerung" aria-label="Ablauf">
            <div className="ctl-knopfzeile">
              <button
                type="button"
                className="btn ghost ctl-zurueck"
                onClick={() => act({ type: 'back' })}
                disabled={locked || !control.canBack}
                aria-keyshortcuts="ArrowLeft"
              >
                <span aria-hidden="true">←</span> Zurück
              </button>
              <button
                type="button"
                className="btn ctl-weiter"
                onClick={() => act({ type: 'next' })}
                disabled={locked || !control.canNext}
                aria-keyshortcuts="ArrowRight Space"
              >
                <span className="ctl-weiter-text">{control.nextLabel || 'Weiter'}</span>
                <span className="ctl-taste" aria-hidden="true">
                  Pfeil rechts oder Leertaste
                </span>
              </button>
            </div>
            {hint && <p className="alert note ctl-hinweis">{hint}</p>}
            <div aria-live="assertive">{error && <p className="alert err ctl-fehler">{error}</p>}</div>
          </section>

          {/* 3. Stimmen, in Lobby und Bilanz stattdessen Beitritt und Ergebnis */}
          {state.phase === 'lobby' ? (
            <LobbyBlock state={state} />
          ) : state.phase === 'final' ? (
            <FinalBlock state={state} />
          ) : (
            <VotesBlock state={state} control={control} />
          )}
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
                <div>
                  <button
                    type="button"
                    className={`btn ghost ctl-stichwahl${control.canRunoff && !locked ? ' ist-empfohlen' : ''}`}
                    onClick={() => act({ type: 'runoff' })}
                    disabled={locked || !control.canRunoff}
                  >
                    Stichwahl starten
                  </button>
                  {control.canRunoff && tie && (
                    <p className="ctl-klein">Nur {listKeys(tie)} stehen zur Wahl, alle stimmen neu ab.</p>
                  )}
                </div>

                <div>
                  <span className="feld-label">Option festlegen</span>
                  <ul className="ctl-optionen">
                    {state.round.options.map((o) => {
                      const key: ConfirmKey = `override:${o.key}`;
                      return (
                        <li key={o.key}>
                          {confirm === key ? (
                            <ConfirmRow
                              question={`Option ${o.key} festlegen?`}
                              detail={`${o.label}. ${state.phase === 'voting' ? 'Die Abstimmung wird damit geschlossen.' : 'Sie gilt dann als Entscheidung der Runde.'}`}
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
                  {!control.canOverride && (
                    <p className="ctl-klein">Geht, solange abgestimmt wird oder die Abstimmung geschlossen ist.</p>
                  )}
                </div>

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
              </div>
            </section>
          )}

          {/* 5. Kennzahlen */}
          <KpiBlock state={state} />

          {/* 6. Session */}
          <section className="ctl-block" aria-labelledby="ctl-t-session">
            <div className="ctl-block-kopf">
              <h2 className="ctl-titel" id="ctl-t-session">
                Session
              </h2>
            </div>
            <dl className="ctl-daten">
              <div>
                <dt>Code</dt>
                <dd className="num">{state.sessionCode}</dd>
              </div>
              <div>
                <dt>Beigetreten</dt>
                <dd className="num">{state.playerCount}</dd>
              </div>
            </dl>
            <details className="ctl-liste">
              <summary>Vornamen anzeigen ({control.players.length})</summary>
              {control.players.length > 0 ? (
                <ol>
                  {control.players.map((p) => (
                    <li key={p.number}>
                      <span className="num">{p.number}</span>
                      <span className="ctl-name">{p.name}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="ctl-klein">Noch niemand beigetreten.</p>
              )}
            </details>
            <div className="ctl-gefahr">
              {confirm === 'reset' ? (
                <ConfirmRow
                  question="Wirklich zurücksetzen?"
                  detail="Alle Stimmen und Beitritte werden gelöscht. Es entsteht ein neuer Code mit neuem QR-Code."
                  confirmLabel="Zurücksetzen"
                  tone="gefahr"
                  disabled={locked}
                  onConfirm={() => act({ type: 'reset' })}
                  onCancel={() => setConfirm(null)}
                />
              ) : (
                <>
                  <button
                    type="button"
                    className="btn ghost ctl-leise"
                    onClick={() => setConfirm('reset')}
                    disabled={locked}
                  >
                    Neuer Durchgang (Reset)
                  </button>
                  <p className="ctl-klein">
                    Löscht alle Stimmen und Beitritte. Danach gibt es einen neuen Code und einen neuen QR-Code.
                  </p>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </ControlFrame>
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
  } else if (state.phase === 'voting' && votes?.runoff) {
    result = <>Stichwahl zwischen {listKeys(votes.allowed)}, alle stimmen neu ab.</>;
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
        allowed={votes?.runoff ? votes.allowed : undefined}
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
      <dl className="ctl-pfad">
        <div>
          <dt>Euer Weg</dt>
          <dd>
            {f.path.map((k, i) => (
              <span key={i} className={`ctl-pfad-ltr${k && k === f.bestPath[i] ? ' ist-gleich' : ''}`}>
                {k ?? '·'}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>Bester Weg</dt>
          <dd>
            {f.bestPath.map((k, i) => (
              <span key={i} className="ctl-pfad-ltr">
                {k}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <p className="ctl-klein">Hervorgehoben sind die Runden, in denen ihr wie im besten Weg entschieden habt. Ein Punkt steht für eine übersprungene Runde.</p>
    </section>
  );
}

function KpiBlock({ state }: { state: PublicState }) {
  const reveal = state.reveal;
  const practice = state.round?.practice ?? false;
  return (
    <section className="ctl-block" aria-labelledby="ctl-t-kennzahlen">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-kennzahlen">
          Kennzahlen
        </h2>
        <span className="ctl-notiz">{practice ? 'Probe-Stand, zählt nicht' : 'Wert und Veränderung seit Start'}</span>
      </div>
      <ul className="kennzahlen ctl-kennzahlen">
        {state.kpis.map((k) => {
          const step = reveal ? (reveal.after[k.key] ?? k.value) - (reveal.before[k.key] ?? k.value) : null;
          return (
            <li key={k.key} className="kennzahl">
              <span className="kennzahl-wert num">
                {formatValue(k.value)}
                <small className={k.delta > 0 ? 'ist-plus' : k.delta < 0 ? 'ist-minus' : undefined}>
                  {formatDelta(k.delta)}
                </small>
              </span>
              <span className="kennzahl-label">{k.label}</span>
              {step !== null && <span className="ctl-schritt num">diese Runde {formatDelta(step)}</span>}
            </li>
          );
        })}
      </ul>
      {reveal && reveal.delayed.length > 0 && (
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
