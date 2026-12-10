import { useLayoutEffect, useRef, useState } from 'react';
import { KpiChart, type KpiChartProps } from '../../components/KpiChart';

export type FitChartProps = Omit<KpiChartProps, 'width' | 'height'> & { className?: string };

/**
 * KpiChart, das genau die Fläche seines Rahmens füllt. Gemessen wird in Leinwand-Pixeln
 * (clientWidth/clientHeight ignorieren die Skalierung der Shell), damit Schrift im Diagramm 1:1 bleibt.
 */
export function FitChart({ className, ...chart }: FitChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} className={`scr-chart${className ? ` ${className}` : ''}`}>
      {box && (
        <div className="scr-chart-innen">
          <KpiChart {...chart} width={box.w} height={box.h} />
        </div>
      )}
    </div>
  );
}
