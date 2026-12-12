import React, { useState } from 'react';
import { Clock, Film, Image as ImageIcon, QrCode, Send, X } from 'lucide-react';
import type { StatusBgTone } from '../types/messaging';
import {
  MAX_STATUS_VIDEO_BYTES,
  compressImageToDataUrl,
  inferVideoMime,
} from '../utils/fileHelpers';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { VoiceRecorderButton } from './VoiceRecorderButton';

interface CreateStatusModalProps {
  isOnline: boolean;
  onPublish: (data: {
    text: string;
    bgTone: StatusBgTone;
    mediaType?: 'image' | 'audio' | 'video';
    mediaData?: string;
    mediaMime?: string;
    shareAsQR?: boolean;
  }) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

const TONES: Array<{ id: StatusBgTone; label: string; previewClass: string }> = [
  { id: 'teal', label: 'Sarcelle', previewClass: 'from-teal-700 to-teal-900' },
  { id: 'slate', label: 'Ardoise', previewClass: 'from-slate-800 to-slate-950' },
  { id: 'indigo', label: 'Indigo', previewClass: 'from-indigo-700 to-slate-900' },
  { id: 'amber', label: 'Ambre', previewClass: 'from-amber-700 to-orange-900' },
  { id: 'rose', label: 'Corail', previewClass: 'from-rose-700 to-slate-900' },
];

export const CreateStatusModal: React.FC<CreateStatusModalProps> = ({
  isOnline,
  onPublish,
  onError,
  onClose,
}) => {
  const [text, setText] = useState('');
  const [bgTone, setBgTone] = useState<StatusBgTone>('teal');
  const [media, setMedia] = useState<{
    type: 'image' | 'audio' | 'video';
    data: string;
    mime?: string;
  } | null>(null);

  const selectedToneClass =
    TONES.find((t) => t.id === bgTone)?.previewClass ?? TONES[0].previewClass;

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setMedia({ type: 'image', data: compressed, mime: 'image/jpeg' });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erreur lors de l'import de l'image.");
    }
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_STATUS_VIDEO_BYTES) {
      onError('Vidéo trop volumineuse pour un statut (maximum 10 Mo).');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Lecture de la vidéo impossible.'));
          }
        };
        reader.onerror = () => reject(new Error('Erreur lors de la lecture de la vidéo.'));
        reader.readAsDataURL(file);
      });
      const mime = inferVideoMime(file.name, file.type);
      setMedia({ type: 'video', data: dataUrl, mime });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erreur lors de l'import de la vidéo.");
    }
  };

  const canSubmit = Boolean(text.trim() || media);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Nouveau statut (24 heures)
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Clock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>Disparaît automatiquement après 24h</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Aperçu du statut */}
        <div
          className={`mt-4 relative overflow-hidden rounded-2xl bg-gradient-to-br ${selectedToneClass} p-5 text-white min-h-[160px] flex flex-col justify-center items-center text-center`}
        >
          {media?.type === 'image' && (
            <img
              src={media.data}
              alt="Aperçu statut"
              referrerPolicy="no-referrer"
              className="mb-3 max-h-44 w-full rounded-xl object-cover"
            />
          )}
          {media?.type === 'video' && (
            <video
              controls
              playsInline
              src={media.data}
              className="mb-3 max-h-44 w-full rounded-xl bg-black"
            />
          )}
          {media?.type === 'audio' && (
            <div className="mb-3 w-full">
              <AudioMessagePlayer
                dataUrl={media.data}
                fileName="statut-vocal.wav"
                mimeType={media.mime}
                variant="dark"
                showHeader={false}
              />
            </div>
          )}
          <textarea
            rows={media?.type === 'image' || media?.type === 'video' ? 2 : 3}
            maxLength={320}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              media?.type === 'image'
                ? 'Ajouter une légende à votre photo (optionnel)…'
                : media?.type === 'video'
                ? 'Ajouter une légende à votre vidéo (optionnel)…'
                : 'Partagez une nouvelle ou une note valable 24h…'
            }
            className="w-full resize-none bg-transparent text-center text-sm font-medium text-white placeholder:text-white/70 focus:outline-none"
          />
          {media && (
            <button
              type="button"
              onClick={() => setMedia(null)}
              className="mt-2 inline-flex items-center gap-1 rounded-lg bg-black/35 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-black/50"
            >
              <X className="h-3 w-3" />
              Retirer le média
            </button>
          )}
        </div>

        {/* Palette & Média */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-label={`Couleur ${t.label}`}
                onClick={() => setBgTone(t.id)}
                className={`h-8 w-8 rounded-full bg-gradient-to-br ${t.previewClass} transition-transform ${
                  bgTone === t.id
                    ? 'ring-2 ring-teal-600 ring-offset-2 dark:ring-offset-slate-900 scale-110'
                    : 'opacity-80 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              title="Publier une photo en statut 24h"
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                media?.type === 'image'
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ImageIcon className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{media?.type === 'image' ? 'Changer photo' : 'Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
            </label>
            <label
              title="Publier une vidéo en statut 24h (max 10 Mo)"
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                media?.type === 'video'
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Film className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{media?.type === 'video' ? 'Changer vidéo' : 'Vidéo'}</span>
              <input
                type="file"
                accept="video/*"
                onChange={handleVideoPick}
                className="hidden"
              />
            </label>
            <VoiceRecorderButton
              onRecorded={(res) =>
                setMedia({ type: 'audio', data: res.dataUrl, mime: res.mimeType })
              }
              onError={onError}
            />
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2">
          {!media && (
            <button
              type="button"
              disabled={!text.trim()}
              onClick={() =>
                onPublish({
                  text: text.trim(),
                  bgTone,
                  shareAsQR: true,
                })
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>En QR</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() =>
              onPublish({
                text: text.trim(),
                bgTone,
                mediaType: media?.type,
                mediaData: media?.data,
                mediaMime: media?.mime,
              })
            }
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors"
          >
            <Send className="h-4 w-4" />
            <span>
              {isOnline ? 'Publier le statut (24h)' : 'Publier hors ligne (24h)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
