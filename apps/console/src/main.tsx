import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createAppRouter, createQueryClient } from './app/router';
import './styles/global.css';

// No backend in this pass: the MSW worker answers /api/v1 in dev and in the built app.
async function start() {
  if (import.meta.env.VITE_API_MOCK !== 'off') {
    const { worker } = await import('./mocks/browser');
    await worker.start({ serviceWorker: { url: '/mockServiceWorker.js' }, onUnhandledRequest: 'bypass', quiet: true });
  }
  const queryClient = createQueryClient();
  const router = createAppRouter({ queryClient });
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App router={router} queryClient={queryClient} />
    </StrictMode>,
  );
}

void start();
