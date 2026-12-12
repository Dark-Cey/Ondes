import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, FileUp, ClipboardPaste, X, AlertCircle } from 'lucide-react';
import { decodeCapsule, type DecodedCapsule } from '../utils/capsule';

interface QRScannerModalProps {
  onDecoded: (capsule: DecodedCapsule) => void;
  onClose: () => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  onDecoded,
  onClose,
}) => {
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualText, setManualText] = useState('');
  const [parseError, setParseError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (mode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError('');

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "La caméra n'est pas disponible sur cet appareil ou ce navigateur. Utilisez l'onglet Code / Image."
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data) {
                try {
                  const decoded = decodeCapsule(code.data);
                  stopCamera();
                  onDecoded(decoded);
                  return;
                } catch {
                  setParseError(
                    'QR code détecté, mais ce n’est pas une capsule Ondes valide.'
                  );
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setCameraError(
            "Accès caméra refusé ou indisponible. Vous pouvez importer une image QR ou coller un code Ondes."
          );
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [mode, onDecoded]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError('');
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(data.data, data.width, data.height);
        URL.revokeObjectURL(objectUrl);
        if (code?.data) {
          try {
            const decoded = decodeCapsule(code.data);
            onDecoded(decoded);
          } catch (err) {
            setParseError(
              err instanceof Error ? err.message : 'Capsule QR invalide.'
            );
          }
        } else {
          setParseError('Aucun QR code lisible détecté dans cette image.');
        }
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setParseError("Impossible de charger l'image sélectionnée.");
    };
    img.src = objectUrl;
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setParseError('');
    try {
      const decoded = decodeCapsule(manualText);
      onDecoded(decoded);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Code Ondes invalide.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Recevoir sans internet
          </h2>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setMode('camera')}
            className={`min-h-[40px] flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'camera'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Camera className="h-4 w-4" />
            Scanner par caméra
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`min-h-[40px] flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'manual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardPaste className="h-4 w-4" />
            Image ou code
          </button>
        </div>

        {mode === 'camera' ? (
          <div className="mt-4">
            {cameraError ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-800 dark:text-amber-200">
                <p>{cameraError}</p>
                <button
                  type="button"
                  onClick={() => setMode('manual')}
                  className="mt-3 min-h-[40px] rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900"
                >
                  Importer une image ou coller un code
                </button>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-square">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-teal-400/80" />
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-teal-600 dark:hover:border-teal-500 transition-colors">
              <FileUp className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>Charger une photo / capture d’un QR code</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>

            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="ondes-manual-code"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Ou collez une capsule texte (ONDES1:…, ONDESC1:…, ONDESST1:…, ONDESH1:…, ONDESYNC1:…)
                </label>
                <textarea
                  id="ondes-manual-code"
                  rows={3}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="ONDES1:eyJ2IjoxLC..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualText.trim()}
                className="w-full min-h-[44px] rounded-xl bg-teal-700 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors"
              >
                Décoder la capsule
              </button>
            </form>
          </div>
        )}

        {parseError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}
      </div>
    </div>
  );
};
