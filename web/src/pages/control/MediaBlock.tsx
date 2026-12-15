import type { ControlMediaView, MediaView } from '@nordlicht/shared';
import { isPlayable, mediaTitle } from './text';

export interface MediaBlockProps {
  media: ControlMediaView;
  /** Das Medium selbst aus dem öffentlichen Stand (nur in media und final gesetzt), für Name und Rolle */
  view: MediaView | null;
  /** Bilanz: Abschluss-Video */
  final?: boolean;
  /** Knöpfe gesperrt (Aktion läuft oder keine Verbindung) */
  locked: boolean;
  onPlay: () => void;
  onStop: () => void;
}

/**
 * Medium der Phase: Art und Bezeichnung, Zustand, Abspielen und Stopp (nur Video und Anruf), Hinweis ohne Datei.
 * Nachricht, Zeitung und Einblendung stehen beim Betreten der Phase auf dem Beamer, dort gibt es nichts abzuspielen.
 */
export function MediaBlock({ media, view, final = false, locked, onPlay, onStop }: MediaBlockProps) {
  const playable = isPlayable(media.kind);
  const title = mediaTitle(media, view);
  const banner = view?.kind === 'video' ? view.banner : undefined;
  const dauer = view && (view.kind === 'video' || view.kind === 'call') ? view.durationSec : undefined;
  const zustand = !playable ? 'steht auf dem Beamer' : media.playing ? 'läuft' : 'bereit';

  return (
    <section
      className={`ctl-block ctl-medium${media.playing && playable ? ' ist-laeuft' : ''}`}
      aria-labelledby="ctl-t-medium"
    >
      <div className="ctl-block-kopf">
        <h2 className="ctl-titel" id="ctl-t-medium">
          {final ? 'Abschluss-Video' : 'Medium'}
        </h2>
        <span className={`ctl-zustand${media.playing && playable ? ' ist-an' : ''}`} role="status">
          {zustand}
        </span>
      </div>
      <p className="ctl-medium-titel">{title}</p>
      {banner && <p className="ctl-medium-detail">Bauchbinde: {banner}</p>}
      {playable && (
        <p className="ctl-medium-detail">
          {media.src ? (
            <>
              Datei: <span className="ctl-medium-datei">{media.src}</span>
              {dauer ? `, etwa\u00a0${dauer}\u00a0s` : ''}
            </>
          ) : (
            <>Keine Datei, der Beamer zeigt das Skript als Text{dauer ? ` (etwa\u00a0${dauer}\u00a0s)` : ''}.</>
          )}
        </p>
      )}
      {playable && media.canPlay && (
        <div className="ctl-medium-knoepfe">
          <button type="button" className="btn ctl-abspielen" onClick={onPlay} disabled={locked}>
            <span aria-hidden="true">▶</span> {media.playing ? 'Von vorn abspielen' : 'Abspielen'}
          </button>
          <button type="button" className="btn ghost ctl-stopp" onClick={onStop} disabled={locked || !media.playing}>
            <span aria-hidden="true">■</span> Stopp
          </button>
        </div>
      )}
      {!playable && (
        <p className="ctl-medium-detail">Nichts abzuspielen, der Beamer zeigt es sofort.</p>
      )}
    </section>
  );
}
