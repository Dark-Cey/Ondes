import type {
  AccountSyncCapsulePayload,
  ContactCardPayload,
  MessageCapsulePayload,
  P2PSignalPayload,
  ShortCapsulePayload,
  StatusCapsulePayload,
} from '../types/messaging';

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeBase64Url(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeMessageCapsule(payload: MessageCapsulePayload): string {
  return `ONDES1:${encodeBase64Url(JSON.stringify(payload))}`;
}

export function encodeContactCapsule(payload: ContactCardPayload): string {
  return `ONDESC1:${encodeBase64Url(JSON.stringify(payload))}`;
}

export function encodeStatusCapsule(payload: StatusCapsulePayload): string {
  return `ONDESST1:${encodeBase64Url(JSON.stringify(payload))}`;
}

export function encodeAccountSyncCapsule(
  payload: AccountSyncCapsulePayload
): string {
  return `ONDESYNC1:${encodeBase64Url(JSON.stringify(payload))}`;
}

export function encodeShortCapsule(payload: ShortCapsulePayload): string {
  return `ONDESH1:${encodeBase64Url(JSON.stringify(payload))}`;
}

export function encodeP2PSignal(payload: P2PSignalPayload): string {
  const prefix = payload.kind === 'offer' ? 'ONDESP1:' : 'ONDESA1:';
  return `${prefix}${encodeBase64Url(JSON.stringify(payload))}`;
}

export type DecodedCapsule =
  | { type: 'message'; data: MessageCapsulePayload }
  | { type: 'contact'; data: ContactCardPayload }
  | { type: 'status'; data: StatusCapsulePayload }
  | { type: 'account_sync'; data: AccountSyncCapsulePayload }
  | { type: 'short'; data: ShortCapsulePayload }
  | { type: 'p2p'; data: P2PSignalPayload };

export function decodeCapsule(raw: string): DecodedCapsule {
  const trimmed = raw.trim();
  if (trimmed.startsWith('ONDES1:')) {
    const data = JSON.parse(decodeBase64Url(trimmed.slice(7))) as MessageCapsulePayload;
    if (data.kind !== 'msg' || !data.senderCode || !data.id) {
      throw new Error('Capsule message invalide.');
    }
    return { type: 'message', data };
  }
  if (trimmed.startsWith('ONDESC1:')) {
    const data = JSON.parse(decodeBase64Url(trimmed.slice(8))) as ContactCardPayload;
    if (data.kind !== 'contact' || !data.code || !data.name) {
      throw new Error('Carte contact invalide.');
    }
    return { type: 'contact', data };
  }
  if (trimmed.startsWith('ONDESST1:')) {
    const data = JSON.parse(decodeBase64Url(trimmed.slice(9))) as StatusCapsulePayload;
    if (data.kind !== 'status' || !data.id || !data.authorCode) {
      throw new Error('Statut QR invalide.');
    }
    return { type: 'status', data };
  }
  if (trimmed.startsWith('ONDESYNC1:')) {
    const data = JSON.parse(
      decodeBase64Url(trimmed.slice(10))
    ) as AccountSyncCapsulePayload;
    if (data.kind !== 'account_sync' || !data.code || !data.syncKey) {
      throw new Error('Code de liaison multi-appareil invalide.');
    }
    return { type: 'account_sync', data };
  }
  if (trimmed.startsWith('ONDESH1:')) {
    const data = JSON.parse(decodeBase64Url(trimmed.slice(8))) as ShortCapsulePayload;
    if (data.kind !== 'short' || !data.videoId || !data.tiktokUrl) {
      throw new Error('Capsule Short TikTok invalide.');
    }
    return { type: 'short', data };
  }
  if (trimmed.startsWith('ONDESP1:') || trimmed.startsWith('ONDESA1:')) {
    const data = JSON.parse(decodeBase64Url(trimmed.slice(8))) as P2PSignalPayload;
    if ((data.kind !== 'offer' && data.kind !== 'answer') || !data.sdp) {
      throw new Error('Signal P2P invalide.');
    }
    return { type: 'p2p', data };
  }
  throw new Error('Code non reconnu. Utilisez un QR ou code commençant par ONDES.');
}
