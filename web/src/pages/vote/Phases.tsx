// Ruhige Phasen auf dem Handy: Lobby, Intro, Geschlossen, Ergebnis, Bilanz
import type { Effects, FinalView, KpiView, MeState, PublicState, RevealView, RoundView, VoteView } from '@nordlicht/shared';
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

export function ClosedView({ round, me }: { round: RoundView; me: MeState }) {
  const mine = me.vote ? round.options.find((o) => o.key === me.vote) : undefined;
  return (
    <div className="vt-phase vt-mitte">
      <div className="stack-l">
        <span className="cap cy">{roundLabel(round)}</span>
        <h1 className="h1">Danke, schau auf die Leinwand.</h1>
        <p className="lead">Die Abstimmung ist geschlossen. Gleich seht ihr auf der Leinwand, wie es weitergeht.</p>
        {mine ? (
          <div className="vt-wahl">
            <span className="vt-ltr" aria-hidden="true">{mine.key}</span>
            <div>
              <span className="cap">Deine Stimme</span>
              <p className="vt-wahl-text">
                <span className="sr-only">{mine.key}: </span>
                {mine.label}
              </p>
            </div>
          </div>
        ) : (
          <p className="sm">In dieser Runde hast du nicht abgestimmt.</p>
        )}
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

function effectsText(effects: Effects, kpis: KpiView[]): string {
  return kpis
    .filter((k) => (effects[k.key] ?? 0) !== 0)
    .map((k) => `${k.label} ${formatDelta(effects[k.key]!)}`)
    .join(', ');
}

export function RevealedView({
  round,
  reveal,
  votes,
  kpis,
}: {
  round: RoundView;
  reveal: RevealView;
  votes: VoteView | null;
  kpis: KpiView[];
}) {
  const rows = kpis.map((kpi, i) => {
    const before = reveal.before[kpi.key] ?? kpi.start;
    const after = reveal.after[kpi.key] ?? before;
    return { kpi, i, delta: after - before, value: after, sub: 'jetzt' };
  });
  return (
    <div className="vt-phase vt-ergebnis">
      <div className="stack">
        <p className="vt-runde">
          <span className="cap cy">{roundLabel(round)}, Ergebnis</span>
          {round.practice && <span className="chip">zählt nicht</span>}
        </p>
        <div className="vt-wahl vt-wahl-team">
          <span className="vt-ltr" aria-hidden="true">{reveal.option}</span>
          <div>
            <span className="cap">{votes?.overridden ? 'Festgelegt von der Moderation' : 'Ihr habt entschieden'}</span>
            <p className="vt-wahl-text">
              <span className="sr-only">{reveal.option}: </span>
              {reveal.label}
            </p>
          </div>
        </div>
      </div>

      <section aria-label="Veränderung in dieser Runde">
        <KpiRows rows={rows} />
      </section>

      {reveal.delayed.length > 0 && (
        <div className="vt-spaet-liste">
          {reveal.delayed.map((d, i) => (
            <div key={i} className="warnung-box vt-spaet">
              <p className="vt-spaet-kopf">Spätfolge aus „{d.fromRoundTitle}“</p>
              <p className="vt-spaet-text">{d.text}</p>
              <p className="vt-spaet-fuss">
                Damals: {d.fromOption}, {d.fromLabel}
                {effectsText(d.effects, kpis) && <> · {effectsText(d.effects, kpis)}</>}
              </p>
            </div>
          ))}
        </div>
      )}

      <p className="sm vt-fuss-hinweis">Schau auf die Leinwand, dort seht ihr den Verlauf.</p>
    </div>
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
