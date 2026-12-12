import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  Brush,
  EyeOff,
  Film,
  Flame,
  Image as ImageIcon,
  Paperclip,
  QrCode,
  X,
} from 'lucide-react';

interface ComposerToolsPopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  composerMode: 'normal' | 'secret' | 'ephemeral';
  canSendQr: boolean;
  onImagePick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onVideoPick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFilePick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenPoll: () => void;
  onOpenSketch: () => void;
  onToggleMode: (mode: 'secret' | 'ephemeral') => void;
  onSendQr: () => void;
  onClose: () => void;
}

export const ComposerToolsPopover: React.FC<ComposerToolsPopoverProps> = ({
  anchorRef,
  composerMode,
  canSendQr,
  onImagePick,
  onVideoPick,
  onFilePick,
  onOpenPoll,
  onOpenSketch,
  onToggleMode,
  onSendQr,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anchorRef, onClose]);

  const tileBaseClass =
    'min-h-[48px] flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors';

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Options du message"
      className="absolute bottom-full left-0 right-0 sm:right-auto sm:w-[336px] mb-2 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/15 dark:shadow-black/50 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          Joindre &amp; options
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer les options"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>

      <div className="p-2.5 grid grid-cols-2 gap-2">
        <label
          className={`${tileBaseClass} cursor-pointer border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
            <ImageIcon className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Photo / Vidéo</span>
          <input
            type="file"
            accept="image/*,video/*"
            onChange={(e) => {
              onClose();
              onImagePick(e);
            }}
            className="hidden"
          />
        </label>

        <label
          className={`${tileBaseClass} cursor-pointer border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
            <Paperclip className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Fichier</span>
          <input
            type="file"
            onChange={(e) => {
              onClose();
              onFilePick(e);
            }}
            className="hidden"
          />
        </label>

        <label
          className={`${tileBaseClass} cursor-pointer border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
            <Film className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Vidéo</span>
          <input
            type="file"
            accept="video/*"
            onChange={(e) => {
              onClose();
              onVideoPick(e);
            }}
            className="hidden"
          />
        </label>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPoll();
          }}
          className={`${tileBaseClass} border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
            <BarChart3 className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Sondage</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSketch();
          }}
          className={`${tileBaseClass} border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
            <Brush className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Croquis</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleMode('secret');
            onClose();
          }}
          className={`${tileBaseClass} ${
            composerMode === 'secret'
              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            <EyeOff className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Secret</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleMode('ephemeral');
            onClose();
          }}
          className={`${tileBaseClass} ${
            composerMode === 'ephemeral'
              ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
            <Flame className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">Éphémère 30s</span>
        </button>

        <button
          type="button"
          disabled={!canSendQr}
          onClick={() => {
            onClose();
            onSendQr();
          }}
          className={`${tileBaseClass} border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
            <QrCode className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <span className="truncate">En QR</span>
        </button>
      </div>
    </div>
  );
};
