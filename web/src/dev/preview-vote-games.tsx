// Vorschau der Handy-Spiele ohne Server: /preview-vote-games.html
// Ein kleiner nachgebauter Server (Uhr, Live-Kanal, Annahme der Meldungen, Auswertung) mit den Regeln aus
// shared/src/engine.ts. Die Sendefunktionen sind Attrappen und schreiben mit (Tafel links und window.__vorschau).
//
// Schalter (Adresse):
//   spiel=tap|phishing            Spielart
//   phase=intro|live|ergebnis     Phase
//   fall=…                        live: normal, spaet (später beigetreten), laeuft (Welle läuft schon, kein Merker),
//                                 zuspaet (zu wenig Zeit übrig), neuladen (Seite mitten im Spiel neu geladen),
//                                 netz (phishDone scheitert zweimal: offline)
//                                 ergebnis: platz, ohne (nicht gewertet), verfehlt, zugeschaut
//   tempo=2                       Zeitraffer: alle Zeiten der Konfiguration geteilt durch 2
//   seed=7                        fester Startwert für den Zeitplan der Welle (Reihenfolge, Abstände, Bahnen)
//   bot=perfekt|gemischt          spielt die Phishing-Welle selbst (gemischt: eine rote durch, eine grüne weggetippt)
//   versatz=5000                  Uhr des Servers geht so viele ms vor (prüft den Uhrabgleich)
//   spieler=12                    Teilnehmende
//   foto=1                        ohne Tafel, Handy füllt das Fenster; w=390 hält die Breite
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  acceptPhishProgress, acceptTaps, checkPhishRun, fillPlaceholders, gameTextsWithTarget, shieldTotals, tapTarget,
  type Ack, type GameLive, type GameResultView, type GameTexts, type GameView, type MeState, type PhishingConfig,
  type PhishRun, type PublicState, type TapConfig, type TopEntry,
} from '@nordlicht/shared';
import scenario from '../../../content/scenario.json';
import { Shell } from '../components/Shell';
import { InitialBadge } from '../components/InitialBadge';
import { GamePlay } from '../pages/vote/games/GamePlay';
import { merkerKey, setzeStartwert } from '../pages/vote/games/phishLauf';
import '../styles/app.css';
import '../styles/vote.css';

const CODE = 'K7Q2';
const NAMEN = ['Mia', 'Jonas', 'Lea', 'Ben', 'Emma', 'Paul', 'Lina', 'Finn', 'Sara', 'Noah', 'Ida', 'Tom', 'Ela', 'Max', 'Nora'];

const p = new URLSearchParams(window.location.search);
const spiel = p.get('spiel') === 'phishing' ? 'phishing' : 'tap';
const phaseParam = p.get('phase') ?? 'intro';
const fall = p.get('fall') ?? '';
const tempo = Math.max(0.1, Number(p.get('tempo')) || 1);
const seed = p.get('seed');
const bot = p.get('bot');
const versatz = Number(p.get('versatz')) || 0;
const spieler = Math.max(0, Number(p.get('spieler') ?? 12));
const foto = !!p.get('foto');

/** Fester Zufall (mulberry32) */
function zufallAus(s: number) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const simZufall = zufallAus(Number(seed ?? 99) + 1);
if (seed != null) setzeStartwert(Number(seed));

// ---- Spielrunde aus der Szenario-Datei, Zeiten im Zeitraffer ----
interface DateiSpiel { id: number; title: string; month?: string; game: TapConfig | PhishingConfig; texts: GameTexts; stands?: string[] }
const runden = (scenario as unknown as { rounds: (DateiSpiel & { type?: string })[] }).rounds;
const indexInDatei = runden.findIndex((r) => r.type === 'game' && r.game.kind === spiel);
const runde = runden[indexInDatei]!;
const spielNummer = runden.filter((r, i) => r.type === 'game' && i <= indexInDatei).length;

function raffe(c: TapConfig | PhishingConfig): TapConfig | PhishingConfig {
  if (c.kind === 'tap') return { ...c, countdownSec: c.countdownSec / tempo, durationSec: c.durationSec / tempo };
  return {
    ...c,
    countdownSec: c.countdownSec / tempo,
    gapMinMs: Math.round(c.gapMinMs / tempo),
    gapMaxMs: Math.round(c.gapMaxMs / tempo),
    redFlightMinMs: Math.round(c.redFlightMinMs / tempo),
    redFlightMaxMs: Math.round(c.redFlightMaxMs / tempo),
    greenFlightMs: Math.round(c.greenFlightMs / tempo),
    minAvgReactionMs: Math.round(c.minAvgReactionMs / tempo),
    maxDurationSec: c.maxDurationSec / tempo,
  };
}
const cfg = raffe(runde.game);
const srv = () => Date.now() + versatz;

const target = cfg.kind === 'tap' ? tapTarget(cfg, spieler) : shieldTotals(cfg, spieler).needed;
const redTotal = cfg.kind === 'phishing' ? shieldTotals(cfg, spieler).redTotal : null;

// ---- Mitschrift ----
interface Zeile { t: number; art: string; daten: unknown }
const mitschrift: Zeile[] = [];
const sim = { startsAt: 0, endsAt: 0, srv, mitschrift, cfg };
(window as unknown as { __vorschau: typeof sim }).__vorschau = sim;

type Phase = 'game_intro' | 'game_live' | 'game_result';
const startPhase: Phase = phaseParam === 'live' ? 'game_live' : phaseParam === 'ergebnis' ? 'game_result' : 'game_intro';

function gameView(phase: Phase, startsAt: number | null, endsAt: number | null, result: GameResultView | null): GameView {
  return {
    index: indexInDatei, id: runde.id, number: spielNummer, total: 2, kind: spiel, title: runde.title, month: runde.month ?? null,
    texts: gameTextsWithTarget(runde.texts, target), config: cfg, stands: runde.stands ?? [], participants: spieler,
    target, redTotal, startsAt: phase === 'game_intro' ? null : startsAt, endsAt: phase === 'game_intro' ? null : endsAt,
    serverNow: srv(), result,
  };
}

function publicState(game: GameView, phase: Phase): PublicState {
  return {
    sessionCode: CODE, title: 'Mission Nordlicht', client: 'Nordlicht Reisen', phase, playerCount: spieler, hasPractice: true,
    round: null, game, media: null, mediaPlay: { playing: false, token: 0 }, resolution: null, votes: null,
    kpis: [], history: [], reveal: null, reaction: null, final: null,
  };
}

const meBasis = { joined: true, name: 'Mia', number: 7, vote: null, group: 1, hint: null } as const;

// ---- Mitspielende (erfunden) ----
const andere = Array.from({ length: Math.max(0, spieler - 1) }, (_, i) => ({
  number: i < 6 ? i + 1 : i + 2,
  name: NAMEN[(i + 1) % NAMEN.length]!,
  rate: 0.9 + simZufall() * 1.6,               // Taps pro Sekunde
  anteil: 0.72 + simZufall() * 0.28,           // Anteil abgewehrter roter Meldungen
  dauerMs: (15000 + simZufall() * 5000) / tempo,
  totalMs: Math.round(11000 + simZufall() * 9000),
}));

function rangliste(eintraege: { number: number; name: string; value: number }[], richtung: 'asc' | 'desc'): TopEntry[] {
  const s = [...eintraege].sort((a, b) => (richtung === 'asc' ? a.value - b.value : b.value - a.value) || a.number - b.number);
  return s.map((e, i) => ({ rank: i + 1, ...e }));
}

/** Auswertung wie der Server (vereinfacht, Zahlen über die Regeln aus engine.ts) */
function werteAus(own: { taps: number; run: PhishRun | null; closed: number; leaked: number; greenTapped: number }, verfehlt = false) {
  if (cfg.kind === 'tap') {
    const t = cfg.durationSec;
    const werte = andere.map((a) => ({ number: a.number, name: a.name, value: Math.round(a.rate * t * (verfehlt ? 0.45 : 1)) }));
    const alle = [...werte, { number: 7, name: 'Mia', value: own.taps }].filter((e) => e.value > 0);
    const value = alle.reduce((s, e) => s + e.value, 0);
    const success = value >= target;
    const rang = rangliste(alle, 'desc');
    const result: GameResultView = {
      success, participants: spieler, value, target, redTotal: null, missed: null, top: rang.slice(0, 3),
      message: fillPlaceholders(success ? runde.texts.success : runde.texts.failure, { Ziel: target, Anzahl: value }),
      effects: success ? runde.game.effects.success : runde.game.effects.failure,
    };
    const me: MeState = { ...meBasis, game: { kind: 'tap', playing: true, taps: own.taps, rank: rang.find((e) => e.number === 7)?.rank ?? null } };
    return { result, me };
  }
  const rote = cfg.redCount;
  const werte = andere.map((a) => ({ number: a.number, name: a.name, closed: Math.round(rote * (verfehlt ? a.anteil - 0.3 : a.anteil)), totalMs: a.totalMs }));
  const value = Math.min(redTotal!, werte.reduce((s, e) => s + e.closed, 0) + own.closed);
  const success = (redTotal ?? 0) > 0 && value >= target;
  const check = own.run ? checkPhishRun(cfg, own.run) : null;
  const gewertet = [...werte.filter((e) => e.closed >= rote - 5).map((e) => ({ number: e.number, name: e.name, value: e.totalMs }))];
  if (own.run && check?.ranked) gewertet.push({ number: 7, name: 'Mia', value: own.run.totalMs });
  const rang = rangliste(gewertet, 'asc');
  const missed = redTotal! - value;
  const result: GameResultView = {
    success, participants: spieler, value, target, redTotal, missed, top: rang.slice(0, 3),
    message: fillPlaceholders(success ? runde.texts.success : runde.texts.failure, { Ziel: target, Anzahl: missed }),
    effects: success ? runde.game.effects.success : runde.game.effects.failure,
  };
  const me: MeState = {
    ...meBasis,
    game: {
      kind: 'phishing', playing: true, done: !!own.run, closed: own.closed, leaked: own.leaked, greenTapped: own.greenTapped,
      totalMs: own.run?.totalMs ?? null, ranked: !!check?.ranked, rank: check?.ranked ? rang.find((e) => e.number === 7)?.rank ?? null : null,
    },
  };
  return { result, me };
}

/** Feste Ergebnisse für phase=ergebnis */
function festesErgebnis() {
  const verfehlt = fall === 'verfehlt';
  if (cfg.kind === 'tap') return werteAus({ taps: 214, run: null, closed: 0, leaked: 0, greenTapped: 0 }, verfehlt);
  if (fall === 'ohne') return werteAus({ taps: 0, run: { totalMs: 9100, closed: 18, leaked: 0, greenTapped: 0 }, closed: 18, leaked: 0, greenTapped: 0 }, verfehlt);
  return werteAus({ taps: 0, run: { totalMs: 15800, closed: 23, leaked: 2, greenTapped: 0 }, closed: 23, leaked: 2, greenTapped: 0 }, verfehlt);
}

function Sim() {
  const [phase, setPhase] = useState<Phase>(startPhase);
  const zeiten = useMemo(() => {
    const countdown = cfg.countdownSec * 1000;
    const dauer = (cfg.kind === 'tap' ? cfg.durationSec : cfg.maxDurationSec) * 1000;
    // Spiel läuft schon (spät, Neuladen): Start liegt zurück
    const zurueck = fall === 'neuladen' ? 8000 / tempo : fall === 'laeuft' ? 5000 / tempo : fall === 'zuspaet' ? dauer - 20000 / tempo : 0;
    const startsAt = zurueck ? srv() - zurueck : srv() + countdown;
    return { startsAt, endsAt: startsAt + dauer };
  }, []);
  sim.startsAt = zeiten.startsAt;
  sim.endsAt = zeiten.endsAt;

  const angenommen = useRef({ taps: fall === 'neuladen' ? 37 : 0, closed: 0, leaked: 0, greenTapped: 0, run: null as PhishRun | null, versuche: 0 });
  const [me, setMe] = useState<MeState>(() => {
    if (phase === 'game_result') return festesErgebnis().me;
    if (phase === 'game_intro') return { ...meBasis, game: null };
    const playing = fall !== 'spaet';
    if (cfg.kind === 'tap') return { ...meBasis, game: { kind: 'tap', playing, taps: angenommen.current.taps, rank: null } };
    if (fall === 'neuladen') {
      angenommen.current.closed = 4;
      angenommen.current.leaked = 1;
      // Merker wie nach einem echten Neuladen mitten in der Welle
      sessionStorage.setItem(merkerKey(CODE, indexInDatei), JSON.stringify({ startsAt: zeiten.startsAt, closed: 4, leaked: 1, greenTapped: 0, totalMs: 4300, fertig: false, bestaetigt: false }));
    }
    const a = angenommen.current;
    return { ...meBasis, game: { kind: 'phishing', playing, done: false, closed: a.closed, leaked: a.leaked, greenTapped: 0, totalMs: null, ranked: false, rank: null } };
  });
  const [result, setResult] = useState<GameResultView | null>(() => (phase === 'game_result' ? festesErgebnis().result : null));
  const [live, setLive] = useState<GameLive | null>(null);
  const [, neu] = useState(0);

  const log = (art: string, daten: unknown) => {
    mitschrift.push({ t: Math.round(srv() - zeiten.startsAt), art, daten });
    neu((n) => n + 1);
  };

  // Live-Kanal etwa alle 200 ms, Ende bei endsAt (+ graceMs) bzw. wenn alle fertig sind
  useEffect(() => {
    if (phase !== 'game_live') return;
    const takt = window.setInterval(() => {
      const t = srv();
      const seit = Math.max(0, Math.min(t, zeiten.endsAt) - zeiten.startsAt);
      const a = angenommen.current;
      let value = 0;
      let leaked = 0;
      let done = 0;
      if (cfg.kind === 'tap') {
        value = a.taps + andere.reduce((s, o) => s + Math.floor(o.rate * (seit / 1000) * tempo), 0);
      } else {
        for (const o of andere) {
          const anteil = Math.min(1, seit / o.dauerMs);
          const zu = Math.round(cfg.redCount * o.anteil);
          value += Math.floor(zu * anteil);
          leaked += Math.floor((cfg.redCount - zu) * anteil);
          if (anteil >= 1) done += 1;
        }
        value += a.closed;
        leaked += a.leaked;
        if (a.run) done += 1;
      }
      const over = t >= zeiten.endsAt;
      setLive({ index: indexInDatei, serverNow: t, startsAt: zeiten.startsAt, endsAt: zeiten.endsAt, participants: spieler, target, value, leaked, done, over });
      const alleFertig = cfg.kind === 'phishing' && !!a.run && andere.every((o) => seit >= o.dauerMs);
      if (t >= zeiten.endsAt + cfg.graceMs || (alleFertig && t >= zeiten.startsAt + 1500)) {
        const aus = werteAus(a);
        setResult(aus.result);
        setMe(aus.me);
        setPhase('game_result');
        log('auswertung', { value: aus.result.value, success: aus.result.success });
      }
    }, 200);
    return () => window.clearInterval(takt);
  }, [phase]);

  const sendTaps = (taps: number) => {
    const a = angenommen.current;
    if (phase !== 'game_live' || cfg.kind !== 'tap') return;
    a.taps = acceptTaps(cfg, a.taps, taps, srv() - zeiten.startsAt);
    log('game:taps', { taps, angenommen: a.taps });
  };
  const sendPhish = (closed: number, leaked: number) => {
    const a = angenommen.current;
    if (phase !== 'game_live' || cfg.kind !== 'phishing') return;
    const n = acceptPhishProgress(cfg, a, { closed, leaked }, srv() - zeiten.startsAt);
    a.closed = n.closed;
    a.leaked = n.leaked;
    log('game:phish', { closed, leaked, angenommen: n });
  };
  const sendPhishDone = (run: PhishRun): Promise<Ack> => {
    const a = angenommen.current;
    a.versuche += 1;
    const versuch = a.versuche;
    return new Promise((res) =>
      window.setTimeout(() => {
        if (cfg.kind !== 'phishing') return res({ ok: false, error: 'falsches Spiel' });
        if (fall === 'netz' && versuch <= 2) {
          log('game:phishDone', { run, antwort: 'offline' });
          return res({ ok: false, error: 'offline' });
        }
        if (srv() > zeiten.endsAt + cfg.graceMs) return res({ ok: false, error: 'Das Spiel ist schon ausgewertet' });
        const check = checkPhishRun(cfg, run, srv() - zeiten.startsAt);
        if (!check.valid) {
          log('game:phishDone', { run, antwort: 'Ungültiges Ergebnis' });
          return res({ ok: false, error: 'Ungültiges Ergebnis' });
        }
        if (!a.run) {
          a.run = run;
          a.closed = Math.max(a.closed, run.closed);
          a.leaked = Math.max(a.leaked, run.leaked);
          a.greenTapped = run.greenTapped;
          setMe({ ...meBasis, game: { kind: 'phishing', playing: true, done: true, closed: run.closed, leaked: run.leaked, greenTapped: run.greenTapped, totalMs: run.totalMs, ranked: false, rank: null } });
        }
        log('game:phishDone', { run, check, antwort: 'ok' });
        res({ ok: true });
      }, 250),
    );
  };

  const game = gameView(phase, zeiten.startsAt, zeiten.endsAt, result);
  const state = publicState(game, phase);
  const phone = (
    <Shell
      variant="phone"
      className="vt"
      right={
        <>
          <span className="vt-nr">Spieler 7</span>
          <InitialBadge name="Mia" size={36} />
        </>
      }
    >
      <div className="vt-inhalt">
        <GamePlay key={phase} state={state} me={me} live={phase === 'game_live' ? live : null} sendTaps={sendTaps} sendPhish={sendPhish} sendPhishDone={sendPhishDone} />
      </div>
    </Shell>
  );
  if (foto) return phone;
  return (
    <div className="pv-root">
      <Tafel phase={phase} />
      <div className="pv-handy">{phone}</div>
    </div>
  );
}

function link(teil: Record<string, string | null>) {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(teil)) {
    if (v == null) q.delete(k);
    else q.set(k, v);
  }
  return `?${q.toString()}`;
}

function Tafel({ phase }: { phase: Phase }) {
  const wahl = (name: string, werte: string[], aktuell: string) => (
    <p className="pv-wahl">
      <span>{name}</span>
      {werte.map((w) => (
        <a key={w} href={link({ [name]: w || null })} className={w === aktuell ? 'ist-an' : undefined}>
          {w || 'normal'}
        </a>
      ))}
    </p>
  );
  return (
    <aside className="pv-tafel">
      <h1 className="h2">Handy-Spiele</h1>
      <p className="sm">Phase jetzt: {phase}. Server, Uhr und Mitspielende sind nachgebaut.</p>
      {wahl('spiel', ['tap', 'phishing'], spiel)}
      {wahl('phase', ['intro', 'live', 'ergebnis'], phaseParam)}
      {wahl('fall', ['', 'spaet', 'laeuft', 'zuspaet', 'neuladen', 'netz'], fall)}
      {wahl('fall', ['platz', 'ohne', 'verfehlt'], fall)}
      {wahl('tempo', ['1', '2', '4'], String(tempo))}
      {wahl('seed', ['', '7', '42'], seed ?? '')}
      {wahl('bot', ['', 'perfekt', 'gemischt'], bot ?? '')}
      <p className="pv-wahl">
        <a href={window.location.search || '?'}>Neu starten</a>
      </p>
      <h2 className="cap">Mitschrift (Zeit seit startsAt)</h2>
      <ol className="pv-log">
        {mitschrift.slice(-14).map((z, i) => (
          <li key={i}>
            <b>{z.t} ms</b> {z.art} {JSON.stringify(z.daten)}
          </li>
        ))}
      </ol>
    </aside>
  );
}

// ---- Bot für die Phishing-Welle: tippt jede rote Meldung 250 bis 700 ms nach dem Erscheinen, misst selbst mit ----
interface BotLog { art: string; tippe: boolean; ms: number | null; nr: number }
function starteBot(art: string) {
  const r = zufallAus(Number(seed ?? 5) + 17);
  const log: BotLog[] = [];
  (window as unknown as { __bot: BotLog[] }).__bot = log;
  let rote = 0;
  let gruene = 0;
  const gesehen = new WeakSet<Element>();
  const pruefe = () => {
    for (const el of document.querySelectorAll('.pw-karte:not(.ist-geist)')) {
      if (gesehen.has(el)) continue;
      gesehen.add(el);
      const t0 = performance.now();
      const rot = el.classList.contains('pw-rot');
      let tippe = rot;
      if (rot) {
        rote += 1;
        if (art === 'gemischt' && rote === 4) tippe = false;
      } else {
        gruene += 1;
        if (art === 'gemischt' && gruene === 1) tippe = true;
      }
      const nr = Number((el as HTMLElement).dataset.nr);
      const eintrag: BotLog = { art: rot ? 'rot' : 'gruen', tippe, ms: null, nr };
      log.push(eintrag);
      if (!tippe) continue;
      const warte = (250 + r() * 450) / tempo;
      window.setTimeout(() => {
        if (!el.isConnected) return;
        const b = el.getBoundingClientRect();
        const ev = new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerId: 1, pointerType: 'touch', isPrimary: true,
        });
        eintrag.ms = performance.now() - t0;
        el.dispatchEvent(ev);
      }, warte);
    }
  };
  new MutationObserver(pruefe).observe(document.getElementById('root')!, { childList: true, subtree: true });
}
if (bot) starteBot(bot);

// ---- Rahmen der Vorschau ----
const stil = document.createElement('style');
stil.textContent = `
.pv-root { position: absolute; inset: 0; display: flex; gap: 24px; padding: 16px; background: var(--navy); overflow: auto; }
.pv-tafel { flex: 1; min-width: 300px; max-width: 560px; display: flex; flex-direction: column; gap: 10px; }
.pv-wahl { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 14px; }
.pv-wahl span { width: 56px; color: var(--text3); }
.pv-wahl a { padding: 4px 10px; border: 1px solid var(--linie-mittel); border-radius: 4px; color: var(--text); text-decoration: none; }
.pv-wahl a.ist-an { background: var(--aktion); border-color: var(--aktion); }
.pv-log { list-style: none; font: 12px/1.45 ui-monospace, Menlo, monospace; color: var(--text2); }
.pv-log b { color: var(--text); }
.pv-handy { position: relative; flex: none; width: 390px; height: min(844px, calc(100vh - 32px)); border: 1px solid var(--linie-stark); }
`;
document.head.appendChild(stil);

// Headless-Chrome hat eine Mindestbreite von etwa 500 px; ?w=390 hält die Seite auf Handybreite
const w = Number(p.get('w'));
if (w > 0) Object.assign(document.getElementById('root')!.style, { right: 'auto', width: `${w}px` });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sim />
  </StrictMode>,
);
