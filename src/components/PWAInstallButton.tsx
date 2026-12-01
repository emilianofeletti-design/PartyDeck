import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className="flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-stone-950 hover:bg-amber-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isIOS ? 'Installa su iOS' : 'Installa App PWA'}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#1a251f] border border-stone-700/80 p-6 shadow-2xl text-stone-100">
            <div className="flex items-center justify-between pb-3 border-b border-stone-800">
              <h3 className="text-lg font-display font-semibold text-amber-300">
                Installa Tavolo Sociale sul Dispositivo
              </h3>
              <button
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
                aria-label="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-3 text-sm text-stone-300 leading-relaxed">
                <p>Per installare la Web App su iPhone o iPad:</p>
                <ol className="list-decimal list-inside space-y-2 text-stone-200">
                  <li>Tocca il pulsante <strong>Condividi</strong> nella barra di Safari.</li>
                  <li>Scorri il menu e seleziona <strong>Aggiungi alla schermata Home</strong>.</li>
                  <li>Conferma toccando <strong>Aggiungi</strong> in alto a destra.</li>
                </ol>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-stone-300 leading-relaxed">
                <p>
                  Questa applicazione è configurata con Service Worker offline e Web App Manifest completi per l&apos;installazione nativa.
                </p>
                <ol className="list-decimal list-inside space-y-2 text-stone-200">
                  <li>Apri l&apos;URL dell&apos;app (o il tuo link GitHub Pages) in una scheda dedicata di Chrome, Edge o Android.</li>
                  <li>Clicca sull&apos;icona <strong>Installa</strong> nella barra degli indirizzi oppure apri il menu del browser e scegli <strong>Installa applicazione</strong>.</li>
                </ol>
              </div>
            )}

            <button
              onClick={() => setShowGuideModal(false)}
              className="mt-6 w-full rounded-lg bg-amber-600 py-2.5 text-xs font-semibold text-stone-950 hover:bg-amber-500 transition-colors cursor-pointer"
            >
              Ho Capito
            </button>
          </div>
        </div>
      )}
    </>
  );
};
