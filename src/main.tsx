import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { handleAuthRedirect } from './backend';
import '@fontsource-variable/inter';
import './style.css';
import { initInstall } from './install';

initInstall();
// App instalable (solo en la web publicada, no mientras se programa)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined));
}

// Si venimos de un enlace de correo de Supabase (confirmar cuenta o recuperar
// contraseña), guardamos la sesión y vamos a la pantalla adecuada antes de
// arrancar React, porque el HashRouter no entiende "#access_token=...".
handleAuthRedirect()
  .catch(() => null)
  .then(route => {
    if (route) window.history.replaceState(null, '', window.location.pathname + '#' + route);
    createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <HashRouter>
          <App />
        </HashRouter>
      </React.StrictMode>
    );
  });
