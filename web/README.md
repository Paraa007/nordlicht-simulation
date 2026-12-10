# web: Oberfläche der Nordlicht-Simulation

React 19 + Vite 7. Vorgaben stehen in `../docs/SPEZIFIKATION.md`, Abschnitte 6 bis 10.
`npm -w web run dev` startet Vite auf Port 5273 und leitet `/api` und `/socket.io` an den Server weiter (`PORT`, Standard 3200).

## Bausteine

| Datei | Zweck |
|---|---|
| `src/main.tsx` | Verzweigt nach Pfad auf `pages/Vote`, `Screen`, `Control`, `Dev`; `/` wird `/screen` |
| `src/lib/useGame.ts` | `useGame(role)` liefert `state`, `me`, `control`, `status`, `join`, `vote`, `controlAuth`, `controlAction`, `setPassword` |
| `src/lib/auth.ts` | Passwort aus `#k=`, Session-Code aus `?s=`, Geräte-Kennung (auch `?dev=<n>`), Control-PIN |
| `src/lib/api.ts` | `fetchInfo()` für `GET /api/info` (QR-Adresse, Session-Code) |
| `src/lib/format.ts` | `formatDelta(5)` ergibt "+5", `formatValue`, `initial(name)` |
| `src/components/Shell.tsx` | Rahmen mit Logo, Bereich oben rechts und Fußzeile; `variant="screen"` ist eine 1920 × 1080-Leinwand, die auf das Fenster skaliert, `variant="phone"` eine schmale Spalte |
| `src/components/PasswordGate.tsx` | Passwortfeld, wenn `status === 'auth-error'` |
| `src/components/KpiChart.tsx` | Verlauf der drei Kennzahlen; Probe-Punkt hohl und gestrichelt; neue Abschnitte zeichnen sich in 900 ms ein |
| `src/components/VoteBars.tsx` | Balken pro Option, Sieger in Pacific, Gleichstand in Hellblau, Stichwahl dimmt die übrigen |
| `src/components/InitialBadge.tsx` | Kreis mit Anfangsbuchstabe |
| `src/styles/app.css` | Was über `public/design/kpmg-spiele.css` hinausgeht; `--warnung` (Pink), `--kpi-1..3`, Klassen `scr-h1`, `scr-h2`, `scr-lead`, `scr-cap` für den Beamer |

Beamer-Seiten gestalten in Leinwand-Pixeln (1920 × 1080), Schrift mindestens 28 px. Farben nur über Variablen.

## Minimalbeispiel

```tsx
export default function Screen() {
  const game = useGame('screen');
  const s = game.state;
  return (
    <Shell variant="screen" right={s?.sessionCode}>
      {game.status === 'auth-error' ? (
        <PasswordGate onSubmit={game.setPassword} wrong={game.hasPassword} />
      ) : s && (
        <KpiChart history={s.history} kpis={s.kpis} totalRounds={s.round?.total ?? 5} width={1760} height={700} />
      )}
    </Shell>
  );
}
```
