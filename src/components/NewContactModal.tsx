import React, { useState } from 'react';
import { AlertCircle, Lock, QrCode, UserPlus, X } from 'lucide-react';
import type { Contact } from '../types/messaging';
import { normalizeAccountName } from '../utils/fileHelpers';

interface NewContactModalProps {
  initialContact?: Contact | null;
  existingContacts: Contact[];
  myName: string;
  onSave: (data: {
    id?: string;
    name: string;
    code: string;
    note: string;
    passphrase: string;
  }) => void;
  onDelete?: () => void;
  onOpenScanner: () => void;
  onClose: () => void;
}

export const NewContactModal: React.FC<NewContactModalProps> = ({
  initialContact,
  existingContacts,
  myName,
  onSave,
  onDelete,
  onOpenScanner,
  onClose,
}) => {
  const [name, setName] = useState(initialContact?.name ?? '');
  const [code, setCode] = useState(initialContact?.code ?? '');
  const [note, setNote] = useState(initialContact?.note ?? '');
  const [passphrase, setPassphrase] = useState(initialContact?.passphrase ?? '');
  const [showAdvancedCipher, setShowAdvancedCipher] = useState(
    Boolean(initialContact?.passphrase)
  );
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const cleanCode = code.trim().toUpperCase();
    if (!trimmedName || !cleanCode) return;

    const norm = normalizeAccountName(trimmedName);
    if (normalizeAccountName(myName) === norm) {
      setErrorMsg('Ce nom est déjà utilisé par votre propre profil.');
      return;
    }

    const duplicate = existingContacts.find(
      (c) =>
        c.id !== initialContact?.id &&
        c.code.toUpperCase() !== cleanCode &&
        normalizeAccountName(c.name) === norm
    );
    if (duplicate) {
      setErrorMsg(
        `Le nom « ${trimmedName} » est déjà utilisé par le contact ${duplicate.code}. Choisissez un autre nom.`
      );
      return;
    }

    onSave({
      id: initialContact?.id,
      name: trimmedName,
      code: cleanCode,
      note: note.trim(),
      passphrase: showAdvancedCipher ? passphrase.trim() : '',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {initialContact ? 'Modifier le contact' : 'Nouveau contact'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!initialContact && (
          <button
            type="button"
            onClick={onOpenScanner}
            className="mt-4 w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            Scanner la carte QR d’un contact
          </button>
        )}

        <form onSubmit={handleSubmit} autoComplete="off" className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="contact-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Nom affiché (unique)
            </label>
            <input
              id="contact-name"
              type="text"
              required
              autoComplete="off"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrorMsg('');
              }}
              placeholder="Ex. Samira Benali"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="contact-code"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Identifiant Ondes
            </label>
            <input
              id="contact-code"
              type="text"
              required
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="OND-XXXX"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 font-mono text-sm uppercase text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Lock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Chiffrement par phrase secrète (optionnel)</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showAdvancedCipher) {
                    setShowAdvancedCipher(false);
                    setPassphrase('');
                  } else {
                    setShowAdvancedCipher(true);
                  }
                }}
                className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline shrink-0"
              >
                {showAdvancedCipher ? 'Désactiver' : 'Configurer'}
              </button>
            </div>
            {showAdvancedCipher ? (
              <div className="mt-2.5">
                <input
                  id="contact-passphrase"
                  name="ondes-contact-cipher-opt"
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Mot de passe partagé entre vous deux"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  Attention : votre contact devra saisir exactement cette même phrase pour lire vos messages.
                </p>
              </div>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Désactivé par défaut pour que vos messages soient lisibles immédiatement sans mot de passe.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Note locale
            </label>
            <input
              id="contact-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex. Équipe refuge nord"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {initialContact && onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                Supprimer le contact
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
