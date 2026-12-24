import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  isFirestoreWritePaused,
  isQuotaExhaustedError,
  markFirestoreQuotaExhausted,
} from '../firebase';
import type { FriendInvitation } from '../types/messaging';
import { ensurePublicAuthSession } from './firebaseAccount';

const VALID_INV_ID = /^inv-[a-zA-Z0-9_-]{6,92}$/;
const VALID_OND_CODE = /^OND-[A-Z0-9-]+$/;

function parseDocToInvitation(
  id: string,
  data: Record<string, unknown>
): FriendInvitation | null {
  const fromCode =
    typeof data.fromCode === 'string' ? data.fromCode.trim().toUpperCase() : '';
  const toCode =
    typeof data.toCode === 'string' ? data.toCode.trim().toUpperCase() : '';
  const fromName =
    typeof data.fromName === 'string' ? data.fromName.trim().slice(0, 64) : '';
  const toName =
    typeof data.toName === 'string' ? data.toName.trim().slice(0, 64) : '';
  const status = data.status;

  if (
    !VALID_INV_ID.test(id) ||
    !VALID_OND_CODE.test(fromCode) ||
    !VALID_OND_CODE.test(toCode) ||
    fromCode === toCode ||
    !fromName ||
    !toName ||
    status !== 'pending'
  ) {
    return null;
  }

  const createdAtMs =
    typeof data.createdAtMs === 'number' && Number.isFinite(data.createdAtMs)
      ? Math.max(0, Math.floor(data.createdAtMs))
      : Date.now();
  const updatedAtMs =
    typeof data.updatedAtMs === 'number' && Number.isFinite(data.updatedAtMs)
      ? Math.max(createdAtMs, Math.floor(data.updatedAtMs))
      : createdAtMs;
  const note =
    typeof data.note === 'string' && data.note.trim()
      ? data.note.trim().slice(0, 160)
      : undefined;

  return {
    id,
    fromCode,
    fromName,
    fromPremium: Boolean(data.fromPremium),
    toCode,
    toName,
    toPremium: Boolean(data.toPremium),
    ...(note ? { note } : {}),
    status: 'pending',
    createdAt: createdAtMs,
    updatedAt: updatedAtMs,
  };
}

export async function saveFriendInvitationToCloud(
  invitation: FriendInvitation
): Promise<boolean> {
  if (
    !invitation?.id ||
    !VALID_INV_ID.test(invitation.id) ||
    !VALID_OND_CODE.test(invitation.fromCode) ||
    !VALID_OND_CODE.test(invitation.toCode) ||
    invitation.fromCode === invitation.toCode ||
    isFirestoreWritePaused()
  ) {
    return false;
  }

  try {
    const fbUser = await ensurePublicAuthSession(undefined, {
      skipAutoRegister: true,
    });
    if (!fbUser || !/^[a-zA-Z0-9_-]{1,128}$/.test(fbUser.uid)) {
      return false;
    }

    const ref = doc(db, 'friend_invitations', invitation.id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return true;
    }

    const createdAtMs = Math.max(0, Math.floor(invitation.createdAt || Date.now()));
    const updatedAtMs = Math.max(
      createdAtMs,
      Math.floor(invitation.updatedAt || createdAtMs)
    );
    const cleanNote =
      typeof invitation.note === 'string' && invitation.note.trim()
        ? invitation.note.trim().slice(0, 160)
        : '';

    await setDoc(ref, {
      id: invitation.id,
      fromUid: fbUser.uid,
      fromCode: invitation.fromCode.trim().toUpperCase(),
      fromName: (invitation.fromName || invitation.fromCode).trim().slice(0, 64),
      fromPremium: Boolean(invitation.fromPremium),
      toCode: invitation.toCode.trim().toUpperCase(),
      toName: (invitation.toName || invitation.toCode).trim().slice(0, 64),
      toPremium: Boolean(invitation.toPremium),
      ...(cleanNote ? { note: cleanNote } : {}),
      status: 'pending',
      createdAtMs,
      updatedAtMs,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
    return false;
  }
}

export async function fetchFriendInvitationsFromCloud(
  myCode: string
): Promise<{ incoming: FriendInvitation[]; outgoing: FriendInvitation[] }> {
  const upperCode = myCode.trim().toUpperCase();
  if (!VALID_OND_CODE.test(upperCode)) {
    return { incoming: [], outgoing: [] };
  }

  try {
    const fbUser = await ensurePublicAuthSession(undefined, {
      skipAutoRegister: true,
    });
    if (!fbUser) {
      return { incoming: [], outgoing: [] };
    }

    const col = collection(db, 'friend_invitations');
    const [inSnap, outSnap] = await Promise.all([
      getDocs(
        query(
          col,
          where('toCode', '==', upperCode),
          where('status', '==', 'pending'),
          limit(50)
        )
      ),
      getDocs(
        query(
          col,
          where('fromCode', '==', upperCode),
          where('status', '==', 'pending'),
          limit(50)
        )
      ),
    ]);

    const incoming: FriendInvitation[] = [];
    inSnap.forEach((docSnap) => {
      const parsed = parseDocToInvitation(
        docSnap.id,
        docSnap.data() as Record<string, unknown>
      );
      if (parsed) incoming.push(parsed);
    });

    const outgoing: FriendInvitation[] = [];
    outSnap.forEach((docSnap) => {
      const parsed = parseDocToInvitation(
        docSnap.id,
        docSnap.data() as Record<string, unknown>
      );
      if (parsed) outgoing.push(parsed);
    });

    incoming.sort((a, b) => b.createdAt - a.createdAt);
    outgoing.sort((a, b) => b.createdAt - a.createdAt);
    return { incoming, outgoing };
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
    return { incoming: [], outgoing: [] };
  }
}

export async function updateFriendInvitationStatusInCloud(
  invitationId: string,
  nextStatus: 'accepted' | 'rejected' | 'cancelled'
): Promise<boolean> {
  if (!VALID_INV_ID.test(invitationId) || isFirestoreWritePaused()) {
    return false;
  }

  try {
    const fbUser = await ensurePublicAuthSession(undefined, {
      skipAutoRegister: true,
    });
    if (!fbUser) return false;

    const ref = doc(db, 'friend_invitations', invitationId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;

    const data = snap.data() as { status?: unknown; createdAtMs?: unknown };
    if (data.status !== 'pending') return true;

    const createdAtMs =
      typeof data.createdAtMs === 'number' && Number.isFinite(data.createdAtMs)
        ? Math.max(0, Math.floor(data.createdAtMs))
        : 0;
    const nowMs = Math.max(createdAtMs, Date.now());

    await updateDoc(ref, {
      status: nextStatus,
      updatedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
    return false;
  }
}

export async function markPairInvitationsAcceptedInCloud(
  codeA: string,
  codeB: string
): Promise<void> {
  const a = codeA.trim().toUpperCase();
  const b = codeB.trim().toUpperCase();
  if (!VALID_OND_CODE.test(a) || !VALID_OND_CODE.test(b) || a === b) return;
  if (isFirestoreWritePaused()) return;

  try {
    const fbUser = await ensurePublicAuthSession(undefined, {
      skipAutoRegister: true,
    });
    if (!fbUser) return;

    const col = collection(db, 'friend_invitations');
    const [snap1, snap2] = await Promise.all([
      getDocs(
        query(
          col,
          where('fromCode', '==', a),
          where('toCode', '==', b),
          where('status', '==', 'pending'),
          limit(10)
        )
      ),
      getDocs(
        query(
          col,
          where('fromCode', '==', b),
          where('toCode', '==', a),
          where('status', '==', 'pending'),
          limit(10)
        )
      ),
    ]);

    const ids = new Set<string>();
    snap1.forEach((d) => ids.add(d.id));
    snap2.forEach((d) => ids.add(d.id));

    await Promise.all(
      Array.from(ids).map((id) => updateFriendInvitationStatusInCloud(id, 'accepted'))
    );
  } catch (err) {
    if (isQuotaExhaustedError(err)) {
      markFirestoreQuotaExhausted();
    }
  }
}
