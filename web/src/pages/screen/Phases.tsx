// Inhalte der einzelnen Phasen. Alle Komponenten sind rein: sie zeigen nur, was im Zustand steht.
import type { OptionKey, OptionView, PublicState, RoundView, VoteView } from '@nordlicht/shared';
import { VoteBars } from '../../components/VoteBars';
import { formatDelta, formatValue } from '../../lib/format';
import { FitChart } from './FitChart';
import { KpiMark, Letter } from './Parts';
import { QrCode } from './QrCode';
import {
  REACTION_LABEL,
  chartDomain,
  deltaClass,
  hasPracticeSlot,
  joinList,
  kpiClass,
  kpiLabel,
  roundLabel,
  roundTitle,
  totalRounds,
} from './text';

/* ---------- Lobby ---------- */

export function LobbyPhase({ state, joinUrl }: { state: PublicState; joinUrl: string | null }) {
  const n = state.playerCount;
  return (
    <div className="scr-lobby">
      <div className="scr-lobby-links">
        <p className="scr-eyebrow">Mandant: {state.client}</p>
        <h1 className="scr-lobby-titel">{state.title}</h1>
        <p className="scr-lobby-auf">Scannt den Code mit eurem Handy und gebt euren Vornamen ein.</p>
        <p className="scr-zaehler" aria-live="polite">
          {n > 0 ? (
            <>
              <b className="scr-zaehler-zahl num">{n}</b>
              <span>{n === 1 ? 'ist dabei' : 'sind dabei'}</span>
            </>
          ) : (
            <span>Noch niemand dabei</span>
          )}
        </p>
      </div>
      <div className="scr-lobby-qr">
        {joinUrl ? (
          <QrCode value={joinUrl} size={620} margin={4} />
        ) : (
          <div className="scr-qr scr-qr-leer scr-qr-gross">Der Code wird geladen.</div>
        )}
      </div>
    </div>
  );
}

/* ---------- intro, voting, closed ---------- */

function RoundEyebrow({ round, runoff }: { round: RoundView; runoff?: boolean }) {
  return (
    <p className="scr-eyebrow">
      <span>{roundLabel(round)}</span>
      <span className="scr-eyebrow-trenner" aria-hidden="true" />
      <span className="scr-eyebrow-titel">{roundTitle(round)}</span>
      {runoff && <span className="scr-badge scr-badge-stichwahl">Stichwahl</span>}
    </p>
  );
}

function OptionCards({ options }: { options: OptionView[] }) {
  return (
    <ul className={`scr-optionen scr-optionen-${options.length}`}>
      {options.map((o) => (
        <li key={o.key} className="scr-option">
          <Letter k={o.key} />
          <span className="scr-option-text">
            <span className="scr-option-label">{o.label}</span>
            {o.description && <span className="scr-option-beschreibung">{o.description}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Outcome({ round, votes }: { round: RoundView; votes: VoteView }) {
  const winner = votes.winner ? round.options.find((o) => o.key === votes.winner) : undefined;
  if (winner) {
    return (
      <div className="scr-ergebnis">
        <p className="scr-ergebnis-cap">{votes.overridden ? 'Entschieden:' : 'Ihr habt entschieden:'}</p>
        <p className="scr-ergebnis-wahl">
          <Letter k={winner.key} size="l" className="ist-sieger" />
          <span>{winner.label}</span>
        </p>
        {votes.overridden && <p className="scr-badge scr-badge-moderation">von der Moderation festgelegt</p>}
      </div>
    );
  }
  const tie = votes.tie ?? [];
  return (
    <div className="scr-ergebnis">
      <p className="scr-ergebnis-titel">{tie.length > 1 ? 'Gleichstand' : 'Noch keine Entscheidung'}</p>
      <p className="scr-ergebnis-text">
        {tie.length > 1 && <>{joinList(tie)} liegen gleichauf. </>}
        Die Moderation entscheidet, wie es weitergeht.
      </p>
    </div>
  );
}

function VoteStatus({ state }: { state: PublicState }) {
  const v = state.votes;
  if (state.phase === 'intro' || !v) {
    return <p className="scr-status">Gleich stimmt ihr auf dem Handy ab.</p>;
  }
  if (state.phase === 'voting') {
    return (
      <p className="scr-status" aria-live="polite">
        <b className="scr-status-zahl num">{v.total}</b> von <b className="num">{state.playerCount}</b>{' '}
        {v.total === 1 ? 'hat' : 'haben'} abgestimmt
      </p>
    );
  }
  return (
    <p className="scr-status">
      <b className="num">{v.total}</b> {v.total === 1 ? 'Stimme' : 'Stimmen'} abgegeben
    </p>
  );
}

export function QuestionPhase({ state }: { state: PublicState }) {
  const round = state.round;
  if (!round) return null;
  const v = state.votes;
  const phase = state.phase;
  const runoff = !!v?.runoff;
  // Dichte nach Textmenge, damit auch lange Inhalte ohne Überlauf auf die Leinwand passen
  const cls = [
    'scr-frage-layout',
    `ist-${phase}`,
    round.question.length > 48 && 'ist-frage-lang',
    round.situation.length > 150 && 'ist-situation-lang',
    (round.options.length >= 4 || round.options.some((o) => o.label.length > 34)) && 'ist-dicht',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls}>
      <div className="scr-frage-links">
        <RoundEyebrow round={round} runoff={runoff} />
        {phase !== 'closed' && <p className="scr-situation">{round.situation}</p>}
        <h1 className={phase === 'closed' ? 'scr-frage scr-frage-klein' : 'scr-frage'}>{round.question}</h1>
        {phase === 'voting' && runoff && v && (
          <p className="scr-stichwahl-text">
            Nur {joinList(v.allowed)} {v.allowed.length === 1 ? 'steht' : 'stehen'} noch zur Wahl. Alle stimmen neu ab.
          </p>
        )}
        {phase === 'closed' && v && <Outcome round={round} votes={v} />}
      </div>
      <div className="scr-frage-rechts">
        {phase === 'intro' || !v ? (
          <OptionCards options={round.options} />
        ) : (
          <VoteBars
            options={round.options}
            counts={v.counts}
            winner={phase === 'closed' ? v.winner : null}
            tie={phase === 'closed' ? v.tie : null}
            allowed={runoff ? v.allowed : undefined}
          />
        )}
        <VoteStatus state={state} />
      </div>
    </div>
  );
}

/* ---------- revealed ---------- */

export function RevealPhase({ state }: { state: PublicState }) {
  const round = state.round;
  const reveal = state.reveal;
  const delayed = reveal?.delayed ?? [];
  return (
    <div className={`scr-reveal${delayed.length ? ' hat-folgen' : ''}`}>
      <header className="scr-reveal-kopf">
        <div className="scr-reveal-titel">
          {round && <RoundEyebrow round={round} />}
          {reveal && (
            <p className="scr-entscheidung">
              <span className="scr-entscheidung-cap">Eure Entscheidung:</span>
              <Letter k={reveal.option} size="s" className="ist-sieger" />
              <span className="scr-entscheidung-label">{reveal.label}</span>
            </p>
          )}
        </div>
        {round?.practice && (
          <p className="scr-probe">
            <b>Die Proberunde zählt nicht.</b> Runde 1 startet wieder beim Startwert.
          </p>
        )}
      </header>

      <div className="scr-reveal-mitte">
        <FitChart
          history={state.history}
          kpis={state.kpis}
          totalRounds={totalRounds(state)}
          practice={hasPracticeSlot(state)}
          domain={chartDomain(state)}
          labelSize={46}
          axisSize={30}
        />
        {reveal && (
          <aside className="scr-deltas" aria-label="Veränderung in dieser Runde">
            <p className="scr-cap">In dieser Runde</p>
            {state.kpis.map((k, i) => {
              const before = reveal.before[k.key] ?? k.start;
              const after = reveal.after[k.key] ?? before;
              const folge = delayed.reduce((sum, d) => sum + (d.effects[k.key] ?? 0), 0);
              return (
                <div key={k.key} className={`scr-delta ${kpiClass(i)}`}>
                  <span className="scr-delta-name">
                    <KpiMark />
                    {k.label}
                  </span>
                  <span className="scr-delta-zeile">
                    <b className={`scr-delta-wert num ${deltaClass(after - before)}`}>{formatDelta(after - before)}</b>
                    {folge !== 0 && <span className="scr-delta-folge">davon {formatDelta(folge)} als Folge</span>}
                  </span>
                </div>
              );
            })}
          </aside>
        )}
      </div>

      {delayed.length > 0 && (
        <section className="scr-folgen" aria-label="Verzögerte Folgen">
          {delayed.map((d, i) => (
            <div key={i} className="scr-folge">
              <div className="scr-folge-text">
                <p className="scr-folge-cap">
                  Folge eurer Entscheidung in {d.fromRoundTitle}: {d.fromLabel}
                </p>
                <p className="scr-folge-titel">{d.text}</p>
              </div>
              <div className="scr-folge-werte">
                {Object.entries(d.effects)
                  .filter(([, n]) => n !== 0)
                  .map(([key, n]) => (
                    <span key={key} className="scr-folge-wert">
                      <span className="scr-folge-name">{kpiLabel(state.kpis, key)}</span>
                      <b className="num">{formatDelta(n)}</b>
                    </span>
                  ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/* ---------- reaction ---------- */

export function ReactionPhase({ state }: { state: PublicState }) {
  const r = state.reaction;
  const round = state.round;
  const reveal = state.reveal;
  if (!r) return null;
  return (
    <div className="scr-reaktion">
      <div className="scr-reaktion-kopf">
        {round && <RoundEyebrow round={round} />}
        {reveal && (
          <p className="scr-reaktion-bezug">
            Reaktion auf eure Entscheidung <Letter k={reveal.option} size="s" /> {reveal.label}
          </p>
        )}
      </div>
      <article className={`scr-post scr-post-${r.type}`}>
        <p className="scr-post-kopf">
          <span className="scr-badge scr-badge-art">{REACTION_LABEL[r.type]}</span>
          {r.source && <span className="scr-post-quelle">{r.source}</span>}
        </p>
        <h1 className="scr-post-titel">{r.title}</h1>
        <p className="scr-post-text">{r.text}</p>
      </article>
    </div>
  );
}

/* ---------- final ---------- */

function PathRow({ label, path, compare }: { label: string; path: (OptionKey | null)[]; compare?: (OptionKey | null)[] }) {
  return (
    <div className="scr-pfad">
      <span className="scr-pfad-label">{label}</span>
      <span className="scr-pfad-reihe">
        {path.map((k, i) => (
          <Letter key={i} k={k} size="s" className={compare && k && compare[i] === k ? 'ist-treffer' : undefined} />
        ))}
      </span>
    </div>
  );
}

export function FinalPhase({ state }: { state: PublicState }) {
  const f = state.final;
  if (!f) return null;
  const rounds = totalRounds(state);
  return (
    <div className="scr-final">
      <header className="scr-final-kopf">
        <p className="scr-eyebrow">Bilanz nach {rounds === 1 ? 'einer Runde' : `${rounds} Runden`}</p>
        <h1 className="scr-ende-titel">{f.ending.title}</h1>
        <p className="scr-ende-text">{f.ending.text}</p>
      </header>
      <div className="scr-final-mitte">
        <FitChart
          className="scr-chart-final"
          history={state.history}
          kpis={state.kpis}
          totalRounds={rounds}
          practice={hasPracticeSlot(state)}
          domain={chartDomain(state)}
          labelSize={46}
          axisSize={30}
        />
        <div className="scr-final-rechts">
          <table className="scr-bilanz">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Kennzahl</span>
                </th>
                <th scope="col">
                  Endstand <span className="scr-bilanz-unter">und seit Start</span>
                </th>
                <th scope="col">Bester Weg</th>
              </tr>
            </thead>
            <tbody>
              {state.kpis.map((k, i) => {
                const v = f.values[k.key] ?? k.value;
                return (
                  <tr key={k.key} className={kpiClass(i)}>
                    <th scope="row">
                      <KpiMark />
                      {k.label}
                    </th>
                    <td className="num">
                      <span className="scr-bilanz-ihr">
                        <b className="scr-bilanz-wert">{formatValue(v)}</b>
                        <span className={`scr-bilanz-delta ${deltaClass(v - k.start)}`} aria-label={`${formatDelta(v - k.start)} seit Start`}>
                          {formatDelta(v - k.start)}
                        </span>
                      </span>
                    </td>
                    <td className="scr-bilanz-best num">{formatValue(f.bestValues[k.key] ?? k.start)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="scr-pfade">
            <PathRow label="Euer Weg" path={f.path} compare={f.bestPath} />
            <PathRow label="Bester Weg" path={f.bestPath} />
            <p className="scr-pfad-legende">
              <span className="scr-pfad-muster" aria-hidden="true" />
              wie beim besten Weg
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- ohne Zustand ---------- */

export function WaitingView({ offline }: { offline?: boolean }) {
  return (
    <div className="scr-warten">
      <p className="scr-warten-titel">Gleich geht es los</p>
      <p className="scr-warten-text">
        {offline ? 'Keine Verbindung zum Spiel. Wir versuchen es weiter.' : 'Die Verbindung zum Spiel wird aufgebaut.'}
      </p>
    </div>
  );
}
