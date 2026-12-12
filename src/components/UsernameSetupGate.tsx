import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { Contact, UserProfile } from '../types/messaging';
import {
  isPlaceholderOndesName,
  normalizeAccountName,
} from '../utils/fileHelpers';

interface UsernameSetupGateProps {
  profile: UserProfile;
  contacts: Contact[];
  isOnline: boolean;
  onSaveUsername: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
}

export const UsernameSetupGate: React.FC<UsernameSetupGateProps> = ({
  profile,
  contacts,
  isOnline,
  onSaveUsername,
  onSignOut,
}) => {
  const initialSuggested = !isPlaceholderOndesName(profile.name)
    ? profile.name.trim()
    : '';

  const [username, setUsername] = useState(initialSuggested);
  const [nameStatus, setNameStatus] = useState<{
    checking: boolean;
    available: boolean;
    message?: string;
  }>({ checking: false, available: true });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const trimmed = username.trim();
    const norm = normalizeAccountName(trimmed);
    setErrorMsg('');

    if (!trimmed) {
      setNameStatus({
        checking: false,
        available: false,
      });
      return;
    }

    if (norm.length < 2) {
      setNameStatus({
        checking: false,
        available: false,
        message: 'Minimum 2 caractères requis.',
      });
      return;
    }

    if (isPlaceholderOndesName(trimmed)) {
      setNameStatus({
        checking: false,
        available: false,
        message: 'Choisissez un vrai nom d’utilisateur plutôt qu’un code temporaire.',
      });
      return;
    }

    const localCollision = contacts.find(
      (c) =>
        c.code.toUpperCase() !== profile.code.toUpperCase() &&
        normalizeAccountName(c.name) === norm
    );
    if (localCollision) {
      setNameStatus({
        checking: false,
        available: false,
        message: `Ce nom est déjà utilisé par votre contact ${localCollision.code}.`,
      });
      return;
    }

    if (!isOnline) {
      setNameStatus({ checking: false, available: true });
      return;
    }

    let cancelled = false;
    setNameStatus({ checking: true, available: false });

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/accounts/check-name?name=${encodeURIComponent(
            trimmed
          )}&code=${encodeURIComponent(profile.code)}`
        );
        const data = (await res.json()) as {
          available: boolean;
          reason?: string;
        };
        if (!cancelled) {
          setNameStatus({
            checking: false,
            available: data.available,
            message: data.reason,
          });
        }
      } catch {
        if (!cancelled) {
          setNameStatus({ checking: false, available: true });
        }
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, contacts, isOnline, profile.code]);

  const trimmed = username.trim();
  const canSubmit =
    trimmed.length >= 2 &&
    !isPlaceholderOndesName(trimmed) &&
    nameStatus.available &&
    !nameStatus.checking &&
    !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSaving(true);
    setErrorMsg('');
    const result = await onSaveUsername(trimmed);
    setSaving(false);

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Impossible d’enregistrer ce nom d’utilisateur.');
    }
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center ondes-canvas-bg p-4 sm:p-6 overflow-y-auto">
      <main
        aria-label="Choisir votre nom d’utilisateur Ondes"
        className="w-full max-w-md rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xl my-auto"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt="Logo Ondes"
              className="h-10 w-10 rounded-xl shadow-xs shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                Dernière étape
              </span>
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Votre nom d’utilisateur
              </h1>
            </div>
          </div>
          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
            {profile.code}
          </span>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Bienvenue sur Ondes ! Avant d’accéder à vos discussions, renseignez le nom d’utilisateur unique qui sera affiché à vos contacts.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="signup-username-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Nom d’utilisateur
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                id="signup-username-input"
                type="text"
                autoFocus
                maxLength={48}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ex. Marie, Lucas_242, Alex..."
                className="w-full min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
            </div>

            {trimmed.length > 0 && nameStatus.checking && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>Vérification de la disponibilité…</span>
              </p>
            )}
            {trimmed.length > 0 && !nameStatus.checking && !nameStatus.available && nameStatus.message && (
              <p className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{nameStatus.message}</span>
              </p>
            )}
            {trimmed.length >= 2 && !nameStatus.checking && nameStatus.available && (
              <p className="flex items-center gap-1.5 text-xs text-teal-700 dark:text-teal-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Ce nom d’utilisateur est disponible.</span>
              </p>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-45 transition-colors"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>Enregistrement…</span>
              </>
            ) : (
              <>
                <span>Accéder à Ondes</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>Modifiable plus tard dans Mon profil</span>
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-[36px] items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Changer de compte</span>
          </button>
        </div>
      </main>
    </div>
  );
};
