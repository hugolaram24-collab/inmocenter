/** Botón «Instalar la app» (Android/Chrome) e instrucciones para iPhone. */
import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: PromptEvent | null = null;
const EVT = 'inmocenter-install';

export function initInstall() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as PromptEvent;
    window.dispatchEvent(new Event(EVT));
  });
  window.addEventListener('appinstalled', () => { deferred = null; window.dispatchEvent(new Event(EVT)); });
}

const standalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function InstallButton({ className = 'portal-link' }: { className?: string }) {
  const [, force] = useState(0);
  const [iosHelp, setIosHelp] = useState(false);
  useEffect(() => {
    const f = () => force(n => n + 1);
    window.addEventListener(EVT, f);
    return () => window.removeEventListener(EVT, f);
  }, []);
  if (standalone()) return null;
  if (!deferred && !isIos()) return null;
  return (
    <>
      <button type="button" className={className} onClick={async () => {
        if (deferred) { await deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; force(n => n + 1); }
        else setIosHelp(true);
      }}>
        <Smartphone size={16} /> Instalar la app
      </button>
      {iosHelp && (
        <div className="install-ios" role="dialog" aria-label="Instalar en iPhone">
          <button className="install-close" aria-label="Cerrar" onClick={() => setIosHelp(false)}><X size={18} /></button>
          <b>Instalar Inmocenter en el iPhone</b>
          <ol>
            <li>Abre esta web en <b>Safari</b>.</li>
            <li>Pulsa el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li>
            <li>Elige <b>«Añadir a pantalla de inicio»</b> y pulsa <b>Añadir</b>.</li>
          </ol>
        </div>
      )}
    </>
  );
}
