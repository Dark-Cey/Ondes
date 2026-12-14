import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Film,
  Heart,
  Leaf,
  Link2,
  Plus,
  QrCode,
  Send,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import type { Contact, ShortItem } from '../types/messaging';
import { dataUrlToBlob } from '../utils/fileHelpers';

interface ShortsViewProps {
  shorts: ShortItem[];
  contacts: Contact[];
  myCode?: string;
  isOnline: boolean;
  ecoMode?: boolean;
  onAddTikTokUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onAddLocalVideo: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onDeleteShort: (id: string) => void;
  onShareShortAsQR: (item: ShortItem) => void;
  onSendShortToContact: (item: ShortItem, contactId: string) => void;
  onReactShort?: (item: ShortItem, reaction: string) => Promise<void> | void;
}

const SHORT_REACTIONS = ['🔥', '😂', '👏', '😮'];

export const ShortsView: React.FC<ShortsViewProps> = ({
  shorts,
  contacts,
  myCode = '',
  isOnline,
  ecoMode = false,
  onAddTikTokUrl,
  onAddLocalVideo,
  onDeleteShort,
  onShareShortAsQR,
  onSendShortToContact,
  onReactShort,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [urlInput, setUrlInput] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [localBlobUrl, setLocalBlobUrl] = useState('');
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [ecoVideoLoaded, setEcoVideoLoaded] = useState(false);

  const safeIndex = Math.min(currentIndex, Math.max(0, shorts.length - 1));
  const current = shorts[safeIndex] ?? null;

  useEffect(() => {
    setShowContactPicker(false);
    setEcoVideoLoaded(false);
    if (!current || current.source !== 'local' || !current.localDataUrl) {
      setLocalBlobUrl('');
      return;
    }
    try {
      const blob = dataUrlToBlob(current.localDataUrl);
      const url = URL.createObjectURL(blob);
      setLocalBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setLocalBlobUrl(current.localDataUrl);
      return undefined;
    }
  }, [current?.id, current?.source, current?.localDataUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowDown' && safeIndex < shorts.length - 1) {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(shorts.length - 1, i + 1));
      } else if (e.key === 'ArrowUp' && safeIndex > 0) {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [safeIndex, shorts.length]);

  const handleSubmitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || loadingUrl) return;
    setErrorMsg('');
    setLoadingUrl(true);
    const res = await onAddTikTokUrl(urlInput.trim());
    setLoadingUrl(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible de charger cette vidéo TikTok.');
    } else {
      setUrlInput('');
      setShowAddForm(false);
      setCurrentIndex(0);
    }
  };

  const handleLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    const res = await onAddLocalVideo(file);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible d’importer cette vidéo.');
    } else {
      setShowAddForm(false);
      setCurrentIndex(0);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Header toolbar */}
      <div className="shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-3">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
              Shorts TikTok
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Vidéos TikTok intégrées en ligne · Vidéos locales lisibles hors ligne
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
              <Upload className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span className="hidden sm:inline">Vidéo locale</span>
              <span className="sm:hidden">Locale</span>
              <input
                type="file"
                accept="video/*"
                onChange={handleLocalFile}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setErrorMsg('');
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter TikTok</span>
            </button>
          </div>
        </div>

        {/* Add TikTok Link Drawer */}
        {showAddForm && (
          <form
            onSubmit={handleSubmitUrl}
            className="mx-auto mt-3 max-w-4xl rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2"
          >
            <label
              htmlFor="tiktok-url-input"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <Link2 className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              Collez un lien TikTok (tiktok.com ou vm.tiktok.com)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="tiktok-url-input"
                type="url"
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.tiktok.com/@.../video/..."
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!isOnline || loadingUrl || !urlInput.trim()}
                className="min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {loadingUrl ? 'Chargement...' : 'Charger le Short'}
              </button>
            </div>
            {!isOnline && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Connexion internet requise pour importer un nouveau lien TikTok. Vous pouvez toutefois importer une vidéo locale hors ligne.
              </p>
            )}
          </form>
        )}

        {errorMsg && (
          <div className="mx-auto mt-2.5 flex max-w-4xl items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Main Vertical Shorts Stage */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 pb-20 lg:pb-6">
        {!current ? (
          <div className="mx-auto my-8 max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-xs">
            <Film className="mx-auto h-9 w-9 text-teal-700 dark:text-teal-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
              Aucun Short pour le moment
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Collez un lien TikTok ci-dessus pour regarder la vidéo directement dans Ondes, ou importez une vidéo locale pour la visionner hors ligne.
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Plus className="h-4 w-4" />
              Ajouter une vidéo TikTok
            </button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-4xl flex-col lg:flex-row items-center justify-center gap-5">
            {/* 9:16 Vertical Player Frame */}
            <div className="relative w-full max-w-[360px] aspect-[9/16] max-h-[66dvh] sm:max-h-[72dvh] overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-lg">
              {current.source === 'tiktok' &&
              current.videoId &&
              /^\d+$/.test(current.videoId) ? (
                isOnline ? (
                  ecoMode && !ecoVideoLoaded ? (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center text-white">
                      <Leaf className="h-8 w-8 text-emerald-400" />
                      <p className="mt-3 text-sm font-semibold">
                        Mode Ultra-Éco actif
                      </p>
                      <p className="mt-1 text-xs text-slate-300">
                        Les vidéos TikTok sont mises en pause automatiquement pour préserver vos Mo.
                      </p>
                      <button
                        type="button"
                        onClick={() => setEcoVideoLoaded(true)}
                        className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 transition-colors"
                      >
                        <Film className="h-4 w-4" />
                        <span>Charger la vidéo</span>
                      </button>
                    </div>
                  ) : (
                    <iframe
                      key={current.videoId}
                      src={`https://www.tiktok.com/player/v1/${encodeURIComponent(current.videoId)}?embed_from=oembed&music_info=1&description=1&controls=1`}
                      title={current.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  )
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-white">
                    {current.thumbnailUrl &&
                      /^https:\/\//i.test(current.thumbnailUrl) && (
                        <img
                          src={current.thumbnailUrl}
                          alt={current.title}
                          referrerPolicy="no-referrer"
                          className="mb-4 max-h-48 rounded-xl object-cover opacity-75"
                        />
                      )}
                    <WifiOff className="h-7 w-7 text-amber-400" />
                    <p className="mt-3 text-sm font-semibold">
                      Vidéo TikTok hors ligne
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      Reconnectez-vous à internet pour lire cette vidéo TikTok. Les vidéos locales restent lisibles sans réseau.
                    </p>
                  </div>
                )
              ) : (
                <video
                  key={localBlobUrl || current.id}
                  controls
                  playsInline
                  loop
                  src={localBlobUrl}
                  className="h-full w-full object-contain bg-black"
                />
              )}
            </div>

            {/* Side Info & Controls */}
            <div className="w-full max-w-[360px] lg:w-72 space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    {current.source === 'tiktok' ? 'TikTok' : 'Vidéo locale'} ·{' '}
                    {current.authorName}
                  </span>
                  <span>
                    {safeIndex + 1} / {shorts.length}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-3">
                  {current.title}
                </p>

                {/* Prev / Next Navigation */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={safeIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronUp className="h-4 w-4" />
                    <span>Précédent</span>
                  </button>
                  <button
                    type="button"
                    disabled={safeIndex >= shorts.length - 1}
                    onClick={() =>
                      setCurrentIndex((i) => Math.min(shorts.length - 1, i + 1))
                    }
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                  >
                    <ChevronDown className="h-4 w-4" />
                    <span>Suivant</span>
                  </button>
                </div>

                {/* Like & Quick Reactions */}
                {onReactShort && (() => {
                  const myUpper = myCode.trim().toUpperCase();
                  const likes = current.likes ?? [];
                  const isLiked = myUpper
                    ? likes.some((c) => c.toUpperCase() === myUpper)
                    : false;
                  return (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onReactShort(current, 'like')}
                          aria-pressed={isLiked}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                            isLiked
                              ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              isLiked ? 'fill-rose-500 text-rose-500' : ''
                            }`}
                          />
                          <span className="tabular-nums">
                            {likes.length > 0 ? likes.length : 'J’aime'}
                          </span>
                        </button>

                        {SHORT_REACTIONS.map((emoji) => {
                          const list = current.reactions?.[emoji] ?? [];
                          const active = myUpper
                            ? list.some((c) => c.toUpperCase() === myUpper)
                            : false;
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => onReactShort(current, emoji)}
                              aria-pressed={active}
                              className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs transition-all active:scale-95 ${
                                active
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 font-semibold'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span>{emoji}</span>
                              {list.length > 0 && (
                                <span className="tabular-nums text-[11px]">
                                  {list.length}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Actions: Share to contact, QR, Delete */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  {contacts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowContactPicker((v) => !v)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Partager</span>
                    </button>
                  )}

                  {current.source === 'tiktok' && current.videoId && (
                    <button
                      type="button"
                      onClick={() => onShareShortAsQR(current)}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                      <span>En QR</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onDeleteShort(current.id);
                      if (safeIndex >= shorts.length - 1 && safeIndex > 0) {
                        setCurrentIndex(safeIndex - 1);
                      }
                    }}
                    aria-label="Supprimer ce Short"
                    className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {showContactPicker && contacts.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Envoyer ce Short dans une discussion :
                    </p>
                    <div className="max-h-36 overflow-y-auto space-y-1">
                      {contacts.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onSendShortToContact(current, c.id);
                            setShowContactPicker(false);
                          }}
                          className="flex w-full min-h-[38px] items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span className="truncate">{c.name}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {c.code}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
