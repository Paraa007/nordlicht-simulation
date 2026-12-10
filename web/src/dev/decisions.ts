// Entscheidungen für die Vorschau-Fälle der Bilanz, Titel wie in content/scenario.json.
import type { DecisionView, OptionKey } from '@nordlicht/shared';

const LABELS: Partial<Record<OptionKey, string>>[] = [
  { A: 'Lösung in 2 Wochen versprechen', B: 'Ehrlicher Pilot', C: 'Große Transformation verkaufen' },
  { A: 'Trotzdem nutzen, geht schneller', B: 'Erst anonymisieren (+1 Woche)', C: 'Datenprozess mit Mandant aufbauen' },
  { A: 'Leise beheben', B: 'Mandanten sofort informieren', C: 'Bot komplett abschalten' },
  { A: 'Interview, KPMG im Fokus', B: 'Mandant im Rampenlicht', C: 'Kein Kommentar' },
  { A: 'Sofort Upselling', B: 'Mitarbeitende schulen', C: 'Übergabe und Ende' },
];

/** Entscheidungen zu einem Pfad; null steht für eine übersprungene Runde. `labels` ersetzt einzelne Titel. */
export function decisions(path: (OptionKey | null)[], labels: (string | undefined)[] = []): DecisionView[] {
  return path.map((option, i) => ({
    number: i + 1,
    option,
    label: option ? (labels[i] ?? LABELS[i]?.[option] ?? `Option ${option}`) : null,
  }));
}
