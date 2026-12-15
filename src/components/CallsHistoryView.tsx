import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  MessageSquare,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Trash2,
  Video,
} from 'lucide-react';
import type { CallLogItem, CallMediaKind, Contact } from '../types/messaging';
import { useI18n } from '../utils/i18n';
import { VerifiedBadge } from './VerifiedBadge';

type CallFilter = 'all' | 'missed' | 'received' | 'outgoing';

interface CallsHistoryViewProps {
  calls: CallLogItem[];
  contacts: Contact[];
  onStartCall: (
    peerCode: string,
    peerName: string,
    mediaKind: CallMediaKind,
    peerPremium?: boolean
  ) => void;
  onOpenChatByCode: (peerCode: string, peerName: string) => void;
  onClearHistory: () => void;
  onBackToChats?: () => void;
}

function formatCallDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} s`;
  return `${mins} min ${secs.toString().padStart(2, '0')} s`;
}

function formatCallTimestamp(
  ts: number,
  locale: string,
  todayLabel: string,
  yesterdayLabel: string
): string {
  const now = new Date();
  const target = new Date(ts);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const timePart = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(target);

  if (startOfTarget === startOfToday) {
    return `${todayLabel} · ${timePart}`;
  }
  if (startOfTarget === startOfToday - 86_400_000) {
    return `${yesterdayLabel} · ${timePart}`;
  }
  const datePart = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(target);
  return `${datePart} · ${timePart}`;
}

export const CallsHistoryView: React.FC<CallsHistoryViewProps> = ({
  calls,
  contacts,
  onStartCall,
  onOpenChatByCode,
  onClearHistory,
  onBackToChats,
}) => {
  const { locale, t } = useI18n();
  const [filter, setFilter] = useState<CallFilter>('all');

  const contactByCode = useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) {
      map.set(c.code.toUpperCase(), c);
    }
    return map;
  }, [contacts]);

  const counts = useMemo(() => {
    let missed = 0;
    let received = 0;
    let outgoing = 0;
    for (const item of calls) {
      if (item.outcome === 'missed') missed += 1;
      else if (item.outcome === 'received') received += 1;
      else if (
        item.outcome === 'outgoing_answered' ||
        item.outcome === 'no_answer' ||
        (item.direction === 'outgoing' && item.outcome === 'rejected')
      ) {
        outgoing += 1;
      }
    }
    return {
      all: calls.length,
      missed,
      received,
      outgoing,
    };
  }, [calls]);

  const filteredCalls = useMemo(() => {
    const sorted = [...calls].sort((a, b) => b.startedAt - a.startedAt);
    if (filter === 'all') return sorted;
    if (filter === 'missed') {
      return sorted.filter((c) => c.outcome === 'missed');
    }
    if (filter === 'received') {
      return sorted.filter((c) => c.outcome === 'received');
    }
    return sorted.filter(
      (c) =>
        c.outcome === 'outgoing_answered' ||
        c.outcome === 'no_answer' ||
        (c.direction === 'outgoing' && c.outcome === 'rejected')
    );
  }, [calls, filter]);

  const tabs: Array<{ id: CallFilter; label: string; count: number }> = [
    { id: 'all', label: t('calls.filter_all'), count: counts.all },
    { id: 'missed', label: t('calls.filter_missed'), count: counts.missed },
    { id: 'received', label: t('calls.filter_received'), count: counts.received },
    { id: 'outgoing', label: t('calls.filter_outgoing'), count: counts.outgoing },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col ondes-canvas-bg">
      {/* Header */}
      <div className="shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 sm:px-6 py-3.5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBackToChats && (
              <button
                type="button"
                onClick={onBackToChats}
                aria-label={t('thread.back_chats')}
                className="lg:hidden flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
              <Phone className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t('calls.title')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {counts.missed}{' '}
                {counts.missed > 1
                  ? t('calls.summary_missed_many')
                  : t('calls.summary_missed_one')}{' '}
                · {counts.received}{' '}
                {counts.received > 1
                  ? t('calls.summary_received_many')
                  : t('calls.summary_received_one')}{' '}
                · {counts.outgoing} {t('calls.summary_outgoing')}
              </p>
            </div>
          </div>

          {calls.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 transition-colors shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('common.clear')}</span>
            </button>
          )}
        </div>

        {/* Segmented Filter */}
        <div className="mx-auto mt-3 max-w-3xl">
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950 p-1">
            {tabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors tabular-nums ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`text-[11px] font-semibold ${
                        tab.id === 'missed'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Calls List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 pb-24 lg:pb-8">
        <div className="mx-auto max-w-3xl space-y-2.5">
          {filteredCalls.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                {filter === 'missed' ? (
                  <PhoneMissed className="h-5 w-5" />
                ) : (
                  <Phone className="h-5 w-5" />
                )}
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {filter === 'missed'
                  ? t('calls.empty_missed')
                  : filter === 'received'
                  ? t('calls.empty_received')
                  : filter === 'outgoing'
                  ? t('calls.empty_outgoing')
                  : t('calls.empty_all')}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('calls.empty_hint')}
              </p>
            </div>
          ) : (
            filteredCalls.map((item) => {
              const matched = contactByCode.get(item.peerCode.toUpperCase());
              const displayName = matched?.name || item.peerName || item.peerCode;
              const isPremium = Boolean(matched?.isPremium || item.peerPremium);
              const avatarData = matched?.avatarData;
              const initials =
                displayName
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase() || 'ON';

              const durationLabel = formatCallDuration(item.durationSec);

              let outcomeLabel = '';
              let outcomeClass = 'text-slate-500 dark:text-slate-400';
              let OutcomeIcon = PhoneIncoming;

              if (item.outcome === 'missed') {
                outcomeLabel =
                  item.mediaKind === 'video'
                    ? t('calls.video_missed')
                    : t('calls.audio_missed');
                outcomeClass = 'text-rose-600 dark:text-rose-400 font-medium';
                OutcomeIcon = PhoneMissed;
              } else if (item.outcome === 'received') {
                outcomeLabel = `${
                  item.mediaKind === 'video'
                    ? t('calls.video_received')
                    : t('calls.audio_received')
                }${durationLabel ? ` · ${durationLabel}` : ''}`;
                outcomeClass = 'text-emerald-700 dark:text-emerald-400 font-medium';
                OutcomeIcon = PhoneIncoming;
              } else if (item.outcome === 'outgoing_answered') {
                outcomeLabel = `${
                  item.mediaKind === 'video'
                    ? t('calls.video_outgoing')
                    : t('calls.audio_outgoing')
                }${durationLabel ? ` · ${durationLabel}` : ''}`;
                outcomeClass = 'text-teal-700 dark:text-teal-400';
                OutcomeIcon = PhoneOutgoing;
              } else if (item.outcome === 'no_answer') {
                outcomeLabel = `${
                  item.mediaKind === 'video'
                    ? t('calls.kind_video')
                    : t('calls.kind_audio')
                } · ${t('calls.no_answer')}`;
                outcomeClass = 'text-amber-700 dark:text-amber-400';
                OutcomeIcon = PhoneOutgoing;
              } else {
                outcomeLabel = `${
                  item.mediaKind === 'video'
                    ? t('calls.kind_video')
                    : t('calls.kind_audio')
                } · ${t('calls.rejected')}`;
                outcomeClass = 'text-slate-500 dark:text-slate-400';
                OutcomeIcon = PhoneOff;
              }

              return (
                <div
                  key={`${item.id}-${item.startedAt}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-50 dark:bg-teal-950/60 text-xs font-semibold text-teal-700 dark:text-teal-300">
                      {avatarData ? (
                        <img
                          src={avatarData}
                          alt={displayName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {displayName}
                        </span>
                        {isPremium && <VerifiedBadge size="xs" />}
                      </div>
                      <div className={`mt-0.5 flex items-center gap-1.5 text-xs ${outcomeClass}`}>
                        <OutcomeIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{outcomeLabel}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                        {formatCallTimestamp(
                          item.startedAt,
                          locale,
                          t('common.today'),
                          t('common.yesterday')
                        )}{' '}
                        · {item.peerCode}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenChatByCode(item.peerCode, displayName)
                      }
                      aria-label={`${t('calls.open_chat')} (${displayName})`}
                      title={t('calls.open_chat')}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartCall(item.peerCode, displayName, 'audio', isPremium)
                      }
                      aria-label={`${t('calls.callback_audio')} (${displayName})`}
                      title={t('calls.callback_audio')}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartCall(item.peerCode, displayName, 'video', isPremium)
                      }
                      aria-label={`${t('calls.callback_video')} (${displayName})`}
                      title={t('calls.callback_video')}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors"
                    >
                      <Video className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
