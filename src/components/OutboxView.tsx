import React from 'react';
import { Clock, QrCode, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import type { ChatMessage, Contact } from '../types/messaging';
import { useI18n } from '../utils/i18n';

interface OutboxViewProps {
  pendingMessages: ChatMessage[];
  contacts: Contact[];
  isOnline: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onShareAsQR: (msg: ChatMessage) => void;
  onOpenContact: (contactId: string) => void;
  onDeletePending: (msgId: string) => void;
}

export const OutboxView: React.FC<OutboxViewProps> = ({
  pendingMessages,
  contacts,
  isOnline,
  syncing,
  onSyncNow,
  onShareAsQR,
  onOpenContact,
  onDeletePending,
}) => {
  const { locale, t } = useI18n();
  const getContactName = (contactId: string, fallbackCode: string) => {
    return contacts.find((c) => c.id === contactId)?.name ?? fallbackCode;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8 pb-24 lg:pb-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t('outbox.title')}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {pendingMessages.length === 0
                ? t('outbox.empty_desc')
                : `${pendingMessages.length} message${
                    pendingMessages.length > 1 ? 's' : ''
                  } stocké${
                    pendingMessages.length > 1 ? 's' : ''
                  } localement dans IndexedDB en attente de réseau ou de transfert QR.`}
            </p>
          </div>

          <button
            type="button"
            disabled={!isOnline || syncing || pendingMessages.length === 0}
            onClick={onSyncNow}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? t('outbox.syncing') : t('outbox.sync_now')}
          </button>
        </div>

        {!isOnline && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200">
            <WifiOff className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">{t('outbox.no_internet')}</p>
              <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">
                Ces messages partiront automatiquement dès qu’un accès internet reviendra, ou vous pouvez les afficher en QR code pour les transmettre tout de suite à un appareil proche.
              </p>
            </div>
          </div>
        )}

        {pendingMessages.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
            <Clock className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {t('outbox.empty_title')}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Activez le mode avion ou « Mode hors ligne » puis envoyez un message pour le voir patienter ici.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {pendingMessages.map((msg) => {
              const contactName = getContactName(msg.contactId, msg.recipientCode);
              const dateStr = new Intl.DateTimeFormat(locale, {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date(msg.createdAt));

              return (
                <div
                  key={msg.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <button
                        type="button"
                        onClick={() => onOpenContact(msg.contactId)}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:text-teal-700 dark:hover:text-teal-400"
                      >
                        À {contactName}
                      </button>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{msg.recipientCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{dateStr}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200 line-clamp-2">
                      {msg.text ||
                        (msg.attachmentType === 'image'
                          ? 'Image compressée prête à l’envoi'
                          : msg.attachmentType === 'video'
                          ? `Vidéo : ${msg.attachmentName ?? 'vidéo'}`
                          : msg.attachmentType === 'file'
                          ? `Fichier : ${msg.attachmentName ?? 'document'}`
                          : `Mémo vocal : ${msg.attachmentName ?? 'audio'}`)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!msg.attachmentData && (
                      <button
                        type="button"
                        onClick={() => onShareAsQR(msg)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <QrCode className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        {t('outbox.send_qr')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePending(msg.id)}
                      aria-label="Retirer de la file"
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
