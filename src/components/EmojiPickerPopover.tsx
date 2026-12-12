import React, { useEffect, useRef, useState } from 'react';
import { Clock, Coffee, Heart, Smile, Sparkles, X } from 'lucide-react';

interface EmojiPickerPopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
}

type EmojiCategoryId = 'recent' | 'smileys' | 'gestures' | 'objects' | 'symbols';

const RECENT_EMOJIS_STORAGE_KEY = 'ondes_recent_emojis_v1';

const DEFAULT_RECENT_EMOJIS = [
  '😂',
  '❤️',
  '🔥',
  '👍',
  '😍',
  '🙏',
  '😭',
  '😊',
  '🥳',
  '👏',
  '💯',
  '😎',
  '✨',
  '🤝',
  '🫶',
  '😅',
];

const EMOJI_CATEGORIES: Array<{
  id: EmojiCategoryId;
  label: string;
  emojis: string[];
}> = [
  {
    id: 'smileys',
    label: 'Visages',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😗', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑',
      '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑',
      '😶', '😏', '😒', '🙄', '😬', '😌', '😔', '😪',
      '😴', '😷', '🤒', '🤕', '🥳', '😎', '🤓', '🧐',
      '😕', '😟', '🙁', '😮', '😯', '😲', '😳', '🥺',
      '😦', '😨', '😰', '😥', '😢', '😭', '😱', '😤',
      '😡', '😠', '🤬', '🤯', '😇', '🥹', '🫠', '🫡',
    ],
  },
  {
    id: 'gestures',
    label: 'Gestes & Cœurs',
    emojis: [
      '👋', '🤚', '🖐️', '✋', '👌', '🤌', '🤏', '✌️',
      '🤞', '🫰', '🤟', '🤘', '🤙', '👈', '👉', '👆',
      '👇', '☝️', '👍', '👎', '✊', '👊', '🤛', '🤜',
      '👏', '🙌', '🫶', '👐', '🤲', '🤝', '🙏', '💪',
      '❤️', '🧡', '💛', '💚', '🩵', '💙', '💜', '🖤',
      '🤍', '🤎', '💔', '❤️‍🔥', '💕', '💞', '💓', '💗',
      '💖', '💘', '💝', '💋', '💯', '💢', '💥', '💫',
    ],
  },
  {
    id: 'objects',
    label: 'Fête & Vie',
    emojis: [
      '🔥', '✨', '🎉', '🎊', '🎈', '🎁', '🏆', '🥇',
      '🎵', '🎶', '🎤', '🎧', '🎬', '📸', '📱', '💻',
      '☕', '🍵', '🥤', '🍕', '🍔', '🍟', '🍗', '🍰',
      '🍫', '🍎', '🍉', '🥭', '🍌', '🥐', '🍲', '🥂',
      '🚗', '✈️', '🚀', '⚽', '🏀', '🎮', '📚', '💡',
    ],
  },
  {
    id: 'symbols',
    label: 'Nature & Signes',
    emojis: [
      '☀️', '🌤️', '⛅', '🌧️', '⛈️', '🌈', '🌙', '⭐',
      '🌟', '⚡', '🌸', '🌹', '🌻', '🌴', '🍀', '🦋',
      '✅', '❌', '⚠️', '❓', '❗', '💬', '💭', '🔔',
      '🔒', '🔓', '📍', '📌', '🕒', '📅', '🆗', '🆕',
    ],
  },
];

function readRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return DEFAULT_RECENT_EMOJIS;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0
      );
      if (valid.length > 0) {
        return valid.slice(0, 24);
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RECENT_EMOJIS;
}

function saveRecentEmoji(emoji: string): string[] {
  const prev = readRecentEmojis();
  const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 24);
  try {
    localStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  anchorRef,
  onSelectEmoji,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeCategory, setActiveCategory] = useState<EmojiCategoryId>('smileys');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() =>
    readRecentEmojis()
  );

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

  const activeCategoryMeta = EMOJI_CATEGORIES.find(
    (c) => c.id === activeCategory
  );
  const displayedEmojis =
    activeCategory === 'recent'
      ? recentEmojis
      : activeCategoryMeta?.emojis ?? [];
  const activeTitle =
    activeCategory === 'recent'
      ? 'Récents'
      : activeCategoryMeta?.label ?? 'Émojis';

  const handlePick = (emoji: string) => {
    setRecentEmojis(saveRecentEmoji(emoji));
    onSelectEmoji(emoji);
  };

  const tabItems: Array<{
    id: EmojiCategoryId;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'recent',
      label: 'Récents',
      icon: <Clock className="h-4 w-4" strokeWidth={2.2} />,
    },
    {
      id: 'smileys',
      label: 'Visages',
      icon: <Smile className="h-4 w-4" strokeWidth={2.2} />,
    },
    {
      id: 'gestures',
      label: 'Gestes & Cœurs',
      icon: <Heart className="h-4 w-4" strokeWidth={2.2} />,
    },
    {
      id: 'objects',
      label: 'Fête & Vie',
      icon: <Coffee className="h-4 w-4" strokeWidth={2.2} />,
    },
    {
      id: 'symbols',
      label: 'Nature & Signes',
      icon: <Sparkles className="h-4 w-4" strokeWidth={2.2} />,
    },
  ];

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Sélecteur d’émojis"
      className="absolute bottom-full left-0 right-0 sm:left-auto sm:right-0 sm:w-[348px] mb-2 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/15 dark:shadow-black/50 overflow-hidden"
    >
      {/* Category Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2 bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-1">
          {tabItems.map((tab) => {
            const isActive = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-label={tab.label}
                title={tab.label}
                onClick={() => setActiveCategory(tab.id)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {tab.icon}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer les émojis"
          title="Fermer"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>

      {/* Category Label */}
      <div className="px-3 pt-2 pb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          {activeTitle}
        </span>
      </div>

      {/* Emoji Grid */}
      <div className="max-h-56 overflow-y-auto px-2 pb-2.5">
        <div className="grid grid-cols-7 sm:grid-cols-8 gap-0.5">
          {displayedEmojis.map((emoji, index) => (
            <button
              key={`${activeCategory}-${emoji}-${index}`}
              type="button"
              onClick={() => handlePick(emoji)}
              aria-label={`Insérer l’émoji ${emoji}`}
              className="flex min-h-[44px] sm:min-h-[38px] w-full items-center justify-center rounded-xl text-[22px] leading-none hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-transform"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
