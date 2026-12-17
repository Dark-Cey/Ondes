import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  Forward,
  Image as ImageIcon,
  Presentation,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import type { ChatMessage, Contact } from '../types/messaging';
import { inferDocumentMeta } from '../utils/fileHelpers';
import { useI18n } from '../utils/i18n';
import { VerifiedBadge } from './VerifiedBadge';

interface ForwardMessageModalProps {
  message: ChatMessage;
  contacts: Contact[];
  currentContactId?: string | null;
  onConfirm: (targets: Contact[]) => Promise<void>;
  onClose: () => void;
}

export const ForwardMessageModal: React.FC<ForwardMessageModalProps> = ({
  message,
  contacts,
  currentContactId,
  onConfirm,
  onClose,
}) => {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [sending, setSending] = useState(false);

  const sortedContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = contacts.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      // Push current conversation below other conversations slightly when unfiltered, or keep recent order
      if (a.id === currentContactId && b.id !== currentContactId) return 1;
      if (b.id === currentContactId && a.id !== currentContactId) return -1;
      return (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0);
    });
  }, [contacts, currentContactId, query]);

  const toggleContact = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (selectedIds.size === 0 || sending) return;
    const targets = contacts.filter((c) => selectedIds.has(c.id));
    if (targets.length === 0) return;
    setSending(true);
    try {
      await onConfirm(targets);
    } finally {
      setSending(false);
    }
  };

  const previewText = (() => {
    if (message.text?.trim()) return message.text.trim();
    if (message.poll) return message.poll.question;
    if (message.attachmentType === 'image') return message.attachmentName || 'Image';
    if (message.attachmentType === 'video') return message.attachmentName || 'Vidéo';
    if (message.attachmentType === 'audio') return message.attachmentName || 'Mémo vocal';
    if (message.attachmentType === 'file') return message.attachmentName || 'Document';
    return '';
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="flex w-full max-w-md max-h-[88dvh] flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Forward className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('forward.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Aperçu du message transféré */}
        <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-5 py-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200">
            {message.poll ? (
              <BarChart3 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            ) : message.attachmentType === 'image' ? (
              <ImageIcon className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            ) : message.attachmentType === 'video' ? (
              <Film className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            ) : message.attachmentType === 'audio' ? (
              <FileAudio className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            ) : message.attachmentType === 'file' ? (() => {
              const meta = inferDocumentMeta(
                message.attachmentName,
                message.attachmentMime
              );
              const Icon =
                meta.category === 'sheet'
                  ? FileSpreadsheet
                  : meta.category === 'archive'
                  ? FileArchive
                  : meta.category === 'slide'
                  ? Presentation
                  : FileText;
              return (
                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                  <Icon className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span
                    className={`inline-flex items-center rounded border px-1 py-0.2 text-[9px] font-bold ${meta.badgeClass}`}
                  >
                    {meta.badge}
                  </span>
                </div>
              );
            })() : (
              <Forward className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            )}
            <p className="line-clamp-2 flex-1 break-words leading-relaxed">
              {previewText}
            </p>
          </div>
        </div>

        {/* Recherche */}
        <div className="px-5 pt-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('forward.search_placeholder')}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
            />
          </div>
          <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('forward.select_hint')}
          </p>
        </div>

        {/* Liste des discussions */}
        <div className="flex-1 overflow-y-auto px-3 pb-3 divide-y divide-slate-100 dark:divide-slate-800/70">
          {sortedContacts.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t('forward.empty')}
            </p>
          ) : (
            sortedContacts.map((contact) => {
              const selected = selectedIds.has(contact.id);
              const initials =
                contact.name
                  .split(' ')
                  .filter(Boolean)
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase() || 'ON';
              return (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => toggleContact(contact.id)}
                  className={`flex w-full min-h-[56px] items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-teal-50/70 dark:bg-teal-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {contact.avatarData ? (
                      <img
                        src={contact.avatarData}
                        alt={contact.name}
                        className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-700/15 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200 text-xs font-bold shrink-0">
                        {contact.isGroup ? (
                          <Users className="h-4 w-4" />
                        ) : (
                          initials
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {contact.name}
                        </span>
                        {contact.isPremium && <VerifiedBadge size="xs" />}
                      </div>
                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {contact.code}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-lg border transition-colors shrink-0 ${
                      selected
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {selected && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Bouton d'envoi */}
        <div className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 pb-safe">
          <button
            type="button"
            disabled={selectedIds.size === 0 || sending}
            onClick={() => void handleSubmit()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-40 active:scale-[0.99] transition-all"
          >
            <Send className="h-4 w-4 shrink-0" />
            <span>
              {sending
                ? t('common.saving')
                : t('forward.send_btn', { count: selectedIds.size })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
