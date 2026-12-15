import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ControlAction, ControlState, GameLive, PublicState } from '@nordlicht/shared';
import { ShareRows } from '../components/ShareRows';
import { Shell } from '../components/Shell';
import { downloadCsv, resetCsvFileName, sessionParticipants } from './control/namen';
import { PasswordGate } from '../components/PasswordGate';
import { VoteBars } from '../components/VoteBars';
import { useGame, type GameStatus } from '../lib/useGame';
import { getControlPin } from '../lib/auth';
import { formatDelta } from '../lib/format';
import { ConfirmRow, CONFIRM_MS } from './control/ConfirmRow';
import { ControlChart } from './control/ControlChart';
import { Namensliste } from './control/Namensliste';
import { PinForm } from './control/PinForm';
import { ResetDialog } from './control/ResetDialog';
import { useSchliessen } from '../components/Uebergang';
import { Wechseltext } from '../components/Wechseltext';
import { RoundProgress } from './control/RoundProgress';
import { useSchmal } from './control/useSchmal';
import { GameBlock, GameRanking, Podium } from './control/GameBlock';
import { MediaBlock } from './control/MediaBlock';
import {
  ackMessage,
  beamerLine,
  castLabel,
  castVotes,
  groupsLine,
  monthLabel,
  phaseLabel,
  pinMessage,
  roundLabel,
  successLabel,
} from './control/text';
import '../styles/control.css';

/** Wie lange eine Fehlerzeile stehen bleibt */
const ERROR_MS = 6000;
/** So lange wartet die Seite nach dem Verbinden auf die Anmeldung mit gespeicherter PIN */
const AUTO_AUTH_MS = 3000;
/** So lange sperren sich Weiter und Zurück nach dem Auslösen, gegen Doppeltipp */
const STEP_LOCK_MS = 500;
/** Weiter ohne Zeiger (Tastatur): Lichtwelle aus der Mitte, wenn so lange kein Zeiger gedrückt hat */
const POINTER_RECENT_MS = 400;
/** Feste Hilfe in der Abstimmung: Fragen an den Raum */
const IMPULSE = ['Wer hat C gewählt, und warum?', 'Hat jemand nach dem Gespräch umgeschwenkt?'];

export type ConfirmKey = 'reset' | 'skip' | 'clear';

/* ---------- Rahmen ---------- */

export function ControlFrame({
  connection,
  code,
  docked = false,
  children,
}: {
  connection?: GameStatus;
  /** Session-Code, steht immer oben in der Kopfzeile */
  code?: string | null;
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
            {code && (
              <span className="ctl-kopf-code" aria-label={`Session-Code ${code}`}>
                <span className="ctl-kopf-code-marke">Code</span>
                <strong className="num">{code}</strong>
              </span>
            )}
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
  /** Live-Stand des laufenden Spiels (Kanal `game`), sonst null */
  live?: GameLive | null;
  /** Uhrversatz zum Server in ms (Serverzeit ≈ Date.now() + serverOffset) */
  serverOffset?: number;
  /** Nur für die Vorschau: Rückfrage, die beim Start offen ist */
  initialConfirm?: ConfirmKey | null;
  /** Nur für die Vorschau: Namensliste beim Start aufgeklappt */
  initialNamesOpen?: boolean;
  /** Nur für die Vorschau: auf dem Handy den Abschnitt „Eingreifen“ beim Start aufgeklappt */
  initialInterveneOpen?: boolean;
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
  live = null,
  serverOffset = 0,
  initialConfirm = null,
  initialNamesOpen = false,
  initialInterveneOpen = false,
}: ControlViewProps) {
  const schmal = useSchmal();
  const [confirm, setConfirm] = useState<ConfirmKey | null>(initialConfirm);
  const resetButton = useRef<HTMLButtonElement>(null);
  const stepLockedUntil = useRef(0);
  // Lichtwelle im Weiter-Knopf: n startet sie neu, x/y in px vom Knopfrand (null = Mitte)
  const [welle, setWelle] = useState<{ n: number; x: number | null; y: number | null } | null>(null);
  const lastPointer = useRef(0);
  // Reset-Ebene bleibt beim Schließen kurz stehen und blendet aus (--ctl-abdunkeln, --ctl-karte)
  const resetEbene = useSchliessen(confirm === 'reset', 320);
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

  // Reset: Die Namen des laufenden Durchgangs landen vorher als CSV im Download-Ordner dieses Geräts,
  // zusätzlich zur Datei, die der Server ablegt. Ohne Namen keine Datei.
  const resetNow = (newCode: boolean) => {
    if (locked || !state) return setConfirm(null);
    const namen = sessionParticipants(control.participants, state.sessionCode);
    if (namen.length > 0) downloadCsv(namen, resetCsvFileName(state.sessionCode));
    act({ type: 'reset', newCode });
  };

  // Weiter und Zurück sperren sich nach dem Auslösen kurz selbst. Der Server antwortet oft schneller als
  // ein Doppeltipp dauert; ohne Sperre träfe der zweite Tipp schon den neuen Knopf (öffnen, dann schließen).
  const step = (type: 'next' | 'back') => {
    if (locked) return;
    const now = performance.now();
    if (now < stepLockedUntil.current) return;
    stepLockedUntil.current = now + STEP_LOCK_MS;
    if (type === 'next' && now - lastPointer.current > POINTER_RECENT_MS) {
      setWelle((w) => ({ n: (w?.n ?? 0) + 1, x: null, y: null }));
    }
    act({ type });
  };

  // Tastatur: Pfeil rechts oder Leertaste = Weiter, Pfeil links = Zurück, Escape schließt die Rückfrage
  // Während das Spiel läuft, beendet Weiter es: dann nur per Klick, eine verirrte Leertaste bricht nichts ab
  const gameRunning = state?.phase === 'game_live';
  const keys = useRef({ canNext: false, canBack: false, confirmOpen: false, step, close: () => setConfirm(null) });
  keys.current = {
    canNext: control.canNext && !locked && !gameRunning,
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

  const hint = state.phase === 'final' ? 'Das Spiel ist zu Ende. Für den nächsten Durchgang setzt ihr unter „Session“ zurück.' : null;
  const beamer = beamerLine(state, control);
  const month = monthLabel(state);
  // Rollenhinweise liegen in media, intro und voting einer Runde mit Hinweisen auf den Handys
  const hintsActive = !!state.round?.hasHints && (state.phase === 'media' || state.phase === 'intro' || state.phase === 'voting');

  /* ----- Bausteine, auf dem Laptop und auf dem Handy dieselben ----- */

  const offlineNote = offline && (
    <p className="alert err" role="status">
      Die Verbindung zum Server ist unterbrochen. Die Seite verbindet sich von selbst neu, bis dahin sind die Knöpfe gesperrt.
    </p>
  );

  const where = (
    <section className="ctl-wo" aria-label="Stand">
      {/* Neuer Text gleitet: alt nach oben hinaus, neu von unten (Wechseltext.tsx) */}
      <div className="ctl-wo-zeile">
        <Wechseltext className="ctl-runde" text={roundLabel(state)} />
        <Wechseltext className="ctl-phase" text={phaseLabel(state, control.media)} />
        {month && <span className="ctl-monat">{month}</span>}
      </div>
      <p className="ctl-frage" title={`${beamer.title ? `${beamer.title} ` : ''}${beamer.text}`}>
        <span className="ctl-frage-marke">Beamer</span> {beamer.title && <b>{beamer.title}</b>} {beamer.text}
      </p>
      {hintsActive && (
        <p className="ctl-rollen">
          <span className="ctl-rollen-marke">Rollenhinweise</span> Jede Gruppe sieht einen eigenen Hinweis auf dem Handy.{' '}
          <span className="num">{groupsLine(control.groups)}</span>
        </p>
      )}
      <RoundProgress state={state} control={control} />
    </section>
  );

  // Kleine Zeile unter Weiter, z. B. "öffnet zugleich die Abstimmung"
  const nextHint = control.canNext ? control.nextHint : null;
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
        className={`btn ctl-weiter${gameRunning ? ' ist-zurueckhaltend' : ''}`}
        onPointerDown={(e) => {
          // Lichtwelle vom Druckpunkt aus; in Knopf-Pixeln, ohne die Skalierung des Eindrückens
          const r = e.currentTarget.getBoundingClientRect();
          const k = r.width ? e.currentTarget.offsetWidth / r.width : 1;
          lastPointer.current = performance.now();
          setWelle((w) => ({ n: (w?.n ?? 0) + 1, x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }));
        }}
        onClick={() => step('next')}
        disabled={locked || !control.canNext}
        aria-keyshortcuts={gameRunning ? undefined : 'ArrowRight Space'}
      >
        {welle && (
          <span
            key={welle.n}
            className="ctl-welle"
            aria-hidden="true"
            style={{ '--wx': welle.x === null ? '50%' : `${welle.x}px`, '--wy': welle.y === null ? '50%' : `${welle.y}px` } as CSSProperties}
            onAnimationEnd={() => setWelle((w) => (w?.n === welle.n ? null : w))}
          />
        )}
        <Wechseltext className="ctl-weiter-text" text={control.nextLabel || 'Weiter'} />
        {offline ? (
          <span className="ctl-weiter-sperre">Gesperrt, keine Verbindung</span>
        ) : gameRunning ? (
          <span className="ctl-taste" aria-hidden="true">
            Nur per Klick, die Tasten sind im Spiel aus
          </span>
        ) : (
          <span className="ctl-taste" aria-hidden="true">
            Pfeil rechts oder Leertaste
          </span>
        )}
      </button>
      {nextHint && <p className="ctl-weiter-folge">{nextHint}</p>}
    </div>
  );

  // Hinweis nur für die Moderation (z. B. eine Überleitung), gut lesbar direkt unter Weiter
  const noteBlock = control.note && (
    <section key={`notiz-${control.note}`} className="ctl-moderation" aria-label="Für die Moderation">
      <div className="ctl-notizkarte">
        <p className="ctl-notizkarte-marke">Für die Moderation</p>
        <p className="ctl-notizkarte-text">{control.note}</p>
      </div>
    </section>
  );
  // In der Abstimmung als feste kleine Hilfe unter den Stimmen: Fragen an den Raum
  const impulseBlock = state.phase === 'voting' && (
    <section key="impulse" className="ctl-moderation" aria-label="Fragen an den Raum">
      <div className="ctl-impulse">
        <p className="ctl-impulse-marke">Fragen an den Raum</p>
        <ul>
          {IMPULSE.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </div>
    </section>
  );

  const mediaAction = (cmd: 'play' | 'stop') => act({ type: 'media', cmd });
  const showMedia = !!control.media && (state.phase === 'media' || state.phase === 'final');
  const mediaBlock = showMedia && control.media && (
    <MediaBlock
      key={`medium-${state.phase}-${state.round?.index ?? 'bilanz'}`}
      media={control.media}
      view={state.media}
      final={state.phase === 'final'}
      locked={locked}
      onPlay={() => mediaAction('play')}
      onStop={() => mediaAction('stop')}
    />
  );

  const errorLine = <div aria-live="assertive">{error && <p className="alert err ctl-fehler">{error}</p>}</div>;

  // Eigener key je Phase: der Block blendet beim Phasenwechsel gestaffelt ein (--ctl-block, --ctl-staffel),
  // ohne auf den alten Inhalt zu warten. Innerhalb der Phase ändert er sich an Ort und Stelle (Balken und Zahlen gleiten)
  // Verlauf, Reaktion und Auflösung zeigen dieselben Stimmen: ein key, damit nichts neu einblendet
  const votesKey = state.phase === 'reaction' || state.phase === 'resolution' ? 'revealed' : state.phase;
  const middle =
    state.phase === 'lobby' ? (
      <LobbyBlock key="lobby" state={state} />
    ) : state.phase === 'final' ? (
      <>
        {mediaBlock}
        {schmal && <WinnersBlock key="sieger" state={state} />}
        <FinalBlock key="final" state={state} />
      </>
    ) : state.phase === 'media' ? (
      mediaBlock
    ) : control.game ? (
      <GameBlock
        key={`spiel-${control.game.index}-${state.phase}`}
        state={state}
        game={control.game}
        live={live}
        serverOffset={serverOffset}
        showRanking={schmal}
      />
    ) : (
      <>
        {state.phase === 'resolution' && <ResolutionBlock key={`aufloesung-${state.round?.index}`} state={state} />}
        <VotesBlock key={`stimmen-${state.round?.index}-${votesKey}`} state={state} control={control} />
        {impulseBlock}
      </>
    );
  const inRound = !!state.round || !!state.game;

  const skip = (
    <div className="ctl-gefahr">
      {confirm === 'skip' ? (
        <ConfirmRow
          question="Runde wirklich überspringen?"
          detail={
            state.game
              ? 'Das Spiel zählt dann nicht, keine Kennzahl ändert sich.'
              : 'Die Stimmen dieser Runde zählen dann nicht, keine Kennzahl ändert sich.'
          }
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

  const groupOf = new Map(control.players.map((p) => [p.number, p.group]));
  const sessionData = (
    <>
      {control.lastExport && (
        <p className="ctl-export">
          Namensliste gespeichert: <span className="ctl-export-datei">{control.lastExport.file}</span> (
          {control.lastExport.count} {control.lastExport.count === 1 ? 'Name' : 'Namen'})
        </p>
      )}
      <dl className="ctl-daten">
        <div>
          <dt>Beigetreten im laufenden Durchgang</dt>
          <dd className="ctl-daten-gross num">{state.playerCount}</dd>
        </div>
      </dl>
      {control.groups.length > 0 && state.playerCount > 0 && (
        <p className="ctl-gruppen num">
          <span className="ctl-gruppen-marke">Rollengruppen</span> {groupsLine(control.groups)}
        </p>
      )}
      <Namensliste
        groupOf={groupOf}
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
    </div>
  );

  const resetDialog = resetEbene.da && (
    <ResetDialog
      closing={resetEbene.raus}
      layerRef={resetEbene.ref}
      onLayerAnimationEnd={resetEbene.onAnimationEnd}
      disabled={locked}
      onChoose={resetNow}
      onCancel={() => setConfirm(null)}
      returnFocus={resetButton}
    />
  );

  /* ----- Handy: Stand oben, Weiter unten angeheftet, alles Weitere aufklappbar ----- */

  if (schmal) {
    const phoneHint =
      state.phase === 'final' ? 'Das Spiel ist zu Ende. Für den nächsten Durchgang setzt ihr unter „Neuer Durchgang (Reset)“ zurück.' : null;

    return (
      <ControlFrame connection={connection} code={state.sessionCode} docked>
        <div className="ctl ctl-handy">
          {offlineNote}
          {where}
          {phoneHint && <p className="alert note ctl-hinweis">{phoneHint}</p>}
          {noteBlock}
          {middle}
          <KpiBlock state={state} />
          {state.phase !== 'lobby' && (
            <Section id="ctl-a-verlauf" title="Verlauf">
              <ControlChart state={state} bare />
            </Section>
          )}
          {inRound && (
            <Section
              id="ctl-a-eingreifen"
              title="Eingreifen"
              info="Überspringen"
              initialOpen={initialInterveneOpen || initialConfirm === 'skip'}
            >
              {skip}
            </Section>
          )}
          <Section
            id="ctl-a-session"
            title="Session und Namen"
            info={`${state.playerCount} dabei`}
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
    <ControlFrame connection={connection} code={state.sessionCode}>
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

          {/* 2a. Hinweis für die Moderation */}
          {noteBlock}

          {/* 3. Stimmen, in Lobby und Bilanz stattdessen Beitritt und Ergebnis */}
          {middle}

          {/* 3a. Verlauf wie auf dem Beamer, ab Spielstart */}
          {state.phase !== 'lobby' && <ControlChart state={state} />}
        </div>

        <div className="ctl-spalte">
          {/* 3b. Rangliste im Spiel bzw. Sieger:innen in der Bilanz, oben rechts gut ablesbar */}
          {control.game && <GameRanking key={`rang-${control.game.index}-${state.phase}`} state={state} game={control.game} />}
          {state.phase === 'final' && <WinnersBlock key="sieger" state={state} />}

          {/* 4. Eingreifen, nur während einer Runde oder eines Spiels */}
          {inRound && (
            <section className="ctl-block" aria-labelledby="ctl-t-eingreifen">
              <div className="ctl-block-kopf">
                <h2 className="ctl-titel" id="ctl-t-eingreifen">
                  Eingreifen
                </h2>
              </div>
              {skip}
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
  const started = state.phase !== 'intro';
  const cast = castVotes(state, control);
  // Im Verlauf steht je Option zusätzlich der Anteil, mit dem sie in die Wirkung eingeht
  const shares = state.reveal?.shares ?? null;
  const noVotes = !!shares && shares.every((s) => s.percent === 0);

  return (
    <section className={`ctl-block ctl-stimmen${started ? '' : ' ist-ruhend'}`} aria-labelledby="ctl-t-stimmen">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-stimmen">
          Stimmen
        </h2>
        <span className="ctl-zaehlung">
          {started ? castLabel(cast, state.playerCount) : 'Die Abstimmung öffnet, sobald die Frage gezeigt wird.'}
        </span>
      </div>
      <VoteBars options={round.options} counts={control.counts} shares={shares} size="phone" />
      {noVotes && <p className="ctl-ergebnis">Keine Stimmen, die Kennzahlen bleiben.</p>}
    </section>
  );
}

function LobbyBlock({ state }: { state: PublicState }) {
  return (
    <section className="ctl-block ctl-beitritt" aria-labelledby="ctl-t-beitritt">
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
    <section className="ctl-block ctl-bilanz" aria-labelledby="ctl-t-bilanz">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-bilanz">
          Ergebnis
        </h2>
        <span className="ctl-zaehlung">Durchschnitt {f.average.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</span>
      </div>
      {f.headline && (
        <p className="ctl-ende">
          <span className="ctl-ende-quelle">{f.headline.source}:</span> {f.headline.title}
        </p>
      )}
      {f.ending && (
        <>
          <p className="ctl-ende">{f.ending.title}</p>
          <p className="ctl-ende-text">{f.ending.text}</p>
        </>
      )}
      <h3 className="cap cy ctl-abst-kopf" id="ctl-t-abstimmungen">
        Abstimmungen je Runde
      </h3>
      <ShareRows rounds={f.rounds} labelledBy="ctl-t-abstimmungen" />
    </section>
  );
}

/** Sieger:innen beider Spiele für die Preisübergabe in der Bilanz */
function WinnersBlock({ state }: { state: PublicState }) {
  const games = state.final?.games ?? [];
  if (games.length === 0) return null;
  return (
    <section className="ctl-block ctl-bilanz ctl-siegerblock" aria-labelledby="ctl-t-sieger">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-sieger">
          Sieger:innen für die Preisübergabe
        </h2>
      </div>
      <ul className="ctl-siegerliste">
        {games.map((g) => (
          <li key={g.index} className="ctl-siegerliste-spiel">
            <p className="ctl-siegerliste-kopf">
              <b>
                Spiel {g.number}: {g.title}
              </b>
              <span className="ctl-siegerliste-erfolg">
                {g.skipped || !g.result ? 'übersprungen' : successLabel(g.kind, g.result.success)}
              </span>
            </p>
            {!g.skipped && g.result && <Podium kind={g.kind} gameNumber={g.number} top={g.result.top} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Auflösung der Runde: was der Beamer zeigt, damit die erzählende Person anknüpfen kann */
function ResolutionBlock({ state }: { state: PublicState }) {
  const r = state.resolution;
  if (!r) return null;
  return (
    <section className="ctl-block ctl-aufloesung" aria-labelledby="ctl-t-aufloesung">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-aufloesung">
          Auflösung
        </h2>
      </div>
      {r.text && <p className="ctl-aufloesung-text">{r.text}</p>}
      {r.points.length > 0 && (
        <p className="ctl-notiz">
          {r.pointsTitle ? <b>{r.pointsTitle}: </b> : null}
          {r.points.join(', ')}
        </p>
      )}
      {r.stands.length > 0 && <p className="ctl-notiz">Passende Stände: {r.stands.join(', ')}</p>}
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
              <b className="ist-warnung">Spätfolge</b> aus „{d.fromRoundTitle}“ (Option {d.fromOption}, {d.percent} % der Stimmen): {d.text}{' '}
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
        live={game.live}
        serverOffset={game.serverOffset}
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
    <ControlFrame connection={game.status} code={game.state?.sessionCode}>
      {autoWait && game.status !== 'offline' ? (
        <p className="ctl-warten">Anmeldung läuft …</p>
      ) : (
        <PinForm onSubmit={submitPin} busy={pinBusy} disabled={game.status !== 'connected'} error={pinError} note={note} />
      )}
    </ControlFrame>
  );
}
