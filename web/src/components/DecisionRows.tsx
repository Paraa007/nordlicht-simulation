import type { DecisionView } from '@nordlicht/shared';

/** Eure Entscheidungen für Handy und Moderation: eine Zeile pro gewerteter Runde, ohne Proberunde. */
export function DecisionRows({ decisions, labelledBy }: { decisions: DecisionView[]; labelledBy?: string }) {
  return (
    <ol className="zeilen ents" aria-labelledby={labelledBy}>
      {decisions.map((d) => (
        <li key={d.number} className={`zeile ents-zeile${d.option ? '' : ' ist-uebersprungen'}`}>
          <span className="ents-runde">Runde {d.number}</span>
          {d.option ? (
            <>
              <span className="ents-ltr">{d.option}</span>
              <span className="ents-titel">{d.label}</span>
            </>
          ) : (
            <span className="ents-titel">übersprungen</span>
          )}
        </li>
      ))}
    </ol>
  );
}
