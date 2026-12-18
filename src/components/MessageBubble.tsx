import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  BarChart3,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  Flame,
  Forward,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Maximize2,
  Pencil,
  Pin,
  PinOff,
  Presentation,
  QrCode,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../utils/i18n';
import type { ChatMessage } from '../types/messaging';
import {
  dataUrlToBlob,
  extractMimeFromDataUrl,
  formatBytes,
  formatRemainingEphemeral,
  inferAudioMime,
  inferDocumentMeta,
  inferVideoMime,
  isSafeAttachmentDataUrl,
} from '../utils/fileHelpers';
import { extractSafeLinks, renderTextWithLinks } from '../utils/linkHelpers';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { FileViewerModal } from './FileViewerModal';
import { VerifiedBadge } from './VerifiedBadge';

interface MessageBubbleProps {
  message: ChatMessage;
  myCode: string;
  isGroup?: boolean;
  ecoMode?: boolean;
  isPinned?: boolean;
  isActiveSearchMatch?: boolean;
  canRevealDeleted?: boolean;
  searchQuery?: string;
  onShareAsQR: (message: ChatMessage) => void;
  onUnlockEncrypted: (message: ChatMessage, passphrase: string) => Promise<boolean>;
  onReply?: (message: ChatMessage) => void;
  onToggleReaction?: (message: ChatMessage, emoji: string) => void;
  onTogglePin?: (message: ChatMessage) => void;
  onJumpToMessage?: (messageId: string) => void;
  onStartSelfDestruct?: (message: ChatMessage) => void;
  onVotePoll?: (message: ChatMessage, optionId: string) => void;
  onEdit?: (message: ChatMessage) => void;
  onForward?: (message: ChatMessage) => void;
  onDeleteForEveryone?: (message: ChatMessage) => void;
}

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👍', '😮'];
const LONG_MESSAGE_CHAR_THRESHOLD = 340;
const LONG_MESSAGE_LINE_THRESHOLD = 7;

function getCollapsedTextPreview(text: string): {
  isLong: boolean;
  preview: string;
} {
  const lines = text.split('\n');
  const exceedsLines = lines.length > LONG_MESSAGE_LINE_THRESHOLD;
  const exceedsChars = text.length > LONG_MESSAGE_CHAR_THRESHOLD;
  if (!exceedsLines && !exceedsChars) {
    return { isLong: false, preview: text };
  }

  let candidate = exceedsLines ? lines.slice(0, 6).join('\n') : text;
  if (candidate.length > LONG_MESSAGE_CHAR_THRESHOLD) {
    const slice = candidate.slice(0, LONG_MESSAGE_CHAR_THRESHOLD - 15);
    const lastSpace = slice.lastIndexOf(' ');
    const lastNewline = slice.lastIndexOf('\n');
    const breakAt = Math.max(lastSpace, lastNewline);
    candidate = breakAt > 200 ? slice.slice(0, breakAt) : slice;
  }
  return {
    isLong: true,
    preview: `${candidate.trimEnd()}…`,
  };
}

function renderHighlightedText(
  text: string,
  query?: string,
  isOutgoing?: boolean
): React.ReactNode {
  return renderTextWithLinks(text, {
    searchQuery: query,
    linkClassName: isOutgoing
      ? 'underline underline-offset-2 decoration-white/70 text-teal-50 hover:text-white break-all font-medium'
      : 'underline underline-offset-2 decoration-teal-600/50 dark:decoration-teal-400/50 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 break-all font-medium',
  });
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  myCode,
  isGroup = false,
  ecoMode = false,
  isPinned = false,
  isActiveSearchMatch = false,
  canRevealDeleted = false,
  searchQuery,
  onShareAsQR,
  onUnlockEncrypted,
  onReply,
  onToggleReaction,
  onTogglePin,
  onJumpToMessage,
  onStartSelfDestruct,
  onVotePoll,
  onEdit,
  onForward,
  onDeleteForEveryone,
}) => {
  const { t } = useI18n();
  const isOutgoing = message.direction === 'outgoing';
  const [passInput, setPassInput] = useState('');
  const [unlockError, setUnlockError] = useState(false);
  const [mediaBlobUrl, setMediaBlobUrl] = useState<string>('');
  const [showFileViewer, setShowFileViewer] = useState(false);
  const [actionMenu, setActionMenu] = useState<{
    mode: 'context' | 'sheet';
    x: number;
    y: number;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [ecoRevealed, setEcoRevealed] = useState(false);
  const [deletedRevealed, setDeletedRevealed] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [expandedText, setExpandedText] = useState(false);
  const [copied, setCopied] = useState(false);

  const longPressTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const menuOpenedAtRef = useRef<number>(0);
  const backdropPointerDownRef = useRef(false);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchOriginRef.current = null;
  }, []);

  const closeActionMenu = useCallback(() => {
    backdropPointerDownRef.current = false;
    setActionMenu(null);
    setConfirmDelete(false);
  }, []);

  const openMenuAt = useCallback(
    (clientX: number, clientY: number, forceSheet = false) => {
      if (message.deletedForEveryone) return;
      const useSheet =
        forceSheet ||
        (typeof window !== 'undefined' && window.innerWidth < 640);
      menuOpenedAtRef.current = Date.now();
      backdropPointerDownRef.current = false;
      setConfirmDelete(false);
      setActionMenu({
        mode: useSheet ? 'sheet' : 'context',
        x: clientX,
        y: clientY,
      });
    },
    [message.deletedForEveryone]
  );

  useEffect(() => {
    setEcoRevealed(false);
    setExpandedText(false);
    setActionMenu(null);
    setConfirmDelete(false);
  }, [message.id, ecoMode]);

  useEffect(() => {
    return () => {
      clearLongPressTimer();
    };
  }, [clearLongPressTimer]);

  useEffect(() => {
    if (!actionMenu) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeActionMenu();
      }
    };
    window.addEventListener('keydown', handleKey);
    if (actionMenu.mode === 'context') {
      const handleScrollOrResize = () => {
        if (Date.now() - menuOpenedAtRef.current < 250) return;
        closeActionMenu();
      };
      window.addEventListener('resize', handleScrollOrResize);
      window.addEventListener('scroll', handleScrollOrResize, true);
      return () => {
        window.removeEventListener('keydown', handleKey);
        window.removeEventListener('resize', handleScrollOrResize);
        window.removeEventListener('scroll', handleScrollOrResize, true);
      };
    }
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [actionMenu, closeActionMenu]);

  const hasSafeAttachment = Boolean(
    message.attachmentData && isSafeAttachmentDataUrl(message.attachmentData)
  );
  const hasSafeDeletedAttachment = Boolean(
    message.deletedOriginalAttachmentData &&
      isSafeAttachmentDataUrl(message.deletedOriginalAttachmentData)
  );
  const canInspectDeleted = Boolean(
    canRevealDeleted &&
      !isOutgoing &&
      message.deletedForEveryone &&
      (message.deletedOriginalText ||
        message.deletedOriginalPoll ||
        hasSafeDeletedAttachment ||
        message.deletedOriginalLockedCipher)
  );

  const hideMediaForEco = Boolean(
    ecoMode && !ecoRevealed && hasSafeAttachment && message.attachmentType
  );

  useEffect(() => {
    if (
      hideMediaForEco ||
      !hasSafeAttachment ||
      !message.attachmentData ||
      message.attachmentType === 'audio'
    ) {
      setMediaBlobUrl('');
      return;
    }
    try {
      const blob = dataUrlToBlob(message.attachmentData, message.attachmentMime);
      const url = URL.createObjectURL(blob);
      setMediaBlobUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } catch {
      setMediaBlobUrl(message.attachmentData);
      return undefined;
    }
  }, [
    hideMediaForEco,
    hasSafeAttachment,
    message.attachmentData,
    message.attachmentMime,
    message.attachmentType,
  ]);

  // Auto re-hide secret message after 10 seconds
  useEffect(() => {
    if (!message.isSecret || !secretRevealed) return;
    const timer = window.setTimeout(() => {
      setSecretRevealed(false);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [message.isSecret, secretRevealed]);

  // Live countdown for ephemeral messages
  useEffect(() => {
    if (!message.expiresAt) {
      setRemainingSec(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((message.expiresAt! - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [message.expiresAt]);

  const formattedTime = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(message.createdAt));

  const statusMeta = (() => {
    switch (message.status) {
      case 'pending':
        return {
          label: 'En attente',
          icon: <Clock className="h-3 w-3" />,
        };
      case 'sent_qr':
        return {
          label: 'Capsule QR',
          icon: <QrCode className="h-3 w-3" />,
        };
      case 'delivered_p2p':
        return {
          label: 'Direct P2P',
          icon: <Radio className="h-3 w-3" />,
        };
      case 'delivered_receipt':
        return {
          label: isOutgoing ? 'Reçu par le destinataire' : 'Reçu',
          icon: <CheckCheck className="h-3 w-3 text-sky-300 dark:text-sky-400" />,
        };
      case 'synced':
      default:
        return {
          label: isOutgoing ? 'Synchronisé' : 'Reçu',
          icon: isOutgoing ? (
            <CheckCheck className="h-3 w-3" />
          ) : (
            <Check className="h-3 w-3" />
          ),
        };
    }
  })();

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(false);
    const ok = await onUnlockEncrypted(message, passInput);
    if (!ok) {
      setUnlockError(true);
    }
  };

  const handleRevealSecret = () => {
    const next = !secretRevealed;
    setSecretRevealed(next);
    if (next && message.selfDestructSec && !message.expiresAt && onStartSelfDestruct) {
      onStartSelfDestruct(message);
    }
  };

  const effectiveMime =
    message.attachmentType === 'audio'
      ? inferAudioMime(
          message.attachmentName,
          message.attachmentMime ||
            (message.attachmentData
              ? extractMimeFromDataUrl(message.attachmentData)
              : '')
        )
      : message.attachmentType === 'video'
      ? inferVideoMime(
          message.attachmentName,
          message.attachmentMime ||
            (message.attachmentData
              ? extractMimeFromDataUrl(message.attachmentData)
              : '')
        )
      : message.attachmentMime ||
        (message.attachmentData
          ? extractMimeFromDataUrl(message.attachmentData)
          : '');
  const attachmentFileName =
    message.attachmentName ||
    (message.attachmentType === 'audio'
      ? 'memo-vocal.wav'
      : message.attachmentType === 'video'
      ? 'video.mp4'
      : message.attachmentType === 'image'
      ? 'image.jpg'
      : 'document');
  const docMeta = inferDocumentMeta(attachmentFileName, effectiveMime);
  const DocCategoryIcon =
    docMeta.category === 'sheet'
      ? FileSpreadsheet
      : docMeta.category === 'archive'
      ? FileArchive
      : docMeta.category === 'slide'
      ? Presentation
      : FileText;

  const isBlurredSecret = Boolean(
    message.isSecret && !secretRevealed && !message.lockedCipher
  );

  const reactionEntries = Object.entries(message.reactions ?? {}).filter(
    ([, users]) => users.length > 0
  );

  const handleCopyMessage = async () => {
    const textToCopy =
      message.text?.trim() ||
      (message.poll
        ? `📊 ${message.poll.question}\n${message.poll.options
            .map((o) => `- ${o.label}`)
            .join('\n')}`
        : '');
    if (!textToCopy) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
    closeActionMenu();
  };

  const canCopy = Boolean(
    !message.lockedCipher &&
      (Boolean(message.text?.trim()) || Boolean(message.poll))
  );
  const canForward = Boolean(
    onForward &&
      !message.lockedCipher &&
      (Boolean(message.text?.trim()) ||
        Boolean(message.attachmentData) ||
        Boolean(message.poll))
  );
  const canEdit = Boolean(
    isOutgoing && onEdit && !message.lockedCipher && !message.poll
  );
  const canDelete = Boolean(isOutgoing && onDeleteForEveryone);
  const canShareQr = Boolean(
    isOutgoing && !message.attachmentData && !message.poll
  );

  const detectedLinks =
    message.text &&
    !message.lockedCipher &&
    !message.deletedForEveryone &&
    !isBlurredSecret
      ? extractSafeLinks(message.text, 2)
      : [];

  const handleCopySingleLink = async (href: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href);
      } else {
        const ta = document.createElement('textarea');
        ta.value = href;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const menuSnippet = (() => {
    if (message.lockedCipher) return 'Message chiffré';
    if (message.isSecret && !secretRevealed) return 'Message secret';
    if (message.poll) return `📊 ${message.poll.question}`;
    if (message.text?.trim()) return message.text.trim();
    if (message.attachmentName) return message.attachmentName;
    if (message.attachmentType === 'image') return 'Photo';
    if (message.attachmentType === 'video') return 'Vidéo';
    if (message.attachmentType === 'audio') return 'Mémo vocal';
    return 'Message';
  })();

  return (
    <div
      id={`msg-${message.id}`}
      className={`group flex flex-col ${isOutgoing ? 'items-end' : 'items-start'}`}
    >
      <div
        onContextMenu={(e) => {
          if (message.deletedForEveryone) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('input, textarea')) return;
          e.preventDefault();
          e.stopPropagation();
          if (longPressTriggeredRef.current || actionMenu?.mode === 'sheet') {
            return;
          }
          openMenuAt(e.clientX, e.clientY);
        }}
        onPointerDown={(e) => {
          if (message.deletedForEveryone) return;
          if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('input, textarea')) return;
          clearLongPressTimer();
          longPressTriggeredRef.current = false;
          const startX = e.clientX;
          const startY = e.clientY;
          touchOriginRef.current = { x: startX, y: startY };
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTriggeredRef.current = true;
            touchOriginRef.current = null;
            try {
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                navigator.vibrate(14);
              }
            } catch {
              // ignore unsupported vibration
            }
            openMenuAt(startX, startY, true);
          }, 420);
        }}
        onPointerMove={(e) => {
          const origin = touchOriginRef.current;
          if (!origin) return;
          if (
            Math.abs(e.clientX - origin.x) > 10 ||
            Math.abs(e.clientY - origin.y) > 10
          ) {
            clearLongPressTimer();
          }
        }}
        onPointerUp={() => {
          clearLongPressTimer();
          if (longPressTriggeredRef.current) {
            window.setTimeout(() => {
              longPressTriggeredRef.current = false;
            }, 400);
          }
        }}
        onPointerCancel={() => {
          clearLongPressTimer();
          if (longPressTriggeredRef.current) {
            window.setTimeout(() => {
              longPressTriggeredRef.current = false;
            }, 400);
          }
        }}
        onClickCapture={(e) => {
          if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`ondes-msg-bubble relative max-w-[88%] sm:max-w-[74%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs transition-all ${
          isOutgoing
            ? 'bg-gradient-to-br from-teal-700 to-teal-800 text-white rounded-br-sm shadow-teal-950/10'
            : 'bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-sm'
        } ${isPinned ? 'ring-2 ring-amber-400/75 dark:ring-amber-500/60' : ''} ${
          isActiveSearchMatch
            ? 'ring-2 ring-amber-400 shadow-md shadow-amber-500/20'
            : ''
        } ${actionMenu ? 'ring-2 ring-teal-500/70' : ''}`}
      >
        {!message.deletedForEveryone && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              openMenuAt(rect.right, rect.bottom + 4);
            }}
            aria-label="Options du message"
            title="Options du message (clic droit)"
            className={`hidden lg:flex absolute top-1.5 right-1.5 z-10 h-6 w-6 items-center justify-center rounded-full transition-opacity opacity-0 group-hover:opacity-100 focus:opacity-100 ${
              isOutgoing
                ? 'bg-teal-900/75 text-teal-100 hover:bg-teal-950'
                : 'bg-slate-100/95 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}
        {isPinned && (
          <div
            className={`mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide ${
              isOutgoing ? 'text-amber-200' : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            <Pin className="h-3 w-3 shrink-0" />
            <span>Message épinglé</span>
          </div>
        )}
        {message.forwarded && !message.deletedForEveryone && (
          <div
            className={`mb-1 flex items-center gap-1 text-[11px] italic ${
              isOutgoing
                ? 'text-teal-100/85'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Forward className="h-3 w-3 shrink-0" />
            <span>{t('msg.forwarded')}</span>
          </div>
        )}
        {isGroup && !isOutgoing && (
          <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400">
            <span className="truncate">{message.senderName || message.senderCode}</span>
            {message.senderPremium && <VerifiedBadge size="xs" />}
          </div>
        )}
        {message.replyTo && (
          <button
            type="button"
            onClick={() => onJumpToMessage?.(message.replyTo!.id)}
            className={`mb-2 block w-full rounded-xl border px-3 py-1.5 text-left text-xs transition-colors ${
              isOutgoing
                ? 'border-white/20 bg-white/10 text-teal-50 hover:bg-white/15'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <p className="font-semibold truncate">{message.replyTo.senderName}</p>
            <p className="truncate opacity-85">{message.replyTo.preview}</p>
          </button>
        )}

        {/* Deleted for everyone tombstone */}
        {message.deletedForEveryone ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                className={`flex items-center gap-1.5 text-xs italic ${
                  isOutgoing
                    ? 'text-teal-100/85'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Ban className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isOutgoing
                    ? 'Vous avez supprimé ce message'
                    : 'Ce message a été supprimé'}
                </span>
              </p>
              {canInspectDeleted && (
                <button
                  type="button"
                  onClick={() => setDeletedRevealed((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors"
                >
                  {deletedRevealed ? (
                    <>
                      <EyeOff className="h-3 w-3 shrink-0" />
                      <span>Masquer</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3 shrink-0" />
                      <span>Lire</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {canInspectDeleted && deletedRevealed && (
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70 p-2.5 space-y-2 text-slate-800 dark:text-slate-100">
                {hasSafeDeletedAttachment &&
                  message.deletedOriginalAttachmentData &&
                  message.deletedOriginalAttachmentType === 'image' && (
                    <img
                      src={message.deletedOriginalAttachmentData}
                      alt={message.deletedOriginalAttachmentName || 'Image supprimée'}
                      referrerPolicy="no-referrer"
                      className="max-h-56 w-full rounded-lg object-cover"
                    />
                  )}
                {hasSafeDeletedAttachment &&
                  message.deletedOriginalAttachmentData &&
                  message.deletedOriginalAttachmentType === 'video' && (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={message.deletedOriginalAttachmentData}
                      className="max-h-60 w-full rounded-lg bg-black"
                    />
                  )}
                {hasSafeDeletedAttachment &&
                  message.deletedOriginalAttachmentData &&
                  message.deletedOriginalAttachmentType === 'audio' && (
                    <AudioMessagePlayer
                      dataUrl={message.deletedOriginalAttachmentData}
                      fileName={message.deletedOriginalAttachmentName || 'memo-vocal.wav'}
                      mimeType={inferAudioMime(
                        message.deletedOriginalAttachmentName,
                        message.deletedOriginalAttachmentMime
                      )}
                      variant="incoming"
                    />
                  )}
                {hasSafeDeletedAttachment &&
                  message.deletedOriginalAttachmentData &&
                  message.deletedOriginalAttachmentType === 'file' && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium">
                        {message.deletedOriginalAttachmentName || 'Document'}
                        {message.deletedOriginalAttachmentSize
                          ? ` (${formatBytes(message.deletedOriginalAttachmentSize)})`
                          : ''}
                      </span>
                      <a
                        href={message.deletedOriginalAttachmentData}
                        download={message.deletedOriginalAttachmentName || 'document'}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800 shrink-0"
                      >
                        <Download className="h-3 w-3" />
                        <span>Télécharger</span>
                      </a>
                    </div>
                  )}
                {message.deletedOriginalPoll && (
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold">
                      📊 {renderHighlightedText(message.deletedOriginalPoll.question, searchQuery)}
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                      {message.deletedOriginalPoll.options.map((opt) => (
                        <li key={opt.id}>{opt.label}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {message.deletedOriginalLockedCipher && (
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Message protégé par phrase secrète.</span>
                  </p>
                )}
                {message.deletedOriginalText && (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {renderHighlightedText(message.deletedOriginalText, searchQuery)}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : isBlurredSecret ? (
          <button
            type="button"
            onClick={handleRevealSecret}
            className={`flex w-full min-h-[54px] items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-xs font-medium transition-colors ${
              isOutgoing
                ? 'border-white/35 bg-teal-950/35 text-teal-50 hover:bg-teal-950/50'
                : 'border-teal-600/35 bg-slate-100/90 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Eye className="h-4 w-4 shrink-0" />
            <span>Message secret · Toucher pour révéler</span>
          </button>
        ) : (
          <>
            {hideMediaForEco && (
              <button
                type="button"
                onClick={() => setEcoRevealed(true)}
                className={`mb-2 flex w-full items-center gap-2.5 rounded-xl border border-dashed px-3 py-2.5 text-left text-xs transition-colors ${
                  isOutgoing
                    ? 'border-white/35 bg-white/10 text-teal-50 hover:bg-white/20'
                    : 'border-teal-600/35 bg-teal-50/50 dark:bg-teal-950/30 text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/50'
                }`}
              >
                {message.attachmentType === 'image' ? (
                  <ImageIcon className="h-4 w-4 shrink-0" />
                ) : message.attachmentType === 'video' ? (
                  <Film className="h-4 w-4 shrink-0" />
                ) : message.attachmentType === 'audio' ? (
                  <FileAudio className="h-4 w-4 shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {message.attachmentType === 'image'
                      ? 'Photo masquée (Mode Éco)'
                      : message.attachmentType === 'video'
                      ? 'Vidéo masquée (Mode Éco)'
                      : message.attachmentType === 'audio'
                      ? 'Mémo vocal (Mode Éco)'
                      : `${attachmentFileName} (Mode Éco)`}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {message.attachmentSize ? `${formatBytes(message.attachmentSize)} · ` : ''}
                    Toucher pour charger
                  </p>
                </div>
              </button>
            )}

            {!hideMediaForEco && message.attachmentData && !hasSafeAttachment && (
              <p className="mb-2 rounded-lg border border-rose-300/60 bg-rose-50/80 dark:bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                Pièce jointe bloquée par sécurité.
              </p>
            )}

            {!hideMediaForEco &&
              hasSafeAttachment &&
              message.attachmentType === 'image' &&
              message.attachmentData && (
              <div className="mb-2 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFileViewer(true)}
                  className="block w-full text-left"
                  title="Agrandir l’image"
                >
                  <img
                    src={mediaBlobUrl || message.attachmentData}
                    alt={attachmentFileName}
                    referrerPolicy="no-referrer"
                    className="max-h-64 w-full object-cover"
                  />
                </button>
              </div>
            )}

            {!hideMediaForEco &&
              hasSafeAttachment &&
              message.attachmentType === 'video' &&
              message.attachmentData && (
              <div className="mb-2 overflow-hidden rounded-xl bg-black/95 border border-black/20">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={mediaBlobUrl || message.attachmentData}
                  className="max-h-72 w-full rounded-t-xl bg-black"
                />
                <div
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] ${
                    isOutgoing
                      ? 'bg-teal-950/80 text-teal-100'
                      : 'bg-slate-900 text-slate-200'
                  }`}
                >
                  <span className="truncate font-medium">
                    {attachmentFileName}
                    {message.attachmentSize
                      ? ` · ${formatBytes(message.attachmentSize)}`
                      : ''}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowFileViewer(true)}
                      title="Ouvrir en grand"
                      aria-label="Ouvrir la vidéo en grand"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    {(mediaBlobUrl || message.attachmentData) && (
                      <a
                        href={mediaBlobUrl || message.attachmentData}
                        download={attachmentFileName}
                        title="Télécharger la vidéo"
                        aria-label="Télécharger la vidéo"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {!hideMediaForEco &&
              hasSafeAttachment &&
              message.attachmentType === 'audio' &&
              message.attachmentData && (
              <div className="mb-2">
                <AudioMessagePlayer
                  dataUrl={message.attachmentData}
                  fileName={attachmentFileName}
                  mimeType={effectiveMime}
                  voiceEffect={message.voiceEffect}
                  variant={isOutgoing ? 'outgoing' : 'incoming'}
                />
              </div>
            )}

            {!hideMediaForEco &&
              hasSafeAttachment &&
              message.attachmentType === 'file' &&
              message.attachmentData && (
              <div
                className={`mb-2 rounded-xl p-3 space-y-2.5 ${
                  isOutgoing
                    ? 'bg-teal-900/45'
                    : 'bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                      isOutgoing
                        ? 'bg-teal-600/50 text-white'
                        : docMeta.iconBgClass
                    }`}
                  >
                    <DocCategoryIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                          isOutgoing
                            ? 'border-white/25 bg-white/15 text-white'
                            : docMeta.badgeClass
                        }`}
                      >
                        {docMeta.badge}
                      </span>
                      <p className="truncate text-xs font-semibold">
                        {attachmentFileName}
                      </p>
                    </div>
                    <p
                      className={`mt-0.5 text-[11px] tabular-nums ${
                        isOutgoing
                          ? 'text-teal-100/80'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {docMeta.categoryLabel}
                      {message.attachmentSize
                        ? ` · ${formatBytes(message.attachmentSize)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFileViewer(true)}
                    className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      isOutgoing
                        ? 'bg-white/15 text-white hover:bg-white/25'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Aperçu</span>
                  </button>
                  {mediaBlobUrl && (
                    <a
                      href={mediaBlobUrl}
                      download={attachmentFileName}
                      className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        isOutgoing
                          ? 'bg-white text-teal-900 hover:bg-teal-50'
                          : 'bg-teal-700 text-white hover:bg-teal-800'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Télécharger</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            {message.lockedCipher ? (
              <form onSubmit={handleUnlock} autoComplete="off" className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>Message protégé par phrase secrète</span>
                </div>
                <p className="text-[11px] opacity-80">
                  Saisissez la phrase secrète définie par l’expéditeur pour ce contact.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={passInput}
                    onChange={(e) => setPassInput(e.target.value)}
                    placeholder="Phrase secrète..."
                    className="min-h-[40px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Déchiffrer
                  </button>
                </div>
                {unlockError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    Phrase secrète incorrecte.
                  </p>
                )}
              </form>
            ) : message.poll ? (
              (() => {
                const poll = message.poll;
                const myUpper = myCode.toUpperCase();
                const uniqueVoters = new Set<string>();
                let totalOptionVotes = 0;
                for (const opt of poll.options) {
                  for (const v of opt.votes ?? []) {
                    uniqueVoters.add(v.toUpperCase());
                    totalOptionVotes += 1;
                  }
                }
                const voterCount = uniqueVoters.size;
                return (
                  <div className="min-w-[230px] sm:min-w-[260px] space-y-2.5">
                    <div
                      className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${
                        isOutgoing
                          ? 'text-teal-100/90'
                          : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Sondage · {poll.allowMultiple ? 'Choix multiple' : 'Choix unique'}
                      </span>
                    </div>
                    <p className="font-semibold text-sm leading-snug">
                      {renderHighlightedText(poll.question, searchQuery)}
                    </p>
                    <div className="space-y-1.5">
                      {poll.options.map((opt) => {
                        const votes = (opt.votes ?? []).map((v) => v.toUpperCase());
                        const votedByMe = votes.includes(myUpper);
                        const pct =
                          totalOptionVotes > 0
                            ? Math.round((votes.length / totalOptionVotes) * 100)
                            : 0;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onVotePoll?.(message, opt.id)}
                            className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition-all active:scale-[0.99] ${
                              isOutgoing
                                ? votedByMe
                                  ? 'border-white/60 bg-white/20 text-white'
                                  : 'border-white/25 bg-white/10 text-teal-50 hover:bg-white/15'
                                : votedByMe
                                ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                                isOutgoing
                                  ? 'bg-white/20'
                                  : 'bg-teal-600/15 dark:bg-teal-400/15'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                            <span className="relative flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 min-w-0 font-medium">
                                {votedByMe && (
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span className="truncate">{opt.label}</span>
                              </span>
                              <span className="shrink-0 font-mono text-[11px] tabular-nums opacity-90">
                                {votes.length} ({pct}%)
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p
                      className={`text-[11px] tabular-nums ${
                        isOutgoing
                          ? 'text-teal-100/80'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {voterCount} participant{voterCount > 1 ? 's' : ''}
                    </p>
                  </div>
                );
              })()
            ) : (
              message.text &&
              (() => {
                const { isLong, preview } = getCollapsedTextPreview(message.text);
                const queryClean = (searchQuery ?? '').trim().toLowerCase();
                const hasHiddenSearchMatch =
                  isLong &&
                  Boolean(queryClean) &&
                  message.text.toLowerCase().includes(queryClean) &&
                  !preview.toLowerCase().includes(queryClean);
                const isShowingFull = !isLong || expandedText || hasHiddenSearchMatch;
                const displayText = isShowingFull ? message.text : preview;
                return (
                  <div className="space-y-1.5">
                    <p className="whitespace-pre-wrap break-words">
                      {renderHighlightedText(displayText, searchQuery, isOutgoing)}
                    </p>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() => setExpandedText((v) => !v)}
                        className={`inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline ${
                          isOutgoing
                            ? 'text-teal-100 hover:text-white'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {isShowingFull ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                            <span>{t('msg.see_less')}</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                            <span>{t('msg.see_more')}</span>
                          </>
                        )}
                      </button>
                    )}
                    {detectedLinks.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        {detectedLinks.map((lnk) => (
                          <div
                            key={lnk.href}
                            className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                              isOutgoing
                                ? 'border-white/20 bg-white/10 text-white'
                                : 'border-slate-200/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <a
                              href={lnk.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-90"
                            >
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  isOutgoing
                                    ? 'bg-white/15 text-teal-50'
                                    : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400'
                                }`}
                              >
                                <Globe className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold leading-tight">
                                  {lnk.label}
                                </span>
                                <span
                                  className={`block truncate text-[11px] ${
                                    isOutgoing
                                      ? 'text-teal-100/80'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {lnk.host}
                                  {lnk.pathPreview}
                                </span>
                              </span>
                              <ExternalLink
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isOutgoing
                                    ? 'text-teal-100/80'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              />
                            </a>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopySingleLink(lnk.href);
                              }}
                              title="Copier le lien"
                              aria-label="Copier le lien"
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                isOutgoing
                                  ? 'hover:bg-white/15 text-teal-100'
                                  : 'hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </>
        )}

        <div
          className={`mt-1.5 flex flex-wrap items-center justify-end gap-2 text-[11px] tabular-nums ${
            isOutgoing
              ? 'text-teal-100/90'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {message.editedAt && !message.deletedForEveryone && (
            <span className="italic opacity-90">Modifié</span>
          )}
          {message.isSecret && secretRevealed && !message.deletedForEveryone && (
            <button
              type="button"
              onClick={() => setSecretRevealed(false)}
              className="inline-flex items-center gap-1 hover:underline"
              title="Masquer à nouveau"
            >
              <EyeOff className="h-3 w-3" />
              <span>Masquer</span>
            </button>
          )}
          {remainingSec !== null && !message.deletedForEveryone && (
            <span className="inline-flex items-center gap-1 text-amber-300 dark:text-amber-400 font-medium">
              <Flame className="h-3 w-3" />
              <span>{formatRemainingEphemeral(remainingSec)}</span>
            </span>
          )}
          {message.encrypted && !message.lockedCipher && (
            <span className="inline-flex items-center gap-1" title="Chiffré AES-256">
              <Lock className="h-3 w-3" />
            </span>
          )}
          {copied && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-300 dark:text-emerald-400">
              <Check className="h-3 w-3" />
              <span>{t('msg.copied')}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{formattedTime}</span>
        </div>
      </div>

      {/* Reactions bar */}
      {!message.deletedForEveryone && reactionEntries.length > 0 && (
        <div
          className={`mt-1 flex flex-wrap items-center gap-1.5 ${
            isOutgoing ? 'justify-end' : 'justify-start'
          }`}
        >
          {reactionEntries.map(([emoji, users]) => {
            const mine = users.includes(myCode.toUpperCase());
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => onToggleReaction?.(message, emoji)}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs tabular-nums transition-colors ${
                  mine
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span>{emoji}</span>
                <span>{users.length}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Context Menu (PC right-click) / Action Sheet (Mobile long-press) */}
      {actionMenu &&
        !message.deletedForEveryone &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-ondes-backdrop="1"
            className="fixed inset-0 z-50 touch-none"
            onPointerDown={(e) => {
              const target = e.target as HTMLElement | null;
              backdropPointerDownRef.current = Boolean(
                e.target === e.currentTarget || target?.dataset?.ondesBackdrop === '1'
              );
            }}
            onClick={(e) => {
              const target = e.target as HTMLElement | null;
              const isBackdrop = Boolean(
                e.target === e.currentTarget || target?.dataset?.ondesBackdrop === '1'
              );
              if (!isBackdrop) return;
              if (Date.now() - menuOpenedAtRef.current < 350) return;
              if (!backdropPointerDownRef.current) return;
              closeActionMenu();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (
                actionMenu.mode === 'context' &&
                Date.now() - menuOpenedAtRef.current > 300
              ) {
                closeActionMenu();
              }
            }}
          >
            {actionMenu.mode === 'sheet' && (
              <div
                data-ondes-backdrop="1"
                className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
              />
            )}
            <div
              role="menu"
              aria-label="Actions du message"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={
                actionMenu.mode === 'context'
                  ? {
                      left: `${Math.max(
                        12,
                        Math.min(
                          actionMenu.x,
                          (typeof window !== 'undefined'
                            ? window.innerWidth
                            : 1024) - 244
                        )
                      )}px`,
                      top: `${Math.max(
                        12,
                        Math.min(
                          actionMenu.y,
                          (typeof window !== 'undefined'
                            ? window.innerHeight
                            : 768) - 360
                        )
                      )}px`,
                    }
                  : undefined
              }
              className={
                actionMenu.mode === 'sheet'
                  ? 'fixed inset-x-0 bottom-0 z-10 mx-auto w-full max-w-md rounded-t-3xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-safe shadow-2xl overflow-hidden'
                  : 'fixed z-10 w-[232px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl shadow-slate-900/20 dark:shadow-black/60 overflow-hidden'
              }
            >
              {actionMenu.mode === 'sheet' && (
                <>
                  <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-2.5">
                    <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                      {menuSnippet}
                    </p>
                    <button
                      type="button"
                      onClick={closeActionMenu}
                      aria-label={t('common.close')}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </>
              )}

              {onToggleReaction && (
                <div className="flex items-center justify-around gap-1 border-b border-slate-100 dark:border-slate-800 px-3 py-2 bg-slate-50/70 dark:bg-slate-950/60">
                  {QUICK_REACTIONS.map((emoji) => {
                    const reacted = (message.reactions?.[emoji] ?? []).includes(
                      myCode.toUpperCase()
                    );
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          onToggleReaction(message, emoji);
                          closeActionMenu();
                        }}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition-transform active:scale-90 ${
                          reacted
                            ? 'bg-teal-100 dark:bg-teal-900/60 ring-1 ring-teal-500/50'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="p-1.5 space-y-0.5 text-xs font-medium text-slate-800 dark:text-slate-100">
                {onReply && !message.lockedCipher && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeActionMenu();
                      onReply(message);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <CornerUpLeft className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Répondre</span>
                  </button>
                )}

                {canCopy && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleCopyMessage()}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Copy className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{t('msg.copy')}</span>
                  </button>
                )}

                {detectedLinks.length > 0 && (
                  <a
                    href={detectedLinks[0].href}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={closeActionMenu}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ExternalLink className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span className="truncate">
                      Ouvrir {detectedLinks[0].label}
                    </span>
                  </a>
                )}

                {canForward && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeActionMenu();
                      onForward?.(message);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Forward className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{t('msg.forward')}</span>
                  </button>
                )}

                {onTogglePin && !message.lockedCipher && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeActionMenu();
                      onTogglePin(message);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {isPinned ? (
                      <>
                        <PinOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Désépingler</span>
                      </>
                    ) : (
                      <>
                        <Pin className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Épingler</span>
                      </>
                    )}
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeActionMenu();
                      onEdit?.(message);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Pencil className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Modifier</span>
                  </button>
                )}

                {canShareQr && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeActionMenu();
                      onShareAsQR(message);
                    }}
                    className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <QrCode className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>En QR</span>
                  </button>
                )}

                {canDelete && (
                  confirmDelete ? (
                    <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      <span className="font-medium">Supprimer pour tous ?</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            closeActionMenu();
                            onDeleteForEveryone?.(message);
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          Oui
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                        >
                          Non
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setConfirmDelete(true)}
                      className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                      <span>Supprimer</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {showFileViewer &&
        hasSafeAttachment &&
        message.attachmentData &&
        message.attachmentType && (
        <FileViewerModal
          attachmentType={message.attachmentType}
          attachmentData={message.attachmentData}
          attachmentName={attachmentFileName}
          attachmentMime={effectiveMime}
          attachmentSize={message.attachmentSize}
          onClose={() => setShowFileViewer(false)}
        />
      )}
    </div>
  );
};
