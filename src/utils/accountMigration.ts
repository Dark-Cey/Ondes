import type { AppThemeId, AuthProviderKind, Contact, UserProfile } from '../types/messaging';
import { isAppThemeId } from './themes';

export const ACCOUNT_MIGRATION_HASH_KEY = 'ondes_migrate';
const MIGRATION_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MIGRATION_FUTURE_SKEW_MS = 5 * 60 * 1000;
const VALID_ONDES_CODE_RE = /^OND-[A-Z0-9-]+$/;
const VALID_PROVIDERS = new Set<AuthProviderKind>(['google', 'email', 'phone']);

export interface AccountMigrationPayload {
  v: 1;
  ts: number;
  code: string;
  name: string;
  syncKey: string;
  authUid?: string;
  authProvider?: AuthProviderKind;
  authEmail?: string;
  authPhone?: string;
  nameUpdatedAt?: number;
  isPremium?: boolean;
  certificationMethod?: 'passcode' | 'mobile_money' | 'cloud';
  premiumExpiresAt?: number;
  appTheme?: AppThemeId;
  bio?: string;
  city?: string;
  mood?: string;
  interests?: string[];
  rencontreVisible?: boolean;
  contacts: Contact[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function buildAccountMigrationUrl(
  baseUrl: string,
  profile: UserProfile | null | undefined,
  contacts: Contact[] = []
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (
    !profile ||
    !profile.code ||
    !VALID_ONDES_CODE_RE.test(profile.code.trim().toUpperCase()) ||
    profile.code.trim().toUpperCase() === 'OND-GUIDE' ||
    !profile.syncKey ||
    profile.syncKey.trim().length < 6
  ) {
    return cleanBase;
  }

  const compactContacts = contacts
    .filter((c) => c && c.code && c.code.toUpperCase() !== 'OND-GUIDE')
    .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0))
    .slice(0, 60)
    .map((c) => ({
      i: c.id.slice(0, 64),
      c: c.code.trim().toUpperCase().slice(0, 24),
      n: (c.name || c.code).trim().slice(0, 48),
      ...(c.note ? { nt: c.note.slice(0, 120) } : {}),
      ...(c.isGroup ? { g: 1 } : {}),
      ...(c.groupCode ? { gc: c.groupCode.slice(0, 32) } : {}),
      ...(c.createdByCode ? { cb: c.createdByCode.slice(0, 24) } : {}),
      ...(Array.isArray(c.members) && c.members.length > 0
        ? {
            m: c.members.slice(0, 20).map((m) => ({
              c: m.code.trim().toUpperCase().slice(0, 24),
              n: (m.name || m.code).trim().slice(0, 48),
              ...(m.isPremium ? { p: 1 } : {}),
            })),
          }
        : {}),
      ...(c.isPremium ? { p: 1 } : {}),
      l: Math.max(0, Math.floor(c.lastMessageAt || 0)),
    }));

  const rawPayload: Record<string, unknown> = {
    v: 1,
    ts: Date.now(),
    code: profile.code.trim().toUpperCase(),
    name: (profile.name || profile.code).trim().slice(0, 64),
    syncKey: profile.syncKey.trim().slice(0, 64),
    ...(profile.authUid ? { authUid: profile.authUid.trim().slice(0, 128) } : {}),
    ...(profile.authProvider ? { authProvider: profile.authProvider } : {}),
    ...(profile.authEmail ? { authEmail: profile.authEmail.trim().slice(0, 160) } : {}),
    ...(profile.authPhone ? { authPhone: profile.authPhone.trim().slice(0, 32) } : {}),
    ...(typeof profile.nameUpdatedAt === 'number' && profile.nameUpdatedAt > 0
      ? { nameUpdatedAt: Math.floor(profile.nameUpdatedAt) }
      : {}),
    ...(profile.isPremium ? { isPremium: true } : {}),
    ...(profile.certificationMethod
      ? { certificationMethod: profile.certificationMethod }
      : {}),
    ...(typeof profile.premiumExpiresAt === 'number' && profile.premiumExpiresAt > 0
      ? { premiumExpiresAt: Math.floor(profile.premiumExpiresAt) }
      : {}),
    ...(profile.appTheme && isAppThemeId(profile.appTheme)
      ? { appTheme: profile.appTheme }
      : {}),
    ...(profile.bio ? { bio: profile.bio.slice(0, 140) } : {}),
    ...(profile.city ? { city: profile.city.slice(0, 48) } : {}),
    ...(profile.mood ? { mood: profile.mood.slice(0, 60) } : {}),
    ...(Array.isArray(profile.interests) && profile.interests.length > 0
      ? { interests: profile.interests.slice(0, 5).map((x) => String(x).slice(0, 24)) }
      : {}),
    ...(typeof profile.rencontreVisible === 'boolean'
      ? { rencontreVisible: profile.rencontreVisible }
      : {}),
    contacts: compactContacts,
  };

  try {
    const encoded = bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify(rawPayload))
    );
    // Keep URL within safe cross-browser hash limits (~16 KB)
    if (encoded.length > 16000) {
      rawPayload.contacts = compactContacts.slice(0, 15);
      const smallerEncoded = bytesToBase64Url(
        new TextEncoder().encode(JSON.stringify(rawPayload))
      );
      if (smallerEncoded.length > 16000) {
        delete rawPayload.contacts;
        const minimalEncoded = bytesToBase64Url(
          new TextEncoder().encode(JSON.stringify(rawPayload))
        );
        return `${cleanBase}/#${ACCOUNT_MIGRATION_HASH_KEY}=${minimalEncoded}`;
      }
      return `${cleanBase}/#${ACCOUNT_MIGRATION_HASH_KEY}=${smallerEncoded}`;
    }
    return `${cleanBase}/#${ACCOUNT_MIGRATION_HASH_KEY}=${encoded}`;
  } catch {
    return cleanBase;
  }
}

export function consumeAccountMigrationFromHash(): AccountMigrationPayload | null {
  if (typeof window === 'undefined') return null;
  const rawHash = window.location.hash || '';
  if (!rawHash || !rawHash.includes(`${ACCOUNT_MIGRATION_HASH_KEY}=`)) {
    return null;
  }

  const hashBody = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  const match = hashBody.match(
    new RegExp(`(?:^|&)${ACCOUNT_MIGRATION_HASH_KEY}=([A-Za-z0-9_-]+)`)
  );

  // Immediately strip the sensitive fragment from the URL bar and browser history
  try {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`
    );
  } catch {
    // ignore history restriction
  }

  if (!match?.[1] || match[1].length > 20000) {
    return null;
  }

  try {
    const jsonStr = new TextDecoder().decode(base64UrlToBytes(match[1]));
    const data = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!data || data.v !== 1) return null;

    const now = Date.now();
    const ts = typeof data.ts === 'number' && Number.isFinite(data.ts) ? data.ts : 0;
    if (
      ts <= 0 ||
      now - ts > MIGRATION_TOKEN_MAX_AGE_MS ||
      ts - now > MIGRATION_FUTURE_SKEW_MS
    ) {
      return null;
    }

    const code =
      typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
    const syncKey =
      typeof data.syncKey === 'string' ? data.syncKey.trim() : '';
    const name =
      typeof data.name === 'string' ? data.name.trim().slice(0, 64) : '';

    if (
      !VALID_ONDES_CODE_RE.test(code) ||
      code.length < 4 ||
      code.length > 24 ||
      code === 'OND-GUIDE' ||
      syncKey.length < 6 ||
      syncKey.length > 64 ||
      !name
    ) {
      return null;
    }

    const rawProvider =
      typeof data.authProvider === 'string'
        ? (data.authProvider as AuthProviderKind)
        : undefined;
    const authProvider =
      rawProvider && VALID_PROVIDERS.has(rawProvider) ? rawProvider : undefined;

    const rawAuthUid =
      typeof data.authUid === 'string' ? data.authUid.trim().slice(0, 128) : '';
    const authUid =
      rawAuthUid && /^[a-zA-Z0-9_-]{3,128}$/.test(rawAuthUid)
        ? rawAuthUid
        : `ondes-migrated-${code}`;

    const certMethod =
      data.certificationMethod === 'passcode' ||
      data.certificationMethod === 'mobile_money' ||
      data.certificationMethod === 'cloud'
        ? data.certificationMethod
        : undefined;

    const parsedContacts: Contact[] = [];
    if (Array.isArray(data.contacts)) {
      for (const rawC of data.contacts.slice(0, 60)) {
        if (!rawC || typeof rawC !== 'object') continue;
        const cObj = rawC as Record<string, unknown>;
        const cCode =
          typeof cObj.c === 'string' ? cObj.c.trim().toUpperCase() : '';
        if (!VALID_ONDES_CODE_RE.test(cCode) || cCode === 'OND-GUIDE') continue;
        const cName =
          typeof cObj.n === 'string' && cObj.n.trim()
            ? cObj.n.trim().slice(0, 48)
            : cCode;
        const cId =
          typeof cObj.i === 'string' && cObj.i.trim()
            ? cObj.i.trim().slice(0, 64)
            : cCode;
        const members = Array.isArray(cObj.m)
          ? cObj.m
              .slice(0, 20)
              .map((m) => {
                if (!m || typeof m !== 'object') return null;
                const mObj = m as Record<string, unknown>;
                const mCode =
                  typeof mObj.c === 'string' ? mObj.c.trim().toUpperCase() : '';
                if (!VALID_ONDES_CODE_RE.test(mCode)) return null;
                return {
                  code: mCode,
                  name:
                    typeof mObj.n === 'string' && mObj.n.trim()
                      ? mObj.n.trim().slice(0, 48)
                      : mCode,
                  ...(mObj.p ? { isPremium: true } : {}),
                };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null)
          : undefined;

        parsedContacts.push({
          id: cId,
          code: cCode,
          name: cName,
          ...(typeof cObj.nt === 'string' && cObj.nt.trim()
            ? { note: cObj.nt.trim().slice(0, 120) }
            : {}),
          ...(cObj.g ? { isGroup: true } : {}),
          ...(typeof cObj.gc === 'string' && cObj.gc.trim()
            ? { groupCode: cObj.gc.trim().slice(0, 32) }
            : {}),
          ...(typeof cObj.cb === 'string' && cObj.cb.trim()
            ? { createdByCode: cObj.cb.trim().slice(0, 24) }
            : {}),
          ...(members && members.length > 0 ? { members } : {}),
          isPremium: Boolean(cObj.p),
          lastMessageAt:
            typeof cObj.l === 'number' && Number.isFinite(cObj.l)
              ? Math.max(0, Math.floor(cObj.l))
              : Date.now(),
          unreadCount: 0,
        });
      }
    }

    return {
      v: 1,
      ts,
      code,
      name,
      syncKey,
      authUid,
      authProvider,
      ...(typeof data.authEmail === 'string' && data.authEmail.trim()
        ? { authEmail: data.authEmail.trim().slice(0, 160) }
        : {}),
      ...(typeof data.authPhone === 'string' && data.authPhone.trim()
        ? { authPhone: data.authPhone.trim().slice(0, 32) }
        : {}),
      ...(typeof data.nameUpdatedAt === 'number' &&
      Number.isFinite(data.nameUpdatedAt) &&
      data.nameUpdatedAt > 0
        ? { nameUpdatedAt: Math.floor(data.nameUpdatedAt) }
        : {}),
      isPremium: Boolean(data.isPremium),
      ...(certMethod ? { certificationMethod: certMethod } : {}),
      ...(typeof data.premiumExpiresAt === 'number' &&
      Number.isFinite(data.premiumExpiresAt) &&
      data.premiumExpiresAt > 0
        ? { premiumExpiresAt: Math.floor(data.premiumExpiresAt) }
        : {}),
      ...(typeof data.appTheme === 'string' && isAppThemeId(data.appTheme)
        ? { appTheme: data.appTheme }
        : {}),
      ...(typeof data.bio === 'string' ? { bio: data.bio.slice(0, 140) } : {}),
      ...(typeof data.city === 'string' ? { city: data.city.slice(0, 48) } : {}),
      ...(typeof data.mood === 'string' ? { mood: data.mood.slice(0, 60) } : {}),
      ...(Array.isArray(data.interests)
        ? {
            interests: data.interests
              .slice(0, 5)
              .filter((x): x is string => typeof x === 'string')
              .map((x) => x.slice(0, 24)),
          }
        : {}),
      ...(typeof data.rencontreVisible === 'boolean'
        ? { rencontreVisible: data.rencontreVisible }
        : {}),
      contacts: parsedContacts,
    };
  } catch {
    return null;
  }
}

export function applyMigrationPayloadToProfile(
  base: UserProfile,
  payload: AccountMigrationPayload
): UserProfile {
  return {
    ...base,
    id: 'self',
    code: payload.code,
    name: payload.name,
    syncKey: payload.syncKey,
    authUid: payload.authUid ?? `ondes-migrated-${payload.code}`,
    authProvider: payload.authProvider ?? base.authProvider,
    authEmail: payload.authEmail ?? base.authEmail,
    authPhone: payload.authPhone ?? base.authPhone,
    emailVerified:
      payload.authProvider === 'google' ||
      payload.authProvider === 'email' ||
      payload.authProvider === 'phone'
        ? true
        : base.emailVerified,
    nameUpdatedAt: Math.max(base.nameUpdatedAt ?? 0, payload.nameUpdatedAt ?? Date.now()),
    isPremium: Boolean(payload.isPremium || (base.code === payload.code && base.isPremium)),
    certificationMethod:
      payload.certificationMethod ??
      (base.code === payload.code ? base.certificationMethod : undefined),
    premiumExpiresAt:
      payload.premiumExpiresAt ??
      (base.code === payload.code ? base.premiumExpiresAt : undefined),
    appTheme:
      payload.isPremium && payload.appTheme ? payload.appTheme : base.appTheme ?? 'emerald',
    bio: payload.bio ?? base.bio,
    city: payload.city ?? base.city,
    mood: payload.mood ?? base.mood,
    interests: payload.interests ?? base.interests,
    rencontreVisible: payload.rencontreVisible ?? base.rencontreVisible,
    lastInboxSync: 0,
    lastAccountSync: 0,
  };
}
