import { useSyncExternalStore } from 'react';

/** Ab dieser Breite abwärts gilt die Handy-Ansicht der Moderation (gleicher Wert wie in control.css) */
export const SCHMAL_QUERY = '(max-width: 699px)';

function subscribe(onChange: () => void): () => void {
  const mq = window.matchMedia(SCHMAL_QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

const snapshot = () => window.matchMedia(SCHMAL_QUERY).matches;

/** true im Hochformat auf dem Handy (und in schmalen Fenstern): Weiter unten angeheftet, Abschnitte aufklappbar */
export function useSchmal(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
