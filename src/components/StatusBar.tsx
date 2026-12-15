import React, { useMemo } from 'react';
import { Film, Plus, RefreshCw } from 'lucide-react';
import type { StatusItem, UserProfile } from '../types/messaging';
import { useI18n } from '../utils/i18n';
import { VerifiedBadge } from './VerifiedBadge';

interface StatusBarProps {
  profile: UserProfile | null;
  statuses: StatusItem[];
  syncing?: boolean;
  isOnline?: boolean;
  onRefresh?: () => void;
  onCreateStatus: () => void;
  onOpenAuthorStatuses: (authorCode: string) => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  profile,
  statuses,
  syncing = false,
  isOnline = true,
  onRefresh,
  onCreateStatus,
  onOpenAuthorStatuses,
}) => {
  const { t } = useI18n();
  const now = Date.now();
  const myUpperCode = profile?.code.toUpperCase() ?? '';

  const groupedAuthors = useMemo(() => {
    const active = statuses.filter((s) => s.expiresAt > now);
    const map = new Map<
      string,
      {
        authorCode: string;
        authorName: string;
        authorPremium: boolean;
        count: number;
        latestAt: number;
        previewImage?: string;
        hasVideo?: boolean;
      }
    >();

    for (const s of active) {
      const code = s.authorCode.toUpperCase();
      const isMeAuthor = Boolean(myUpperCode && code === myUpperCode);
      const isPrem = Boolean(s.authorPremium || (isMeAuthor && profile?.isPremium));
      const photoPreview =
        s.mediaType === 'image' && s.mediaData ? s.mediaData : undefined;
      const isVideoStatus = Boolean(s.mediaType === 'video' && s.mediaData);
      const prev = map.get(code);
      if (!prev) {
        map.set(code, {
          authorCode: code,
          authorName: s.authorName || code,
          authorPremium: isPrem,
          count: 1,
          latestAt: s.createdAt,
          previewImage: photoPreview,
          hasVideo: isVideoStatus,
        });
      } else {
        prev.count += 1;
        prev.authorPremium = prev.authorPremium || isPrem;
        prev.hasVideo = Boolean(prev.hasVideo || isVideoStatus);
        if (s.createdAt >= prev.latestAt) {
          prev.latestAt = s.createdAt;
          if (photoPreview) {
            prev.previewImage = photoPreview;
          }
        } else if (!prev.previewImage && photoPreview) {
          prev.previewImage = photoPreview;
        }
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (myUpperCode && a.authorCode === myUpperCode) return -1;
      if (myUpperCode && b.authorCode === myUpperCode) return 1;
      return b.latestAt - a.latestAt;
    });
    return list;
  }, [statuses, now, myUpperCode, profile?.isPremium]);

  const myStatusCount =
    groupedAuthors.find((g) => myUpperCode && g.authorCode === myUpperCode)?.count ??
    0;

  return (
    <div className="border-b border-slate-100 dark:border-slate-800/80 px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-700 dark:text-slate-300">
          {t('status.title')}
        </span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums">
            {groupedAuthors.length > 0
              ? `${statuses.filter((s) => s.expiresAt > now).length} ${
                  statuses.filter((s) => s.expiresAt > now).length > 1
                    ? t('status.active_many')
                    : t('status.active_one')
                }`
              : t('status.ephemeral')}
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={!isOnline || syncing}
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-teal-700 dark:hover:text-teal-400 disabled:opacity-40 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar py-0.5">
        <button
          type="button"
          onClick={onCreateStatus}
          className="flex flex-col items-center gap-1 shrink-0 group min-w-[56px]"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-teal-600/60 bg-teal-50/70 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 group-hover:border-teal-600 group-hover:bg-teal-100/70 dark:group-hover:bg-teal-950/70 transition-colors">
            <Plus className="h-5 w-5" />
          </div>
          <span className="max-w-[60px] truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">
            {myStatusCount > 0 ? t('status.add') : t('status.mine')}
          </span>
        </button>

        {groupedAuthors.map((group) => {
          const isMe = Boolean(myUpperCode && group.authorCode === myUpperCode);
          const initials = group.authorName
            .split(' ')
            .map((w) => w[0])
            .slice(0, 2)
            .join('')
            .toUpperCase();

          return (
            <button
              key={group.authorCode}
              type="button"
              onClick={() => onOpenAuthorStatuses(group.authorCode)}
              className="flex flex-col items-center gap-1 shrink-0 min-w-[56px]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full p-0.5 ring-2 ring-teal-600 dark:ring-teal-500">
                <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-slate-900 dark:bg-slate-800 text-xs font-semibold text-white">
                  {group.previewImage ? (
                    <img
                      src={group.previewImage}
                      alt={group.authorName}
                      className="h-full w-full object-cover"
                    />
                  ) : group.hasVideo ? (
                    <Film className="h-4 w-4 text-teal-300" />
                  ) : (
                    initials || 'ON'
                  )}
                </div>
              </div>
              <span className="inline-flex max-w-[76px] items-center gap-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span className="truncate">
                  {isMe ? `${t('common.me')} (${group.count})` : group.authorName}
                </span>
                {group.authorPremium && <VerifiedBadge size="xs" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
