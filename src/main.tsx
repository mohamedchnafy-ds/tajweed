import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Enregistrement automatique du Service Worker PWA pour le support hors-ligne
registerSW({
  immediate: true,
  // Un onglet laissé ouvert garderait l'ancienne version : on cherche la nouvelle dès qu'on y revient.
  onRegisteredSW: (_url, sw) => {
    if (sw) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine) sw.update().catch(() => {}); });
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
