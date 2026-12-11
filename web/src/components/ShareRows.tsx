import type { CSSProperties } from 'react';
import type { RoundResultView } from '@nordlicht/shared';

/**
 * Eure Abstimmungen in der Bilanz (Beamer und Moderation): eine Zeile pro gewerteter Runde mit der
 * Verteilung der Stimmen je Option in Prozent, ohne Proberunde. Keine Option ist hervorgehoben.
 * Übersprungene Runden stehen als „übersprungen“ da.
 */
export function ShareRows({
  rounds,
  size = 'phone',
  labelledBy,
}: {
  rounds: RoundResultView[];
  size?: 'screen' | 'phone';
  labelledBy?: string;
}) {
  // Gleich viele Spalten in allen Zeilen, damit die Prozente untereinander stehen
  const columns = Math.max(1, ...rounds.map((r) => r.shares.length));
  return (
    <ol className={`vz vz-${size}${columns > 3 ? ' ist-eng' : ''}`} style={{ '--vz-spalten': columns } as CSSProperties} aria-labelledby={labelledBy}>
      {rounds.map((r) => (
        <li key={r.number} className={`vz-zeile${r.skipped ? ' ist-uebersprungen' : ''}`}>
          <span className="vz-runde">Runde {r.number}</span>
          {r.skipped ? (
            <span className="vz-leer">übersprungen</span>
          ) : (
            r.shares.map((s) => (
              <span key={s.key} className="vz-wert" title={s.label}>
                <span className="vz-ltr">{s.key}</span>
                <b className="vz-zahl num">
                  {s.percent}
                  <span className="vz-pz"> %</span>
                </b>
              </span>
            ))
          )}
        </li>
      ))}
    </ol>
  );
}
