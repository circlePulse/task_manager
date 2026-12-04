import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './styles/app.css';
import { store } from './data/app';
import { initAuth } from './data/auth';
import { App } from './ui/App';

async function boot() {
  await store.init();
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('seed') === 'sample') {
    const { seedSample } = await import('./dev/seed');
    seedSample(store);
  }
  await initAuth();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
if (import.meta.env.PROD) registerSW({ immediate: true });
