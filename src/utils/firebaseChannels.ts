import { signInAnonymously, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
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

let pendingAnonSignIn: Promise<User | null> | null = null;

export async function ensureChannelAuthUser(): Promise<User | null> {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  if (!pendingAnonSignIn) {
    pendingAnonSignIn = signInAnonymously(auth)
      .then((cred) => cred.user)
      .catch(() => null)
      .finally(() => {
        pendingAnonSignIn = null;
      });
  }
  return pendingAnonSignIn;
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

export async function fetchChannelsAndPostsFromCloud(myCode: string): Promise<{
  channels: ChannelItem[];
  posts: ChannelPost[];
  subscribedIds: Set<string>;
} | null> {
  if (isFirestoreWritePaused()) return null;
  const user = await ensureChannelAuthUser();
  if (!user) return null;

  const localSubs = readLocalSubscribedChannelIds();
  const localReactions = readLocalPostReactions();

  try {
    const chQuery = query(
      collection(db, CHANNELS_COL),
      where('isPublic', '==', true),
      orderBy('lastPostAtMs', 'desc'),
      limit(80)
    );
    const postsQuery = query(
      collection(db, POSTS_COL),
      where('isPublic', '==', true),
      orderBy('createdAtMs', 'desc'),
      limit(120)
    );

    const [chSnap, postsSnap] = await Promise.all([
      getDocs(chQuery),
      getDocs(postsQuery),
    ]);

    const certifiedMap = new Map<string, boolean>();
    const channels: ChannelItem[] = [];
    for (const d of chSnap.docs) {
      const data = d.data();
      const id = String(data.id || d.id);
      const isCertified = Boolean(data.isCertified);
      certifiedMap.set(id, isCertified);
      const ownerCode = String(data.ownerCode || '');
      const isOwner = Boolean(
        data.ownerUid === user.uid ||
          (myCode && ownerCode.toUpperCase() === myCode.trim().toUpperCase())
      );
      if (isOwner) localSubs.add(id);
      channels.push({
        id,
        handle: String(data.handle || ''),
        name: String(data.name || ''),
        description: String(data.description || ''),
        ownerCode,
        ownerName: String(data.ownerName || ''),
        ownerUid: String(data.ownerUid || ''),
        isCertified,
        certifiedAt:
          typeof data.certifiedAtMs === 'number' ? data.certifiedAtMs : undefined,
        subscribers: isOwner || localSubs.has(id) ? [myCode || user.uid] : [],
        subscriberCount: Math.max(0, Number(data.subscriberCount ?? 1)),
        postCount: Math.max(0, Number(data.postCount ?? 0)),
        createdAt: Number(data.createdAtMs ?? Date.now()),
        lastPostAt: Number(data.lastPostAtMs ?? Date.now()),
      });
    }

    const posts: ChannelPost[] = [];
    for (const d of postsSnap.docs) {
      const data = d.data();
      const id = String(data.id || d.id);
      const channelId = String(data.channelId || '');
      const counts = (data.reactionCounts ?? {}) as CloudReactionCounts;
      posts.push({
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
      });
    }

    writeLocalSubscribedChannelIds(localSubs);
    return { channels, posts, subscribedIds: localSubs };
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
      return null;
    }
    // Fallback without orderBy in case composite index is still building
    try {
      const chSnap = await getDocs(
        query(collection(db, CHANNELS_COL), where('isPublic', '==', true), limit(80))
      );
      const postsSnap = await getDocs(
        query(collection(db, POSTS_COL), where('isPublic', '==', true), limit(120))
      );
      const certifiedMap = new Map<string, boolean>();
      const channels: ChannelItem[] = chSnap.docs
        .map((d) => {
          const data = d.data();
          const id = String(data.id || d.id);
          const isCertified = Boolean(data.isCertified);
          certifiedMap.set(id, isCertified);
          const ownerCode = String(data.ownerCode || '');
          const isOwner = Boolean(
            data.ownerUid === user.uid ||
              (myCode && ownerCode.toUpperCase() === myCode.trim().toUpperCase())
          );
          if (isOwner) localSubs.add(id);
          return {
            id,
            handle: String(data.handle || ''),
            name: String(data.name || ''),
            description: String(data.description || ''),
            ownerCode,
            ownerName: String(data.ownerName || ''),
            ownerUid: String(data.ownerUid || ''),
            isCertified,
            certifiedAt:
              typeof data.certifiedAtMs === 'number' ? data.certifiedAtMs : undefined,
            subscribers: isOwner || localSubs.has(id) ? [myCode || user.uid] : [],
            subscriberCount: Math.max(0, Number(data.subscriberCount ?? 1)),
            postCount: Math.max(0, Number(data.postCount ?? 0)),
            createdAt: Number(data.createdAtMs ?? Date.now()),
            lastPostAt: Number(data.lastPostAtMs ?? Date.now()),
          };
        })
        .sort((a, b) => b.lastPostAt - a.lastPostAt);

      const posts: ChannelPost[] = postsSnap.docs
        .map((d) => {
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
        })
        .sort((a, b) => b.createdAt - a.createdAt);

      writeLocalSubscribedChannelIds(localSubs);
      return { channels, posts, subscribedIds: localSubs };
    } catch (fallbackErr) {
      if (isQuotaExhaustedError(fallbackErr)) {
        markFirestoreQuotaExhausted();
        return null;
      }
      handleFirestoreError(fallbackErr, OperationType.LIST, CHANNELS_COL);
    }
  }
}

export async function createChannelInCloud(params: {
  name: string;
  handle: string;
  description: string;
  ownerCode: string;
  ownerName: string;
}): Promise<ChannelItem> {
  const user = await ensureChannelAuthUser();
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
    subscribers: [ownerCode],
    subscriberCount: 1,
    postCount: 0,
    createdAt: now,
    lastPostAt: now,
  };
}

export async function toggleChannelSubscriptionInCloud(
  channelId: string,
  currentlySubscribed: boolean
): Promise<{ subscribed: boolean; subscriberCountDelta: number }> {
  const user = await ensureChannelAuthUser();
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
      // Already subscribed on server, sync local flag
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
  certified: boolean
): Promise<void> {
  const user = await ensureChannelAuthUser();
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

export async function deleteChannelInCloud(channelId: string): Promise<void> {
  const user = await ensureChannelAuthUser();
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
}): Promise<ChannelPost> {
  const user = await ensureChannelAuthUser();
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
    // Update parent channel post counter & lastPostAtMs best-effort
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
  channelId: string
): Promise<void> {
  const user = await ensureChannelAuthUser();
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

export async function incrementChannelPostViewInCloud(postId: string): Promise<void> {
  if (isFirestoreWritePaused()) return;
  const user = await ensureChannelAuthUser();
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
  currentCounts: CloudReactionCounts | undefined
): Promise<{
  reactions: Record<string, string[]>;
  reactionCounts: CloudReactionCounts;
}> {
  const key = EMOJI_TO_REACTION_KEY[emoji];
  if (!key) {
    throw new Error('Réaction non reconnue.');
  }
  const user = await ensureChannelAuthUser();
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
    // keep optimistic local state
  }

  return {
    reactions: reactionCountsToUiMap(nextCounts, postId, myCode, localMap),
    reactionCounts: nextCounts,
  };
}
