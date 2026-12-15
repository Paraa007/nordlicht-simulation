// Vorschau der Spielbilder auf dem Beamer, ohne Server: /preview-screen-games.html
// Ohne Parameter erscheint eine Liste der Fälle. Ein Fall simuliert einen ganzen Spielverlauf
// (game_intro → game_live mit Countdown und Live-Ständen alle 200 ms → game_result).
//
//   ?spiel=tap|phishing   welches Spiel
//   &n=12                 Teilnehmende (0 geht auch)
//   &ausgang=gut|schlecht Ziel erreicht bzw. Schild hält, oder knapp verfehlt bzw. Schild bricht
//   &tempo=4              Zeitraffer (Standard 1)
//   &t=12.5               Standbild: Zeitpunkt in Sekunden seit Beginn der Ankündigung, die Uhr steht
//   &ohneLive=1           Kanal game bleibt stumm (wie nach dem Neuladen, bevor der erste Stand kommt)
//   &rangliste=leer       Phishing: niemand hat die Welle vollständig abgeschlossen
//   &foto=1               ohne Bedienleiste; &w=1920&h=1080 feste Fläche; &statisch=1 ohne Animationen
//
// Tasten: Leertaste Pause, R von vorn, 1/2/4/8 Tempo, M Ton an oder aus. Jeder Klick schaltet den Ton frei.
import '../styles/app.css';
import '../styles/screen.css';
import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  fillPlaceholders,
  gameTextsWithTarget,
  shieldTotals,
  tapTarget,
  type Effects,
  type GameConfig,
  type GameLive,
  type GameResultView,
  type GameTexts,
  type GameView,
  type KpiView,
  type PhishingConfig,
  type PublicState,
  type TapConfig,
  type TopEntry,
} from '@nordlicht/shared';
import { Shell } from '../components/Shell';
import { GameStage } from '../pages/screen/games/GameStage';
import { klang } from '../lib/klang';
import szenario from '../../../content/scenario.json';

// ---------- Inhalte aus der Szenario-Datei ----------

interface SpielRunde {
  id: number;
  title: string;
  month?: string;
  game: GameConfig;
  texts: GameTexts;
  stands?: string[];
}
const runden = (szenario as unknown as { rounds: (SpielRunde & { type?: string })[] }).rounds;
const TAP = runden.find((r) => r.type === 'game' && r.game.kind === 'tap')!;
const PHISH = runden.find((r) => r.type === 'game' && r.game.kind === 'phishing')!;
const TAP_CFG = TAP.game as TapConfig;
const PHISH_CFG = PHISH.game as PhishingConfig;

const KPI_DEF = [
  { key: 'U', label: 'Umsatz' },
  { key: 'P', label: 'Publicity' },
  { key: 'Z', label: 'Kundenzufriedenheit' },
];
const VOR = { U: 60, P: 55, Z: 50 } as Effects;

function kpis(werte: Effects): KpiView[] {
  return KPI_DEF.map((k) => ({ ...k, start: 50, value: werte[k.key] ?? 50, delta: (werte[k.key] ?? 50) - 50 }));
}

const NAMEN = ['Lea', 'Jonas', 'Mia', 'Elias', 'Hannah', 'Noah', 'Emilia', 'Paul', 'Sophie', 'Ben', 'Lina', 'Finn', 'Marie', 'Luis', 'Clara', 'Henri', 'Ida', 'Theo', 'Frieda', 'Anton', 'Mathilda', 'Karl', 'Leonie', 'Jakob', 'Maximiliane'];

function zufall(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Simulation ----------

const BASIS = Date.UTC(2026, 11, 15, 9, 0, 0);
const INTRO_MS = 5000;

interface Fall {
  spiel: 'tap' | 'phishing';
  n: number;
  gut: boolean;
  ranglisteLeer: boolean;
}

interface Verlauf {
  startsAt: number; // relativ zu BASIS
  endsAt: number;
  resultAt: number;
  target: number;
  redTotal: number | null;
  live: (t: number) => { value: number; leaked: number; done: number; over: boolean };
  result: GameResultView;
}

/** Anteil der Taps bis x (0 bis 1 der Spielzeit): kurzer Anlauf, dann gleichmäßig, gegen Ende etwas müder */
const TAP_KURVE = (() => {
  const n = 200;
  const werte = [0];
  let summe = 0;
  for (let i = 1; i <= n; i++) {
    const x = i / n;
    summe += Math.min(1, x / 0.08) * (1 - 0.3 * x);
    werte.push(summe);
  }
  return (x: number) => {
    const k = Math.min(n, Math.max(0, x * n));
    const i = Math.floor(k);
    const a = werte[i]!;
    const b = werte[Math.min(n, i + 1)]!;
    return (a + (b - a) * (k - i)) / summe;
  };
})();

function tapVerlauf(f: Fall): Verlauf {
  const target = tapTarget(TAP_CFG, f.n);
  const startsAt = INTRO_MS + TAP_CFG.countdownSec * 1000;
  const endsAt = startsAt + TAP_CFG.durationSec * 1000;
  const r = zufall(f.n * 31 + (f.gut ? 1 : 2));
  const gesamt = f.n === 0 ? 0 : Math.round(target * (f.gut ? 1.14 : 0.86));
  const gewichte = Array.from({ length: f.n }, () => 0.5 + r());
  const g = gewichte.reduce((a, b) => a + b, 0) || 1;
  const spieler = gewichte.map((w, i) => ({ number: i + 1, name: NAMEN[i % NAMEN.length]!, value: Math.round((gesamt * w) / g) }));
  const value = spieler.reduce((a, s) => a + s.value, 0);
  const top: TopEntry[] = [...spieler]
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value || a.number - b.number)
    .slice(0, 3)
    .map((s, i) => ({ rank: i + 1, ...s }));
  const success = value >= target;
  const texts = gameTextsWithTarget(TAP.texts, target);
  return {
    startsAt,
    endsAt,
    resultAt: endsAt + TAP_CFG.graceMs,
    target,
    redTotal: null,
    live: (t) => ({
      value: t < startsAt ? 0 : Math.round(value * TAP_KURVE((Math.min(t, endsAt) - startsAt) / (endsAt - startsAt))),
      leaked: 0,
      done: 0,
      over: t >= endsAt,
    }),
    result: {
      success,
      participants: f.n,
      value,
      target,
      redTotal: null,
      missed: null,
      top,
      message: fillPlaceholders(success ? texts.success : texts.failure, { Anzahl: value, Ziel: target }),
      effects: { U: 0, P: 0, Z: 0, ...(success ? TAP_CFG.effects.success : TAP_CFG.effects.failure) },
    },
  };
}

function phishVerlauf(f: Fall): Verlauf {
  const { redTotal, needed } = shieldTotals(PHISH_CFG, f.n);
  const startsAt = INTRO_MS + PHISH_CFG.countdownSec * 1000;
  const endsAt = startsAt + PHISH_CFG.maxDurationSec * 1000;
  const r = zufall(f.n * 17 + (f.gut ? 3 : 4));
  const pZu = f.gut ? 0.94 : 0.7;
  // Je Person 12 Fenster in zufälliger Reihenfolge; Zeiten relativ zum Start
  const laeufe = Array.from({ length: f.n }, (_, i) => {
    const flink = 0.6 + r() * 0.8;
    const fenster = [...Array(PHISH_CFG.red.length).fill('r'), ...Array(PHISH_CFG.green.length).fill('g')].sort(() => r() - 0.5) as ('r' | 'g')[];
    let t = 0;
    let totalMs = 0;
    let gruen = 0;
    const zu: number[] = [];
    const durch: number[] = [];
    for (const art of fenster) {
      t += PHISH_CFG.pauseMinMs + r() * (PHISH_CFG.pauseMaxMs - PHISH_CFG.pauseMinMs);
      if (art === 'r') {
        if (r() < pZu) {
          const reaktion = (380 + r() * 900) * flink;
          t += reaktion;
          totalMs += reaktion;
          zu.push(t);
        } else {
          t += PHISH_CFG.redTimeoutMs;
          totalMs += PHISH_CFG.redTimeoutMs;
          durch.push(t);
        }
      } else if (r() < 0.12) {
        t += 500 * flink;
        totalMs += PHISH_CFG.greenPenaltyMs;
        gruen++;
      } else {
        t += PHISH_CFG.greenVisibleMs;
      }
    }
    return { number: i + 1, name: NAMEN[i % NAMEN.length]!, zu, durch, fertig: t + 300, totalMs, gruen };
  });
  const value = laeufe.reduce((a, l) => a + l.zu.length, 0);
  const missed = redTotal - value;
  const success = redTotal > 0 && value >= needed;
  const top: TopEntry[] = f.ranglisteLeer
    ? []
    : [...laeufe]
        .sort((a, b) => a.totalMs - b.totalMs || a.number - b.number)
        .slice(0, 3)
        .map((l, i) => ({ rank: i + 1, number: l.number, name: l.name, value: Math.round(l.totalMs) }));
  const letzter = Math.max(0, ...laeufe.map((l) => l.fertig));
  const texts = gameTextsWithTarget(PHISH.texts, needed);
  const bis = (liste: number[], t: number) => liste.filter((x) => x <= t).length;
  return {
    startsAt,
    endsAt,
    resultAt: f.n === 0 ? endsAt + PHISH_CFG.graceMs : Math.min(endsAt + PHISH_CFG.graceMs, startsAt + letzter + 500),
    target: needed,
    redTotal,
    live: (t) => {
      const s = t - startsAt - 400; // Zwischenstände kommen etwa alle 400 ms
      return {
        value: laeufe.reduce((a, l) => a + bis(l.zu, s), 0),
        leaked: laeufe.reduce((a, l) => a + bis(l.durch, s), 0),
        done: laeufe.filter((l) => l.fertig <= t - startsAt).length,
        over: t >= endsAt,
      };
    },
    result: {
      success,
      participants: f.n,
      value,
      target: needed,
      redTotal,
      missed,
      top,
      message: fillPlaceholders(success ? texts.success : texts.failure, { Anzahl: missed, Ziel: needed }),
      effects: { U: 0, P: 0, Z: 0, ...(success ? PHISH_CFG.effects.success : PHISH_CFG.effects.failure) },
    },
  };
}

type SpielPhase = 'game_intro' | 'game_live' | 'game_result';

function phaseBei(v: Verlauf, t: number): SpielPhase {
  if (t < INTRO_MS) return 'game_intro';
  if (t < v.resultAt) return 'game_live';
  return 'game_result';
}

function zustand(f: Fall, v: Verlauf, phase: SpielPhase, seit: number): PublicState {
  const tap = f.spiel === 'tap';
  const runde = tap ? TAP : PHISH;
  const ergebnis = phase === 'game_result';
  const nach: Effects = { ...VOR };
  if (ergebnis) for (const [k, d] of Object.entries(v.result.effects)) nach[k] = Math.min(100, Math.max(0, (nach[k] ?? 50) + d));
  const game: GameView = {
    index: tap ? 3 : 5,
    id: runde.id,
    number: tap ? 1 : 2,
    total: 2,
    kind: f.spiel,
    title: runde.title,
    month: runde.month ?? null,
    texts: gameTextsWithTarget(runde.texts, v.target),
    config: runde.game,
    stands: runde.stands ?? [],
    participants: f.n,
    target: v.target,
    redTotal: v.redTotal,
    startsAt: phase === 'game_intro' ? null : BASIS + v.startsAt,
    endsAt: phase === 'game_intro' ? null : BASIS + v.endsAt,
    serverNow: BASIS + seit,
    result: ergebnis ? v.result : null,
  };
  return {
    sessionCode: 'K7M2',
    title: 'Mission Nordlicht',
    client: 'Nordlicht Reisen',
    phase,
    playerCount: f.n,
    hasPractice: true,
    round: null,
    game,
    media: null,
    mediaPlay: { playing: false, token: 0 },
    resolution: null,
    votes: null,
    kpis: kpis(nach),
    history: [],
    reveal: null,
    reaction: null,
    final: null,
  };
}

function liveBei(f: Fall, v: Verlauf, t: number): GameLive {
  const l = v.live(t);
  return {
    index: f.spiel === 'tap' ? 3 : 5,
    serverNow: BASIS + t,
    startsAt: BASIS + v.startsAt,
    endsAt: BASIS + v.endsAt,
    participants: f.n,
    target: v.target,
    ...l,
  };
}

// ---------- Ansicht ----------

const params = new URLSearchParams(window.location.search);
const FOTO = params.get('foto') === '1';

function Simulation({ fall, tempoStart, standbild, ohneLive }: { fall: Fall; tempoStart: number; standbild: number | null; ohneLive: boolean }) {
  const verlauf = useMemo(() => (fall.spiel === 'tap' ? tapVerlauf(fall) : phishVerlauf(fall)), [fall]);
  const simT = useRef(standbild ?? 0);
  const [schritt, setSchritt] = useState(() => Math.floor((standbild ?? 0) / 200));
  const [tempo, setTempo] = useState(tempoStart);
  const [pause, setPause] = useState(false);
  const [stumm, setStumm] = useState(() => klang.stumm());
  const [lauf, setLauf] = useState(0);
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  const tempoRef = useRef(tempo);
  tempoRef.current = tempo;


  useEffect(() => {
    if (standbild !== null) return;
    simT.current = 0;
    setSchritt(0);
    let raf = 0;
    let zuletzt = performance.now();
    const loop = () => {
      const t = performance.now();
      if (!pauseRef.current) simT.current += (t - zuletzt) * tempoRef.current;
      zuletzt = t;
      setSchritt(Math.floor(simT.current / 200));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [standbild, lauf]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') setPause((p) => !p);
      else if (e.key === 'r' || e.key === 'R') setLauf((n) => n + 1);
      else if (e.key === 'm' || e.key === 'M') setStumm(klang.stumm(!klang.stumm()));
      else if (['1', '2', '4', '8'].includes(e.key)) setTempo(Number(e.key));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const t = schritt * 200;
  const phase = phaseBei(verlauf, t);
  // Zustand nur bei Phasenwechseln neu, wie vom Server; serverNow ist der Zeitpunkt des Wechsels
  const phasenStart = phase === 'game_intro' ? 0 : phase === 'game_live' ? INTRO_MS : verlauf.resultAt;
  const state = useMemo(
    () => zustand(fall, verlauf, phase, standbild !== null ? standbild : phasenStart),
    [fall, verlauf, phase, phasenStart, standbild],
  );
  const live = phase === 'game_live' && !ohneLive ? liveBei(fall, verlauf, t) : null;
  const jetzt = useRef(() => BASIS + simT.current).current;

  return (
    <>
      <Shell
        variant="screen"
        className="scr"
        mitte={
          <p className="scr-rundenmarke">
            <span className="scr-rundenmarke-text">
              Spiel {state.game!.number} von {state.game!.total}
            </span>
          </p>
        }
        right={<div className="scr-ecke" />}
      >
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }} key={lauf}>
          <GameStage state={state} live={live} jetzt={jetzt} />
        </div>
      </Shell>
      {!FOTO && (
        <div className="sgv-leiste">
          <b>{(t / 1000).toFixed(1).replace('.', ',')} s</b> · {phase} · Tempo {tempo}× {pause && '· Pause'}
          <button type="button" onClick={() => setLauf((n) => n + 1)}>
            Von vorn
          </button>
          <button type="button" onClick={() => setPause((p) => !p)}>
            {pause ? 'Weiter' : 'Pause'}
          </button>
          {[1, 2, 4, 8].map((n) => (
            <button key={n} type="button" className={n === tempo ? 'ist-an' : undefined} onClick={() => setTempo(n)}>
              {n}×
            </button>
          ))}
          <button type="button" onClick={() => setStumm(klang.stumm(!stumm))}>
            {stumm ? 'Ton an' : 'Ton aus'}
          </button>
          <a href="?">Liste</a>
        </div>
      )}
    </>
  );
}

const FAELLE: [string, string][] = [
  ['Tipp-Spiel, 12 Personen, Ziel erreicht (läuft durch)', 'spiel=tap&n=12&ausgang=gut'],
  ['Tipp-Spiel, 50 Personen, knapp verfehlt (läuft durch)', 'spiel=tap&n=50&ausgang=schlecht'],
  ['Tipp-Spiel, 50 Personen, Ziel erreicht, Zeitraffer 4×', 'spiel=tap&n=50&ausgang=gut&tempo=4'],
  ['Tipp-Spiel, 0 Personen', 'spiel=tap&n=0&ausgang=schlecht&tempo=4'],
  ['Phishing, 12 Personen, Schild hält', 'spiel=phishing&n=12&ausgang=gut'],
  ['Phishing, 50 Personen, Schild bricht, Zeitraffer 4×', 'spiel=phishing&n=50&ausgang=schlecht&tempo=4'],
  ['Phishing, keine Rangliste', 'spiel=phishing&n=12&ausgang=schlecht&rangliste=leer&tempo=4'],
  ['Phishing, 0 Personen', 'spiel=phishing&n=0&ausgang=schlecht&tempo=8'],
  ['Standbild: Tipp-Spiel Ankündigung', 'spiel=tap&n=12&ausgang=gut&t=2'],
  ['Standbild: Countdown', 'spiel=tap&n=12&ausgang=gut&t=6.2'],
  ['Standbild: Tipp-Spiel läuft (12 s)', 'spiel=tap&n=50&ausgang=gut&t=20'],
  ['Standbild: Tipp-Spiel über dem Ziel', 'spiel=tap&n=50&ausgang=gut&t=27.6'],
  ['Standbild: neu geladen, noch ohne Live-Stand', 'spiel=tap&n=50&ausgang=gut&t=15&ohneLive=1'],
  ['Standbild: Phishing-Alarm', 'spiel=phishing&n=50&ausgang=gut&t=2'],
  ['Standbild: Schild läuft', 'spiel=phishing&n=50&ausgang=schlecht&t=22'],
];

function Liste() {
  return (
    <div className="shell shell-phone">
      <main className="shell-main stack">
        <h1 className="h2">Vorschau Spielbilder</h1>
        <p className="lead">Klick schaltet den Ton frei. Tasten: Leertaste Pause, R von vorn, 1/2/4/8 Tempo, M Ton.</p>
        <ul className="stack">
          {FAELLE.map(([text, q]) => (
            <li key={q}>
              <a href={`?${q}`}>{text}</a>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

function Vorschau() {
  const spiel = params.get('spiel');
  if (spiel !== 'tap' && spiel !== 'phishing') return <Liste />;
  const fall: Fall = {
    spiel,
    n: Math.max(0, Math.floor(Number(params.get('n') ?? 12) || 0)),
    gut: params.get('ausgang') !== 'schlecht',
    ranglisteLeer: params.get('rangliste') === 'leer',
  };
  const t = params.get('t');
  const standbild = t !== null && Number.isFinite(Number(t)) ? Number(t) * 1000 : null;
  return <Simulation fall={fall} tempoStart={Number(params.get('tempo')) || 1} standbild={standbild} ohneLive={params.get('ohneLive') === '1'} />;
}

// Bedienleiste unten links, klein, außerhalb der Leinwand
const stil = document.createElement('style');
stil.textContent = `
.sgv-leiste { position: fixed; left: 8px; bottom: 8px; z-index: 100; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 4px; background: rgba(12,35,60,.92); box-shadow: inset 0 0 0 1px var(--linie-mittel); font: 13px/1.3 var(--schrift); color: var(--text2); }
.sgv-leiste button, .sgv-leiste a { padding: 3px 8px; border: 0; border-radius: 4px; background: var(--flaeche-2); color: var(--text); font: inherit; cursor: pointer; text-decoration: none; }
.sgv-leiste button.ist-an { background: var(--cobalt); }
`;
document.head.appendChild(stil);

const root = document.getElementById('root')!;
const fixW = Number(params.get('w'));
const fixH = Number(params.get('h'));
if (fixW > 0 && fixH > 0) Object.assign(root.style, { right: 'auto', bottom: 'auto', width: `${fixW}px`, height: `${fixH}px` });
if (params.get('statisch')) {
  // Auch die Bewegungen per Web Animations (Countdown-Zahl, Haken, Angriffe) bleiben dann aus
  document.documentElement.setAttribute('data-ohne-bewegung', '');
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.appendChild(style);
}

createRoot(root).render(
  <StrictMode>
    <Vorschau />
  </StrictMode>,
);
