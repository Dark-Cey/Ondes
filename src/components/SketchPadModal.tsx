import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, Moon, RotateCcw, Sun, X } from 'lucide-react';

interface SketchPadModalProps {
  onAttachSketch: (dataUrl: string, size: number) => void;
  onClose: () => void;
}

const INK_COLORS = [
  { id: 'slate', hex: '#0F172A', darkDefaultHex: '#F8FAFC', label: 'Encre' },
  { id: 'teal', hex: '#0F766E', darkDefaultHex: '#2DD4BF', label: 'Sarcelle' },
  { id: 'rose', hex: '#E11D48', darkDefaultHex: '#FB7185', label: 'Corail' },
  { id: 'amber', hex: '#D97706', darkDefaultHex: '#FBBF24', label: 'Ambre' },
  { id: 'indigo', hex: '#4338CA', darkDefaultHex: '#818CF8', label: 'Indigo' },
];

const STROKE_WIDTHS = [3, 6, 11];

export const SketchPadModal: React.FC<SketchPadModalProps> = ({
  onAttachSketch,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const [darkPaper, setDarkPaper] = useState(false);
  const [selectedColorIdx, setSelectedColorIdx] = useState(1);
  const [strokeWidth, setStrokeWidth] = useState(6);
  const [hasInk, setHasInk] = useState(false);

  const fillBackground = (ctx: CanvasRenderingContext2D, dark: boolean) => {
    ctx.fillStyle = dark ? '#0F172A' : '#FFFFFF';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    fillBackground(ctx, darkPaper);
    historyRef.current = [];
    setHasInk(false);
  }, [darkPaper]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const activeHex = darkPaper
    ? INK_COLORS[selectedColorIdx].darkDefaultHex
    : INK_COLORS[selectedColorIdx].hex;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    historyRef.current.push(
      ctx.getImageData(0, 0, canvas.width, canvas.height)
    );
    if (historyRef.current.length > 25) {
      historyRef.current.shift();
    }

    const pt = getCanvasPoint(e);
    drawingRef.current = true;
    lastPtRef.current = pt;

    ctx.fillStyle = activeHex;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, strokeWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const prev = lastPtRef.current;
    if (!canvas || !ctx || !prev) return;

    const next = getCanvasPoint(e);
    ctx.strokeStyle = activeHex;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();

    lastPtRef.current = next;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const prev = historyRef.current.pop();
    if (prev) {
      ctx.putImageData(prev, 0, 0);
      setHasInk(historyRef.current.length > 0);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    historyRef.current = [];
    fillBackground(ctx, darkPaper);
    setHasInk(false);
  };

  const handleSend = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    const dataUrl = canvas.toDataURL('image/png');
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    onAttachSketch(dataUrl, approxBytes);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 pb-safe shadow-2xl"
      >
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dessin express
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Croquis tactile envoyé instantanément en image, même hors ligne
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Canvas surface */}
        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 shadow-inner">
          <canvas
            ref={canvasRef}
            width={680}
            height={420}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block w-full aspect-[680/420] touch-none cursor-crosshair select-none"
          />
        </div>

        {/* Controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {INK_COLORS.map((c, idx) => {
              const colorVal = darkPaper ? c.darkDefaultHex : c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  onClick={() => setSelectedColorIdx(idx)}
                  style={{ backgroundColor: colorVal }}
                  className={`h-7 w-7 rounded-full border border-slate-300 dark:border-slate-600 transition-transform ${
                    selectedColorIdx === idx
                      ? 'ring-2 ring-teal-600 ring-offset-2 dark:ring-offset-slate-900 scale-110'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {STROKE_WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                aria-label={`Épaisseur ${w}`}
                onClick={() => setStrokeWidth(w)}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                  strokeWidth === w
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span
                  style={{ width: w + 3, height: w + 3 }}
                  className="rounded-full bg-current"
                />
              </button>
            ))}

            <button
              type="button"
              onClick={() => setDarkPaper((d) => !d)}
              title={darkPaper ? 'Fond papier clair' : 'Fond ardoise nuit'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkPaper ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!hasInk}
              title="Annuler le dernier trait"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleClear}
              title="Tout effacer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30"
            >
              <Eraser className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!hasInk}
            onClick={handleSend}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            Joindre le dessin
          </button>
        </div>
      </div>
    </div>
  );
};
