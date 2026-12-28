import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/600.css';
import './styles/app.css';
import { store } from './data/app';
import { initAuth } from './data/auth';
import { App } from './ui/App';
import { installLiveDrag } from './ui/liveDrag';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { toast } from './ui/state';

async function boot() {
  // Tell the self-repair check in index.html that the code loaded.
  (window as Window & { __plannerStarted?: boolean }).__plannerStarted = true;
  await store.init();
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('seed') === 'sample') {
    const { seedSample } = await import('./dev/seed');
    seedSample(store);
  }
  await initAuth();
  installLiveDrag();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
  // Started fine: a later failure in this tab may repair again.
  try { sessionStorage.removeItem('planner:repaired'); } catch { /* private mode */ }
}

void boot();
if (import.meta.env.PROD) {
  const update = registerSW({
    immediate: true,
    // A new version is ready: offer to switch now rather than waiting for the next launch.
    onNeedRefresh: () => toast('A new version of Planner is ready.', () => void update(true), 'Reload'),
  });
}
