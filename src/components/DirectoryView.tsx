import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookUser,
  Check,
  Copy,
  Edit3,
  Lock,
  MessageSquare,
  Plus,
  QrCode,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Contact } from '../types/messaging';
import { normalizeAccountName } from '../utils/fileHelpers';
import { useI18n } from '../utils/i18n';
import { VerifiedBadge } from './VerifiedBadge';

interface DirectoryViewProps {
  myCode: string;
  myName: string;
  contacts: Contact[];
  onSaveContact: (data: {
    id?: string;
    name: string;
    code: string;
    note: string;
    passphrase: string;
  }) => Promise<void>;
  onOpenContact: (contact: Contact) => void;
  onEditContact: (contact: Contact) => void;
  onDeleteContact: (contactId: string) => Promise<void>;
  onOpenScanner: () => void;
}

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  myCode,
  myName,
  contacts,
  onSaveContact,
  onOpenContact,
  onEditContact,
  onDeleteContact,
  onOpenScanner,
}) => {
  const { locale, t } = useI18n();
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const ondesContacts = useMemo(() => {
    const list = contacts.filter(
      (c) => !c.isGroup && c.code.toUpperCase() !== 'OND-GUIDE'
    );
    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
    );
  }, [contacts, locale]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ondesContacts;
    return ondesContacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.note ?? '').toLowerCase().includes(q)
    );
  }, [ondesContacts, search]);

  const handleCopyCode = async (targetCode: string) => {
    try {
      await navigator.clipboard.writeText(targetCode);
      setCopiedCode(targetCode);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === targetCode ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');

    const trimmedName = name.trim();
    let cleanCode = code.trim().toUpperCase();
    if (cleanCode && !cleanCode.startsWith('OND-') && /^[A-Z0-9]{4,8}$/.test(cleanCode)) {
      cleanCode = `OND-${cleanCode}`;
    }

    if (!trimmedName || trimmedName.length < 2) {
      setFormError('Entrez un nom d’au moins 2 caractères.');
      return;
    }
    if (!/^OND-[A-Z0-9-]{3,}$/.test(cleanCode)) {
      setFormError('Entrez un identifiant Ondes valide (ex. OND-7K9P).');
      return;
    }
    if (cleanCode === myCode.toUpperCase()) {
      setFormError('Vous ne pouvez pas enregistrer votre propre code Ondes.');
      return;
    }
    if (normalizeAccountName(trimmedName) === normalizeAccountName(myName)) {
      setFormError('Ce nom est déjà utilisé par votre propre profil.');
      return;
    }

    const existingSameCode = contacts.find(
      (c) => c.code.toUpperCase() === cleanCode
    );
    if (existingSameCode) {
      setFormError(
        `Le code ${cleanCode} est déjà enregistré sous « ${existingSameCode.name} ».`
      );
      return;
    }

    const duplicateName = contacts.find(
      (c) =>
        c.code.toUpperCase() !== cleanCode &&
        normalizeAccountName(c.name) === normalizeAccountName(trimmedName)
    );
    if (duplicateName) {
      setFormError(
        `Le nom « ${trimmedName} » est déjà utilisé par ${duplicateName.code}.`
      );
      return;
    }

    setSaving(true);
    try {
      await onSaveContact({
        name: trimmedName,
        code: cleanCode,
        note: note.trim(),
        passphrase: '',
      });
      setName('');
      setCode('');
      setNote('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 overflow-y-auto pb-20 lg:pb-8">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 space-y-5 lg:space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <BookUser className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('dir.title')}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {ondesContacts.length === 0
                  ? 'Enregistrez vos correspondants avec leur identifiant OND-XXXX pour les retrouver en un clic dans vos discussions.'
                  : `${ondesContacts.length} contact${
                      ondesContacts.length > 1 ? 's' : ''
                    } OND enregistré${ondesContacts.length > 1 ? 's' : ''} · Mon code : ${myCode}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>{t('header.scan_qr')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setFormError('');
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              <span>{showAddForm ? t('common.close') : t('dir.new_contact')}</span>
            </button>
          </div>
        </div>

        {/* Formulaire d'enregistrement rapide d'un contact OND */}
        {(showAddForm || ondesContacts.length === 0) && (
          <form
            onSubmit={handleQuickAdd}
            className="rounded-2xl border border-teal-200/80 dark:border-teal-800/60 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Plus className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>{t('dir.add_title')}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Format OND-XXXX
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="dir-contact-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('dir.name_label')}
                </label>
                <input
                  id="dir-contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError('');
                  }}
                  placeholder="Ex. Sarah Mbemba"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="dir-contact-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('dir.code_label')}
                </label>
                <input
                  id="dir-contact-code"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setFormError('');
                  }}
                  placeholder="OND-7K9P"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 font-mono text-sm uppercase text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="dir-contact-note"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('dir.note_label')}
                </label>
                <input
                  id="dir-contact-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex. Camarade de classe"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                />
              </div>
            </div>

            {formError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? t('common.saving') : t('dir.save_btn')}</span>
              </button>
            </div>
          </form>
        )}

        {/* Barre de recherche */}
        {ondesContacts.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('dir.search_placeholder')}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none shadow-xs"
            />
          </div>
        )}

        {/* Liste des contacts OND */}
        {filteredContacts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 p-8 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              {ondesContacts.length === 0
                ? t('dir.empty_title')
                : 'Aucun contact ne correspond à cette recherche'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {ondesContacts.length === 0
                ? 'Ajoutez les identifiants OND-XXXX de vos amis ou camarades ci-dessus pour les retrouver immédiatement dans Discussions.'
                : 'Essayez un autre nom ou identifiant OND.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredContacts.map((contact) => {
              const initials = contact.name
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();
              const isConfirmingDelete = confirmDeleteId === contact.id;

              return (
                <div
                  key={contact.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-display text-xs font-bold border border-teal-200/70 dark:border-teal-800/60">
                        {initials || 'ON'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {contact.name}
                          </h2>
                          {contact.isPremium && <VerifiedBadge size="xs" />}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {contact.code}
                          </span>
                          {contact.passphrase && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <Lock className="h-3 w-3 text-teal-600" />
                              AES-256
                            </span>
                          )}
                        </div>
                        {contact.note && (
                          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                            {contact.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCode(contact.code)}
                      aria-label={`Copier le code ${contact.code}`}
                      title="Copier le code OND"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      {copiedCode === contact.code ? (
                        <>
                          <Check className="h-3 w-3 text-teal-600" />
                          <span>{t('common.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{t('common.copy')}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenContact(contact)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>{t('dir.chat_btn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditContact(contact)}
                      aria-label={`${t('common.edit')} ${contact.name}`}
                      title={t('common.edit')}
                      className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    {isConfirmingDelete ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteContact(contact.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[42px] rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 shrink-0"
                      >
                        {t('common.confirm')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(contact.id)}
                        aria-label={`Supprimer ${contact.name}`}
                        title="Supprimer ce contact"
                        className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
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
