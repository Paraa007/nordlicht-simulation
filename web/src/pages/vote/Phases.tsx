// Ruhige Phasen auf dem Handy: Lobby, Intro, nach dem Schließen, Bilanz
import type { FinalView, KpiView, MeState, PublicState, RoundView } from '@nordlicht/shared';
import { DecisionRows } from '../../components/DecisionRows';
import { formatDelta, formatValue } from '../../lib/format';
import { OptionList } from './OptionList';
import { roundLabel } from './text';

export function LobbyView({ me }: { me: MeState }) {
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <h1 className="h1">Du bist dabei, {me.name}.</h1>
        <p className="lead">Schau jetzt auf die Leinwand. Sobald die erste Runde startet, stimmst du hier ab.</p>
      </div>
    </div>
  );
}

export function IntroView({ round }: { round: RoundView }) {
  return (
    <div className="vt-phase vt-abstimmung">
      <div className="vt-frage">
        <p className="vt-runde">
          <span className="cap cy">{roundLabel(round)}</span>
        </p>
        <h1 className="h2" id="vt-frage">
          {round.question}
        </h1>
      </div>
      <OptionList options={round.options} labelledBy="vt-frage" readOnly />
      <div className="vt-aktion">
        <p className="vt-warten" role="status">
          <span className="vt-punkt" aria-hidden="true" />
          Die Abstimmung öffnet gleich.
        </p>
      </div>
    </div>
  );
}

/** Nach dem Schließen (closed, revealed, reaction): nur die eigene Stimme und der Hinweis auf die Leinwand */
export function ClosedView({ round, me }: { round: RoundView; me: MeState }) {
  const mine = me.vote ? round.options.find((o) => o.key === me.vote) : undefined;
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <p className="vt-runde">
          <span className="cap cy">{roundLabel(round)}</span>
          {round.practice && <span className="chip">zählt nicht</span>}
        </p>
        {mine ? (
          <div className="vt-wahl">
            <span className="vt-ltr" aria-hidden="true">{mine.key}</span>
            <div>
              <span className="cap">Deine Stimme</span>
              <p className="vt-wahl-text">
                <span className="sr-only">{mine.key}, </span>
                {mine.label}
              </p>
            </div>
          </div>
        ) : (
          <p className="lead">Du hast nicht abgestimmt.</p>
        )}
        <p className="h2">Schau auf die Leinwand, dort siehst du den Verlauf.</p>
      </div>
    </div>
  );
}

function KpiRows({ rows }: { rows: { kpi: KpiView; i: number; delta: number; value: number; sub: string }[] }) {
  return (
    <ul className="vt-kpis">
      {rows.map(({ kpi, i, delta, value, sub }) => (
        <li key={kpi.key} className={`vt-kpi vt-kpi-${(i % 3) + 1}`}>
          <span className="vt-kpi-marke" aria-hidden="true" />
          <span className="vt-kpi-name">
            {kpi.label}
            <span className="vt-kpi-sub">
              {sub} {formatValue(value)}
            </span>
          </span>
          <span className={`vt-delta num ${delta > 0 ? 'ist-plus' : delta < 0 ? 'ist-minus' : 'ist-null'}`}>
            {formatDelta(delta)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function FinalPhase({ final, kpis }: { final: FinalView; kpis: KpiView[] }) {
  const rows = kpis.map((kpi, i) => {
    const value = final.values[kpi.key] ?? kpi.value;
    return { kpi, i, delta: value - kpi.start, value, sub: 'Endstand' };
  });
  return (
    <div className="vt-phase vt-ergebnis vt-bilanz">
      <div className="stack">
        <h1 className="h1">Danke fürs Mitspielen</h1>
        <div className="vt-ende">
          <span className="cap">Euer Ende</span>
          <p className="vt-ende-titel">{final.ending.title}</p>
          <p className="vt-ende-text">{final.ending.text}</p>
        </div>
      </div>
      <section aria-label="Endstand, Veränderung seit dem Start">
        <p className="cap vt-kpi-kopf">Veränderung seit dem Start</p>
        <KpiRows rows={rows} />
      </section>
      <section>
        <p className="cap vt-kpi-kopf" id="vt-t-entscheidungen">
          Eure Entscheidungen
        </p>
        <DecisionRows decisions={final.decisions} labelledBy="vt-t-entscheidungen" />
      </section>
      <p className="sm vt-fuss-hinweis">Die ganze Bilanz seht ihr auf der Leinwand.</p>
    </div>
  );
}

export function WaitingView({ status, state }: { status: string; state: PublicState | null }) {
  const offline = status === 'offline';
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        {state && <span className="cap cy">{state.title}</span>}
        <h1 className="h2">{offline ? 'Keine Verbindung' : 'Einen Moment'}</h1>
        <p className="lead">
          {offline
            ? 'Das Spiel ist gerade nicht erreichbar. Die Seite verbindet sich von selbst neu.'
            : 'Die Verbindung zum Spiel wird aufgebaut.'}
        </p>
      </div>
    </div>
  );
}
