import { percentShares, type OptionKey, type OptionView } from '@nordlicht/shared';

export interface VoteBarsProps {
  options: OptionView[];
  /** null, solange die Zahlen nicht sichtbar sind */
  counts: Partial<Record<OptionKey, number>> | null;
  winner?: OptionKey | null;
  tie?: OptionKey[] | null;
  size?: 'screen' | 'phone';
  /**
   * Was rechts neben dem Balken steht: die Stimmenzahl (Moderation) oder der Anteil in Prozent
   * (Beamer, das Publikum sieht keine Personenzahlen).
   */
  anzeige?: 'stimmen' | 'prozent';
}

/** Ein Balken pro Option mit Stimmenzahl oder Prozent; Sieger hervorgehoben, Gleichstand markiert. */
export function VoteBars({ options, counts, winner = null, tie = null, size = 'screen', anzeige = 'stimmen' }: VoteBarsProps) {
  const total = counts ? options.reduce((sum, o) => sum + (counts[o.key] ?? 0), 0) : 0;
  const prozent = anzeige === 'prozent';
  // Ganze Prozent nach dem größten Rest: Die Summe ist immer 100 (ohne Stimmen überall 0)
  const percents = percentShares(options.map((o) => counts?.[o.key] ?? 0));

  return (
    <ul className={`vb vb-${size}${prozent ? ' vb-prozent' : ''}`}>
      {options.map((o, i) => {
        const n = counts?.[o.key] ?? 0;
        const share = total > 0 ? n / total : 0;
        const p = percents[i] ?? 0;
        const isWinner = winner === o.key;
        const isTie = !winner && !!tie?.includes(o.key);
        const cls = ['vb-zeile', isWinner && 'ist-sieger', isTie && 'ist-gleich', winner && !isWinner && 'ist-verloren']
          .filter(Boolean)
          .join(' ');
        return (
          <li key={o.key} className={cls}>
            <span className="vb-ltr">{o.key}</span>
            <div className="vb-mitte">
              <div className="vb-label">
                <span className="vb-text">{o.label}</span>
              </div>
              <div className="vb-spur" aria-hidden="true">
                <i className="vb-fuellung" style={{ width: `${share * 100}%` }} />
              </div>
              {/* Marke liegt rechts auf der Spur, damit sie keine zweite Textzeile erzeugt */}
              {isWinner && <span className="vb-marke">Entscheidung</span>}
              {isTie && <span className="vb-marke">Gleichstand</span>}
            </div>
            {prozent ? (
              <b className="vb-zahl num" aria-label={counts ? `${p} Prozent` : undefined}>
                {counts ? (
                  <>
                    {p}
                    <span className="vb-pz">{' %'}</span>
                  </>
                ) : (
                  '–'
                )}
              </b>
            ) : (
              <b className="vb-zahl num" aria-label={`${n} Stimmen`}>
                {counts ? n : '–'}
              </b>
            )}
          </li>
        );
      })}
    </ul>
  );
}
