import { initial } from '../lib/format';

export interface InitialBadgeProps {
  name: string | null | undefined;
  /** Durchmesser in px, Standard 40 */
  size?: number;
}

/** Kreis mit Anfangsbuchstabe, oben rechts auf dem Handy. */
export function InitialBadge({ name, size = 40 }: InitialBadgeProps) {
  return (
    <span
      className="initial-badge"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.48) }}
      role="img"
      aria-label={name ? `Angemeldet als ${name}` : 'Nicht angemeldet'}
    >
      {initial(name)}
    </span>
  );
}
