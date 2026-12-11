import type { PublicState } from '@nordlicht/shared';

// Füllung des laufenden Abschnitts je Phase: mit dem Verlauf ist die Runde voll;
// die Reaktion gibt es nur mit showReactions.
const FILL_IN_ROUND: Record<string, number> = { intro: 1 / 3, voting: 2 / 3, revealed: 1, reaction: 1 };

/** Schmaler Fortschritt über alle Runden: Lobby, Probe (nur wenn es eine gibt), 1 bis n, Bilanz. */
export function RoundProgress({ state }: { state: PublicState }) {
  const r = state.round;
  const total = r?.total ?? state.final?.rounds.length ?? 5;
  const practice = state.hasPractice;

  const steps = ['Lobby', ...(practice ? ['Probe'] : []), ...Array.from({ length: total }, (_, i) => String(i + 1)), 'Bilanz'];
  let current = 0;
  if (state.phase === 'final') current = steps.length - 1;
  else if (r) current = r.practice ? 1 : (practice ? 1 : 0) + (r.number ?? 0);

  // Anteil innerhalb der laufenden Runde, für die Füllung des aktuellen Abschnitts
  const fill = FILL_IN_ROUND[state.phase] ?? 1;

  return (
    <ol className="ctl-schritte" aria-label={`Schritt ${current + 1} von ${steps.length}`}>
      {steps.map((label, i) => (
        <li key={label} className={i < current ? 'ist-fertig' : i === current ? 'ist-jetzt' : undefined}>
          {/* Füllung in jedem Abschnitt, damit sie beim Weiterschalten gleitet statt zu springen:
              erledigte laufen voll und blenden aus, der aktuelle füllt sich, spätere bleiben leer */}
          <i>
            <b style={{ transform: `scaleX(${i < current ? 1 : i === current ? Math.round(fill * 100) / 100 : 0})` }} />
          </i>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
