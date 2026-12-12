import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Palette,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { AppThemeId, UserProfile } from '../types/messaging';
import { APP_THEMES } from '../utils/themes';
import { VerifiedBadge } from './VerifiedBadge';

interface AdminCertRequest {
  id: string;
  code: string;
  name: string;
  payerPhone: string;
  transactionRef: string;
  amountFcfa: number;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: number;
}

interface PremiumModalProps {
  profile: UserProfile;
  isOnline: boolean;
  activeTheme: AppThemeId;
  onChangeTheme: (themeId: AppThemeId) => Promise<{ ok: boolean; error?: string }>;
  onVerifyPasscode: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onSubmitMobileMoney: (
    payerPhone: string,
    transactionRef: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRefreshStatus: () => Promise<void>;
  onToggleBadgeVisibility: (visible: boolean) => Promise<void>;
  onClose: () => void;
}

const MOMO_NUMBER = '+242 06 428 33 08';
const MOMO_PRICE_LABEL = '1 500 FCFA / mois';

const PREMIUM_PERKS = [
  {
    icon: ShieldCheck,
    title: 'Badge certifié à côté de votre nom',
    desc: 'Votre sceau bleu certifié apparaît dans vos discussions, vos statuts 24h et chez tous vos contacts.',
  },
  {
    icon: Users,
    title: 'Groupes de chat & Appels groupés',
    desc: 'Créez des groupes de discussion et lancez des appels audio ou vidéo avec plusieurs contacts (réservé Premium).',
  },
  {
    icon: Video,
    title: 'Appels Audio & Vidéo directs',
    desc: 'Passez des appels vocaux et vidéo fluides chiffrés avec vos correspondants Ondes.',
  },
  {
    icon: Palette,
    title: '6 thèmes exclusifs de l’application',
    desc: 'Personnalisez toute l’interface Ondes (Océan Azur, Indigo Royal, Ambre Doré, Corail Rubis, Graphite) en mode clair ou sombre.',
  },
  {
    icon: Sparkles,
    title: 'Studio vocal & accusés de réception',
    desc: 'Modulateur de voix 5 effets, dessins express et alertes de réception en temps réel.',
  },
];

export const PremiumModal: React.FC<PremiumModalProps> = ({
  profile,
  isOnline,
  activeTheme,
  onChangeTheme,
  onVerifyPasscode,
  onSubmitMobileMoney,
  onRefreshStatus,
  onToggleBadgeVisibility,
  onClose,
}) => {
  const isNotExpired =
    !profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now();
  const isCertified = Boolean(profile.certificationMethod && isNotExpired);
  const badgeVisible = Boolean(profile.isPremium && isCertified);

  const [stepMode, setStepMode] = useState<'code' | 'momo'>(() =>
    profile.premiumRequest?.status === 'pending' ? 'momo' : 'code'
  );
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);

  const [payerPhone, setPayerPhone] = useState(profile.authPhone ?? '+242 ');
  const [transactionRef, setTransactionRef] = useState('');

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedField, setCopiedField] = useState<'momo' | 'code' | null>(null);

  // Espace admin pour valider les dépôts Mobile Money reçus sur +242 06 428 33 08
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [adminRequests, setAdminRequests] = useState<AdminCertRequest[] | null>(
    null
  );
  const [adminUserStats, setAdminUserStats] = useState<{
    totalRegisteredUsers: number;
    recent24hUsers: number;
    certifiedPremiumCount: number;
    breakdown: { google: number; email: number; phone: number; syncedProfiles: number };
  } | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');

  const refreshStatusRef = React.useRef(onRefreshStatus);
  refreshStatusRef.current = onRefreshStatus;

  useEffect(() => {
    if (isOnline) {
      void refreshStatusRef.current();
    }
  }, [isOnline]);

  const handleCopy = async (text: string, field: 'momo' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (!passcode.trim()) {
      setErrorMsg('Saisissez le code de certification.');
      return;
    }

    setBusy(true);
    try {
      const res = await onVerifyPasscode(passcode.trim());
      if (!res.ok) {
        setErrorMsg(
          res.error ??
            `Code incorrect. Sans code, réglez ${MOMO_PRICE_LABEL} par Mobile Money au ${MOMO_NUMBER}.`
        );
      } else {
        setPasscode('');
        setSuccessMsg('Code validé · Badge certifié activé !');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMomoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (payerPhone.replace(/\D/g, '').length < 7) {
      setErrorMsg('Indiquez le numéro Mobile Money utilisé pour le paiement.');
      return;
    }
    if (transactionRef.trim().length < 4) {
      setErrorMsg('Indiquez la référence de transaction Mobile Money reçue par SMS.');
      return;
    }

    setBusy(true);
    try {
      const res = await onSubmitMobileMoney(
        payerPhone.trim(),
        transactionRef.trim()
      );
      if (!res.ok) {
        setErrorMsg(
          res.error ?? 'Impossible d’enregistrer la demande de paiement.'
        );
      } else {
        setTransactionRef('');
        setSuccessMsg(
          'Demande enregistrée ! Votre badge sera activé dès validation du dépôt de 1 500 FCFA.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (refreshing || !isOnline) return;
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onToggleBadgeVisibility(!badgeVisible);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadAdminRequests = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminBusy || !adminCode.trim()) return;
    setAdminBusy(true);
    setAdminError('');
    try {
      const trimmedPasscode = adminCode.trim();
      const [resp, statsResp] = await Promise.all([
        fetch('/api/premium/admin/requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: trimmedPasscode }),
        }),
        fetch('/api/owner/stats', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: trimmedPasscode }),
        }),
      ]);
      const data = (await resp.json()) as {
        ok?: boolean;
        requests?: AdminCertRequest[];
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setAdminError(data.error ?? 'Code administrateur incorrect.');
        return;
      }
      setAdminRequests(data.requests ?? []);
      if (statsResp.ok) {
        const stData = (await statsResp.json()) as {
          ok?: boolean;
          totalRegisteredUsers?: number;
          recent24hUsers?: number;
          certifiedPremiumCount?: number;
          breakdown?: { google: number; email: number; phone: number; syncedProfiles: number };
        };
        if (stData.ok) {
          setAdminUserStats({
            totalRegisteredUsers: stData.totalRegisteredUsers ?? 0,
            recent24hUsers: stData.recent24hUsers ?? 0,
            certifiedPremiumCount: stData.certifiedPremiumCount ?? 0,
            breakdown: stData.breakdown ?? {
              google: 0,
              email: 0,
              phone: 0,
              syncedProfiles: 0,
            },
          });
        }
      }
    } catch {
      setAdminError('Connexion impossible pour charger les demandes.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminReview = async (
    requestId: string,
    action: 'approve' | 'reject'
  ) => {
    if (adminBusy || !adminCode.trim()) return;
    setAdminBusy(true);
    setAdminError('');
    try {
      const resp = await fetch('/api/premium/admin/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode: adminCode.trim(),
          requestId,
          action,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        request?: AdminCertRequest;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.request) {
        setAdminError(data.error ?? 'Action impossible.');
        return;
      }
      setAdminRequests((prev) =>
        prev
          ? prev.map((item) => (item.id === requestId ? data.request! : item))
          : null
      );
      await onRefreshStatus();
    } catch {
      setAdminError('Erreur réseau lors de la validation.');
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Certification Ondes Premium"
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Badge certifié Ondes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isCertified
                  ? 'Certification active sur votre compte'
                  : `${MOMO_PRICE_LABEL} via Mobile Money ou code d’accès`}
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

        {/* Aperçu du nom avec badge certifié */}
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Aperçu de votre profil public
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-700 font-display text-sm font-bold text-white">
                {profile.name
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase() || 'ON'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    {profile.name}
                  </span>
                  {badgeVisible && <VerifiedBadge size="md" />}
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {profile.code} ·{' '}
                  {badgeVisible
                    ? 'Badge certifié actif'
                    : isCertified
                    ? 'Certification active · Badge masqué'
                    : 'Non certifié'}
                </p>
              </div>
            </div>
            {!badgeVisible && (
              <div className="hidden sm:flex items-center gap-1 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/40 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 shrink-0">
                <span>Aperçu :</span>
                <VerifiedBadge size="xs" />
              </div>
            )}
            {badgeVisible && (
              <div className="hidden sm:flex items-center gap-1.5 text-sky-600 dark:text-sky-400 text-xs font-semibold shrink-0">
                <PhoneCall className="h-3.5 w-3.5" />
                <span>HD</span>
              </div>
            )}
          </div>
        </div>

        {successMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {isCertified ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 p-4 text-xs text-sky-900 dark:text-sky-100 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>
                    {profile.certificationMethod === 'mobile_money'
                      ? 'Abonnement Mobile Money actif (1 500 FCFA / mois)'
                      : 'Certification activée sur votre compte Ondes'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={refreshing || !isOnline}
                  onClick={handleRefresh}
                  title="Vérifier l'état de certification sur le serveur"
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 dark:border-sky-700 bg-white/80 dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                  />
                  <span>Vérifier</span>
                </button>
              </div>
              {profile.certificationMethod === 'mobile_money' &&
                profile.premiumExpiresAt && (
                  <p className="text-[11px] text-sky-700 dark:text-sky-300 pl-6">
                    Valable jusqu’au{' '}
                    {new Date(profile.premiumExpiresAt).toLocaleDateString(
                      'fr-FR',
                      {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                      }
                    )}
                  </p>
                )}
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleToggleVisibility}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {busy
                ? 'Mise à jour…'
                : badgeVisible
                ? 'Masquer mon badge certifié'
                : 'Réafficher mon badge certifié'}
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Sélecteur Code secret / Paiement Mobile Money */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => {
                  setStepMode('code');
                  setErrorMsg('');
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-colors ${
                  stepMode === 'code'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>J’ai un code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStepMode('momo');
                  setErrorMsg('');
                }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-semibold transition-colors ${
                  stepMode === 'momo'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Payer 1 500 FCFA</span>
              </button>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {stepMode === 'code' ? (
              <form onSubmit={handlePasscodeSubmit} className="space-y-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3">
                  <div>
                    <label
                      htmlFor="cert-passcode"
                      className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      Code de certification
                    </label>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Entrez le mot de passe de certification pour activer votre
                      badge gratuitement, ou passez par Mobile Money (1 500
                      FCFA/mois).
                    </p>
                  </div>

                  <div className="relative">
                    <input
                      id="cert-passcode"
                      type={showPasscode ? 'text' : 'password'}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Saisissez le code de certification"
                      autoComplete="off"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 pr-11 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={
                        showPasscode ? 'Masquer le code' : 'Afficher le code'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPasscode ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !isOnline}
                    className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {busy
                        ? 'Vérification…'
                        : !isOnline
                        ? 'Connexion requise pour vérifier'
                        : 'Valider le code & activer le badge'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setStepMode('momo');
                    setErrorMsg('');
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors"
                >
                  Je n’ai pas le code · Payer 1 500 FCFA / mois par Mobile Money
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                {/* Instructions Mobile Money */}
                <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-950 dark:text-amber-100">
                      Paiement Mobile Money
                    </span>
                    <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-900 dark:text-amber-200">
                      {MOMO_PRICE_LABEL}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-amber-200/70 dark:border-amber-900/40">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          Numéro Mobile Money à payer
                        </p>
                        <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                          {MOMO_NUMBER}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(MOMO_NUMBER, 'momo')}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedField === 'momo' ? (
                          <Check className="h-3.5 w-3.5 text-teal-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedField === 'momo' ? 'Copié' : 'Copier'}
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-amber-200/70 dark:border-amber-900/40">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">
                          Votre code Ondes (motif du dépôt)
                        </p>
                        <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                          {profile.code}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(profile.code, 'code')}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedField === 'code' ? (
                          <Check className="h-3.5 w-3.5 text-teal-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedField === 'code' ? 'Copié' : 'Copier'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Statut d'une demande déjà envoyée */}
                {profile.premiumRequest && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                        <Clock className="h-3.5 w-3.5 text-amber-600" />
                        <span>
                          {profile.premiumRequest.status === 'pending'
                            ? 'Paiement en attente de validation'
                            : profile.premiumRequest.status === 'rejected'
                            ? 'Demande refusée — vérifiez votre référence'
                            : 'Paiement validé'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={refreshing || !isOnline}
                        onClick={handleRefresh}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                        />
                        <span>Actualiser</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Numéro : {profile.premiumRequest.payerPhone} · Réf.{' '}
                      <span className="font-mono">
                        {profile.premiumRequest.transactionRef}
                      </span>
                    </p>
                  </div>
                )}

                {/* Formulaire de confirmation du transfert Mobile Money */}
                <form onSubmit={handleMomoSubmit} className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="momo-payer-phone"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Votre numéro Mobile Money (qui a envoyé les 1 500 FCFA)
                    </label>
                    <input
                      id="momo-payer-phone"
                      type="tel"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      placeholder="+242 06 123 45 67"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="momo-tx-ref"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      ID / Référence de transaction Mobile Money (reçue par SMS)
                    </label>
                    <input
                      id="momo-tx-ref"
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="Ex: MP261202.1420.A12345"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !isOnline}
                    className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {busy
                        ? 'Envoi en cours…'
                        : !isOnline
                        ? 'Connexion requise pour envoyer'
                        : 'J’ai payé 1 500 FCFA · Demander la validation'}
                    </span>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* Thèmes de l'application (Ondes Premium) */}
        <div className="mt-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Palette className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Thème de l’application
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
              {isCertified ? 'Débloqué' : 'Premium'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {APP_THEMES.map((theme) => {
              const isSelected = activeTheme === theme.id;
              const isLocked = theme.premiumOnly && !isCertified;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={async () => {
                    if (isLocked) {
                      setErrorMsg(
                        `Activez Ondes Premium pour appliquer le thème « ${theme.label} ».`
                      );
                      return;
                    }
                    setErrorMsg('');
                    const res = await onChangeTheme(theme.id);
                    if (!res.ok && res.error) {
                      setErrorMsg(res.error);
                    }
                  }}
                  className={`flex min-h-[60px] flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-teal-600 bg-white dark:bg-slate-900 ring-1 ring-teal-600/30'
                      : isLocked
                      ? 'border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 opacity-85 hover:opacity-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600/60'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full border border-black/10 dark:border-white/15 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${theme.primaryHex} 0%, ${theme.secondaryHex} 100%)`,
                      }}
                    />
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                    ) : isLocked ? (
                      <Lock className="h-3 w-3 text-slate-400 shrink-0" />
                    ) : null}
                  </div>
                  <div className="mt-1.5 min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {theme.label}
                    </p>
                    <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {theme.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Liste des avantages */}
        <div className="mt-5 space-y-2.5">
          {PREMIUM_PERKS.map((perk) => {
            const Icon = perk.icon;
            return (
              <div
                key={perk.title}
                className="flex items-start gap-3 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-2.5"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {perk.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {perk.desc}
                  </p>
                </div>
                <Check className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400 mt-0.5" />
              </div>
            );
          })}
        </div>

        {/* Espace de validation administrateur (pour approuver les paiements Mobile Money) */}
        <div className="mt-4 border-t border-slate-200 dark:border-slate-800 pt-3">
          <button
            type="button"
            onClick={() => setShowAdminPanel((v) => !v)}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {showAdminPanel
              ? 'Masquer la gestion des paiements Mobile Money'
              : 'Administrateur : valider les paiements Mobile Money reçus'}
          </button>

          {showAdminPanel && (
            <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5">
              <form onSubmit={handleLoadAdminRequests} className="flex gap-2">
                <input
                  type="password"
                  value={adminCode}
                  onChange={(e) => setAdminCode(e.target.value)}
                  placeholder="Code administrateur"
                  className="flex-1 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={adminBusy || !isOnline}
                  className="rounded-lg bg-slate-900 dark:bg-slate-100 px-3 text-xs font-semibold text-white dark:text-slate-900 disabled:opacity-50"
                >
                  Ouvrir
                </button>
              </form>

              {adminError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {adminError}
                </p>
              )}

              {adminUserStats && (
                <div className="rounded-lg border border-teal-200 dark:border-teal-800/70 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <span className="font-display text-sm font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                    {adminUserStats.totalRegisteredUsers}
                  </span>{' '}
                  {adminUserStats.totalRegisteredUsers > 1
                    ? 'utilisateurs sont sur Ondes'
                    : 'utilisateur est sur Ondes'}
                </div>
              )}

              {adminRequests && (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {adminRequests.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Aucune demande Mobile Money enregistrée pour le moment.
                    </p>
                  ) : (
                    adminRequests.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-[11px] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {req.name} ({req.code})
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {req.status === 'pending'
                              ? 'En attente'
                              : req.status === 'approved'
                              ? 'Validé'
                              : 'Refusé'}
                          </span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400">
                          {req.payerPhone} · Réf. {req.transactionRef} ·{' '}
                          {req.amountFcfa} FCFA
                        </p>
                        {req.status === 'pending' && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={adminBusy}
                              onClick={() =>
                                handleAdminReview(req.id, 'approve')
                              }
                              className="rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Valider 30 jours
                            </button>
                            <button
                              type="button"
                              disabled={adminBusy}
                              onClick={() =>
                                handleAdminReview(req.id, 'reject')
                              }
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                            >
                              Refuser
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
