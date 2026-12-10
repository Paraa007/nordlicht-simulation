import { useMemo } from 'react';
import QRCode from 'qrcode';

export interface QrCodeProps {
  value: string;
  /** Kantenlänge in Leinwand-Pixeln, Ruhezone eingeschlossen */
  size: number;
  /** Ruhezone in Modulen */
  margin?: number;
  label?: string;
}

/** QR-Code als SVG: dunkle Module in Navy auf weißer Fläche mit Ruhezone. Farben kommen aus der CSS. */
export function QrCode({ value, size, margin = 4, label = 'QR-Code zum Mitmachen' }: QrCodeProps) {
  const qr = useMemo(() => {
    try {
      const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const n = modules.size;
      let d = '';
      // Waagerechte Läufe zusammenfassen, damit der Pfad kurz bleibt
      for (let r = 0; r < n; r++) {
        let c = 0;
        while (c < n) {
          if (!modules.data[r * n + c]) {
            c++;
            continue;
          }
          const from = c;
          while (c < n && modules.data[r * n + c]) c++;
          d += `M${from + margin} ${r + margin}h${c - from}v1h${from - c}z`;
        }
      }
      return { d, dim: n + margin * 2 };
    } catch {
      return null;
    }
  }, [value, margin]);

  if (!qr) return <div className="scr-qr scr-qr-leer" style={{ width: size, height: size }} />;
  return (
    <svg
      className="scr-qr"
      width={size}
      height={size}
      viewBox={`0 0 ${qr.dim} ${qr.dim}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect className="scr-qr-grund" width={qr.dim} height={qr.dim} />
      <path className="scr-qr-punkte" d={qr.d} />
    </svg>
  );
}
