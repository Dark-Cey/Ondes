import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { getAdditionalUserInfo, signInWithPopup, type User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import type { OndesAuthUserPayload } from '../types/messaging';
import { APP_LANGUAGES, useI18n } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import {
  saveAuthVaultEntry,
  tryUnlockAuthVaultEntry,
} from '../utils/firebaseAuthVault';

interface AuthModalProps {
  isOnline: boolean;
  canDismiss: boolean;
  fullPage?: boolean;
  currentUser: User | null;
  localProfile?: { code: string; name: string; syncKey: string } | null;
  onAuthenticated: (
    user: User,
    options?: { isNewSignup?: boolean }
  ) => Promise<void>;
  onOndesAuth: (
    session: OndesAuthUserPayload,
    options?: { isNewSignup?: boolean }
  ) => Promise<void>;
  onClose?: () => void;
}

const COUNTRY_DIAL_OPTIONS = [
  { dial: '+242', label: 'Congo (+242)', sample: '06 123 45 67' },
  { dial: '+243', label: 'RD Congo (+243)', sample: '81 234 56 78' },
  { dial: '+241', label: 'Gabon (+241)', sample: '06 12 34 56' },
  { dial: '+237', label: 'Cameroun (+237)', sample: '6 71 23 45 67' },
  { dial: '+225', label: 'Côte d’Ivoire (+225)', sample: '07 12 34 56 78' },
  { dial: '+221', label: 'Sénégal (+221)', sample: '77 123 45 67' },
  { dial: '+229', label: 'Bénin (+229)', sample: '01 97 12 34 56' },
  { dial: '+228', label: 'Togo (+228)', sample: '90 12 34 56' },
  { dial: '+223', label: 'Mali (+223)', sample: '70 12 34 56' },
  { dial: '+226', label: 'Burkina Faso (+226)', sample: '70 12 34 56' },
  { dial: '+224', label: 'Guinée (+224)', sample: '622 12 34 56' },
  { dial: '+212', label: 'Maroc (+212)', sample: '6 12 34 56 78' },
  { dial: '+213', label: 'Algérie (+213)', sample: '5 51 23 45 67' },
  { dial: '+216', label: 'Tunisie (+216)', sample: '20 123 456' },
  { dial: '+33', label: 'France (+33)', sample: '6 12 34 56 78' },
  { dial: '+32', label: 'Belgique (+32)', sample: '470 12 34 56' },
  { dial: '+41', label: 'Suisse (+41)', sample: '79 123 45 67' },
  { dial: '+44', label: 'Royaume-Uni (+44)', sample: '7700 900123' },
  { dial: '+1', label: 'USA / Canada (+1)', sample: '555 123 4567' },
  { dial: '+', label: 'Autre pays (+...)', sample: '+XXX 123 456 789' },
];

export function normalizePhoneForFirebase(
  rawInput: string,
  defaultDial: string
): { valid: boolean; e164: string; hint?: string } {
  const cleanedRaw = rawInput.replace(/[^\d+]/g, '');
  if (!cleanedRaw) {
    return { valid: false, e164: '', hint: 'Saisissez votre numéro.' };
  }

  let candidate = cleanedRaw;
  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2)}`;
  }

  if (!candidate.startsWith('+')) {
    const cleanDigits = candidate.replace(/\D/g, '');
    if (defaultDial === '+') {
      candidate = `+${cleanDigits}`;
    } else {
      const dialDigits = defaultDial.replace('+', '');
      if (
        cleanDigits.startsWith(dialDigits) &&
        cleanDigits.length >= dialDigits.length + 8
      ) {
        candidate = `+${cleanDigits}`;
      } else {
        candidate = `${defaultDial}${cleanDigits}`;
      }
    }
  } else {
    candidate = `+${candidate.slice(1).replace(/\D/g, '')}`;
  }

  if (candidate.startsWith('+242')) {
    let national = candidate.slice(4);
    if (national.length === 8 && /^[456]/.test(national)) {
      national = `0${national}`;
    }
    const normalized = `+242${national}`;
    if (/^\+242\d{8,10}$/.test(normalized)) {
      return { valid: true, e164: normalized };
    }
    return {
      valid: false,
      e164: normalized,
      hint: 'Numéro +242 : indiquez les 9 chiffres après +242 (ex. +242 06 123 45 67).',
    };
  }

  if (candidate.startsWith('+33')) {
    let national = candidate.slice(3);
    if (national.startsWith('0') && national.length === 10) {
      national = national.slice(1);
    }
    const normalized = `+33${national}`;
    if (/^\+33[1-9]\d{8}$/.test(normalized)) {
      return { valid: true, e164: normalized };
    }
    return {
      valid: false,
      e164: normalized,
      hint: 'Numéro +33 : indiquez 9 chiffres après +33 (ex. +33 6 12 34 56 78).',
    };
  }

  if (/^\+[1-9]\d{7,14}$/.test(candidate)) {
    return { valid: true, e164: candidate };
  }

  return {
    valid: false,
    e164: candidate,
    hint: 'Format international requis (ex. +242 06 123 45 67).',
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Connexion Google annulée.';
    case 'auth/popup-blocked':
      return 'La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups pour Ondes.';
    case 'auth/unauthorized-domain':
      return 'Ce domaine doit être autorisé dans Firebase Console → Authentication → Settings → Domaines autorisés.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return `Ce mode de connexion n'est pas encore activé dans Firebase Console (Authentication → Sign-in method pour le projet ${firebaseConfig.projectId}).`;
    case 'auth/network-request-failed':
      return 'Connexion réseau impossible. Vérifiez votre accès internet.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Impossible de finaliser la connexion.';
  }
}

async function readJsonSafe<T>(resp: Response): Promise<T | null> {
  try {
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOnline,
  canDismiss,
  fullPage = false,
  localProfile,
  onAuthenticated,
  onOndesAuth,
  onClose,
}) => {
  const { lang, setLang, t } = useI18n();
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [phoneMode, setPhoneMode] = useState<'signin' | 'signup'>('signin');
  const [countryDial, setCountryDial] = useState('+242');
  const [phoneInput, setPhoneInput] = useState('');
  const [phonePassword, setPhonePassword] = useState('');
  const [showPhonePassword, setShowPhonePassword] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetOndesCode, setResetOndesCode] = useState('');
  const [resetSyncKey, setResetSyncKey] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailResendWait, setEmailResendWait] = useState(0);

  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [phoneResendWait, setPhoneResendWait] = useState(0);

  const [loadingProvider, setLoadingProvider] = useState<
    null | 'google' | 'email' | 'phone' | 'reset'
  >(null);
  const [sendingCodeTarget, setSendingCodeTarget] = useState<
    null | 'email' | 'phone'
  >(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorHintAction, setErrorHintAction] = useState<
    null | 'switch_email_signup' | 'switch_email_signin' | 'switch_phone_signup' | 'switch_phone_signin'
  >(null);
  const [infoMsg, setInfoMsg] = useState('');

  const [deliveryStatus, setDeliveryStatus] = useState<{
    emailDeliveryReady: boolean;
    smsDeliveryReady: boolean;
  }>({ emailDeliveryReady: false, smsDeliveryReady: false });

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    fetch('/api/auth/verification-status')
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data: { emailDeliveryReady?: boolean; smsDeliveryReady?: boolean } | null) => {
        if (cancelled || !data) return;
        setDeliveryStatus({
          emailDeliveryReady: Boolean(data.emailDeliveryReady),
          smsDeliveryReady: Boolean(data.smsDeliveryReady),
        });
      })
      .catch(() => {
        // Ignore network errors; server enforces verification status if active
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  useEffect(() => {
    if (emailResendWait <= 0 && phoneResendWait <= 0) return;
    const timer = window.setInterval(() => {
      setEmailResendWait((prev) => (prev > 0 ? prev - 1 : 0));
      setPhoneResendWait((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailResendWait, phoneResendWait]);

  const parsedPhone = useMemo(
    () => normalizePhoneForFirebase(phoneInput, countryDial),
    [phoneInput, countryDial]
  );

  const selectedCountryOption = useMemo(
    () =>
      COUNTRY_DIAL_OPTIONS.find((c) => c.dial === countryDial) ??
      COUNTRY_DIAL_OPTIONS[0],
    [countryDial]
  );

  const clearFeedback = () => {
    setErrorMsg('');
    setErrorHintAction(null);
    setInfoMsg('');
  };

  const resetEmailVerification = () => {
    setEmailCodeSent(false);
    setEmailOtpCode('');
    setEmailResendWait(0);
  };

  const resetPhoneVerification = () => {
    setPhoneCodeSent(false);
    setPhoneOtpCode('');
    setPhoneResendWait(0);
  };

  const requestSignupCode = async (target: 'email' | 'phone') => {
    if (!isOnline || loadingProvider || sendingCodeTarget) return;

    if (target === 'email') {
      const trimmedEmail = email.trim().toLowerCase();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setErrorMsg('Saisissez une adresse e-mail valide (ex. nom@mail.com).');
        setErrorHintAction(null);
        return;
      }
      if (!password || password.length < 6) {
        setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
        setErrorHintAction(null);
        return;
      }
      clearFeedback();
      setSendingCodeTarget('email');
      try {
        const resp = await fetch('/api/auth/email/send-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail }),
        });
        const data = await readJsonSafe<{
          ok?: boolean;
          error?: string;
          resendAfterSec?: number;
        }>(resp);

        if (!resp.ok || !data?.ok) {
          if (resp.status === 409) {
            setErrorMsg(
              data?.error ?? 'Un compte existe déjà avec cette adresse e-mail.'
            );
            setErrorHintAction('switch_email_signin');
          } else {
            setErrorMsg(
              data?.error ??
                `Impossible d’envoyer le code de validation (${resp.status}).`
            );
            setErrorHintAction(null);
          }
          return;
        }

        setEmailCodeSent(true);
        setEmailOtpCode('');
        setEmailResendWait(
          typeof data.resendAfterSec === 'number' ? data.resendAfterSec : 45
        );
        setInfoMsg(
          `Un code de validation à 6 chiffres a été envoyé à ${trimmedEmail}.`
        );
      } catch {
        setErrorMsg('Connexion réseau impossible. Vérifiez votre accès internet.');
        setErrorHintAction(null);
      } finally {
        setSendingCodeTarget(null);
      }
      return;
    }

    if (!parsedPhone.valid) {
      setErrorMsg(
        parsedPhone.hint ??
          'Format international requis (ex. +242 06 123 45 67).'
      );
      setErrorHintAction(null);
      return;
    }
    if (phonePassword.length < 6) {
      setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
      setErrorHintAction(null);
      return;
    }

    clearFeedback();
    setSendingCodeTarget('phone');
    try {
      const resp = await fetch('/api/auth/phone/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: parsedPhone.e164 }),
      });
      const data = await readJsonSafe<{
        ok?: boolean;
        error?: string;
        resendAfterSec?: number;
      }>(resp);

      if (!resp.ok || !data?.ok) {
        if (resp.status === 409) {
          setErrorMsg(
            data?.error ?? 'Un compte existe déjà avec ce numéro de téléphone.'
          );
          setErrorHintAction('switch_phone_signin');
        } else {
          setErrorMsg(
            data?.error ??
              `Impossible d’envoyer le SMS de validation (${resp.status}).`
          );
          setErrorHintAction(null);
        }
        return;
      }

      setPhoneCodeSent(true);
      setPhoneOtpCode('');
      setPhoneResendWait(
        typeof data.resendAfterSec === 'number' ? data.resendAfterSec : 45
      );
      setInfoMsg(
        `Un code de validation à 6 chiffres a été envoyé par SMS au ${parsedPhone.e164}.`
      );
    } catch {
      setErrorMsg('Connexion réseau impossible. Vérifiez votre accès internet.');
      setErrorHintAction(null);
    } finally {
      setSendingCodeTarget(null);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!isOnline || loadingProvider || sendingCodeTarget) return;
    clearFeedback();
    setLoadingProvider('google');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const additionalInfo = getAdditionalUserInfo(cred);
      await onAuthenticated(cred.user, {
        isNewSignup: additionalInfo?.isNewUser ? true : undefined,
      });
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || loadingProvider || sendingCodeTarget) return;
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Saisissez une adresse e-mail valide (ex. nom@mail.com).');
      setErrorHintAction(null);
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
      setErrorHintAction(null);
      return;
    }

    const requiresEmailOtp =
      emailMode === 'signup' && deliveryStatus.emailDeliveryReady;

    if (requiresEmailOtp && !emailCodeSent) {
      await requestSignupCode('email');
      return;
    }

    const cleanCode = emailOtpCode.trim();
    if (requiresEmailOtp && !/^\d{6}$/.test(cleanCode)) {
      setErrorMsg(
        'Saisissez le code de validation à 6 chiffres reçu par e-mail.'
      );
      setErrorHintAction(null);
      return;
    }

    clearFeedback();
    setLoadingProvider('email');

    try {
      const endpoint =
        emailMode === 'signup'
          ? '/api/auth/email/register'
          : '/api/auth/email/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          password,
          ...(requiresEmailOtp ? { verificationCode: cleanCode } : {}),
          localProfile,
        }),
      });
      const data = await readJsonSafe<{
        ok?: boolean;
        code?: string;
        error?: string;
        user?: OndesAuthUserPayload;
      }>(resp);

      if (!resp.ok || !data?.ok || !data?.user) {
        if (
          emailMode === 'signin' &&
          (resp.status === 404 || data?.code === 'ACCOUNT_NOT_FOUND')
        ) {
          const unlocked = await tryUnlockAuthVaultEntry(
            'email',
            trimmedEmail,
            password
          );
          if (unlocked.status === 'unlocked') {
            const restoreResp = await fetch('/api/auth/restore-credential', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                provider: 'email',
                identifier: trimmedEmail,
                password,
                authUid: unlocked.payload.authUid,
                ondesCode: unlocked.payload.ondesCode,
                displayName: unlocked.payload.displayName,
                syncKey: unlocked.payload.syncKey,
              }),
            });
            const restoreData = await readJsonSafe<{
              ok?: boolean;
              error?: string;
              user?: OndesAuthUserPayload;
            }>(restoreResp);
            if (restoreResp.ok && restoreData?.ok && restoreData?.user) {
              await saveAuthVaultEntry(
                'email',
                trimmedEmail,
                password,
                {
                  authUid: restoreData.user.authUid,
                  ondesCode: restoreData.user.ondesCode,
                  displayName: restoreData.user.displayName,
                  syncKey: restoreData.user.syncKey,
                },
                { forceUpdate: false }
              );
              await onOndesAuth(restoreData.user, { isNewSignup: false });
              return;
            }
            setErrorMsg(
              restoreData?.error ??
                'Impossible de restaurer la session pour le moment. Réessayez.'
            );
            setErrorHintAction(null);
            return;
          }
          if (unlocked.status === 'wrong_password') {
            setErrorMsg(
              'Mot de passe incorrect pour ce compte. Vérifiez la saisie avec l’icône œil ou utilisez « Mot de passe oublié ? ».'
            );
            setErrorHintAction(null);
            return;
          }
          setErrorMsg(
            'Aucun compte trouvé avec cette adresse e-mail. Si vous utilisiez Google, cliquez sur « Continuer avec Google ». Sinon, créez votre compte.'
          );
          setErrorHintAction('switch_email_signup');
        } else if (resp.status === 401 && emailMode === 'signin') {
          if (data?.code === 'WRONG_PASSWORD') {
            setErrorMsg(
              'Mot de passe incorrect. Vérifiez la saisie avec l’icône œil ou utilisez « Mot de passe oublié ? ».'
            );
            setErrorHintAction(null);
          } else {
            const unlocked = await tryUnlockAuthVaultEntry(
              'email',
              trimmedEmail,
              password
            );
            if (unlocked.status === 'wrong_password') {
              setErrorMsg(
                'Mot de passe incorrect pour ce compte. Vérifiez la saisie avec l’icône œil.'
              );
              setErrorHintAction(null);
            } else {
              setErrorMsg(
                data?.error ??
                  'E-mail ou mot de passe incorrect. Si c’est votre première fois, créez un compte.'
              );
              setErrorHintAction('switch_email_signup');
            }
          }
        } else if (resp.status === 409 && emailMode === 'signup') {
          setErrorMsg(
            data?.error ?? 'Un compte existe déjà avec cette adresse e-mail.'
          );
          setErrorHintAction('switch_email_signin');
        } else {
          setErrorMsg(
            data?.error ??
              `Erreur serveur (${resp.status}). Réessayez dans un instant.`
          );
          setErrorHintAction(null);
        }
        return;
      }

      await saveAuthVaultEntry(
        'email',
        trimmedEmail,
        password,
        {
          authUid: data.user.authUid,
          ondesCode: data.user.ondesCode,
          displayName: data.user.displayName,
          syncKey: data.user.syncKey,
        },
        { forceUpdate: emailMode === 'signup' }
      );
      await onOndesAuth(data.user, { isNewSignup: emailMode === 'signup' });
    } catch {
      setErrorMsg('Connexion réseau impossible. Vérifiez votre accès internet.');
      setErrorHintAction(null);
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleOpenEmailReset = () => {
    clearFeedback();
    setResetOpen(true);
    setInfoMsg(
      'Renseignez votre code Ondes (OND-XXXX) et votre clé de synchronisation (dans Mon profil) pour définir un nouveau mot de passe.'
    );
  };

  const handleOndesPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || loadingProvider) return;

    const identifier =
      method === 'phone' ? parsedPhone.e164 : email.trim().toLowerCase();

    if (method === 'phone' && !parsedPhone.valid) {
      setErrorMsg(
        parsedPhone.hint ??
          'Format international requis (ex. +242 06 123 45 67).'
      );
      return;
    }
    if (method === 'email' && (!identifier || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier))) {
      setErrorMsg('Saisissez une adresse e-mail valide.');
      return;
    }
    if (!resetOndesCode.trim() || !resetSyncKey.trim()) {
      setErrorMsg('Saisissez votre code Ondes et votre clé de synchronisation.');
      return;
    }
    if (resetNewPassword.length < 6 || resetNewPassword.length > 128) {
      setErrorMsg('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    clearFeedback();
    setLoadingProvider('reset');
    try {
      const resp = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: method,
          identifier,
          ondesCode: resetOndesCode.trim().toUpperCase(),
          syncKey: resetSyncKey.trim().toUpperCase(),
          newPassword: resetNewPassword,
        }),
      });
      const data = await readJsonSafe<{
        ok?: boolean;
        error?: string;
        user?: OndesAuthUserPayload;
      }>(resp);
      if (!resp.ok || !data?.ok || !data?.user) {
        setErrorMsg(
          data?.error ?? 'Impossible de réinitialiser le mot de passe.'
        );
        return;
      }
      await saveAuthVaultEntry(
        method,
        identifier,
        resetNewPassword,
        {
          authUid: data.user.authUid,
          ondesCode: data.user.ondesCode,
          displayName: data.user.displayName,
          syncKey: data.user.syncKey,
        },
        { forceUpdate: true }
      );
      setResetOpen(false);
      setResetNewPassword('');
      await onOndesAuth(data.user, { isNewSignup: false });
    } catch {
      setErrorMsg('Connexion réseau impossible. Vérifiez votre accès internet.');
    } finally {
      setLoadingProvider(null);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || loadingProvider || sendingCodeTarget) return;

    if (!parsedPhone.valid) {
      setErrorMsg(
        parsedPhone.hint ??
          'Format international requis (ex. +242 06 123 45 67).'
      );
      setErrorHintAction(null);
      return;
    }
    if (phonePassword.length < 6) {
      setErrorMsg('Le mot de passe doit contenir au moins 6 caractères.');
      setErrorHintAction(null);
      return;
    }

    const requiresPhoneOtp =
      phoneMode === 'signup' && deliveryStatus.smsDeliveryReady;

    if (requiresPhoneOtp && !phoneCodeSent) {
      await requestSignupCode('phone');
      return;
    }

    const cleanCode = phoneOtpCode.trim();
    if (requiresPhoneOtp && !/^\d{6}$/.test(cleanCode)) {
      setErrorMsg(
        'Saisissez le code de validation à 6 chiffres reçu par SMS.'
      );
      setErrorHintAction(null);
      return;
    }

    clearFeedback();
    setLoadingProvider('phone');
    try {
      const endpoint =
        phoneMode === 'signup'
          ? '/api/auth/phone/register'
          : '/api/auth/phone/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: parsedPhone.e164,
          password: phonePassword,
          ...(requiresPhoneOtp ? { verificationCode: cleanCode } : {}),
          localProfile,
        }),
      });
      const data = await readJsonSafe<{
        ok?: boolean;
        code?: string;
        error?: string;
        user?: OndesAuthUserPayload;
      }>(resp);

      if (!resp.ok || !data?.ok || !data?.user) {
        if (
          phoneMode === 'signin' &&
          (resp.status === 404 || data?.code === 'ACCOUNT_NOT_FOUND')
        ) {
          const unlocked = await tryUnlockAuthVaultEntry(
            'phone',
            parsedPhone.e164,
            phonePassword
          );
          if (unlocked.status === 'unlocked') {
            const restoreResp = await fetch('/api/auth/restore-credential', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                provider: 'phone',
                identifier: parsedPhone.e164,
                password: phonePassword,
                authUid: unlocked.payload.authUid,
                ondesCode: unlocked.payload.ondesCode,
                displayName: unlocked.payload.displayName,
                syncKey: unlocked.payload.syncKey,
              }),
            });
            const restoreData = await readJsonSafe<{
              ok?: boolean;
              error?: string;
              user?: OndesAuthUserPayload;
            }>(restoreResp);
            if (restoreResp.ok && restoreData?.ok && restoreData?.user) {
              await saveAuthVaultEntry(
                'phone',
                parsedPhone.e164,
                phonePassword,
                {
                  authUid: restoreData.user.authUid,
                  ondesCode: restoreData.user.ondesCode,
                  displayName: restoreData.user.displayName,
                  syncKey: restoreData.user.syncKey,
                },
                { forceUpdate: false }
              );
              await onOndesAuth(restoreData.user, { isNewSignup: false });
              return;
            }
            setErrorMsg(
              restoreData?.error ??
                'Impossible de restaurer la session pour le moment. Réessayez.'
            );
            setErrorHintAction(null);
            return;
          }
          if (unlocked.status === 'wrong_password') {
            setErrorMsg(
              'Mot de passe incorrect pour ce compte. Vérifiez la saisie avec l’icône œil ou utilisez « Mot de passe oublié ? ».'
            );
            setErrorHintAction(null);
            return;
          }
          setErrorMsg(
            'Aucun compte trouvé avec ce numéro de téléphone. Vérifiez l’indicatif pays ou créez votre compte.'
          );
          setErrorHintAction('switch_phone_signup');
        } else if (resp.status === 401 && phoneMode === 'signin') {
          if (data?.code === 'WRONG_PASSWORD') {
            setErrorMsg(
              'Mot de passe incorrect. Vérifiez la saisie avec l’icône œil ou utilisez « Mot de passe oublié ? ».'
            );
            setErrorHintAction(null);
          } else {
            const unlocked = await tryUnlockAuthVaultEntry(
              'phone',
              parsedPhone.e164,
              phonePassword
            );
            if (unlocked.status === 'wrong_password') {
              setErrorMsg(
                'Mot de passe incorrect pour ce compte. Vérifiez la saisie avec l’icône œil.'
              );
              setErrorHintAction(null);
            } else {
              setErrorMsg(
                data?.error ??
                  'Numéro ou mot de passe incorrect. Si c’est votre première fois, créez un compte.'
              );
              setErrorHintAction('switch_phone_signup');
            }
          }
        } else if (resp.status === 409 && phoneMode === 'signup') {
          setErrorMsg(
            data?.error ?? 'Un compte existe déjà avec ce numéro de téléphone.'
          );
          setErrorHintAction('switch_phone_signin');
        } else {
          setErrorMsg(
            data?.error ??
              `Erreur serveur (${resp.status}). Réessayez dans un instant.`
          );
          setErrorHintAction(null);
        }
        return;
      }

      await saveAuthVaultEntry(
        'phone',
        parsedPhone.e164,
        phonePassword,
        {
          authUid: data.user.authUid,
          ondesCode: data.user.ondesCode,
          displayName: data.user.displayName,
          syncKey: data.user.syncKey,
        },
        { forceUpdate: phoneMode === 'signup' }
      );
      await onOndesAuth(data.user, { isNewSignup: phoneMode === 'signup' });
    } catch {
      setErrorMsg('Connexion réseau impossible. Vérifiez votre accès internet.');
      setErrorHintAction(null);
    } finally {
      setLoadingProvider(null);
    }
  };

  return (
    <div
      className={
        fullPage
          ? 'min-h-dvh w-full flex items-center justify-center ondes-canvas-bg p-4 sm:p-6 overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4'
      }
    >
      <div
        role={fullPage ? 'main' : 'dialog'}
        aria-modal={fullPage ? undefined : 'true'}
        aria-label={t('auth.login_title')}
        className={`w-full ${
          fullPage
            ? 'max-w-md lg:max-w-4xl lg:grid lg:grid-cols-12 lg:overflow-hidden rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 lg:p-0 shadow-xl my-auto'
            : 'max-w-md max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl'
        }`}
      >
        {fullPage && (
          <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-900 dark:bg-slate-950 p-9 text-white border-r border-slate-800">
            <div className="space-y-5">
              <div className="inline-flex items-center gap-3">
                <img
                  src="/icon.svg"
                  alt=""
                  className="h-10 w-10 rounded-xl shadow-xs"
                  referrerPolicy="no-referrer"
                />
                <span className="font-display text-xl font-bold tracking-tight">
                  Ondes
                </span>
              </div>
              <h2 className="font-display text-2xl font-bold leading-snug text-balance text-white">
                {t('auth.hero_title')}
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                {t('auth.hero_desc')}
              </p>
            </div>

            <div className="space-y-3 border-t border-slate-800 pt-6 text-xs text-slate-300">
              <p>{t('auth.hero_p1')}</p>
              <p className="border-t border-slate-800/80 pt-3">
                {t('auth.hero_p2')}
              </p>
              <p className="border-t border-slate-800/80 pt-3">
                {t('auth.hero_p3')}
              </p>
            </div>
          </div>
        )}

        <div className={fullPage ? 'lg:col-span-7 lg:p-8' : ''}>
          {!fullPage && (
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
          )}

          {/* Language Switcher */}
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Globe className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{t('lang.label')}</span>
            </div>
            <div
              role="group"
              aria-label={t('lang.title')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5"
            >
              {APP_LANGUAGES.map((opt) => {
                const active = lang === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLang(opt.id)}
                    aria-pressed={active}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.nativeLabel}
                  </button>
                );
              })}
            </div>
          </div>

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt=""
              className="h-11 w-11 rounded-xl shadow-xs shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {fullPage ? t('auth.welcome') : t('auth.login_title')}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('auth.subtitle')}
              </p>
            </div>
          </div>
          {canDismiss && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {!isOnline && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <WifiOff className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {t('auth.offline_notice')}
            </span>
          </div>
        )}

        {/* Connexion Google */}
        <div className="mt-5">
          <button
            type="button"
            disabled={!isOnline || Boolean(loadingProvider) || Boolean(sendingCodeTarget)}
            onClick={handleGoogleSignIn}
            className="flex w-full min-h-[46px] items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            {loadingProvider === 'google' ? (
              <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-teal-400" />
            ) : (
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>{t('auth.continue_google')}</span>
          </button>
        </div>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {t('auth.or_choose')}
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        {/* Sélecteur E-mail / Téléphone */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setMethod('email');
              setResetOpen(false);
              clearFeedback();
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors ${
              method === 'email'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            <span>{t('auth.by_email')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('phone');
              setResetOpen(false);
              clearFeedback();
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors ${
              method === 'phone'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Phone className="h-3.5 w-3.5" />
            <span>{t('auth.by_phone')}</span>
          </button>
        </div>

        {resetOpen ? (
          <form onSubmit={handleOndesPasswordReset} className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <KeyRound className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                <span>Réinitialiser le mot de passe</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetOpen(false);
                  clearFeedback();
                }}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                {t('common.back')}
              </button>
            </div>

            {method === 'email' ? (
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFeedback();
                }}
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Adresse e-mail du compte"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={countryDial}
                  onChange={(e) => {
                    setCountryDial(e.target.value);
                    clearFeedback();
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none sm:w-44 shrink-0"
                >
                  {COUNTRY_DIAL_OPTIONS.map((opt) => (
                    <option key={opt.dial} value={opt.dial}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    clearFeedback();
                  }}
                  autoComplete="tel"
                  placeholder={selectedCountryOption.sample}
                  className="w-full min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={resetOndesCode}
                onChange={(e) => setResetOndesCode(e.target.value)}
                placeholder="Code Ondes (ex. OND-R4C9)"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <input
                type="text"
                value={resetSyncKey}
                onChange={(e) => setResetSyncKey(e.target.value)}
                placeholder="Clé sync (XXXX-XXXX-XXXX)"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="relative">
              <input
                type={showResetPassword ? 'text' : 'password'}
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Nouveau mot de passe (6+ caractères)"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3.5 pr-11 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowResetPassword((v) => !v)}
                aria-label={
                  showResetPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showResetPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={!isOnline || Boolean(loadingProvider)}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {loadingProvider === 'reset' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              <span>Réinitialiser et me connecter</span>
            </button>
          </form>
        ) : method === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setEmailMode('signin');
                  resetEmailVerification();
                  clearFeedback();
                }}
                className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors ${
                  emailMode === 'signin'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('auth.signin_tab')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailMode('signup');
                  setResetOpen(false);
                  resetEmailVerification();
                  clearFeedback();
                }}
                className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors ${
                  emailMode === 'signup'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('auth.signup_tab')}
              </button>
            </div>

            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailCodeSent) resetEmailVerification();
                if (errorMsg || infoMsg) clearFeedback();
              }}
              disabled={emailMode === 'signup' && emailCodeSent}
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="exemple@mail.com"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none disabled:opacity-65"
            />

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) clearFeedback();
                }}
                autoComplete={
                  emailMode === 'signup' ? 'new-password' : 'current-password'
                }
                placeholder={t('auth.password_placeholder')}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3.5 pr-11 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {emailMode === 'signup' && deliveryStatus.emailDeliveryReady && !emailCodeSent && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Un code de validation à 6 chiffres sera envoyé à cette adresse pour vérifier qu’elle existe.
              </p>
            )}

            {emailMode === 'signup' && deliveryStatus.emailDeliveryReady && emailCodeSent && (
              <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-teal-900 dark:text-teal-200 truncate">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span className="truncate">Code envoyé à {email.trim().toLowerCase()}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      resetEmailVerification();
                      clearFeedback();
                    }}
                    className="shrink-0 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {t('common.edit')}
                  </button>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={emailOtpCode}
                  onChange={(e) => {
                    setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Code à 6 chiffres"
                  className="w-full min-h-[42px] rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-950 px-3 py-2 text-center font-mono text-base font-semibold tracking-[0.35em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />

                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                  <span>Expire dans 10 min</span>
                  <button
                    type="button"
                    disabled={emailResendWait > 0 || Boolean(sendingCodeTarget) || Boolean(loadingProvider)}
                    onClick={() => requestSignupCode('email')}
                    className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>
                      {emailResendWait > 0
                        ? `Renvoyer (${emailResendWait}s)`
                        : 'Renvoyer le code'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {emailMode === 'signin' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!isOnline || Boolean(loadingProvider)}
                  onClick={handleOpenEmailReset}
                  className="text-xs text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400 disabled:opacity-50"
                >
                  {t('auth.forgot_password')}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={!isOnline || Boolean(loadingProvider) || Boolean(sendingCodeTarget)}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {loadingProvider === 'email' || sendingCodeTarget === 'email' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>
                {emailMode === 'signin'
                  ? t('auth.signin_email_btn')
                  : !deliveryStatus.emailDeliveryReady
                  ? t('auth.signup_email_btn')
                  : emailCodeSent
                  ? t('auth.validate_create')
                  : t('auth.send_code')}
              </span>
            </button>
          </form>
        ) : (
          <form onSubmit={handlePhoneSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setPhoneMode('signin');
                  resetPhoneVerification();
                  clearFeedback();
                }}
                className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors ${
                  phoneMode === 'signin'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('auth.signin_tab')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhoneMode('signup');
                  setResetOpen(false);
                  resetPhoneVerification();
                  clearFeedback();
                }}
                className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors ${
                  phoneMode === 'signup'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('auth.signup_tab')}
              </button>
            </div>

            <div>
              <label
                htmlFor="ondes-country-dial"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Indicatif pays (+242 Congo pris en charge)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  id="ondes-country-dial"
                  value={countryDial}
                  disabled={phoneMode === 'signup' && phoneCodeSent}
                  onChange={(e) => {
                    setCountryDial(e.target.value);
                    if (phoneCodeSent) resetPhoneVerification();
                    clearFeedback();
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none sm:w-44 shrink-0 disabled:opacity-65"
                >
                  {COUNTRY_DIAL_OPTIONS.map((opt) => (
                    <option key={opt.dial} value={opt.dial}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  id="ondes-phone-input"
                  type="tel"
                  value={phoneInput}
                  disabled={phoneMode === 'signup' && phoneCodeSent}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    if (phoneCodeSent) resetPhoneVerification();
                    if (errorMsg || infoMsg) clearFeedback();
                  }}
                  autoComplete="tel"
                  placeholder={selectedCountryOption.sample}
                  className="w-full min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none disabled:opacity-65"
                />
              </div>

              {phoneInput.trim() ? (
                <p
                  className={`mt-1.5 text-[11px] font-medium ${
                    parsedPhone.valid
                      ? 'text-teal-700 dark:text-teal-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {parsedPhone.valid
                    ? `Numéro valide : ${parsedPhone.e164}`
                    : parsedPhone.hint}
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Saisissez votre numéro local (ex. 06 123 45 67 pour +242) ou complet avec « + ».
                </p>
              )}
            </div>

            <div className="relative">
              <input
                type={showPhonePassword ? 'text' : 'password'}
                value={phonePassword}
                onChange={(e) => {
                  setPhonePassword(e.target.value);
                  if (errorMsg) clearFeedback();
                }}
                autoComplete={
                  phoneMode === 'signup' ? 'new-password' : 'current-password'
                }
                placeholder={t('auth.password_placeholder')}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3.5 pr-11 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPhonePassword((v) => !v)}
                aria-label={
                  showPhonePassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPhonePassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {phoneMode === 'signup' && deliveryStatus.smsDeliveryReady && !phoneCodeSent && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Un code de validation à 6 chiffres sera envoyé par SMS pour vérifier que ce numéro existe.
              </p>
            )}

            {phoneMode === 'signup' && deliveryStatus.smsDeliveryReady && phoneCodeSent && (
              <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-teal-900 dark:text-teal-200 truncate">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                    <span className="truncate">SMS envoyé au {parsedPhone.e164}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      resetPhoneVerification();
                      clearFeedback();
                    }}
                    className="shrink-0 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {t('common.edit')}
                  </button>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={phoneOtpCode}
                  onChange={(e) => {
                    setPhoneOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Code à 6 chiffres"
                  className="w-full min-h-[42px] rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-950 px-3 py-2 text-center font-mono text-base font-semibold tracking-[0.35em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />

                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                  <span>Expire dans 10 min</span>
                  <button
                    type="button"
                    disabled={phoneResendWait > 0 || Boolean(sendingCodeTarget) || Boolean(loadingProvider)}
                    onClick={() => requestSignupCode('phone')}
                    className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-50 disabled:no-underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>
                      {phoneResendWait > 0
                        ? `Renvoyer (${phoneResendWait}s)`
                        : 'Renvoyer le SMS'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {phoneMode === 'signin' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!isOnline || Boolean(loadingProvider)}
                  onClick={() => {
                    setResetOpen(true);
                    clearFeedback();
                  }}
                  className="text-xs text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400 disabled:opacity-50"
                >
                  {t('auth.forgot_password')}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={!isOnline || Boolean(loadingProvider) || Boolean(sendingCodeTarget)}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {loadingProvider === 'phone' || sendingCodeTarget === 'phone' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Phone className="h-4 w-4" />
              )}
              <span>
                {phoneMode === 'signin'
                  ? t('auth.signin_phone_btn')
                  : !deliveryStatus.smsDeliveryReady
                  ? t('auth.signup_phone_btn')
                  : phoneCodeSent
                  ? t('auth.validate_create')
                  : t('auth.send_code')}
              </span>
            </button>
          </form>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {errorHintAction && (
              <button
                type="button"
                onClick={() => {
                  if (errorHintAction === 'switch_email_signup') {
                    setMethod('email');
                    setEmailMode('signup');
                    resetEmailVerification();
                  } else if (errorHintAction === 'switch_email_signin') {
                    setMethod('email');
                    setEmailMode('signin');
                    resetEmailVerification();
                  } else if (errorHintAction === 'switch_phone_signup') {
                    setMethod('phone');
                    setPhoneMode('signup');
                    resetPhoneVerification();
                  } else if (errorHintAction === 'switch_phone_signin') {
                    setMethod('phone');
                    setPhoneMode('signin');
                    resetPhoneVerification();
                  }
                  clearFeedback();
                }}
                className="inline-flex items-center rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
              >
                {errorHintAction === 'switch_email_signup' ||
                errorHintAction === 'switch_phone_signup'
                  ? 'Passer à « Créer un compte »'
                  : 'Passer à « Se connecter »'}
              </button>
            )}
          </div>
        )}

        {infoMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50 dark:bg-teal-950/40 px-3 py-2.5 text-xs text-teal-800 dark:text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {fullPage && (
          <div className="mt-5 empty:hidden">
            <PWAInstallButton variant="prominent" />
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
