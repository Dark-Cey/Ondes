import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  MonitorDown,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall, type DeviceOSKind } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'prominent';
  className?: string;
}

function getOSLabel(os: DeviceOSKind): string {
  switch (os) {
    case 'ios':
      return 'iPhone / iPad (iOS)';
    case 'android':
      return 'Android';
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return 'cet appareil';
  }
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, isInstalled, deviceOS, isInIframe, install } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const buttonNode =
    variant === 'prominent' ? (
      <button
        type="button"
        onClick={handleClick}
        className={`flex w-full min-h-[52px] items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-teal-900/15 hover:bg-teal-800 active:scale-[0.99] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${className}`}
      >
        <Download className="h-5 w-5 shrink-0" />
        <span>Installer l’app Ondes</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>Installer l’app</span>
      </button>
    );

  return (
    <>
      {buttonNode}

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Installer Ondes"
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {deviceOS === 'ios' || deviceOS === 'android' ? (
                  <Smartphone className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
                ) : (
                  <MonitorDown className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
                )}
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Installer Ondes sur {getOSLabel(deviceOS)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Fermer"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="mt-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 p-3 text-xs text-teal-900 dark:text-teal-200 space-y-2">
                <p>
                  L’application est ouverte dans un aperçu intégré. Ouvrez-la dans votre navigateur principal pour lancer l’installation directe :
                </p>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir dans le navigateur pour installer
                </a>
              </div>
            )}

            {deviceOS === 'ios' ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">1.</span>
                  <span>
                    Touchez le bouton <Share className="inline h-4 w-4 align-text-bottom" />{' '}
                    <strong>Partager</strong> dans la barre de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">2.</span>
                  <span>
                    Faites défiler vers le bas puis touchez{' '}
                    <strong>Sur l’écran d’accueil</strong> puis <strong>Ajouter</strong>.
                  </span>
                </li>
              </ol>
            ) : deviceOS === 'android' ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">1.</span>
                  <span>
                    Touchez le menu <MoreVertical className="inline h-4 w-4 align-text-bottom" />{' '}
                    en haut à droite de votre navigateur (Chrome, Edge, Samsung Internet…).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">2.</span>
                  <span>
                    Touchez <strong>Installer l’application</strong> ou{' '}
                    <strong>Ajouter à l’écran d’accueil</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">1.</span>
                  <span>
                    Dans la barre d’adresse de Chrome, Edge ou Safari, cliquez sur l’icône{' '}
                    <strong>Installer Ondes</strong> (ou menu du navigateur →{' '}
                    <strong>Installer l’application</strong> / <strong>Ajouter au Dock</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">2.</span>
                  <span>
                    Ondes s’ouvrira comme une véritable application autonome et fonctionnera même hors ligne.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
