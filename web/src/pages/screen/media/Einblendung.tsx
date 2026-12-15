// Medium `board`: Kopfzeile mit den Zahlen groß, darunter die Zitate als Sprechblasen,
// daneben die Teams-Nachricht.
import type { BoardMedia, MediaPlay } from '@nordlicht/shared';
import { useFit } from '../useFit';
import { TeamsFenster, useWiederholung } from './TeamsNachricht';

export function EinblendungBuehne({ media, play }: { media: BoardMedia; play: MediaPlay }) {
  const lauf = useWiederholung(play);
  const fit = useFit<HTMLDivElement>(`board|${media.headline}|${media.quotes.join('|')}|${media.message?.text ?? ''}`, 0.6);
  return (
    <div ref={fit.ref} style={fit.style} className="md-flaeche md-board">
      <div key={lauf} className="md-board-innen">
        <header className="md-board-kopf">
          <h1 className="md-board-titel">{media.headline}</h1>
          {media.figures.length > 0 && (
            <dl className="md-board-zahlen">
              {media.figures.map((f) => (
                <div key={f.label} className="md-board-zahl">
                  <dt>{f.label}</dt>
                  <dd className="num">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </header>
        <div className={`md-board-raster${media.message ? '' : ' ohne-nachricht'}`}>
          <section className="md-board-zitate" aria-label={media.quotesTitle ?? 'Zitate'}>
            {media.quotesTitle && <p className="md-board-zitate-titel">{media.quotesTitle}</p>}
            <ul>
              {media.quotes.map((q, i) => (
                <li key={i} className="md-zitat" style={{ ['--i' as string]: i + 1 }}>
                  „{q}“
                </li>
              ))}
            </ul>
          </section>
          {media.message && (
            <div className="md-board-nachricht">
              <TeamsFenster msg={media.message} lauf={lauf} kompakt verzugMs={1500 + media.quotes.length * 300} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
