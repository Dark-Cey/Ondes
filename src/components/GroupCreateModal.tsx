import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Crown,
  Plus,
  Users,
  X,
} from 'lucide-react';
import type { Contact, GroupMember } from '../types/messaging';
import { VerifiedBadge } from './VerifiedBadge';

interface GroupCreateModalProps {
  isPremiumCertified: boolean;
  isOnline: boolean;
  contacts: Contact[];
  onCreateGroup: (
    name: string,
    members: GroupMember[]
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenPremium: () => void;
  onClose: () => void;
}

export const GroupCreateModal: React.FC<GroupCreateModalProps> = ({
  isPremiumCertified,
  isOnline,
  contacts,
  onCreateGroup,
  onOpenPremium,
  onClose,
}) => {
  const [groupName, setGroupName] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [manualCode, setManualCode] = useState('');
  const [manualMembers, setManualMembers] = useState<GroupMember[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const availableContacts = useMemo(
    () =>
      contacts.filter(
        (c) => !c.isGroup && c.code !== 'OND-GUIDE' && !c.code.startsWith('GRP-')
      ),
    [contacts]
  );

  const toggleContact = (code: string) => {
    const upper = code.toUpperCase();
    setSelectedCodes((prev) =>
      prev.includes(upper) ? prev.filter((c) => c !== upper) : [...prev, upper]
    );
  };

  const handleAddManualMember = () => {
    const clean = manualCode.trim().toUpperCase();
    if (!clean || clean === 'OND-GUIDE' || clean.startsWith('GRP-')) {
      setErrorMsg('Saisissez un code Ondes valide (ex. OND-7C2E).');
      return;
    }
    setErrorMsg('');
    if (!manualMembers.some((m) => m.code === clean)) {
      setManualMembers((prev) => [...prev, { code: clean, name: clean }]);
    }
    if (!selectedCodes.includes(clean)) {
      setSelectedCodes((prev) => [...prev, clean]);
    }
    setManualCode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');

    const cleanName = groupName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Donnez un nom d’au moins 2 caractères au groupe.');
      return;
    }

    const memberMap = new Map<string, GroupMember>();
    for (const code of selectedCodes) {
      const fromContacts = availableContacts.find(
        (c) => c.code.toUpperCase() === code
      );
      const fromManual = manualMembers.find((m) => m.code === code);
      if (fromContacts) {
        memberMap.set(code, {
          code,
          name: fromContacts.name,
          isPremium: fromContacts.isPremium,
        });
      } else if (fromManual) {
        memberMap.set(code, fromManual);
      }
    }

    if (memberMap.size < 1) {
      setErrorMsg('Sélectionnez au moins un contact à ajouter au groupe.');
      return;
    }

    setBusy(true);
    try {
      const res = await onCreateGroup(cleanName, Array.from(memberMap.values()));
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Impossible de créer le groupe.');
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Créer un groupe de discussion"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Nouveau groupe Ondes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Discussions & appels groupés réservés aux comptes Premium
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isPremiumCertified ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/35 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-100">
                <Crown className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Fonctionnalité Ondes Premium</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                La création de groupes de chat et le lancement d’appels groupés
                audio/vidéo sont réservés aux utilisateurs certifiés Ondes
                Premium.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPremium();
              }}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 transition-colors"
            >
              <Crown className="h-4 w-4" />
              <span>Activer le badge certifié Premium</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="group-name-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Nom du groupe
              </label>
              <input
                id="group-name-input"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Ex: Famille Brazza, Équipe Projet…"
                maxLength={48}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Ajouter par code Ondes
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="OND-XXXX"
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddManualMember}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Membres sélectionnés ({selectedCodes.length})
              </p>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {availableContacts.length === 0 && manualMembers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    Aucun contact disponible. Ajoutez un code OND-XXXX ci-dessus.
                  </p>
                ) : (
                  [
                    ...availableContacts.map((c) => ({
                      code: c.code.toUpperCase(),
                      name: c.name,
                      isPremium: c.isPremium,
                    })),
                    ...manualMembers.filter(
                      (m) =>
                        !availableContacts.some(
                          (c) => c.code.toUpperCase() === m.code
                        )
                    ),
                  ].map((member) => {
                    const checked = selectedCodes.includes(member.code);
                    return (
                      <button
                        key={member.code}
                        type="button"
                        onClick={() => toggleContact(member.code)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          checked
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {member.name}
                            </span>
                            {member.isPremium && <VerifiedBadge size="xs" />}
                          </div>
                          <p className="font-mono text-[11px] text-slate-500">
                            {member.code}
                          </p>
                        </div>
                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            checked
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || !isOnline}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              <Users className="h-4 w-4" />
              <span>
                {busy
                  ? 'Création du groupe…'
                  : !isOnline
                  ? 'Connexion requise pour créer un groupe'
                  : 'Créer le groupe'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
