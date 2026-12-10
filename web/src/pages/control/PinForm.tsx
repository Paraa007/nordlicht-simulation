import { useState, type FormEvent } from 'react';

export interface PinFormProps {
  onSubmit: (pin: string) => void;
  busy?: boolean;
  /** Knopf gesperrt, etwa ohne Verbindung */
  disabled?: boolean;
  /** Fehlertext unter dem Feld, etwa "Die PIN stimmt nicht." */
  error?: string | null;
  /** Hinweis zur Verbindung unter dem Knopf */
  note?: string | null;
}

/** PIN-Feld vor der Anmeldung an /control. Nur Ziffern. */
export function PinForm({ onSubmit, busy = false, disabled = false, error = null, note = null }: PinFormProps) {
  const [pin, setPin] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pin && !busy && !disabled) onSubmit(pin);
  };

  return (
    <form className="gate stack-l ctl-pin" onSubmit={submit}>
      <div className="stack">
        <h1 className="h2">Moderation</h1>
        <p className="lead">Gebt die PIN ein, dann könnt ihr das Spiel steuern.</p>
      </div>
      <div className="field">
        <label htmlFor="ctl-pin">PIN</label>
        <input
          id="ctl-pin"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={12}
          className={`big${error ? ' bad' : ''}`}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'ctl-pin-fehler' : undefined}
          autoFocus
        />
        {error && (
          <p className="feld-fehler" id="ctl-pin-fehler" role="alert">
            {error}
          </p>
        )}
      </div>
      <button className="btn" type="submit" disabled={!pin || busy || disabled}>
        {busy ? 'Wird geprüft …' : 'Anmelden'}
      </button>
      {note && <p className="sm center">{note}</p>}
    </form>
  );
}
