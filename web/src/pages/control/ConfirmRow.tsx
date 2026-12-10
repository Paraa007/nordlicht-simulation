import { useEffect, useRef } from 'react';

/** Wie lange eine Rückfrage offen bleibt, bevor sie von selbst zurückfällt */
export const CONFIRM_MS = 4000;
/** So lange nach dem Erscheinen zählt Bestätigen nicht (zweiter Tipp eines Doppeltipps) */
const CONFIRM_GUARD_MS = 400;

export interface ConfirmRowProps {
  question: string;
  detail?: string;
  confirmLabel?: string;
  /** gefahr: Bestätigen in Falsch-Farbe (Reset, Überspringen) */
  tone?: 'normal' | 'gefahr';
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Zweiter Klick als Rückfrage in der Oberfläche. Abbrechen hat den Fokus, damit Enter oder Leertaste nichts auslöst. */
export function ConfirmRow({
  question,
  detail,
  confirmLabel = 'Bestätigen',
  tone = 'normal',
  disabled = false,
  onConfirm,
  onCancel,
}: ConfirmRowProps) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const shownAt = useRef(0);
  // Fokus auf Abbrechen, ohne die Seite zu verschieben (autoFocus würde scrollen). Ragt die Rückfrage
  // unten aus dem sichtbaren Bereich (Handy), rückt sie gerade so weit nach oben, dass beide Knöpfe zu sehen sind.
  useEffect(() => {
    shownAt.current = performance.now();
    cancel.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  // Ein versehentlicher Doppeltipp auf den ersten Knopf darf nicht gleich bestätigen
  const confirm = () => {
    if (performance.now() - shownAt.current < CONFIRM_GUARD_MS) return;
    onConfirm();
  };

  return (
    <div ref={box} className={`ctl-rueckfrage${tone === 'gefahr' ? ' ist-gefahr' : ''}`} role="group" aria-label={question}>
      <p className="ctl-rueckfrage-frage">{question}</p>
      {detail && <p className="ctl-rueckfrage-detail">{detail}</p>}
      <div className="ctl-rueckfrage-knoepfe">
        <button type="button" className="btn ctl-bestaetigen" onClick={confirm} disabled={disabled}>
          {confirmLabel}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel} ref={cancel}>
          Abbrechen
        </button>
      </div>
      <i className="ctl-rueckfrage-zeit" style={{ animationDuration: `${CONFIRM_MS}ms` }} aria-hidden="true" />
    </div>
  );
}
