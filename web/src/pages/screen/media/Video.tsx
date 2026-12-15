// Medium `video`: vor dem Start ein Standbild (gleicher Dateiname mit .jpg) oder eine gestaltete Karte.
// Beim Abspielen das Video über die ganze Leinwand mit Ton, Bauchbinde mit Name und Rolle und, falls
// vorhanden, die rote Eilmeldungs-Laufleiste. Am Ende bleibt das letzte Bild stehen; „Stopp“ hält an
// und setzt zurück. Fehlt die Datei: Karte mit der Person und dem Skript als Untertitel.
import { useEffect, useRef, useState } from 'react';
import type { MediaPlay, VideoMedia } from '@nordlicht/shared';
import { useFit } from '../useFit';
import { AufLeinwand, Avatar, Mitschrift, useLaufzeit } from './Buehne';
import { bannerTeile, initialen, mediaUrl, sprechdauer, standbildName } from './quelle';
import { abspielen, tonHinweisZurueck, useTon } from './ton';

export interface VideoBuehneProps {
  media: VideoMedia;
  play: MediaPlay;
  /**
   * true (Phase media): Standbild bzw. Karte im Inhalt, das Video beim Abspielen über die ganze Leinwand.
   * false (Bilanz): im Inhalt nichts; nur solange es läuft, liegt es über der ganzen Leinwand.
   */
  inline?: boolean;
}

export function VideoBuehne({ media, play, inline = true }: VideoBuehneProps) {
  const url = mediaUrl(media.src);
  const bildUrl = mediaUrl(standbildName(media.src));
  const [fehlt, setFehlt] = useState(!url);
  const [bildFehlt, setBildFehlt] = useState(!bildUrl);
  const video = useRef<HTMLVideoElement>(null);
  // Der Browser hat den Start ohne Bedienung abgelehnt (auch stumm): nach dem ersten Klick von vorn starten
  const wartet = useRef(false);
  const ton = useTon();
  const laeuft = play.playing;
  const lauf = play.token;

  useEffect(() => setFehlt(!url), [url]);
  useEffect(() => setBildFehlt(!bildUrl), [bildUrl]);

  // Start bei jedem neuen token mit playing; Stopp setzt auf den Anfang zurück
  useEffect(() => {
    const el = video.current;
    wartet.current = false;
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
    return () => {
      alive = false;
    };
  }, [laeuft, lauf, fehlt]);

  // Ton wurde während des Videos freigegeben: laut weiter bzw. jetzt erst starten
  useEffect(() => {
    const el = video.current;
    if (!ton.frei || !el) return;
    if (el.muted) el.muted = false;
    if (!wartet.current || !laeuft) return;
    wartet.current = false;
    el.currentTime = 0;
    void abspielen(el).then((start) => {
      if (start === 'fehlt') setFehlt(true);
    });
  }, [ton.frei, laeuft]);

  const zeigtVideo = laeuft && !fehlt;
  const karteLaeuft = laeuft && fehlt;

  return (
    <>
      {inline &&
        (karteLaeuft ? (
          <VideoKarte media={media} lauf={lauf} />
        ) : (
          <div className="md-flaeche md-mitte">
            <Standbild media={media} bildUrl={fehlt || bildFehlt ? null : bildUrl} onBildFehler={() => setBildFehlt(true)} />
          </div>
        ))}
      {url && !fehlt && (
        <AufLeinwand>
          <div className={`md-vollbild${zeigtVideo ? ' ist-an' : ''}`} aria-hidden={!zeigtVideo || undefined}>
            <video
              ref={video}
              className="md-vollbild-video"
              src={url}
              preload="auto"
              playsInline
              onError={() => setFehlt(true)}
            />
            {zeigtVideo && media.banner && <Bauchbinde key={lauf} banner={media.banner} />}
          </div>
        </AufLeinwand>
      )}
      {!inline && karteLaeuft && (
        <AufLeinwand>
          <div className="md-vollbild ist-an ist-karte">
            <VideoKarte media={media} lauf={lauf} />
          </div>
        </AufLeinwand>
      )}
    </>
  );
}

/** Vor dem Start: Standbild aus der Datei (Name und Rolle stehen im Bild) oder eine Karte mit Name und Rolle */
function Standbild({ media, bildUrl, onBildFehler }: { media: VideoMedia; bildUrl: string | null; onBildFehler: () => void }) {
  return (
    <figure className={`md-standbild${bildUrl ? ' mit-bild' : ''}`} aria-label={`Video: ${media.person}`}>
      {bildUrl ? (
        <img className="md-standbild-bild" src={bildUrl} alt="" onError={onBildFehler} />
      ) : (
        <div className="md-standbild-karte">
          <Avatar text={initialen(media.person)} className="md-standbild-avatar" />
          <p className="md-standbild-name">{media.person}</p>
          {media.role && <p className="md-standbild-rolle">{media.role}</p>}
        </div>
      )}
      {/* Mit Bild steht oben links das Namensschild aus dem Video: die Marke rückt nach rechts */}
      <span className={`md-standbild-marke${bildUrl ? ' ist-rechts' : ''}`}>
        <PlayIcon />
        {media.title ?? 'Videobotschaft'}
      </span>
    </figure>
  );
}

/** Ohne Datei beim Abspielen: Person links, das Skript als Untertitel Satz für Satz, unten die Laufleiste */
function VideoKarte({ media, lauf }: { media: VideoMedia; lauf: number }) {
  const dauer = sprechdauer(media.script, media.durationSec);
  const sek = useLaufzeit(true, lauf);
  const fit = useFit<HTMLDivElement>(`videokarte|${media.script}`, 0.6);
  return (
    <div className={`md-videokarte${media.banner ? ' mit-banner' : ''}`}>
      <div className="md-videokarte-person">
        <Avatar text={initialen(media.person)} className="md-videokarte-avatar" />
        <p className="md-videokarte-name">{media.person}</p>
        {media.role && <p className="md-videokarte-rolle">{media.role}</p>}
      </div>
      <div ref={fit.ref} style={fit.style} className="md-videokarte-text">
        <div className="md-videokarte-text-innen">
          <Mitschrift text={media.script} dauer={dauer} sekunden={sek} className="md-untertitel" />
        </div>
      </div>
      {media.banner && <Laufleiste banner={media.banner} />}
    </div>
  );
}

/**
 * Über dem laufenden Video nur die Eilmeldungs-Laufleiste unten. Name und Rolle stehen als Namensschild
 * schon oben links im Video selbst, die App legt dort nichts darüber.
 */
function Bauchbinde({ banner }: { banner: string }) {
  return (
    <div className="md-bauchbinde">
      <Laufleiste banner={banner} />
    </div>
  );
}

/** Rote Eilmeldungs-Leiste: feste Marke links, der Text läuft langsam durch (nur transform) */
export function Laufleiste({ banner }: { banner: string }) {
  const { marke, text } = bannerTeile(banner);
  return (
    <div className="md-eil" role="marquee" aria-label={banner}>
      {marke && <span className="md-eil-marke">{marke}</span>}
      <div className="md-eil-band">
        <div className="md-eil-lauf" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="md-eil-text">
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg className="md-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  );
}
