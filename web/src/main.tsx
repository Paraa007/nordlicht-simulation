import { StrictMode, Suspense, lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { createRoot } from 'react-dom/client';
import { capturePasswordFromHash } from './lib/auth';
import './styles/app.css';

// Passwort sofort aus der Adresszeile holen, bevor irgendetwas gerendert wird
capturePasswordFromHash();

if (window.location.pathname === '/') {
  window.history.replaceState(null, '', `/screen${window.location.search}${window.location.hash}`);
}

// Jede Seite lädt getrennt, damit Handys nur /vote herunterladen
const pages: Record<string, LazyExoticComponent<ComponentType>> = {
  '/vote': lazy(() => import('./pages/Vote')),
  '/screen': lazy(() => import('./pages/Screen')),
  '/control': lazy(() => import('./pages/Control')),
  '/dev': lazy(() => import('./pages/Dev')),
};

function NotFound() {
  return (
    <div className="shell shell-phone">
      <main className="shell-main">
        <h1 className="h2">Seite nicht gefunden</h1>
        <p className="lead">
          Gültig sind <a href="/vote">/vote</a>, <a href="/screen">/screen</a>, <a href="/control">/control</a> und{' '}
          <a href="/dev">/dev</a>.
        </p>
      </main>
    </div>
  );
}

const path = window.location.pathname.replace(/\/+$/, '') || '/screen';
const Page = pages[path] ?? NotFound;

// Solange der Seitencode lädt: nur die Hintergrundfläche der Seite, ohne Inhalt. Auf dem Handy ist das der
// Farbverlauf der Handy-Ansicht, sonst bliebe kurz das Navy des body stehen und die Fläche spränge danach um.
const fallback = path === '/vote' ? <div className="shell shell-phone" aria-busy="true" /> : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={fallback}>
      <Page />
    </Suspense>
  </StrictMode>,
);
