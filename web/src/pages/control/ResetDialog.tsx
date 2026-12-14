import { useEffect, useRef, type AnimationEvent, type KeyboardEvent, type RefObject } from 'react';

export interface ResetDialogProps {
  /** Knöpfe gesperrt (Aktion läuft oder keine Verbindung); Abbrechen geht immer */
  disabled: boolean;
  onChoose: (newCode: boolean) => void;
  onCancel: () => void;
  /** Bekommt nach dem Schließen den Fokus zurück, sonst das zuvor fokussierte Element */
  returnFocus?: RefObject<HTMLElement | null>;
  /** Ebene blendet gerade aus (useSchliessen): keine Klicks mehr, gleich weg */
  closing?: boolean;
  layerRef?: RefObject<HTMLDivElement | null>;
  onLayerAnimationEnd?: (e: AnimationEvent<HTMLDivElement>) => void;
}

/**
 * Rückfrage zum Zurücksetzen als Ebene über der Seite, damit sie ohne Scrollen sichtbar ist.
 * Fokus startet auf Abbrechen und bleibt in der Ebene. Escape schließt über die Tastatursteuerung in ControlView.
 */
export function ResetDialog({ disabled, onChoose, onCancel, returnFocus, closing = false, layerRef, onLayerAnimationEnd }: ResetDialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancel.current?.focus({ preventScroll: true });
    const back = returnFocus;
    // Nach dem Schließen zurück zum Knopf, der die Rückfrage geöffnet hat
    return () => (back?.current ?? before)?.focus({ preventScroll: true });
  }, [returnFocus]);

  // Tab und Umschalt+Tab laufen im Kreis durch die Knöpfe der Ebene
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={layerRef}
      className={`spiel-sheet on ctl-ebene${closing ? ' ist-raus' : ''}`}
      onAnimationEnd={onLayerAnimationEnd}
      onMouseDown={(e) => {
        if (!closing && e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={box}
        className="ctl-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ctl-reset-titel"
        aria-describedby="ctl-reset-text"
        onKeyDown={onKeyDown}
      >
        <h2 className="ctl-dialog-titel" id="ctl-reset-titel">
          Spiel zurücksetzen
        </h2>
        <p className="ctl-dialog-text" id="ctl-reset-text">
          Das Spiel geht zurück in die Lobby. Stimmen und Ergebnisse sind danach weg. Die Namensliste wird vorher auf
          dem Server gespeichert und auf diesem Gerät heruntergeladen.
        </p>
        <p className="ctl-dialog-frage">Auch den QR-Code ändern?</p>
        <div className="ctl-dialog-wahl">
          <div className="ctl-wahl">
            <button
              type="button"
              className="btn ghost ctl-wahl-knopf"
              aria-describedby="ctl-reset-ja"
              onClick={() => onChoose(true)}
              disabled={disabled}
            >
              Ja, neuer QR-Code
            </button>
            <p className="ctl-wahl-hinweis" id="ctl-reset-ja">
              Für die nächste Gruppe. Alle Handys sind draußen und scannen neu oder geben den neuen Code ein.
            </p>
          </div>
          <div className="ctl-wahl">
            <button
              type="button"
              className="btn ghost ctl-wahl-knopf"
              aria-describedby="ctl-reset-nein"
              onClick={() => onChoose(false)}
              disabled={disabled}
            >
              Nein, QR-Code behalten
            </button>
            <p className="ctl-wahl-hinweis" id="ctl-reset-nein">
              Dieselbe Gruppe spielt noch einmal. Alle bleiben angemeldet.
            </p>
          </div>
        </div>
        <div className="ctl-dialog-fuss">
          <button type="button" className="btn ghost ctl-leise" ref={cancel} onClick={onCancel}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  );
}
