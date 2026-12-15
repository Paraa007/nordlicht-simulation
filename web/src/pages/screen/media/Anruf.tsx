// Medium `call`: erst der Text vorab, dann klingelt das Telefon. Mit „Abspielen“ läuft der Anruf:
// Ton aus /media/<src>, Zeit und Pegel. Ohne Datei erscheint das Skript Satz für Satz als Mitschrift.
// Am Ende „Anruf beendet“ und der Text danach. „Stopp“ hält an und setzt zurück.
// Mit `ring` klingelt das Telefon vor dem Abspielen hörbar in einer Schleife (nur bei freigegebenem Ton,
// höchstens eine Minute); „Abspielen“ beendet das Klingeln.
import { useEffect, useRef, useState } from 'react';
import type { CallMedia, MediaPlay } from '@nordlicht/shared';
import { useFit } from '../useFit';
import { Avatar, Mitschrift, useLaufzeit, useNach } from './Buehne';
import { anrufer, initialen, mediaUrl, sprechdauer, uhr } from './quelle';
import { abspielen, tonHinweisZurueck, useTon } from './ton';

type Stand = 'klingelt' | 'laeuft' | 'beendet';

export function AnrufBuehne({ media, play }: { media: CallMedia; play: MediaPlay }) {
  const url = mediaUrl(media.src);
  const [fehlt, setFehlt] = useState(!url);
  const audio = useRef<HTMLAudioElement>(null);
  const [ende, setEnde] = useState(false);
  const [audioSek, setAudioSek] = useState(0);
  // Der Browser hat den Start ohne Bedienung abgelehnt: nach dem ersten Klick von vorn starten
  const wartet = useRef(false);
  const ton = useTon();
  const laeuft = play.playing;
  const lauf = play.token;
  const dauer = sprechdauer(media.script, media.durationSec);

  // Neue Datei: erst einmal annehmen, dass sie da ist
  useEffect(() => setFehlt(!url), [url]);

  // Start bei jedem neuen token mit playing, Stopp bei playing false (zurück auf Anfang)
  useEffect(() => {
    setEnde(false);
    setAudioSek(0);
    wartet.current = false;
    const el = audio.current;
    if (!laeuft) {
      if (el) {
        el.pause();
        el.currentTime = 0;
      }
      tonHinweisZurueck();
      return;
    }
    if (!el || fehlt) return;
    el.currentTime = 0;
    let alive = true;
    void abspielen(el).then((start) => {
      if (!alive) return;
      if (start === 'fehlt') setFehlt(true);
      if (start === 'gesperrt') wartet.current = true;
    });
    const t = window.setInterval(() => setAudioSek(el.currentTime), 250);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [laeuft, lauf, fehlt]);

  // Ton wurde während des Anrufs freigegeben: laut weiter bzw. jetzt erst starten
  useEffect(() => {
    const el = audio.current;
    if (!ton.frei || !el) return;
    if (el.muted) el.muted = false;
    if (!wartet.current || !laeuft) return;
    wartet.current = false;
    el.currentTime = 0;
    void abspielen(el).then((start) => {
      if (start === 'fehlt') setFehlt(true);
    });
  }, [ton.frei, laeuft]);

  // Ohne Datei: Zeit seit dem Start, nach der Dauer ist der Anruf zu Ende
  const textSek = useLaufzeit(laeuft && fehlt, lauf);
  useEffect(() => {
    if (laeuft && fehlt && textSek >= dauer + 1) setEnde(true);
  }, [laeuft, fehlt, textSek, dauer]);

  const stand: Stand = !laeuft ? 'klingelt' : ende ? 'beendet' : 'laeuft';
  const sek = fehlt ? Math.min(textSek, dauer) : audioSek;
  // Erst der Text vorab, kurz danach klingelt das Telefon
  const telefonDa = useNach(1200, 'anruf');
  const person = anrufer(media.caller);

  // Klingelschleife vor dem Abspielen. Ohne Tonfreigabe bleibt es still (kein stummer Start, kein Hinweis).
  const ringUrl = mediaUrl(media.ring);
  const klingel = useRef<HTMLAudioElement>(null);
  const klingelt = stand === 'klingelt' && telefonDa && ton.frei && !!ringUrl;
  useEffect(() => {
    const el = klingel.current;
    if (!el) return;
    if (!klingelt) {
      el.pause();
      el.currentTime = 0;
      return;
    }
    el.currentTime = 0;
    void el.play().catch(() => undefined);
    const aus = window.setTimeout(() => el.pause(), 60_000);
    return () => {
      window.clearTimeout(aus);
      el.pause();
    };
  }, [klingelt]);

  const textKey = `${stand}|${fehlt}|${media.before}|${media.after ?? ''}`;
  const fit = useFit<HTMLDivElement>(`anruf|${textKey}`, 0.6);

  return (
    <div className="md-flaeche md-anruf">
      {ringUrl && <audio ref={klingel} src={ringUrl} preload="auto" loop />}
      {url && !fehlt && (
        <audio ref={audio} src={url} preload="auto" onError={() => setFehlt(true)} onEnded={() => setEnde(true)} />
      )}
      <div ref={fit.ref} style={fit.style} className="md-anruf-text">
        <div className="md-anruf-text-innen">
          {stand === 'klingelt' && <p className="md-anruf-vorab">{media.before}</p>}
          {stand === 'laeuft' && fehlt && (
            <>
              <p className="md-anruf-label">Mitschrift</p>
              <Mitschrift text={media.script} dauer={dauer} sekunden={sek} className="md-anruf-mitschrift" />
            </>
          )}
          {stand === 'laeuft' && !fehlt && <p className="md-anruf-vorab ist-leiser">{media.before}</p>}
          {stand === 'beendet' &&
            (media.after ? (
              <p key="danach" className="md-anruf-danach">
                {media.after}
              </p>
            ) : (
              <p className="md-anruf-vorab ist-leiser">{media.before}</p>
            ))}
        </div>
      </div>
      <div className={`md-telefon ist-${stand}${telefonDa || laeuft ? ' ist-da' : ''}`} aria-live="polite">
        <p className="md-telefon-zustand">
          {stand === 'klingelt' ? 'Eingehender Anruf' : stand === 'laeuft' ? 'Anruf läuft' : 'Anruf beendet'}
        </p>
        <div className="md-telefon-bild">
          <i className="md-ring md-ring-1" aria-hidden="true" />
          <i className="md-ring md-ring-2" aria-hidden="true" />
          <Avatar text={initialen(person.name)} className="md-telefon-avatar" />
        </div>
        <p className="md-telefon-name">{person.name}</p>
        {person.rolle && <p className="md-telefon-rolle">{person.rolle}</p>}
        <div className="md-telefon-fuss">
          {stand === 'klingelt' && (
            <span className="md-telefon-knoepfe" aria-hidden="true">
              <i className="ist-ab">
                <HoererIcon />
              </i>
              <i className="ist-an">
                <HoererIcon />
              </i>
            </span>
          )}
          {stand === 'laeuft' && (
            <>
              <b className="md-telefon-zeit num">{uhr(sek)}</b>
              <Pegel />
            </>
          )}
          {stand === 'beendet' && <b className="md-telefon-zeit ist-ende num">{uhr(fehlt ? dauer : audioSek)}</b>}
        </div>
      </div>
    </div>
  );
}

/** Bewegte Pegelanzeige: Balken, die unterschiedlich schnell auf und ab gehen (nur transform) */
function Pegel() {
  return (
    <span className="md-pegel" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ ['--p' as string]: i }} />
      ))}
    </span>
  );
}

function HoererIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1z"
      />
    </svg>
  );
}
