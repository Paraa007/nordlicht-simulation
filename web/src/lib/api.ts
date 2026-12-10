import { getPassword } from './auth';

// Antwort von GET /api/info (Spezifikation Abschnitt 7)
export interface AppInfo {
  joinUrl: string;
  sessionCode: string;
  devTools: boolean;
}

/** Holt Beitritts-Adresse und Session-Code. Wirft bei falschem Passwort oder Netzfehler. */
export async function fetchInfo(): Promise<AppInfo> {
  const res = await fetch('/api/info', { headers: { 'x-app-key': getPassword() ?? '' } });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'auth' : `http ${res.status}`);
  return (await res.json()) as AppInfo;
}
