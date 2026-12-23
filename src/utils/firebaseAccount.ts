import { signInAnonymously, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreWritePaused,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  OperationType,
} from '../firebase';
import type {
  AuthProviderKind,
  ChatMessage,
  Contact,
  RencontreUserItem,
  UserProfile,
} from '../types/messaging';
import { isPlaceholderOndesName } from './fileHelpers';

export const OWNER_EMAIL = 'lyssarcey@gmail.com';

export function isVerifiedOwnerUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      !user.isAnonymous &&
      user.email &&
      user.emailVerified &&
      user.email.trim().toLowerCase() === OWNER_EMAIL
  );
}

function isLiveVerifiedOwnerSession(user?: User | null): boolean {
  const live = auth.currentUser;
  if (!live || !isVerifiedOwnerUser(live)) return false;
  if (user && live.uid !== user.uid) return false;
  return true;
}

let inFlightAnonSignIn: Promise<User | null> | null = null;
let autoCalibratedOwnerUid: string | null = null;
const inFlightAnonRegistrations = new Map<string, Promise<void>>();
const ANON_REG_CACHE_PREFIX = 'ondes_anon_cloud_reg_v1_';
const CLOUD_USER_DOC_CACHE_PREFIX = 'ondes_cloud_user_doc_v1_';

export function hasCloudUserDocCached(uid: string): boolean {
  if (!uid) return false;
  try {
    return localStorage.getItem(`${CLOUD_USER_DOC_CACHE_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export async function ensureAnonymousSessionCounted(
  anonUser: User | null | undefined,
  ondesCode?: string
): Promise<void> {
  if (!anonUser || !anonUser.isAnonymous) return;
  const uid = anonUser.uid;
  const cacheKey = `${ANON_REG_CACHE_PREFIX}${uid}`;
  try {
    if (localStorage.getItem(cacheKey) === '1') {
      return;
    }
  } catch {
    // ignore storage restriction
  }
  if (isFirestoreWritePaused()) return;

  const existing = inFlightAnonRegistrations.get(uid);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    try {
      await auth.authStateReady();
      if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.isAnonymous) {
        return;
      }
      const regRef = doc(db, 'registered_accounts', uid);
      const existingSnap = await getDoc(regRef);
      if (existingSnap.exists()) {
        try {
          localStorage.setItem(cacheKey, '1');
        } catch {
          // ignore storage restriction
        }
        return;
      }
      if (isFirestoreWritePaused()) return;
      const cleanCode = ondesCode?.trim().toUpperCase();
      const seed =
        cleanCode && cleanCode !== 'OND-GUIDE' && /^OND-[A-Z0-9-]+$/.test(cleanCode)
          ? cleanCode
          : `ANON-${uid}`;
      const regHash = await computeOndesRegistrationHash(seed);
      await setDoc(regRef, {
        uid,
        regHash,
        authProvider: 'local',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        localStorage.setItem(cacheKey, '1');
      } catch {
        // ignore storage restriction
      }
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      }
    }
  })();

  inFlightAnonRegistrations.set(uid, task);
  try {
    await task;
  } finally {
    inFlightAnonRegistrations.delete(uid);
  }
}

export async function ensurePublicAuthSession(
  preferredUser?: User | null,
  options?: { skipAutoRegister?: boolean; ondesCode?: string }
): Promise<User | null> {
  await auth.authStateReady();
  const live = auth.currentUser;
  if (live) {
    if (live.isAnonymous && !options?.skipAutoRegister) {
      void ensureAnonymousSessionCounted(live, options?.ondesCode);
    }
    return live;
  }
  if (preferredUser && !preferredUser.isAnonymous) {
    return null;
  }
  try {
    if (sessionStorage.getItem('ondes_anon_auth_disabled') === '1') {
      return null;
    }
  } catch {
    // ignore storage restriction
  }
  if (!inFlightAnonSignIn) {
    inFlightAnonSignIn = (async () => {
      try {
        const cred = await signInAnonymously(auth);
        return cred.user;
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code)
            : '';
        if (
          code === 'auth/operation-not-allowed' ||
          code === 'auth/admin-restricted-operation' ||
          code === 'auth/configuration-not-found'
        ) {
          try {
            sessionStorage.setItem('ondes_anon_auth_disabled', '1');
          } catch {
            // ignore storage restriction
          }
        }
        return null;
      } finally {
        inFlightAnonSignIn = null;
      }
    })();
  }
  const signedIn = await inFlightAnonSignIn;
  if (signedIn?.isAnonymous && !options?.skipAutoRegister) {
    void ensureAnonymousSessionCounted(signedIn, options?.ondesCode);
  }
  return signedIn;
}

export interface OwnerRegisteredStats {
  totalUsers: number;
  liveFirestoreTotal: number;
  googleUsersCount: number;
  emailUsersCount: number;
  phoneUsersCount: number;
  localAnonUsersCount: number;
  anonymousUsersCount: number;
  firestoreUsersCount: number;
  rencontreProfilesCount: number;
  registeredAccountsCount: number;
  pushSubscriptionsCount: number;
  serverUsersCount: number;
  recent24hUsers: number;
  activeStatusesCount: number;
  isCalibrated?: boolean;
}

async function getDocFresh<T = DocumentData>(
  ref: DocumentReference<T>
): Promise<DocumentSnapshot<T>> {
  try {
    return await getDocFromServer(ref);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    if (code === 'unavailable' || code === 'failed-precondition') {
      return getDoc(ref);
    }
    throw err;
  }
}

async function getDocsFresh<T = DocumentData>(
  q: Query<T>
): Promise<QuerySnapshot<T>> {
  try {
    return await getDocsFromServer(q);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    if (code === 'unavailable' || code === 'failed-precondition') {
      return getDocs(q);
    }
    throw err;
  }
}

export interface CloudAccountBinding {
  uid: string;
  ondesCode: string;
  displayName: string;
  syncKey: string;
  authProvider: AuthProviderKind;
  isPremium?: boolean;
}

export function detectAuthProvider(user: User): AuthProviderKind {
  const providers = user.providerData.map((p) => p.providerId);
  if (providers.includes('google.com')) return 'google';
  if (providers.includes('phone') || (user.phoneNumber && !user.email)) {
    return 'phone';
  }
  return 'email';
}

export function isUserVerifiedForCloud(user: User): boolean {
  const provider = detectAuthProvider(user);
  if (provider === 'phone') return true;
  return Boolean(user.emailVerified);
}

function sanitizeDisplayName(raw: string, fallbackCode: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 64);
  if (cleaned.length >= 2) return cleaned;
  return `Ondes-${fallbackCode.slice(4)}`.slice(0, 64);
}

function sanitizeOndesCode(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (/^OND-[A-Z0-9-]+$/.test(upper) && upper.length >= 4 && upper.length <= 24) {
    return upper;
  }
  return 'OND-USER';
}

function sanitizeSyncKey(raw: string): string {
  const cleaned = raw.trim().slice(0, 32);
  if (cleaned.length >= 8) return cleaned;
  return `${cleaned}-ONDES-SYNC`.slice(0, 32);
}

const inFlightUserSyncs = new Map<
  string,
  Promise<{
    verified: boolean;
    cloudAccount?: CloudAccountBinding;
    isNewCloudRecord?: boolean;
  }>
>();

export async function syncFirebaseUserToCloud(
  user: User,
  localProfile: UserProfile
): Promise<{
  verified: boolean;
  cloudAccount?: CloudAccountBinding;
  isNewCloudRecord?: boolean;
}> {
  const provider = detectAuthProvider(user);
  if (!isUserVerifiedForCloud(user)) {
    return { verified: false };
  }

  const existingTask = inFlightUserSyncs.get(user.uid);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const userPath = `users/${user.uid}`;
    const privatePath = `users/${user.uid}/private/contact`;
    const userRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'contact');

    let snap;
    try {
      snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (snap.exists()) {
    try {
      localStorage.setItem(`${CLOUD_USER_DOC_CACHE_PREFIX}${user.uid}`, '1');
    } catch {
      // ignore storage restriction
    }
    const data = snap.data() as Partial<CloudAccountBinding>;
    const mergedPremium =
      typeof data.isPremium === 'boolean'
        ? data.isPremium
        : Boolean(localProfile.isPremium);
    const resolvedOndesCode = sanitizeOndesCode(data.ondesCode ?? localProfile.code);

    const googleRealName =
      user.displayName && !isPlaceholderOndesName(user.displayName)
        ? user.displayName.trim()
        : '';
    const localRealName = !isPlaceholderOndesName(localProfile.name)
      ? localProfile.name.trim()
      : '';
    const cloudStoredName =
      typeof data.displayName === 'string' ? data.displayName.trim() : '';

    const preferredName = !isPlaceholderOndesName(cloudStoredName)
      ? cloudStoredName
      : googleRealName || localRealName || cloudStoredName || localProfile.name;

    const finalDisplayName = sanitizeDisplayName(preferredName, resolvedOndesCode);
    const shouldUpgradeCloudName =
      isPlaceholderOndesName(cloudStoredName) &&
      !isPlaceholderOndesName(finalDisplayName);

    const binding: CloudAccountBinding = {
      uid: user.uid,
      ondesCode: resolvedOndesCode,
      displayName: finalDisplayName,
      syncKey: sanitizeSyncKey(data.syncKey ?? localProfile.syncKey),
      authProvider: provider,
      isPremium: mergedPremium,
    };

    const needsUserUpdate =
      data.authProvider !== provider ||
      Boolean(data.isPremium) !== mergedPremium ||
      shouldUpgradeCloudName;

    const privateSig = `${(user.email ?? '').slice(0, 160)}|${(
      user.phoneNumber ?? ''
    ).slice(0, 32)}`;
    const privateSigKey = `ondes_private_sig_v1_${user.uid}`;
    let cachedPrivateSig = '';
    try {
      cachedPrivateSig = localStorage.getItem(privateSigKey) ?? '';
    } catch {
      // ignore storage restriction
    }
    let effectiveNeedsPrivateWrite = cachedPrivateSig !== privateSig;
    if (effectiveNeedsPrivateWrite && !isFirestoreWritePaused()) {
      try {
        const privateSnap = await getDoc(privateRef);
        if (privateSnap.exists()) {
          const pd = privateSnap.data() as {
            email?: unknown;
            phoneNumber?: unknown;
          };
          const remoteEmail = typeof pd.email === 'string' ? pd.email : '';
          const remotePhone =
            typeof pd.phoneNumber === 'string' ? pd.phoneNumber : '';
          if (
            remoteEmail === (user.email ?? '').slice(0, 160) &&
            remotePhone === (user.phoneNumber ?? '').slice(0, 32)
          ) {
            effectiveNeedsPrivateWrite = false;
            try {
              localStorage.setItem(privateSigKey, privateSig);
            } catch {
              // ignore storage restriction
            }
          }
        }
      } catch (error) {
        if (isQuotaExhaustedError(error)) {
          markFirestoreQuotaExhausted();
          effectiveNeedsPrivateWrite = false;
        }
      }
    }

    if ((needsUserUpdate || effectiveNeedsPrivateWrite) && !isFirestoreWritePaused()) {
      try {
        const batch = writeBatch(db);
        if (needsUserUpdate) {
          batch.update(userRef, {
            authProvider: provider,
            isPremium: mergedPremium,
            ...(shouldUpgradeCloudName ? { displayName: finalDisplayName } : {}),
            updatedAt: serverTimestamp(),
          });
        }
        if (effectiveNeedsPrivateWrite) {
          batch.set(
            privateRef,
            {
              uid: user.uid,
              email: (user.email ?? '').slice(0, 160),
              phoneNumber: (user.phoneNumber ?? '').slice(0, 32),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await batch.commit();
        if (effectiveNeedsPrivateWrite) {
          try {
            localStorage.setItem(privateSigKey, privateSig);
          } catch {
            // ignore storage restriction
          }
        }
      } catch (error) {
        if (isQuotaExhaustedError(error)) {
          markFirestoreQuotaExhausted();
        } else {
          handleFirestoreError(error, OperationType.WRITE, privatePath);
        }
      }
    }

    return {
      verified: true,
      cloudAccount: binding,
      isNewCloudRecord: false,
    };
  }

  const ondesCode = sanitizeOndesCode(localProfile.code);
  const googleRealName =
    user.displayName && !isPlaceholderOndesName(user.displayName)
      ? user.displayName.trim()
      : '';
  const localRealName = !isPlaceholderOndesName(localProfile.name)
    ? localProfile.name.trim()
    : '';
  const desiredName =
    provider === 'google'
      ? localRealName || googleRealName || localProfile.name
      : localRealName || googleRealName || localProfile.name;
  const displayName = sanitizeDisplayName(desiredName, ondesCode);
  const syncKey = sanitizeSyncKey(localProfile.syncKey);
  const isPremium = Boolean(localProfile.isPremium);

  if (!isFirestoreWritePaused()) {
    try {
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid: user.uid,
        ondesCode,
        displayName,
        syncKey,
        authProvider: provider,
        isPremium,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privateRef, {
        uid: user.uid,
        email: (user.email ?? '').slice(0, 160),
        phoneNumber: (user.phoneNumber ?? '').slice(0, 32),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      try {
        localStorage.setItem(`${CLOUD_USER_DOC_CACHE_PREFIX}${user.uid}`, '1');
        localStorage.setItem(
          `ondes_private_sig_v1_${user.uid}`,
          `${(user.email ?? '').slice(0, 160)}|${(user.phoneNumber ?? '').slice(0, 32)}`
        );
      } catch {
        // ignore storage restriction
      }
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      } else {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }
  }

    return {
      verified: true,
      cloudAccount: {
        uid: user.uid,
        ondesCode,
        displayName,
        syncKey,
        authProvider: provider,
        isPremium,
      },
      isNewCloudRecord: true,
    };
  })();

  inFlightUserSyncs.set(user.uid, task);
  try {
    return await task;
  } finally {
    inFlightUserSyncs.delete(user.uid);
  }
}

export async function updateCloudDisplayName(
  user: User,
  displayName: string
): Promise<void> {
  if (!isUserVerifiedForCloud(user) || isFirestoreWritePaused()) return;
  const userPath = `users/${user.uid}`;
  const cleaned = displayName.trim().slice(0, 64);
  if (cleaned.length < 2) return;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function updateCloudPremiumStatus(
  user: User,
  isPremium: boolean
): Promise<void> {
  if (!isUserVerifiedForCloud(user) || isFirestoreWritePaused()) return;
  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      isPremium,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

function parseCloudBackupData(data: {
  contacts?: Array<Record<string, unknown>>;
  messages?: Array<Record<string, unknown>>;
}): { contacts: Contact[]; messages: ChatMessage[] } {
  const contacts: Contact[] = Array.isArray(data.contacts)
    ? data.contacts.map((raw) => ({
        id: String(raw.id || ''),
        code: String(raw.code || ''),
        name: String(raw.name || raw.code || 'Contact'),
        note: typeof raw.note === 'string' ? raw.note : undefined,
        themeTone:
          typeof raw.themeTone === 'string'
            ? (raw.themeTone as Contact['themeTone'])
            : undefined,
        avatarData:
          typeof raw.avatarData === 'string' &&
          raw.avatarData.startsWith('data:image/') &&
          raw.avatarData.length <= 24000
            ? raw.avatarData
            : undefined,
        pinnedMessageId:
          typeof raw.pinnedMessageId === 'string' && raw.pinnedMessageId.trim()
            ? raw.pinnedMessageId.trim()
            : undefined,
        isGroup: Boolean(raw.isGroup),
        groupCode: typeof raw.groupCode === 'string' ? raw.groupCode : undefined,
        createdByCode:
          typeof raw.createdByCode === 'string' ? raw.createdByCode : undefined,
        members: Array.isArray(raw.members)
          ? (raw.members as Contact['members'])
          : undefined,
        isPremium: Boolean(raw.isPremium),
        lastMessageAt: Number(raw.lastMessageAt || Date.now()),
        unreadCount: Number(raw.unreadCount || 0),
      }))
    : [];

  const messages: ChatMessage[] = Array.isArray(data.messages)
    ? data.messages.map((raw) => {
        const cipher =
          raw.lockedCipher &&
          typeof raw.lockedCipher === 'object' &&
          typeof (raw.lockedCipher as Record<string, unknown>).ciphertext === 'string'
            ? {
                ciphertext: String(
                  (raw.lockedCipher as Record<string, unknown>).ciphertext
                ),
                iv: String((raw.lockedCipher as Record<string, unknown>).iv || ''),
                salt: String(
                  (raw.lockedCipher as Record<string, unknown>).salt || ''
                ),
              }
            : undefined;
        let parsedReactions: Record<string, string[]> | undefined;
        if (raw.reactions && typeof raw.reactions === 'object') {
          const map: Record<string, string[]> = {};
          for (const [emoji, list] of Object.entries(
            raw.reactions as Record<string, unknown>
          )) {
            if (Array.isArray(list)) {
              const valid = list
                .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                .map((c) => c.trim().toUpperCase());
              if (valid.length > 0) map[emoji] = Array.from(new Set(valid));
            }
          }
          if (Object.keys(map).length > 0) parsedReactions = map;
        }
        return {
          id: String(raw.id || ''),
          contactId: String(raw.contactId || ''),
          direction: raw.direction === 'outgoing' ? 'outgoing' : 'incoming',
          senderCode: String(raw.senderCode || ''),
          senderName: String(raw.senderName || raw.senderCode || 'Ondes'),
          senderPremium: Boolean(raw.senderPremium),
          recipientCode: String(raw.recipientCode || ''),
          text: String(raw.text || ''),
          lockedCipher: cipher,
          createdAt: Number(raw.createdAt || Date.now()),
          transport: (raw.transport as ChatMessage['transport']) || 'local',
          status: (raw.status as ChatMessage['status']) || 'synced',
          encrypted: Boolean(raw.encrypted),
          attachmentType:
            typeof raw.attachmentType === 'string'
              ? (raw.attachmentType as ChatMessage['attachmentType'])
              : undefined,
          attachmentName:
            typeof raw.attachmentName === 'string' ? raw.attachmentName : undefined,
          attachmentMime:
            typeof raw.attachmentMime === 'string' ? raw.attachmentMime : undefined,
          attachmentSize:
            typeof raw.attachmentSize === 'number' ? raw.attachmentSize : undefined,
          attachmentData:
            typeof raw.attachmentData === 'string' ? raw.attachmentData : undefined,
          replyTo:
            raw.replyTo && typeof raw.replyTo === 'object'
              ? (raw.replyTo as ChatMessage['replyTo'])
              : undefined,
          reactions: parsedReactions,
          isSecret: Boolean(raw.isSecret),
          voiceEffect:
            typeof raw.voiceEffect === 'string'
              ? (raw.voiceEffect as ChatMessage['voiceEffect'])
              : undefined,
          poll:
            raw.poll &&
            typeof raw.poll === 'object' &&
            typeof (raw.poll as Record<string, unknown>).question === 'string' &&
            Array.isArray((raw.poll as Record<string, unknown>).options)
              ? {
                  question: String((raw.poll as Record<string, unknown>).question).slice(0, 140),
                  allowMultiple: Boolean((raw.poll as Record<string, unknown>).allowMultiple),
                  options: ((raw.poll as Record<string, unknown>).options as Array<Record<string, unknown>>)
                    .slice(0, 4)
                    .map((opt, idx) => ({
                      id: typeof opt?.id === 'string' ? opt.id : `opt_${idx}`,
                      label: typeof opt?.label === 'string' ? opt.label.slice(0, 60) : '',
                      votes: Array.isArray(opt?.votes)
                        ? Array.from(
                            new Set(
                              opt.votes
                                .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
                                .map((v) => v.trim().toUpperCase())
                            )
                          )
                        : [],
                    })),
                }
              : undefined,
          editedAt:
            typeof raw.editedAt === 'number' ? raw.editedAt : undefined,
          deletedForEveryone: Boolean(raw.deletedForEveryone),
          deletedOriginalText:
            typeof raw.deletedOriginalText === 'string' && raw.deletedOriginalText
              ? raw.deletedOriginalText
              : undefined,
          groupCode: typeof raw.groupCode === 'string' ? raw.groupCode : undefined,
          groupName: typeof raw.groupName === 'string' ? raw.groupName : undefined,
          groupMembers: Array.isArray(raw.groupMembers)
            ? (raw.groupMembers as ChatMessage['groupMembers'])
            : undefined,
        };
      })
    : [];

  return { contacts, messages };
}

function mergeContactsAndMessagesForCloud(
  remoteContacts: Contact[],
  remoteMessages: ChatMessage[],
  localContacts: Contact[],
  localMessages: ChatMessage[]
): { contacts: Contact[]; messages: ChatMessage[] } {
  const statusRank: Record<ChatMessage['status'], number> = {
    pending: 0,
    sent_qr: 1,
    delivered_p2p: 2,
    synced: 3,
    delivered_receipt: 4,
  };

  const contactMap = new Map<string, Contact>();
  for (const c of [...remoteContacts, ...localContacts]) {
    if (!c?.code || c.code === 'OND-GUIDE') continue;
    const code = c.code.toUpperCase();
    const prev = contactMap.get(code);
    if (!prev) {
      contactMap.set(code, { ...c, code });
    } else {
      const mergedMembers =
        Array.isArray(c.members) && c.members.length >= (prev.members?.length ?? 0)
          ? c.members
          : prev.members;
      contactMap.set(code, {
        ...prev,
        name: c.name || prev.name,
        note: c.note ?? prev.note,
        themeTone: c.themeTone ?? prev.themeTone,
        wallpaperData: c.wallpaperData ?? prev.wallpaperData,
        avatarData: c.avatarData ?? prev.avatarData,
        pinnedMessageId:
          c.pinnedMessageId !== undefined ? c.pinnedMessageId : prev.pinnedMessageId,
        isGroup: Boolean(prev.isGroup || c.isGroup),
        groupCode: c.groupCode ?? prev.groupCode,
        createdByCode: c.createdByCode ?? prev.createdByCode,
        members: mergedMembers,
        isPremium: Boolean(prev.isPremium || c.isPremium),
        lastMessageAt: Math.max(prev.lastMessageAt || 0, c.lastMessageAt || 0),
        unreadCount: Math.min(prev.unreadCount ?? 0, c.unreadCount ?? 0),
      });
    }
  }

  const msgMap = new Map<string, ChatMessage>();
  for (const m of [...remoteMessages, ...localMessages]) {
    if (!m?.id || m.expiresAt) continue;
    const prev = msgMap.get(m.id);
    if (!prev) {
      msgMap.set(m.id, m);
    } else {
      const mergedReactions: Record<string, string[]> = {};
      for (const src of [prev.reactions, m.reactions]) {
        if (!src) continue;
        for (const [emoji, codes] of Object.entries(src)) {
          if (!Array.isArray(codes)) continue;
          const set = new Set(mergedReactions[emoji] ?? []);
          for (const c of codes) {
            if (typeof c === 'string' && c.trim().startsWith('OND-')) {
              set.add(c.trim().toUpperCase());
            }
          }
          if (set.size > 0) mergedReactions[emoji] = Array.from(set);
        }
      }
      const isDeleted = Boolean(prev.deletedForEveryone || m.deletedForEveryone);
      const useEdited = (m.editedAt ?? 0) > (prev.editedAt ?? 0);
      msgMap.set(m.id, {
        ...prev,
        text: isDeleted ? '' : useEdited ? m.text : prev.text,
        editedAt: isDeleted
          ? undefined
          : useEdited
          ? m.editedAt
          : prev.editedAt,
        deletedForEveryone: isDeleted || undefined,
        poll: isDeleted ? undefined : m.poll ?? prev.poll,
        status:
          (statusRank[m.status] ?? 0) > (statusRank[prev.status] ?? 0)
            ? m.status
            : prev.status,
        reactions:
          isDeleted
            ? undefined
            : Object.keys(mergedReactions).length > 0
            ? mergedReactions
            : undefined,
        lockedCipher: isDeleted ? undefined : prev.lockedCipher ?? m.lockedCipher,
        attachmentType: isDeleted ? undefined : prev.attachmentType ?? m.attachmentType,
        attachmentData: isDeleted ? undefined : prev.attachmentData ?? m.attachmentData,
        attachmentName: isDeleted ? undefined : prev.attachmentName ?? m.attachmentName,
        attachmentMime: isDeleted ? undefined : prev.attachmentMime ?? m.attachmentMime,
        attachmentSize: isDeleted ? undefined : prev.attachmentSize ?? m.attachmentSize,
        deletedOriginalText: isDeleted
          ? prev.deletedOriginalText ??
            m.deletedOriginalText ??
            (!prev.deletedForEveryone && prev.text
              ? prev.text
              : !m.deletedForEveryone && m.text
              ? m.text
              : undefined)
          : undefined,
        deletedOriginalPoll: isDeleted
          ? prev.deletedOriginalPoll ??
            m.deletedOriginalPoll ??
            (!prev.deletedForEveryone ? prev.poll : undefined) ??
            (!m.deletedForEveryone ? m.poll : undefined)
          : undefined,
        deletedOriginalAttachmentType: isDeleted
          ? prev.deletedOriginalAttachmentType ??
            m.deletedOriginalAttachmentType ??
            (!prev.deletedForEveryone ? prev.attachmentType : undefined) ??
            (!m.deletedForEveryone ? m.attachmentType : undefined)
          : undefined,
        deletedOriginalAttachmentData: isDeleted
          ? prev.deletedOriginalAttachmentData ??
            m.deletedOriginalAttachmentData ??
            (!prev.deletedForEveryone ? prev.attachmentData : undefined) ??
            (!m.deletedForEveryone ? m.attachmentData : undefined)
          : undefined,
        deletedOriginalAttachmentName: isDeleted
          ? prev.deletedOriginalAttachmentName ??
            m.deletedOriginalAttachmentName ??
            (!prev.deletedForEveryone ? prev.attachmentName : undefined) ??
            (!m.deletedForEveryone ? m.attachmentName : undefined)
          : undefined,
        deletedOriginalAttachmentMime: isDeleted
          ? prev.deletedOriginalAttachmentMime ??
            m.deletedOriginalAttachmentMime ??
            (!prev.deletedForEveryone ? prev.attachmentMime : undefined) ??
            (!m.deletedForEveryone ? m.attachmentMime : undefined)
          : undefined,
        deletedOriginalAttachmentSize: isDeleted
          ? prev.deletedOriginalAttachmentSize ??
            m.deletedOriginalAttachmentSize ??
            (!prev.deletedForEveryone ? prev.attachmentSize : undefined) ??
            (!m.deletedForEveryone ? m.attachmentSize : undefined)
          : undefined,
        deletedOriginalLockedCipher: isDeleted
          ? prev.deletedOriginalLockedCipher ??
            m.deletedOriginalLockedCipher ??
            (!prev.deletedForEveryone ? prev.lockedCipher : undefined) ??
            (!m.deletedForEveryone ? m.lockedCipher : undefined)
          : undefined,
        senderPremium: Boolean(prev.senderPremium || m.senderPremium),
      });
    }
  }

  const contacts = Array.from(contactMap.values())
    .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0))
    .slice(0, 150);
  const messages = Array.from(msgMap.values())
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .slice(-180);

  return { contacts, messages };
}

const BACKUP_SIG_KEY_PREFIX = 'ondes_cloud_backup_sig_v2_';
const lastBackupSigByUid = new Map<string, string>();
const lastBackupWriteAtByUid = new Map<string, number>();
const inFlightBackupByUid = new Map<
  string,
  Promise<{ contacts: Contact[]; messages: ChatMessage[] } | void>
>();

function fastStringDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 255) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${input.length}`;
}

function buildCompactBackupPayload(
  contacts: Contact[],
  messages: ChatMessage[]
) {
  // Garder le document backup/state très léger (< 8 Ko) et borné
  // pour limiter drastiquement les unités d'écriture journalières Firestore.
  const compactContacts = contacts.slice(0, 35).map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name.slice(0, 48),
    note: c.note ? c.note.slice(0, 100) : null,
    themeTone: c.themeTone ?? null,
    avatarData: null,
    pinnedMessageId: c.pinnedMessageId ? c.pinnedMessageId.slice(0, 64) : null,
    isGroup: Boolean(c.isGroup),
    groupCode: c.groupCode ?? null,
    createdByCode: c.createdByCode ?? null,
    members: Array.isArray(c.members) ? c.members.slice(0, 20) : null,
    isPremium: Boolean(c.isPremium),
    lastMessageAt: c.lastMessageAt,
    unreadCount: c.unreadCount ?? 0,
  }));

  const compactMessages = messages.slice(-40).map((m) => ({
    id: m.id,
    contactId: m.contactId,
    direction: m.direction,
    senderCode: m.senderCode,
    senderName: m.senderName.slice(0, 48),
    senderPremium: Boolean(m.senderPremium),
    recipientCode: m.recipientCode,
    text: (m.text ?? '').slice(0, 400),
    lockedCipher: m.lockedCipher
      ? {
          ciphertext: m.lockedCipher.ciphertext.slice(0, 800),
          iv: m.lockedCipher.iv,
          salt: m.lockedCipher.salt,
        }
      : null,
    createdAt: m.createdAt,
    transport: m.transport,
    status: m.status,
    encrypted: Boolean(m.encrypted),
    attachmentType: m.attachmentType ?? null,
    attachmentName: m.attachmentName ? m.attachmentName.slice(0, 80) : null,
    attachmentMime: m.attachmentMime ?? null,
    attachmentSize: m.attachmentSize ?? null,
    attachmentData: null,
    replyTo: m.replyTo
      ? {
          id: m.replyTo.id,
          senderName: (m.replyTo.senderName ?? '').slice(0, 32),
          preview: (m.replyTo.preview ?? '').slice(0, 80),
        }
      : null,
    reactions: m.reactions ?? null,
    isSecret: Boolean(m.isSecret),
    voiceEffect: m.voiceEffect ?? null,
    poll: m.poll
      ? {
          question: m.poll.question.slice(0, 100),
          allowMultiple: Boolean(m.poll.allowMultiple),
          options: m.poll.options.slice(0, 4).map((o) => ({
            id: o.id.slice(0, 24),
            label: o.label.slice(0, 48),
            votes: o.votes.slice(0, 40),
          })),
        }
      : null,
    editedAt: m.editedAt ?? null,
    deletedForEveryone: Boolean(m.deletedForEveryone),
    deletedOriginalText:
      m.deletedForEveryone && m.deletedOriginalText
        ? m.deletedOriginalText.slice(0, 400)
        : null,
    groupCode: m.groupCode ?? null,
    groupName: m.groupName ? m.groupName.slice(0, 48) : null,
    groupMembers: null,
  }));

  const sig = fastStringDigest(
    JSON.stringify({
      c: compactContacts.map((c) => [
        c.code,
        c.name,
        c.note,
        c.pinnedMessageId,
        c.isPremium,
        c.lastMessageAt,
        c.members?.length ?? 0,
      ]),
      m: compactMessages.map((m) => [
        m.id,
        m.status,
        m.editedAt ?? 0,
        m.deletedForEveryone,
        m.text,
        m.reactions,
        m.poll,
      ]),
    })
  );

  return { compactContacts, compactMessages, sig };
}

export async function saveCloudBackup(
  user: User,
  contacts: Contact[],
  messages: ChatMessage[]
): Promise<{ contacts: Contact[]; messages: ChatMessage[] } | void> {
  if (!isUserVerifiedForCloud(user) || isFirestoreWritePaused()) return;

  const existingInFlight = inFlightBackupByUid.get(user.uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const localPreview = mergeContactsAndMessagesForCloud(
    [],
    [],
    contacts,
    messages
  );
  const localSig = buildCompactBackupPayload(
    localPreview.contacts,
    localPreview.messages
  ).sig;

  let cachedSig = lastBackupSigByUid.get(user.uid) ?? '';
  if (!cachedSig) {
    try {
      cachedSig = localStorage.getItem(`${BACKUP_SIG_KEY_PREFIX}${user.uid}`) ?? '';
    } catch {
      // ignore storage restriction
    }
  }
  if (cachedSig && cachedSig === localSig) {
    return;
  }

  const BACKUP_AT_KEY = `ondes_cloud_backup_at_v1_${user.uid}`;
  let lastWriteAt = lastBackupWriteAtByUid.get(user.uid) ?? 0;
  if (!lastWriteAt) {
    try {
      const storedAt = Number(localStorage.getItem(BACKUP_AT_KEY) ?? 0);
      if (Number.isFinite(storedAt)) lastWriteAt = storedAt;
    } catch {
      // ignore storage restriction
    }
  }
  if (Date.now() - lastWriteAt < 120_000) {
    return;
  }

  const task = (async (): Promise<
    { contacts: Contact[]; messages: ChatMessage[] } | void
  > => {
    const backupPath = `users/${user.uid}/backup/state`;
    const backupRef = doc(db, 'users', user.uid, 'backup', 'state');

    let remoteData: { contacts: Contact[]; messages: ChatMessage[] } | null =
      null;
    let remoteSig = '';
    try {
      const existingSnap = await getDoc(backupRef);
      if (existingSnap.exists()) {
        remoteData = parseCloudBackupData(
          existingSnap.data() as {
            contacts?: Array<Record<string, unknown>>;
            messages?: Array<Record<string, unknown>>;
          }
        );
        remoteSig = buildCompactBackupPayload(
          remoteData.contacts,
          remoteData.messages
        ).sig;
      }
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return;
      }
      // proceed with local snapshot if read fails transiently
    }

    const merged = mergeContactsAndMessagesForCloud(
      remoteData?.contacts ?? [],
      remoteData?.messages ?? [],
      contacts,
      messages
    );
    const { compactContacts, compactMessages, sig: mergedSig } =
      buildCompactBackupPayload(merged.contacts, merged.messages);

    if (remoteSig && mergedSig === remoteSig) {
      lastBackupSigByUid.set(user.uid, localSig);
      try {
        localStorage.setItem(`${BACKUP_SIG_KEY_PREFIX}${user.uid}`, localSig);
      } catch {
        // ignore storage restriction
      }
      return merged;
    }

    if (isFirestoreWritePaused()) {
      return merged;
    }

    const writeNow = Date.now();
    lastBackupWriteAtByUid.set(user.uid, writeNow);
    try {
      localStorage.setItem(BACKUP_AT_KEY, String(writeNow));
    } catch {
      // ignore storage restriction
    }
    try {
      await setDoc(backupRef, {
        uid: user.uid,
        contacts: compactContacts,
        messages: compactMessages,
        updatedAt: serverTimestamp(),
      });
      lastBackupSigByUid.set(user.uid, localSig);
      try {
        localStorage.setItem(`${BACKUP_SIG_KEY_PREFIX}${user.uid}`, localSig);
      } catch {
        // ignore storage restriction
      }
      return merged;
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return merged;
      }
      handleFirestoreError(error, OperationType.WRITE, backupPath);
    }
  })();

  inFlightBackupByUid.set(user.uid, task);
  try {
    return await task;
  } finally {
    inFlightBackupByUid.delete(user.uid);
  }
}

export async function loadCloudBackup(user: User): Promise<{
  contacts: Contact[];
  messages: ChatMessage[];
} | null> {
  if (!isUserVerifiedForCloud(user)) return null;
  const backupPath = `users/${user.uid}/backup/state`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'backup', 'state'));
    if (!snap.exists()) return null;
    return parseCloudBackupData(
      snap.data() as {
        contacts?: Array<Record<string, unknown>>;
        messages?: Array<Record<string, unknown>>;
      }
    );
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return null;
    }
    handleFirestoreError(error, OperationType.GET, backupPath);
  }
}

export function subscribeCloudBackup(
  user: User,
  onBackupUpdate: (data: { contacts: Contact[]; messages: ChatMessage[] }) => void
): () => void {
  if (!isUserVerifiedForCloud(user)) return () => {};
  const backupPath = `users/${user.uid}/backup/state`;
  const backupRef = doc(db, 'users', user.uid, 'backup', 'state');
  return onSnapshot(
    backupRef,
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites) return;
      const parsed = parseCloudBackupData(
        snap.data() as {
          contacts?: Array<Record<string, unknown>>;
          messages?: Array<Record<string, unknown>>;
        }
      );
      if (parsed.contacts.length > 0 || parsed.messages.length > 0) {
        onBackupUpdate(parsed);
      }
    },
    (error) => {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.GET, backupPath);
      } catch {
        // ignore listener shutdown if signed out concurrently
      }
    }
  );
}

export async function computeOndesRegistrationHash(
  ondesCode: string
): Promise<string> {
  const normalized = `ondes-uid:${ondesCode.trim().toUpperCase()}`;
  const encoded = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

const CLOUD_REG_SYNC_PREFIX = 'ondes_cloud_reg_synced_v1_';
const inFlightRegSyncs = new Map<
  string,
  Promise<{ synced: boolean; reason?: string }>
>();

export async function syncNonGoogleRegistrationToCloud(
  ondesCode: string,
  authProvider: 'phone' | 'email' | 'local'
): Promise<{ synced: boolean; reason?: string }> {
  const upperCode = ondesCode.trim().toUpperCase();
  if (!upperCode || upperCode === 'OND-GUIDE' || !/^OND-[A-Z0-9-]+$/.test(upperCode)) {
    return { synced: false, reason: 'invalid_code' };
  }

  const regHash = await computeOndesRegistrationHash(upperCode);
  if (!/^[a-f0-9]{16}$/.test(regHash)) {
    return { synced: false, reason: 'invalid_hash' };
  }

  const syncKey = `${regHash}:${authProvider}`;
  const existingPromise = inFlightRegSyncs.get(syncKey);
  if (existingPromise) {
    return existingPromise;
  }

  if (isFirestoreWritePaused()) {
    return { synced: false, reason: 'quota_paused' };
  }

  const syncTask = (async (): Promise<{ synced: boolean; reason?: string }> => {
    await auth.authStateReady();
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      // Un compte Google/vérifié est déjà comptabilisé dans /users/{uid}
      return { synced: true, reason: 'already_verified_user' };
    }

    const currentUser = await ensurePublicAuthSession(undefined, {
      skipAutoRegister: true,
    });
    if (!currentUser) {
      return { synced: false, reason: 'no_user' };
    }
    if (!currentUser.isAnonymous) {
      return { synced: true, reason: 'already_verified_user' };
    }

    const cacheValue = `v3:${currentUser.uid}:${authProvider}`;
    try {
      const cached = localStorage.getItem(`${CLOUD_REG_SYNC_PREFIX}${regHash}`);
      if (cached === cacheValue) {
        localStorage.setItem(`${ANON_REG_CACHE_PREFIX}${currentUser.uid}`, '1');
        return { synced: true, reason: 'cached' };
      }
    } catch {
      // ignore storage restriction
    }

    const regPath = `registered_accounts/${currentUser.uid}`;
    const regRef = doc(db, 'registered_accounts', currentUser.uid);

    let existingSnap;
    try {
      existingSnap = await getDoc(regRef);
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return { synced: false, reason: 'quota_exceeded' };
      }
      handleFirestoreError(error, OperationType.GET, regPath);
    }

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as {
        regHash?: string;
        authProvider?: string;
      };
      if (
        existingData.regHash !== regHash ||
        existingData.authProvider !== authProvider
      ) {
        if (isFirestoreWritePaused()) {
          return { synced: false, reason: 'quota_paused' };
        }
        try {
          await updateDoc(regRef, {
            regHash,
            authProvider,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          if (isQuotaExhaustedError(error)) {
            markFirestoreQuotaExhausted();
            return { synced: false, reason: 'quota_exceeded' };
          }
          handleFirestoreError(error, OperationType.UPDATE, regPath);
        }
      }
    } else {
      if (isFirestoreWritePaused()) {
        return { synced: false, reason: 'quota_paused' };
      }
      try {
        await setDoc(regRef, {
          uid: currentUser.uid,
          regHash,
          authProvider,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isQuotaExhaustedError(error)) {
          markFirestoreQuotaExhausted();
          return { synced: false, reason: 'quota_exceeded' };
        }
        handleFirestoreError(error, OperationType.CREATE, regPath);
      }
    }

    try {
      localStorage.setItem(`${CLOUD_REG_SYNC_PREFIX}${regHash}`, cacheValue);
      localStorage.setItem(`${ANON_REG_CACHE_PREFIX}${currentUser.uid}`, '1');
    } catch {
      // ignore storage restriction
    }

    return { synced: true };
  })();

  inFlightRegSyncs.set(syncKey, syncTask);
  try {
    return await syncTask;
  } finally {
    inFlightRegSyncs.delete(syncKey);
  }
}

export async function fetchOwnerRegisteredStats(
  user: User,
  options?: { forceFresh?: boolean }
): Promise<OwnerRegisteredStats> {
  await auth.authStateReady();
  if (!isVerifiedOwnerUser(user) || !isLiveVerifiedOwnerSession(user)) {
    throw new Error(
      'Session propriétaire expirée : reconnectez-vous avec Google pour actualiser le compteur Firebase.'
    );
  }

  const useFreshServer = Boolean(options?.forceFresh);
  const readDoc = useFreshServer ? getDocFresh : getDoc;
  const readCollection = useFreshServer ? getDocsFresh : getDocs;

  interface ServerStatsPayload {
    ok?: boolean;
    totalRegisteredUsers?: number;
    recent24hUsers?: number;
    activeStatusesCount?: number;
  }

  let firestoreFailure: Error | null = null;

  const firestoreUsersPromise = (async (): Promise<{
    count: number | null;
    uids: Set<string>;
    googleCount: number;
    emailCount: number;
    phoneCount: number;
    ondesCodeHashes: Set<string>;
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return {
        count: null,
        uids: new Set<string>(),
        googleCount: 0,
        emailCount: 0,
        phoneCount: 0,
        ondesCodeHashes: new Set<string>(),
      };
    }
    try {
      const snap = await readCollection(query(collection(db, 'users'), limit(1000)));
      const uids = new Set<string>();
      const ondesCodes: string[] = [];
      let googleCount = 0;
      let emailCount = 0;
      let phoneCount = 0;
      snap.forEach((docSnap) => {
        if (docSnap.id) uids.add(docSnap.id);
        const d = docSnap.data() as {
          authProvider?: unknown;
          ondesCode?: unknown;
        };
        if (d.authProvider === 'email') {
          emailCount += 1;
        } else if (d.authProvider === 'phone') {
          phoneCount += 1;
        } else {
          googleCount += 1;
        }
        if (typeof d.ondesCode === 'string' && d.ondesCode.trim()) {
          ondesCodes.push(d.ondesCode.trim().toUpperCase());
        }
      });
      const ondesCodeHashes = new Set<string>(
        await Promise.all(
          ondesCodes.map((code) => computeOndesRegistrationHash(code))
        )
      );
      let count = snap.size;
      if (snap.size >= 1000 && isLiveVerifiedOwnerSession(user)) {
        try {
          const countSnap = await getCountFromServer(collection(db, 'users'));
          const serverTotal = countSnap.data().count;
          if (serverTotal > count) {
            googleCount += serverTotal - count;
            count = serverTotal;
          }
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted();
          }
        }
      }
      return {
        count,
        uids,
        googleCount,
        emailCount,
        phoneCount,
        ondesCodeHashes,
      };
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      }
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        firestoreFailure =
          wrapped instanceof Error ? wrapped : new Error(String(wrapped));
      }
      return {
        count: null,
        uids: new Set<string>(),
        googleCount: 0,
        emailCount: 0,
        phoneCount: 0,
        ondesCodeHashes: new Set<string>(),
      };
    }
  })();

  const regAccountsPromise = (async (): Promise<{
    count: number | null;
    uids: Set<string>;
    docs: Array<{
      uid: string;
      regHash: string;
      authProvider: 'phone' | 'email' | 'local';
    }>;
    overflow: number;
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return {
        count: null,
        uids: new Set<string>(),
        docs: [],
        overflow: 0,
      };
    }
    try {
      const snap = await readCollection(
        query(collection(db, 'registered_accounts'), limit(1000))
      );
      const uids = new Set<string>();
      const docs: Array<{
        uid: string;
        regHash: string;
        authProvider: 'phone' | 'email' | 'local';
      }> = [];
      snap.forEach((docSnap) => {
        if (!docSnap.id) return;
        uids.add(docSnap.id);
        const d = docSnap.data() as {
          regHash?: unknown;
          authProvider?: unknown;
        };
        const prov: 'phone' | 'email' | 'local' =
          d.authProvider === 'email' || d.authProvider === 'phone'
            ? d.authProvider
            : 'local';
        const regHash =
          typeof d.regHash === 'string' && /^[a-f0-9]{16}$/.test(d.regHash)
            ? d.regHash
            : `uid:${docSnap.id}`;
        docs.push({
          uid: docSnap.id,
          regHash,
          authProvider: prov,
        });
      });
      let totalDocs = snap.size;
      if (snap.size >= 1000 && isLiveVerifiedOwnerSession(user)) {
        try {
          const countSnap = await getCountFromServer(
            collection(db, 'registered_accounts')
          );
          totalDocs = Math.max(totalDocs, countSnap.data().count);
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted();
          }
        }
      }
      return {
        count: totalDocs,
        uids,
        docs,
        overflow: Math.max(0, totalDocs - snap.size),
      };
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      }
      try {
        handleFirestoreError(error, OperationType.LIST, 'registered_accounts');
      } catch (wrapped) {
        if (!firestoreFailure) {
          firestoreFailure =
            wrapped instanceof Error ? wrapped : new Error(String(wrapped));
        }
      }
      return {
        count: null,
        uids: new Set<string>(),
        docs: [],
        overflow: 0,
      };
    }
  })();

  const pushSubsPromise = (async (): Promise<{
    count: number;
    entries: Array<{ uid: string; codeHash: string | null }>;
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return { count: 0, entries: [] };
    }
    try {
      const snap = await readCollection(
        query(collection(db, 'push_subscriptions'), limit(1000))
      );
      const rawEntries: Array<{ uid: string; ondesCode: string }> = [];
      snap.forEach((docSnap) => {
        if (!docSnap.id) return;
        const d = docSnap.data() as { ondesCode?: unknown };
        rawEntries.push({
          uid: docSnap.id,
          ondesCode: typeof d.ondesCode === 'string' ? d.ondesCode.trim().toUpperCase() : '',
        });
      });
      const entries = await Promise.all(
        rawEntries.map(async (item) => ({
          uid: item.uid,
          codeHash: item.ondesCode
            ? await computeOndesRegistrationHash(item.ondesCode)
            : null,
        }))
      );
      return { count: snap.size, entries };
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted();
      }
      return { count: 0, entries: [] };
    }
  })();

  const rencontreProfilesPromise = (async (): Promise<{
    count: number;
    entries: Array<{ uid: string; codeHash: string | null }>;
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return { count: 0, entries: [] };
    }
    try {
      const snap = await readCollection(
        query(collection(db, 'rencontre_profiles'), limit(1000))
      );
      const rawEntries: Array<{ uid: string; ondesCode: string }> = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as { uid?: unknown; ondesCode?: unknown };
        if (typeof d.uid === 'string' && d.uid.trim().length > 0) {
          const code =
            typeof d.ondesCode === 'string' && d.ondesCode.trim()
              ? d.ondesCode.trim().toUpperCase()
              : docSnap.id.trim().toUpperCase();
          rawEntries.push({
            uid: d.uid.trim(),
            ondesCode: code,
          });
        }
      });
      const entries = await Promise.all(
        rawEntries.map(async (item) => ({
          uid: item.uid,
          codeHash: item.ondesCode
            ? await computeOndesRegistrationHash(item.ondesCode)
            : null,
        }))
      );
      return { count: snap.size, entries };
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted();
      }
      return { count: 0, entries: [] };
    }
  })();

  const serverPromise = (async (): Promise<ServerStatsPayload | null> => {
    try {
      let idToken = await user.getIdToken();
      let resp = await fetch('/api/owner/stats', {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (resp.status === 401 || resp.status === 403) {
        idToken = await user.getIdToken(true);
        resp = await fetch('/api/owner/stats', {
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
      }
      if (resp.ok) {
        const parsed = (await resp.json()) as ServerStatsPayload;
        if (parsed?.ok) {
          return parsed;
        }
      }
      return null;
    } catch {
      return null;
    }
  })();

  const ledgerPath = `users/${user.uid}/owner_stats/summary`;
  const ledgerRef = doc(db, 'users', user.uid, 'owner_stats', 'summary');
  const calibrationPath = `users/${user.uid}/owner_calibration/current`;
  const calibrationRef = doc(db, 'users', user.uid, 'owner_calibration', 'current');

  const ledgerPromise = (async (): Promise<{
    exists: boolean;
    highWaterTotal: number;
    hashes: string[];
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return { exists: false, highWaterTotal: 0, hashes: [] };
    }
    try {
      const snap = await readDoc(ledgerRef);
      if (!snap.exists()) {
        return { exists: false, highWaterTotal: 0, hashes: [] };
      }
      const data = snap.data() as {
        highWaterTotal?: unknown;
        nonGoogleHashes?: unknown;
      };
      const highWaterTotal =
        typeof data.highWaterTotal === 'number' &&
        Number.isFinite(data.highWaterTotal)
          ? Math.max(0, Math.floor(data.highWaterTotal))
          : 0;
      const hashes = Array.isArray(data.nonGoogleHashes)
        ? data.nonGoogleHashes.filter((x): x is string => typeof x === 'string')
        : [];
      return { exists: true, highWaterTotal, hashes };
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      }
      try {
        handleFirestoreError(error, OperationType.GET, ledgerPath);
      } catch {
        // non-fatal
      }
      return { exists: false, highWaterTotal: 0, hashes: [] };
    }
  })();

  const calibrationPromise = (async (): Promise<{
    exists: boolean;
    readFailed: boolean;
    calibratedTotal: number;
    baselineFirestoreTotal: number;
    baselineGoogleCount: number;
    baselineAnonCount: number;
  }> => {
    if (!isLiveVerifiedOwnerSession(user)) {
      return {
        exists: false,
        readFailed: true,
        calibratedTotal: 0,
        baselineFirestoreTotal: 0,
        baselineGoogleCount: 0,
        baselineAnonCount: 0,
      };
    }
    try {
      const snap = await readDoc(calibrationRef);
      if (!snap.exists()) {
        return {
          exists: false,
          readFailed: false,
          calibratedTotal: 0,
          baselineFirestoreTotal: 0,
          baselineGoogleCount: 0,
          baselineAnonCount: 0,
        };
      }
      const d = snap.data() as {
        calibratedTotal?: unknown;
        baselineFirestoreTotal?: unknown;
        baselineGoogleCount?: unknown;
        baselineAnonCount?: unknown;
      };
      const toInt = (val: unknown) =>
        typeof val === 'number' && Number.isFinite(val)
          ? Math.max(0, Math.floor(val))
          : 0;
      return {
        exists: true,
        readFailed: false,
        calibratedTotal: toInt(d.calibratedTotal),
        baselineFirestoreTotal: toInt(d.baselineFirestoreTotal),
        baselineGoogleCount: toInt(d.baselineGoogleCount),
        baselineAnonCount: toInt(d.baselineAnonCount),
      };
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      }
      try {
        handleFirestoreError(error, OperationType.GET, calibrationPath);
      } catch {
        // non-fatal if rules not yet propagated
      }
      return {
        exists: false,
        readFailed: true,
        calibratedTotal: 0,
        baselineFirestoreTotal: 0,
        baselineGoogleCount: 0,
        baselineAnonCount: 0,
      };
    }
  })();

  const [
    firestoreUsersState,
    regAccountsState,
    pushSubsState,
    rencontreState,
    ledgerState,
    calibrationState,
    serverData,
  ] = await Promise.all([
    firestoreUsersPromise,
    regAccountsPromise,
    pushSubsPromise,
    rencontreProfilesPromise,
    ledgerPromise,
    calibrationPromise,
    serverPromise,
  ]);

  if (firestoreUsersState.count === null && regAccountsState.count === null) {
    throw (
      firestoreFailure ??
      new Error('Impossible de lire la liste des utilisateurs Firebase.')
    );
  }

  const verifiedUids = firestoreUsersState.uids;
  const knownCodeHashes = new Set<string>(firestoreUsersState.ondesCodeHashes);
  const googleUsersCount = firestoreUsersState.googleCount;
  let emailUsersCount = firestoreUsersState.emailCount;
  let phoneUsersCount = firestoreUsersState.phoneCount;

  // Dédupliquer les comptes non-Google par regHash (1 compte = 1 personne même sur plusieurs appareils)
  const providerByRegHash = new Map<string, 'email' | 'phone' | 'local'>();
  const seenNonGoogleUids = new Set<string>();

  for (const item of regAccountsState.docs) {
    if (verifiedUids.has(item.uid)) continue;
    seenNonGoogleUids.add(item.uid);
    if (knownCodeHashes.has(item.regHash)) continue;
    const prev = providerByRegHash.get(item.regHash);
    if (!prev || (prev === 'local' && item.authProvider !== 'local')) {
      providerByRegHash.set(item.regHash, item.authProvider);
    }
  }

  for (const regHash of providerByRegHash.keys()) {
    knownCodeHashes.add(regHash);
  }

  const extraAnonKeys = new Set<string>();
  for (const entry of pushSubsState.entries) {
    if (verifiedUids.has(entry.uid) || seenNonGoogleUids.has(entry.uid)) continue;
    if (entry.codeHash && knownCodeHashes.has(entry.codeHash)) continue;
    const dedupKey = entry.codeHash ?? `uid:${entry.uid}`;
    extraAnonKeys.add(dedupKey);
    seenNonGoogleUids.add(entry.uid);
    if (entry.codeHash) knownCodeHashes.add(entry.codeHash);
  }

  for (const entry of rencontreState.entries) {
    if (verifiedUids.has(entry.uid) || seenNonGoogleUids.has(entry.uid)) continue;
    if (entry.codeHash && knownCodeHashes.has(entry.codeHash)) continue;
    const dedupKey = entry.codeHash ?? `uid:${entry.uid}`;
    extraAnonKeys.add(dedupKey);
    seenNonGoogleUids.add(entry.uid);
    if (entry.codeHash) knownCodeHashes.add(entry.codeHash);
  }

  let localAnonUsersCount = regAccountsState.overflow + extraAnonKeys.size;
  for (const prov of providerByRegHash.values()) {
    if (prov === 'email') {
      emailUsersCount += 1;
    } else if (prov === 'phone') {
      phoneUsersCount += 1;
    } else {
      localAnonUsersCount += 1;
    }
  }

  const anonymousUsersCount =
    providerByRegHash.size + extraAnonKeys.size + regAccountsState.overflow;
  const liveFirestoreTotal =
    googleUsersCount + emailUsersCount + phoneUsersCount + localAnonUsersCount;

  let localFloor = 0;
  try {
    localStorage.removeItem('ondes_owner_firebase_total_v2');
    localStorage.removeItem('ondes_owner_total_users_v1');
    const rawV3 = localStorage.getItem('ondes_owner_firebase_total_v3');
    if (rawV3) {
      const parsed = Number(rawV3);
      if (Number.isFinite(parsed) && parsed > 0) {
        localFloor = Math.min(1_000_000, Math.floor(parsed));
      }
    }
  } catch {
    // ignore storage restriction
  }

  const CONFIRMED_FIREBASE_AUTH_FLOOR = 319;
  const hasCompleteFreshCounts =
    useFreshServer &&
    firestoreUsersState.count !== null &&
    regAccountsState.count !== null &&
    googleUsersCount > 0 &&
    anonymousUsersCount > 0 &&
    liveFirestoreTotal > 0;

  const isCorruptedCalibration =
    calibrationState.exists &&
    (calibrationState.baselineFirestoreTotal <= 0 ||
      calibrationState.baselineGoogleCount <= 0 ||
      calibrationState.baselineAnonCount <= 0 ||
      (calibrationState.calibratedTotal === CONFIRMED_FIREBASE_AUTH_FLOOR &&
        liveFirestoreTotal - calibrationState.baselineFirestoreTotal >= 20));

  const shouldPersistCalibration =
    hasCompleteFreshCounts &&
    !calibrationState.readFailed &&
    (useFreshServer || autoCalibratedOwnerUid !== user.uid) &&
    isLiveVerifiedOwnerSession(user) &&
    !isFirestoreWritePaused();

  let persistedCalibration = calibrationState.exists && !isCorruptedCalibration;
  let totalUsers: number;

  if (calibrationState.readFailed) {
    totalUsers = Math.max(CONFIRMED_FIREBASE_AUTH_FLOOR, liveFirestoreTotal);
  } else if (calibrationState.exists && !isCorruptedCalibration) {
    if (calibrationState.calibratedTotal >= CONFIRMED_FIREBASE_AUTH_FLOOR) {
      const delta = Math.max(
        0,
        liveFirestoreTotal - calibrationState.baselineFirestoreTotal
      );
      totalUsers = Math.max(
        calibrationState.calibratedTotal + delta,
        liveFirestoreTotal
      );
      if (
        hasCompleteFreshCounts &&
        liveFirestoreTotal < calibrationState.baselineFirestoreTotal &&
        isLiveVerifiedOwnerSession(user) &&
        !isFirestoreWritePaused()
      ) {
        autoCalibratedOwnerUid = user.uid;
        try {
          await setDoc(calibrationRef, {
            uid: user.uid,
            calibratedTotal: calibrationState.calibratedTotal,
            baselineFirestoreTotal: liveFirestoreTotal,
            baselineGoogleCount: googleUsersCount,
            baselineAnonCount: anonymousUsersCount,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted();
          }
        }
      }
    } else {
      totalUsers = Math.max(CONFIRMED_FIREBASE_AUTH_FLOOR, liveFirestoreTotal);
      if (shouldPersistCalibration) {
        autoCalibratedOwnerUid = user.uid;
        try {
          await setDoc(calibrationRef, {
            uid: user.uid,
            calibratedTotal: totalUsers,
            baselineFirestoreTotal: liveFirestoreTotal,
            baselineGoogleCount: googleUsersCount,
            baselineAnonCount: anonymousUsersCount,
            updatedAt: serverTimestamp(),
          });
          persistedCalibration = true;
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            markFirestoreQuotaExhausted();
          }
        }
      }
    }
  } else {
    totalUsers = isCorruptedCalibration
      ? Math.max(CONFIRMED_FIREBASE_AUTH_FLOOR, liveFirestoreTotal)
      : Math.max(
          liveFirestoreTotal,
          localFloor,
          CONFIRMED_FIREBASE_AUTH_FLOOR
        );
    if (shouldPersistCalibration) {
      autoCalibratedOwnerUid = user.uid;
      try {
        await setDoc(calibrationRef, {
          uid: user.uid,
          calibratedTotal: totalUsers,
          baselineFirestoreTotal: liveFirestoreTotal,
          baselineGoogleCount: googleUsersCount,
          baselineAnonCount: anonymousUsersCount,
          updatedAt: serverTimestamp(),
        });
        persistedCalibration = true;
      } catch (err) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted();
        }
      }
    }
  }

  if (
    hasCompleteFreshCounts &&
    !calibrationState.readFailed &&
    isLiveVerifiedOwnerSession(user) &&
    !isFirestoreWritePaused()
  ) {
    try {
      if (isCorruptedCalibration && ledgerState.exists && ledgerState.highWaterTotal > totalUsers) {
        await deleteDoc(ledgerRef);
        await setDoc(ledgerRef, {
          uid: user.uid,
          nonGoogleHashes: ledgerState.hashes,
          highWaterTotal: totalUsers,
          updatedAt: serverTimestamp(),
        });
      } else if (totalUsers > ledgerState.highWaterTotal) {
        if (ledgerState.exists) {
          await updateDoc(ledgerRef, {
            nonGoogleHashes: ledgerState.hashes,
            highWaterTotal: totalUsers,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ledgerRef, {
            uid: user.uid,
            nonGoogleHashes: ledgerState.hashes,
            highWaterTotal: totalUsers,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted();
      }
    }
  }

  return {
    totalUsers,
    liveFirestoreTotal,
    googleUsersCount,
    emailUsersCount,
    phoneUsersCount,
    localAnonUsersCount,
    anonymousUsersCount,
    firestoreUsersCount: googleUsersCount,
    rencontreProfilesCount: rencontreState.count,
    registeredAccountsCount: anonymousUsersCount,
    pushSubscriptionsCount: pushSubsState.count,
    serverUsersCount: serverData?.totalRegisteredUsers ?? 0,
    recent24hUsers: serverData?.recent24hUsers ?? 0,
    activeStatusesCount: serverData?.activeStatusesCount ?? 0,
    isCalibrated: persistedCalibration,
  };
}

export async function saveOwnerFirebaseCalibration(
  user: User,
  targetTotal: number
): Promise<OwnerRegisteredStats> {
  await auth.authStateReady();
  if (!isVerifiedOwnerUser(user) || !isLiveVerifiedOwnerSession(user)) {
    throw new Error(
      'Session Google propriétaire requise pour enregistrer la calibration.'
    );
  }
  const cleanTarget = Math.max(0, Math.min(1_000_000, Math.floor(targetTotal)));
  if (!Number.isFinite(cleanTarget)) {
    throw new Error('Nombre invalide.');
  }

  const currentStats = await fetchOwnerRegisteredStats(user, { forceFresh: true });
  if (isFirestoreWritePaused()) {
    throw new Error(
      'Quota gratuit d’écriture Firestore atteint pour aujourd’hui : réessayez après réinitialisation (minuit Pacifique).'
    );
  }
  const calibrationPath = `users/${user.uid}/owner_calibration/current`;
  const calibrationRef = doc(db, 'users', user.uid, 'owner_calibration', 'current');
  try {
    await setDoc(calibrationRef, {
      uid: user.uid,
      calibratedTotal: cleanTarget,
      baselineFirestoreTotal: currentStats.liveFirestoreTotal,
      baselineGoogleCount: currentStats.googleUsersCount,
      baselineAnonCount: currentStats.anonymousUsersCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      throw new Error(
        'Quota gratuit d’écriture Firestore atteint pour aujourd’hui : réessayez après réinitialisation (minuit Pacifique).'
      );
    }
    handleFirestoreError(error, OperationType.WRITE, calibrationPath);
  }

  const ledgerRef = doc(db, 'users', user.uid, 'owner_stats', 'summary');
  if (!isFirestoreWritePaused()) {
    try {
      const ledgerSnap = await getDocFresh(ledgerRef);
      const existingHigh = ledgerSnap.exists()
        ? Number((ledgerSnap.data() as { highWaterTotal?: unknown }).highWaterTotal ?? 0)
        : 0;
      const existingHashes =
        ledgerSnap.exists() &&
        Array.isArray((ledgerSnap.data() as { nonGoogleHashes?: unknown }).nonGoogleHashes)
          ? ((ledgerSnap.data() as { nonGoogleHashes?: string[] }).nonGoogleHashes ?? [])
          : [];
      if (cleanTarget < existingHigh && !isFirestoreWritePaused()) {
        if (ledgerSnap.exists()) {
          await deleteDoc(ledgerRef);
        }
        await setDoc(ledgerRef, {
          uid: user.uid,
          nonGoogleHashes: existingHashes,
          highWaterTotal: cleanTarget,
          updatedAt: serverTimestamp(),
        });
      } else if (cleanTarget > existingHigh && !isFirestoreWritePaused()) {
        if (ledgerSnap.exists()) {
          await updateDoc(ledgerRef, {
            nonGoogleHashes: existingHashes,
            highWaterTotal: cleanTarget,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ledgerRef, {
            uid: user.uid,
            nonGoogleHashes: existingHashes,
            highWaterTotal: cleanTarget,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      if (isQuotaExhaustedError(err)) {
        markFirestoreQuotaExhausted();
      }
    }
  }

  return {
    ...currentStats,
    totalUsers: cleanTarget,
    isCalibrated: true,
  };
}

export interface UrgentAnnouncementNotice {
  id: string;
  title: string;
  message: string;
  createdAt: number;
  expiresAt: number;
}

export async function syncPushSubscriptionToCloud(
  ondesCode: string,
  subJson: PushSubscriptionJSON
): Promise<boolean> {
  if (isFirestoreWritePaused()) return false;
  const upperCode = ondesCode.trim().toUpperCase();
  const endpoint = typeof subJson?.endpoint === 'string' ? subJson.endpoint.trim() : '';
  const p256dh = typeof subJson?.keys?.p256dh === 'string' ? subJson.keys.p256dh.trim() : '';
  const authKey = typeof subJson?.keys?.auth === 'string' ? subJson.keys.auth.trim() : '';
  if (
    !/^OND-[A-Z0-9-]+$/.test(upperCode) ||
    !endpoint.startsWith('https://') ||
    endpoint.length > 1000 ||
    p256dh.length < 16 ||
    p256dh.length > 256 ||
    authKey.length < 8 ||
    authKey.length > 128
  ) {
    return false;
  }

  const currentUser = await ensurePublicAuthSession();
  if (!currentUser || isFirestoreWritePaused()) return false;

  const subSig = `${upperCode}|${endpoint}|${p256dh}|${authKey}`;
  const subSigKey = `ondes_push_cloud_sig_v1_${currentUser.uid}`;
  try {
    if (localStorage.getItem(subSigKey) === subSig) {
      return true;
    }
  } catch {
    // ignore storage restriction
  }

  const subPath = `push_subscriptions/${currentUser.uid}`;
  const subRef = doc(db, 'push_subscriptions', currentUser.uid);
  try {
    await setDoc(subRef, {
      uid: currentUser.uid,
      ondesCode: upperCode.slice(0, 24),
      endpoint,
      p256dh,
      auth: authKey,
      updatedAt: serverTimestamp(),
    });
    try {
      localStorage.setItem(subSigKey, subSig);
    } catch {
      // ignore storage restriction
    }
    return true;
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    try {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    } catch {
      return false;
    }
  }
}

export async function deletePushSubscriptionFromCloud(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  try {
    localStorage.removeItem(`ondes_push_cloud_sig_v1_${currentUser.uid}`);
  } catch {
    // ignore storage restriction
  }
  if (isFirestoreWritePaused()) return;
  const subPath = `push_subscriptions/${currentUser.uid}`;
  try {
    await deleteDoc(doc(db, 'push_subscriptions', currentUser.uid));
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return;
    }
    try {
      handleFirestoreError(error, OperationType.DELETE, subPath);
    } catch {
      // ignore non-fatal cleanup failure
    }
  }
}

export async function fetchUrgentAnnouncementFromCloud(): Promise<UrgentAnnouncementNotice | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  const annPath = 'announcements/urgent';
  try {
    const snap = await getDoc(doc(db, 'announcements', 'urgent'));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      announcementId?: unknown;
      title?: unknown;
      message?: unknown;
      createdAtMs?: unknown;
      expiresAtMs?: unknown;
    };
    const expiresAt = typeof data.expiresAtMs === 'number' ? data.expiresAtMs : 0;
    if (expiresAt <= Date.now()) return null;
    if (
      typeof data.announcementId !== 'string' ||
      typeof data.title !== 'string' ||
      typeof data.message !== 'string'
    ) {
      return null;
    }
    return {
      id: data.announcementId,
      title: data.title,
      message: data.message,
      createdAt:
        typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
      expiresAt,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, annPath);
    } catch {
      return null;
    }
  }
}

export async function sendOwnerUrgentNotification(
  user: User,
  title: string,
  message: string
): Promise<{
  ok: boolean;
  targetedSubscriptions: number;
  deliveredPush: number;
  activeSockets: number;
  notice?: UrgentAnnouncementNotice;
  error?: string;
}> {
  await auth.authStateReady();
  if (!isVerifiedOwnerUser(user) || !isLiveVerifiedOwnerSession(user)) {
    throw new Error('Action réservée au propriétaire.');
  }

  const cleanTitle = (title.trim() || 'Ondes · Mise à jour importante').slice(0, 80);
  const cleanMessage = (
    message.trim() ||
    'Ouvrez Ondes pendant quelques instants pour synchroniser votre compte et vos messages.'
  ).slice(0, 280);
  const announcementId = `urgent_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;

  const extraSubscriptions: Array<{
    endpoint: string;
    p256dh: string;
    auth: string;
  }> = [];

  try {
    const subsSnap = await getDocs(
      query(collection(db, 'push_subscriptions'), limit(500))
    );
    subsSnap.forEach((docSnap) => {
      const d = docSnap.data() as {
        endpoint?: unknown;
        p256dh?: unknown;
        auth?: unknown;
      };
      if (
        typeof d.endpoint === 'string' &&
        d.endpoint.startsWith('https://') &&
        typeof d.p256dh === 'string' &&
        typeof d.auth === 'string'
      ) {
        extraSubscriptions.push({
          endpoint: d.endpoint,
          p256dh: d.p256dh,
          auth: d.auth,
        });
      }
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, 'push_subscriptions');
    } catch {
      // continue with server-side subscriptions if Firestore list not yet ready
    }
  }

  const annPath = 'announcements/urgent';
  if (!isFirestoreWritePaused()) {
    try {
      await setDoc(doc(db, 'announcements', 'urgent'), {
        announcementId,
        sentByUid: user.uid,
        title: cleanTitle,
        message: cleanMessage,
        createdAtMs: now,
        expiresAtMs: expiresAt,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
      } else {
        try {
          handleFirestoreError(error, OperationType.WRITE, annPath);
        } catch {
          // non-fatal if rules not yet deployed
        }
      }
    }
  }

  const idToken = await user.getIdToken();
  const resp = await fetch('/api/owner/urgent-notify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      title: cleanTitle,
      message: cleanMessage,
      announcementId,
      extraSubscriptions,
    }),
  });

  const data = (await resp.json()) as {
    ok?: boolean;
    error?: string;
    targetedSubscriptions?: number;
    deliveredPush?: number;
    activeSockets?: number;
    notice?: UrgentAnnouncementNotice;
  };

  if (!resp.ok || !data.ok) {
    return {
      ok: false,
      targetedSubscriptions: 0,
      deliveredPush: 0,
      activeSockets: 0,
      error: data.error ?? 'Échec de l’envoi urgent.',
    };
  }

  return {
    ok: true,
    targetedSubscriptions: data.targetedSubscriptions ?? 0,
    deliveredPush: data.deliveredPush ?? 0,
    activeSockets: data.activeSockets ?? 0,
    notice: data.notice,
  };
}

export interface HydratedRencontreEntry {
  code: string;
  name: string;
  isPremium?: boolean;
  bio?: string;
  city?: string;
  mood?: string;
  interests?: string[];
  avatarData?: string;
  rencontreVisible?: boolean;
  updatedAt?: number;
}

function sanitizeAvatarDataForCloud(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('data:image/')) return '';
  return trimmed.length <= 24000 ? trimmed : '';
}

function cleanInterestsForCloud(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().slice(0, 24))
        .filter(Boolean)
    )
  ).slice(0, 5);
}

const lastCloudRencontreSigByCode = new Map<string, string>();
const RENCONTRE_SIG_STORAGE_PREFIX = 'ondes_rencontre_cloud_sig_v1_';

export async function syncRencontreProfileToCloud(
  profile: UserProfile,
  firebaseUser?: User | null
): Promise<boolean> {
  if (isFirestoreWritePaused()) return false;
  const upperCode = profile.code.trim().toUpperCase();
  if (
    !upperCode ||
    upperCode === 'OND-GUIDE' ||
    !/^OND-[A-Z0-9-]+$/.test(upperCode) ||
    upperCode.length > 24
  ) {
    return false;
  }

  const displayName = sanitizeDisplayName(profile.name, upperCode);
  const bio = (profile.bio ?? '').trim().slice(0, 140);
  const city = (profile.city ?? '').trim().slice(0, 48);
  const mood = (profile.mood ?? '').trim().slice(0, 60);
  const interests = cleanInterestsForCloud(profile.interests);
  const avatarData = sanitizeAvatarDataForCloud(profile.avatarData);
  const isPremium = Boolean(profile.isPremium);
  const rencontreVisible = profile.rencontreVisible !== false;

  const hasVerifiedIdentity = Boolean(
    profile.authUid || (firebaseUser && !firebaseUser.isAnonymous)
  );
  if (
    !hasVerifiedIdentity &&
    isPlaceholderOndesName(displayName) &&
    !bio &&
    !city &&
    !mood &&
    !avatarData &&
    interests.length === 0
  ) {
    return false;
  }

  const currentUser = await ensurePublicAuthSession(firebaseUser);
  if (!currentUser || isFirestoreWritePaused()) return false;

  if (
    currentUser.isAnonymous &&
    isPlaceholderOndesName(displayName) &&
    !bio &&
    !city &&
    !mood &&
    !avatarData &&
    interests.length === 0
  ) {
    return false;
  }

  const sig = fastStringDigest(
    JSON.stringify({
      uid: currentUser.uid,
      displayName,
      bio,
      city,
      mood,
      interests,
      avatarData,
      isPremium,
      rencontreVisible,
    })
  );
  if (lastCloudRencontreSigByCode.get(upperCode) === sig) {
    return true;
  }
  try {
    if (
      localStorage.getItem(`${RENCONTRE_SIG_STORAGE_PREFIX}${upperCode}`) === sig
    ) {
      lastCloudRencontreSigByCode.set(upperCode, sig);
      return true;
    }
  } catch {
    // ignore storage restriction
  }

  const cacheRencontreSig = () => {
    lastCloudRencontreSigByCode.set(upperCode, sig);
    try {
      localStorage.setItem(`${RENCONTRE_SIG_STORAGE_PREFIX}${upperCode}`, sig);
    } catch {
      // ignore storage restriction
    }
  };

  const docPath = `rencontre_profiles/${upperCode}`;
  const docRef = doc(db, 'rencontre_profiles', upperCode);

  if (auth.currentUser?.uid !== currentUser.uid) {
    return false;
  }

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    try {
      handleFirestoreError(error, OperationType.GET, docPath);
    } catch {
      return false;
    }
  }

  const liveAfterGet = auth.currentUser;
  if (!liveAfterGet || liveAfterGet.uid !== currentUser.uid) {
    return false;
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as {
      uid?: string;
      displayName?: string;
      bio?: string;
      city?: string;
      mood?: string;
      interests?: string[];
      avatarData?: string;
      isPremium?: boolean;
      rencontreVisible?: boolean;
    };
    const canAdminOverride = isLiveVerifiedOwnerSession(liveAfterGet);
    if (existingData.uid !== liveAfterGet.uid && !canAdminOverride) {
      cacheRencontreSig();
      return false;
    }
    const sameRemote =
      existingData.displayName === displayName &&
      (existingData.bio ?? '') === bio &&
      (existingData.city ?? '') === city &&
      (existingData.mood ?? '') === mood &&
      (existingData.avatarData ?? '') === avatarData &&
      Boolean(existingData.isPremium) === isPremium &&
      Boolean(existingData.rencontreVisible) === rencontreVisible &&
      JSON.stringify(existingData.interests ?? []) === JSON.stringify(interests);
    if (sameRemote) {
      cacheRencontreSig();
      return true;
    }
    if (isFirestoreWritePaused()) return false;
    try {
      await updateDoc(docRef, {
        displayName,
        bio,
        city,
        mood,
        interests,
        avatarData,
        isPremium,
        rencontreVisible,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return false;
      }
      try {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      } catch {
        return false;
      }
    }
  } else {
    if (isFirestoreWritePaused()) return false;
    try {
      await setDoc(docRef, {
        uid: liveAfterGet.uid,
        ondesCode: upperCode,
        displayName,
        bio,
        city,
        mood,
        interests,
        avatarData,
        isPremium,
        rencontreVisible,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      if (isQuotaExhaustedError(error)) {
        markFirestoreQuotaExhausted();
        return false;
      }
      try {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      } catch {
        return false;
      }
    }
  }

  cacheRencontreSig();

  if (!liveAfterGet.isAnonymous && !isFirestoreWritePaused()) {
    const dedupCacheKey = `ondes_rencontre_dedup_v1_${liveAfterGet.uid}_${upperCode}`;
    let alreadyDeduped = false;
    try {
      alreadyDeduped = localStorage.getItem(dedupCacheKey) === '1';
    } catch {
      // ignore storage restriction
    }
    if (!alreadyDeduped) {
      try {
        const sameUidSnap = await getDocs(
          query(
            collection(db, 'rencontre_profiles'),
            where('uid', '==', liveAfterGet.uid),
            where('rencontreVisible', '==', true),
            limit(10)
          )
        );
        for (const staleDoc of sameUidSnap.docs) {
          if (staleDoc.id.trim().toUpperCase() !== upperCode) {
            await deleteDoc(doc(db, 'rencontre_profiles', staleDoc.id));
          }
        }
        try {
          localStorage.setItem(dedupCacheKey, '1');
        } catch {
          // ignore storage restriction
        }
      } catch (err) {
        if (isQuotaExhaustedError(err)) {
          markFirestoreQuotaExhausted();
        }
      }
    }
  }

  return true;
}

async function fetchCollectionDocsPaginated(
  collectionName: string,
  pageSize = 400,
  maxPages = 25
): Promise<Array<QueryDocumentSnapshot<DocumentData>>> {
  const collected: Array<QueryDocumentSnapshot<DocumentData>> = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < maxPages; page++) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, collectionName),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(pageSize)
        )
      : query(
          collection(db, collectionName),
          orderBy(documentId()),
          limit(pageSize)
        );
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    collected.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }
  return collected;
}

export async function fetchPublicRencontreProfilesFromCloud(
  callerCode: string
): Promise<RencontreUserItem[]> {
  const cleanCaller = callerCode.trim().toUpperCase();
  const currentUser = await ensurePublicAuthSession(undefined, {
    ondesCode: cleanCaller,
  });
  if (!currentUser) return [];

  const path = 'rencontre_profiles';
  const byCode = new Map<string, RencontreUserItem>();
  try {
    const isOwner = isLiveVerifiedOwnerSession(currentUser);
    const docs = isOwner
      ? await fetchCollectionDocsPaginated(path, 400, 25)
      : (
          await getDocs(
            query(
              collection(db, path),
              where('rencontreVisible', '==', true),
              limit(2000)
            )
          )
        ).docs;

    for (const docSnap of docs) {
      const d = docSnap.data() as {
        ondesCode?: unknown;
        displayName?: unknown;
        bio?: unknown;
        city?: unknown;
        mood?: unknown;
        interests?: unknown;
        avatarData?: unknown;
        isPremium?: unknown;
        rencontreVisible?: unknown;
        updatedAt?: { toMillis?: () => number };
      };
      if (d.rencontreVisible === false) continue;
      const code =
        typeof d.ondesCode === 'string'
          ? d.ondesCode.trim().toUpperCase()
          : docSnap.id.trim().toUpperCase();
      if (
        !code ||
        code === cleanCaller ||
        code === 'OND-GUIDE' ||
        !/^OND-[A-Z0-9-]+$/.test(code)
      ) {
        continue;
      }
      const name =
        typeof d.displayName === 'string' && d.displayName.trim().length >= 2
          ? d.displayName.trim().slice(0, 64)
          : `Ondes-${code.slice(4)}`;
      const updatedMs =
        typeof d.updatedAt?.toMillis === 'function'
          ? d.updatedAt.toMillis()
          : 0;
      const interests = Array.isArray(d.interests)
        ? d.interests
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .slice(0, 5)
        : [];
      const avatarData = sanitizeAvatarDataForCloud(d.avatarData);
      byCode.set(code, {
        code,
        name,
        isPremium: Boolean(d.isPremium),
        updatedAt: updatedMs,
        lastSeenAt: updatedMs,
        isOnline: false,
        bio: typeof d.bio === 'string' && d.bio.trim() ? d.bio.trim() : undefined,
        city: typeof d.city === 'string' && d.city.trim() ? d.city.trim() : undefined,
        mood: typeof d.mood === 'string' && d.mood.trim() ? d.mood.trim() : undefined,
        interests: interests.length > 0 ? interests : undefined,
        avatarData: avatarData || undefined,
        mutualCount: 0,
        relation: 'none',
      });
    }

    if (isOwner) {
      try {
        const userDocs = await fetchCollectionDocsPaginated('users', 400, 25);
        for (const docSnap of userDocs) {
          const d = docSnap.data() as {
            ondesCode?: unknown;
            displayName?: unknown;
            isPremium?: unknown;
            updatedAt?: { toMillis?: () => number };
          };
          const code =
            typeof d.ondesCode === 'string'
              ? d.ondesCode.trim().toUpperCase()
              : '';
          if (
            !code ||
            code === cleanCaller ||
            code === 'OND-GUIDE' ||
            !/^OND-[A-Z0-9-]+$/.test(code) ||
            code.length > 24 ||
            byCode.has(code)
          ) {
            continue;
          }
          const name = sanitizeDisplayName(
            typeof d.displayName === 'string' ? d.displayName : '',
            code
          );
          const updatedMs =
            typeof d.updatedAt?.toMillis === 'function'
              ? d.updatedAt.toMillis()
              : 0;
          byCode.set(code, {
            code,
            name: name.slice(0, 64),
            isPremium: Boolean(d.isPremium),
            updatedAt: updatedMs,
            lastSeenAt: updatedMs,
            isOnline: false,
            mutualCount: 0,
            relation: 'none',
          });
        }
      } catch (usersErr) {
        if (isQuotaExhaustedError(usersErr)) {
          markFirestoreQuotaExhausted();
        }
      }
    }

    return Array.from(byCode.values());
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return Array.from(byCode.values());
    }
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      return Array.from(byCode.values());
    }
  }
}

export async function backfillOwnerRencontreProfilesFromUsers(
  ownerUser: User,
  options?: { force?: boolean }
): Promise<HydratedRencontreEntry[]> {
  await auth.authStateReady();
  if (!isVerifiedOwnerUser(ownerUser) || !isLiveVerifiedOwnerSession(ownerUser)) {
    return [];
  }

  const entriesByCode = new Map<string, HydratedRencontreEntry>();
  const hydrateCacheKey = `ondes_owner_rencontre_hydrate_at_v2_${ownerUser.uid}`;
  if (!options?.force) {
    try {
      const lastAt = Number(localStorage.getItem(hydrateCacheKey) ?? 0);
      if (Number.isFinite(lastAt) && Date.now() - lastAt < 60_000) {
        return [];
      }
    } catch {
      // ignore storage restriction
    }
  }

  try {
    const existingDocs = await fetchCollectionDocsPaginated(
      'rencontre_profiles',
      400,
      25
    );
    existingDocs.forEach((docSnap) => {
      const d = docSnap.data() as {
        ondesCode?: unknown;
        displayName?: unknown;
        bio?: unknown;
        city?: unknown;
        mood?: unknown;
        interests?: unknown;
        avatarData?: unknown;
        isPremium?: unknown;
        rencontreVisible?: unknown;
        updatedAt?: { toMillis?: () => number };
      };
      const code =
        typeof d.ondesCode === 'string'
          ? d.ondesCode.trim().toUpperCase()
          : docSnap.id.trim().toUpperCase();
      if (!/^OND-[A-Z0-9-]+$/.test(code) || code === 'OND-GUIDE') return;
      const avatarData = sanitizeAvatarDataForCloud(d.avatarData);
      entriesByCode.set(code, {
        code,
        name:
          typeof d.displayName === 'string' && d.displayName.trim().length >= 2
            ? d.displayName.trim().slice(0, 48)
            : `Ondes-${code.slice(4)}`,
        isPremium: Boolean(d.isPremium),
        bio: typeof d.bio === 'string' ? d.bio : undefined,
        city: typeof d.city === 'string' ? d.city : undefined,
        mood: typeof d.mood === 'string' ? d.mood : undefined,
        interests: Array.isArray(d.interests)
          ? d.interests.filter((x): x is string => typeof x === 'string').slice(0, 5)
          : undefined,
        avatarData: avatarData || undefined,
        rencontreVisible: d.rencontreVisible !== false,
        updatedAt:
          typeof d.updatedAt?.toMillis === 'function'
            ? d.updatedAt.toMillis()
            : Date.now(),
      });
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.LIST, 'rencontre_profiles');
      } catch {
        // ignore and proceed
      }
    }
  }

  if (!isLiveVerifiedOwnerSession(ownerUser)) {
    return Array.from(entriesByCode.values());
  }

  try {
    const userDocs = await fetchCollectionDocsPaginated('users', 400, 25);
    userDocs.forEach((docSnap) => {
      const d = docSnap.data() as {
        ondesCode?: unknown;
        displayName?: unknown;
        isPremium?: unknown;
        updatedAt?: { toMillis?: () => number };
      };
      const rawCode =
        typeof d.ondesCode === 'string' ? d.ondesCode.trim().toUpperCase() : '';
      if (
        !rawCode ||
        rawCode === 'OND-GUIDE' ||
        !/^OND-[A-Z0-9-]+$/.test(rawCode) ||
        rawCode.length > 24
      ) {
        return;
      }
      const displayName = sanitizeDisplayName(
        typeof d.displayName === 'string' ? d.displayName : '',
        rawCode
      );
      const isPremium = Boolean(d.isPremium);
      const updatedAtMs =
        typeof d.updatedAt?.toMillis === 'function'
          ? d.updatedAt.toMillis()
          : Date.now();

      if (!entriesByCode.has(rawCode)) {
        entriesByCode.set(rawCode, {
          code: rawCode,
          name: displayName.slice(0, 48),
          isPremium,
          rencontreVisible: true,
          updatedAt: updatedAtMs,
        });
      }
    });

    try {
      localStorage.setItem(hydrateCacheKey, String(Date.now()));
    } catch {
      // ignore storage restriction
    }
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch {
        // non-fatal if transient
      }
    }
  }

  return Array.from(entriesByCode.values());
}

export function normalizeOwnerOndesCodeInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  const withPrefix = cleaned.startsWith('OND-') ? cleaned : `OND-${cleaned}`;
  if (
    withPrefix === 'OND-GUIDE' ||
    withPrefix.length < 5 ||
    withPrefix.length > 24 ||
    !/^OND-[A-Z0-9-]+$/.test(withPrefix)
  ) {
    return '';
  }
  return withPrefix;
}

export interface OwnerOndesLookupResult {
  found: boolean;
  code: string;
  name?: string;
  uid?: string;
  isPremium?: boolean;
  authProvider?: string | null;
}

export async function lookupOwnerUserByOndesCode(
  ownerUser: User,
  rawCode: string
): Promise<OwnerOndesLookupResult | null> {
  await auth.authStateReady();
  const cleanCode = normalizeOwnerOndesCodeInput(rawCode);
  if (
    !cleanCode ||
    !isVerifiedOwnerUser(ownerUser) ||
    !isLiveVerifiedOwnerSession(ownerUser)
  ) {
    return null;
  }

  let matchedUid: string | undefined;
  let matchedName: string | undefined;
  let matchedPremium: boolean | undefined;
  let matchedProvider: string | null = null;
  let found = false;

  try {
    const usersSnap = await getDocs(
      query(
        collection(db, 'users'),
        where('ondesCode', '==', cleanCode),
        limit(5)
      )
    );
    usersSnap.forEach((docSnap) => {
      const d = docSnap.data() as {
        uid?: unknown;
        displayName?: unknown;
        isPremium?: unknown;
        authProvider?: unknown;
      };
      found = true;
      if (!matchedUid) {
        matchedUid =
          typeof d.uid === 'string' && d.uid.trim() ? d.uid.trim() : docSnap.id;
      }
      if (
        typeof d.displayName === 'string' &&
        d.displayName.trim().length >= 2 &&
        (!matchedName || isPlaceholderOndesName(matchedName))
      ) {
        matchedName = d.displayName.trim().slice(0, 48);
      }
      if (typeof d.isPremium === 'boolean') {
        matchedPremium = Boolean(matchedPremium) || d.isPremium;
      }
      if (typeof d.authProvider === 'string' && !matchedProvider) {
        matchedProvider = d.authProvider;
      }
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch {
        // non-fatal if rules/session transient error
      }
    }
  }

  const rencontrePath = `rencontre_profiles/${cleanCode}`;
  try {
    const renSnap = await getDoc(doc(db, 'rencontre_profiles', cleanCode));
    if (renSnap.exists()) {
      const rd = renSnap.data() as {
        uid?: unknown;
        displayName?: unknown;
        isPremium?: unknown;
      };
      found = true;
      if (!matchedUid && typeof rd.uid === 'string' && rd.uid.trim()) {
        matchedUid = rd.uid.trim();
      }
      if (
        typeof rd.displayName === 'string' &&
        rd.displayName.trim().length >= 2 &&
        (!matchedName || isPlaceholderOndesName(matchedName))
      ) {
        matchedName = rd.displayName.trim().slice(0, 48);
      }
      if (matchedPremium === undefined && typeof rd.isPremium === 'boolean') {
        matchedPremium = rd.isPremium;
      }
    }
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.GET, rencontrePath);
      } catch {
        // ignore non-fatal read error
      }
    }
  }

  if (!found) {
    return {
      found: false,
      code: cleanCode,
    };
  }

  return {
    found: true,
    code: cleanCode,
    name: matchedName || `Ondes-${cleanCode.slice(4)}`,
    uid: matchedUid,
    isPremium: Boolean(matchedPremium),
    authProvider: matchedProvider,
  };
}

export async function setCloudCertificationByOndesCode(
  ownerUser: User,
  rawCode: string,
  isPremium: boolean
): Promise<{ updatedUsers: number; updatedRencontre: boolean }> {
  await auth.authStateReady();
  const cleanCode = normalizeOwnerOndesCodeInput(rawCode);
  if (
    !cleanCode ||
    !isVerifiedOwnerUser(ownerUser) ||
    !isLiveVerifiedOwnerSession(ownerUser) ||
    isFirestoreWritePaused()
  ) {
    return { updatedUsers: 0, updatedRencontre: false };
  }

  let updatedUsers = 0;
  let updatedRencontre = false;

  try {
    const usersSnap = await getDocs(
      query(
        collection(db, 'users'),
        where('ondesCode', '==', cleanCode),
        limit(5)
      )
    );
    for (const docSnap of usersSnap.docs) {
      if (!isLiveVerifiedOwnerSession(ownerUser) || isFirestoreWritePaused()) {
        break;
      }
      const userPath = `users/${docSnap.id}`;
      try {
        await updateDoc(doc(db, 'users', docSnap.id), {
          isPremium,
          updatedAt: serverTimestamp(),
        });
        updatedUsers += 1;
      } catch (error) {
        if (isQuotaExhaustedError(error)) {
          markFirestoreQuotaExhausted();
          break;
        }
        try {
          handleFirestoreError(error, OperationType.UPDATE, userPath);
        } catch {
          // continue best effort
        }
      }
    }
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch {
        // ignore non-fatal
      }
    }
  }

  if (isFirestoreWritePaused()) {
    return { updatedUsers, updatedRencontre };
  }

  const rencontrePath = `rencontre_profiles/${cleanCode}`;
  try {
    const renRef = doc(db, 'rencontre_profiles', cleanCode);
    const renSnap = await getDoc(renRef);
    if (
      renSnap.exists() &&
      isLiveVerifiedOwnerSession(ownerUser) &&
      !isFirestoreWritePaused()
    ) {
      await updateDoc(renRef, {
        isPremium,
        updatedAt: serverTimestamp(),
      });
      updatedRencontre = true;
    }
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else {
      try {
        handleFirestoreError(error, OperationType.UPDATE, rencontrePath);
      } catch {
        // ignore non-fatal
      }
    }
  }

  return { updatedUsers, updatedRencontre };
}

export async function hideOwnerRencontreDuplicateInCloud(
  ownerUser: User,
  rawCode: string,
  fallbackName?: string
): Promise<boolean> {
  await auth.authStateReady();
  const cleanCode = normalizeOwnerOndesCodeInput(rawCode);
  if (
    !cleanCode ||
    !isVerifiedOwnerUser(ownerUser) ||
    !isLiveVerifiedOwnerSession(ownerUser) ||
    isFirestoreWritePaused()
  ) {
    return false;
  }

  const rencontrePath = `rencontre_profiles/${cleanCode}`;
  const renRef = doc(db, 'rencontre_profiles', cleanCode);
  try {
    const renSnap = await getDoc(renRef);
    if (!isLiveVerifiedOwnerSession(ownerUser) || isFirestoreWritePaused()) {
      return false;
    }
    if (renSnap.exists()) {
      await updateDoc(renRef, {
        rencontreVisible: false,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(renRef, {
        uid: ownerUser.uid,
        ondesCode: cleanCode,
        displayName: sanitizeDisplayName(fallbackName ?? '', cleanCode),
        bio: '',
        city: '',
        mood: '',
        interests: [],
        isPremium: false,
        rencontreVisible: false,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    try {
      handleFirestoreError(error, OperationType.WRITE, rencontrePath);
    } catch {
      return false;
    }
  }
}

