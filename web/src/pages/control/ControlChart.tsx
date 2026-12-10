import { useLayoutEffect, useRef, useState } from 'react';
import type { PublicState } from '@nordlicht/shared';
import { KpiChart } from '../../components/KpiChart';
import { hasPracticeSlot, totalRounds } from '../screen/text';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Dasselbe Verlaufsdiagramm wie auf dem Beamer (gleiche Daten und Props wie in screen/Phases.tsx),
 * nur Maße und Schriftgrößen an die Spalte angepasst. Gemessen wird die Breite, die Höhe folgt daraus.
 * Mit `bare` nur die Fläche, ohne eigenen Block und Titel (Handy: steckt im aufklappbaren Abschnitt "Verlauf").
 */
export function ControlChart({ state, bare = false }: { state: PublicState; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const h = Math.round(clamp(w * 0.46, 200, 300));
  const labelSize = Math.round(clamp(w / 28, 18, 24));
  const axisSize = Math.round(clamp(w / 48, 13, 15));

  const area = (
    <div ref={ref} className="ctl-diagramm-flaeche" style={{ height: h }}>
      {w > 0 && (
        <KpiChart
          history={state.history}
          kpis={state.kpis}
          totalRounds={totalRounds(state)}
          practice={hasPracticeSlot(state)}
          labelSize={labelSize}
          axisSize={axisSize}
          width={w}
          height={h}
        />
      )}
    </div>
  );
  if (bare) return area;

  return (
    <section className="ctl-block ctl-diagramm" aria-labelledby="ctl-t-verlauf">
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-verlauf">
          Verlauf
        </h2>
        <span className="ctl-notiz">wie auf dem Beamer</span>
      </div>
      {area}
    </section>
  );
}
