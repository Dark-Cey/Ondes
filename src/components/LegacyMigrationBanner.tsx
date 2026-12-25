import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import type { Contact, UserProfile } from '../types/messaging';
import { buildAccountMigrationUrl } from '../utils/accountMigration';

const NEW_ONDES_URL = 'https://ondes-768g.onrender.com';
const DISMISS_KEY = 'ondes_legacy_redirect_dismissed_v2';

interface LegacyMigrationBannerProps {
  profile?: UserProfile | null;
  contacts?: Contact[];
}

function isLegacyAiStudioHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.trim().toLowerCase();
  if (!host) return false;
  if (
    host.endsWith('.onrender.com') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  ) {
    return false;
  }
  return (
    host.startsWith('ais-pre-') ||
    host === 'ai.studio' ||
    host.endsWith('.ai.studio')
  );
}

export const LegacyMigrationBanner: React.FC<LegacyMigrationBannerProps> = ({
  profile,
  contacts = [],
}) => {
  const [minimized, setMinimized] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [copied, setCopied] = useState(false);

  const hasAccountToKeep = Boolean(
    profile?.code &&
      profile.code.toUpperCase() !== 'OND-GUIDE' &&
      profile.syncKey &&
      profile.syncKey.trim().length >= 6
  );

  const migrationUrl = useMemo(
    () =>
      hasAccountToKeep
        ? buildAccountMigrationUrl(NEW_ONDES_URL, profile, contacts)
        : NEW_ONDES_URL,
    [hasAccountToKeep, profile, contacts]
  );

  if (!isLegacyAiStudioHost()) {
    return null;
  }

  const handleMinimize = () => {
    setMinimized(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage restriction
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(migrationUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard restriction
    }
  };

  if (minimized) {
    return (
      <div
        role="region"
        aria-label="Nouvelle adresse officielle d’Ondes"
        className="sticky top-0 z-50 flex w-full shrink-0 items-center justify-between gap-2 border-b border-teal-700/25 bg-teal-700 px-3 py-2 text-white shadow-sm dark:border-teal-500/30 dark:bg-teal-900 sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-teal-200" />
          <p className="truncate font-medium">
            {hasAccountToKeep ? (
              <>
                <span className="font-semibold">Nouvelle adresse :</span> ouvrez
                Ondes en gardant votre compte {profile?.code}.
              </>
            ) : (
              <>
                <span className="font-semibold">Version remplacée :</span>{' '}
                installez le nouveau Ondes et supprimez cette ancienne icône.
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={migrationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 shadow-xs transition-colors hover:bg-teal-50 whitespace-nowrap"
          >
            <span>{hasAccountToKeep ? 'Garder mon compte' : 'Remplacer maintenant'}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </a>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            aria-label="Afficher les instructions de remplacement"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-teal-100 transition-colors hover:bg-teal-600/70 hover:text-white"
          >
            <X className="h-4 w-4 rotate-45" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ondes-migration-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 space-y-4">
        <div className="flex items-start gap-3.5">
          <img
            src="/icon.svg"
            alt="Ondes"
            className="h-12 w-12 shrink-0 rounded-2xl shadow-sm"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0 space-y-1">
            <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
              <Sparkles className="h-3 w-3" />
              Mise à jour officielle
            </span>
            <h2
              id="ondes-migration-title"
              className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
            >
              Passez au nouveau Ondes sans changer de compte
            </h2>
          </div>
        </div>

        <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            Cette adresse est désormais remplacée par{' '}
            <span className="font-semibold text-teal-700 dark:text-teal-400 break-all">
              {NEW_ONDES_URL}
            </span>
            .
          </p>

          {hasAccountToKeep && profile && (
            <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/80 p-3 text-xs text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-100">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-teal-700 dark:text-teal-400" />
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold truncate">
                  Compte conservé : {profile.name} ({profile.code})
                </p>
                <p className="text-teal-800/90 dark:text-teal-200/90">
                  Votre même compte, votre badge et vos contacts sont transférés
                  automatiquement en un clic.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Comment faire en 10 secondes :
            </p>
            <p>
              1. Cliquez ci-dessous pour ouvrir la nouvelle adresse{' '}
              {hasAccountToKeep
                ? 'avec votre même compte déjà prêt.'
                : 'et l’installer.'}
            </p>
            <p>
              2. {hasAccountToKeep
                ? 'Ajoutez la nouvelle application à votre écran d’accueil (si vous utilisiez Google, vos sauvegardes restent liées à la même adresse).'
                : 'Connectez-vous avec votre compte habituel pour retrouver vos discussions et contacts.'}
            </p>
            <p className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium pt-0.5">
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                3. Supprimez cette ancienne icône de votre téléphone ou PC.
              </span>
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <a
            href={migrationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-800"
          >
            <span>
              {hasAccountToKeep
                ? 'Ouvrir Ondes avec mon compte'
                : 'Ouvrir & installer le nouveau Ondes'}
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0" />
          </a>

          <button
            type="button"
            onClick={handleCopyLink}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <span>Lien personnel copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>
                  {hasAccountToKeep
                    ? 'Copier mon lien personnel de transfert'
                    : 'Copier le nouveau lien'}
                </span>
              </>
            )}
          </button>

          {hasAccountToKeep && (
            <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
              Lien privé : ne le partagez pas avec quelqu’un d’autre.
            </p>
          )}
        </div>

        <div className="border-t border-slate-100 pt-3 text-center dark:border-slate-800">
          <button
            type="button"
            onClick={handleMinimize}
            className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-700 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
          >
            Accéder temporairement à l’ancienne version
          </button>
        </div>
      </div>
    </div>
  );
};
