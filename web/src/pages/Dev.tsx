import { useState, type ReactNode } from 'react';
import { Shell } from '../components/Shell';
import { PasswordGate } from '../components/PasswordGate';
import { useGame, type GameStatus } from '../lib/useGame';
import { ordinal } from './control/text';
import '../styles/dev.css';

const MAX_PHONES = 6;

function Frame({ label, href, className, children }: { label: string; href?: string; className?: string; children: ReactNode }) {
  return (
    <figure className={`dev-rahmen${className ? ` ${className}` : ''}`}>
      <figcaption className="dev-rahmen-kopf">
        <span>{label}</span>
        {href && (
          <a href={href} target="_blank" rel="noreferrer">
            In neuem Tab öffnen
          </a>
        )}
      </figcaption>
      {children}
    </figure>
  );
}

export interface DevViewProps {
  /** Aktueller Session-Code; null, solange keiner bekannt ist */
  sessionCode: string | null;
  status: GameStatus;
}

/** Testseite: Steuerung, Beamer und mehrere Handys nebeneinander in iframes. */
export function DevView({ sessionCode, status }: DevViewProps) {
  const [phones, setPhones] = useState(3);
  const [reload, setReload] = useState(0);

  const voteUrl = (n: number) => (sessionCode ? `/vote?s=${encodeURIComponent(sessionCode)}&dev=${n}` : null);

  return (
    <div className="dev-root">
      <header className="dev-kopf">
        <img className="brand-logo" src="/design/KPMG-Logo-Weiss.svg" alt="KPMG" />
        <p className="dev-erklaerung">
          <b>Testseite.</b> Steuerung, Beamer und Handys laufen hier gleichzeitig, so könnt ihr das ganze Spiel allein durchspielen.
        </p>
        <span className={`dev-code${status === 'connected' ? '' : ' ist-weg'}`}>
          {sessionCode ? (
            <>
              Session <b className="num">{sessionCode}</b>
            </>
          ) : status === 'connected' ? (
            'Warte auf Session'
          ) : (
            'Keine Verbindung'
          )}
        </span>
        <div className="dev-knoepfe">
          <button type="button" className="btn ghost" onClick={() => setReload((n) => n + 1)}>
            Handys neu laden
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => setPhones((n) => Math.min(MAX_PHONES, n + 1))}
            disabled={phones >= MAX_PHONES}
          >
            {phones >= MAX_PHONES ? 'Höchstens sechs Handys' : `${ordinal(phones + 1)} Handy`}
          </button>
        </div>
      </header>

      <main className="dev-flaeche">
        <Frame label="Steuerung" href="/control" className="dev-control">
          <iframe src="/control" title="Steuerung" />
        </Frame>

        <div className="dev-unten">
          <Frame label="Beamer" href="/screen" className="dev-beamer">
            <iframe src="/screen" title="Beamer" />
          </Frame>

          <div className="dev-handys">
            {Array.from({ length: phones }, (_, i) => {
              const n = i + 1;
              const url = voteUrl(n);
              return (
                <Frame key={n} label={`Handy ${n}`} href={url ?? undefined} className="dev-handy">
                  {url ? (
                    // Neuer Code oder "neu laden" ergibt einen neuen key und damit ein frisches iframe
                    <iframe key={`${sessionCode}-${reload}`} src={url} title={`Handy ${n}`} />
                  ) : (
                    <div className="dev-leer">Wartet auf den Session-Code.</div>
                  )}
                </Frame>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

/** /dev: liefert der Server nur mit DEV_TOOLS=1 aus. Den Session-Code liefert die Beamer-Verbindung. */
export default function Dev() {
  const game = useGame('screen');
  if (game.status === 'auth-error') {
    return (
      <Shell variant="phone" right={<span className="kopf-titel">Testseite</span>}>
        <PasswordGate onSubmit={game.setPassword} wrong={game.hasPassword} />
      </Shell>
    );
  }
  return <DevView sessionCode={game.state?.sessionCode || null} status={game.status} />;
}
