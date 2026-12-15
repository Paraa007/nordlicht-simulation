import { useState, type FormEvent } from 'react';

export interface PasswordGateProps {
  onSubmit: (password: string) => void;
  /** true, wenn ein Passwort vorlag und abgelehnt wurde */
  wrong?: boolean;
}

/** Kleines Passwortfeld. Anzeigen, wenn status === 'auth-error'. */
export function PasswordGate({ onSubmit, wrong = false }: PasswordGateProps) {
  const [value, setValue] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const pw = value.trim();
    if (pw) onSubmit(pw);
  };

  return (
    <form className="gate stack-l" onSubmit={submit}>
      <div className="stack">
        <h1 className="h2">Zugang</h1>
        <p className="lead">Scannen Sie den QR-Code noch einmal oder geben Sie das Passwort ein.</p>
      </div>
      <div className="field">
        <label htmlFor="gate-pw">Passwort</label>
        <input
          id="gate-pw"
          type="password"
          autoComplete="current-password"
          className={wrong ? 'bad' : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        {wrong && <p className="feld-fehler">Das Passwort stimmt nicht.</p>}
      </div>
      <button className="btn" type="submit" disabled={!value.trim()}>
        Weiter
      </button>
    </form>
  );
}
