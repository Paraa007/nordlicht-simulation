import type { Game } from '../lib/useGame';

/** Platzhalter: roher Zustand in wenigen Zeilen. Fällt weg, sobald die Seiten gebaut sind. */
export function RawState({ game }: { game: Game }) {
  const s = game.state;
  const summary = {
    status: game.status,
    phase: s?.phase ?? null,
    session: s?.sessionCode ?? null,
    spieler: s?.playerCount ?? null,
    runde: s?.round ? `${s.round.index}: ${s.round.title}` : null,
    stimmen: s?.votes ? { total: s.votes.total, counts: s.votes.counts, winner: s.votes.winner } : null,
    kpis: s?.kpis.map((k) => `${k.key}=${k.value}`).join(' ') ?? null,
    me: game.me,
    control: game.control ? { next: game.control.nextLabel, canNext: game.control.canNext } : null,
  };
  return <pre className="roh">{JSON.stringify(summary, null, 1)}</pre>;
}
