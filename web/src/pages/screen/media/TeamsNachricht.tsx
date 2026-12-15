// Teams-Nachricht als Bild eines Chatfensters: Chatname, Absender:in mit Kreis, Rolle, Uhrzeit, Sprechblase.
// Vor dem Erscheinen schreibt die Person kurz (drei Punkte). Keine Logos, nur die Anmutung.
import { useEffect, useMemo, useState } from 'react';
import type { MediaPlay, TeamsMedia } from '@nordlicht/shared';
import { useFit } from '../useFit';
import { Avatar } from './Buehne';
import { initialen, jetztUhrzeit } from './quelle';
import { benachrichtigung } from './ton';

/** So lange „schreibt …“, bevor die Nachricht erscheint */
const TIPPEN_MS = 1500;

function ohneBewegung(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Zählt bei jedem neuen Abspielen hoch (neues token mit playing). Beim Betreten der Phase 0.
 * Teams, Zeitung und Einblendung spielen damit ihre Einblendung noch einmal ab.
 */
export function useWiederholung(play: MediaPlay): number {
  const [lauf, setLauf] = useState(() => (play.playing ? play.token : 0));
  useEffect(() => {
    if (play.playing) setLauf(play.token);
  }, [play.playing, play.token]);
  return lauf;
}

/** true, sobald die Nachricht nach dem Tippen erscheinen darf; neuer `lauf` beginnt mit Tippen */
export function useErscheinen(lauf: number, verzugMs = TIPPEN_MS): boolean {
  const [da, setDa] = useState(() => ohneBewegung());
  useEffect(() => {
    if (ohneBewegung()) {
      setDa(true);
      benachrichtigung();
      return;
    }
    setDa(false);
    const t = window.setTimeout(() => {
      setDa(true);
      benachrichtigung();
    }, verzugMs);
    return () => window.clearTimeout(t);
  }, [lauf, verzugMs]);
  return da;
}

interface NachrichtDaten {
  chat?: string;
  sender: string;
  role?: string;
  text: string;
}

/** Das Chatfenster mit genau einer Nachricht. `kompakt` für die Einblendung neben den Zitaten. */
export function TeamsFenster({ msg, lauf, kompakt = false, verzugMs }: { msg: NachrichtDaten; lauf: number; kompakt?: boolean; verzugMs?: number }) {
  const da = useErscheinen(lauf, verzugMs);
  // Uhrzeit beim ersten Erscheinen festhalten, damit sie beim Wiederholen nicht springt
  const zeit = useMemo(() => jetztUhrzeit(), []);
  // Ohne Chatnamen ist es ein Einzelchat: oben steht dann die Person
  const chat = msg.chat ?? msg.sender;
  return (
    <section className={`md-teams${kompakt ? ' ist-kompakt' : ''}`} aria-label={`Nachricht in ${chat}`}>
      <header className="md-teams-kopf">
        <span className="md-teams-chatbild" aria-hidden="true">
          {initialen(chat)}
        </span>
        <span className="md-teams-chatname">{chat}</span>
        <span className="md-teams-reiter" aria-hidden="true">
          <span className="ist-aktiv">Chat</span>
          {!kompakt && <span>Dateien</span>}
        </span>
      </header>
      <div className="md-teams-verlauf">
        {!kompakt && (
          <p className="md-teams-tag">
            <span>Heute</span>
          </p>
        )}
        <div className="md-teams-zeile">
          <span className="md-teams-person">
            <Avatar text={initialen(msg.sender)} />
            <i className="md-teams-status" aria-hidden="true" />
          </span>
          {/* Die Nachricht steht schon unsichtbar da, solange getippt wird: Das Fenster hat von Anfang an
              seine Größe, nichts springt, und useFit misst die lange Fassung */}
          <div className="md-teams-inhalt">
            <div key={`n${lauf}`} className={`md-teams-nachricht${da ? '' : ' ist-wartend'}`} aria-hidden={!da || undefined}>
              <p className="md-teams-meta">
                <b>{msg.sender}</b>
                {msg.role && <span className="md-teams-rolle">{msg.role}</span>}
                <span className="md-teams-zeit">{zeit}</span>
              </p>
              <p className="md-teams-blase">{msg.text}</p>
            </div>
            {!da && (
              <div key={`t${lauf}`} className="md-teams-tippt" aria-label={`${msg.sender} schreibt`}>
                <p className="md-teams-blase md-teams-punkte" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </p>
                <p className="md-teams-schreibt">{msg.sender} schreibt …</p>
              </div>
            )}
          </div>
        </div>
      </div>
      {!kompakt && (
        <footer className="md-teams-eingabe" aria-hidden="true">
          Neue Nachricht eingeben
        </footer>
      )}
    </section>
  );
}

/** Medium `teams`: das Chatfenster mittig auf der Bühne; lange Nachrichten werden kleiner, nie abgeschnitten */
export function TeamsBuehne({ media, play }: { media: TeamsMedia; play: MediaPlay }) {
  const lauf = useWiederholung(play);
  const fit = useFit<HTMLDivElement>(`teams|${media.chat}|${media.text}`, 0.65);
  return (
    <div ref={fit.ref} style={fit.style} className="md-flaeche md-mitte">
      <TeamsFenster msg={media} lauf={lauf} />
    </div>
  );
}
