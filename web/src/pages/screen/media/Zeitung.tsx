// Medium `news`: Online-Zeitungsseite in einem Browserfenster. Zeitungskopf, Rubrik, Schlagzeile,
// Unterzeile, rechts ein gezeichneter Chat-Ausschnitt mit der Antwort des Bots, unten der letzte Satz.
// Dazu der Zeitungskopf allein für die Schlagzeile der Bilanz.
import { useEffect } from 'react';
import type { MediaPlay, NewsMedia } from '@nordlicht/shared';
import { useFit } from '../useFit';
import { useWiederholung } from './TeamsNachricht';
import { benachrichtigung } from './ton';

/** Rubriken der Navigationsleiste; die Rubrik des Artikels steht an zweiter Stelle und ist hervorgehoben */
const RUBRIKEN = ['Startseite', 'Unternehmen', 'Finanzen', 'Digital', 'Meinung'];

/** "Wirtschaftsecho" → "wirtschaftsecho.de" */
export function zeitungsAdresse(paper: string, section?: string): string {
  const slug = (s: string) =>
    s
      .toLocaleLowerCase('de-DE')
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return `${slug(paper).replace(/-/g, '')}.de${section ? `/${slug(section)}` : ''}`;
}

/**
 * Zeitungskopf: Name in Serifenschrift, rechts Ausgabe und Zeitangabe. Die Geschichte spielt in Monaten,
 * deshalb kein Tagesdatum, sondern der Monat der Runde (z. B. „Mai“) bzw. eine neutrale Angabe.
 */
export function ZeitungsKopf({ paper, edition, zeit, klein = false }: { paper: string; edition?: string; zeit?: string | null; klein?: boolean }) {
  return (
    <header className={`md-news-kopf${klein ? ' ist-klein' : ''}`}>
      <span className="md-news-name">{paper}</span>
      <span className="md-news-ausgabe">
        {edition && <span>{edition}</span>}
        {zeit && <span>{zeit}</span>}
      </span>
    </header>
  );
}

export function ZeitungBuehne({ media, play, month = null }: { media: NewsMedia; play: MediaPlay; month?: string | null }) {
  const lauf = useWiederholung(play);
  const fit = useFit<HTMLDivElement>(`news|${media.headline}|${media.subline}|${media.closing}|${media.botReply}`, 0.62);
  // Beim Erscheinen und bei jedem Abspielen ein leiser Hinweiston
  useEffect(() => {
    const t = window.setTimeout(benachrichtigung, 250);
    return () => window.clearTimeout(t);
  }, [lauf]);
  const rubriken = [RUBRIKEN[0]!, media.section, ...RUBRIKEN.slice(1).filter((r) => r !== media.section)];
  return (
    <div className="md-flaeche md-mitte">
      <article key={lauf} className="md-news" aria-label={`${media.paper}: ${media.headline}`}>
        <div className="md-browser" aria-hidden="true">
          <span className="md-browser-punkte">
            <i />
            <i />
            <i />
          </span>
          <span className="md-browser-adresse">{zeitungsAdresse(media.paper, media.section)}</span>
        </div>
        <div className="md-news-seite">
          <ZeitungsKopf paper={media.paper} edition={media.edition} zeit={month} />
          <nav className="md-news-nav" aria-hidden="true">
            {rubriken.map((r) => (
              <span key={r} className={r === media.section ? 'ist-aktiv' : undefined}>
                {r}
              </span>
            ))}
          </nav>
          <div ref={fit.ref} style={fit.style} className="md-news-inhalt">
            <div className="md-news-raster">
              <div className="md-news-artikel">
                <p className="md-news-rubrik">{media.section}</p>
                <h1 className="md-news-schlagzeile">{media.headline}</h1>
                <p className="md-news-unterzeile">{media.subline}</p>
                <p className="md-news-schluss">{media.closing}</p>
              </div>
              <figure className="md-news-bild">
                <div className="md-news-chat">
                  <p className="md-news-chat-kopf">
                    <i aria-hidden="true" />
                    Kundenservice-Chat
                  </p>
                  {/* Die Frage des Kunden ist unkenntlich, wie auf einem verpixelten Bildschirmfoto */}
                  <p className="md-news-chat-frage" aria-hidden="true">
                    <i />
                    <i />
                  </p>
                  <p className="md-news-chat-bot">{media.botReply}</p>
                </div>
                <figcaption>Ausschnitt aus dem Chat</figcaption>
              </figure>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
