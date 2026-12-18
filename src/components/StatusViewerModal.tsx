import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock, ExternalLink, Eye, Heart, QrCode, Send, Trash2, X } from 'lucide-react';
import type { Contact, StatusBgTone, StatusItem } from '../types/messaging';
import { dataUrlToBlob } from '../utils/fileHelpers';
import { extractSafeLinks, renderTextWithLinks } from '../utils/linkHelpers';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { VerifiedBadge } from './VerifiedBadge';

interface StatusViewerModalProps {
  statuses: StatusItem[];
  myCode: string;
  contacts?: Contact[];
  onToggleLike: (status: StatusItem) => void;
  onViewStatus?: (status: StatusItem) => void;
  onReplyStatus?: (status: StatusItem, text: string) => Promise<void> | void;
  onOpenChatWithAuthor?: (authorCode: string) => void;
  onDeleteStatus: (id: string) => void;
  onShareAsQR: (status: StatusItem) => void;
  onClose: () => void;
}

const BG_MAP: Record<StatusBgTone, string> = {
  teal: 'from-teal-700 to-teal-950',
  slate: 'from-slate-800 to-slate-950',
  indigo: 'from-indigo-700 to-slate-950',
  amber: 'from-amber-700 to-orange-950',
  rose: 'from-rose-700 to-slate-950',
};

function formatRemaining(expiresAt: number): string {
  const diffMs = Math.max(0, expiresAt - Date.now());
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) return `Expire dans ${hours} h ${mins} min`;
  return `Expire dans ${mins} min`;
}

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  statuses,
  myCode,
  contacts = [],
  onToggleLike,
  onViewStatus,
  onReplyStatus,
  onOpenChatWithAuthor,
  onDeleteStatus,
  onShareAsQR,
  onClose,
}) => {
  const [index, setIndex] = useState(0);
  const [mediaBlobUrl, setMediaBlobUrl] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const [showViewersList, setShowViewersList] = useState(false);
  const recordedViewsRef = useRef<Set<string>>(new Set());

  const safeIndex = Math.min(index, Math.max(0, statuses.length - 1));
  const current = statuses[safeIndex];

  useEffect(() => {
    setReplyText('');
    setReplySent(false);
    setSendingReply(false);
    setShowViewersList(false);
  }, [current?.id]);

  useEffect(() => {
    if (!current?.id || !onViewStatus) return;
    const isAuthor = current.authorCode.toUpperCase() === myCode.toUpperCase();
    if (isAuthor) return;
    if (recordedViewsRef.current.has(current.id)) return;
    recordedViewsRef.current.add(current.id);
    onViewStatus(current);
  }, [current, myCode, onViewStatus]);

  useEffect(() => {
    if (!current?.mediaData) {
      setMediaBlobUrl('');
      return;
    }
    try {
      const blob = dataUrlToBlob(current.mediaData, current.mediaMime);
      const url = URL.createObjectURL(blob);
      setMediaBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    } catch {
      setMediaBlobUrl(current.mediaData);
      return undefined;
    }
  }, [current?.id, current?.mediaData, current?.mediaMime]);

  if (!current) {
    return null;
  }

  const myUpper = myCode.toUpperCase();
  const isOwn = current.authorCode.toUpperCase() === myUpper;
  const likes = current.likes ?? [];
  const isLiked = likes.some((c) => c.toUpperCase() === myUpper);
  const likeCount = likes.length;

  const likerLabels = likes.map((code) => {
    const upper = code.toUpperCase();
    if (upper === myUpper) return 'Moi';
    const matched = contacts.find((c) => c.code.toUpperCase() === upper);
    return matched?.name ?? upper;
  });

  const timeStr = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(current.createdAt));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className={`relative flex h-dvh sm:h-auto sm:min-h-[540px] sm:max-h-[88dvh] w-full max-w-md flex-col justify-between overflow-hidden sm:rounded-3xl bg-gradient-to-br ${
          BG_MAP[current.bgTone] ?? BG_MAP.teal
        } text-white shadow-2xl p-5 pb-safe`}
      >
        {/* Segments de progression */}
        <div>
          <div className="flex gap-1.5 mb-4">
            {statuses.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Statut ${idx + 1}`}
                onClick={() => setIndex(idx)}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  idx <= safeIndex ? 'bg-white' : 'bg-white/30'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-semibold">
                  {isOwn ? 'Mon statut' : current.authorName}
                </p>
                {current.authorPremium && <VerifiedBadge size="xs" />}
              </div>
              <p className="flex items-center gap-1.5 text-[11px] text-white/80 tabular-nums">
                <span>{timeStr}</span>
                <span aria-hidden="true">·</span>
                <Clock className="h-3 w-3" />
                <span>{formatRemaining(current.expiresAt)}</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!current.mediaData && (
                <button
                  type="button"
                  onClick={() => onShareAsQR(current)}
                  aria-label="Partager ce statut en QR"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
                >
                  <QrCode className="h-4 w-4" />
                </button>
              )}
              {isOwn && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteStatus(current.id);
                    if (statuses.length <= 1) {
                      onClose();
                    } else if (safeIndex >= statuses.length - 1) {
                      setIndex(Math.max(0, safeIndex - 1));
                    }
                  }}
                  aria-label="Supprimer ce statut"
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-rose-600/80"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Contenu du statut */}
        <div className="flex-1 min-h-0 overflow-y-auto py-4 flex flex-col items-center justify-center text-center space-y-4">
          {current.mediaType === 'image' && current.mediaData && (
            <img
              src={mediaBlobUrl || current.mediaData}
              alt={current.text || 'Statut photo'}
              referrerPolicy="no-referrer"
              className="max-h-[42dvh] w-full rounded-2xl object-contain bg-black/20"
            />
          )}
          {current.mediaType === 'video' && current.mediaData && (
            <video
              controls
              playsInline
              autoPlay
              src={mediaBlobUrl || current.mediaData}
              className="max-h-[42dvh] w-full rounded-2xl bg-black"
            />
          )}
          {current.mediaType === 'audio' && current.mediaData && (
            <div className="w-full max-w-sm">
              <AudioMessagePlayer
                dataUrl={current.mediaData}
                fileName="statut-vocal.wav"
                mimeType={current.mediaMime}
                variant="dark"
                showHeader={false}
              />
            </div>
          )}
          {current.text && (
            <div className="space-y-3 max-w-sm">
              <p className="text-lg font-medium leading-relaxed whitespace-pre-wrap break-words">
                {renderTextWithLinks(current.text, {
                  linkClassName:
                    'underline underline-offset-2 decoration-white/80 text-white hover:text-teal-200 break-all font-semibold',
                })}
              </p>
              {extractSafeLinks(current.text, 2).map((lnk) => (
                <a
                  key={lnk.href}
                  href={lnk.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Ouvrir {lnk.label}
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Mention J'aime, Réponse & Navigation */}
        <div className="space-y-2.5 pt-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onToggleLike(current)}
              aria-pressed={isLiked}
              aria-label={isLiked ? 'Retirer J’aime' : 'Aimer ce statut'}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 ${
                isLiked
                  ? 'bg-rose-500/25 text-white ring-1 ring-rose-300/60'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <Heart
                className={`h-4 w-4 transition-transform ${
                  isLiked ? 'fill-rose-400 text-rose-400 scale-110' : 'text-white'
                }`}
              />
              <span className="tabular-nums">
                {likeCount > 0 ? `${likeCount} J’aime` : 'J’aime'}
              </span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              {isOwn && likeCount > 0 && (
                <p className="hidden sm:block truncate text-right text-[11px] text-white/80">
                  Aimé par {likerLabels.slice(0, 2).join(', ')}
                  {likerLabels.length > 2 ? ` +${likerLabels.length - 2}` : ''}
                </p>
              )}
              {isOwn && (
                <button
                  type="button"
                  onClick={() => setShowViewersList((v) => !v)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors shrink-0 ${
                    showViewersList
                      ? 'bg-white text-slate-900'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <Eye className="h-4 w-4" />
                  <span className="tabular-nums">
                    {(current.views?.length ?? 0)} vue
                    {(current.views?.length ?? 0) > 1 ? 's' : ''}
                  </span>
                </button>
              )}
            </div>
          </div>

          {isOwn && showViewersList && (
            <div className="rounded-2xl border border-white/20 bg-slate-950/75 backdrop-blur-md p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                <span>Vu par ({current.views?.length ?? 0})</span>
                <button
                  type="button"
                  onClick={() => setShowViewersList(false)}
                  aria-label="Fermer la liste des vues"
                  className="rounded-lg p-1 text-white/70 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {!current.views || current.views.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-white/70">
                  Aucune vue enregistrée pour l’instant.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto divide-y divide-white/10">
                  {[...current.views]
                    .sort((a, b) => b.viewedAt - a.viewedAt)
                    .map((v) => {
                      const upper = v.code.toUpperCase();
                      const matched = contacts.find(
                        (c) => c.code.toUpperCase() === upper
                      );
                      const displayName = matched?.name || v.name || upper;
                      const seenAt = new Intl.DateTimeFormat('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      }).format(new Date(v.viewedAt));
                      return (
                        <div
                          key={upper}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {displayName}
                            </p>
                            <p className="font-mono text-[10px] text-white/60">
                              {upper}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-white/75 tabular-nums">
                            {seenAt}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {!isOwn && onReplyStatus && (
            <div className="space-y-1.5">
              {replySent && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/25 border border-emerald-300/40 px-3 py-1.5 text-[11px] font-medium text-white">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <span className="truncate">
                      Réponse envoyée à {current.authorName}
                    </span>
                  </span>
                  {onOpenChatWithAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenChatWithAuthor(current.authorCode.toUpperCase());
                      }}
                      className="shrink-0 font-semibold underline underline-offset-2 hover:text-emerald-200"
                    >
                      Voir le chat
                    </button>
                  )}
                </div>
              )}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const trimmed = replyText.trim();
                  if (!trimmed || sendingReply) return;
                  setSendingReply(true);
                  try {
                    await onReplyStatus(current, trimmed);
                    setReplyText('');
                    setReplySent(true);
                  } finally {
                    setSendingReply(false);
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => {
                    setReplyText(e.target.value);
                    if (replySent) setReplySent(false);
                  }}
                  placeholder="Répondre..."
                  maxLength={1000}
                  disabled={sendingReply}
                  aria-label="Répondre à ce statut"
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-white/25 bg-white/15 px-3.5 py-2 text-sm text-white placeholder:text-white/70 focus:border-white/60 focus:bg-white/20 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sendingReply}
                  aria-label="Envoyer la réponse"
                  className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-white text-teal-900 shadow-sm hover:bg-teal-50 disabled:opacity-40 transition-colors"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/25 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
              Précédent
            </button>
            <span className="text-xs text-white/75 tabular-nums">
              {safeIndex + 1} / {statuses.length}
            </span>
            <button
              type="button"
              onClick={() => {
                if (safeIndex + 1 >= statuses.length) {
                  onClose();
                } else {
                  setIndex((i) => i + 1);
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/25"
            >
              <span>{safeIndex + 1 >= statuses.length ? 'Terminer' : 'Suivant'}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
