import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Beamer-Leinwand in Pixeln. Seiten gestalten in 1920 × 1080, Shell skaliert auf das Fenster. */
export const SCREEN_W = 1920;
export const SCREEN_H = 1080;

export interface ShellProps {
  variant: 'screen' | 'phone';
  /** Bereich oben rechts, z. B. InitialBadge oder QR-Code */
  right?: ReactNode;
  /** Bereich direkt rechts neben dem Logo, z. B. die Rundenangabe auf dem Beamer */
  mitte?: ReactNode;
  children?: ReactNode;
  className?: string;
}

function Frame({ right, mitte, children, className }: Omit<ShellProps, 'variant'>) {
  return (
    <>
      <header className="kopf shell-kopf">
        <img className="brand-logo" src="/design/KPMG-Logo-Weiss.svg" alt="KPMG" />
        {mitte != null && <div className="shell-mitte">{mitte}</div>}
        {right != null && <div className="shell-rechts">{right}</div>}
      </header>
      <main className={`shell-main${className ? ` ${className}` : ''}`}>{children}</main>
      {/* Klein und durch eine dünne Linie über die Inhaltsbreite vom Rest getrennt */}
      <footer className="shell-fuss">
        <p className="shell-fuss-text">
          Powered by <strong>KPMG AI Center of Excellence</strong>
        </p>
      </footer>
    </>
  );
}

/** Seitenrahmen: Logo oben links, optional rechts, Fußzeile. Füllt das nächste positionierte Elternelement. */
export function Shell({ variant, ...rest }: ShellProps) {
  if (variant === 'phone') {
    return (
      <div className="shell shell-phone">
        <Frame {...rest} />
      </div>
    );
  }
  return <ScreenShell {...rest} />;
}

// 16:9-Leinwand, per transform auf die verfügbare Fläche skaliert (Ränder in Navy)
function ScreenShell(props: Omit<ShellProps, 'variant'>) {
  const outer = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ k: 1, x: 0, y: 0 });

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const k = Math.min(w / SCREEN_W, h / SCREEN_H) || 1;
      setFit({ k, x: (w - SCREEN_W * k) / 2, y: (h - SCREEN_H * k) / 2 });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="shell-screen-rahmen" ref={outer}>
      <div
        className="shell shell-screen"
        style={{ transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.k})` }}
      >
        <Frame {...props} />
      </div>
    </div>
  );
}
