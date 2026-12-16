import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BellOff,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Crown,
  Globe,
  Laptop,
  Leaf,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Moon,
  Music,
  Palette,
  Phone,
  Plane,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { AppThemeId, Contact, UserProfile } from '../types/messaging';
import { APP_THEMES, getAppThemeMeta } from '../utils/themes';
import {
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  getTypographyPreferences,
  setTypographyPreferences,
  type FontFamilyId,
  type TypographyPreferences,
} from '../utils/typography';
import {
  getRingtonePreferences,
  previewRingtone,
  removeCustomRingtoneFile,
  RINGTONE_PRESETS,
  saveCustomRingtoneFile,
  saveRingtonePreferences,
  stopRingtonePreview,
  subscribeRingtonePreview,
  type RingtoneModeId,
  type RingtonePreferences,
} from '../utils/ringtone';
import {
  encodeAccountSyncCapsule,
  encodeContactCapsule,
} from '../utils/capsule';
import {
  compressAvatarToDataUrl,
  formatBytes,
  isPlaceholderOndesName,
  normalizeAccountName,
} from '../utils/fileHelpers';
import {
  fetchOwnerRegisteredStats,
  isVerifiedOwnerUser,
  lookupOwnerUserByOndesCode,
  normalizeOwnerOndesCodeInput,
  OWNER_EMAIL,
  saveOwnerFirebaseCalibration,
  sendOwnerUrgentNotification,
  setCloudCertificationByOndesCode,
  type OwnerRegisteredStats,
} from '../utils/firebaseAccount';
import { auth } from '../firebase';
import type { NotificationPermissionState } from '../utils/notifications';
import { APP_LANGUAGES, useI18n, type TranslationKey } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { QRCodeView } from './QRCodeView';
import { VerifiedBadge } from './VerifiedBadge';

interface ProfileModalProps {
  profile: UserProfile;
  contacts: Contact[];
  isOnline: boolean;
  syncing: boolean;
  darkMode: boolean;
  activeTheme: AppThemeId;
  firebaseUser: FirebaseUser | null;
  authToken?: string | null;
  ownerTotalUsersHint?: number | null;
  onOwnerStatsUpdated?: (totalUsers: number) => void;
  notificationPermission: NotificationPermissionState;
  pushSubscribed?: boolean;
  ecoMode: boolean;
  onToggleDark: () => void;
  onChangeTheme: (themeId: AppThemeId) => Promise<{ ok: boolean; error?: string }>;
  onToggleNotifications: () => Promise<void>;
  onToggleEcoMode: () => void;
  onTestWebPush?: () => Promise<{ ok: boolean; error?: string }>;
  onOpenPremiumModal: () => void;
  onSaveProfile: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onSaveAvatar?: (avatarData: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateRencontreProfile?: (patch: {
    bio?: string;
    city?: string;
    interests?: string[];
    mood?: string;
    rencontreVisible?: boolean;
    avatarData?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onLinkAccount: (code: string, syncKey: string) => Promise<{ ok: boolean; error?: string }>;
  onForceSync: () => Promise<void>;
  onOpenScanner: () => void;
  onOpenAuthModal: () => void;
  onOpenWelcomeGuide?: () => void;
  onSignOutAuth: () => Promise<void>;
  simulatedOffline?: boolean;
  onToggleSimulatedOffline?: () => void;
  pendingCount?: number;
  onOpenOutbox?: () => void;
  autoFocusUsername?: boolean;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  contacts,
  isOnline,
  syncing,
  darkMode,
  activeTheme,
  firebaseUser,
  authToken,
  ownerTotalUsersHint = null,
  onOwnerStatsUpdated,
  notificationPermission,
  pushSubscribed = false,
  ecoMode,
  onToggleDark,
  onChangeTheme,
  onToggleNotifications,
  onToggleEcoMode,
  onTestWebPush,
  onOpenPremiumModal,
  onSaveProfile,
  onSaveAvatar,
  onUpdateRencontreProfile,
  onLinkAccount,
  onForceSync,
  onOpenScanner,
  onOpenAuthModal,
  onOpenWelcomeGuide,
  onSignOutAuth,
  simulatedOffline = false,
  onToggleSimulatedOffline,
  pendingCount = 0,
  onOpenOutbox,
  autoFocusUsername = false,
  onClose,
}) => {
  const { lang, locale, setLang, t } = useI18n();
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(profile.name);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [syncToolsOpen, setSyncToolsOpen] = useState(false);
  const [rencontreOpen, setRencontreOpen] = useState(false);
  const [rCity, setRCity] = useState(profile.city ?? '');
  const [rMood, setRMood] = useState(profile.mood ?? '');
  const [rBio, setRBio] = useState(profile.bio ?? '');
  const [rInterests, setRInterests] = useState((profile.interests ?? []).join(', '));
  const [rVisible, setRVisible] = useState(profile.rencontreVisible !== false);
  const [savingRencontre, setSavingRencontre] = useState(false);
  const [rencontreFeedback, setRencontreFeedback] = useState('');
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [nameStatus, setNameStatus] = useState<{
    checking: boolean;
    available: boolean;
    message?: string;
  }>({ checking: false, available: true });
  const [saveError, setSaveError] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [activeQRTab, setActiveQRTab] = useState<'contact' | 'sync' | 'none'>(
    'contact'
  );
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkCode, setLinkCode] = useState('');
  const [linkKey, setLinkKey] = useState('');
  const [linkError, setLinkError] = useState('');
  const [linking, setLinking] = useState(false);
  const [copiedSync, setCopiedSync] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [typographyPrefs, setTypographyPrefs] = useState<TypographyPreferences>(() =>
    getTypographyPreferences()
  );
  const [ringtonePrefs, setRingtonePrefs] = useState<RingtonePreferences>(() =>
    getRingtonePreferences()
  );
  const [previewingMode, setPreviewingMode] = useState<RingtoneModeId | null>(null);
  const [uploadingRingtone, setUploadingRingtone] = useState(false);
  const [ringtoneError, setRingtoneError] = useState('');

  useEffect(() => {
    const unsub = subscribeRingtonePreview(setPreviewingMode);
    return () => {
      unsub();
      stopRingtonePreview();
    };
  }, []);

  useEffect(() => {
    if (!autoFocusUsername) return;
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [autoFocusUsername]);

  const liveAuthUser =
    auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
  const activeFirebaseUser =
    firebaseUser && liveAuthUser && firebaseUser.uid === liveAuthUser.uid
      ? liveAuthUser
      : liveAuthUser;

  const isOwnerAccount =
    isVerifiedOwnerUser(activeFirebaseUser) ||
    Boolean(
      profile.authUid &&
        profile.emailVerified &&
        profile.authEmail?.trim().toLowerCase() === OWNER_EMAIL
    );
  const [ownerStats, setOwnerStats] = useState<OwnerRegisteredStats | null>(null);
  const [loadingOwnerStats, setLoadingOwnerStats] = useState(false);
  const [ownerStatsError, setOwnerStatsError] = useState('');
  const [ownerNeedsReconnect, setOwnerNeedsReconnect] = useState(false);
  const [showCalibrationForm, setShowCalibrationForm] = useState(false);
  const [calibrationInput, setCalibrationInput] = useState('');
  const [savingCalibration, setSavingCalibration] = useState(false);
  const [calibrationFeedback, setCalibrationFeedback] = useState('');
  const [showUrgentComposer, setShowUrgentComposer] = useState(false);
  const [urgentTitle, setUrgentTitle] = useState('Ondes · Action rapide requise');
  const [urgentMessage, setUrgentMessage] = useState(
    'Ondes a été mis à jour : ouvrez l’app 2 minutes pour synchroniser vos messages.'
  );
  const [sendingUrgent, setSendingUrgent] = useState(false);
  const [urgentFeedback, setUrgentFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [showOwnerCertTool, setShowOwnerCertTool] = useState(false);
  const [certTargetInput, setCertTargetInput] = useState('');
  const [certSearching, setCertSearching] = useState(false);
  const [certApplying, setCertApplying] = useState(false);
  const [certLookupResult, setCertLookupResult] = useState<{
    code: string;
    name: string;
    isPremium: boolean;
    certificationMethod?: string | null;
    authProvider?: string | null;
    foundInCloud: boolean;
    foundOnServer: boolean;
  } | null>(null);
  const [certToolFeedback, setCertToolFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const loadOwnerStats = React.useCallback(async (forceFresh = false) => {
    if (!isOwnerAccount || !isOnline) return;
    setLoadingOwnerStats(true);
    setOwnerStatsError('');
    setOwnerNeedsReconnect(false);
    try {
      await auth.authStateReady();
      const readyLiveUser =
        auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
      const candidateFirebaseUser =
        readyLiveUser && isVerifiedOwnerUser(readyLiveUser)
          ? readyLiveUser
          : firebaseUser && isVerifiedOwnerUser(firebaseUser)
          ? firebaseUser
          : null;

      if (candidateFirebaseUser && isVerifiedOwnerUser(candidateFirebaseUser)) {
        const stats = await fetchOwnerRegisteredStats(candidateFirebaseUser, {
          forceFresh,
        });
        setOwnerStats(stats);
        onOwnerStatsUpdated?.(stats.totalUsers);
      } else {
        setOwnerNeedsReconnect(true);
        setOwnerStatsError(
          'Session Google expirée : reconnectez-vous avec Google pour lire la liste Firebase.'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Impossible de charger le nombre d’utilisateurs Firebase.';
      if (msg.includes('Session propriétaire expirée')) {
        setOwnerNeedsReconnect(true);
      }
      setOwnerStatsError(msg);
    } finally {
      setLoadingOwnerStats(false);
    }
  }, [firebaseUser, isOnline, isOwnerAccount, onOwnerStatsUpdated]);

  const handleSaveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAccount || !isOnline || savingCalibration) return;
    const parsed = Number(calibrationInput.replace(/\s+/g, ''));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000) {
      setCalibrationFeedback('Saisissez un nombre entier valide.');
      return;
    }
    setSavingCalibration(true);
    setCalibrationFeedback('');
    try {
      await auth.authStateReady();
      const readyLiveUser =
        auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
      const candidateFirebaseUser =
        readyLiveUser && isVerifiedOwnerUser(readyLiveUser)
          ? readyLiveUser
          : firebaseUser && isVerifiedOwnerUser(firebaseUser)
          ? firebaseUser
          : null;
      if (!candidateFirebaseUser) {
        setOwnerNeedsReconnect(true);
        setCalibrationFeedback('Reconnectez votre compte Google propriétaire.');
        return;
      }
      const updated = await saveOwnerFirebaseCalibration(
        candidateFirebaseUser,
        Math.floor(parsed)
      );
      setOwnerStats(updated);
      onOwnerStatsUpdated?.(updated.totalUsers);
      setShowCalibrationForm(false);
      setCalibrationInput('');
      setCalibrationFeedback(
        `Compteur aligné à ${updated.totalUsers} (+1 automatique à chaque nouvelle inscription).`
      );
    } catch (err) {
      setCalibrationFeedback(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Impossible d’enregistrer l’alignement.'
      );
    } finally {
      setSavingCalibration(false);
    }
  };

  const handleSendUrgent = async () => {
    if (!isOwnerAccount || !isOnline || sendingUrgent) return;
    setSendingUrgent(true);
    setUrgentFeedback(null);
    try {
      if (activeFirebaseUser && isVerifiedOwnerUser(activeFirebaseUser)) {
        const res = await sendOwnerUrgentNotification(
          activeFirebaseUser,
          urgentTitle,
          urgentMessage
        );
        if (res.ok) {
          setUrgentFeedback({
            ok: true,
            text: `Notification d’urgence envoyée (${res.deliveredPush} Push livré${
              res.deliveredPush > 1 ? 's' : ''
            } sur ${res.targetedSubscriptions} abonné${
              res.targetedSubscriptions > 1 ? 's' : ''
            } · ${res.activeSockets} session${
              res.activeSockets > 1 ? 's' : ''
            } en ligne).`,
          });
        } else {
          setUrgentFeedback({
            ok: false,
            text: res.error ?? 'Échec de l’envoi urgent.',
          });
        }
      } else {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-ondes-owner-code': profile.code,
          'x-ondes-sync-key': profile.syncKey,
        };
        if (authToken) {
          headers.Authorization = `Bearer ${authToken}`;
        }
        const resp = await fetch('/api/owner/urgent-notice', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            title: urgentTitle,
            message: urgentMessage,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          targetedSubscriptions?: number;
          deliveredPush?: number;
          activeSockets?: number;
          error?: string;
        };
        if (resp.ok && data.ok) {
          setUrgentFeedback({
            ok: true,
            text: `Notification d’urgence envoyée (${data.deliveredPush ?? 0} Push livrés · ${data.activeSockets ?? 0} sessions en ligne).`,
          });
        } else {
          setUrgentFeedback({
            ok: false,
            text:
              data.error ??
              'Reconnectez votre compte Google ou e-mail pour envoyer une alerte.',
          });
        }
      }
    } catch (err) {
      setUrgentFeedback({
        ok: false,
        text:
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'Erreur lors de l’envoi de la notification d’urgence.',
      });
    } finally {
      setSendingUrgent(false);
    }
  };

  const buildOwnerCertHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-ondes-owner-code': profile.code,
      'x-ondes-sync-key': profile.syncKey,
    };
    if (activeFirebaseUser && isVerifiedOwnerUser(activeFirebaseUser)) {
      try {
        const idToken = await activeFirebaseUser.getIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
          return headers;
        }
      } catch {
        // fallback to session token below
      }
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  };

  const handleLookupOwnerCert = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isOwnerAccount || !isOnline || certSearching || certApplying) return;

    const normalized = normalizeOwnerOndesCodeInput(certTargetInput);
    if (!normalized) {
      setCertLookupResult(null);
      setCertToolFeedback({
        ok: false,
        text: 'Saisissez un code OND valide (ex : OND-4K9P).',
      });
      return;
    }

    setCertTargetInput(normalized);
    setCertSearching(true);
    setCertLookupResult(null);
    setCertToolFeedback(null);

    try {
      const headers = await buildOwnerCertHeaders();
      const [serverOutcome, cloudOutcome] = await Promise.all([
        (async () => {
          const resp = await fetch('/api/owner/certification/lookup', {
            method: 'POST',
            headers,
            body: JSON.stringify({ targetCode: normalized }),
          });
          const data = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            found?: boolean;
            code?: string;
            name?: string | null;
            authProvider?: string | null;
            isPremium?: boolean;
            certRevoked?: boolean;
            certificationMethod?: string | null;
            error?: string;
          };
          return { status: resp.status, ok: resp.ok, data };
        })(),
        activeFirebaseUser && isVerifiedOwnerUser(activeFirebaseUser)
          ? lookupOwnerUserByOndesCode(activeFirebaseUser, normalized).catch(
              () => null
            )
          : Promise.resolve(null),
      ]);

      const foundOnServer = Boolean(
        serverOutcome.ok && serverOutcome.data?.ok && serverOutcome.data?.found
      );
      const foundInCloud = Boolean(cloudOutcome?.found);

      if (
        !foundOnServer &&
        !foundInCloud &&
        (serverOutcome.status === 401 || serverOutcome.status === 403)
      ) {
        setOwnerNeedsReconnect(true);
        setCertToolFeedback({
          ok: false,
          text:
            serverOutcome.data?.error ??
            'Session propriétaire expirée : reconnectez-vous pour vérifier ce code OND.',
        });
        return;
      }

      if (!foundOnServer && !foundInCloud) {
        setCertToolFeedback({
          ok: false,
          text: `Aucun compte Ondes trouvé pour le code ${normalized}.`,
        });
        return;
      }

      const serverName =
        typeof serverOutcome.data?.name === 'string'
          ? serverOutcome.data.name.trim()
          : '';
      const cloudName =
        typeof cloudOutcome?.name === 'string' ? cloudOutcome.name.trim() : '';

      const resolvedName =
        (serverName && !isPlaceholderOndesName(serverName) ? serverName : '') ||
        (cloudName && !isPlaceholderOndesName(cloudName) ? cloudName : '') ||
        serverName ||
        cloudName ||
        `Ondes-${normalized.slice(4)}`;

      const resolvedIsPremium =
        serverOutcome.data?.certRevoked && !cloudOutcome?.isPremium
          ? false
          : Boolean(serverOutcome.data?.isPremium || cloudOutcome?.isPremium);

      setCertLookupResult({
        code: normalized,
        name: resolvedName,
        isPremium: resolvedIsPremium,
        certificationMethod: serverOutcome.data?.certificationMethod ?? null,
        authProvider:
          serverOutcome.data?.authProvider ?? cloudOutcome?.authProvider ?? null,
        foundInCloud,
        foundOnServer,
      });
    } catch {
      setCertToolFeedback({
        ok: false,
        text: 'Impossible de vérifier ce code OND pour le moment.',
      });
    } finally {
      setCertSearching(false);
    }
  };

  const handleConfirmOwnerCert = async (grant: boolean) => {
    if (!isOwnerAccount || !isOnline || !certLookupResult || certApplying) {
      return;
    }

    const target = certLookupResult;
    setCertApplying(true);
    setCertToolFeedback(null);

    try {
      const headers = await buildOwnerCertHeaders();
      const [serverResp, cloudResult] = await Promise.all([
        fetch('/api/owner/certification/set', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            targetCode: target.code,
            grant,
            confirmedFromCloud: target.foundInCloud,
            fallbackName: target.name,
          }),
        }).then(async (resp) => ({
          ok: resp.ok,
          status: resp.status,
          data: (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            name?: string;
          },
        })),
        activeFirebaseUser && isVerifiedOwnerUser(activeFirebaseUser)
          ? setCloudCertificationByOndesCode(
              activeFirebaseUser,
              target.code,
              grant
            ).catch(() => ({ updatedUsers: 0, updatedRencontre: false }))
          : Promise.resolve({ updatedUsers: 0, updatedRencontre: false }),
      ]);

      if (!serverResp.ok || !serverResp.data?.ok) {
        if (serverResp.status === 401 || serverResp.status === 403) {
          setOwnerNeedsReconnect(true);
        }
        const cloudUpdated =
          cloudResult.updatedUsers > 0 || cloudResult.updatedRencontre;
        if (!cloudUpdated) {
          setCertToolFeedback({
            ok: false,
            text:
              serverResp.data?.error ??
              'Impossible de modifier la certification pour ce code OND.',
          });
          return;
        }
      }

      const finalName = serverResp.data?.name?.trim() || target.name;
      setCertLookupResult(null);
      setCertTargetInput('');
      setCertToolFeedback({
        ok: true,
        text: grant
          ? `Certification attribuée à ${finalName} (${target.code}).`
          : `Certification retirée pour ${finalName} (${target.code}).`,
      });
      void loadOwnerStats();
    } catch {
      setCertToolFeedback({
        ok: false,
        text: 'Erreur réseau lors de la mise à jour de la certification.',
      });
    } finally {
      setCertApplying(false);
    }
  };

  useEffect(() => {
    if (isOwnerAccount && isOnline) {
      void loadOwnerStats(true);
    }
  }, [isOwnerAccount, isOnline, loadOwnerStats]);

  useEffect(() => {
    setName(profile.name);
  }, [profile.name]);

  useEffect(() => {
    const trimmed = name.trim();
    const norm = normalizeAccountName(trimmed);
    setSaveError('');

    if (!trimmed || trimmed.length < 2) {
      setNameStatus({
        checking: false,
        available: false,
        message: 'Minimum 2 caractères requis.',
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
        message: `Ce nom est déjà utilisé par le contact ${localCollision.code}.`,
      });
      return;
    }

    if (!isOnline) {
      setNameStatus({ checking: false, available: true });
      return;
    }

    let cancelled = false;
    setNameStatus({ checking: true, available: true });
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/accounts/check-name?name=${encodeURIComponent(
            trimmed
          )}&code=${encodeURIComponent(profile.code)}`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { available: boolean; reason?: string };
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
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [name, contacts, isOnline, profile.code]);

  const contactCapsule = encodeContactCapsule({
    v: 1,
    kind: 'contact',
    code: profile.code,
    name: name.trim() || profile.name,
    isPremium: profile.isPremium,
  });

  const accountSyncCapsule = encodeAccountSyncCapsule({
    v: 1,
    kind: 'account_sync',
    code: profile.code,
    name: profile.name,
    syncKey: profile.syncKey,
  });

  const handleSubmitName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !nameStatus.available || savingName) return;
    setSaveError('');
    setSavingName(true);
    const res = await onSaveProfile(trimmed);
    setSavingName(false);
    if (!res.ok) {
      setSaveError(res.error ?? 'Impossible de modifier ce nom.');
    }
  };

  const handleSubmitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCode.trim() || !linkKey.trim() || linking) return;
    setLinkError('');
    setLinking(true);
    const res = await onLinkAccount(
      linkCode.trim().toUpperCase(),
      linkKey.trim().toUpperCase()
    );
    setLinking(false);
    if (!res.ok) {
      setLinkError(res.error ?? 'Impossible de lier ce compte.');
    } else {
      setShowLinkForm(false);
      setLinkCode('');
      setLinkKey('');
    }
  };

  const handleCopySyncDetails = async () => {
    try {
      await navigator.clipboard.writeText(
        `Code Ondes : ${profile.code}\nClé de synchronisation : ${profile.syncKey}`
      );
      setCopiedSync(true);
      window.setTimeout(() => setCopiedSync(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const lastSyncLabel = profile.lastAccountSync
    ? new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(profile.lastAccountSync))
    : '—';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t('profile.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                {profile.avatarData ? (
                  <img
                    src={profile.avatarData}
                    alt={profile.name}
                    className="h-14 w-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-white font-display text-base font-bold">
                    {(profile.name
                      .split(' ')
                      .filter(Boolean)
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase() || 'ON')}
                  </div>
                )}
                {onSaveAvatar && (
                  <label
                    title="Changer ma photo"
                    className="absolute -bottom-1 -right-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-2 border-white dark:border-slate-900 bg-teal-700 text-white hover:bg-teal-800 shadow-xs"
                  >
                    <Camera className="h-3 w-3" />
                    <input
                      type="file"
                      accept="image/*"
                      disabled={savingAvatar}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !onSaveAvatar) return;
                        setAvatarError('');
                        setSavingAvatar(true);
                        try {
                          const dataUrl = await compressAvatarToDataUrl(file);
                          const res = await onSaveAvatar(dataUrl);
                          if (!res.ok) {
                            setAvatarError(res.error ?? 'Impossible d’enregistrer la photo.');
                          }
                        } catch (err) {
                          setAvatarError(
                            err instanceof Error ? err.message : 'Image invalide.'
                          );
                        } finally {
                          setSavingAvatar(false);
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('profile.id_label')}
                </p>
                <div className="flex items-center gap-1.5">
                  <p className="truncate font-semibold text-base text-slate-900 dark:text-slate-100">
                    {profile.name}
                  </p>
                  {profile.isPremium && <VerifiedBadge size="sm" />}
                </div>
                <p className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {profile.code}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? t('profile.light') : t('profile.dark')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{darkMode ? t('profile.light') : t('profile.dark')}</span>
            </button>
          </div>

          {avatarError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400">
              {avatarError}
            </p>
          )}

          {profile.avatarData && onSaveAvatar && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={savingAvatar}
                onClick={async () => {
                  setSavingAvatar(true);
                  await onSaveAvatar('');
                  setSavingAvatar(false);
                }}
                aria-label={t('profile.remove_photo')}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('profile.remove_photo')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Sélecteur de langue rapide : Français · English · Deutsch · 中文 */}
        <div className="mt-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Globe className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{t('lang.title')}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {APP_LANGUAGES.find((l) => l.id === lang)?.nativeLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {APP_LANGUAGES.map((option) => {
              const active = lang === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setLang(option.id)}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-700 text-white shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600/50 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{option.nativeLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Espace réservé au propriétaire (lyssarcey@gmail.com) : vue épurée + alerte repliable */}
        {isOwnerAccount && (
          <div className="mt-5 rounded-2xl border border-teal-200/80 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/25 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">
                  <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                  <span>Espace propriétaire</span>
                </div>
                {(ownerStats?.totalUsers ?? ownerTotalUsersHint) !== null ? (
                  <div className="mt-1 space-y-1">
                    <p className="flex items-baseline gap-2 text-sm text-slate-700 dark:text-slate-200">
                      <span className="font-display text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
                        {ownerStats?.totalUsers ?? ownerTotalUsersHint}
                      </span>
                      <span className="font-medium">
                        {(ownerStats?.totalUsers ?? ownerTotalUsersHint ?? 0) > 1
                          ? 'utilisateurs inscrits sur Firebase'
                          : 'utilisateur inscrit sur Firebase'}
                      </span>
                    </p>
                    {ownerStats && (
                      <div className="space-y-0.5">
                        <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-400 tabular-nums">
                          Google : {ownerStats.googleUsersCount} · Téléphone :{' '}
                          {ownerStats.phoneUsersCount} · E-mail :{' '}
                          {ownerStats.emailUsersCount} · Anonyme :{' '}
                          {ownerStats.localAnonUsersCount} (synchronisés :{' '}
                          {ownerStats.liveFirestoreTotal})
                        </p>
                        {!ownerNeedsReconnect && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowCalibrationForm((v) => !v);
                              setCalibrationFeedback('');
                              setCalibrationInput(String(ownerStats.totalUsers));
                            }}
                            className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                          >
                            {showCalibrationForm
                              ? 'Masquer l’alignement Firebase Auth'
                              : 'Aligner sur le total Firebase Auth (Anonyme + Google)'}
                          </button>
                        )}
                      </div>
                    )}
                    {showCalibrationForm && (
                      <form
                        onSubmit={handleSaveCalibration}
                        className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800/80 bg-white/90 dark:bg-slate-900/90 p-2.5"
                      >
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          inputMode="numeric"
                          value={calibrationInput}
                          onChange={(e) => setCalibrationInput(e.target.value)}
                          placeholder="Total Firebase (Anonyme + Google)"
                          className="w-32 flex-1 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingCalibration || !isOnline}
                          className="min-h-[38px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          {savingCalibration ? 'Enregistrement…' : 'Aligner'}
                        </button>
                      </form>
                    )}
                    {calibrationFeedback && (
                      <p className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                        {calibrationFeedback}
                      </p>
                    )}
                    {ownerNeedsReconnect ? (
                      <div className="pt-1 space-y-1.5">
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Session Google requise pour actualiser la liste Firebase en direct.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAuthModal();
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          <span>Reconnecter Google propriétaire</span>
                        </button>
                      </div>
                    ) : ownerStatsError ? (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {ownerStatsError}
                      </p>
                    ) : null}
                  </div>
                ) : ownerStatsError ? (
                  <div className="mt-1 space-y-2">
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      {ownerStatsError}
                    </p>
                    {ownerNeedsReconnect && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuthModal();
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Reconnecter mon compte propriétaire</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isOnline
                      ? 'Chargement du compteur…'
                      : 'Connexion requise pour actualiser.'}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!isOnline || loadingOwnerStats}
                onClick={() => void loadOwnerStats(true)}
                aria-label="Actualiser le nombre d’utilisateurs"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 disabled:opacity-40 shrink-0"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loadingOwnerStats ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
            </div>

            <div className="border-t border-teal-200/60 dark:border-teal-800/50 pt-3">
              <button
                type="button"
                onClick={() => setShowUrgentComposer((v) => !v)}
                aria-expanded={showUrgentComposer}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 px-3.5 py-2.5 text-left text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Envoyer une alerte urgente à tous</span>
                </span>
                {showUrgentComposer ? (
                  <ChevronUp className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                )}
              </button>

              {showUrgentComposer && (
                <div className="mt-3 space-y-2.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={urgentTitle}
                    onChange={(e) => setUrgentTitle(e.target.value)}
                    placeholder="Titre de la notification"
                    className="w-full min-h-[44px] rounded-xl border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    maxLength={280}
                    value={urgentMessage}
                    onChange={(e) => setUrgentMessage(e.target.value)}
                    placeholder="Message urgent (ex: Ouvrez l’app 2 min pour synchroniser)"
                    className="w-full resize-none rounded-xl border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!isOnline || sendingUrgent || !urgentMessage.trim()}
                    onClick={handleSendUrgent}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-45 transition-colors"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span>
                      {sendingUrgent
                        ? 'Envoi urgent en cours…'
                        : 'Envoyer la notification d’urgence'}
                    </span>
                  </button>
                  {urgentFeedback && (
                    <p
                      className={`text-[11px] font-medium leading-relaxed ${
                        urgentFeedback.ok
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {urgentFeedback.text}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-teal-200/60 dark:border-teal-800/50 pt-3">
              <button
                type="button"
                onClick={() => setShowOwnerCertTool((v) => !v)}
                aria-expanded={showOwnerCertTool}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-800/60 px-3.5 py-2.5 text-left text-xs font-semibold text-sky-900 dark:text-sky-200 hover:bg-sky-100/70 dark:hover:bg-sky-950/50 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <VerifiedBadge size="sm" />
                  <span>Gérer la certification (code OND)</span>
                </span>
                {showOwnerCertTool ? (
                  <ChevronUp className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                )}
              </button>

              {showOwnerCertTool && (
                <div className="mt-3 space-y-3">
                  <form
                    onSubmit={handleLookupOwnerCert}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={certTargetInput}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setCertTargetInput(val);
                        setCertToolFeedback(null);
                        if (
                          certLookupResult &&
                          normalizeOwnerOndesCodeInput(val) !==
                            certLookupResult.code
                        ) {
                          setCertLookupResult(null);
                        }
                      }}
                      placeholder="Code OND (ex : OND-4K9P)"
                      maxLength={24}
                      autoCapitalize="characters"
                      className="flex-1 min-h-[44px] rounded-xl border border-sky-200 dark:border-sky-800/80 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={
                        !isOnline ||
                        certSearching ||
                        certApplying ||
                        !certTargetInput.trim()
                      }
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-45 shrink-0"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0" />
                      <span>{certSearching ? 'Recherche…' : 'Vérifier'}</span>
                    </button>
                  </form>

                  {certLookupResult && (
                    <div className="rounded-xl border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900/90 p-3.5 space-y-3 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                            <VerifiedBadge size="xs" />
                            <span>Confirmation requise</span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                            Utilisateur : {certLookupResult.name}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Code :{' '}
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              {certLookupResult.code}
                            </span>
                            {' · '}
                            <span>
                              {certLookupResult.isPremium
                                ? 'Déjà certifié'
                                : 'Non certifié'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {certLookupResult.isPremium
                          ? `${certLookupResult.name} (${certLookupResult.code}) possède actuellement le badge certifié. Voulez-vous maintenir ou retirer sa certification ?`
                          : `Choisissez d’attribuer ou de retirer la certification pour ${certLookupResult.name} (${certLookupResult.code}).`}
                      </p>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!isOnline || certApplying}
                          onClick={() => void handleConfirmOwnerCert(true)}
                          className="flex-1 min-w-[140px] min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-45"
                        >
                          <Check className="h-4 w-4 shrink-0" />
                          <span>
                            {certApplying
                              ? 'Application…'
                              : certLookupResult.isPremium
                              ? `Maintenir certifié`
                              : `Certifier ${certLookupResult.name}`}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={!isOnline || certApplying}
                          onClick={() => void handleConfirmOwnerCert(false)}
                          className="flex-1 min-w-[140px] min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45"
                        >
                          <X className="h-4 w-4 shrink-0" />
                          <span>
                            {certApplying
                              ? 'Application…'
                              : 'Retirer la certification'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={certApplying}
                          onClick={() => {
                            setCertLookupResult(null);
                            setCertToolFeedback(null);
                          }}
                          className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-45"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}

                  {certToolFeedback && (
                    <p
                      className={`text-[11px] font-medium leading-relaxed ${
                        certToolFeedback.ok
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {certToolFeedback.text}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sections épurées séparées par de légers filets */}
        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800/80">
          {/* Nom unique */}
          <form onSubmit={handleSubmitName} className="pb-5 space-y-2.5">
            <label
              htmlFor="my-profile-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t('profile.unique_name')}
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={nameInputRef}
                id="my-profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!nameStatus.available || nameStatus.checking || savingName}
                className="min-h-[44px] rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {savingName ? '...' : t('common.save')}
              </button>
            </div>
            {nameStatus.checking ? (
              <p className="text-[11px] text-slate-500">Vérification d’unicité…</p>
            ) : !nameStatus.available && nameStatus.message ? (
              <p className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{nameStatus.message}</span>
              </p>
            ) : name.trim() !== profile.name ? (
              <p className="text-[11px] text-teal-700 dark:text-teal-400">
                {t('profile.name_available')}
              </p>
            ) : null}
            {saveError && (
              <p className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{saveError}</span>
              </p>
            )}
          </form>

          {/* Statut de connexion Google / E-mail / Téléphone */}
          <div className="py-5">
            {firebaseUser || profile.authUid ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {profile.authProvider === 'phone' ? (
                      <Phone className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    ) : (
                      <Mail className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {profile.authProvider === 'google'
                        ? t('profile.connected_google')
                        : profile.authProvider === 'phone'
                        ? t('profile.connected_phone')
                        : t('profile.connected_email')}
                    </span>
                    {(firebaseUser?.emailVerified ||
                      profile.emailVerified ||
                      profile.authProvider === 'phone') && (
                      <ShieldCheck
                        className="h-4 w-4 text-teal-600 shrink-0"
                        aria-label="Vérifié"
                      />
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {firebaseUser?.email ||
                      firebaseUser?.phoneNumber ||
                      profile.authEmail ||
                      profile.authPhone ||
                      profile.code}
                  </p>
                  {firebaseUser &&
                    !firebaseUser.emailVerified &&
                    profile.authProvider === 'email' && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAuthModal();
                        }}
                        className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                      >
                        E-mail non vérifié · Confirmer
                      </button>
                    )}
                </div>
                <button
                  type="button"
                  onClick={onSignOutAuth}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t('profile.sign_out')}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {t('profile.local_mode')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('profile.local_mode_desc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthModal();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-medium text-white hover:bg-teal-800 shrink-0"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{t('profile.sign_in')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Ondes Premium (raccourci clair) */}
          {(() => {
            const isCertified = Boolean(
              profile.certificationMethod &&
                (!profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now())
            );
            const currentThemeMeta = getAppThemeMeta(activeTheme);
            const fontLabelMap: Record<FontFamilyId, TranslationKey> = {
              modern: 'font.family_modern',
              rounded: 'font.family_rounded',
              editorial: 'font.family_editorial',
              geo: 'font.family_geo',
              mono: 'font.family_mono',
            };
            const ringtoneLabelMap: Record<RingtoneModeId, TranslationKey> = {
              classic: 'ringtone.mode_classic',
              marimba: 'ringtone.mode_marimba',
              crystal: 'ringtone.mode_crystal',
              pulse: 'ringtone.mode_pulse',
              discrete: 'ringtone.mode_discrete',
              silent: 'ringtone.mode_silent',
              custom: 'ringtone.mode_custom',
            };
            return (
              <>
                <div className="py-5 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Crown className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span>Ondes Premium</span>
                      {profile.isPremium && isCertified && <VerifiedBadge size="xs" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isCertified
                        ? profile.isPremium
                          ? 'Badge certifié, groupes et thèmes actifs.'
                          : 'Certification active (badge masqué).'
                        : 'Badge certifié, groupes et 6 thèmes.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPremiumModal();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-700 shrink-0"
                  >
                    <span>
                      {isCertified
                        ? t('profile.premium_manage')
                        : t('profile.premium_certify')}
                    </span>
                  </button>
                </div>

                {/* Section repliable 1 : Apparence, police, sonnerie, Notifications & Éco */}
                <div className="py-5 space-y-3">
                  <button
                    type="button"
                    aria-expanded={preferencesOpen}
                    onClick={() => setPreferencesOpen((v) => !v)}
                    className="w-full flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Palette className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <span>{t('profile.prefs_title')}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {t('profile.theme')} {currentThemeMeta.label} · {t(fontLabelMap[typographyPrefs.fontFamily])} · {t(ringtoneLabelMap[ringtonePrefs.mode])}
                        {ecoMode ? ` · ${t('profile.eco_mode')}` : ''}
                      </p>
                    </div>
                    {preferencesOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {preferencesOpen && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-5">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {t('profile.theme')} · {currentThemeMeta.label}
                          </span>
                          {!isCertified && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenPremiumModal();
                              }}
                              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline shrink-0"
                            >
                              {t('profile.unlock')}
                            </button>
                          )}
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
                                    onClose();
                                    onOpenPremiumModal();
                                    return;
                                  }
                                  await onChangeTheme(theme.id);
                                }}
                                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                                  isSelected
                                    ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 ring-1 ring-teal-600/20'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600/50'
                                }`}
                              >
                                <span
                                  className="h-4 w-4 rounded-full shrink-0 border border-black/10 dark:border-white/15"
                                  style={{ backgroundColor: theme.primaryHex }}
                                />
                                <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200 flex-1">
                                  {theme.label}
                                </span>
                                {isSelected ? (
                                  <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                                ) : isLocked ? (
                                  <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Police & taille du texte */}
                      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Type className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                            <span>{t('font.section_title')}</span>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t(fontLabelMap[typographyPrefs.fontFamily])} ·{' '}
                            {t(
                              FONT_SIZE_OPTIONS.find(
                                (s) => s.id === typographyPrefs.fontSize
                              )?.labelKey ?? 'font.size_md'
                            )}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {t('font.family_label')}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {FONT_FAMILY_OPTIONS.map((fontOpt) => {
                              const selected =
                                typographyPrefs.fontFamily === fontOpt.id;
                              return (
                                <button
                                  key={fontOpt.id}
                                  type="button"
                                  onClick={() => {
                                    const next = setTypographyPreferences({
                                      fontFamily: fontOpt.id,
                                    });
                                    setTypographyPrefs(next);
                                  }}
                                  className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                                    selected
                                      ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 ring-1 ring-teal-600/20'
                                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600/50'
                                  }`}
                                >
                                  <div className="min-w-0 flex items-center gap-2">
                                    <span
                                      className="text-sm font-semibold text-teal-700 dark:text-teal-400 shrink-0"
                                      style={{ fontFamily: fontOpt.previewFamily }}
                                    >
                                      Aa
                                    </span>
                                    <span
                                      className="truncate text-xs font-medium text-slate-800 dark:text-slate-200"
                                      style={{ fontFamily: fontOpt.previewFamily }}
                                    >
                                      {t(fontLabelMap[fontOpt.id])}
                                    </span>
                                  </div>
                                  {selected && (
                                    <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {t('font.size_label')}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {FONT_SIZE_OPTIONS.map((sizeOpt) => {
                              const selected =
                                typographyPrefs.fontSize === sizeOpt.id;
                              return (
                                <button
                                  key={sizeOpt.id}
                                  type="button"
                                  onClick={() => {
                                    const next = setTypographyPreferences({
                                      fontSize: sizeOpt.id,
                                    });
                                    setTypographyPrefs(next);
                                  }}
                                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'border-teal-600 bg-teal-700 text-white shadow-xs'
                                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600/50'
                                  }`}
                                >
                                  <span>{t(sizeOpt.labelKey)}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <p className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          {t('font.preview_sample')}
                        </p>
                      </div>

                      {/* Sonnerie personnalisable */}
                      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {ringtonePrefs.mode === 'silent' ? (
                                <VolumeX className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                              ) : (
                                <Music className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              )}
                              <span>{t('ringtone.section_title')}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t('ringtone.section_subtitle')}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => void previewRingtone(ringtonePrefs.mode)}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shrink-0 transition-colors ${
                              previewingMode === ringtonePrefs.mode
                                ? 'border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {previewingMode === ringtonePrefs.mode ? (
                              <>
                                <Square className="h-3.5 w-3.5 fill-current" />
                                <span>{t('ringtone.stop')}</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>{t('ringtone.test')}</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {RINGTONE_PRESETS.filter(
                            (p) => p.id !== 'custom' || ringtonePrefs.customMeta
                          ).map((preset) => {
                            const selected = ringtonePrefs.mode === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setRingtoneError('');
                                  const next = saveRingtonePreferences({
                                    mode: preset.id,
                                  });
                                  setRingtonePrefs(next);
                                  if (preset.id !== 'silent') {
                                    void previewRingtone(preset.id);
                                  } else {
                                    stopRingtonePreview();
                                  }
                                }}
                                className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                                  selected
                                    ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 ring-1 ring-teal-600/20'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600/50'
                                }`}
                              >
                                <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                  {t(ringtoneLabelMap[preset.id])}
                                </span>
                                {selected && (
                                  <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Upload / gestion fichier audio personnalisé */}
                        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                {ringtonePrefs.customMeta
                                  ? `${ringtonePrefs.customMeta.name} (${formatBytes(ringtonePrefs.customMeta.size)})`
                                  : t('ringtone.mode_custom')}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {t('ringtone.custom_hint')}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100/70 dark:hover:bg-teal-950/60">
                                <Upload className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {uploadingRingtone
                                    ? '…'
                                    : ringtonePrefs.customMeta
                                    ? t('ringtone.replace_btn')
                                    : t('ringtone.upload_btn')}
                                </span>
                                <input
                                  type="file"
                                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus"
                                  disabled={uploadingRingtone}
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    setRingtoneError('');
                                    setUploadingRingtone(true);
                                    const res = await saveCustomRingtoneFile(file);
                                    setUploadingRingtone(false);
                                    if (!res.ok) {
                                      setRingtoneError(
                                        res.errorCode === 'too_large'
                                          ? t('ringtone.err_too_large')
                                          : res.errorCode === 'storage_error'
                                          ? t('ringtone.err_storage')
                                          : t('ringtone.err_invalid')
                                      );
                                      return;
                                    }
                                    const next = getRingtonePreferences();
                                    setRingtonePrefs(next);
                                    void previewRingtone('custom');
                                  }}
                                />
                              </label>
                              {ringtonePrefs.customMeta && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    stopRingtonePreview();
                                    await removeCustomRingtoneFile();
                                    setRingtonePrefs(getRingtonePreferences());
                                    setRingtoneError('');
                                  }}
                                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">
                                    {t('ringtone.remove_custom')}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                          {ringtoneError && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">
                              {ringtoneError}
                            </p>
                          )}
                        </div>

                        {/* Volume, Vibration & Match messages */}
                        <div className="space-y-2.5 pt-1">
                          <div className="flex items-center gap-3">
                            <Volume2 className="h-4 w-4 text-slate-500 shrink-0" />
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 w-16 shrink-0">
                              {t('ringtone.volume')}
                            </span>
                            <input
                              type="range"
                              min={20}
                              max={100}
                              step={5}
                              aria-label={t('ringtone.volume')}
                              value={Math.round(ringtonePrefs.volume * 100)}
                              onChange={(e) => {
                                const vol = Number(e.target.value) / 100;
                                const next = saveRingtonePreferences({ volume: vol });
                                setRingtonePrefs(next);
                              }}
                              className="flex-1 accent-teal-700 cursor-pointer"
                            />
                            <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                              {Math.round(ringtonePrefs.volume * 100)}%
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const next = saveRingtonePreferences({
                                  vibrate: !ringtonePrefs.vibrate,
                                });
                                setRingtonePrefs(next);
                              }}
                              className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                                ringtonePrefs.vibrate
                                  ? 'border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <span className="flex items-center gap-1.5">
                                <Smartphone className="h-3.5 w-3.5 shrink-0" />
                                <span>{t('ringtone.vibrate')}</span>
                              </span>
                              <span>{ringtonePrefs.vibrate ? 'ON' : 'OFF'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const next = saveRingtonePreferences({
                                  applyToMessages: !ringtonePrefs.applyToMessages,
                                });
                                setRingtonePrefs(next);
                              }}
                              className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                                ringtonePrefs.applyToMessages
                                  ? 'border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <span className="truncate">
                                {t('ringtone.apply_messages')}
                              </span>
                              <span className="shrink-0">
                                {ringtonePrefs.applyToMessages ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {profile.notificationsEnabled ? (
                                <Bell className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                              ) : (
                                <BellOff className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                              )}
                            <span>{t('profile.notifications')}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {profile.notificationsEnabled
                                ? notificationPermission === 'granted'
                                  ? pushSubscribed
                                    ? 'Alertes Push actives même app fermée.'
                                    : 'Alertes système actives pour messages et appels.'
                                  : 'Alertes sonores actives dans l’app.'
                                : 'Recevez vos messages et appels même app fermée.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={onToggleNotifications}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold shrink-0 transition-colors ${
                              profile.notificationsEnabled
                                ? 'border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                                : 'bg-teal-700 text-white hover:bg-teal-800'
                            }`}
                          >
                            {profile.notificationsEnabled ? t('common.enabled') : t('common.enable')}
                          </button>
                        </div>
                        {profile.notificationsEnabled &&
                          notificationPermission === 'granted' &&
                          onTestWebPush &&
                          isOnline && (
                            <div className="flex items-center justify-between gap-3 pt-1">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {pushFeedback ||
                                  (pushSubscribed
                                    ? 'Appareil abonné aux notifications Push.'
                                    : 'Abonnement Push en cours…')}
                              </span>
                              <button
                                type="button"
                                disabled={testingPush || !pushSubscribed}
                                onClick={async () => {
                                  setTestingPush(true);
                                  setPushFeedback('');
                                  const res = await onTestWebPush();
                                  setTestingPush(false);
                                  setPushFeedback(
                                    res.ok
                                      ? 'Notification Push envoyée.'
                                      : res.error ?? 'Échec du test.'
                                  );
                                }}
                                className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
                              >
                                {testingPush ? 'Envoi…' : 'Tester Push'}
                              </button>
                            </div>
                          )}
                      </div>

                      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-4 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Leaf
                              className={`h-3.5 w-3.5 shrink-0 ${
                                ecoMode
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500'
                              }`}
                            />
                            <span>{t('profile.eco_mode')}</span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ecoMode ? t('profile.eco_active') : t('profile.eco_desc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onToggleEcoMode}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold shrink-0 transition-colors ${
                            ecoMode
                              ? 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {ecoMode ? t('common.enabled') : t('common.enable')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {/* Section repliable 2 : Profil Ondes Rencontre */}
          {onUpdateRencontreProfile && (
            <div className="py-5 space-y-3">
              <button
                type="button"
                aria-expanded={rencontreOpen}
                onClick={() => setRencontreOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-3 text-left"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Compass className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <span>{t('profile.rencontre_title')}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {rVisible
                      ? 'Visible dans Rencontre · Bio, ville, humeur et centres d’intérêt'
                      : 'Profil masqué dans Ondes Rencontre'}
                  </p>
                </div>
                {rencontreOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
                )}
              </button>

              {rencontreOpen && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Visible dans Ondes Rencontre
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Masquer si vous ne souhaitez plus apparaître dans la recherche.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRVisible((v) => !v)}
                      className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold shrink-0 transition-colors ${
                        rVisible
                          ? 'bg-teal-700 text-white'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {rVisible ? 'Visible' : 'Masqué'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      maxLength={48}
                      value={rCity}
                      onChange={(e) => setRCity(e.target.value)}
                      placeholder="Ville (ex. Abidjan, Lyon…)"
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      maxLength={60}
                      value={rMood}
                      onChange={(e) => setRMood(e.target.value)}
                      placeholder="Humeur du jour"
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <textarea
                    rows={2}
                    maxLength={140}
                    value={rBio}
                    onChange={(e) => setRBio(e.target.value)}
                    placeholder="Courte bio (140 caractères max)"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />

                  <input
                    type="text"
                    value={rInterests}
                    onChange={(e) => setRInterests(e.target.value)}
                    placeholder="Centres d’intérêt (ex. Musique, Tech, Sport)"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {rencontreFeedback}
                    </span>
                    <button
                      type="button"
                      disabled={!isOnline || savingRencontre}
                      onClick={async () => {
                        setSavingRencontre(true);
                        setRencontreFeedback('');
                        const parsedInterests = Array.from(
                          new Set(
                            rInterests
                              .split(/[,;#]/)
                              .map((s) => s.trim().slice(0, 24))
                              .filter(Boolean)
                          )
                        ).slice(0, 5);
                        const res = await onUpdateRencontreProfile({
                          city: rCity.trim().slice(0, 48),
                          mood: rMood.trim().slice(0, 60),
                          bio: rBio.trim().slice(0, 140),
                          interests: parsedInterests,
                          rencontreVisible: rVisible,
                        });
                        setSavingRencontre(false);
                        setRencontreFeedback(
                          res.ok
                            ? 'Profil Rencontre enregistré.'
                            : res.error || 'Échec de l’enregistrement.'
                        );
                      }}
                      className="min-h-[38px] rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40"
                    >
                      {savingRencontre ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section repliable 3 : Synchronisation, QR & Hors ligne */}
          <div className="pt-5 space-y-3.5">
            <button
              type="button"
              aria-expanded={syncToolsOpen}
              onClick={() => setSyncToolsOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Laptop className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>{t('profile.devices_title')}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Carte contact, clé multi-appareils · Sync : {lastSyncLabel}
                  {pendingCount > 0 ? ` · ${pendingCount} en file` : ''}
                </p>
              </div>
              {syncToolsOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
              )}
            </button>

            {syncToolsOpen && (
              <div className="space-y-3.5 pt-1">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveQRTab((v) => (v === 'contact' ? 'none' : 'contact'))
                    }
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      activeQRTab === 'contact'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Carte contact</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveQRTab((v) => (v === 'sync' ? 'none' : 'sync'))
                    }
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      activeQRTab === 'sync'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Laptop className="h-3.5 w-3.5" />
                    <span>Multi-appareils</span>
                  </button>
                </div>

                {activeQRTab === 'contact' && (
                  <QRCodeView value={contactCapsule} label="Ma carte contact Ondes" size={190} />
                )}

                {activeQRTab === 'sync' && (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Clé de synchronisation
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          Dernière sync : {lastSyncLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 break-all">
                          {profile.syncKey}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopySyncDetails}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 shrink-0"
                        >
                          {copiedSync ? (
                            <>
                              <Check className="h-3 w-3 text-teal-600" />
                              Copié
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copier
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Conservez précieusement ce code et cette clé : ils permettent de retrouver ce compte sur un autre appareil et de réinitialiser votre mot de passe en cas d’oubli.
                      </p>
                    </div>

                    <QRCodeView
                      value={accountSyncCapsule}
                      label="QR de liaison de compte Ondes"
                      size={180}
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!isOnline || syncing}
                        onClick={onForceSync}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                        <span>{syncing ? 'Synchro...' : 'Synchroniser maintenant'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLinkForm((v) => !v)}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {showLinkForm ? 'Masquer liaison' : 'Importer un autre compte'}
                      </button>
                    </div>

                    {showLinkForm && (
                      <form
                        onSubmit={handleSubmitLink}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Relier cet appareil à un compte existant
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenScanner();
                            }}
                            className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                          >
                            Scanner QR
                          </button>
                        </div>
                        <input
                          type="text"
                          value={linkCode}
                          onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                          placeholder="Code Ondes (ex. OND-R4C4)"
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={linkKey}
                          onChange={(e) => setLinkKey(e.target.value.toUpperCase())}
                          placeholder="Clé de synchronisation (XXXX-XXXX-XXXX)"
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:text-slate-100"
                        />
                        {linkError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">
                            {linkError}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={linking || !linkCode.trim() || !linkKey.trim()}
                          className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 py-2 text-xs font-medium text-white dark:text-slate-900 disabled:opacity-40"
                        >
                          {linking ? 'Connexion...' : 'Fusionner avec ce compte'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {onOpenOutbox && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenOutbox();
                      }}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Clock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>
                        {t('profile.offline_queue')} ({pendingCount})
                      </span>
                    </button>
                  )}

                  {onToggleSimulatedOffline && (
                    <button
                      type="button"
                      onClick={onToggleSimulatedOffline}
                      className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
                        simulatedOffline
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Plane className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {simulatedOffline
                          ? t('profile.leave_offline')
                          : t('profile.sim_offline')}
                      </span>
                    </button>
                  )}
                </div>

                <div className="space-y-2 empty:hidden">
                  <PWAInstallButton variant="prominent" />
                  {onOpenWelcomeGuide && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWelcomeGuide();
                      }}
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                      <span>{t('profile.review_guide')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
