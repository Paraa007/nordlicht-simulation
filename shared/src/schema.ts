import { z } from 'zod';

// Schema der Inhaltsdatei content/scenario.json (Spezifikation, Abschnitt 4).
// Unbekannte Felder werden abgelehnt, damit Tippfehler in der Datei auffallen.

const optionKey = z.enum(['A', 'B', 'C', 'D']);
const effects = z.record(z.string(), z.number());

const reactionSchema = z.strictObject({
  type: z.enum(['social_post', 'call', 'reel', 'newsbreak', 'headline']),
  source: z.string().min(1).optional(),
  title: z.string().min(1),
  text: z.string().min(1),
});

const delayedSchema = z.strictObject({
  round: z.number().int(),
  effects,
  text: z.string().min(1),
});

const optionSchema = z.strictObject({
  key: optionKey,
  label: z.string().min(1),
  description: z.string().min(1).optional(),
  effects: effects.default({}),
  delayed: z.array(delayedSchema).optional(),
  reaction: reactionSchema.optional(),
});

const roundSchema = z.strictObject({
  id: z.number().int(),
  practice: z.boolean().optional(),
  title: z.string().min(1),
  situation: z.string().min(1),
  question: z.string().min(1),
  options: z.array(optionSchema).min(2).max(4),
});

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
  title: z.string().min(1),
  text: z.string().min(1),
});

export const scenarioSchema = z.strictObject({
  meta: z.strictObject({ title: z.string().min(1), client: z.string().min(1) }),
  // Nur bei true gibt es nach dem Verlauf jeder Runde den Schritt "Reaktion zeigen".
  // Die Texte unter options[].reaction bleiben so oder so in der Datei.
  showReactions: z.boolean().default(false),
  // Bei false fällt die Proberunde (practice: true) vollständig weg: Nach der Lobby kommt direkt Runde 1.
  // Die Proberunde bleibt als Inhalt in der Datei stehen. Standard true.
  practiceRound: z.boolean().default(true),
  kpis: z
    .array(
      z.strictObject({
        key: z.string().min(1),
        label: z.string().min(1),
        start: z.number().min(0).max(100),
      }),
    )
    .min(1),
  rounds: z.array(roundSchema).min(1),
  final: z.strictObject({
    endings: z.array(endingSchema).min(1),
  }),
});

export type Scenario = z.output<typeof scenarioSchema>;
export type ScenarioRound = Scenario['rounds'][number];
export type ScenarioOption = ScenarioRound['options'][number];
export type ScenarioEnding = Scenario['final']['endings'][number];

// Deutsche Texte für die Fehlerarten von zod.
function germanMessage(issue: z.core.$ZodRawIssue): string | undefined {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.input === undefined) return 'Pflichtfeld fehlt';
      return `falscher Typ, erwartet ${typeName(issue.expected)}`;
    case 'invalid_value':
      return `ungültiger Wert ${JSON.stringify(issue.input)}, erlaubt: ${issue.values.join(', ')}`;
    case 'too_small':
      if (issue.origin === 'array') return `zu wenige Einträge (mindestens ${issue.minimum})`;
      if (issue.origin === 'string') return 'darf nicht leer sein';
      return `Wert zu klein (mindestens ${issue.minimum})`;
    case 'too_big':
      if (issue.origin === 'array') return `zu viele Einträge (höchstens ${issue.maximum})`;
      return `Wert zu groß (höchstens ${issue.maximum})`;
    case 'unrecognized_keys':
      return `unbekanntes Feld ${issue.keys.map((k) => `„${k}“`).join(', ')}`;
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
  if (typeof r?.id === 'number') return `Runde ${r.id}${title}`;
  return `Runde an Position ${index + 1}${title}`;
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
    if (round.practice && i !== 0) problems.push(`${name}: nur die erste Runde darf eine Proberunde sein (practice: true)`);
  });

  s.rounds.forEach((round, i) => {
    const name = roundName(round, i);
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
        checkEffects(`${where}, verzögerter Effekt`, d.effects);
      });
    });
  });

  const scored = s.rounds.filter((r) => !r.practice);
  if (scored.length === 0) problems.push('Es gibt keine gewertete Runde (alle Runden sind Proberunden)');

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
        else if (round.practice) problems.push(`${name}, ${field}: die Proberunde zählt nicht und kann nicht geprüft werden`);
        else if (!round.options.some((o) => o.key === c.option)) {
          problems.push(`${name}, ${field}: Runde ${c.round} hat keine Option ${c.option}`);
        }
      }
    }
  });

  return problems;
}

/** Prüft den Inhalt von content/scenario.json. Wirft eine Error mit deutscher Meldung, wenn etwas nicht stimmt. */
export function parseScenario(input: unknown): Scenario {
  const result = scenarioSchema.safeParse(input, { error: germanMessage });
  if (!result.success) {
    fail(result.error.issues.map((issue) => `${describePath(input, issue.path)}: ${issue.message}`));
  }
  const problems = crossCheck(result.data);
  if (problems.length > 0) fail(problems);
  return result.data;
}
