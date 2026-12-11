import { percentShares, type OptionKey, type OptionView, type ShareView } from '@nordlicht/shared';
import { useZaehler } from '../lib/useZaehler';

/** Anteil, der bei neuen Stimmen kurz hochzählt statt zu springen */
function Prozent({ wert }: { wert: number }) {
  return <>{useZaehler(wert)}</>;
}

export interface VoteBarsProps {
  options: OptionView[];
  /** null, solange die Zahlen nicht sichtbar sind */
  counts: Partial<Record<OptionKey, number>> | null;
  /**
   * Anteile vom Server (reveal.shares). Sind sie da, gelten ihre Prozente für Balken und Anzeige;
   * sonst rechnet die Komponente die Anteile selbst aus counts (live während der Abstimmung).
   */
  shares?: ShareView[] | null;
  size?: 'screen' | 'phone';
  /**
   * Was rechts neben dem Balken steht: die Stimmenzahl (Moderation) oder der Anteil in Prozent
   * (Beamer, das Publikum sieht keine Personenzahlen). Bei Stimmen mit shares steht der Anteil klein dahinter.
   */
  anzeige?: 'stimmen' | 'prozent';
}

/** Ein Balken pro Option mit Stimmenzahl oder Prozent. Alle Optionen gleich gewichtet, keine hervorgehoben. */
export function VoteBars({ options, counts, shares = null, size = 'screen', anzeige = 'stimmen' }: VoteBarsProps) {
  const prozent = anzeige === 'prozent';
  // Ganze Prozent nach dem größten Rest: Die Summe ist immer 100 (ohne Stimmen überall 0)
  const computed = percentShares(options.map((o) => counts?.[o.key] ?? 0));
  const visible = !!counts || !!shares;

  return (
    <ul className={`vb vb-${size}${prozent ? ' vb-prozent' : ''}`}>
      {options.map((o, i) => {
        const n = counts?.[o.key] ?? 0;
        const p = shares ? (shares.find((s) => s.key === o.key)?.percent ?? 0) : (computed[i] ?? 0);
        return (
          <li key={o.key} className="vb-zeile">
            <span className="vb-ltr">{o.key}</span>
            <div className="vb-mitte">
              <div className="vb-label">
                <span className="vb-text">{o.label}</span>
              </div>
              <div className="vb-spur" aria-hidden="true">
                <i className="vb-fuellung" style={{ width: `${visible ? p : 0}%` }} />
              </div>
            </div>
            {prozent ? (
              <b className="vb-zahl num" aria-label={visible ? `${p} Prozent` : undefined}>
                {visible ? (
                  <>
                    <Prozent wert={p} />
                    <span className="vb-pz">{' %'}</span>
                  </>
                ) : (
                  '–'
                )}
              </b>
            ) : (
              <span className="vb-werte">
                <b className="vb-zahl num" aria-label={`${n} Stimmen`}>
                  {counts ? n : '–'}
                </b>
                {shares && <span className="vb-anteil num">{p} %</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
