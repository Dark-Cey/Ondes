import React from 'react';
import { Lock, QrCode, X } from 'lucide-react';
import { QRCodeView } from './QRCodeView';

interface QRDisplayModalProps {
  title: string;
  subtitle: string;
  capsuleString: string;
  encrypted?: boolean;
  onClose: () => void;
}

export const QRDisplayModal: React.FC<QRDisplayModalProps> = ({
  title,
  subtitle,
  capsuleString,
  encrypted,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {title}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>{subtitle}</span>
              {encrypted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400">
                    <Lock className="h-3 w-3" />
                    Chiffré AES-256
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5">
          <QRCodeView value={capsuleString} label={title} />
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Présentez ce QR code devant la caméra du destinataire pour transmettre le contenu directement, sans Wi-Fi ni réseau mobile.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
        >
          Fermer
        </button>
      </div>
    </div>
  );
};
