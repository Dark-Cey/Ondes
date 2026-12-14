import React, { useState } from 'react';
import { ArrowUpRight, Sparkles, X } from 'lucide-react';

const NEW_ONDES_URL = 'https://ondes-768g.onrender.com';
const DISMISS_KEY = 'ondes_legacy_redirect_dismissed_v1';

function isLegacyAiStudioHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.trim().toLowerCase();
  if (!host) return false;
  if (host.endsWith('.onrender.com') || host === 'localhost' || host === '127.0.0.1') {
    return false;
  }
  return (
    host.startsWith('ais-pre-') ||
    host === 'ai.studio' ||
    host.endsWith('.ai.studio')
  );
}

export const LegacyMigrationBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || !isLegacyAiStudioHost()) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage restriction
    }
  };

  return (
    <div
      role="region"
      aria-label="Nouvelle adresse officielle d’Ondes"
      className="sticky top-0 z-50 flex w-full shrink-0 items-center justify-between gap-2 border-b border-teal-700/25 bg-teal-700 px-3 py-2 text-white shadow-sm dark:border-teal-500/30 dark:bg-teal-900 sm:px-5"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
        <Sparkles className="h-4 w-4 shrink-0 text-teal-200" />
        <p className="truncate font-medium">
          <span className="font-semibold">Ondes déménage :</span> retrouvez votre compte Google et vos contacts sur la nouvelle adresse officielle.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <a
          href={NEW_ONDES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 shadow-xs transition-colors hover:bg-teal-50 whitespace-nowrap"
        >
          <span>Ouvrir le nouveau site</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        </a>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Fermer le message"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-teal-100 transition-colors hover:bg-teal-600/70 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
