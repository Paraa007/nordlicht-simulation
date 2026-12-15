import { useEffect, useState, type FormEvent } from 'react';
import { CODE_LEN, codeErrorText, normalizeCode, type CodeError } from './text';

export interface CodeViewProps {
  /** Der Code aus einem früheren Durchgang ist abgelaufen: Hinweis darüber */
  stale?: boolean;
  /** Antwort des Servers auf den zuletzt eingegebenen Code */
  error?: CodeError | null;
  /** Verbindung mit dem eingegebenen Code läuft */
  busy?: boolean;
  /** Vorbelegung, z. B. der abgelehnte Code */
  initialCode?: string;
  onSubmit: (code: string) => void;
}

/** Beitritt ohne QR-Code: Session-Code von der Leinwand abtippen */
export function CodeView({ stale = false, error = null, busy = false, initialCode = '', onSubmit }: CodeViewProps) {
  const [code, setCode] = useState(() => normalizeCode(initialCode));
  // Eine Fehlermeldung gilt für den abgeschickten Code; wer weitertippt, sieht sie nicht mehr
  const [shownError, setShownError] = useState<CodeError | null>(error);
  useEffect(() => setShownError(error), [error]);

  const valid = code.length === CODE_LEN;
  const message = shownError ? codeErrorText(shownError) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    onSubmit(code);
  };

  return (
    <form className="vt-phase vt-beitritt vt-code" onSubmit={submit} noValidate>
      {stale && (
        <p className="alert note vt-code-alt" role="status">
          Dieser Durchgang ist vorbei. Geben Sie den neuen Code von der Leinwand ein.
        </p>
      )}
      <div className="stack">
        <h1 className="h1">Mitspielen</h1>
        <p className="lead">Der Code steht auf der Leinwand.</p>
      </div>
      <div className="field">
        <label htmlFor="vt-code">Session-Code</label>
        <input
          id="vt-code"
          type="text"
          name="session-code"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={CODE_LEN}
          className={`big vt-code-feld${message ? ' bad' : ''}`}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? 'vt-code-fehler' : undefined}
          value={code}
          onChange={(e) => {
            setCode(normalizeCode(e.target.value));
            if (shownError) setShownError(null);
          }}
        />
        {message && (
          <p className="feld-fehler" id="vt-code-fehler" role="alert">
            {message}
          </p>
        )}
      </div>
      <div className="vt-aktion">
        <button className="btn" type="submit" disabled={!valid || busy} aria-busy={busy || undefined}>
          {busy ? 'Einen Moment …' : 'Weiter'}
        </button>
      </div>
    </form>
  );
}
