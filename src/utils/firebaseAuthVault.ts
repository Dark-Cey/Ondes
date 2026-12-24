import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, isFirestoreWritePaused, isQuotaExhaustedError, markFirestoreQuotaExhausted } from '../firebase';
import { ensurePublicAuthSession } from './firebaseAccount';

export interface AuthVaultPayload {
  v: 1;
  provider: 'email' | 'phone';
  identifier: string;
  authUid: string;
  ondesCode: string;
  displayName: string;
  syncKey: string;
}

const VAULT_ITERATIONS = 150000;
const VAULT_DOMAIN_PREFIX = 'ondes-auth-vault:v1:';
const VAULT_TIMEOUT_MS = 3800;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('VAULT_TIMEOUT')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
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

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function computeVaultId(provider: 'email' | 'phone', identifier: string): Promise<string> {
  const normalized =
    provider === 'email' ? identifier.trim().toLowerCase() : identifier.trim();
  const data = new TextEncoder().encode(`${VAULT_DOMAIN_PREFIX}${provider}:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveVaultKey(
  password: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function getPhoneLookupVariants(e164: string): string[] {
  const clean = e164.trim();
  const variants = new Set<string>([clean]);
  const dialCandidates = ['+242', '+243', '+241', '+237', '+225', '+221', '+229', '+228', '+223', '+226', '+224'];
  for (const dial of dialCandidates) {
    if (clean.startsWith(dial)) {
      const rest = clean.slice(dial.length);
      if (rest.startsWith('0') && rest.length >= 8) {
        variants.add(`${dial}${rest.slice(1)}`);
      } else if (!rest.startsWith('0') && rest.length >= 7 && rest.length <= 10) {
        variants.add(`${dial}0${rest}`);
      }
      break;
    }
  }
  return Array.from(variants);
}

export async function saveAuthVaultEntry(
  provider: 'email' | 'phone',
  identifier: string,
  password: string,
  account: {
    authUid: string;
    ondesCode: string;
    displayName: string;
    syncKey: string;
  },
  options?: { forceUpdate?: boolean }
): Promise<boolean> {
  if (
    typeof crypto === 'undefined' ||
    !crypto.subtle ||
    !password ||
    password.length < 6 ||
    !account.ondesCode ||
    !account.syncKey ||
    isFirestoreWritePaused()
  ) {
    return false;
  }

  try {
    return await withTimeout(
      (async () => {
        const fbUser = await ensurePublicAuthSession(undefined, {
          skipAutoRegister: true,
        });
        if (!fbUser || !/^[a-zA-Z0-9_-]{1,128}$/.test(fbUser.uid)) {
          return false;
        }

        const normalizedId =
          provider === 'email' ? identifier.trim().toLowerCase() : identifier.trim();
        const vaultId = await computeVaultId(provider, normalizedId);
        const ref = doc(db, 'auth_vault', vaultId);

        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          const existingUid = String(
            (existingSnap.data() as { uid?: unknown })?.uid ?? ''
          );
          // Only update when same Firebase session owns the vault document
          if (existingUid !== fbUser.uid || options?.forceUpdate === false) {
            return false;
          }
        }

        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const ivBytes = crypto.getRandomValues(new Uint8Array(12));
        const key = await deriveVaultKey(password, saltBytes, VAULT_ITERATIONS);

        const payload: AuthVaultPayload = {
          v: 1,
          provider,
          identifier: normalizedId,
          authUid: account.authUid,
          ondesCode: account.ondesCode.trim().toUpperCase(),
          displayName: account.displayName.trim().slice(0, 64),
          syncKey: account.syncKey.trim(),
        };

        const encoded = new TextEncoder().encode(JSON.stringify(payload));
        const cipherBuffer = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
          key,
          toArrayBuffer(encoded)
        );
        const ciphertext = bytesToBase64Url(new Uint8Array(cipherBuffer));
        const kdfSalt = bytesToBase64Url(saltBytes);
        const iv = bytesToBase64Url(ivBytes);

        if (ciphertext.length < 32 || ciphertext.length > 2048) {
          return false;
        }

        if (existingSnap.exists()) {
          await updateDoc(ref, {
            kdfSalt,
            iv,
            ciphertext,
            iterations: VAULT_ITERATIONS,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            uid: fbUser.uid,
            vaultId,
            kdfSalt,
            iv,
            ciphertext,
            iterations: VAULT_ITERATIONS,
            updatedAt: serverTimestamp(),
          });
        }
        return true;
      })(),
      VAULT_TIMEOUT_MS
    );
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
    return false;
  }
}

export type UnlockAuthVaultResult =
  | { status: 'unlocked'; payload: AuthVaultPayload }
  | { status: 'wrong_password' }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export async function tryUnlockAuthVaultEntry(
  provider: 'email' | 'phone',
  identifier: string,
  password: string
): Promise<UnlockAuthVaultResult> {
  if (typeof crypto === 'undefined' || !crypto.subtle || !password) {
    return { status: 'unavailable' };
  }

  try {
    return await withTimeout(
      (async (): Promise<UnlockAuthVaultResult> => {
        const fbUser = await ensurePublicAuthSession(undefined, {
          skipAutoRegister: true,
        });
        if (!fbUser) {
          return { status: 'unavailable' };
        }

        const candidates =
          provider === 'phone'
            ? getPhoneLookupVariants(identifier)
            : [identifier.trim().toLowerCase()];

        let foundWrongPassword = false;

        for (const candidate of candidates) {
          const vaultId = await computeVaultId(provider, candidate);
          const snap = await getDoc(doc(db, 'auth_vault', vaultId));
          if (!snap.exists()) continue;

          const data = snap.data() as {
            kdfSalt?: unknown;
            iv?: unknown;
            ciphertext?: unknown;
            iterations?: unknown;
          };

          const kdfSalt = typeof data.kdfSalt === 'string' ? data.kdfSalt : '';
          const iv = typeof data.iv === 'string' ? data.iv : '';
          const ciphertext = typeof data.ciphertext === 'string' ? data.ciphertext : '';
          const iterations =
            typeof data.iterations === 'number' &&
            data.iterations >= 100000 &&
            data.iterations <= 500000
              ? Math.floor(data.iterations)
              : VAULT_ITERATIONS;

          if (!kdfSalt || !iv || !ciphertext) continue;

          try {
            const saltBytes = base64UrlToBytes(kdfSalt);
            const ivBytes = base64UrlToBytes(iv);
            const cipherBytes = base64UrlToBytes(ciphertext);
            const key = await deriveVaultKey(password, saltBytes, iterations);
            const plainBuffer = await crypto.subtle.decrypt(
              { name: 'AES-GCM', iv: toArrayBuffer(ivBytes) },
              key,
              toArrayBuffer(cipherBytes)
            );
            const parsed = JSON.parse(
              new TextDecoder().decode(plainBuffer)
            ) as Partial<AuthVaultPayload>;

            if (
              parsed &&
              parsed.v === 1 &&
              (parsed.provider === 'email' || parsed.provider === 'phone') &&
              typeof parsed.identifier === 'string' &&
              typeof parsed.ondesCode === 'string' &&
              /^OND-[A-Z0-9-]+$/i.test(parsed.ondesCode.trim()) &&
              typeof parsed.syncKey === 'string' &&
              parsed.syncKey.trim().length >= 6
            ) {
              return {
                status: 'unlocked',
                payload: {
                  v: 1,
                  provider: parsed.provider,
                  identifier: parsed.identifier,
                  authUid:
                    typeof parsed.authUid === 'string' && parsed.authUid.trim()
                      ? parsed.authUid.trim()
                      : `ondes-${parsed.provider}-${crypto.randomUUID()}`,
                  ondesCode: parsed.ondesCode.trim().toUpperCase(),
                  displayName:
                    typeof parsed.displayName === 'string' && parsed.displayName.trim()
                      ? parsed.displayName.trim().slice(0, 64)
                      : `Ondes-${parsed.ondesCode.trim().toUpperCase().slice(4)}`,
                  syncKey: parsed.syncKey.trim(),
                },
              };
            }
          } catch {
            foundWrongPassword = true;
          }
        }

        return foundWrongPassword
          ? { status: 'wrong_password' }
          : { status: 'not_found' };
      })(),
      VAULT_TIMEOUT_MS
    );
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
    return { status: 'unavailable' };
  }
}
