import type { PublicState } from '@nordlicht/shared';

const PHASES_IN_ROUND = ['intro', 'voting', 'closed', 'revealed', 'reaction'] as const;

/** Schmaler Fortschritt über alle Runden: Lobby, Probe, 1 bis n, Bilanz. */
export function RoundProgress({ state }: { state: PublicState }) {
  const r = state.round;
  const total = r?.total ?? state.final?.path.length ?? 5;
  // Gibt es eine Proberunde? Ohne Runde (Lobby, Bilanz) gehen wir davon aus.
  const practice = r ? r.practice || r.index !== (r.number ?? 1) - 1 : true;

  const steps = ['Lobby', ...(practice ? ['Probe'] : []), ...Array.from({ length: total }, (_, i) => String(i + 1)), 'Bilanz'];
  let current = 0;
  if (state.phase === 'final') current = steps.length - 1;
  else if (r) current = r.practice ? 1 : (practice ? 1 : 0) + (r.number ?? 0);

  // Anteil innerhalb der laufenden Runde, für die Füllung des aktuellen Abschnitts
  const inRound = PHASES_IN_ROUND.indexOf(state.phase as (typeof PHASES_IN_ROUND)[number]);
  const fill = state.phase === 'lobby' || state.phase === 'final' ? 1 : (inRound + 1) / PHASES_IN_ROUND.length;

  return (
    <ol className="ctl-schritte" aria-label={`Schritt ${current + 1} von ${steps.length}`}>
      {steps.map((label, i) => (
        <li key={label} className={i < current ? 'ist-fertig' : i === current ? 'ist-jetzt' : undefined}>
          <i>{i === current && <b style={{ width: `${Math.round(fill * 100)}%` }} />}</i>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
