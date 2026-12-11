import { useState, type FormEvent } from 'react';
import type { Ack } from '@nordlicht/shared';
import { CodeView } from './CodeView';
import { NAME_MAX, isStaleError, joinErrorText } from './text';

export interface JoinViewProps {
  title: string;
  /** 'missing': kein Code in der Adresse, 'old': Code aus einem früheren Durchgang */
  stale: 'missing' | 'old' | null;
  connected: boolean;
  onJoin: (name: string) => Promise<Ack>;
  /** Neuer Session-Code, abgetippt von der Leinwand */
  onCode: (code: string) => void;
  initialName?: string;
  initialError?: string;
}

export function JoinView({ title, stale, connected, onJoin, onCode, initialName = '', initialError }: JoinViewProps) {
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

  // Ohne gültigen Code keine Sackgasse: gleich die Code-Eingabe, beim alten Code mit Hinweis darüber
  const staleKind = stale ?? (staleByServer ? 'old' : null);
  if (staleKind) return <CodeView stale={staleKind === 'old'} onSubmit={onCode} />;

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
