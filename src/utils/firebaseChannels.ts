import type { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreWritePaused,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
  OperationType,
} from '../firebase';
import { ensurePublicAuthSession } from './firebaseAccount';
import type {
  ChannelItem,
  ChannelMediaKind,
  ChannelPost,
} from '../types/messaging';

export const EMOJI_TO_REACTION_KEY: Record<string, ReactionKey> = {
  '❤️': 'heart',
  '🔥': 'fire',
  '👏': 'clap',
  '😂': 'laugh',
  '😮': 'wow',
};

export type ReactionKey = 'heart' | 'fire' | 'clap' | 'laugh' | 'wow';

export interface CloudReactionCounts {
  heart?: number;
  fire?: number;
  clap?: number;
  laugh?: number;
  wow?: number;
}

const CHANNELS_COL = 'channels';
const POSTS_COL = 'channel_posts';
const LOCAL_SUBS_KEY = 'ondes_channel_subs_v1';
const LOCAL_REACTIONS_KEY = 'ondes_channel_reactions_v1';

export async function ensureChannelAuthUser(
  preferredUser?: User | null,
  ondesCode?: string
): Promise<User | null> {
  return ensurePublicAuthSession(preferredUser, {
    ondesCode,
    skipAutoRegister: true,
  });
}

function normalizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 28);
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${Date.now().toString(36)}-${hex}`;
}

export function formatFriendlyChannelError(
  err: unknown,
  fallback = 'Opération impossible pour le moment.'
): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return 'Quota quotidien temporairement atteint. Réessayez demain.';
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Action non autorisée sur ce canal. Connectez le compte Google utilisé lors de sa création.';
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return 'Connexion instable : réessayez dans quelques instants.';
  }
  if (raw && !raw.startsWith('{') && raw.length < 180) {
    return raw;
  }
  return fallback;
}

export function readLocalSubscribedChannelIds(): Set<string> {
  try {
    const raw = localStorage.getItem(LOCAL_SUBS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? new Set(arr.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function writeLocalSubscribedChannelIds(ids: Set<string>): void {
  try {
    localStorage.setItem(LOCAL_SUBS_KEY, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // ignore storage quota
  }
}

export function readLocalPostReactions(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(LOCAL_REACTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

export function writeLocalPostReactions(map: Record<string, string[]>): void {
  try {
    localStorage.setItem(LOCAL_REACTIONS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

function reactionCountsToUiMap(
  counts: CloudReactionCounts | undefined,
  postId: string,
  myCode: string,
  localReactions: Record<string, string[]>
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const myEmojis = new Set(localReactions[postId] ?? []);
  const myUpper = myCode.trim().toUpperCase() || 'ME';
  const entries: Array<[string, ReactionKey]> = [
    ['❤️', 'heart'],
    ['🔥', 'fire'],
    ['👏', 'clap'],
    ['😂', 'laugh'],
    ['😮', 'wow'],
  ];
  for (const [emoji, key] of entries) {
    const total = Math.max(0, Number(counts?.[key] ?? 0));
    const userReacted = myEmojis.has(emoji);
    if (total === 0 && !userReacted) continue;
    const list: string[] = [];
    if (userReacted) {
      list.push(myUpper);
      for (let i = 1; i < total; i += 1) list.push(`#${i}`);
    } else {
      for (let i = 0; i < total; i += 1) list.push(`#${i}`);
    }
    result[emoji] = list;
  }
  return result;
}

function mapChannelDoc(
  d: QueryDocumentSnapshot,
  userUid: string,
  myCode: string,
  subIds: Set<string>
): ChannelItem {
  const data = d.data();
  const id = String(data.id || d.id);
  const isCertified = Boolean(data.isCertified);
  const ownerCode = String(data.ownerCode || '');
  const ownerUid = String(data.ownerUid || '');
  const isOwner = Boolean(
    (userUid && ownerUid === userUid) ||
      (myCode && ownerCode.toUpperCase() === myCode.trim().toUpperCase())
  );
  if (isOwner) subIds.add(id);
  return {
    id,
    handle: String(data.handle || ''),
    name: String(data.name || ''),
    description: String(data.description || ''),
    ownerCode,
    ownerName: String(data.ownerName || ''),
    ownerUid,
    isCertified,
    certifiedAt:
      typeof data.certifiedAtMs === 'number' ? data.certifiedAtMs : undefined,
    adminCodes: Array.isArray(data.adminCodes)
      ? data.adminCodes
          .filter((v): v is string => typeof v === 'string' && /^OND-[A-Z0-9-]+$/i.test(v))
          .map((v) => v.toUpperCase())
          .slice(0, 20)
      : [],
    subscribers: isOwner || subIds.has(id) ? [myCode || userUid] : [],
    subscriberCount: Math.max(0, Number(data.subscriberCount ?? 1)),
    postCount: Math.max(0, Number(data.postCount ?? 0)),
    createdAt: Number(data.createdAtMs ?? Date.now()),
    lastPostAt: Number(data.lastPostAtMs ?? Date.now()),
  };
}

function mapPostDoc(
  d: QueryDocumentSnapshot,
  certifiedMap: Map<string, boolean>,
  myCode: string,
  localReactions: Record<string, string[]>
): ChannelPost {
  const data = d.data();
  const id = String(data.id || d.id);
  const channelId = String(data.channelId || '');
  const counts = (data.reactionCounts ?? {}) as CloudReactionCounts;
  return {
    id,
    channelId,
    channelName: String(data.channelName || 'Canal Ondes'),
    channelHandle: String(data.channelHandle || ''),
    channelCertified: Boolean(certifiedMap.get(channelId)),
    authorCode: String(data.authorCode || ''),
    authorName: String(data.authorName || ''),
    authorUid: String(data.authorUid || ''),
    caption: String(data.caption || ''),
    mediaKind: (data.mediaKind || 'none') as ChannelMediaKind,
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
    mediaMime: typeof data.mediaMime === 'string' ? data.mediaMime : undefined,
    mediaSize: typeof data.mediaSize === 'number' ? data.mediaSize : undefined,
    externalId: typeof data.externalId === 'string' ? data.externalId : undefined,
    thumbnailUrl:
      typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : undefined,
    views: Math.max(0, Number(data.views ?? 1)),
    reactions: reactionCountsToUiMap(counts, id, myCode, localReactions),
    reactionCounts: counts,
    createdAt: Number(data.createdAtMs ?? Date.now()),
  };
}

export async function fetchUserSubscribedChannelIdsFromCloud(
  user: User
): Promise<Set<string>> {
  const merged = readLocalSubscribedChannelIds();
  if (isFirestoreWritePaused()) return merged;
  try {
    const q = query(
      collectionGroup(db, 'subscribers'),
      where('uid', '==', user.uid),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const chId = d.data()?.channelId;
      if (typeof chId === 'string' && chId) {
        merged.add(chId);
      }
    }
    writeLocalSubscribedChannelIds(merged);
  } catch (error) {
    if (isQuotaExhaustedError(error)) markFirestoreQuotaExhausted();
    // Gracefully keep local subscriptions if collectionGroup index isn't active yet
  }
  return merged;
}

function canReadChannelPosts(
  ch: ChannelItem,
  userUid: string,
  myCode: string,
  subIds: Set<string>
): boolean {
  const myUpper = myCode.trim().toUpperCase();
  if (userUid && ch.ownerUid === userUid) return true;
  if (myUpper && ch.ownerCode.toUpperCase() === myUpper) return true;
  if (
    myUpper &&
    Array.isArray(ch.adminCodes) &&
    ch.adminCodes.some((c) => c.toUpperCase() === myUpper)
  ) {
    return true;
  }
  return subIds.has(ch.id);
}

export async function fetchChannelsAndPostsFromCloud(
  myCode: string,
  preferredUser?: User | null
): Promise<{
  channels: ChannelItem[];
  posts: ChannelPost[];
  subscribedIds: Set<string>;
  authUid: string;
} | null> {
  if (isFirestoreWritePaused()) return null;
  const user = await ensureChannelAuthUser(preferredUser, myCode);
  if (!user) return null;

  const localReactions = readLocalPostReactions();
  const subIds = await fetchUserSubscribedChannelIdsFromCloud(user);

  try {
    // Query without orderBy so no composite index is required across Firestore editions
    const chQuery = query(
      collection(db, CHANNELS_COL),
      where('isPublic', '==', true),
      limit(80)
    );
    const chSnap = await getDocs(chQuery);

    const channels = chSnap.docs
      .map((d) => mapChannelDoc(d, user.uid, myCode, subIds))
      .sort((a, b) => b.lastPostAt - a.lastPostAt);

    const certifiedMap = new Map<string, boolean>();
    for (const ch of channels) {
      certifiedMap.set(ch.id, Boolean(ch.isCertified));
    }

    const accessibleChannels = channels
      .filter((ch) => canReadChannelPosts(ch, user.uid, myCode, subIds))
      .slice(0, 30);

    const postSnaps = await Promise.all(
      accessibleChannels.map((ch) =>
        getDocs(
          query(
            collection(db, POSTS_COL),
            where('channelId', '==', ch.id),
            limit(40)
          )
        )
      )
    );

    const postById = new Map<string, ChannelPost>();
    for (const snap of postSnaps) {
      for (const d of snap.docs) {
        const mapped = mapPostDoc(d, certifiedMap, myCode, localReactions);
        postById.set(mapped.id, mapped);
      }
    }

    const posts = Array.from(postById.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    );

    writeLocalSubscribedChannelIds(subIds);
    return { channels, posts, subscribedIds: subIds, authUid: user.uid };
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return null;
    }
    handleFirestoreError(error, OperationType.LIST, CHANNELS_COL);
  }
}

export function subscribeChannelsAndPostsInCloud(params: {
  myCode: string;
  preferredUser?: User | null;
  onUpdate: (data: {
    channels: ChannelItem[];
    posts: ChannelPost[];
    subscribedIds: Set<string>;
    authUid: string;
  }) => void;
  onError?: (err: unknown) => void;
}): () => void {
  let cancelled = false;
  let unsubChannels: (() => void) | null = null;
  const postUnsubsByChannel = new Map<string, () => void>();
  const postDocsByChannel = new Map<string, QueryDocumentSnapshot[]>();

  if (isFirestoreWritePaused()) {
    return () => {};
  }

  void (async () => {
    const user = await ensureChannelAuthUser(params.preferredUser, params.myCode);
    if (!user || cancelled) return;

    const subIds = await fetchUserSubscribedChannelIdsFromCloud(user);
    if (cancelled) return;
    writeLocalSubscribedChannelIds(subIds);

    let latestChannelDocs: QueryDocumentSnapshot[] = [];
    let hasChannels = false;

    const emit = () => {
      if (cancelled || !hasChannels) return;
      const localReactions = readLocalPostReactions();
      // Always reflect fresh local subscribe/unsubscribe changes in this tab
      const effectiveSubIds = readLocalSubscribedChannelIds();

      const channels = latestChannelDocs
        .map((d) => mapChannelDoc(d, user.uid, params.myCode, effectiveSubIds))
        .sort((a, b) => b.lastPostAt - a.lastPostAt);

      const certifiedMap = new Map<string, boolean>();
      const accessibleIds = new Set<string>();
      for (const ch of channels) {
        certifiedMap.set(ch.id, Boolean(ch.isCertified));
        if (
          canReadChannelPosts(ch, user.uid, params.myCode, effectiveSubIds) &&
          accessibleIds.size < 30
        ) {
          accessibleIds.add(ch.id);
        }
      }

      // Detach listeners for channels the user no longer has access to
      for (const [chId, unsub] of postUnsubsByChannel.entries()) {
        if (!accessibleIds.has(chId)) {
          try {
            unsub();
          } catch {
            // ignore unsubscribe error
          }
          postUnsubsByChannel.delete(chId);
          postDocsByChannel.delete(chId);
        }
      }

      // Attach listeners for newly accessible channels
      for (const chId of accessibleIds) {
        if (postUnsubsByChannel.has(chId)) continue;
        const pQuery = query(
          collection(db, POSTS_COL),
          where('channelId', '==', chId),
          limit(40)
        );
        const unsubPost = onSnapshot(
          pQuery,
          (snap) => {
            postDocsByChannel.set(chId, snap.docs);
            emit();
          },
          (err) => {
            if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted();
            params.onError?.(err);
          }
        );
        postUnsubsByChannel.set(chId, unsubPost);
      }

      const postById = new Map<string, ChannelPost>();
      for (const [chId, docs] of postDocsByChannel.entries()) {
        if (!accessibleIds.has(chId)) continue;
        for (const d of docs) {
          const mapped = mapPostDoc(d, certifiedMap, params.myCode, localReactions);
          postById.set(mapped.id, mapped);
        }
      }

      const posts = Array.from(postById.values()).sort(
        (a, b) => b.createdAt - a.createdAt
      );

      writeLocalSubscribedChannelIds(effectiveSubIds);
      params.onUpdate({
        channels,
        posts,
        subscribedIds: new Set(effectiveSubIds),
        authUid: user.uid,
      });
    };

    const chQuery = query(
      collection(db, CHANNELS_COL),
      where('isPublic', '==', true),
      limit(80)
    );

    unsubChannels = onSnapshot(
      chQuery,
      (snap) => {
        latestChannelDocs = snap.docs;
        hasChannels = true;
        emit();
      },
      (err) => {
        if (isQuotaExhaustedError(err)) markFirestoreQuotaExhausted();
        params.onError?.(err);
      }
    );
  })();

  return () => {
    cancelled = true;
    if (unsubChannels) {
      try {
        unsubChannels();
      } catch {
        // ignore unsubscribe error
      }
    }
    for (const unsub of postUnsubsByChannel.values()) {
      try {
        unsub();
      } catch {
        // ignore unsubscribe error
      }
    }
    postUnsubsByChannel.clear();
    postDocsByChannel.clear();
  };
}

export async function createChannelInCloud(params: {
  name: string;
  handle: string;
  description: string;
  ownerCode: string;
  ownerName: string;
  preferredUser?: User | null;
}): Promise<ChannelItem> {
  const user = await ensureChannelAuthUser(params.preferredUser, params.ownerCode);
  if (!user) {
    throw new Error('Connexion requise pour créer un canal permanent.');
  }
  const cleanName = params.name.trim().slice(0, 60);
  if (cleanName.length < 2) {
    throw new Error('Donnez un nom de canal d’au moins 2 caractères.');
  }
  const rawHandle = normalizeHandle(params.handle || cleanName);
  const handle =
    rawHandle.length >= 3
      ? rawHandle
      : `canal-${Math.random().toString(36).slice(2, 6)}`;
  const description = params.description.trim().slice(0, 280);
  const ownerCode = params.ownerCode.trim().toUpperCase();
  if (!/^OND-[A-Z0-9-]+$/.test(ownerCode)) {
    throw new Error('Votre identifiant Ondes est requis pour créer un canal.');
  }
  const ownerName = (params.ownerName.trim() || ownerCode).slice(0, 64);

  const channelId = randomId('ch');
  const now = Date.now();
  const channelRef = doc(db, CHANNELS_COL, channelId);
  const subRef = doc(db, CHANNELS_COL, channelId, 'subscribers', user.uid);

  const batch = writeBatch(db);
  batch.set(channelRef, {
    id: channelId,
    handle,
    name: cleanName,
    description,
    ownerUid: user.uid,
    ownerCode,
    ownerName,
    isCertified: false,
    isPublic: true,
    subscriberCount: 1,
    postCount: 0,
    createdAtMs: now,
    lastPostAtMs: now,
    updatedAt: serverTimestamp(),
  });
  batch.set(subRef, {
    uid: user.uid,
    channelId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${CHANNELS_COL}/${channelId}`);
  }

  const subs = readLocalSubscribedChannelIds();
  subs.add(channelId);
  writeLocalSubscribedChannelIds(subs);

  return {
    id: channelId,
    handle,
    name: cleanName,
    description,
    ownerCode,
    ownerName,
    ownerUid: user.uid,
    isCertified: false,
    adminCodes: [],
    subscribers: [ownerCode],
    subscriberCount: 1,
    postCount: 0,
    createdAt: now,
    lastPostAt: now,
  };
}

export async function toggleChannelSubscriptionInCloud(
  channelId: string,
  currentlySubscribed: boolean,
  preferredUser?: User | null
): Promise<{ subscribed: boolean; subscriberCountDelta: number }> {
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Session requise.');
  const chRef = doc(db, CHANNELS_COL, channelId);
  const subRef = doc(db, CHANNELS_COL, channelId, 'subscribers', user.uid);

  try {
    const existingSub = await getDoc(subRef);
    const shouldUnsub = existingSub.exists() && currentlySubscribed;
    const batch = writeBatch(db);
    if (shouldUnsub) {
      batch.delete(subRef);
      batch.update(chRef, {
        subscriberCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } else if (!existingSub.exists()) {
      batch.set(subRef, {
        uid: user.uid,
        channelId,
        updatedAt: serverTimestamp(),
      });
      batch.update(chRef, {
        subscriberCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else {
      const subs = readLocalSubscribedChannelIds();
      subs.add(channelId);
      writeLocalSubscribedChannelIds(subs);
      return { subscribed: true, subscriberCountDelta: 0 };
    }
    await batch.commit();

    const subs = readLocalSubscribedChannelIds();
    if (shouldUnsub) subs.delete(channelId);
    else subs.add(channelId);
    writeLocalSubscribedChannelIds(subs);

    return {
      subscribed: !shouldUnsub,
      subscriberCountDelta: shouldUnsub ? -1 : 1,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHANNELS_COL}/${channelId}`);
  }
}

export async function setChannelCertifiedInCloud(
  channelId: string,
  certified: boolean,
  preferredUser?: User | null
): Promise<void> {
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Connexion propriétaire requise.');
  const chRef = doc(db, CHANNELS_COL, channelId);
  try {
    await updateDoc(chRef, {
      isCertified: certified,
      certifiedAtMs: certified ? Date.now() : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHANNELS_COL}/${channelId}`);
  }
}

export async function updateChannelAdminsInCloud(
  channelId: string,
  adminCodes: string[],
  preferredUser?: User | null
): Promise<string[]> {
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Session requise.');
  const cleanCodes = Array.from(
    new Set(
      adminCodes
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^OND-[A-Z0-9-]+$/.test(c) && c.length >= 4 && c.length <= 24)
    )
  ).slice(0, 20);
  const chRef = doc(db, CHANNELS_COL, channelId);
  try {
    await updateDoc(chRef, {
      adminCodes: cleanCodes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHANNELS_COL}/${channelId}`);
  }
  return cleanCodes;
}

export async function deleteChannelInCloud(
  channelId: string,
  preferredUser?: User | null
): Promise<void> {
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Session requise.');
  try {
    const postsSnap = await getDocs(
      query(collection(db, POSTS_COL), where('channelId', '==', channelId), limit(100))
    );
    const batch = writeBatch(db);
    for (const p of postsSnap.docs) {
      batch.delete(p.ref);
    }
    batch.delete(doc(db, CHANNELS_COL, channelId));
    await batch.commit();

    const subs = readLocalSubscribedChannelIds();
    subs.delete(channelId);
    writeLocalSubscribedChannelIds(subs);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHANNELS_COL}/${channelId}`);
  }
}

export async function createChannelPostInCloud(params: {
  channel: ChannelItem;
  authorCode: string;
  authorName: string;
  caption: string;
  mediaKind: ChannelMediaKind;
  mediaUrl?: string;
  mediaMime?: string;
  mediaSize?: number;
  externalId?: string;
  thumbnailUrl?: string;
  preferredUser?: User | null;
}): Promise<ChannelPost> {
  const user = await ensureChannelAuthUser(params.preferredUser, params.authorCode);
  if (!user) throw new Error('Session requise pour publier.');
  const postId = randomId('cp');
  const now = Date.now();
  const payload: Record<string, unknown> = {
    id: postId,
    channelId: params.channel.id,
    channelName: params.channel.name.slice(0, 60),
    channelHandle: params.channel.handle.slice(0, 28),
    authorUid: user.uid,
    authorCode: params.authorCode.trim().toUpperCase(),
    authorName: (params.authorName.trim() || params.authorCode).slice(0, 64),
    caption: params.caption.trim().slice(0, 1200),
    mediaKind: params.mediaKind,
    isPublic: true,
    views: 1,
    reactionCounts: {},
    createdAtMs: now,
    updatedAt: serverTimestamp(),
  };
  if (params.mediaUrl) payload.mediaUrl = params.mediaUrl.slice(0, 1000);
  if (params.mediaMime) payload.mediaMime = params.mediaMime.slice(0, 64);
  if (typeof params.mediaSize === 'number' && params.mediaSize >= 0) {
    payload.mediaSize = Math.min(Math.round(params.mediaSize), 26214400);
  }
  if (params.externalId) payload.externalId = params.externalId.slice(0, 64);
  if (params.thumbnailUrl) payload.thumbnailUrl = params.thumbnailUrl.slice(0, 500);

  const postRef = doc(db, POSTS_COL, postId);
  const chRef = doc(db, CHANNELS_COL, params.channel.id);

  try {
    await setDoc(postRef, payload);
    await updateDoc(chRef, {
      postCount: increment(1),
      lastPostAtMs: now,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${POSTS_COL}/${postId}`);
  }

  return {
    id: postId,
    channelId: params.channel.id,
    channelName: params.channel.name,
    channelHandle: params.channel.handle,
    channelCertified: Boolean(params.channel.isCertified),
    authorCode: params.authorCode.trim().toUpperCase(),
    authorName: (params.authorName.trim() || params.authorCode).slice(0, 64),
    authorUid: user.uid,
    caption: params.caption.trim().slice(0, 1200),
    mediaKind: params.mediaKind,
    mediaUrl: params.mediaUrl,
    mediaMime: params.mediaMime,
    mediaSize: params.mediaSize,
    externalId: params.externalId,
    thumbnailUrl: params.thumbnailUrl,
    views: 1,
    reactions: {},
    reactionCounts: {},
    createdAt: now,
  };
}

export async function deleteChannelPostInCloud(
  postId: string,
  channelId: string,
  preferredUser?: User | null
): Promise<void> {
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Session requise.');
  try {
    await deleteDoc(doc(db, POSTS_COL, postId));
    await updateDoc(doc(db, CHANNELS_COL, channelId), {
      postCount: increment(-1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${POSTS_COL}/${postId}`);
  }
}

export async function incrementChannelPostViewInCloud(
  postId: string,
  preferredUser?: User | null
): Promise<void> {
  if (isFirestoreWritePaused()) return;
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) return;
  try {
    await updateDoc(doc(db, POSTS_COL, postId), {
      views: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-critical counter
  }
}

export async function toggleChannelPostReactionInCloud(
  postId: string,
  emoji: string,
  myCode: string,
  currentCounts: CloudReactionCounts | undefined,
  preferredUser?: User | null
): Promise<{
  reactions: Record<string, string[]>;
  reactionCounts: CloudReactionCounts;
}> {
  const key = EMOJI_TO_REACTION_KEY[emoji];
  if (!key) {
    throw new Error('Réaction non reconnue.');
  }
  const user = await ensureChannelAuthUser(preferredUser);
  if (!user) throw new Error('Session requise.');

  const localMap = readLocalPostReactions();
  const prevEmojis = new Set(localMap[postId] ?? []);
  const wasActive = prevEmojis.has(emoji);
  const delta = wasActive ? -1 : 1;

  if (wasActive) prevEmojis.delete(emoji);
  else prevEmojis.add(emoji);
  localMap[postId] = Array.from(prevEmojis);
  writeLocalPostReactions(localMap);

  const nextCounts: CloudReactionCounts = {
    ...(currentCounts ?? {}),
    [key]: Math.max(0, Number(currentCounts?.[key] ?? 0) + delta),
  };

  try {
    await updateDoc(doc(db, POSTS_COL, postId), {
      [`reactionCounts.${key}`]: nextCounts[key],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isQuotaExhaustedError(error)) markFirestoreQuotaExhausted();
  }

  return {
    reactions: reactionCountsToUiMap(nextCounts, postId, myCode, localMap),
    reactionCounts: nextCounts,
  };
}
