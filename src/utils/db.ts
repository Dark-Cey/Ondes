import type {
  ChatMessage,
  Contact,
  DeliveryStatus,
  ShortItem,
  StatusItem,
  UserProfile,
} from '../types/messaging';

const DB_NAME = 'ondes_offline_db';
const DB_VERSION = 3;
const PROFILE_FALLBACK_KEY = 'ondes_profile_fallback_v1';

let dbPromise: Promise<IDBDatabase> | null = null;
let idbUnavailable = false;

const memStore: {
  profile: UserProfile | null;
  contacts: Map<string, Contact>;
  messages: Map<string, ChatMessage>;
  statuses: Map<string, StatusItem>;
  shorts: Map<string, ShortItem>;
  seeded: boolean;
} = {
  profile: null,
  contacts: new Map(),
  messages: new Map(),
  statuses: new Map(),
  shorts: new Map(),
  seeded: false,
};

export function safeUuid(): string {
  try {
    if (
      typeof crypto !== 'undefined' &&
      typeof crypto.randomUUID === 'function'
    ) {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  const bytes = new Uint8Array(16);
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
  } catch {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readProfileBackup(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && typeof parsed.code === 'string' && typeof parsed.id === 'string') {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeProfileBackup(profile: UserProfile): void {
  memStore.profile = profile;
  try {
    localStorage.setItem(PROFILE_FALLBACK_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function createFallbackProfile(): UserProfile {
  if (memStore.profile) return memStore.profile;
  const cached = readProfileBackup();
  if (cached) {
    memStore.profile = cached;
    return cached;
  }
  const code = generateOndesCode();
  const created: UserProfile = {
    id: safeUuid(),
    code,
    name: `Ondes-${code.slice(4)}`,
    syncKey: generateSyncKey(),
    lastInboxSync: 0,
    lastAccountSync: 0,
    nameUpdatedAt: Date.now(),
  };
  writeProfileBackup(created);
  return created;
}

function openDB(): Promise<IDBDatabase> {
  if (idbUnavailable || typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB indisponible'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      dbPromise = null;
      idbUnavailable = true;
      reject(new Error('Délai dépassé lors de l’ouverture d’IndexedDB'));
    }, 1500);

    const finishError = (err: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      dbPromise = null;
      idbUnavailable = true;
      reject(err instanceof Error ? err : new Error('Erreur IndexedDB'));
    };

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('contacts')) {
          db.createObjectStore('contacts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('messages')) {
          const store = db.createObjectStore('messages', { keyPath: 'id' });
          store.createIndex('contactId', 'contactId', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('statuses')) {
          const stStore = db.createObjectStore('statuses', { keyPath: 'id' });
          stStore.createIndex('expiresAt', 'expiresAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('shorts')) {
          db.createObjectStore('shorts', { keyPath: 'id' });
        }
      };
      req.onblocked = () => {
        finishError(new Error('Base locale bloquée par un autre onglet'));
      };
      req.onerror = () => {
        finishError(req.error ?? new Error('Échec ouverture IndexedDB'));
      };
      req.onsuccess = () => {
        if (settled) {
          try {
            req.result.close();
          } catch {
            // ignore
          }
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
    } catch (err) {
      finishError(err);
    }
  });

  return dbPromise;
}

function generateOndesCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `OND-${suffix}`;
}

export function generateSyncKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  try {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
  } catch {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function getOrCreateProfile(): Promise<UserProfile> {
  try {
    const db = await openDB();
    const profile = await new Promise<UserProfile>((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const getReq = store.get('profile');
      let resolvedValue: UserProfile | null = null;

      getReq.onsuccess = () => {
        const existing = getReq.result?.value as UserProfile | undefined;
        if (existing) {
          if (!existing.syncKey) {
            const upgraded: UserProfile = {
              ...existing,
              syncKey: generateSyncKey(),
              name:
                existing.name === 'Mon appareil'
                  ? `Ondes-${existing.code.slice(4)}`
                  : existing.name,
            };
            store.put({ key: 'profile', value: upgraded });
            resolvedValue = upgraded;
            return;
          }
          resolvedValue = existing;
          resolve(existing);
        } else {
          const cached = readProfileBackup();
          if (cached) {
            store.put({ key: 'profile', value: cached });
            resolvedValue = cached;
            return;
          }
          const code = generateOndesCode();
          const created: UserProfile = {
            id: safeUuid(),
            code,
            name: `Ondes-${code.slice(4)}`,
            syncKey: generateSyncKey(),
            lastInboxSync: 0,
            lastAccountSync: 0,
            nameUpdatedAt: Date.now(),
          };
          store.put({ key: 'profile', value: created });
          resolvedValue = created;
        }
      };
      tx.oncomplete = () => {
        if (resolvedValue) resolve(resolvedValue);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    });
    writeProfileBackup(profile);
    return profile;
  } catch {
    return createFallbackProfile();
  }
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  writeProfileBackup(profile);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key: 'profile', value: profile });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // fallback déjà sauvegardé dans memStore/localStorage
  }
}

export async function getAllContacts(): Promise<Contact[]> {
  try {
    const db = await openDB();
    return await new Promise<Contact[]>((resolve, reject) => {
      const tx = db.transaction('contacts', 'readonly');
      const req = tx.objectStore('contacts').getAll();
      req.onsuccess = () => {
        const list = (req.result as Contact[]) ?? [];
        list.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = Array.from(memStore.contacts.values());
    list.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    return list;
  }
}

export async function saveContact(contact: Contact): Promise<void> {
  memStore.contacts.set(contact.id, contact);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('contacts', 'readwrite');
      tx.objectStore('contacts').put(contact);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function deleteContactAndMessages(contactId: string): Promise<void> {
  memStore.contacts.delete(contactId);
  for (const [id, msg] of memStore.messages.entries()) {
    if (msg.contactId === contactId) memStore.messages.delete(id);
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['contacts', 'messages'], 'readwrite');
      tx.objectStore('contacts').delete(contactId);
      const msgStore = tx.objectStore('messages');
      const index = msgStore.index('contactId');
      const cursorReq = index.openCursor(IDBKeyRange.only(contactId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function getAllMessages(): Promise<ChatMessage[]> {
  try {
    const db = await openDB();
    return await new Promise<ChatMessage[]>((resolve, reject) => {
      const tx = db.transaction('messages', 'readonly');
      const req = tx.objectStore('messages').getAll();
      req.onsuccess = () => {
        const list = (req.result as ChatMessage[]) ?? [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = Array.from(memStore.messages.values());
    list.sort((a, b) => a.createdAt - b.createdAt);
    return list;
  }
}

export async function saveMessage(msg: ChatMessage): Promise<void> {
  memStore.messages.set(msg.id, msg);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      tx.objectStore('messages').put(msg);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function updateMessageStatus(
  id: string,
  status: DeliveryStatus
): Promise<void> {
  const memMsg = memStore.messages.get(id);
  if (memMsg) {
    memStore.messages.set(id, { ...memMsg, status });
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      const store = tx.objectStore('messages');
      const req = store.get(id);
      req.onsuccess = () => {
        const existing = req.result as ChatMessage | undefined;
        if (existing) {
          existing.status = status;
          store.put(existing);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function deleteMessageById(id: string): Promise<void> {
  memStore.messages.delete(id);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      tx.objectStore('messages').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function clearConversationMessages(contactId: string): Promise<void> {
  for (const [id, msg] of memStore.messages.entries()) {
    if (msg.contactId === contactId) memStore.messages.delete(id);
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('messages', 'readwrite');
      const store = tx.objectStore('messages');
      const index = store.index('contactId');
      const cursorReq = index.openCursor(IDBKeyRange.only(contactId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function getActiveStatuses(): Promise<StatusItem[]> {
  const now = Date.now();
  try {
    const db = await openDB();
    return await new Promise<StatusItem[]>((resolve, reject) => {
      const tx = db.transaction('statuses', 'readwrite');
      const store = tx.objectStore('statuses');
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as StatusItem[]) ?? [];
        const active: StatusItem[] = [];
        for (const item of list) {
          if (item.expiresAt <= now) {
            store.delete(item.id);
          } else {
            active.push(item);
          }
        }
        active.sort((a, b) => b.createdAt - a.createdAt);
        resolve(active);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const active: StatusItem[] = [];
    for (const [id, item] of memStore.statuses.entries()) {
      if (item.expiresAt <= now) {
        memStore.statuses.delete(id);
      } else {
        active.push(item);
      }
    }
    active.sort((a, b) => b.createdAt - a.createdAt);
    return active;
  }
}

export async function saveStatus(status: StatusItem): Promise<void> {
  memStore.statuses.set(status.id, status);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('statuses', 'readwrite');
      tx.objectStore('statuses').put(status);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function deleteStatus(id: string): Promise<void> {
  memStore.statuses.delete(id);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('statuses', 'readwrite');
      tx.objectStore('statuses').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function getAllShorts(): Promise<ShortItem[]> {
  try {
    const db = await openDB();
    return await new Promise<ShortItem[]>((resolve, reject) => {
      const tx = db.transaction('shorts', 'readonly');
      const req = tx.objectStore('shorts').getAll();
      req.onsuccess = () => {
        const list = (req.result as ShortItem[]) ?? [];
        list.sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const list = Array.from(memStore.shorts.values());
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }
}

export async function saveShort(item: ShortItem): Promise<void> {
  memStore.shorts.set(item.id, item);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('shorts', 'readwrite');
      tx.objectStore('shorts').put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function deleteShort(id: string): Promise<void> {
  memStore.shorts.delete(id);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('shorts', 'readwrite');
      tx.objectStore('shorts').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function mergeSyncedAccountState(data: {
  contacts: Contact[];
  messages: ChatMessage[];
  statuses: StatusItem[];
  authoritativeContacts?: boolean;
}): Promise<void> {
  const now = Date.now();
  const [localContacts, localMessages, localStatuses] = await Promise.all([
    getAllContacts(),
    getAllMessages(),
    getActiveStatuses(),
  ]);

  const statusRank: Record<ChatMessage['status'], number> = {
    pending: 0,
    sent_qr: 1,
    delivered_p2p: 2,
    synced: 3,
    delivered_receipt: 4,
  };

  const mergeReactionsMap = (
    a?: Record<string, string[]>,
    b?: Record<string, string[]>
  ): Record<string, string[]> | undefined => {
    if (!a && !b) return undefined;
    const merged: Record<string, string[]> = {};
    for (const src of [a, b]) {
      if (!src) continue;
      for (const [emoji, codes] of Object.entries(src)) {
        if (!Array.isArray(codes)) continue;
        const set = new Set(merged[emoji] ?? []);
        for (const c of codes) {
          if (typeof c === 'string' && c.trim().startsWith('OND-')) {
            set.add(c.trim().toUpperCase());
          }
        }
        if (set.size > 0) {
          merged[emoji] = Array.from(set);
        }
      }
    }
    return Object.keys(merged).length > 0 ? merged : undefined;
  };

  const contactByCode = new Map<string, Contact>();
  for (const c of localContacts) {
    contactByCode.set(c.code.toUpperCase(), c);
  }
  for (const remote of data.contacts) {
    if (!remote?.code) continue;
    const code = remote.code.toUpperCase();
    const existing = contactByCode.get(code);
    if (!existing) {
      contactByCode.set(code, { ...remote, code });
    } else {
      const mergedMembers =
        Array.isArray(remote.members) &&
        remote.members.length >= (existing.members?.length ?? 0)
          ? remote.members
          : existing.members;
      const resolvedPinned =
        remote.pinnedMessageId === ''
          ? undefined
          : remote.pinnedMessageId ?? existing.pinnedMessageId;
      contactByCode.set(code, {
        ...existing,
        name: remote.name || existing.name,
        note: remote.note ?? existing.note,
        themeTone: remote.themeTone ?? existing.themeTone,
        wallpaperData: existing.wallpaperData,
        avatarData: remote.avatarData ?? existing.avatarData,
        pinnedMessageId: resolvedPinned,
        passphrase: existing.passphrase || remote.passphrase,
        isGroup: Boolean(existing.isGroup || remote.isGroup),
        groupCode: remote.groupCode ?? existing.groupCode,
        createdByCode: remote.createdByCode ?? existing.createdByCode,
        members: mergedMembers,
        isPremium: data.authoritativeContacts
          ? Boolean(remote.isPremium ?? existing.isPremium)
          : Boolean(existing.isPremium || remote.isPremium),
        lastMessageAt: Math.max(existing.lastMessageAt, remote.lastMessageAt || 0),
      });
    }
  }

  const messageById = new Map<string, ChatMessage>();
  for (const m of localMessages) {
    messageById.set(m.id, m);
  }
  for (const remote of data.messages) {
    if (!remote?.id) continue;
    const existing = messageById.get(remote.id);
    const isGroupMsg = Boolean(
      remote.groupCode || remote.recipientCode?.toUpperCase().startsWith('GRP-')
    );
    const peerCode = (
      isGroupMsg
        ? remote.groupCode || remote.recipientCode
        : remote.direction === 'outgoing'
        ? remote.recipientCode
        : remote.senderCode
    ).toUpperCase();
    let matchedContact = contactByCode.get(peerCode);
    if (!matchedContact) {
      matchedContact = {
        id: isGroupMsg
          ? `group-${peerCode.toLowerCase()}`
          : `contact-${peerCode.toLowerCase()}`,
        code: peerCode,
        name: isGroupMsg
          ? remote.groupName || peerCode
          : remote.direction === 'incoming'
          ? remote.senderName || peerCode
          : peerCode,
        isGroup: isGroupMsg,
        groupCode: isGroupMsg ? remote.groupCode || peerCode : undefined,
        members: remote.groupMembers,
        lastMessageAt: remote.createdAt,
        unreadCount: 0,
      };
      contactByCode.set(peerCode, matchedContact);
    } else if ((remote.createdAt || 0) > (matchedContact.lastMessageAt || 0)) {
      matchedContact = {
        ...matchedContact,
        lastMessageAt: remote.createdAt,
      };
      contactByCode.set(peerCode, matchedContact);
    }

    if (!existing) {
      messageById.set(remote.id, {
        ...remote,
        contactId: matchedContact.id,
      });
    } else {
      const nextDeleted = Boolean(
        existing.deletedForEveryone || remote.deletedForEveryone
      );
      if (nextDeleted) {
        const preservedText =
          existing.deletedOriginalText ??
          remote.deletedOriginalText ??
          (!existing.deletedForEveryone && existing.text
            ? existing.text
            : !remote.deletedForEveryone && remote.text
            ? remote.text
            : undefined);
        const preservedPoll =
          existing.deletedOriginalPoll ??
          remote.deletedOriginalPoll ??
          (!existing.deletedForEveryone ? existing.poll : undefined) ??
          (!remote.deletedForEveryone ? remote.poll : undefined);
        const preservedAttType =
          existing.deletedOriginalAttachmentType ??
          remote.deletedOriginalAttachmentType ??
          (!existing.deletedForEveryone ? existing.attachmentType : undefined) ??
          (!remote.deletedForEveryone ? remote.attachmentType : undefined);
        const preservedAttData =
          existing.deletedOriginalAttachmentData ??
          remote.deletedOriginalAttachmentData ??
          (!existing.deletedForEveryone ? existing.attachmentData : undefined) ??
          (!remote.deletedForEveryone ? remote.attachmentData : undefined);
        const preservedAttName =
          existing.deletedOriginalAttachmentName ??
          remote.deletedOriginalAttachmentName ??
          (!existing.deletedForEveryone ? existing.attachmentName : undefined) ??
          (!remote.deletedForEveryone ? remote.attachmentName : undefined);
        const preservedAttMime =
          existing.deletedOriginalAttachmentMime ??
          remote.deletedOriginalAttachmentMime ??
          (!existing.deletedForEveryone ? existing.attachmentMime : undefined) ??
          (!remote.deletedForEveryone ? remote.attachmentMime : undefined);
        const preservedAttSize =
          existing.deletedOriginalAttachmentSize ??
          remote.deletedOriginalAttachmentSize ??
          (!existing.deletedForEveryone ? existing.attachmentSize : undefined) ??
          (!remote.deletedForEveryone ? remote.attachmentSize : undefined);
        const preservedCipher =
          existing.deletedOriginalLockedCipher ??
          remote.deletedOriginalLockedCipher ??
          (!existing.deletedForEveryone ? existing.lockedCipher : undefined) ??
          (!remote.deletedForEveryone ? remote.lockedCipher : undefined);

        messageById.set(remote.id, {
          ...existing,
          contactId: matchedContact.id,
          text: '',
          deletedForEveryone: true,
          poll: undefined,
          attachmentType: undefined,
          attachmentData: undefined,
          attachmentName: undefined,
          attachmentMime: undefined,
          attachmentSize: undefined,
          reactions: undefined,
          lockedCipher: undefined,
          deletedOriginalText: preservedText,
          deletedOriginalPoll: preservedPoll,
          deletedOriginalAttachmentType: preservedAttType,
          deletedOriginalAttachmentData: preservedAttData,
          deletedOriginalAttachmentName: preservedAttName,
          deletedOriginalAttachmentMime: preservedAttMime,
          deletedOriginalAttachmentSize: preservedAttSize,
          deletedOriginalLockedCipher: preservedCipher,
        });
      } else {
        const nextStatus =
          (statusRank[remote.status] ?? 0) > (statusRank[existing.status] ?? 0)
            ? remote.status
            : existing.status;
        const nextReactions = mergeReactionsMap(existing.reactions, remote.reactions);
        const remoteEdited = remote.editedAt ?? 0;
        const localEdited = existing.editedAt ?? 0;
        const useRemoteEdit =
          remoteEdited > localEdited ||
          (remoteEdited === localEdited &&
            (remote.text?.length ?? 0) > (existing.text?.length ?? 0));

        let mergedPoll = existing.poll ?? remote.poll;
        if (existing.poll && remote.poll) {
          const seenSingle = new Set<string>();
          mergedPoll = {
            ...existing.poll,
            options: existing.poll.options.map((opt) => {
              const rOpt = remote.poll?.options.find((o) => o.id === opt.id);
              const union = Array.from(
                new Set([
                  ...(opt.votes ?? []).map((c) => c.toUpperCase()),
                  ...(rOpt?.votes ?? []).map((c) => c.toUpperCase()),
                ])
              ).filter((c) => c.startsWith('OND-'));
              const finalVotes = existing.poll?.allowMultiple
                ? union
                : union.filter((c) => {
                    if (seenSingle.has(c)) return false;
                    seenSingle.add(c);
                    return true;
                  });
              return { ...opt, votes: finalVotes };
            }),
          };
        }

        messageById.set(remote.id, {
          ...existing,
          contactId: matchedContact.id,
          text: useRemoteEdit ? remote.text : existing.text,
          editedAt: useRemoteEdit ? remote.editedAt : existing.editedAt,
          encrypted: useRemoteEdit ? remote.encrypted : existing.encrypted,
          status: nextStatus,
          reactions: nextReactions,
          poll: mergedPoll,
          replyTo: existing.replyTo ?? remote.replyTo,
          lockedCipher: useRemoteEdit
            ? remote.lockedCipher ?? existing.lockedCipher
            : existing.lockedCipher ?? remote.lockedCipher,
          attachmentType: existing.attachmentType ?? remote.attachmentType,
          attachmentData: existing.attachmentData ?? remote.attachmentData,
          attachmentName: existing.attachmentName ?? remote.attachmentName,
          attachmentMime: existing.attachmentMime ?? remote.attachmentMime,
          attachmentSize: existing.attachmentSize ?? remote.attachmentSize,
          senderPremium: Boolean(existing.senderPremium || remote.senderPremium),
        });
      }
    }
  }

  const statusById = new Map<string, StatusItem>();
  for (const s of localStatuses) {
    if (s.expiresAt > now) {
      statusById.set(s.id, {
        ...s,
        authorCode: s.authorCode.toUpperCase(),
      });
    }
  }
  for (const s of data.statuses) {
    if (s.expiresAt > now) {
      const normalizedRemote: StatusItem = {
        ...s,
        authorCode: s.authorCode.toUpperCase(),
      };
      const existing = statusById.get(s.id);
      if (!existing) {
        statusById.set(s.id, normalizedRemote);
      } else {
        const mergedLikes = Array.from(
          new Set([
            ...(existing.likes ?? []).map((c) => c.toUpperCase()),
            ...(normalizedRemote.likes ?? []).map((c) => c.toUpperCase()),
          ])
        );
        const viewByCode = new Map<
          string,
          { code: string; name: string; viewedAt: number }
        >();
        for (const v of [...(existing.views ?? []), ...(normalizedRemote.views ?? [])]) {
          if (!v?.code) continue;
          const vCode = v.code.toUpperCase();
          const prevView = viewByCode.get(vCode);
          if (!prevView || v.viewedAt >= prevView.viewedAt) {
            viewByCode.set(vCode, {
              code: vCode,
              name: v.name || prevView?.name || vCode,
              viewedAt: Number(v.viewedAt || Date.now()),
            });
          }
        }
        const mergedViews = Array.from(viewByCode.values()).sort(
          (a, b) => b.viewedAt - a.viewedAt
        );
        statusById.set(s.id, {
          ...existing,
          authorName: normalizedRemote.authorName || existing.authorName,
          authorPremium: Boolean(
            normalizedRemote.authorPremium ?? existing.authorPremium
          ),
          syncStatus:
            normalizedRemote.syncStatus === 'synced' || existing.syncStatus === 'synced'
              ? 'synced'
              : existing.syncStatus,
          likes: mergedLikes.length > 0 ? mergedLikes : existing.likes,
          views: mergedViews.length > 0 ? mergedViews : existing.views,
        });
      }
    }
  }

  for (const c of contactByCode.values()) memStore.contacts.set(c.id, c);
  for (const m of messageById.values()) memStore.messages.set(m.id, m);
  for (const s of statusById.values()) memStore.statuses.set(s.id, s);

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['contacts', 'messages', 'statuses'], 'readwrite');
      const cStore = tx.objectStore('contacts');
      const mStore = tx.objectStore('messages');
      const sStore = tx.objectStore('statuses');

      for (const c of contactByCode.values()) cStore.put(c);
      for (const m of messageById.values()) mStore.put(m);
      for (const s of statusById.values()) sStore.put(s);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
}

export async function reconcileServerStatuses(
  remoteStatuses: StatusItem[],
  queriedAuthorCodes: string[]
): Promise<boolean> {
  const now = Date.now();
  const localStatuses = await getActiveStatuses();
  const remoteById = new Map<string, StatusItem>();
  for (const s of remoteStatuses) {
    if (s.expiresAt > now) {
      remoteById.set(s.id, {
        ...s,
        authorCode: s.authorCode.toUpperCase(),
        syncStatus: 'synced',
        likes: Array.isArray(s.likes)
          ? Array.from(new Set(s.likes.map((c) => c.toUpperCase())))
          : undefined,
      });
    }
  }

  const queriedSet = new Set(
    queriedAuthorCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)
  );
  let changed = false;
  const toPut: StatusItem[] = [];
  const toDelete: string[] = [];

  for (const local of localStatuses) {
    const localCode = local.authorCode.toUpperCase();
    const remote = remoteById.get(local.id);
    if (!remote) {
      if (local.syncStatus === 'synced' && queriedSet.has(localCode)) {
        toDelete.push(local.id);
        changed = true;
      }
      continue;
    }

    const localLikesKey = (local.likes ?? []).map((c) => c.toUpperCase()).sort().join(',');
    const remoteLikesKey = (remote.likes ?? []).map((c) => c.toUpperCase()).sort().join(',');
    const localViewsLen = local.views?.length ?? 0;
    const remoteViewsLen = remote.views?.length ?? 0;
    if (
      local.syncStatus !== 'synced' ||
      local.authorName !== remote.authorName ||
      Boolean(local.authorPremium) !== Boolean(remote.authorPremium) ||
      localLikesKey !== remoteLikesKey ||
      remoteViewsLen > localViewsLen
    ) {
      toPut.push({
        ...local,
        ...remote,
        authorCode: localCode,
        syncStatus: 'synced',
        mediaType: remote.mediaType ?? local.mediaType,
        mediaData: remote.mediaData ?? local.mediaData,
        mediaMime: remote.mediaMime ?? local.mediaMime,
        views:
          remote.views && remote.views.length >= localViewsLen
            ? remote.views
            : local.views,
      });
      changed = true;
    }
    remoteById.delete(local.id);
  }

  for (const missingRemote of remoteById.values()) {
    toPut.push(missingRemote);
    changed = true;
  }

  if (!changed) return false;

  for (const id of toDelete) memStore.statuses.delete(id);
  for (const item of toPut) memStore.statuses.set(item.id, item);

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('statuses', 'readwrite');
      const store = tx.objectStore('statuses');
      for (const id of toDelete) store.delete(id);
      for (const item of toPut) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // conservé en mémoire
  }
  return true;
}

export async function seedStarterGuideIfEmpty(profile: UserProfile): Promise<void> {
  if (memStore.seeded) return;

  try {
    const db = await openDB();
    const alreadySeeded = await new Promise<boolean>((resolve) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get('seeded_v1');
      req.onsuccess = () => resolve(Boolean(req.result?.value));
      req.onerror = () => resolve(false);
    });

    if (alreadySeeded) {
      memStore.seeded = true;
      return;
    }
  } catch {
    // continue avec vérification en mémoire
  }

  const existingContacts = await getAllContacts();
  if (existingContacts.length > 0) {
    memStore.seeded = true;
    try {
      const db = await openDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ key: 'seeded_v1', value: true });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // ignore
    }
    return;
  }

  const now = Date.now();
  const guideContact: Contact = {
    id: 'contact-guide-ondes',
    code: 'OND-GUIDE',
    name: 'Carnet Ondes',
    note: 'Référence rapide des modes hors ligne',
    lastMessageAt: now,
    unreadCount: 0,
  };

  const sampleContact: Contact = {
    id: 'contact-camille-local',
    code: 'OND-7C2E',
    name: 'Camille Laurent',
    note: 'Contact de démonstration · Chiffrement optionnel',
    lastMessageAt: now - 1000 * 60 * 12,
    unreadCount: 0,
  };

  await saveContact(guideContact);
  await saveContact(sampleContact);

  const starterMessages: ChatMessage[] = [
    {
      id: 'seed-msg-1',
      contactId: guideContact.id,
      direction: 'incoming',
      senderCode: 'OND-GUIDE',
      senderName: 'Carnet Ondes',
      recipientCode: profile.code,
      text: 'Bienvenue sur Ondes. Même sans internet ni réseau mobile, vous disposez de trois moyens réels pour envoyer des messages :',
      createdAt: now - 1000 * 60 * 5,
      transport: 'local',
      status: 'synced',
      encrypted: false,
    },
    {
      id: 'seed-msg-2',
      contactId: guideContact.id,
      direction: 'incoming',
      senderCode: 'OND-GUIDE',
      senderName: 'Carnet Ondes',
      recipientCode: profile.code,
      text: '1. Capsule QR optique : cliquez sur « En QR » pour transformer un message en QR code scannable par l’appareil d’à côté, sans aucun réseau.\n2. P2P local WebRTC : reliez deux appareils sur le même Wi-Fi ou partage de connexion via « P2P » pour discuter en direct sans serveur.\n3. File d’attente différée : envoyez un message, audio ou fichier hors ligne ; tout reste stocké ici et se synchronise automatiquement dès qu’un accès réseau revient.',
      createdAt: now - 1000 * 60 * 2,
      transport: 'local',
      status: 'synced',
      encrypted: false,
    },
    {
      id: 'seed-msg-3',
      contactId: sampleContact.id,
      direction: 'incoming',
      senderCode: 'OND-7C2E',
      senderName: 'Camille Laurent',
      recipientCode: profile.code,
      text: 'Prêt pour les tests hors ligne. Tu peux activer le mode avion ou « Simuler hors ligne » pour tester la file d’attente, ou cliquer sur « En QR ».',
      createdAt: now - 1000 * 60 * 12,
      transport: 'qr',
      status: 'sent_qr',
      encrypted: false,
    },
  ];

  for (const m of starterMessages) {
    await saveMessage(m);
  }

  memStore.seeded = true;
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key: 'seeded_v1', value: true });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
