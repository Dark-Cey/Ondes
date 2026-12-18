import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = dbInstance;
export const auth = getAuth(app);
auth.languageCode = 'fr';

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const FIRESTORE_QUOTA_PAUSE_KEY = 'ondes_firestore_quota_paused_until_v1';
let memoryQuotaPausedUntil = 0;
const quotaListeners = new Set<() => void>();

export function isQuotaExhaustedError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  if (code === 'resource-exhausted') return true;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'string'
      ? error.toLowerCase()
      : String(error).toLowerCase();
  return (
    msg.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily write units') ||
    msg.includes('free daily read units')
  );
}

function computeNextQuotaResetMs(now = Date.now()): number {
  // Les quotas journaliers gratuits Firestore se réinitialisent à minuit (heure du Pacifique, UTC-8)
  const pacificOffsetMs = -8 * 60 * 60 * 1000;
  const pacificNow = new Date(now + pacificOffsetMs);
  const nextMidnightUtcMs =
    Date.UTC(
      pacificNow.getUTCFullYear(),
      pacificNow.getUTCMonth(),
      pacificNow.getUTCDate() + 1,
      0,
      5,
      0
    ) - pacificOffsetMs;
  const minPauseMs = now + 30 * 60 * 1000;
  const maxPauseMs = now + 24 * 60 * 60 * 1000;
  return Math.min(maxPauseMs, Math.max(minPauseMs, nextMidnightUtcMs));
}

export function getFirestoreQuotaPauseUntil(): number {
  let stored = 0;
  try {
    const raw = localStorage.getItem(FIRESTORE_QUOTA_PAUSE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) stored = parsed;
    }
  } catch {
    // ignore storage restriction
  }
  return Math.max(memoryQuotaPausedUntil, stored);
}

export function isFirestoreWritePaused(): boolean {
  return Date.now() < getFirestoreQuotaPauseUntil();
}

export function markFirestoreQuotaExhausted(): number {
  const alreadyPaused = isFirestoreWritePaused();
  const nextUntil = Math.max(
    getFirestoreQuotaPauseUntil(),
    computeNextQuotaResetMs()
  );
  memoryQuotaPausedUntil = nextUntil;
  try {
    localStorage.setItem(FIRESTORE_QUOTA_PAUSE_KEY, String(nextUntil));
  } catch {
    // ignore storage restriction
  }
  if (!alreadyPaused) {
    for (const listener of quotaListeners) {
      try {
        listener();
      } catch {
        // ignore listener failure
      }
    }
  }
  return nextUntil;
}

export function subscribeFirestoreQuotaExhausted(
  listener: () => void
): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isQuotaExhaustedError(error)) {
    markFirestoreQuotaExhausted();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaExhaustedError(error)) {
      markFirestoreQuotaExhausted();
    } else if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Veuillez vérifier votre configuration Firebase.');
    }
  }
}

void testConnection();
