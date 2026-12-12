import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy } from 'lucide-react';

interface QRCodeViewProps {
  value: string;
  label?: string;
  size?: number;
}

export const QRCodeView: React.FC<QRCodeViewProps> = ({
  value,
  label,
  size = 240,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError('');
        }
      })
      .catch(() => {
        if (active) {
          setError(
            'Ce contenu est trop volumineux pour un seul QR code. Utilisez le code texte ci-dessous.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      {dataUrl && !error ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-4 shadow-sm">
          <img
            src={dataUrl}
            alt={label ?? 'QR Code Ondes'}
            referrerPolicy="no-referrer"
            className="h-56 w-56 sm:h-60 sm:w-60 object-contain"
          />
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-800 dark:text-amber-200">
          {error || 'Génération du QR code...'}
        </div>
      )}

      <div className="w-full">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Capsule texte compacte
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copié
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copier le code
              </>
            )}
          </button>
        </div>
        <div className="max-h-20 overflow-y-auto break-all rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 select-all">
          {value}
        </div>
      </div>
    </div>
  );
};
