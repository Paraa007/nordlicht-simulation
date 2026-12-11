// Erfundene Verteilungen für die Vorschauseiten: Anteile je Option und die Liste „Eure Abstimmungen“.
// Titel wie in content/scenario.json.
import { percentShares, type OptionKey, type OptionView, type RoundResultView, type ShareView } from '@nordlicht/shared';

export type Counts = Partial<Record<OptionKey, number>>;

const LABELS: Partial<Record<OptionKey, string>>[] = [
  { A: 'Lösung in 2 Wochen versprechen', B: 'Ehrlicher Pilot', C: 'Große Transformation verkaufen' },
  { A: 'Trotzdem nutzen, geht schneller', B: 'Erst anonymisieren (+1 Woche)', C: 'Datenprozess mit Mandant aufbauen' },
  { A: 'Leise beheben', B: 'Mandanten sofort informieren', C: 'Bot komplett abschalten' },
  { A: 'Interview, KPMG im Fokus', B: 'Mandant im Rampenlicht', C: 'Kein Kommentar' },
  { A: 'Sofort Upselling', B: 'Mitarbeitende schulen', C: 'Übergabe und Ende' },
];

/** Anteile wie vom Server: ganze Prozent nach dem größten Rest, Summe 100, ohne Stimmen überall 0 */
export function shares(options: OptionView[], counts: Counts): ShareView[] {
  const p = percentShares(options.map((o) => counts[o.key] ?? 0));
  return options.map((o, i) => ({ key: o.key, label: o.label, percent: p[i] ?? 0 }));
}

/** Eine Zeile pro gewerteter Runde; null steht für eine übersprungene Runde */
export function roundResults(list: (Counts | null)[]): RoundResultView[] {
  return list.map((counts, i) => {
    if (!counts) return { number: i + 1, skipped: true, shares: [] };
    const keys = (Object.keys(counts) as OptionKey[]).sort();
    const options = keys.map((key) => ({ key, label: LABELS[i]?.[key] ?? `Option ${key}` }));
    return { number: i + 1, skipped: false, shares: shares(options, counts) };
  });
}
