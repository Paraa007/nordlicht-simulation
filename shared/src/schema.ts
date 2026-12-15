import { z } from 'zod';
import { HINT_GROUPS, type GameConfig, type GameTexts, type MediaView } from './protocol.js';
import { welleMaxMs } from './welle.js';

// Schema der Inhaltsdatei content/scenario.json (Spezifikation, Abschnitte 4 und 11).
// Unbekannte Felder werden abgelehnt, damit Tippfehler in der Datei auffallen.

const optionKey = z.enum(['A', 'B', 'C', 'D']);
const effects = z.record(z.string(), z.number());
const text = z.string().min(1);
const posInt = z.number().int().min(1);
const nonNegInt = z.number().int().min(0);
// Nur ein Dateiname in content/media/, kein Pfad
const fileName = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, { error: 'nur ein Dateiname ohne Pfad (Buchstaben, Ziffern, Punkt, Strich, Unterstrich)' });

const reactionSchema = z.strictObject({
  type: z.enum(['social_post', 'call', 'reel', 'newsbreak', 'headline']),
  source: text.optional(),
  title: text,
  text,
});

const delayedSchema = z.strictObject({
  round: z.number().int(),
  effects,
  text,
});

const optionSchema = z.strictObject({
  key: optionKey,
  label: text,
  description: text.optional(),
  effects: effects.default({}),
  delayed: z.array(delayedSchema).optional(),
  reaction: reactionSchema.optional(),
});

// ---- Medien ----

const teamsMedia = z.strictObject({ kind: z.literal('teams'), chat: text, sender: text, role: text.optional(), text });
const newsMedia = z.strictObject({
  kind: z.literal('news'),
  paper: text,
  edition: text.optional(),
  section: text,
  headline: text,
  subline: text,
  botReply: text,
  closing: text,
});
const callMedia = z.strictObject({
  kind: z.literal('call'),
  before: text,
  caller: text,
  script: text,
  scene: text.optional(),
  src: fileName.optional(),
  ring: fileName.optional(),
  after: text.optional(),
  durationSec: z.number().positive().optional(),
});
const videoMedia = z.strictObject({
  kind: z.literal('video'),
  title: text.optional(),
  person: text,
  role: text.optional(),
  scene: text.optional(),
  script: text,
  src: fileName.optional(),
  banner: text.optional(),
  durationSec: z.number().positive().optional(),
});
const boardMedia = z.strictObject({
  kind: z.literal('board'),
  headline: text,
  figures: z.array(z.strictObject({ label: text, value: text })).min(1),
  quotesTitle: text.optional(),
  quotes: z.array(text).default([]),
  message: z.strictObject({ chat: text.optional(), sender: text, role: text.optional(), text }).optional(),
});
const mediaSchema = z.discriminatedUnion('kind', [teamsMedia, newsMedia, callMedia, videoMedia, boardMedia]);

// ---- Hinweise und Auflösung ----

const hintSchema = z.strictObject({ label: text, text });
const hintsSchema = z
  .array(hintSchema)
  .length(HINT_GROUPS, { error: `genau ${HINT_GROUPS} Hinweise nötig, einer je Gruppe` });

const resolutionSchema = z.strictObject({
  text: text.optional(),
  pointsTitle: text.optional(),
  points: z.array(text).optional(),
  stands: z.array(text).default([]),
  note: text.optional(), // nur für die Moderation
});

// ---- Spiele ----

const gameEffects = z.strictObject({ success: effects, failure: effects });

const tapConfig = z.strictObject({
  kind: z.literal('tap'),
  countdownSec: nonNegInt,
  durationSec: posInt,
  tapsPerPlayer: posInt,
  minTarget: posInt,
  maxTapsPerSec: posInt,
  sendIntervalMs: posInt,
  graceMs: nonNegInt,
  effects: gameEffects,
});
const phishingConfig = z.strictObject({
  kind: z.literal('phishing'),
  countdownSec: nonNegInt,
  red: z.array(text).min(1),
  green: z.array(text),
  redCount: posInt,
  greenCount: nonNegInt,
  gapMinMs: posInt,
  gapMaxMs: posInt,
  gapEndFactor: z.number().min(0.2).max(1),
  redFlightMinMs: z.number().int().min(800),
  redFlightMaxMs: z.number().int().min(800),
  greenFlightMs: z.number().int().min(800),
  cardScale: z.number().min(0.8).max(1.6),
  greenPenaltyMs: nonNegInt,
  maxDurationSec: posInt,
  shieldShare: z.number().gt(0, { error: 'muss größer als 0 sein' }).max(1),
  minAvgReactionMs: nonNegInt,
  sendIntervalMs: posInt,
  graceMs: nonNegInt,
  effects: gameEffects,
});
const gameConfig = z.discriminatedUnion('kind', [tapConfig, phishingConfig]);

const gameTexts = z.strictObject({
  headline: text.optional(),
  intro: text,
  rule: text.optional(),
  success: text,
  failure: text,
  pointe: text.optional(),
});

// ---- Runden ----

const voteRoundSchema = z.strictObject({
  id: z.number().int(),
  type: z.literal('vote'),
  // false: Die Runde bleibt als Inhalt in der Datei, wird beim Laden aber ausgelassen.
  enabled: z.boolean().default(true),
  practice: z.boolean().optional(),
  title: text,
  month: text.optional(),
  // Fehlt situation, entfällt die Phase intro.
  situation: text.optional(),
  question: text,
  options: z.array(optionSchema).min(2).max(4),
  media: mediaSchema.optional(),
  hints: hintsSchema.optional(),
  resolution: resolutionSchema.optional(),
});

const gameRoundSchema = z.strictObject({
  id: z.number().int(),
  type: z.literal('game'),
  enabled: z.boolean().default(true),
  title: text,
  month: text.optional(),
  game: gameConfig,
  texts: gameTexts,
  stands: z.array(text).default([]),
  note: text.optional(), // nur für die Moderation
});

// "type" darf fehlen und gilt dann als "vote" (parseScenario setzt es vor der Prüfung ein).
const roundSchema = z.discriminatedUnion('type', [voteRoundSchema, gameRoundSchema]);

const choiceSchema = z.strictObject({ round: z.number().int(), option: optionKey });

// Bedingungen eines Endes. Es gibt keine gewählte Option, jede Stimme zählt anteilig. Deshalb gilt:
// - avgMin / avgMax: Durchschnitt der Endwerte, avg >= avgMin und avg < avgMax.
// - chose: erfüllt, wenn die Option in dieser Runde mindestens die Hälfte der Stimmen hatte.
// - notChose: erfüllt, wenn die Option in dieser Runde weniger als die Hälfte der Stimmen hatte,
//   auch bei übersprungener Runde oder ohne Stimmen.
const endingSchema = z.strictObject({
  when: z
    .strictObject({
      avgMin: z.number().optional(),
      avgMax: z.number().optional(),
      chose: z.array(choiceSchema).optional(),
      notChose: z.array(choiceSchema).optional(),
    })
    .optional(),
  title: text,
  text,
});

export const scenarioSchema = z.strictObject({
  meta: z.strictObject({
    title: text,
    client: text,
    // Platzhalter für Texte: {{name}} in jedem Text der Datei wird beim Laden ersetzt.
    placeholders: z.record(z.string().regex(/^[A-Za-z0-9_]+$/), text).default({}),
  }),
  // Nur bei true gibt es nach dem Verlauf jeder Runde den Schritt "Reaktion zeigen".
  showReactions: z.boolean().default(false),
  // Bei false fällt die Proberunde (practice: true) vollständig weg. Standard true.
  practiceRound: z.boolean().default(true),
  kpis: z
    .array(
      z.strictObject({
        key: text,
        label: text,
        start: z.number().min(0).max(100),
      }),
    )
    .min(1),
  rounds: z.array(roundSchema).min(1),
  final: z.strictObject({
    endings: z.array(endingSchema).default([]),
    // Schlagzeile der Bilanz nach stärkster Kennzahl: titles hat genau einen Text je KPI-Schlüssel.
    headlines: z.strictObject({ source: text, titles: z.record(z.string(), text) }).optional(),
    media: mediaSchema.optional(), // Abschluss-Video
  }),
});

export type Scenario = z.output<typeof scenarioSchema>;
export type ScenarioRound = Scenario['rounds'][number];
export type ScenarioVoteRound = Extract<ScenarioRound, { type: 'vote' }>;
export type ScenarioGameRound = Extract<ScenarioRound, { type: 'game' }>;
export type ScenarioOption = ScenarioVoteRound['options'][number];
export type ScenarioEnding = Scenario['final']['endings'][number];
export type ScenarioMedia = z.output<typeof mediaSchema>;
export type ScenarioResolution = z.output<typeof resolutionSchema>;

// Die Typen aus protocol.ts müssen die Inhalte der Datei unverändert aufnehmen können.
type Assignable<T extends U, U> = T;
export type _MediaPasst = Assignable<ScenarioMedia, MediaView>;
export type _GamePasst = Assignable<ScenarioGameRound['game'], GameConfig>;
export type _TextePassen = Assignable<ScenarioGameRound['texts'], GameTexts>;

/** Platzhalter, die der Server in Spieltexten einsetzt. */
export const GAME_PLACEHOLDERS = ['Ziel', 'Anzahl'] as const;

// Deutsche Texte für die Fehlerarten von zod.
function germanMessage(issue: z.core.$ZodRawIssue): string | undefined {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.input === undefined) return 'Pflichtfeld fehlt';
      return `falscher Typ, erwartet ${typeName(issue.expected)}`;
    case 'invalid_value':
      return `ungültiger Wert ${JSON.stringify(issue.input)}, erlaubt: ${issue.values.join(', ')}`;
    case 'invalid_union': {
      const i = issue as unknown as { discriminator?: string; options?: unknown[]; input?: unknown };
      if (i.discriminator) {
        const allowed = (i.options ?? []).map(String).join(', ');
        const value = asRecord(i.input)?.[i.discriminator];
        if (value === undefined) return `Pflichtfeld fehlt, erlaubt: ${allowed}`;
        return `unbekannte Art ${JSON.stringify(value)}, erlaubt: ${allowed}`;
      }
      return 'passt zu keiner erlaubten Form';
    }
    case 'too_small':
      if (issue.origin === 'array') {
        if (issue.exact) return `genau ${issue.minimum} Einträge nötig`;
        return `zu wenige Einträge (mindestens ${issue.minimum})`;
      }
      if (issue.origin === 'string') return 'darf nicht leer sein';
      return `Wert zu klein (mindestens ${issue.minimum})`;
    case 'too_big':
      if (issue.origin === 'array') {
        if (issue.exact) return `genau ${issue.maximum} Einträge nötig`;
        return `zu viele Einträge (höchstens ${issue.maximum})`;
      }
      return `Wert zu groß (höchstens ${issue.maximum})`;
    case 'unrecognized_keys':
      return `unbekanntes Feld ${issue.keys.map((k) => `„${k}“`).join(', ')}`;
    case 'invalid_format':
      return 'ungültiges Format';
    default:
      return undefined;
  }
}

function typeName(expected: string): string {
  const names: Record<string, string> = {
    string: 'Text',
    number: 'Zahl',
    int: 'ganze Zahl',
    boolean: 'true oder false',
    array: 'Liste',
    object: 'Objekt',
    record: 'Objekt',
  };
  return names[expected] ?? expected;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function roundName(round: unknown, index: number): string {
  const r = asRecord(round);
  const title = typeof r?.title === 'string' ? ` „${r.title}“` : '';
  if (r?.practice === true) return `Proberunde${title}`;
  const word = r?.type === 'game' ? 'Spielrunde' : 'Runde';
  if (typeof r?.id === 'number') return `${word} ${r.id}${title}`;
  return `${word} an Position ${index + 1}${title}`;
}

function optionName(option: unknown, index: number): string {
  const o = asRecord(option);
  return typeof o?.key === 'string' ? `Option ${o.key}` : `Option Nr. ${index + 1}`;
}

// Übersetzt einen zod-Pfad in eine lesbare Ortsangabe, z. B. "Runde 2 „Daten“, Option A, Feld effects".
function describePath(input: unknown, path: PropertyKey[]): string {
  const parts: string[] = [];
  const rest: string[] = [];
  let node: unknown = input;
  for (let i = 0; i < path.length; i++) {
    const seg = path[i];
    const prev = path[i - 1];
    const container = asRecord(node);
    const child = container ? container[seg as string] : undefined;
    if (typeof seg === 'number' && prev === 'rounds' && i === 1) {
      parts.push(roundName(child, seg));
    } else if (typeof seg === 'number' && prev === 'options') {
      parts.push(optionName(child, seg));
    } else if (typeof seg === 'number' && prev === 'endings') {
      parts.push(`Ende Nr. ${seg + 1}`);
    } else if (typeof seg === 'number' && prev === 'kpis') {
      parts.push(`Kennzahl Nr. ${seg + 1}`);
    } else if (seg === 'final' && path[i + 1] === 'endings') {
      // "final" steckt schon in "Ende Nr. …"
    } else if (seg === 'rounds' || seg === 'options' || seg === 'endings' || seg === 'kpis') {
      if (i === path.length - 1) rest.push(String(seg));
    } else if (typeof seg === 'number') {
      rest.push(`[${seg}]`);
    } else {
      rest.push(String(seg));
    }
    node = child;
  }
  if (rest.length > 0) parts.push(`Feld ${rest.join('.').replace(/\.\[/g, '[')}`);
  return parts.length > 0 ? parts.join(', ') : 'Datei';
}

function fail(problems: string[]): never {
  const shown = problems.slice(0, 15);
  const more = problems.length > shown.length ? `\n… und ${problems.length - shown.length} weitere Fehler` : '';
  throw new Error(`Inhaltsdatei scenario.json ist ungültig:\n- ${shown.join('\n- ')}${more}`);
}

// Querprüfungen, die das reine Schema nicht abdeckt. Liefert eine Liste deutscher Fehlermeldungen.
// Geprüft werden alle Runden, auch die mit enabled: false.
function crossCheck(s: Scenario): string[] {
  const problems: string[] = [];
  const kpiKeys = s.kpis.map((k) => k.key);
  const kpiSet = new Set<string>();
  for (const k of s.kpis) {
    if (kpiSet.has(k.key)) problems.push(`Kennzahl „${k.key}“ ist doppelt vergeben`);
    kpiSet.add(k.key);
  }

  const checkEffects = (where: string, e: Record<string, number>) => {
    for (const key of Object.keys(e)) {
      if (!kpiSet.has(key)) {
        problems.push(`${where}: Effekt nennt unbekannte Kennzahl „${key}“ (erlaubt: ${kpiKeys.join(', ')})`);
      }
    }
  };

  const idIndex = new Map<number, number>();
  s.rounds.forEach((round, i) => {
    const name = roundName(round, i);
    if (idIndex.has(round.id)) problems.push(`${name}: id ${round.id} ist doppelt vergeben`);
    else idIndex.set(round.id, i);
    if (round.type === 'vote' && round.practice && i !== 0) {
      problems.push(`${name}: nur die erste Runde darf eine Proberunde sein (practice: true)`);
    }
  });

  s.rounds.forEach((round, i) => {
    const name = roundName(round, i);
    if (round.type === 'game') {
      const g = round.game;
      checkEffects(`${name}, Feld game.effects.success`, g.effects.success);
      checkEffects(`${name}, Feld game.effects.failure`, g.effects.failure);
      if (g.kind === 'phishing') {
        if (g.gapMinMs > g.gapMaxMs) problems.push(`${name}: gapMinMs darf nicht größer als gapMaxMs sein`);
        if (g.redFlightMinMs > g.redFlightMaxMs) problems.push(`${name}: redFlightMinMs darf nicht größer als redFlightMaxMs sein`);
        if (g.greenCount > 0 && g.green.length === 0) problems.push(`${name}: greenCount ist ${g.greenCount}, aber green enthält keinen Text`);
        const welle = welleMaxMs(g);
        if (g.maxDurationSec * 1000 < welle + 1000) {
          problems.push(`${name}: maxDurationSec ist zu kurz, eine Welle dauert bis zu ${Math.ceil(welle / 1000)} s (mindestens ${Math.ceil((welle + 1000) / 1000)} eintragen)`);
        }
      }
      for (const [field, value] of Object.entries(round.texts)) {
        if (typeof value !== 'string') continue;
        for (const m of value.matchAll(/\[([^\]]+)\]/g)) {
          if (!(GAME_PLACEHOLDERS as readonly string[]).includes(m[1]!)) {
            problems.push(`${name}, Feld texts.${field}: unbekannter Platzhalter [${m[1]}] (erlaubt: [Ziel], [Anzahl])`);
          }
        }
      }
      return;
    }
    const keys = new Set<string>();
    round.options.forEach((option) => {
      const where = `${name}, Option ${option.key}`;
      if (keys.has(option.key)) problems.push(`${name}: Optionsschlüssel ${option.key} ist doppelt vergeben`);
      keys.add(option.key);
      checkEffects(where, option.effects);
      (option.delayed ?? []).forEach((d) => {
        if (round.practice) {
          problems.push(`${where}: die Proberunde darf keine verzögerten Effekte haben`);
          return;
        }
        const target = idIndex.get(d.round);
        if (target === undefined) problems.push(`${where}: verzögerter Effekt zeigt auf Runde ${d.round}, die es nicht gibt`);
        else if (target <= i) problems.push(`${where}: verzögerter Effekt zeigt auf Runde ${d.round}, muss aber auf eine spätere Runde zeigen`);
        else if (s.rounds[target]!.type !== 'vote') problems.push(`${where}: verzögerter Effekt zeigt auf Runde ${d.round}, das ist eine Spielrunde`);
        checkEffects(`${where}, verzögerter Effekt`, d.effects);
      });
    });
    const res = round.resolution;
    if (res && !res.text && !(res.points?.length) && res.stands.length === 0) {
      problems.push(`${name}, Feld resolution: braucht text, points oder stands`);
    }
    if (res?.pointsTitle && !(res.points?.length)) {
      problems.push(`${name}, Feld resolution: pointsTitle ohne points`);
    }
  });

  const scored = s.rounds.filter((r) => r.type === 'vote' && !r.practice && r.enabled);
  if (scored.length === 0) problems.push('Es gibt keine gewertete Abstimmungsrunde (alle sind Proberunden oder abgeschaltet)');

  const endings = s.final.endings;
  endings.forEach((ending, i) => {
    const name = `Ende Nr. ${i + 1} „${ending.title}“`;
    const last = i === endings.length - 1;
    if (last && ending.when) problems.push(`${name}: das letzte Ende ist der Rückfall und darf kein „when“ haben`);
    if (!last && !ending.when) problems.push(`${name}: nur das letzte Ende darf ohne „when“ sein`);
    for (const field of ['chose', 'notChose'] as const) {
      for (const c of ending.when?.[field] ?? []) {
        const idx = idIndex.get(c.round);
        const round = idx === undefined ? undefined : s.rounds[idx];
        if (!round) problems.push(`${name}, ${field}: Runde ${c.round} gibt es nicht`);
        else if (round.type !== 'vote') problems.push(`${name}, ${field}: Runde ${c.round} ist eine Spielrunde`);
        else if (round.practice) problems.push(`${name}, ${field}: die Proberunde zählt nicht und kann nicht geprüft werden`);
        else if (!round.options.some((o) => o.key === c.option)) {
          problems.push(`${name}, ${field}: Runde ${c.round} hat keine Option ${c.option}`);
        }
      }
    }
  });

  const headlines = s.final.headlines;
  if (headlines) {
    for (const key of kpiKeys) {
      if (!headlines.titles[key]) problems.push(`final.headlines: Schlagzeile für Kennzahl „${key}“ fehlt`);
    }
    for (const key of Object.keys(headlines.titles)) {
      if (!kpiSet.has(key)) problems.push(`final.headlines: unbekannte Kennzahl „${key}“ (erlaubt: ${kpiKeys.join(', ')})`);
    }
  }

  return problems;
}

// Setzt "type": "vote" bei Runden ohne type ein. Arbeitet auf einer Kopie.
function withRoundTypes(input: unknown): unknown {
  const data = asRecord(input);
  if (!data || !Array.isArray(data.rounds)) return input;
  const copy = structuredClone(data);
  copy.rounds = (copy.rounds as unknown[]).map((r) => {
    const round = asRecord(r);
    return round && !('type' in round) ? { ...round, type: 'vote' } : r;
  });
  return copy;
}

// Ersetzt {{name}} in allen Texten durch meta.placeholders[name]. Unbekannte Namen sind Fehler.
function fillScenarioPlaceholders(s: Scenario, problems: string[]): Scenario {
  const values = s.meta.placeholders;
  const unknown = new Set<string>();
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return node.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (all, name: string) => {
        if (values[name] !== undefined) return values[name]!;
        unknown.add(name);
        return all;
      });
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) out[k] = walk(v);
      return out;
    }
    return node;
  };
  const filled = { ...s, rounds: walk(s.rounds), final: walk(s.final), meta: s.meta } as Scenario;
  for (const name of unknown) {
    problems.push(`Platzhalter {{${name}}} steht in einem Text, fehlt aber in meta.placeholders`);
  }
  return filled;
}

/**
 * Prüft den Inhalt von content/scenario.json. Wirft eine Error mit deutscher Meldung, wenn etwas nicht stimmt.
 * Danach: Platzhalter {{…}} ersetzt, Runden mit enabled: false entfernt.
 */
export function parseScenario(input: unknown): Scenario {
  const prepared = withRoundTypes(input);
  const result = scenarioSchema.safeParse(prepared, { error: germanMessage });
  if (!result.success) {
    fail(result.error.issues.map((issue) => `${describePath(prepared, issue.path)}: ${issue.message}`));
  }
  const problems = crossCheck(result.data);
  const filled = fillScenarioPlaceholders(result.data, problems);
  if (problems.length > 0) fail(problems);
  return { ...filled, rounds: filled.rounds.filter((r) => r.enabled) };
}
