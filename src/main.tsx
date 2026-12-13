import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: false,
      onNeedRefresh() {
        // Defer applying updates until next cold launch after closing from recent apps
      },
      onOfflineReady() {
        // Service worker cached shell for offline mode
      },
    });
  } else {
    // Ensure stale dev Service Workers do not intercept Vite /src/*.tsx module imports
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((reg) => {
          if (!reg.scope.endsWith('/ps/')) {
            void reg.unregister();
          }
        });
      })
      .catch(() => {
        // Ignore cleanup errors
      });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
