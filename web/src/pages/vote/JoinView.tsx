import { useState, type FormEvent } from 'react';
import type { Ack } from '@nordlicht/shared';
import { NAME_MAX, isStaleError, joinErrorText } from './text';

export interface JoinViewProps {
  title: string;
  /** 'missing': kein Code in der Adresse, 'old': Code aus einem früheren Durchgang */
  stale: 'missing' | 'old' | null;
  connected: boolean;
  onJoin: (name: string) => Promise<Ack>;
  initialName?: string;
  initialError?: string;
}

export function JoinView({ title, stale, connected, onJoin, initialName = '', initialError }: JoinViewProps) {
  const [name, setName] = useState(initialName);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? joinErrorText(initialError) : null);
  const [staleByServer, setStaleByServer] = useState(false);

  const trimmed = name.trim();
  const valid = trimmed.length >= 1 && Array.from(trimmed).length <= NAME_MAX;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!valid) {
      setError(`Gib einen Vornamen mit 1 bis ${NAME_MAX} Zeichen ein.`);
      return;
    }
    setSending(true);
    setError(null);
    const r = await onJoin(trimmed);
    setSending(false);
    if (r.ok) return;
    if (isStaleError(r.error)) setStaleByServer(true);
    else setError(joinErrorText(r.error));
  };

  const staleKind = stale ?? (staleByServer ? 'old' : null);
  if (staleKind) {
    return (
      <div className="vt-phase vt-mitte" key="veraltet">
        <div className="stack-l">
          <span className="cap cy">{title}</span>
          <h1 className="h1">{staleKind === 'old' ? 'Dieser Durchgang ist vorbei' : 'Scanne den QR-Code'}</h1>
          <p className="lead">
            {staleKind === 'old'
              ? 'Scanne den neuen QR-Code auf der Leinwand, dann kannst du mitspielen.'
              : 'Den Code zum Mitspielen findest du auf der Leinwand. Scanne ihn mit der Kamera deines Handys.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form className="vt-phase vt-beitritt" onSubmit={submit} noValidate>
      <div className="stack">
        <span className="cap cy">{title}</span>
        <h1 className="h1">Wie heißt du?</h1>
        <p className="lead">Gib deinen Vornamen ein, dann bist du dabei.</p>
      </div>
      <div className="field">
        <label htmlFor="vt-name">Vorname</label>
        <input
          id="vt-name"
          type="text"
          name="given-name"
          autoComplete="given-name"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={NAME_MAX}
          className={`vt-name${error ? ' bad' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'vt-name-fehler' : undefined}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
        />
        {error && (
          <p className="feld-fehler" id="vt-name-fehler" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="vt-aktion">
        <button className="btn" type="submit" disabled={!valid || sending || !connected} aria-busy={sending || undefined}>
          {sending ? 'Einen Moment …' : 'Mitspielen'}
        </button>
      </div>
    </form>
  );
}
