import type { ControlState, PublicState } from '@nordlicht/shared';
import { roundSteps } from './text';

/**
 * Schmaler Fortschritt über den ganzen Ablauf: Lobby, die Schritte aus control.steps (Probe, Runden als Zahl,
 * Spiele als eigene Marke "Spiel 1") und Bilanz. Darunter die Teilschritte der laufenden Runde
 * (z. B. Video, Szenario, Frage, Verlauf, Auflösung), der aktuelle hervorgehoben.
 */
export function RoundProgress({ state, control }: { state: PublicState; control: ControlState }) {
  const steps = control.steps ?? [];
  const items = [
    { key: 'lobby', label: 'Lobby', title: 'Lobby', game: false, weight: 1.5 },
    ...steps.map((s) => ({
      key: `s${s.index}`,
      label: s.kind === 'vote' ? s.label.replace(/^Runde\s+/, '') : s.label,
      title: `${s.label}: ${s.title}`,
      game: s.kind === 'game',
      // Runden stehen als Zahl da und brauchen wenig Platz, Spiele als "Spiel 1" mehr
      weight: s.kind === 'vote' ? 1 : s.kind === 'game' ? 2.2 : 1.5,
    })),
    { key: 'bilanz', label: 'Bilanz', title: 'Bilanz', game: false, weight: 1.5 },
  ];
  // stepIndex: -1 Lobby, 0..n-1 laufender Schritt, n Bilanz; in der Liste steht die Lobby vorne
  const current = Math.max(0, Math.min(items.length - 1, (control.stepIndex ?? -1) + 1));

  const sub = state.phase === 'lobby' || state.phase === 'final' ? [] : roundSteps(state, control.media);
  const subIndex = sub.findIndex((x) => x.phase === state.phase);
  // Füllung des laufenden Abschnitts: Anteil der Teilschritte, die schon dran waren
  const fill = sub.length > 0 && subIndex >= 0 ? (subIndex + 1) / sub.length : 1;

  return (
    <div className="ctl-fortschritt">
      <ol
        className="ctl-schritte"
        aria-label={`Schritt ${current + 1} von ${items.length}`}
        style={{ gridTemplateColumns: items.map((it) => `minmax(0, ${it.weight}fr)`).join(' ') }}
      >
        {items.map((it, i) => (
          <li
            key={it.key}
            title={it.title}
            className={[i < current ? 'ist-fertig' : i === current ? 'ist-jetzt' : '', it.game ? 'ist-spiel' : '']
              .filter(Boolean)
              .join(' ') || undefined}
            aria-current={i === current ? 'step' : undefined}
          >
            {/* Füllung in jedem Abschnitt, damit sie beim Weiterschalten gleitet statt zu springen:
                erledigte laufen voll und blenden aus, der aktuelle füllt sich, spätere bleiben leer */}
            <i>
              <b style={{ transform: `scaleX(${i < current ? 1 : i === current ? Math.round(fill * 100) / 100 : 0})` }} />
            </i>
            <span>{it.label}</span>
          </li>
        ))}
      </ol>
      {sub.length > 0 && (
        <ol className="ctl-teilschritte" aria-label="Teilschritte dieser Runde">
          {sub.map((x, i) => (
            <li
              key={x.phase}
              className={i < subIndex ? 'ist-fertig' : i === subIndex ? 'ist-jetzt' : undefined}
              aria-current={i === subIndex ? 'step' : undefined}
            >
              <span>{x.label}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
