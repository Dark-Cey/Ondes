import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import compression from 'compression';
import crypto from 'crypto';
import dns from 'dns';
import express from 'express';
import fs from 'fs';
import http from 'http';
import nodemailer from 'nodemailer';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import * as webpush from 'web-push';
import { WebSocketServer, type WebSocket } from 'ws';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_BOOT_ID = crypto.randomBytes(6).toString('hex');

type AttachmentType = 'image' | 'audio' | 'video' | 'file';

interface RelayMessage {
  id: string;
  senderCode: string;
  senderName: string;
  senderPremium?: boolean;
  recipientCode: string;
  text: string;
  createdAt: number;
  serverReceivedAt?: number;
  encrypted: boolean;
  iv?: string;
  salt?: string;
  attachmentType?: AttachmentType;
  attachmentData?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  replyTo?: { id: string; senderName: string; preview: string };
  isSecret?: boolean;
  forwarded?: boolean;
  selfDestructSec?: number;
  voiceEffect?: 'normal' | 'deep' | 'high' | 'radio' | 'echo';
  reactionEvent?: { targetMessageId: string; emoji: string };
  pinEvent?: { targetMessageId: string | null };
  poll?: {
    question: string;
    options: Array<{ id: string; label: string; votes: string[] }>;
    allowMultiple?: boolean;
  };
  pollVoteEvent?: { targetMessageId: string; optionId: string };
  editEvent?: {
    targetMessageId: string;
    newText: string;
    editedAt: number;
    encrypted?: boolean;
    ciphertext?: string;
    iv?: string;
    salt?: string;
  };
  deleteEvent?: { targetMessageId: string; deletedAt?: number };
  editedAt?: number;
  deletedForEveryone?: boolean;
  expiresAt?: number;
  deletedOriginalText?: string;
  deletedOriginalPoll?: {
    question: string;
    options: Array<{ id: string; label: string; votes: string[] }>;
    allowMultiple?: boolean;
  };
  deletedOriginalAttachmentType?: AttachmentType;
  deletedOriginalAttachmentData?: string;
  deletedOriginalAttachmentName?: string;
  deletedOriginalAttachmentMime?: string;
  deletedOriginalAttachmentSize?: number;
  deletedOriginalLockedCipher?: {
    ciphertext: string;
    iv: string;
    salt: string;
  };
  groupCode?: string;
  groupName?: string;
  groupMembers?: ServerGroupMember[];
}

interface ServerGroupMember {
  code: string;
  name: string;
  isPremium?: boolean;
}

interface ServerGroupRecord {
  groupCode: string;
  name: string;
  createdByCode: string;
  members: ServerGroupMember[];
  createdAt: number;
  updatedAt: number;
}

interface ServerGroupCallRoom {
  callId: string;
  groupCode: string;
  groupName: string;
  hostCode: string;
  mediaKind: 'audio' | 'video';
  participants: ServerGroupMember[];
  createdAt: number;
}

interface ServerStatusItem {
  id: string;
  authorCode: string;
  authorName: string;
  authorPremium?: boolean;
  text: string;
  mediaType?: 'image' | 'audio' | 'video';
  mediaData?: string;
  mediaMime?: string;
  bgTone: 'teal' | 'slate' | 'amber' | 'indigo' | 'rose';
  createdAt: number;
  expiresAt: number;
  syncStatus: 'pending' | 'synced' | 'sent_qr';
  likes?: string[];
  views?: Array<{ code: string; name: string; viewedAt: number }>;
}

interface ServerContactItem {
  id: string;
  code: string;
  name: string;
  note?: string;
  themeTone?: string;
  pinnedMessageId?: string;
  avatarData?: string;
  passphrase?: string;
  isGroup?: boolean;
  groupCode?: string;
  createdByCode?: string;
  members?: ServerGroupMember[];
  lastMessageAt: number;
  unreadCount: number;
  isPremium?: boolean;
}

interface ServerChatMessageItem extends RelayMessage {
  contactId: string;
  direction: 'outgoing' | 'incoming';
  transport: 'queue' | 'qr' | 'p2p' | 'local';
  status: 'pending' | 'sent_qr' | 'delivered_p2p' | 'synced' | 'delivered_receipt';
  reactions?: Record<string, string[]>;
  lockedCipher?: {
    ciphertext: string;
    iv: string;
    salt: string;
  };
}

type ServerAppThemeId =
  | 'emerald'
  | 'ocean'
  | 'royal'
  | 'amber'
  | 'rose'
  | 'graphite';

function isValidServerAppTheme(value: unknown): value is ServerAppThemeId {
  return (
    value === 'emerald' ||
    value === 'ocean' ||
    value === 'royal' ||
    value === 'amber' ||
    value === 'rose' ||
    value === 'graphite'
  );
}

interface AccountRecord {
  code: string;
  name: string;
  normalizedName: string;
  syncKey: string;
  authProvider?: 'google' | 'email' | 'phone' | 'local';
  authUid?: string;
  authEmail?: string;
  createdAt?: number;
  isPremium?: boolean;
  badgeHidden?: boolean;
  certificationMethod?: 'passcode' | 'mobile_money';
  premiumExpiresAt?: number;
  appTheme?: ServerAppThemeId;
  nameUpdatedAt?: number;
  avatarData?: string;
  lastSeenAt?: number;
  bio?: string;
  city?: string;
  interests?: string[];
  mood?: string;
  rencontreVisible?: boolean;
  blockedCodes?: string[];
  updatedAt: number;
  contacts: ServerContactItem[];
  messages: ServerChatMessageItem[];
}

interface CertificationRequestRecord {
  id: string;
  code: string;
  name: string;
  payerPhone: string;
  transactionRef: string;
  amountFcfa: number;
  targetMomoNumber: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: number;
  reviewedAt?: number;
  expiresAt?: number;
}

interface ServerAckEvent {
  messageId: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  receivedAt: number;
  serverReceivedAt: number;
}

interface ServerCallSignal {
  id: string;
  callId: string;
  kind:
    | 'invite'
    | 'accept'
    | 'reject'
    | 'offer'
    | 'answer'
    | 'ice'
    | 'hangup'
    | 'group_join'
    | 'group_leave';
  mediaKind: 'audio' | 'video';
  fromCode: string;
  fromName: string;
  fromPremium?: boolean;
  toCode: string;
  sdp?: string;
  candidate?: unknown;
  groupCode?: string;
  groupName?: string;
  participantCodes?: string[];
  reason?: 'no_answer' | 'rejected' | 'hangup' | 'cancelled';
  durationSec?: number;
  createdAt: number;
  serverReceivedAt: number;
}

type ServerCallLogOutcome =
  | 'missed'
  | 'received'
  | 'outgoing_answered'
  | 'no_answer'
  | 'rejected';

interface ServerCallLogItem {
  id: string;
  peerCode: string;
  peerName: string;
  peerPremium?: boolean;
  mediaKind: 'audio' | 'video';
  direction: 'incoming' | 'outgoing';
  outcome: ServerCallLogOutcome;
  startedAt: number;
  connectedAt?: number;
  endedAt: number;
  durationSec?: number;
  seen: boolean;
}

interface ServerShortItem {
  id: string;
  source: 'tiktok';
  title: string;
  authorName: string;
  videoId: string;
  tiktokUrl: string;
  thumbnailUrl?: string;
  addedByCode?: string;
  likes?: string[];
  reactions?: Record<string, string[]>;
  createdAt: number;
}

interface ServerChannel {
  id: string;
  handle: string;
  name: string;
  description: string;
  ownerCode: string;
  ownerName: string;
  isCertified?: boolean;
  certifiedAt?: number;
  subscribers: string[];
  createdAt: number;
  lastPostAt: number;
}

type ServerChannelMediaKind = 'video' | 'tiktok' | 'youtube' | 'link' | 'none';

interface ServerChannelPost {
  id: string;
  channelId: string;
  authorCode: string;
  authorName: string;
  caption: string;
  mediaKind: ServerChannelMediaKind;
  mediaUrl?: string;
  mediaMime?: string;
  mediaSize?: number;
  externalId?: string;
  thumbnailUrl?: string;
  views: number;
  reactions: Record<string, string[]>;
  createdAt: number;
}

interface ServerAuthCredential {
  authUid: string;
  provider: 'email' | 'phone';
  identifier: string;
  passwordSalt: string;
  passwordHash: string;
  ondesCode: string;
  createdAt: number;
  updatedAt: number;
}

interface PushSubscriptionRecord {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  updatedAt: number;
}

interface ServerUrgentNotice {
  id: string;
  title: string;
  message: string;
  createdAt: number;
  expiresAt: number;
}

interface ServerFriendInvitation {
  id: string;
  fromCode: string;
  fromName: string;
  fromPremium?: boolean;
  toCode: string;
  toName: string;
  toPremium?: boolean;
  note?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
  updatedAt: number;
}

interface HydratedDirectoryEntry {
  code: string;
  name: string;
  isPremium?: boolean;
  avatarData?: string;
  bio?: string;
  city?: string;
  mood?: string;
  interests?: string[];
  rencontreVisible?: boolean;
  updatedAt: number;
}

const DATA_DIR =
  process.env.ONDES_DATA_DIR?.trim() || path.join(process.cwd(), '.ondes-data');
try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch {
  // ignore mkdir errors
}
const STATE_FILE = path.join(DATA_DIR, 'ondes-server-state.json');
const LEGACY_TMP_STATE_FILE = path.join(os.tmpdir(), 'ondes-server-state.json');
const VAPID_KEYS_FILE = path.join(DATA_DIR, 'vapid-keys.json');
const CHANNEL_MEDIA_DIR = path.join(DATA_DIR, 'channel-media');
try {
  fs.mkdirSync(CHANNEL_MEDIA_DIR, { recursive: true });
} catch {
  // ignore mkdir errors at startup
}
const CERTIFICATION_MOMO_NUMBER = '+242 06 428 33 08';
const CERTIFICATION_PRICE_FCFA = 1500;
const CERTIFICATION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_CERT_DIGEST_HEX =
  '8b268c1a04a54cfc157b1ac5a24e08048be07d1f2547056f587602bbbcec5440';
const AUTH_SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');
const OWNER_EMAIL = (process.env.OWNER_EMAIL?.trim() || 'lyssarcey@gmail.com').toLowerCase();
const FIREBASE_PROJECT_ID = (() => {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (parsed?.projectId) return parsed.projectId.trim();
    }
  } catch {
    // fallback below
  }
  return 'enduring-order-491ww';
})();

const relayStore = new Map<string, RelayMessage[]>();
const statusStore = new Map<string, ServerStatusItem[]>();
const accountByCode = new Map<string, AccountRecord>();
const hydratedDirectoryByCode = new Map<string, HydratedDirectoryEntry>();
const codeByNormalizedName = new Map<string, string>();
const shortsStore: ServerShortItem[] = [];
const channelsStore = new Map<string, ServerChannel>();
const channelPostsStore: ServerChannelPost[] = [];
const ackStore = new Map<string, ServerAckEvent[]>();
const callSignalStore = new Map<string, ServerCallSignal[]>();
const callHistoryByCode = new Map<string, ServerCallLogItem[]>();
const pendingCallRingTimers = new Map<string, NodeJS.Timeout>();
const processedCallSignalIds = new Set<string>();
const missedPushSentCallIds = new Set<string>();
const groupsStore = new Map<string, ServerGroupRecord>();
const groupCallsStore = new Map<string, ServerGroupCallRoom>();
const friendInvitationsStore = new Map<string, ServerFriendInvitation>();
const certificationRequestStore: CertificationRequestRecord[] = [];
const certificationByCode = new Map<
  string,
  {
    isPremium: boolean;
    certificationMethod: 'passcode' | 'mobile_money';
    premiumExpiresAt?: number;
    revoked?: boolean;
    updatedAt: number;
  }
>();
const authCredentialsByKey = new Map<string, ServerAuthCredential>();
interface PendingSignupOtp {
  key: string;
  salt: string;
  codeHash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}
const pendingSignupOtps = new Map<string, PendingSignupOtp>();
const SIGNUP_OTP_TTL_MS = 10 * 60 * 1000;
const SIGNUP_OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const SIGNUP_OTP_MAX_ATTEMPTS = 5;
const pushSubscriptionsByCode = new Map<string, PushSubscriptionRecord[]>();
const channelAdminsStore = new Map<string, Set<string>>();
const channelSubscriberCodesStore = new Map<string, Set<string>>();
const revokedAuthTokens = new Set<string>();
const authRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const certRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const apiGlobalRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const apiRouteRateLimitMap = new Map<string, { count: number; resetAt: number }>();
const wsConnectionsByIp = new Map<string, number>();
const wsClientsByCode = new Map<string, Set<WebSocket>>();
const wsDeviceIds = new WeakMap<WebSocket, string>();
const lastSeenByCode = new Map<string, number>();
const shortsFeedbackById = new Map<
  string,
  { likes: string[]; reactions: Record<string, string[]> }
>();
let latestUrgentNotice: ServerUrgentNotice | null = null;

function sanitizeAvatarData(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 24000) return undefined;
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

const BLOCKED_SERVER_ACTIVE_MIME_PATTERN =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/javascript|text\/javascript|application\/x-javascript|text\/vbscript|application\/x-msdownload|application\/x-sh)/i;

function isSafeServerAttachmentDataUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 22 * 1024 * 1024) return false;
  const match = /^data:([^;,]+)[;,]/i.exec(trimmed);
  if (!match) return false;
  const mime = match[1].split(';')[0].trim().toLowerCase();
  if (!mime || BLOCKED_SERVER_ACTIVE_MIME_PATTERN.test(mime)) return false;
  return true;
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidOndesAccountCode(code: string): boolean {
  const clean = code.trim().toUpperCase();
  if (!clean || clean === 'OND-GUIDE') return false;
  return /^OND-[A-Z0-9-]{3,24}$/.test(clean);
}

const MAX_SERVER_DELETED_MEDIA_CHARS = 1_500_000;

function stripDeletedOriginalFields(
  msg: ServerChatMessageItem
): ServerChatMessageItem {
  if (
    msg.deletedOriginalText === undefined &&
    msg.deletedOriginalPoll === undefined &&
    msg.deletedOriginalAttachmentType === undefined &&
    msg.deletedOriginalAttachmentData === undefined &&
    msg.deletedOriginalAttachmentName === undefined &&
    msg.deletedOriginalAttachmentMime === undefined &&
    msg.deletedOriginalAttachmentSize === undefined &&
    msg.deletedOriginalLockedCipher === undefined
  ) {
    return msg;
  }
  const copy = { ...msg };
  delete copy.deletedOriginalText;
  delete copy.deletedOriginalPoll;
  delete copy.deletedOriginalAttachmentType;
  delete copy.deletedOriginalAttachmentData;
  delete copy.deletedOriginalAttachmentName;
  delete copy.deletedOriginalAttachmentMime;
  delete copy.deletedOriginalAttachmentSize;
  delete copy.deletedOriginalLockedCipher;
  return copy;
}

function sanitizeMessagesForAccountResponse(
  code: string,
  messages: ServerChatMessageItem[]
): ServerChatMessageItem[] {
  const now = Date.now();
  const isPremiumRecipient = isCertificationActiveForCode(code).isPremium;
  return messages
    .filter((m) => !m.expiresAt || m.expiresAt > now)
    .map((m) => {
      if (isPremiumRecipient && m.deletedForEveryone && m.direction === 'incoming') {
        return m;
      }
      return stripDeletedOriginalFields(m);
    });
}

function broadcastPresenceToContacts(code: string, isOnline: boolean) {
  const clean = code.trim().toUpperCase();
  const seenAt = Date.now();
  lastSeenByCode.set(clean, seenAt);
  const acc = accountByCode.get(clean);
  if (!acc) return;
  const payload = {
    type: 'presence:update',
    code: clean,
    isOnline,
    lastSeenAt: seenAt,
  };
  for (const c of acc.contacts) {
    if (!c?.code || c.isGroup) continue;
    const peerCode = c.code.trim().toUpperCase();
    if (!peerCode || peerCode === clean || peerCode === 'OND-GUIDE') continue;
    const sockets = wsClientsByCode.get(peerCode);
    if (!sockets || sockets.size === 0) continue;
    const raw = JSON.stringify(payload);
    for (const sock of sockets) {
      if (sock.readyState === 1) {
        try {
          sock.send(raw);
        } catch {
          // ignore send error
        }
      }
    }
  }
}

let vapidPublicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
let vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
const vapidSubject =
  process.env.VAPID_SUBJECT?.trim() || 'mailto:support@ondes.app';
let webPushConfigured = false;

function initWebPushConfig() {
  try {
    if (!vapidPublicKey || !vapidPrivateKey) {
      if (fs.existsSync(VAPID_KEYS_FILE)) {
        const stored = JSON.parse(fs.readFileSync(VAPID_KEYS_FILE, 'utf8')) as {
          publicKey?: string;
          privateKey?: string;
        };
        if (stored?.publicKey && stored?.privateKey) {
          vapidPublicKey = stored.publicKey;
          vapidPrivateKey = stored.privateKey;
        }
      }
    }
    if (!vapidPublicKey || !vapidPrivateKey) {
      const generated = webpush.generateVAPIDKeys();
      vapidPublicKey = generated.publicKey;
      vapidPrivateKey = generated.privateKey;
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(
        VAPID_KEYS_FILE,
        JSON.stringify({ publicKey: vapidPublicKey, privateKey: vapidPrivateKey }),
        { encoding: 'utf8', mode: 0o600 }
      );
    }
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    webPushConfigured = true;
  } catch {
    webPushConfigured = false;
  }
}

initWebPushConfig();

function isValidCertificationPasscode(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envCode = process.env.CERTIFICATION_PASSCODE?.trim();
  if (envCode) {
    const a = crypto.createHash('sha256').update(trimmed).digest();
    const b = crypto.createHash('sha256').update(envCode).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const candidateDigest = crypto
    .createHash('sha256')
    .update(`ondes-cert:${trimmed}`)
    .digest();
  const expectedDigest = Buffer.from(DEFAULT_CERT_DIGEST_HEX, 'hex');
  return (
    candidateDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(candidateDigest, expectedDigest)
  );
}

function checkBoundedRateLimit(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  if (map.size >= 8000) {
    for (const [k, v] of map.entries()) {
      if (v.resetAt <= now) {
        map.delete(k);
      }
      if (map.size < 6000) break;
    }
    if (map.size >= 10000) {
      const oldestKey = map.keys().next().value;
      if (typeof oldestKey === 'string') {
        map.delete(oldestKey);
      }
    }
  }
  const entry = map.get(key);
  if (!entry || entry.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean || clean === 'unknown') return true;
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('169.254.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  return /^172\.(1[6-9]|2\d|3[01])\./.test(clean);
}

function extractClientIpFromHeaders(
  forwardedForHeader: string | string[] | undefined,
  remoteAddress?: string | null
): string {
  const rawHeader = Array.isArray(forwardedForHeader)
    ? forwardedForHeader.join(',')
    : typeof forwardedForHeader === 'string'
    ? forwardedForHeader
    : '';
  const parts = rawHeader
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (!isPrivateOrLoopbackIp(parts[i])) {
      return parts[i].slice(0, 96);
    }
  }
  const fallback =
    (parts.length > 0 ? parts[parts.length - 1] : undefined) ||
    remoteAddress ||
    'unknown';
  return fallback.slice(0, 96);
}

function getClientIp(req: express.Request): string {
  return extractClientIpFromHeaders(
    req.headers['x-forwarded-for'],
    req.ip || req.socket?.remoteAddress
  );
}

function checkCertRateLimit(key: string): boolean {
  return checkBoundedRateLimit(certRateLimitMap, key, 12, 60_000);
}

function checkAuthRateLimit(key: string): boolean {
  return checkBoundedRateLimit(authRateLimitMap, key, 45, 60_000);
}

function checkAuthIdentifierRateLimit(key: string): boolean {
  return checkBoundedRateLimit(authRateLimitMap, key, 8, 60_000);
}

function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordScrypt(
  password: string,
  salt: string,
  expectedHashHex: string
): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    return (
      derived.length === expected.length &&
      crypto.timingSafeEqual(derived, expected)
    );
  } catch {
    return false;
  }
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signAuthSessionToken(payload: {
  authUid: string;
  ondesCode: string;
  provider: 'email' | 'phone';
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyAuthSessionToken(token: string): {
  authUid: string;
  ondesCode: string;
  provider: 'email' | 'phone';
} | null {
  if (!token || revokedAuthTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  if (!timingSafeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as {
      authUid?: string;
      ondesCode?: string;
      provider?: 'email' | 'phone';
      exp?: number;
    };
    if (
      typeof parsed.authUid !== 'string' ||
      typeof parsed.ondesCode !== 'string' ||
      (parsed.provider !== 'email' && parsed.provider !== 'phone') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      authUid: parsed.authUid,
      ondesCode: parsed.ondesCode.trim().toUpperCase(),
      provider: parsed.provider,
    };
  } catch {
    return null;
  }
}

function extractCallerCredentials(req: express.Request): {
  bearerToken: string;
  syncKey: string;
} {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const headerSyncKey = req.headers['x-ondes-sync-key'];
  const bodySyncKey =
    req.body && typeof req.body === 'object'
      ? (req.body as { syncKey?: unknown }).syncKey
      : undefined;
  const rawSyncKey =
    typeof headerSyncKey === 'string'
      ? headerSyncKey
      : typeof bodySyncKey === 'string'
      ? bodySyncKey
      : '';
  return {
    bearerToken,
    syncKey: rawSyncKey.trim(),
  };
}

function syncKeyMatches(expected: string, candidate: string): boolean {
  const cleanExp = expected.trim();
  const cleanCand = candidate.trim();
  if (!cleanExp || !cleanCand) return false;
  return (
    timingSafeEqualStrings(cleanExp, cleanCand) ||
    timingSafeEqualStrings(cleanExp.toUpperCase(), cleanCand.toUpperCase())
  );
}

function verifyCallerForCode(
  req: express.Request,
  targetCode: string
): { ok: true } | { ok: false; status: number; error: string } {
  const cleanCode = targetCode.trim().toUpperCase();
  if (!cleanCode) {
    return { ok: false, status: 400, error: 'Code Ondes manquant.' };
  }
  const { bearerToken, syncKey } = extractCallerCredentials(req);
  if (bearerToken) {
    const session = verifyAuthSessionToken(bearerToken);
    if (session && session.ondesCode === cleanCode) {
      return { ok: true };
    }
  }
  const account = accountByCode.get(cleanCode);
  if (account) {
    if (!syncKey) {
      return { ok: false, status: 401, error: 'Authentification requise pour ce compte.' };
    }
    if (!syncKeyMatches(account.syncKey, syncKey)) {
      return { ok: false, status: 403, error: 'Accès refusé pour ce compte Ondes.' };
    }
    return { ok: true };
  }
  if (!syncKey || syncKey.length < 6) {
    return { ok: false, status: 401, error: 'Clé de session requise.' };
  }
  return { ok: true };
}

function verifySocketCredentials(
  targetCode: string,
  syncKey?: string,
  token?: string
): boolean {
  const cleanCode = targetCode.trim().toUpperCase();
  if (!cleanCode) return false;
  if (typeof token === 'string' && token.trim()) {
    const session = verifyAuthSessionToken(token.trim());
    if (session && session.ondesCode === cleanCode) {
      return true;
    }
  }
  const cleanKey = typeof syncKey === 'string' ? syncKey.trim() : '';
  const account = accountByCode.get(cleanCode);
  if (account) {
    return Boolean(cleanKey && syncKeyMatches(account.syncKey, cleanKey));
  }
  return cleanKey.length >= 6;
}

function normalizeEmailIdentifier(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (!clean || clean.length > 160) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

function normalizePhoneIdentifier(raw: string): string | null {
  let stripped = raw.replace(/[^\d+]/g, '');
  if (!stripped) return null;
  if (stripped.startsWith('00')) {
    stripped = `+${stripped.slice(2)}`;
  }
  if (!stripped.startsWith('+')) {
    const digits = stripped.replace(/\D/g, '');
    if (digits.startsWith('242') && digits.length >= 11) {
      stripped = `+${digits}`;
    } else {
      stripped = `+242${digits}`;
    }
  } else {
    stripped = `+${stripped.slice(1).replace(/\D/g, '')}`;
  }
  if (stripped.startsWith('+242')) {
    let national = stripped.slice(4);
    if (national.length === 8 && /^[456]/.test(national)) {
      national = `0${national}`;
    }
    const normalized = `+242${national}`;
    return /^\+242\d{8,10}$/.test(normalized) ? normalized : null;
  }
  if (stripped.startsWith('+33')) {
    let national = stripped.slice(3);
    if (national.startsWith('0') && national.length === 10) {
      national = national.slice(1);
    }
    const normalized = `+33${national}`;
    return /^\+33[1-9]\d{8}$/.test(normalized) ? normalized : null;
  }
  return /^\+[1-9]\d{7,14}$/.test(stripped) ? stripped : null;
}

function getPhoneCredentialVariants(normalizedPhone: string): string[] {
  const variants = new Set<string>([normalizedPhone]);
  const dialCandidates = [
    '+242',
    '+243',
    '+241',
    '+237',
    '+225',
    '+221',
    '+229',
    '+228',
    '+223',
    '+226',
    '+224',
  ];
  for (const dial of dialCandidates) {
    if (normalizedPhone.startsWith(dial)) {
      const rest = normalizedPhone.slice(dial.length);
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

function findPhoneCredentialWithVariants(
  normalizedPhone: string
): ServerAuthCredential | undefined {
  for (const variant of getPhoneCredentialVariants(normalizedPhone)) {
    const found = authCredentialsByKey.get(`phone:${variant}`);
    if (found) return found;
  }
  return undefined;
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'yopmail.com',
  'yopmail.fr',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  'guerrillamail.info',
  '10minutemail.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'fakeinbox.com',
  'mintemail.com',
  'mohmal.com',
  'throwawaymail.com',
  'emailondeck.com',
]);

const EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.fr': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yaho.fr': 'yahoo.fr',
  'iclod.com': 'icloud.com',
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function verifyEmailDomainExists(
  email: string
): Promise<{ valid: true } | { valid: false; error: string }> {
  const parts = email.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Adresse e-mail invalide.' };
  }
  const [localPart, domain] = parts;
  if (!localPart || localPart.length > 64 || !domain || domain.length > 253) {
    return { valid: false, error: 'Adresse e-mail invalide.' };
  }
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return { valid: false, error: 'Domaine e-mail invalide.' };
  }
  if (EMAIL_DOMAIN_TYPOS[domain]) {
    return {
      valid: false,
      error: `Domaine e-mail probablement erroné : vouliez-vous écrire « @${EMAIL_DOMAIN_TYPOS[domain]} » ?`,
    };
  }
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: 'Les adresses e-mail jetables ou temporaires ne sont pas autorisées.',
    };
  }

  try {
    const mxRecords = await withTimeout(dns.promises.resolveMx(domain), 4000);
    const hasValidMx =
      Array.isArray(mxRecords) &&
      mxRecords.some((r) => Boolean(r?.exchange && r.exchange !== '.'));
    if (hasValidMx) {
      return { valid: true };
    }
    return {
      valid: false,
      error: "Cette adresse e-mail n'existe pas ou ne peut pas recevoir de courrier.",
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    if (code === 'ENODATA' || code === 'ENOTFOUND') {
      try {
        const ipv4 = await withTimeout(dns.promises.resolve4(domain), 3000);
        if (Array.isArray(ipv4) && ipv4.length > 0) {
          return { valid: true };
        }
      } catch {
        // fall through to invalid domain error
      }
      return {
        valid: false,
        error: "Cette adresse e-mail n'existe pas (domaine introuvable).",
      };
    }
    if ((err as Error)?.message === 'TIMEOUT') {
      return {
        valid: false,
        error: 'Impossible de vérifier ce domaine e-mail (délai dépassé). Vérifiez l’adresse.',
      };
    }
    return {
      valid: false,
      error: 'Impossible de vérifier l’existence de cette adresse e-mail.',
    };
  }
}

async function verifyPhoneNumberExists(
  e164: string
): Promise<{ valid: true } | { valid: false; error: string }> {
  const digitsOnly = e164.replace(/\D/g, '');
  if (digitsOnly.length < 8 || digitsOnly.length > 15) {
    return { valid: false, error: 'Ce numéro de téléphone est invalide.' };
  }
  const national = e164.startsWith('+242')
    ? e164.slice(4)
    : e164.startsWith('+33')
    ? e164.slice(3)
    : digitsOnly.slice(3);

  if (
    /^(\d)\1{5,}$/.test(national) ||
    /(\d)\1{6,}$/.test(national) ||
    /01234567|12345678|23456789|98765432/.test(national)
  ) {
    return { valid: false, error: 'Ce numéro de téléphone semble fictif ou inexistant.' };
  }

  if (e164.startsWith('+242') && !/^(0[456]\d{7}|22\d{7})$/.test(national)) {
    return {
      valid: false,
      error: 'Numéro Congo (+242) invalide : utilisez un indicatif valide (ex. 06, 05, 04 ou 22).',
    };
  }

  const twSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (twSid && twToken) {
    try {
      const authHeader = Buffer.from(`${twSid}:${twToken}`).toString('base64');
      const resp = await withTimeout(
        fetch(`https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(e164)}`, {
          headers: { Authorization: `Basic ${authHeader}` },
        }),
        4500
      );
      if (resp.ok) {
        const data = (await resp.json()) as { valid?: boolean };
        if (data.valid === false) {
          return {
            valid: false,
            error: "Ce numéro de téléphone n'existe pas ou n'est pas joignable.",
          };
        }
      } else if (resp.status === 404) {
        return {
          valid: false,
          error: "Ce numéro de téléphone n'existe pas.",
        };
      }
    } catch {
      // Do not block registration if Twilio Lookup encounters a transient timeout
    }
  }

  return { valid: true };
}

function hashOtpCode(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 32).toString('hex');
}

function createAndStoreSignupOtp(key: string): {
  ok: true;
  code: string;
} | {
  ok: false;
  retryAfterSec: number;
} {
  const now = Date.now();
  const existing = pendingSignupOtps.get(key);
  if (existing && existing.expiresAt > now) {
    const elapsed = now - existing.lastSentAt;
    if (elapsed < SIGNUP_OTP_RESEND_COOLDOWN_MS) {
      return {
        ok: false,
        retryAfterSec: Math.ceil((SIGNUP_OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
      };
    }
  }
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  pendingSignupOtps.set(key, {
    key,
    salt,
    codeHash: hashOtpCode(code, salt),
    expiresAt: now + SIGNUP_OTP_TTL_MS,
    lastSentAt: now,
    attempts: 0,
  });
  return { ok: true, code };
}

function verifySignupOtpChallenge(
  key: string,
  candidateCode: string
): { ok: true } | { ok: false; status: number; error: string } {
  const trimmed = candidateCode.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return {
      ok: false,
      status: 400,
      error: 'Saisissez le code de validation à 6 chiffres.',
    };
  }
  const challenge = pendingSignupOtps.get(key);
  const now = Date.now();
  if (!challenge || challenge.expiresAt <= now) {
    pendingSignupOtps.delete(key);
    return {
      ok: false,
      status: 400,
      error: 'Code de validation expiré ou inexistant. Demandez un nouveau code.',
    };
  }
  if (challenge.attempts >= SIGNUP_OTP_MAX_ATTEMPTS) {
    pendingSignupOtps.delete(key);
    return {
      ok: false,
      status: 429,
      error: 'Trop de tentatives incorrectes. Demandez un nouveau code de validation.',
    };
  }
  const candidateHash = hashOtpCode(trimmed, challenge.salt);
  if (!timingSafeEqualStrings(candidateHash, challenge.codeHash)) {
    challenge.attempts += 1;
    if (challenge.attempts >= SIGNUP_OTP_MAX_ATTEMPTS) {
      pendingSignupOtps.delete(key);
      return {
        ok: false,
        status: 429,
        error: 'Trop de tentatives incorrectes. Demandez un nouveau code de validation.',
      };
    }
    return {
      ok: false,
      status: 400,
      error: 'Code de validation incorrect.',
    };
  }
  pendingSignupOtps.delete(key);
  return { ok: true };
}

function isEmailDeliveryConfigured(): boolean {
  if (process.env.RESEND_API_KEY?.trim()) return true;
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function isSmsDeliveryConfigured(): boolean {
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_FROM_NUMBER?.trim()
  ) {
    return true;
  }
  return Boolean(process.env.SMS_WEBHOOK_URL?.trim());
}

async function sendSignupVerificationEmail(
  toEmail: string,
  code: string
): Promise<{ ok: true } | { ok: false; notConfigured?: boolean; error: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress =
    process.env.EMAIL_FROM?.trim() ||
    (process.env.SMTP_USER?.trim() ? `Ondes <${process.env.SMTP_USER.trim()}>` : 'Ondes <onboarding@resend.dev>');

  const textBody = `Votre code de validation Ondes est : ${code}\n\nCe mot de passe temporaire expire dans 10 minutes. Ne le partagez avec personne.`;
  const htmlBody = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="margin:0 0 12px;color:#0f172a;font-size:18px">Validation de votre compte Ondes</h2><p style="margin:0 0 16px;color:#475569;font-size:14px;line-height:1.5">Saisissez ce code de validation pour finaliser la création de votre compte :</p><div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px;padding:14px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f766e;font-family:monospace">${code}</div><p style="margin:16px 0 0;color:#64748b;font-size:12px">Ce code expire dans 10 minutes. Si vous n’avez pas demandé ce code, ignorez cet e-mail.</p></div>`;

  if (resendKey) {
    try {
      const resp = await withTimeout(
        fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [toEmail],
            subject: 'Code de validation Ondes',
            text: textBody,
            html: htmlBody,
          }),
        }),
        8000
      );
      if (resp.ok) {
        return { ok: true };
      }
      const errText = await resp.text().catch(() => '');
      return {
        ok: false,
        error: `Échec de l’envoi de l’e-mail de validation (${resp.status})${errText ? '.' : '.'}`,
      };
    } catch {
      return {
        ok: false,
        error: 'Impossible de contacter le service d’envoi d’e-mails.',
      };
    }
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const port = Number(process.env.SMTP_PORT?.trim() || '465');
      const secure =
        process.env.SMTP_SECURE?.trim() === 'false'
          ? false
          : process.env.SMTP_SECURE?.trim() === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(port) && port > 0 ? port : 465,
        secure,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await withTimeout(
        transporter.sendMail({
          from: fromAddress,
          to: toEmail,
          subject: 'Code de validation Ondes',
          text: textBody,
          html: htmlBody,
        }),
        10000
      );
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Échec de l’envoi de l’e-mail via SMTP. Vérifiez la configuration serveur.',
      };
    }
  }

  return {
    ok: false,
    notConfigured: true,
    error:
      'L’envoi d’e-mails de validation n’est pas encore configuré sur le serveur. Utilisez « Continuer avec Google » ou configurez RESEND_API_KEY / SMTP dans les Secrets.',
  };
}

async function sendSignupVerificationSms(
  toPhoneE164: string,
  code: string
): Promise<{ ok: true } | { ok: false; notConfigured?: boolean; error: string }> {
  const message = `Ondes : votre mot de passe de validation est ${code}. Valable 10 minutes.`;
  const twSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twFrom = process.env.TWILIO_FROM_NUMBER?.trim();

  if (twSid && twToken && twFrom) {
    try {
      const authHeader = Buffer.from(`${twSid}:${twToken}`).toString('base64');
      const params = new URLSearchParams({
        To: toPhoneE164,
        From: twFrom,
        Body: message,
      });
      const resp = await withTimeout(
        fetch(`https://api.twilio.com/2010-04-01/Accounts/${twSid}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }),
        8000
      );
      if (resp.ok) {
        return { ok: true };
      }
      return {
        ok: false,
        error: `Échec de l’envoi du SMS de validation (${resp.status}). Vérifiez le numéro.`,
      };
    } catch {
      return {
        ok: false,
        error: 'Impossible de contacter le service d’envoi de SMS.',
      };
    }
  }

  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const parsedUrl = new URL(webhookUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { ok: false, error: 'Passerelle SMS invalide.' };
      }
      const webhookToken = process.env.SMS_WEBHOOK_TOKEN?.trim();
      const resp = await withTimeout(
        fetch(parsedUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
          },
          body: JSON.stringify({
            to: toPhoneE164,
            code,
            message,
          }),
        }),
        8000
      );
      if (resp.ok) {
        return { ok: true };
      }
      return {
        ok: false,
        error: `Échec de l’envoi du SMS de validation (${resp.status}).`,
      };
    } catch {
      return {
        ok: false,
        error: 'Impossible de contacter la passerelle SMS.',
      };
    }
  }

  return {
    ok: false,
    notConfigured: true,
    error:
      'L’envoi de SMS de validation n’est pas encore configuré sur le serveur. Utilisez « Continuer avec Google » ou configurez TWILIO / SMS_WEBHOOK_URL dans les Secrets.',
  };
}

function generateFreshOndesCodeAndSyncKey(): {
  code: string;
  name: string;
  syncKey: string;
} {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let attempt = 0; attempt < 15; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[crypto.randomInt(chars.length)];
    }
    const candidate = `OND-${suffix}`;
    if (!accountByCode.has(candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    code = `OND-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }
  const seg = () =>
    Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join('');
  return {
    code,
    name: `Ondes-${code.slice(4)}`,
    syncKey: `${seg()}-${seg()}-${seg()}`,
  };
}

function isCertificationActiveForCode(code: string): {
  isPremium: boolean;
  expired?: boolean;
  revoked?: boolean;
  certificationMethod?: 'passcode' | 'mobile_money';
  premiumExpiresAt?: number;
} {
  const clean = code.trim().toUpperCase();
  const now = Date.now();
  const cert = certificationByCode.get(clean);
  if (cert) {
    if (cert.revoked || !cert.isPremium) {
      return {
        isPremium: false,
        revoked: Boolean(cert.revoked),
        certificationMethod: cert.certificationMethod,
        premiumExpiresAt: cert.premiumExpiresAt,
      };
    }
    if (
      cert.certificationMethod === 'mobile_money' &&
      cert.premiumExpiresAt &&
      cert.premiumExpiresAt <= now
    ) {
      return {
        isPremium: false,
        expired: true,
        certificationMethod: cert.certificationMethod,
        premiumExpiresAt: cert.premiumExpiresAt,
      };
    }
    return {
      isPremium: cert.isPremium,
      certificationMethod: cert.certificationMethod,
      premiumExpiresAt: cert.premiumExpiresAt,
    };
  }
  const acc = accountByCode.get(clean);
  if (acc?.certificationMethod) {
    if (
      acc.certificationMethod === 'mobile_money' &&
      acc.premiumExpiresAt &&
      acc.premiumExpiresAt <= now
    ) {
      return {
        isPremium: false,
        expired: true,
        certificationMethod: acc.certificationMethod,
        premiumExpiresAt: acc.premiumExpiresAt,
      };
    }
    return {
      isPremium: Boolean(acc.isPremium),
      certificationMethod: acc.certificationMethod,
      premiumExpiresAt: acc.premiumExpiresAt,
    };
  }
  return { isPremium: false };
}

function resolveLiveContactBadge(code: string): boolean | undefined {
  const clean = code.trim().toUpperCase();
  if (!clean || clean.startsWith('GRP-')) return undefined;
  const cert = isCertificationActiveForCode(clean);
  if (cert.revoked || cert.expired) return false;
  const peerAcc = accountByCode.get(clean);
  if (peerAcc?.badgeHidden) return false;
  if (cert.isPremium) return true;
  if (peerAcc?.isPremium) return true;
  const peerStub = hydratedDirectoryByCode.get(clean);
  if (peerStub?.isPremium) return true;
  return undefined;
}

function enrichContactForResponse(c: ServerContactItem): ServerContactItem {
  if (c.isGroup) return c;
  const peerAcc = accountByCode.get(c.code.toUpperCase());
  const liveBadge = resolveLiveContactBadge(c.code);
  const nextAvatar =
    peerAcc?.avatarData && !c.avatarData ? peerAcc.avatarData : c.avatarData;
  const nextIsPremium =
    liveBadge !== undefined ? liveBadge : Boolean(c.isPremium);
  if (nextAvatar === c.avatarData && nextIsPremium === Boolean(c.isPremium)) {
    return c;
  }
  return {
    ...c,
    avatarData: nextAvatar,
    isPremium: nextIsPremium,
  };
}

function pushToUserSockets(code: string, payload: unknown) {
  const clean = code.trim().toUpperCase();
  const sockets = wsClientsByCode.get(clean);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === 1) {
      try {
        ws.send(serialized);
      } catch {
        // ignore broken socket
      }
    }
  }
}

function pushToUserSocketsExcept(
  code: string,
  excludeDeviceId: string | undefined,
  payload: unknown
) {
  const clean = code.trim().toUpperCase();
  const sockets = wsClientsByCode.get(clean);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of sockets) {
    if (excludeDeviceId && wsDeviceIds.get(ws) === excludeDeviceId) {
      continue;
    }
    if (ws.readyState === 1) {
      try {
        ws.send(serialized);
      } catch {
        // ignore broken socket
      }
    }
  }
}

function broadcastStatusEventToAudience(authorCode: string, payload: unknown) {
  const cleanAuthor = authorCode.trim().toUpperCase();
  const audience = new Set<string>([cleanAuthor]);
  const authorAcc = accountByCode.get(cleanAuthor);
  if (authorAcc) {
    for (const c of authorAcc.contacts) {
      const cCode = c.code.trim().toUpperCase();
      if (cCode && !cCode.startsWith('GRP-') && cCode !== 'OND-GUIDE') {
        audience.add(cCode);
      }
    }
  }
  for (const [accCode, acc] of accountByCode.entries()) {
    if (acc.contacts.some((c) => c.code.trim().toUpperCase() === cleanAuthor)) {
      audience.add(accCode);
    }
  }
  for (const targetCode of audience) {
    pushToUserSockets(targetCode, payload);
  }
}

let cachedFirebaseCerts: Record<string, string> = {};
let cachedFirebaseCertsExpiresAt = 0;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseCertsExpiresAt > now && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Impossible de récupérer les certificats Firebase.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedFirebaseCerts = certs;
  cachedFirebaseCertsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
} | null> {
  try {
    const trimmed = idToken.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    if (!headerB64 || !payloadB64 || !sigB64) return null;

    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== FIREBASE_PROJECT_ID ||
      payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    let certs = await getFirebasePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getFirebasePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    const valid = verifier.verify(certPem, sigBuf);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined,
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
    };
  } catch {
    return null;
  }
}

function isValidExternalPushEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function sendWebPushToCode(
  code: string,
  payload: {
    title: string;
    body: string;
    tag: string;
    url?: string;
    type?:
      | 'message'
      | 'invite'
      | 'friend_accept'
      | 'call'
      | 'group_call'
      | 'live'
      | 'certification'
      | 'test'
      | 'urgent';
  }
): Promise<number> {
  if (!webPushConfigured) return 0;
  const clean = code.trim().toUpperCase();
  const subs = pushSubscriptionsByCode.get(clean);
  if (!subs || subs.length === 0) return 0;

  let sentCount = 0;
  const expiredEndpoints = new Set<string>();
  const bodyJson = JSON.stringify(payload);
  const urgency =
    payload.type === 'urgent' ||
    payload.type === 'call' ||
    payload.type === 'group_call' ||
    payload.type === 'live'
      ? 'high'
      : 'normal';

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          bodyJson,
          { TTL: 86400, urgency }
        );
        sentCount += 1;
      } catch (err) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.size > 0) {
    const remaining = subs.filter((s) => !expiredEndpoints.has(s.endpoint));
    if (remaining.length > 0) {
      pushSubscriptionsByCode.set(clean, remaining);
    } else {
      pushSubscriptionsByCode.delete(clean);
    }
    schedulePersist();
  }

  return sentCount;
}

const ALLOWED_TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

function isAllowedTikTokUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_TIKTOK_HOSTS.has(host) && !host.endsWith('.tiktok.com')) {
      return null;
    }
    parsed.protocol = 'https:';
    return parsed;
  } catch {
    return null;
  }
}

async function resolveTikTokUrl(rawUrl: string): Promise<{
  videoId: string;
  tiktokUrl: string;
  title: string;
  authorName: string;
  thumbnailUrl?: string;
}> {
  const initial = isAllowedTikTokUrl(rawUrl);
  if (!initial) {
    throw new Error(
      'Lien TikTok invalide. Utilisez un lien tiktok.com ou vm.tiktok.com.'
    );
  }

  let canonicalUrl = initial.toString().split('?')[0];
  const host = initial.hostname.toLowerCase();
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    let currentUrl = initial.toString();
    for (let hop = 0; hop < 3; hop++) {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0',
        },
      });
      const location = resp.headers.get('location');
      if (resp.status >= 300 && resp.status < 400 && location) {
        const nextUrl = isAllowedTikTokUrl(new URL(location, currentUrl).toString());
        if (!nextUrl) {
          throw new Error('Redirection TikTok non reconnue.');
        }
        currentUrl = nextUrl.toString();
        canonicalUrl = currentUrl.split('?')[0];
      } else {
        break;
      }
    }
  }

  const oembedRes = await fetch(
    `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
    {
      headers: {
        Accept: 'application/json',
      },
    }
  );
  if (!oembedRes.ok) {
    throw new Error(
      'Impossible de récupérer cette vidéo TikTok. Vérifiez que la vidéo est publique.'
    );
  }

  const data = (await oembedRes.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
    embed_product_id?: string;
    html?: string;
  };

  let videoId = data.embed_product_id?.trim() ?? '';
  if (!videoId) {
    const urlMatch = /\/video\/(\d+)/.exec(canonicalUrl);
    const htmlMatch = data.html ? /player\/v1\/(\d+)|data-video-id="(\d+)"/.exec(data.html) : null;
    videoId = urlMatch?.[1] ?? htmlMatch?.[1] ?? htmlMatch?.[2] ?? '';
  }

  if (!/^\d+$/.test(videoId)) {
    throw new Error('Identifiant vidéo TikTok introuvable dans ce lien.');
  }

  return {
    videoId,
    tiktokUrl: canonicalUrl,
    title: data.title?.trim() || 'Vidéo TikTok',
    authorName: data.author_name?.trim() || 'TikTok',
    thumbnailUrl: isSafeHttpsUrl(data.thumbnail_url) ? data.thumbnail_url : undefined,
  };
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isPlaceholderOndesName(name?: string | null): boolean {
  if (!name) return true;
  const cleaned = name.trim();
  if (cleaned.length < 2) return true;
  return (
    /^ondes-[a-z0-9]{4,}$/i.test(cleaned) ||
    cleaned.toLowerCase() === 'mon appareil'
  );
}

function loadStateFromDisk() {
  try {
    if (!fs.existsSync(STATE_FILE) && fs.existsSync(LEGACY_TMP_STATE_FILE)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.copyFileSync(LEGACY_TMP_STATE_FILE, STATE_FILE);
    }
    if (!fs.existsSync(STATE_FILE)) return;
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      relay?: Array<[string, RelayMessage[]]>;
      statuses?: Array<[string, ServerStatusItem[]]>;
      accounts?: AccountRecord[];
      shorts?: ServerShortItem[];
      channels?: ServerChannel[];
      channelPosts?: ServerChannelPost[];
      certifications?: Array<
        [
          string,
          {
            isPremium: boolean;
            certificationMethod: 'passcode' | 'mobile_money';
            premiumExpiresAt?: number;
            updatedAt: number;
          },
        ]
      >;
      certificationRequests?: CertificationRequestRecord[];
      groups?: ServerGroupRecord[];
      authCredentials?: ServerAuthCredential[];
      pushSubscriptions?: Array<
        [string, PushSubscriptionRecord | PushSubscriptionRecord[]]
      >;
      urgentNotice?: ServerUrgentNotice | null;
      friendInvitations?: ServerFriendInvitation[];
      hydratedDirectory?: HydratedDirectoryEntry[];
      callHistory?: Array<[string, ServerCallLogItem[]]>;
      channelAdmins?: Array<[string, string[]]>;
      channelSubscriberCodes?: Array<[string, string[]]>;
    };
    if (Array.isArray(parsed.relay)) {
      for (const [k, v] of parsed.relay) {
        relayStore.set(k, v);
      }
    }
    if (Array.isArray(parsed.statuses)) {
      for (const [k, v] of parsed.statuses) {
        statusStore.set(k, v);
      }
    }
    if (Array.isArray(parsed.accounts)) {
      for (const acc of parsed.accounts) {
        accountByCode.set(acc.code, acc);
        if (acc.normalizedName) {
          codeByNormalizedName.set(acc.normalizedName, acc.code);
        }
        lastSeenByCode.set(acc.code.toUpperCase(), acc.lastSeenAt || acc.updatedAt || 0);
      }
    }
    if (Array.isArray(parsed.shorts)) {
      shortsStore.push(...parsed.shorts);
    }
    if (Array.isArray(parsed.channels)) {
      for (const ch of parsed.channels) {
        if (ch && typeof ch.id === 'string' && typeof ch.name === 'string' && typeof ch.ownerCode === 'string') {
          channelsStore.set(ch.id, ch);
        }
      }
    }
    if (Array.isArray(parsed.channelPosts)) {
      for (const p of parsed.channelPosts) {
        if (p && typeof p.id === 'string' && typeof p.channelId === 'string') {
          channelPostsStore.push(p);
        }
      }
    }
    if (Array.isArray(parsed.certifications)) {
      for (const [k, v] of parsed.certifications) {
        certificationByCode.set(k, v);
      }
    }
    if (Array.isArray(parsed.certificationRequests)) {
      certificationRequestStore.push(...parsed.certificationRequests);
    }
    if (Array.isArray(parsed.groups)) {
      for (const g of parsed.groups) {
        if (g?.groupCode) {
          groupsStore.set(g.groupCode, g);
        }
      }
    }
    if (Array.isArray(parsed.authCredentials)) {
      for (const cred of parsed.authCredentials) {
        if (cred?.provider && cred?.identifier) {
          authCredentialsByKey.set(`${cred.provider}:${cred.identifier}`, cred);
        }
      }
    }
    if (Array.isArray(parsed.channelAdmins)) {
      for (const [cid, list] of parsed.channelAdmins) {
        if (typeof cid === 'string' && Array.isArray(list)) {
          const valid = new Set(
            list
              .filter((v): v is string => typeof v === 'string' && /^OND-[A-Z0-9-]+$/i.test(v))
              .map((v) => v.toUpperCase())
              .slice(0, 20)
          );
          if (valid.size > 0) channelAdminsStore.set(cid, valid);
        }
      }
    }
    if (Array.isArray(parsed.channelSubscriberCodes)) {
      for (const [cid, list] of parsed.channelSubscriberCodes) {
        if (typeof cid === 'string' && Array.isArray(list)) {
          const valid = new Set(
            list
              .filter((v): v is string => typeof v === 'string' && /^OND-[A-Z0-9-]+$/i.test(v))
              .map((v) => v.toUpperCase())
              .slice(0, 2000)
          );
          if (valid.size > 0) channelSubscriberCodesStore.set(cid, valid);
        }
      }
    }
    if (Array.isArray(parsed.pushSubscriptions)) {
      for (const [k, v] of parsed.pushSubscriptions) {
        if (Array.isArray(v)) {
          const valid = v.filter(
            (s) => s && typeof s.endpoint === 'string' && s.keys?.p256dh && s.keys?.auth
          );
          if (valid.length > 0) {
            pushSubscriptionsByCode.set(k, valid.slice(-5));
          }
        } else if (
          v &&
          typeof v.endpoint === 'string' &&
          v.keys?.p256dh &&
          v.keys?.auth
        ) {
          pushSubscriptionsByCode.set(k, [v]);
        }
      }
    }
    if (
      parsed.urgentNotice &&
      typeof parsed.urgentNotice.id === 'string' &&
      typeof parsed.urgentNotice.message === 'string' &&
      typeof parsed.urgentNotice.expiresAt === 'number' &&
      parsed.urgentNotice.expiresAt > Date.now()
    ) {
      latestUrgentNotice = parsed.urgentNotice;
    }
    if (Array.isArray(parsed.friendInvitations)) {
      for (const inv of parsed.friendInvitations) {
        if (
          inv &&
          typeof inv.id === 'string' &&
          typeof inv.fromCode === 'string' &&
          typeof inv.toCode === 'string'
        ) {
          friendInvitationsStore.set(inv.id, inv);
        }
      }
    }
    if (Array.isArray(parsed.hydratedDirectory)) {
      for (const entry of parsed.hydratedDirectory) {
        if (entry?.code && /^OND-[A-Z0-9-]+$/.test(entry.code.toUpperCase())) {
          hydratedDirectoryByCode.set(entry.code.toUpperCase(), entry);
        }
      }
    }
    if (Array.isArray(parsed.callHistory)) {
      for (const [ownerCode, entries] of parsed.callHistory) {
        if (typeof ownerCode === 'string' && Array.isArray(entries)) {
          callHistoryByCode.set(
            ownerCode.trim().toUpperCase(),
            entries.slice(-150)
          );
        }
      }
    }
    pruneExpiredData();
  } catch {
    // Ignore corrupt cache on startup
  }
}

let persistTimer: NodeJS.Timeout | null = null;
let asyncPersistRunning = false;
let asyncPersistQueued = false;

function buildStateSnapshot() {
  return JSON.stringify({
    relay: Array.from(relayStore.entries()),
    statuses: Array.from(statusStore.entries()),
    accounts: Array.from(accountByCode.values()),
    shorts: shortsStore.slice(-100),
    channels: Array.from(channelsStore.values()).slice(-500),
    channelPosts: channelPostsStore.slice(-1000),
    certifications: Array.from(certificationByCode.entries()),
    certificationRequests: certificationRequestStore.slice(-200),
    groups: Array.from(groupsStore.values()).slice(-200),
    authCredentials: Array.from(authCredentialsByKey.values()),
    pushSubscriptions: Array.from(pushSubscriptionsByCode.entries()),
    channelAdmins: Array.from(channelAdminsStore.entries()).map(([k, v]) => [k, Array.from(v)]),
    channelSubscriberCodes: Array.from(channelSubscriberCodesStore.entries()).map(([k, v]) => [
      k,
      Array.from(v).slice(-2000),
    ]),
    urgentNotice:
      latestUrgentNotice && latestUrgentNotice.expiresAt > Date.now()
        ? latestUrgentNotice
        : null,
    friendInvitations: (() => {
      const all = Array.from(friendInvitationsStore.values());
      const pending = all.filter((inv) => inv.status === 'pending');
      const resolved = all
        .filter((inv) => inv.status !== 'pending')
        .slice(-Math.max(0, 1500 - pending.length));
      return [...resolved, ...pending];
    })(),
    hydratedDirectory: Array.from(hydratedDirectoryByCode.values()).slice(-10000),
    callHistory: Array.from(callHistoryByCode.entries()).slice(-1000),
  });
}

function persistStateNow() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmpFile, buildStateSnapshot(), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpFile, STATE_FILE);
  } catch {
    // ignore disk errors
  }
}

async function flushPersistAsync() {
  if (asyncPersistRunning) {
    asyncPersistQueued = true;
    return;
  }
  asyncPersistRunning = true;
  try {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${STATE_FILE}.tmp-${process.pid}-${Date.now()}`;
    await fs.promises.writeFile(tmpFile, buildStateSnapshot(), {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fs.promises.rename(tmpFile, STATE_FILE);
  } catch {
    // ignore disk errors
  } finally {
    asyncPersistRunning = false;
    if (asyncPersistQueued) {
      asyncPersistQueued = false;
      void flushPersistAsync();
    }
  }
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushPersistAsync();
  }, 350);
}

function pruneExpiredData() {
  const now = Date.now();
  const msgCutoff = now - 1000 * 60 * 60 * 24 * 7;
  for (const [code, list] of relayStore.entries()) {
    const filtered = list.filter(
      (m) => m.createdAt >= msgCutoff && (!m.expiresAt || m.expiresAt > now)
    );
    if (filtered.length === 0) {
      relayStore.delete(code);
    } else {
      relayStore.set(code, filtered);
    }
  }

  for (const acc of accountByCode.values()) {
    if (acc.messages.some((m) => m.expiresAt && m.expiresAt <= now)) {
      acc.messages = acc.messages.filter((m) => !m.expiresAt || m.expiresAt > now);
    }
  }

  for (const [code, list] of statusStore.entries()) {
    const active = list.filter((s) => s.expiresAt > now);
    if (active.length === 0) {
      statusStore.delete(code);
    } else {
      statusStore.set(code, active);
    }
  }

  for (const [k, otp] of pendingSignupOtps.entries()) {
    if (otp.expiresAt <= now) {
      pendingSignupOtps.delete(k);
    }
  }
}

function claimOrValidateAccount(
  code: string,
  name: string,
  syncKey: string,
  isPremium?: boolean,
  options?: {
    allowDuplicateName?: boolean;
    incomingNameUpdatedAt?: number;
  }
): { ok: true; account: AccountRecord } | { ok: false; status: number; error: string } {
  const cleanCode = code.trim().toUpperCase();
  const cleanName = name.trim().slice(0, 48);
  const norm = normalizeName(cleanName);

  if (!isValidOndesAccountCode(cleanCode)) {
    return { ok: false, status: 400, error: 'Identifiant Ondes invalide.' };
  }
  if (!syncKey || syncKey.trim().length < 6) {
    return { ok: false, status: 400, error: 'Clé de synchronisation invalide.' };
  }
  if (!cleanName || cleanName.length < 2) {
    return {
      ok: false,
      status: 400,
      error: 'Le nom doit contenir au moins 2 caractères.',
    };
  }

  const existingAccount = accountByCode.get(cleanCode);
  if (existingAccount && !syncKeyMatches(existingAccount.syncKey, syncKey)) {
    return {
      ok: false,
      status: 403,
      error: 'Clé de synchronisation incorrecte pour ce compte Ondes.',
    };
  }

  if (!options?.allowDuplicateName) {
    const ownerOfName = codeByNormalizedName.get(norm);
    if (ownerOfName && ownerOfName !== cleanCode) {
      return {
        ok: false,
        status: 409,
        error: `Le nom « ${cleanName} » est déjà utilisé par un autre compte.`,
      };
    }
  }

  const now = Date.now();
  let resolvedName = cleanName;
  let resolvedNorm = norm;
  let resolvedNameUpdatedAt =
    typeof options?.incomingNameUpdatedAt === 'number' &&
    options.incomingNameUpdatedAt > 0
      ? options.incomingNameUpdatedAt
      : now;

  if (existingAccount) {
    const incomingIsPlaceholder = isPlaceholderOndesName(cleanName);
    const existingIsPlaceholder = isPlaceholderOndesName(existingAccount.name);
    const incomingTs =
      typeof options?.incomingNameUpdatedAt === 'number' &&
      options.incomingNameUpdatedAt > 0
        ? options.incomingNameUpdatedAt
        : 0;
    const existingTs = existingAccount.nameUpdatedAt ?? 0;

    const keepExistingName =
      (incomingIsPlaceholder && !existingIsPlaceholder) ||
      (!existingIsPlaceholder &&
        incomingTs > 0 &&
        existingTs > 0 &&
        incomingTs < existingTs);

    if (keepExistingName) {
      resolvedName = existingAccount.name;
      resolvedNorm = existingAccount.normalizedName;
      resolvedNameUpdatedAt = existingAccount.nameUpdatedAt ?? now;
    } else {
      resolvedNameUpdatedAt = Math.max(existingTs, incomingTs) || now;
    }

    if (
      existingAccount.normalizedName !== resolvedNorm &&
      codeByNormalizedName.get(existingAccount.normalizedName) === cleanCode
    ) {
      codeByNormalizedName.delete(existingAccount.normalizedName);
    }
  }

  const updated: AccountRecord = existingAccount
    ? {
        ...existingAccount,
        name: resolvedName,
        normalizedName: resolvedNorm,
        nameUpdatedAt: resolvedNameUpdatedAt,
        createdAt: existingAccount.createdAt ?? now,
        isPremium:
          typeof isPremium === 'boolean' ? isPremium : existingAccount.isPremium,
        updatedAt: now,
      }
    : {
        code: cleanCode,
        name: resolvedName,
        normalizedName: resolvedNorm,
        nameUpdatedAt: resolvedNameUpdatedAt,
        syncKey,
        authProvider: 'local',
        createdAt: now,
        isPremium: Boolean(isPremium),
        updatedAt: now,
        contacts: [],
        messages: [],
      };

  accountByCode.set(cleanCode, updated);
  const currentOwner = codeByNormalizedName.get(resolvedNorm);
  if (!currentOwner || currentOwner === cleanCode) {
    codeByNormalizedName.set(resolvedNorm, cleanCode);
  }
  persistStateNow();
  return { ok: true, account: updated };
}

loadStateFromDisk();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    compression({
      threshold: 1024,
      filter: (req, res) => {
        if (req.headers['x-no-compression']) return false;
        if (req.path.startsWith('/api/channels/media/')) return false;
        return compression.filter(req, res);
      },
    })
  );

  const configuredAllowedOrigins = new Set<string>();
  for (const candidate of [
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    ...(process.env.ALLOWED_ORIGINS?.split(',') ?? []),
  ]) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;
    try {
      configuredAllowedOrigins.add(new URL(trimmed).origin.toLowerCase());
    } catch {
      // ignore invalid origin URL
    }
  }

  const isAllowedOrigin = (
    originHeader: string | undefined,
    reqHostHeader: string | undefined
  ): boolean => {
    if (!originHeader) return true;
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(originHeader);
    } catch {
      return false;
    }
    const originNorm = parsedOrigin.origin.toLowerCase();
    if (configuredAllowedOrigins.has(originNorm)) return true;
    const hostClean = String(reqHostHeader ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (hostClean && parsedOrigin.host.toLowerCase() === hostClean) {
      return true;
    }
    return false;
  };

  const clonerUaRegex =
    /(httrack|winhttrack|webcopier|sitesucker|teleport\s*pro|offline\s*explorer|cyotek|webcopy|webzip|wget\/|scrapy|libwww-perl|python-requests|python-urllib|aiohttp)/i;
  const blockedSourcePathRegex =
    /^\/(\.env|\.git|server\.ts|package\.json|package-lock\.json|tsconfig\.json|vite\.config\.ts|firebase\.json|firestore\.rules)|\.map$/i;

  app.use((req, res, next) => {
    const reqPath = req.path || '/';
    const ua = String(req.headers['user-agent'] || '');

    if (
      reqPath !== '/api/health' &&
      !reqPath.startsWith('/.well-known/') &&
      clonerUaRegex.test(ua)
    ) {
      res.status(403).type('text/plain').send('Accès automatisé non autorisé.');
      return;
    }

    if (
      blockedSourcePathRegex.test(reqPath) ||
      (process.env.NODE_ENV === 'production' &&
        reqPath.startsWith('/src/') &&
        !reqPath.startsWith('/src/assets/'))
    ) {
      res.status(404).type('text/plain').send('Introuvable.');
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), geolocation=()'
    );
    if (process.env.NODE_ENV === 'production') {
      const hostHeader = String(
        req.headers['x-forwarded-host'] || req.get('host') || ''
      ).toLowerCase();
      if (
        hostHeader &&
        !hostHeader.includes('run.app') &&
        !hostHeader.startsWith('localhost') &&
        !hostHeader.startsWith('127.0.0.1')
      ) {
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      }
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://www.gstatic.com",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob: https://*.googleusercontent.com https://*.tiktokcdn.com https://*.tiktokcdn-us.com https://p16-sign-va.tiktokcdn.com https://www.tiktok.com https://i.ytimg.com https://img.youtube.com",
          "media-src 'self' data: blob: https:",
          "connect-src 'self' wss: ws: https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.web.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.tiktok.com",
          "frame-src 'self' https://www.tiktok.com https://www.youtube-nocookie.com https://accounts.google.com https://*.firebaseapp.com https://*.web.app",
          "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
          "worker-src 'self' blob:",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
      );
    }
    next();
  });

  app.use('/api', (req, res, next) => {
    const pathOnly = req.path;
    if (pathOnly === '/health' || pathOnly === '/owner/stats') {
      next();
      return;
    }

    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      req.method !== 'OPTIONS' &&
      pathOnly !== '/share-target'
    ) {
      const reqOrigin = req.get('origin');
      const reqHost = String(
        req.headers['x-forwarded-host'] || req.get('host') || ''
      );
      if (!isAllowedOrigin(reqOrigin, reqHost)) {
        res.status(403).json({ error: 'Origine non autorisée.' });
        return;
      }
    }

    const ip = getClientIp(req);
    if (!checkBoundedRateLimit(apiGlobalRateLimitMap, ip, 1200, 60_000)) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({
        error: 'Trop de requêtes reçues. Patientez quelques instants avant de réessayer.',
      });
      return;
    }

    if (pathOnly === '/assistant' && req.method === 'POST') {
      if (!checkBoundedRateLimit(apiRouteRateLimitMap, `assistant:${ip}`, 30, 60_000)) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'Trop de requêtes à l’assistant. Patientez une minute.' });
        return;
      }
    } else if (pathOnly === '/shorts/resolve' && req.method === 'POST') {
      if (!checkBoundedRateLimit(apiRouteRateLimitMap, `shorts:${ip}`, 25, 60_000)) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'Trop de tentatives. Patientez une minute.' });
        return;
      }
    } else if (pathOnly === '/accounts/claim' && req.method === 'POST') {
      if (!checkBoundedRateLimit(apiRouteRateLimitMap, `claim:${ip}`, 60, 60_000)) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'Trop de créations de comptes depuis cette connexion.' });
        return;
      }
    } else if (
      (pathOnly === '/relay/send' ||
        pathOnly === '/accounts/sync' ||
        pathOnly === '/statuses' ||
        pathOnly === '/rencontre/invite' ||
        pathOnly === '/calls/signal') &&
      req.method === 'POST'
    ) {
      if (!checkBoundedRateLimit(apiRouteRateLimitMap, `write:${pathOnly}:${ip}`, 180, 60_000)) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'Débit d’envoi trop élevé. Patientez un instant.' });
        return;
      }
    }

    next();
  });

  app.use('/api', (req, res, next) => {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (req.method !== 'HEAD' && /\bgzip\b/i.test(acceptEnc)) {
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (res.headersSent || res.getHeader('Content-Encoding')) {
          return origJson(body);
        }
        let jsonStr: string | undefined;
        try {
          jsonStr = JSON.stringify(body);
        } catch {
          return origJson(body);
        }
        if (jsonStr && jsonStr.length >= 1024 && jsonStr.length <= 1_048_576) {
          const payload = Buffer.from(jsonStr, 'utf8');
          zlib.gzip(payload, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
            if (res.headersSent || res.writableEnded || res.destroyed) return;
            if (err || !compressed) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(payload);
              return;
            }
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Length', String(compressed.length));
            res.end(compressed);
          });
          return res;
        }
        if (jsonStr && jsonStr.length > 1_048_576) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          return res.end(jsonStr);
        }
        return origJson(body);
      }) as typeof res.json;
    }
    next();
  });

  const largeJsonParser = express.json({ limit: '25mb' });
  const standardJsonParser = express.json({ limit: '2mb' });
  const largeMediaPaths = new Set([
    '/api/relay/send',
    '/api/accounts/sync',
    '/api/statuses',
  ]);
  app.use((req, res, next) => {
    if (req.path === '/api/channels/upload' && req.method === 'POST') {
      next();
      return;
    }
    if (largeMediaPaths.has(req.path)) {
      largeJsonParser(req, res, next);
      return;
    }
    standardJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Authentification Ondes par e-mail et par numéro de téléphone (avec hachage scrypt)
  const buildAuthResponseForCredential = (cred: ServerAuthCredential) => {
    const account = accountByCode.get(cred.ondesCode);
    const cert = isCertificationActiveForCode(cred.ondesCode);
    const now = Date.now();
    const myStatuses = (statusStore.get(cred.ondesCode) ?? []).filter(
      (s) => s.expiresAt > now
    );
    const contactCodes = (account?.contacts ?? []).map((c) =>
      c.code.toUpperCase()
    );
    const contactStatuses = contactCodes.flatMap((cCode) =>
      (statusStore.get(cCode) ?? []).filter((s) => s.expiresAt > now)
    );
    const token = signAuthSessionToken({
      authUid: cred.authUid,
      ondesCode: cred.ondesCode,
      provider: cred.provider,
      exp: now + 30 * 24 * 60 * 60 * 1000,
    });
    return {
      ok: true,
      token,
      user: {
        authUid: cred.authUid,
        provider: cred.provider,
        email: cred.provider === 'email' ? cred.identifier : undefined,
        phone: cred.provider === 'phone' ? cred.identifier : undefined,
        ondesCode: cred.ondesCode,
        displayName: account?.name ?? `Ondes-${cred.ondesCode.slice(4)}`,
        syncKey: account?.syncKey ?? '',
        isPremium: cert.isPremium && !account?.badgeHidden,
        certificationMethod: cert.certificationMethod,
        premiumExpiresAt: cert.premiumExpiresAt,
        appTheme:
          cert.isPremium && account?.appTheme && isValidServerAppTheme(account.appTheme)
            ? account.appTheme
            : 'emerald',
        contacts: (account?.contacts ?? []).map(enrichContactForResponse),
        messages: sanitizeMessagesForAccountResponse(
          cred.ondesCode,
          account?.messages ?? []
        ),
        statuses: [...myStatuses, ...contactStatuses],
        token,
      },
    };
  };

  const bindAccountForRegistration = (localProfile?: {
    code?: string;
    name?: string;
    syncKey?: string;
  }): AccountRecord => {
    const rawCode =
      typeof localProfile?.code === 'string'
        ? localProfile.code.trim().toUpperCase()
        : '';
    const rawSyncKey =
      typeof localProfile?.syncKey === 'string' ? localProfile.syncKey.trim() : '';
    const rawName =
      typeof localProfile?.name === 'string' ? localProfile.name.trim() : '';

    const isCodeAlreadyBound = Array.from(authCredentialsByKey.values()).some(
      (c) => c.ondesCode === rawCode
    );
    const existingAccount = rawCode ? accountByCode.get(rawCode) : undefined;
    const canReuseLocal =
      Boolean(rawCode) &&
      /^OND-[A-Z0-9-]+$/.test(rawCode) &&
      rawSyncKey.length >= 6 &&
      !isCodeAlreadyBound &&
      (!existingAccount || existingAccount.syncKey === rawSyncKey);

    const fresh = generateFreshOndesCodeAndSyncKey();
    const targetCode = canReuseLocal ? rawCode : fresh.code;
    const targetSyncKey = canReuseLocal ? rawSyncKey : fresh.syncKey;
    let targetName =
      canReuseLocal && rawName.length >= 2 ? rawName.slice(0, 48) : fresh.name;

    const ownerOfName = codeByNormalizedName.get(normalizeName(targetName));
    if (ownerOfName && ownerOfName !== targetCode) {
      targetName = `${targetName.slice(0, 36)}-${targetCode.slice(4)}`;
    }

    const claimed = claimOrValidateAccount(
      targetCode,
      targetName,
      targetSyncKey
    );
    if (claimed.ok) {
      return claimed.account;
    }

    const fallback = generateFreshOndesCodeAndSyncKey();
    const retry = claimOrValidateAccount(
      fallback.code,
      fallback.name,
      fallback.syncKey
    );
    if (retry.ok) {
      return retry.account;
    }

    const manual: AccountRecord = {
      code: fallback.code,
      name: fallback.name,
      normalizedName: normalizeName(fallback.name),
      syncKey: fallback.syncKey,
      updatedAt: Date.now(),
      contacts: [],
      messages: [],
    };
    accountByCode.set(manual.code, manual);
    codeByNormalizedName.set(manual.normalizedName, manual.code);
    schedulePersist();
    return manual;
  };

  app.get('/api/auth/verification-status', (_req, res) => {
    res.json({
      emailDeliveryReady: isEmailDeliveryConfigured(),
      smsDeliveryReady: isSmsDeliveryConfigured(),
    });
  });

  app.post('/api/auth/email/send-code', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-otp:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez une minute avant de redemander un code.',
      });
      return;
    }
    const body = req.body as { email?: string };
    const email =
      typeof body?.email === 'string'
        ? normalizeEmailIdentifier(body.email)
        : null;

    if (!email) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-otp-id:email:${email}`)) {
      res.status(429).json({
        error: 'Trop de demandes pour cet e-mail. Patientez une minute.',
      });
      return;
    }

    const key = `email:${email}`;
    if (authCredentialsByKey.has(key)) {
      res.status(409).json({
        error: 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.',
      });
      return;
    }

    const existence = await verifyEmailDomainExists(email);
    if (!existence.valid) {
      res.status(400).json({ error: existence.error });
      return;
    }

    if (!isEmailDeliveryConfigured()) {
      res.status(503).json({
        code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
        error:
          'L’envoi d’e-mails de validation n’est pas encore configuré sur le serveur. Utilisez « Continuer avec Google » ou configurez RESEND_API_KEY / SMTP dans les Secrets.',
      });
      return;
    }

    const otp = createAndStoreSignupOtp(key);
    if (!otp.ok) {
      res.status(429).json({
        error: `Patientez ${otp.retryAfterSec}s avant de demander un nouveau code.`,
      });
      return;
    }

    const sendRes = await sendSignupVerificationEmail(email, otp.code);
    if (!sendRes.ok) {
      pendingSignupOtps.delete(key);
      res.status(sendRes.notConfigured ? 503 : 502).json({
        code: sendRes.notConfigured ? 'EMAIL_PROVIDER_NOT_CONFIGURED' : undefined,
        error: sendRes.error,
      });
      return;
    }

    res.json({
      ok: true,
      expiresInSec: Math.floor(SIGNUP_OTP_TTL_MS / 1000),
      resendAfterSec: Math.floor(SIGNUP_OTP_RESEND_COOLDOWN_MS / 1000),
    });
  });

  app.post('/api/auth/email/register', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-reg:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }
    const body = req.body as {
      email?: string;
      password?: string;
      verificationCode?: string;
      localProfile?: { code?: string; name?: string; syncKey?: string };
    };
    const email =
      typeof body?.email === 'string'
        ? normalizeEmailIdentifier(body.email)
        : null;
    const password = typeof body?.password === 'string' ? body.password : '';
    const verificationCode =
      typeof body?.verificationCode === 'string' ? body.verificationCode : '';

    if (!email) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-reg-id:email:${email}`)) {
      res.status(429).json({
        error: 'Trop de tentatives pour cet e-mail. Patientez une minute.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        error: 'Le mot de passe doit contenir entre 6 et 128 caractères.',
      });
      return;
    }

    const key = `email:${email}`;
    if (authCredentialsByKey.has(key)) {
      res.status(409).json({
        error:
          'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.',
      });
      return;
    }

    const existence = await verifyEmailDomainExists(email);
    if (!existence.valid) {
      res.status(400).json({ error: existence.error });
      return;
    }

    if (isEmailDeliveryConfigured()) {
      const otpCheck = verifySignupOtpChallenge(key, verificationCode);
      if (!otpCheck.ok) {
        res.status(otpCheck.status).json({ error: otpCheck.error });
        return;
      }
    }

    const account = bindAccountForRegistration(body?.localProfile);
    const { salt, hash } = hashPasswordScrypt(password);
    const now = Date.now();
    const authUid = `ondes-email-${crypto.randomUUID()}`;
    account.authProvider = 'email';
    account.authUid = authUid;
    account.authEmail = email;
    account.createdAt = account.createdAt ?? now;
    const cred: ServerAuthCredential = {
      authUid,
      provider: 'email',
      identifier: email,
      passwordSalt: salt,
      passwordHash: hash,
      ondesCode: account.code,
      createdAt: now,
      updatedAt: now,
    };
    authCredentialsByKey.set(key, cred);
    persistStateNow();
    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/email/login', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-login:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }
    const body = req.body as { email?: string; password?: string };
    const email =
      typeof body?.email === 'string'
        ? normalizeEmailIdentifier(body.email)
        : null;
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'E-mail et mot de passe requis.' });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-login-id:email:${email}`)) {
      res.status(429).json({
        error: 'Trop de tentatives pour cet e-mail. Patientez une minute.',
      });
      return;
    }

    const cred = authCredentialsByKey.get(`email:${email}`);
    if (!cred) {
      res.status(404).json({
        code: 'ACCOUNT_NOT_FOUND',
        error: 'Aucun compte trouvé avec cette adresse e-mail.',
      });
      return;
    }
    if (!verifyPasswordScrypt(password, cred.passwordSalt, cred.passwordHash)) {
      res.status(401).json({
        code: 'WRONG_PASSWORD',
        error: 'Mot de passe incorrect.',
      });
      return;
    }

    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/phone/send-code', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-otp:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez une minute avant de redemander un code.',
      });
      return;
    }
    const body = req.body as { phone?: string };
    const phone =
      typeof body?.phone === 'string'
        ? normalizePhoneIdentifier(body.phone)
        : null;

    if (!phone) {
      res.status(400).json({
        error:
          'Numéro invalide. Pour le Congo (+242), saisissez ex. +242 06 123 45 67.',
      });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-otp-id:phone:${phone}`)) {
      res.status(429).json({
        error: 'Trop de demandes pour ce numéro. Patientez une minute.',
      });
      return;
    }

    const key = `phone:${phone}`;
    if (authCredentialsByKey.has(key)) {
      res.status(409).json({
        error: 'Un compte existe déjà avec ce numéro de téléphone. Connectez-vous.',
      });
      return;
    }

    const existence = await verifyPhoneNumberExists(phone);
    if (!existence.valid) {
      res.status(400).json({ error: existence.error });
      return;
    }

    if (!isSmsDeliveryConfigured()) {
      res.status(503).json({
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        error:
          'L’envoi de SMS de validation n’est pas encore configuré sur le serveur. Utilisez « Continuer avec Google » ou configurez TWILIO / SMS_WEBHOOK_URL dans les Secrets.',
      });
      return;
    }

    const otp = createAndStoreSignupOtp(key);
    if (!otp.ok) {
      res.status(429).json({
        error: `Patientez ${otp.retryAfterSec}s avant de demander un nouveau code.`,
      });
      return;
    }

    const sendRes = await sendSignupVerificationSms(phone, otp.code);
    if (!sendRes.ok) {
      pendingSignupOtps.delete(key);
      res.status(sendRes.notConfigured ? 503 : 502).json({
        code: sendRes.notConfigured ? 'SMS_PROVIDER_NOT_CONFIGURED' : undefined,
        error: sendRes.error,
      });
      return;
    }

    res.json({
      ok: true,
      expiresInSec: Math.floor(SIGNUP_OTP_TTL_MS / 1000),
      resendAfterSec: Math.floor(SIGNUP_OTP_RESEND_COOLDOWN_MS / 1000),
    });
  });

  app.post('/api/auth/phone/register', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-reg:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }
    const body = req.body as {
      phone?: string;
      password?: string;
      verificationCode?: string;
      localProfile?: { code?: string; name?: string; syncKey?: string };
    };
    const phone =
      typeof body?.phone === 'string'
        ? normalizePhoneIdentifier(body.phone)
        : null;
    const password = typeof body?.password === 'string' ? body.password : '';
    const verificationCode =
      typeof body?.verificationCode === 'string' ? body.verificationCode : '';

    if (!phone) {
      res.status(400).json({
        error:
          'Numéro invalide. Pour le Congo (+242), saisissez ex. +242 06 123 45 67.',
      });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-reg-id:phone:${phone}`)) {
      res.status(429).json({
        error: 'Trop de tentatives pour ce numéro. Patientez une minute.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        error: 'Le mot de passe doit contenir entre 6 et 128 caractères.',
      });
      return;
    }

    const key = `phone:${phone}`;
    if (authCredentialsByKey.has(key)) {
      res.status(409).json({
        error:
          'Un compte existe déjà avec ce numéro de téléphone. Connectez-vous.',
      });
      return;
    }

    const existence = await verifyPhoneNumberExists(phone);
    if (!existence.valid) {
      res.status(400).json({ error: existence.error });
      return;
    }

    if (isSmsDeliveryConfigured()) {
      const otpCheck = verifySignupOtpChallenge(key, verificationCode);
      if (!otpCheck.ok) {
        res.status(otpCheck.status).json({ error: otpCheck.error });
        return;
      }
    }

    const account = bindAccountForRegistration(body?.localProfile);
    const { salt, hash } = hashPasswordScrypt(password);
    const now = Date.now();
    const authUid = `ondes-phone-${crypto.randomUUID()}`;
    account.authProvider = 'phone';
    account.authUid = authUid;
    account.createdAt = account.createdAt ?? now;
    const cred: ServerAuthCredential = {
      authUid,
      provider: 'phone',
      identifier: phone,
      passwordSalt: salt,
      passwordHash: hash,
      ondesCode: account.code,
      createdAt: now,
      updatedAt: now,
    };
    authCredentialsByKey.set(key, cred);
    persistStateNow();
    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/phone/login', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-login:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }
    const body = req.body as { phone?: string; password?: string };
    const phone =
      typeof body?.phone === 'string'
        ? normalizePhoneIdentifier(body.phone)
        : null;
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!phone || !password) {
      res.status(400).json({
        error: 'Numéro de téléphone et mot de passe requis.',
      });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-login-id:phone:${phone}`)) {
      res.status(429).json({
        error: 'Trop de tentatives pour ce numéro. Patientez une minute.',
      });
      return;
    }

    const cred = findPhoneCredentialWithVariants(phone);
    if (!cred) {
      res.status(404).json({
        code: 'ACCOUNT_NOT_FOUND',
        error: 'Aucun compte trouvé avec ce numéro de téléphone.',
      });
      return;
    }
    if (!verifyPasswordScrypt(password, cred.passwordSalt, cred.passwordHash)) {
      res.status(401).json({
        code: 'WRONG_PASSWORD',
        error: 'Mot de passe incorrect.',
      });
      return;
    }

    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/password-reset', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-reset:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }

    const body = req.body as {
      provider?: 'email' | 'phone';
      identifier?: string;
      ondesCode?: string;
      syncKey?: string;
      newPassword?: string;
    };

    const provider =
      body?.provider === 'phone' || body?.provider === 'email'
        ? body.provider
        : null;
    const rawIdentifier =
      typeof body?.identifier === 'string' ? body.identifier : '';
    const ondesCode =
      typeof body?.ondesCode === 'string'
        ? body.ondesCode.trim().toUpperCase()
        : '';
    const syncKey =
      typeof body?.syncKey === 'string' ? body.syncKey.trim() : '';
    const newPassword =
      typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!provider || !rawIdentifier || !ondesCode || !syncKey) {
      res.status(400).json({
        error:
          'Renseignez votre identifiant, votre code Ondes et votre clé de synchronisation.',
      });
      return;
    }

    const normalizedIdentifier =
      provider === 'phone'
        ? normalizePhoneIdentifier(rawIdentifier)
        : normalizeEmailIdentifier(rawIdentifier);

    if (!normalizedIdentifier) {
      res.status(400).json({
        error:
          provider === 'phone'
            ? 'Numéro de téléphone invalide.'
            : 'Adresse e-mail invalide.',
      });
      return;
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({
        error: 'Le nouveau mot de passe doit contenir entre 6 et 128 caractères.',
      });
      return;
    }

    const cred =
      provider === 'phone'
        ? findPhoneCredentialWithVariants(normalizedIdentifier)
        : authCredentialsByKey.get(`${provider}:${normalizedIdentifier}`);
    const account = accountByCode.get(ondesCode);
    if (
      !cred ||
      cred.ondesCode !== ondesCode ||
      !account ||
      !timingSafeEqualStrings(account.syncKey, syncKey)
    ) {
      res.status(403).json({
        error:
          'Vérification impossible : identifiant, code Ondes ou clé de synchronisation incorrect.',
      });
      return;
    }

    const { salt, hash } = hashPasswordScrypt(newPassword);
    cred.passwordSalt = salt;
    cred.passwordHash = hash;
    cred.updatedAt = Date.now();
    persistStateNow();

    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/restore-credential', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`auth-restore:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }

    const body = req.body as {
      provider?: 'email' | 'phone';
      identifier?: string;
      password?: string;
      authUid?: string;
      ondesCode?: string;
      displayName?: string;
      syncKey?: string;
    };

    const provider =
      body?.provider === 'email' || body?.provider === 'phone'
        ? body.provider
        : null;
    const rawIdentifier =
      typeof body?.identifier === 'string' ? body.identifier : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const ondesCode =
      typeof body?.ondesCode === 'string'
        ? body.ondesCode.trim().toUpperCase()
        : '';
    const displayName =
      typeof body?.displayName === 'string'
        ? body.displayName.trim().slice(0, 48)
        : '';
    const syncKey =
      typeof body?.syncKey === 'string' ? body.syncKey.trim() : '';
    const rawAuthUid =
      typeof body?.authUid === 'string' ? body.authUid.trim() : '';

    if (!provider || !rawIdentifier || !password || !ondesCode || !syncKey) {
      res.status(400).json({ error: 'Données de restauration incomplètes.' });
      return;
    }

    const normalizedIdentifier =
      provider === 'phone'
        ? normalizePhoneIdentifier(rawIdentifier)
        : normalizeEmailIdentifier(rawIdentifier);
    if (!normalizedIdentifier) {
      res.status(400).json({
        error:
          provider === 'phone'
            ? 'Numéro de téléphone invalide.'
            : 'Adresse e-mail invalide.',
      });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`auth-restore-id:${provider}:${normalizedIdentifier}`)) {
      res.status(429).json({
        error: 'Trop de tentatives pour cet identifiant. Patientez une minute.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        error: 'Le mot de passe doit contenir entre 6 et 128 caractères.',
      });
      return;
    }
    if (!isValidOndesAccountCode(ondesCode) || syncKey.length < 6) {
      res.status(400).json({ error: 'Identifiant Ondes ou clé de synchronisation invalide.' });
      return;
    }

    const existingCred =
      provider === 'phone'
        ? findPhoneCredentialWithVariants(normalizedIdentifier)
        : authCredentialsByKey.get(`email:${normalizedIdentifier}`);
    if (existingCred) {
      res.status(409).json({
        error: 'Ce compte est déjà enregistré sur le serveur. Connectez-vous normalement.',
      });
      return;
    }

    const existingAccount = accountByCode.get(ondesCode);
    if (existingAccount && !syncKeyMatches(existingAccount.syncKey, syncKey)) {
      res.status(403).json({
        error: 'Restauration refusée : clé de synchronisation incorrecte.',
      });
      return;
    }

    const safeName =
      displayName.length >= 2 ? displayName : `Ondes-${ondesCode.slice(4)}`;
    const claimed = existingAccount
      ? ({ ok: true as const, account: existingAccount })
      : claimOrValidateAccount(ondesCode, safeName, syncKey, undefined, {
          allowDuplicateName: true,
        });
    if (!claimed.ok) {
      res.status(claimed.status).json({ error: claimed.error });
      return;
    }

    const now = Date.now();
    const safeAuthUid =
      /^ondes-(email|phone)-[a-zA-Z0-9_-]{8,64}$/.test(rawAuthUid)
        ? rawAuthUid
        : `ondes-${provider}-${crypto.randomUUID()}`;
    const { salt, hash } = hashPasswordScrypt(password);

    const account = claimed.account;
    account.authProvider = provider;
    account.authUid = safeAuthUid;
    if (provider === 'email') {
      account.authEmail = normalizedIdentifier;
    }
    account.createdAt = account.createdAt ?? now;
    account.updatedAt = now;

    const cred: ServerAuthCredential = {
      authUid: safeAuthUid,
      provider,
      identifier: normalizedIdentifier,
      passwordSalt: salt,
      passwordHash: hash,
      ondesCode: account.code,
      createdAt: now,
      updatedAt: now,
    };
    authCredentialsByKey.set(`${provider}:${normalizedIdentifier}`, cred);
    persistStateNow();
    res.json(buildAuthResponseForCredential(cred));
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        revokedAuthTokens.add(token);
      }
    }
    res.json({ ok: true });
  });

  // Enregistrer la session Google vérifiée pour comptabiliser et lier les comptes Google
  app.post('/api/auth/google/session', async (req, res) => {
    const body = req.body as {
      idToken?: string;
      ondesCode?: string;
      name?: string;
      nameUpdatedAt?: number;
      syncKey?: string;
    };
    const headerAuth = req.headers.authorization;
    const rawToken =
      typeof body?.idToken === 'string' && body.idToken.trim()
        ? body.idToken.trim()
        : typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
        ? headerAuth.slice(7).trim()
        : '';

    if (!rawToken) {
      res.status(401).json({ ok: false, error: 'Jeton Google manquant.' });
      return;
    }

    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Session Google invalide ou expirée.' });
      return;
    }

    const isOwner = Boolean(
      verified.email && verified.email === OWNER_EMAIL && verified.emailVerified
    );

    const cleanCode =
      typeof body?.ondesCode === 'string' ? body.ondesCode.trim().toUpperCase() : '';
    const cleanSyncKey = typeof body?.syncKey === 'string' ? body.syncKey.trim() : '';
    const bodyName =
      typeof body?.name === 'string' && body.name.trim().length >= 2
        ? body.name.trim().slice(0, 48)
        : '';
    const tokenRealName =
      verified.name && !isPlaceholderOndesName(verified.name)
        ? verified.name.trim().slice(0, 48)
        : '';
    const cleanName = !isPlaceholderOndesName(bodyName)
      ? bodyName
      : tokenRealName || bodyName || `Ondes-${cleanCode.slice(4) || 'USER'}`;
    const incomingNameUpdatedAt =
      typeof body?.nameUpdatedAt === 'number' && body.nameUpdatedAt > 0
        ? body.nameUpdatedAt
        : Date.now();

    if (cleanCode && cleanSyncKey.length >= 6) {
      const existing = accountByCode.get(cleanCode);
      if (existing) {
        if (
          timingSafeEqualStrings(existing.syncKey, cleanSyncKey) ||
          existing.authUid === verified.uid
        ) {
          existing.authProvider = 'google';
          existing.authUid = verified.uid;
          existing.authEmail = verified.email;
          if (cleanSyncKey.length >= 6 && existing.authUid === verified.uid) {
            existing.syncKey = cleanSyncKey;
          }
          existing.createdAt = existing.createdAt ?? existing.updatedAt ?? Date.now();

          if (
            !isPlaceholderOndesName(cleanName) &&
            (isPlaceholderOndesName(existing.name) ||
              incomingNameUpdatedAt >= (existing.nameUpdatedAt ?? 0))
          ) {
            const nextNorm = normalizeName(cleanName);
            if (
              existing.normalizedName !== nextNorm &&
              codeByNormalizedName.get(existing.normalizedName) === cleanCode
            ) {
              codeByNormalizedName.delete(existing.normalizedName);
            }
            existing.name = cleanName;
            existing.normalizedName = nextNorm;
            existing.nameUpdatedAt = Math.max(
              existing.nameUpdatedAt ?? 0,
              incomingNameUpdatedAt
            );
            if (!codeByNormalizedName.has(nextNorm)) {
              codeByNormalizedName.set(nextNorm, cleanCode);
            }
          }

          if (isOwner && !isCertificationActiveForCode(cleanCode).isPremium) {
            const now = Date.now();
            certificationByCode.set(cleanCode, {
              isPremium: true,
              certificationMethod: 'passcode',
              updatedAt: now,
            });
            existing.isPremium = true;
            existing.certificationMethod = 'passcode';
          }
          persistStateNow();
        }
      } else {
        const claimed = claimOrValidateAccount(
          cleanCode,
          cleanName,
          cleanSyncKey,
          isOwner ? true : undefined,
          {
            allowDuplicateName: true,
            incomingNameUpdatedAt,
          }
        );
        if (claimed.ok) {
          claimed.account.authProvider = 'google';
          claimed.account.authUid = verified.uid;
          claimed.account.authEmail = verified.email;
          claimed.account.createdAt = claimed.account.createdAt ?? Date.now();
          if (isOwner) {
            certificationByCode.set(cleanCode, {
              isPremium: true,
              certificationMethod: 'passcode',
              updatedAt: Date.now(),
            });
            claimed.account.isPremium = true;
            claimed.account.certificationMethod = 'passcode';
          }
          persistStateNow();
        }
      }
    }

    res.json({ ok: true, isOwner });
  });

  const buildOwnerUserStats = () => {
    pruneExpiredData();
    const now = Date.now();
    const last24hCutoff = now - 24 * 60 * 60 * 1000;
    const seenCodes = new Set<string>();
    const googleCodes = new Set<string>();
    const emailCodes = new Set<string>();
    const phoneCodes = new Set<string>();
    const localCodes = new Set<string>();
    const recent24hCodes = new Set<string>();

    for (const cred of authCredentialsByKey.values()) {
      const code = cred.ondesCode.trim().toUpperCase();
      if (!code || code === 'OND-GUIDE') continue;
      seenCodes.add(code);
      if (cred.provider === 'email') emailCodes.add(code);
      if (cred.provider === 'phone') phoneCodes.add(code);
      if (cred.createdAt >= last24hCutoff) recent24hCodes.add(code);
    }

    for (const acc of accountByCode.values()) {
      const code = acc.code.trim().toUpperCase();
      if (!code || code === 'OND-GUIDE') continue;
      seenCodes.add(code);
      if (acc.authProvider === 'google') {
        googleCodes.add(code);
      } else if (acc.authProvider === 'email') {
        emailCodes.add(code);
      } else if (acc.authProvider === 'phone') {
        phoneCodes.add(code);
      } else if (!emailCodes.has(code) && !phoneCodes.has(code)) {
        localCodes.add(code);
      }
      if ((acc.createdAt ?? acc.updatedAt) >= last24hCutoff) {
        recent24hCodes.add(code);
      }
    }

    const authenticatedCount = new Set<string>([
      ...googleCodes,
      ...emailCodes,
      ...phoneCodes,
    ]).size;

    let certifiedPremiumCount = 0;
    for (const code of seenCodes) {
      if (isCertificationActiveForCode(code).isPremium) {
        certifiedPremiumCount += 1;
      }
    }

    let activeStatusesCount = 0;
    for (const list of statusStore.values()) {
      activeStatusesCount += list.filter((s) => s.expiresAt > now).length;
    }

    const nonGoogleHashes = Array.from(seenCodes)
      .filter((code) => !googleCodes.has(code))
      .map((code) =>
        crypto
          .createHash('sha256')
          .update(`ondes-uid:${code}`)
          .digest('hex')
          .slice(0, 16)
      )
      .slice(-1000);

    const accountHashes = Array.from(seenCodes)
      .map((code) =>
        crypto
          .createHash('sha256')
          .update(`ondes-uid:${code}`)
          .digest('hex')
          .slice(0, 16)
      )
      .slice(-1000);

    return {
      ok: true,
      totalRegisteredUsers: seenCodes.size,
      authenticatedUsers: authenticatedCount,
      breakdown: {
        google: googleCodes.size,
        email: emailCodes.size,
        phone: phoneCodes.size,
        syncedProfiles: localCodes.size,
      },
      nonGoogleHashes,
      accountHashes,
      recent24hUsers: recent24hCodes.size,
      certifiedPremiumCount,
      activeStatusesCount,
      activeGroupsCount: groupsStore.size,
      serverTime: now,
    };
  };

  const authorizeOwnerRequest = async (
    req: express.Request,
    passcodeCandidate?: string
  ): Promise<{ ok: true } | { ok: false; status: number; error: string }> => {
    const headerAuth = req.headers.authorization;
    const rawIdToken =
      typeof req.headers['x-firebase-id-token'] === 'string'
        ? req.headers['x-firebase-id-token'].trim()
        : typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')
        ? headerAuth.slice(7).trim()
        : '';

    if (rawIdToken) {
      const verified = await verifyFirebaseIdToken(rawIdToken);
      if (
        verified &&
        verified.email === OWNER_EMAIL &&
        verified.emailVerified
      ) {
        return { ok: true };
      }

      const session = verifyAuthSessionToken(rawIdToken);
      if (session) {
        const sessionAcc = accountByCode.get(session.ondesCode);
        const ownerEmailCred = authCredentialsByKey.get(`email:${OWNER_EMAIL}`);
        if (
          sessionAcc?.authEmail?.trim().toLowerCase() === OWNER_EMAIL ||
          ownerEmailCred?.ondesCode === session.ondesCode
        ) {
          return { ok: true };
        }
      }
    }

    const rawOwnerCode =
      typeof req.headers['x-ondes-owner-code'] === 'string'
        ? req.headers['x-ondes-owner-code'].trim().toUpperCase()
        : '';
    if (rawOwnerCode) {
      const callerCheck = verifyCallerForCode(req, rawOwnerCode);
      if (callerCheck.ok) {
        const acc = accountByCode.get(rawOwnerCode);
        const ownerEmailCred = authCredentialsByKey.get(`email:${OWNER_EMAIL}`);
        if (
          acc?.authEmail?.trim().toLowerCase() === OWNER_EMAIL ||
          ownerEmailCred?.ondesCode === rawOwnerCode
        ) {
          return { ok: true };
        }
      }
    }

    if (passcodeCandidate && passcodeCandidate.trim()) {
      const ipKey = getClientIp(req);
      if (!checkCertRateLimit(`owner-stats:${ipKey}`)) {
        return {
          ok: false,
          status: 429,
          error: 'Trop de tentatives. Patientez 1 minute.',
        };
      }
      if (isValidCertificationPasscode(passcodeCandidate)) {
        return { ok: true };
      }
      return {
        ok: false,
        status: 403,
        error: 'Code propriétaire incorrect.',
      };
    }

    return {
      ok: false,
      status: rawIdToken ? 403 : 401,
      error: 'Accès réservé au propriétaire de l’application.',
    };
  };

  app.get('/api/owner/stats', async (req, res) => {
    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(buildOwnerUserStats());
  });

  app.post('/api/owner/stats', async (req, res) => {
    const body = req.body as { passcode?: string };
    const authResult = await authorizeOwnerRequest(
      req,
      typeof body?.passcode === 'string' ? body.passcode : undefined
    );
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(buildOwnerUserStats());
  });

  app.get('/api/urgent-notice', (_req, res) => {
    const now = Date.now();
    if (!latestUrgentNotice || latestUrgentNotice.expiresAt <= now) {
      latestUrgentNotice = null;
      res.json({ notice: null });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ notice: latestUrgentNotice });
  });

  app.post('/api/owner/urgent-notify', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkCertRateLimit(`owner-urgent:${ipKey}`)) {
      res.status(429).json({
        ok: false,
        error: 'Trop de tentatives. Patientez quelques instants.',
      });
      return;
    }

    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const body = req.body as {
      title?: string;
      message?: string;
      announcementId?: string;
      extraSubscriptions?: Array<{
        endpoint?: string;
        p256dh?: string;
        auth?: string;
      }>;
    };

    const rawTitle =
      typeof body?.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : 'Ondes · Mise à jour importante';
    const rawMessage =
      typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 280)
        : 'Ouvrez Ondes pendant quelques instants pour synchroniser votre compte et vos messages.';
    const announcementId =
      typeof body?.announcementId === 'string' &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(body.announcementId.trim())
        ? body.announcementId.trim()
        : `urgent-${Date.now()}`;

    const now = Date.now();
    const notice: ServerUrgentNotice = {
      id: announcementId,
      title: rawTitle,
      message: rawMessage,
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
    };
    latestUrgentNotice = notice;

    // Diffuser immédiatement par WebSocket à toutes les sessions actives
    let activeSockets = 0;
    const wsFrame = JSON.stringify({
      type: 'owner:urgent_notice',
      notice,
    });
    for (const sockets of wsClientsByCode.values()) {
      for (const client of sockets) {
        if (client.readyState === 1) {
          try {
            client.send(wsFrame);
            activeSockets += 1;
          } catch {
            // ignore dead socket
          }
        }
      }
    }

    // Collecter tous les abonnements Web Push uniques (serveur + cloud Firestore)
    const uniqueSubs = new Map<string, PushSubscriptionRecord>();
    for (const list of pushSubscriptionsByCode.values()) {
      for (const sub of list) {
        if (isValidExternalPushEndpoint(sub.endpoint)) {
          uniqueSubs.set(sub.endpoint, sub);
        }
      }
    }
    if (Array.isArray(body?.extraSubscriptions)) {
      for (const item of body.extraSubscriptions.slice(0, 500)) {
        const endpoint =
          typeof item?.endpoint === 'string' ? item.endpoint.trim() : '';
        const p256dh =
          typeof item?.p256dh === 'string' ? item.p256dh.trim() : '';
        const authKey = typeof item?.auth === 'string' ? item.auth.trim() : '';
        if (
          isValidExternalPushEndpoint(endpoint) &&
          p256dh.length >= 16 &&
          p256dh.length <= 256 &&
          authKey.length >= 8 &&
          authKey.length <= 128 &&
          !uniqueSubs.has(endpoint)
        ) {
          uniqueSubs.set(endpoint, {
            endpoint,
            expirationTime: null,
            keys: { p256dh, auth: authKey },
            updatedAt: now,
          });
        }
      }
    }

    let deliveredPush = 0;
    if (webPushConfigured && uniqueSubs.size > 0) {
      const payloadJson = JSON.stringify({
        title: rawTitle,
        body: rawMessage,
        tag: `ondes-urgent-${announcementId}`,
        url: '/',
        type: 'urgent',
      });
      const expiredEndpoints = new Set<string>();
      await Promise.all(
        Array.from(uniqueSubs.values()).map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                expirationTime: sub.expirationTime ?? null,
                keys: sub.keys,
              },
              payloadJson,
              { TTL: 86400, urgency: 'high' }
            );
            deliveredPush += 1;
          } catch (err) {
            const statusCode =
              typeof err === 'object' && err !== null && 'statusCode' in err
                ? Number((err as { statusCode?: number }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              expiredEndpoints.add(sub.endpoint);
            }
          }
        })
      );

      if (expiredEndpoints.size > 0) {
        for (const [k, list] of pushSubscriptionsByCode.entries()) {
          const remaining = list.filter(
            (s) => !expiredEndpoints.has(s.endpoint)
          );
          if (remaining.length > 0) {
            pushSubscriptionsByCode.set(k, remaining);
          } else {
            pushSubscriptionsByCode.delete(k);
          }
        }
      }
    }

    schedulePersist();
    res.json({
      ok: true,
      notice,
      targetedSubscriptions: uniqueSubs.size,
      deliveredPush,
      activeSockets,
    });
  });

  const normalizeOwnerTargetOndesCode = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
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
  };

  const resolveServerAccountSummary = (targetCode: string) => {
    const acc = accountByCode.get(targetCode);
    const dirEntry = hydratedDirectoryByCode.get(targetCode);
    let credProvider: 'email' | 'phone' | undefined;
    let hasCred = false;
    for (const cred of authCredentialsByKey.values()) {
      if (cred.ondesCode.trim().toUpperCase() === targetCode) {
        hasCred = true;
        credProvider = cred.provider;
        break;
      }
    }
    const found = Boolean(acc || dirEntry || hasCred);
    const resolvedName =
      acc?.name?.trim() ||
      dirEntry?.name?.trim() ||
      (found ? `Ondes-${targetCode.slice(4)}` : '');
    return {
      found,
      acc,
      dirEntry,
      authProvider: acc?.authProvider ?? credProvider ?? null,
      resolvedName,
    };
  };

  app.post('/api/owner/certification/lookup', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkCertRateLimit(`owner-cert-lookup:${ipKey}`)) {
      res.status(429).json({
        ok: false,
        error: 'Trop de vérifications. Patientez quelques instants.',
      });
      return;
    }

    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const body = req.body as { targetCode?: string; code?: string };
    const targetCode = normalizeOwnerTargetOndesCode(
      body?.targetCode ?? body?.code
    );
    if (!targetCode) {
      res.status(400).json({
        ok: false,
        error: 'Code OND invalide (ex : OND-4K9P).',
      });
      return;
    }

    const summary = resolveServerAccountSummary(targetCode);
    const certStatus = isCertificationActiveForCode(targetCode);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      found: summary.found,
      code: targetCode,
      name: summary.found ? summary.resolvedName : null,
      authProvider: summary.authProvider,
      isPremium: certStatus.isPremium,
      certRevoked: Boolean(certStatus.revoked),
      badgeVisible: certStatus.isPremium && !summary.acc?.badgeHidden,
      certificationMethod: certStatus.isPremium
        ? certStatus.certificationMethod ?? null
        : null,
      premiumExpiresAt: certStatus.isPremium
        ? certStatus.premiumExpiresAt ?? null
        : null,
    });
  });

  app.post('/api/owner/certification/set', async (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkCertRateLimit(`owner-cert-set:${ipKey}`)) {
      res.status(429).json({
        ok: false,
        error: 'Trop de modifications. Patientez quelques instants.',
      });
      return;
    }

    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const body = req.body as {
      targetCode?: string;
      grant?: boolean;
      confirmedFromCloud?: boolean;
      fallbackName?: string;
    };
    const targetCode = normalizeOwnerTargetOndesCode(body?.targetCode);
    if (!targetCode) {
      res.status(400).json({
        ok: false,
        error: 'Code OND invalide (ex : OND-4K9P).',
      });
      return;
    }
    if (typeof body?.grant !== 'boolean') {
      res.status(400).json({
        ok: false,
        error: 'Action de certification invalide.',
      });
      return;
    }

    const summary = resolveServerAccountSummary(targetCode);
    if (!summary.found && !body?.confirmedFromCloud) {
      res.status(404).json({
        ok: false,
        error: `Aucun compte Ondes trouvé pour le code ${targetCode}.`,
      });
      return;
    }

    const now = Date.now();
    const grant = body.grant;
    const cleanFallbackName =
      typeof body?.fallbackName === 'string' && body.fallbackName.trim()
        ? body.fallbackName.trim().slice(0, 48)
        : `Ondes-${targetCode.slice(4)}`;
    const displayName = summary.resolvedName || cleanFallbackName;

    if (grant) {
      certificationByCode.set(targetCode, {
        isPremium: true,
        certificationMethod: 'passcode',
        revoked: false,
        updatedAt: now,
      });
      if (summary.acc) {
        summary.acc.isPremium = true;
        summary.acc.badgeHidden = false;
        summary.acc.certificationMethod = 'passcode';
        summary.acc.premiumExpiresAt = undefined;
        summary.acc.updatedAt = now;
      }
      if (summary.dirEntry) {
        summary.dirEntry.isPremium = true;
        summary.dirEntry.updatedAt = now;
      }

      pushToUserSockets(targetCode, {
        type: 'certification:updated',
        isPremium: true,
        badgeVisible: true,
        certificationMethod: 'passcode',
        premiumExpiresAt: null,
      });

      void sendWebPushToCode(targetCode, {
        title: 'Ondes Premium activé',
        body: 'Votre badge certifié a été attribué par Ondes.',
        tag: `cert-owner-${targetCode}-${now}`,
        url: '/',
        type: 'certification',
      });
    } else {
      certificationByCode.set(targetCode, {
        isPremium: false,
        certificationMethod: 'passcode',
        revoked: true,
        updatedAt: now,
      });
      if (summary.acc) {
        summary.acc.isPremium = false;
        summary.acc.badgeHidden = false;
        summary.acc.certificationMethod = undefined;
        summary.acc.premiumExpiresAt = undefined;
        summary.acc.appTheme = 'emerald';
        summary.acc.updatedAt = now;
      }
      if (summary.dirEntry) {
        summary.dirEntry.isPremium = false;
        summary.dirEntry.updatedAt = now;
      }

      pushToUserSockets(targetCode, {
        type: 'certification:updated',
        isPremium: false,
        badgeVisible: false,
        certificationMethod: null,
        premiumExpiresAt: null,
      });

      void sendWebPushToCode(targetCode, {
        title: 'Certification Ondes retirée',
        body: 'Le badge certifié de votre compte Ondes a été retiré.',
        tag: `cert-owner-revoke-${targetCode}-${now}`,
        url: '/',
        type: 'certification',
      });
    }

    persistStateNow();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      code: targetCode,
      name: displayName,
      isPremium: grant,
      certificationMethod: grant ? 'passcode' : null,
      serverTime: now,
    });
  });

  app.post('/api/owner/rencontre/remove', async (req, res) => {
    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }

    const body = req.body as { targetCode?: string; fallbackName?: string };
    const targetCode = normalizeOwnerTargetOndesCode(body?.targetCode);
    if (!targetCode) {
      res.status(400).json({ ok: false, error: 'Code OND invalide.' });
      return;
    }

    const now = Date.now();
    const acc = accountByCode.get(targetCode);
    if (acc) {
      acc.rencontreVisible = false;
      acc.updatedAt = now;
    }
    const stub = hydratedDirectoryByCode.get(targetCode);
    if (stub) {
      stub.rencontreVisible = false;
      stub.updatedAt = now;
    } else {
      const cleanName =
        typeof body?.fallbackName === 'string' && body.fallbackName.trim()
          ? body.fallbackName.trim().slice(0, 48)
          : acc?.name ?? `Ondes-${targetCode.slice(4)}`;
      hydratedDirectoryByCode.set(targetCode, {
        code: targetCode,
        name: cleanName,
        isPremium: Boolean(acc?.isPremium),
        rencontreVisible: false,
        updatedAt: now,
      });
    }

    persistStateNow();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, code: targetCode });
  });

  // Configuration STUN / TURN dynamique pour des appels WebRTC fiables sur 4G/5G et NAT stricts
  app.get('/api/rtc/ice-servers', (req, res) => {
    const iceServers: Array<{
      urls: string | string[];
      username?: string;
      credential?: string;
    }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
    ];

    const turnUrlsRaw = process.env.TURN_URLS?.trim() || '';
    const turnUrls = turnUrlsRaw
      ? turnUrlsRaw
          .split(',')
          .map((u) => u.trim())
          .filter(Boolean)
      : [];

    let turnConfigured = false;
    if (turnUrls.length > 0) {
      const sharedSecret = process.env.TURN_SHARED_SECRET?.trim() || '';
      const staticUser = process.env.TURN_USERNAME?.trim() || '';
      const staticCred = process.env.TURN_CREDENTIAL?.trim() || '';
      const rawCode = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
      const callerVerified = rawCode ? verifyCallerForCode(req, rawCode).ok : false;

      if (sharedSecret && callerVerified) {
        const expiry = Math.floor(Date.now() / 1000) + 12 * 3600;
        const username = `${expiry}:${rawCode}`;
        const credential = crypto
          .createHmac('sha1', sharedSecret)
          .update(username)
          .digest('base64');
        iceServers.push({
          urls: turnUrls,
          username,
          credential,
        });
        turnConfigured = true;
      } else if (staticUser && staticCred) {
        iceServers.push({
          urls: turnUrls,
          username: staticUser,
          credential: staticCred,
        });
        turnConfigured = true;
      }
    }

    res.json({ iceServers, turnConfigured });
  });

  // Notifications Web Push (VAPID) en arrière-plan même lorsque l'app est fermée
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({
      enabled: webPushConfigured && Boolean(vapidPublicKey),
      publicKey: webPushConfigured ? vapidPublicKey : null,
    });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const body = req.body as {
      code?: string;
      subscription?: {
        endpoint?: string;
        expirationTime?: number | null;
        keys?: { p256dh?: string; auth?: string };
      };
    };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const sub = body?.subscription;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
    const authKey = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

    const validHttps = isValidExternalPushEndpoint(endpoint);

    if (!validHttps || p256dh.length < 16 || authKey.length < 8) {
      res.status(400).json({ error: 'Abonnement Push invalide.' });
      return;
    }

    const existing = pushSubscriptionsByCode.get(code) ?? [];
    const filtered = existing.filter((s) => s.endpoint !== endpoint);
    filtered.push({
      endpoint,
      expirationTime: sub?.expirationTime ?? null,
      keys: { p256dh, auth: authKey },
      updatedAt: Date.now(),
    });
    pushSubscriptionsByCode.set(code, filtered.slice(-5));
    schedulePersist();
    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const body = req.body as { code?: string; endpoint?: string };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
    if (!endpoint) {
      pushSubscriptionsByCode.delete(code);
    } else {
      const remaining = (pushSubscriptionsByCode.get(code) ?? []).filter(
        (s) => s.endpoint !== endpoint
      );
      if (remaining.length > 0) {
        pushSubscriptionsByCode.set(code, remaining);
      } else {
        pushSubscriptionsByCode.delete(code);
      }
    }
    schedulePersist();
    res.json({ ok: true });
  });

  app.post('/api/push/test', async (req, res) => {
    const body = req.body as { code?: string };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (!webPushConfigured) {
      res.status(503).json({ error: 'Service Push non disponible sur ce serveur.' });
      return;
    }
    const subs = pushSubscriptionsByCode.get(code) ?? [];
    if (subs.length === 0) {
      res.status(404).json({
        error: 'Aucun abonnement Push actif trouvé pour cet appareil.',
      });
      return;
    }
    const sent = await sendWebPushToCode(code, {
      title: 'Ondes',
      body: 'Les notifications Push en arrière-plan sont actives sur cet appareil.',
      tag: `ondes-test-${Date.now()}`,
      url: '/',
      type: 'test',
    });
    if (sent === 0) {
      res.status(502).json({
        error: 'Impossible d’envoyer le test Push au navigateur.',
      });
      return;
    }
    res.json({ ok: true, sent });
  });

  // Vérification d'unicité du nom
  app.get('/api/accounts/check-name', (req, res) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name : '';
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const cleanCode = rawCode.trim().toUpperCase();
    const norm = normalizeName(rawName);

    if (!norm || norm.length < 2) {
      res.json({
        available: false,
        reason: 'Minimum 2 caractères requis.',
      });
      return;
    }

    const ownerCode = codeByNormalizedName.get(norm);
    if (ownerCode && ownerCode !== cleanCode) {
      res.json({
        available: false,
        reason: 'Ce nom est déjà utilisé par un autre compte.',
      });
      return;
    }

    res.json({ available: true });
  });

  // Certification Badge / Ondes Premium (code secret ou Mobile Money 1 500 FCFA/mois)
  app.get('/api/premium/status', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Code Ondes manquant.' });
      return;
    }

    const active = isCertificationActiveForCode(code);
    const acc = accountByCode.get(code);
    const isOwnerCaller = verifyCallerForCode(req, code).ok;
    const latestReq = isOwnerCaller
      ? [...certificationRequestStore].reverse().find((r) => r.code === code) ?? null
      : null;

    res.json({
      isPremium: active.isPremium,
      certExpired: Boolean(active.expired),
      certRevoked: Boolean(active.revoked),
      badgeVisible: active.isPremium && !acc?.badgeHidden,
      certificationMethod: active.isPremium
        ? active.certificationMethod ?? null
        : null,
      premiumExpiresAt: active.isPremium
        ? active.premiumExpiresAt ?? null
        : null,
      appTheme:
        active.isPremium && acc?.appTheme && isValidServerAppTheme(acc.appTheme)
          ? acc.appTheme
          : 'emerald',
      request: latestReq,
      priceFcfa: CERTIFICATION_PRICE_FCFA,
      momoNumber: CERTIFICATION_MOMO_NUMBER,
    });
  });

  app.post('/api/premium/theme', (req, res) => {
    const body = req.body as {
      code?: string;
      appTheme?: string;
    };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const appTheme = body?.appTheme;

    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }

    if (!isValidServerAppTheme(appTheme)) {
      res.status(400).json({ ok: false, error: 'Thème invalide.' });
      return;
    }

    const active = isCertificationActiveForCode(code);
    if (appTheme !== 'emerald' && !active.isPremium) {
      res.status(403).json({
        ok: false,
        error: 'Ondes Premium requis pour appliquer un thème personnalisé.',
      });
      return;
    }

    const acc = accountByCode.get(code);
    if (acc) {
      acc.appTheme = appTheme;
      acc.updatedAt = Date.now();
      schedulePersist();
    }

    pushToUserSockets(code, {
      type: 'theme:updated',
      appTheme,
    });

    res.json({ ok: true, appTheme });
  });

  app.post('/api/premium/verify-code', (req, res) => {
    const ipKey = getClientIp(req);
    const body = req.body as {
      code?: string;
      passcode?: string;
    };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';

    if (!checkCertRateLimit(`${ipKey}:${code}`)) {
      res.status(429).json({
        ok: false,
        error: 'Trop de tentatives. Patientez 1 minute avant de réessayer.',
      });
      return;
    }

    if (!code || !passcode.trim()) {
      res.status(400).json({
        ok: false,
        error: 'Saisissez le code de certification.',
      });
      return;
    }

    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }

    if (!isValidCertificationPasscode(passcode)) {
      res.status(403).json({
        ok: false,
        error: `Code de certification incorrect. Sans code, réglez ${CERTIFICATION_PRICE_FCFA} FCFA/mois via Mobile Money au ${CERTIFICATION_MOMO_NUMBER}.`,
      });
      return;
    }

    const now = Date.now();
    certificationByCode.set(code, {
      isPremium: true,
      certificationMethod: 'passcode',
      updatedAt: now,
    });
    const acc = accountByCode.get(code);
    if (acc) {
      acc.isPremium = true;
      acc.badgeHidden = false;
      acc.certificationMethod = 'passcode';
      acc.premiumExpiresAt = undefined;
      acc.updatedAt = now;
    }
    persistStateNow();

    res.json({
      ok: true,
      isPremium: true,
      certificationMethod: 'passcode',
      serverTime: now,
    });
  });

  app.post('/api/premium/mobile-money-request', (req, res) => {
    const body = req.body as {
      code?: string;
      name?: string;
      payerPhone?: string;
      transactionRef?: string;
    };
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const name =
      typeof body?.name === 'string' ? body.name.trim().slice(0, 64) : code;
    const payerPhone =
      typeof body?.payerPhone === 'string'
        ? body.payerPhone.trim().slice(0, 32)
        : '';
    const transactionRef =
      typeof body?.transactionRef === 'string'
        ? body.transactionRef.trim().slice(0, 64)
        : '';

    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, error: authCheck.error });
      return;
    }

    if (!code || payerPhone.replace(/\D/g, '').length < 7 || transactionRef.length < 4) {
      res.status(400).json({
        ok: false,
        error:
          'Indiquez votre numéro Mobile Money et la référence de transaction reçue par SMS.',
      });
      return;
    }

    const now = Date.now();
    const record: CertificationRequestRecord = {
      id: `momo-${crypto.randomUUID()}`,
      code,
      name: name || code,
      payerPhone,
      transactionRef,
      amountFcfa: CERTIFICATION_PRICE_FCFA,
      targetMomoNumber: CERTIFICATION_MOMO_NUMBER,
      status: 'pending',
      submittedAt: now,
    };
    certificationRequestStore.push(record);
    if (certificationRequestStore.length > 250) {
      certificationRequestStore.splice(0, certificationRequestStore.length - 250);
    }
    schedulePersist();

    res.json({
      ok: true,
      request: record,
      momoNumber: CERTIFICATION_MOMO_NUMBER,
      priceFcfa: CERTIFICATION_PRICE_FCFA,
    });
  });

  app.post('/api/premium/admin/requests', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkCertRateLimit(`admin:${ipKey}`)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez 1 minute.' });
      return;
    }
    const body = req.body as { passcode?: string };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    if (!isValidCertificationPasscode(passcode)) {
      res.status(403).json({ error: 'Code administrateur incorrect.' });
      return;
    }
    const requests = [...certificationRequestStore].sort(
      (a, b) => b.submittedAt - a.submittedAt
    );
    res.json({ ok: true, requests });
  });

  app.post('/api/premium/admin/review', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkCertRateLimit(`admin-review:${ipKey}`)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez 1 minute.' });
      return;
    }
    const body = req.body as {
      passcode?: string;
      requestId?: string;
      action?: 'approve' | 'reject';
    };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    if (!isValidCertificationPasscode(passcode)) {
      res.status(403).json({ error: 'Code administrateur incorrect.' });
      return;
    }
    const reqItem = certificationRequestStore.find(
      (r) => r.id === body?.requestId
    );
    if (!reqItem) {
      res.status(404).json({ error: 'Demande Mobile Money introuvable.' });
      return;
    }
    const now = Date.now();
    if (body?.action === 'approve') {
      const expiresAt = now + CERTIFICATION_DURATION_MS;
      reqItem.status = 'approved';
      reqItem.reviewedAt = now;
      reqItem.expiresAt = expiresAt;
      certificationByCode.set(reqItem.code, {
        isPremium: true,
        certificationMethod: 'mobile_money',
        premiumExpiresAt: expiresAt,
        updatedAt: now,
      });
      const acc = accountByCode.get(reqItem.code);
      if (acc) {
        acc.isPremium = true;
        acc.badgeHidden = false;
        acc.certificationMethod = 'mobile_money';
        acc.premiumExpiresAt = expiresAt;
        acc.updatedAt = now;
      }
      pushToUserSockets(reqItem.code, {
        type: 'certification:updated',
        isPremium: true,
        badgeVisible: true,
        certificationMethod: 'mobile_money',
        premiumExpiresAt: expiresAt,
        request: reqItem,
      });
      void sendWebPushToCode(reqItem.code, {
        title: 'Ondes Premium activé',
        body: 'Votre paiement Mobile Money est validé · Badge certifié actif.',
        tag: `cert-${reqItem.id}`,
        url: '/',
        type: 'certification',
      });
    } else if (body?.action === 'reject') {
      reqItem.status = 'rejected';
      reqItem.reviewedAt = now;
      pushToUserSockets(reqItem.code, {
        type: 'certification:updated',
        isPremium: isCertificationActiveForCode(reqItem.code).isPremium,
        request: reqItem,
      });
      void sendWebPushToCode(reqItem.code, {
        title: 'Ondes Premium',
        body: 'Votre demande Mobile Money a été refusée. Vérifiez la référence dans Premium.',
        tag: `cert-${reqItem.id}`,
        url: '/',
        type: 'certification',
      });
    } else {
      res.status(400).json({ error: 'Action invalide.' });
      return;
    }
    persistStateNow();
    res.json({ ok: true, request: reqItem });
  });

  // Enregistrement / renommage unique d'un compte
  app.post('/api/accounts/claim', (req, res) => {
    const body = req.body as {
      code?: string;
      name?: string;
      syncKey?: string;
      isPremium?: boolean;
    };
    if (
      typeof body?.code !== 'string' ||
      typeof body?.name !== 'string' ||
      typeof body?.syncKey !== 'string'
    ) {
      res.status(400).json({ error: 'Paramètres de compte incomplets.' });
      return;
    }

    const cleanCode = body.code.trim().toUpperCase();
    const existingAcc = accountByCode.get(cleanCode);
    const keepSameName = Boolean(
      existingAcc && existingAcc.normalizedName === normalizeName(body.name)
    );
    const certActive = isCertificationActiveForCode(cleanCode);
    const allowedPremium =
      body.isPremium === false ? false : certActive.isPremium ? Boolean(body.isPremium) : undefined;

    const result = claimOrValidateAccount(
      body.code,
      body.name,
      body.syncKey,
      allowedPremium,
      keepSameName ? { allowDuplicateName: true } : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (certActive.isPremium && typeof body.isPremium === 'boolean') {
      result.account.badgeHidden = !body.isPremium;
      schedulePersist();
    }

    res.json({
      ok: true,
      code: result.account.code,
      name: result.account.name,
      isPremium: certActive.isPremium && !result.account.badgeHidden,
      serverTime: Date.now(),
    });
  });

  // Lier un second appareil / application à un compte existant
  app.post('/api/accounts/link', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`link:${ipKey}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques instants avant de réessayer.',
      });
      return;
    }
    const body = req.body as { code?: string; syncKey?: string };
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const syncKey = typeof body?.syncKey === 'string' ? body.syncKey.trim() : '';

    if (!code || !syncKey) {
      res.status(400).json({ error: 'Code Ondes et clé de synchronisation requis.' });
      return;
    }
    if (!checkAuthIdentifierRateLimit(`link-code:${code}`)) {
      res.status(429).json({
        error: 'Trop de tentatives sur ce code. Patientez une minute.',
      });
      return;
    }

    const account = accountByCode.get(code);
    if (!account) {
      res.status(404).json({
        error:
          "Aucun compte synchronisé trouvé pour ce code. Connectez d'abord le premier appareil à internet une fois pour l'enregistrer.",
      });
      return;
    }

    if (!syncKeyMatches(account.syncKey, syncKey)) {
      res.status(403).json({ error: 'Clé de synchronisation incorrecte.' });
      return;
    }

    pruneExpiredData();
    const myStatuses = (statusStore.get(code) ?? []).filter(
      (s) => s.expiresAt > Date.now()
    );
    const contactCodes = account.contacts.map((c) => c.code.toUpperCase());
    const contactStatuses = contactCodes.flatMap((cCode) =>
      (statusStore.get(cCode) ?? []).filter((s) => s.expiresAt > Date.now())
    );

    const cert = isCertificationActiveForCode(code);
    const latestReq =
      [...certificationRequestStore].reverse().find((r) => r.code === code) ?? null;

    res.json({
      profile: {
        code: account.code,
        name: account.name,
        nameUpdatedAt: account.nameUpdatedAt ?? account.updatedAt,
        syncKey: account.syncKey,
        isPremium: cert.isPremium && !account.badgeHidden,
        certExpired: Boolean(cert.expired),
        badgeVisible: cert.isPremium && !account.badgeHidden,
        certificationMethod: cert.certificationMethod ?? null,
        premiumExpiresAt: cert.premiumExpiresAt ?? null,
        appTheme:
          cert.isPremium && account.appTheme && isValidServerAppTheme(account.appTheme)
            ? account.appTheme
            : 'emerald',
        avatarData: account.avatarData,
        premiumRequest: latestReq,
      },
      contacts: account.contacts.map(enrichContactForResponse),
      messages: sanitizeMessagesForAccountResponse(code, account.messages),
      statuses: [...myStatuses, ...contactStatuses],
      serverTime: Date.now(),
    });
  });

  const computeAccountServerTag = (account: AccountRecord, now: number): string => {
    const cert = isCertificationActiveForCode(account.code);
    const latestReq =
      [...certificationRequestStore].reverse().find((r) => r.code === account.code) ??
      null;
    const contactPart = account.contacts
      .map((c) => {
        const liveBadge = c.isGroup ? undefined : resolveLiveContactBadge(c.code);
        const effPremium = liveBadge !== undefined ? liveBadge : Boolean(c.isPremium);
        return `${c.code}:${c.name}:${c.lastMessageAt}:${c.pinnedMessageId ?? ''}:${
          c.members?.length ?? 0
        }:${effPremium ? 1 : 0}:${c.avatarData?.length ?? 0}`;
      })
      .join('|');
    const msgPart = account.messages
      .map((m) => {
        const reactCount = m.reactions
          ? Object.values(m.reactions).reduce((a, r) => a + r.length, 0)
          : 0;
        const voteCount = m.poll
          ? m.poll.options.reduce((a, o) => a + (o.votes?.length ?? 0), 0)
          : 0;
        return `${m.id}:${m.status}:${m.editedAt ?? 0}:${
          m.deletedForEveryone ? 1 : 0
        }:${reactCount}:${voteCount}`;
      })
      .join('|');
    const statusCodes = [
      account.code,
      ...account.contacts.map((c) => c.code.toUpperCase()),
    ];
    const statusPart = statusCodes
      .flatMap((cCode) =>
        (statusStore.get(cCode) ?? [])
          .filter((s) => s.expiresAt > now)
          .map((s) => `${s.id}:${s.likes?.length ?? 0}:${s.views?.length ?? 0}`)
      )
      .join('|');
    let acceptedInvCount = 0;
    for (const inv of friendInvitationsStore.values()) {
      if (
        inv.status === 'accepted' &&
        (inv.fromCode === account.code || inv.toCode === account.code)
      ) {
        acceptedInvCount += 1;
      }
    }
    const raw = [
      account.name,
      account.nameUpdatedAt ?? 0,
      cert.isPremium ? 1 : 0,
      cert.expired ? 1 : 0,
      cert.revoked ? 1 : 0,
      account.badgeHidden ? 1 : 0,
      cert.certificationMethod ?? '',
      cert.premiumExpiresAt ?? 0,
      account.appTheme ?? 'emerald',
      account.avatarData?.length ?? 0,
      account.bio ?? '',
      account.city ?? '',
      account.mood ?? '',
      (account.interests ?? []).join(','),
      account.rencontreVisible !== false ? 1 : 0,
      latestReq?.status ?? '',
      acceptedInvCount,
      contactPart,
      msgPart,
      statusPart,
    ].join('#');
    return crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16);
  };

  // Synchronisation multi-appareils pour un même compte
  app.post('/api/accounts/sync', (req, res) => {
    const body = req.body as {
      code?: string;
      name?: string;
      nameUpdatedAt?: number;
      syncKey?: string;
      isPremium?: boolean;
      appTheme?: string;
      avatarData?: string;
      bio?: string;
      city?: string;
      interests?: string[];
      mood?: string;
      rencontreVisible?: boolean;
      skipPayload?: boolean;
      knownServerBootId?: string;
      knownServerTag?: string;
      contacts?: Array<ServerContactItem & { wallpaperData?: string }>;
      messages?: ServerChatMessageItem[];
      statuses?: ServerStatusItem[];
    };

    if (
      typeof body?.code !== 'string' ||
      typeof body?.name !== 'string' ||
      typeof body?.syncKey !== 'string'
    ) {
      res.status(400).json({ error: 'Requête de synchronisation invalide.' });
      return;
    }

    const cleanCode = body.code.trim().toUpperCase();
    const certActive = isCertificationActiveForCode(cleanCode);
    const allowedPremium =
      body.isPremium === false ? false : certActive.isPremium ? Boolean(body.isPremium) : undefined;

    const claim = claimOrValidateAccount(
      body.code,
      body.name,
      body.syncKey,
      allowedPremium,
      {
        allowDuplicateName: true,
        incomingNameUpdatedAt:
          typeof body.nameUpdatedAt === 'number' ? body.nameUpdatedAt : undefined,
      }
    );
    if (!claim.ok) {
      res.status(claim.status).json({ error: claim.error });
      return;
    }

    const account = claim.account;
    const now = Date.now();
    const callerDeviceId =
      typeof req.headers['x-ondes-device-id'] === 'string'
        ? req.headers['x-ondes-device-id'].trim().slice(0, 64)
        : undefined;

    if (body.skipPayload === true) {
      if (body.knownServerBootId !== SERVER_BOOT_ID) {
        res.json({
          needsFullSync: true,
          serverBootId: SERVER_BOOT_ID,
          serverTime: now,
        });
        return;
      }
      const currentTag = computeAccountServerTag(account, now);
      account.lastSeenAt = now;
      lastSeenByCode.set(account.code.toUpperCase(), now);
      if (body.knownServerTag && body.knownServerTag === currentTag) {
        res.json({
          unchanged: true,
          serverBootId: SERVER_BOOT_ID,
          serverTag: currentTag,
          serverTime: now,
        });
        return;
      }
    }

    // Vérifier avant toute écriture si des pièces jointes omises existent bien en mémoire serveur
    if (Array.isArray(body.messages)) {
      const existingById = new Map(account.messages.map((m) => [m.id, m]));
      for (const m of body.messages) {
        if (m && m.attachmentData === '__OMITTED_CACHED__') {
          const prev = existingById.get(m.id);
          if (body.knownServerBootId !== SERVER_BOOT_ID || !prev?.attachmentData) {
            res.json({
              needsFullSync: true,
              serverBootId: SERVER_BOOT_ID,
              serverTime: now,
            });
            return;
          }
          m.attachmentData = prev.attachmentData;
        }
      }
    }
    if (Array.isArray(body.statuses)) {
      const existingStById = new Map(
        (statusStore.get(account.code) ?? []).map((s) => [s.id, s])
      );
      for (const s of body.statuses) {
        if (s && s.mediaData === '__OMITTED_CACHED__') {
          const prevSt = existingStById.get(s.id);
          if (body.knownServerBootId !== SERVER_BOOT_ID || !prevSt?.mediaData) {
            res.json({
              needsFullSync: true,
              serverBootId: SERVER_BOOT_ID,
              serverTime: now,
            });
            return;
          }
          s.mediaData = prevSt.mediaData;
        }
      }
    }

    let serverStateMutated = false;

    // Fusionner les contacts
    const contactMap = new Map<string, ServerContactItem>();
    for (const c of account.contacts) {
      contactMap.set(c.code.toUpperCase(), c);
    }
    if (Array.isArray(body.contacts)) {
      for (const rawC of body.contacts) {
        if (!rawC?.code) continue;
        const c: ServerContactItem = { ...rawC };
        delete (c as { wallpaperData?: unknown }).wallpaperData;
        const cCode = c.code.toUpperCase();
        const prev = contactMap.get(cCode);
        if (!prev) {
          const liveBadge = c.isGroup ? undefined : resolveLiveContactBadge(cCode);
          contactMap.set(cCode, {
            ...c,
            code: cCode,
            avatarData: sanitizeAvatarData(c.avatarData),
            isPremium: c.isGroup
              ? undefined
              : liveBadge !== undefined
              ? liveBadge
              : Boolean(c.isPremium),
          });
          serverStateMutated = true;
        } else {
          const mergedMembers =
            Array.isArray(c.members) && c.members.length >= (prev.members?.length ?? 0)
              ? c.members
              : prev.members;
          const peerAcc = accountByCode.get(cCode);
          const liveBadge = c.isGroup || prev.isGroup ? undefined : resolveLiveContactBadge(cCode);
          const nextContact: ServerContactItem = {
            ...prev,
            name: c.name || prev.name,
            note: c.note ?? prev.note,
            themeTone: c.themeTone ?? prev.themeTone,
            pinnedMessageId:
              c.pinnedMessageId !== undefined ? c.pinnedMessageId : prev.pinnedMessageId,
            avatarData:
              sanitizeAvatarData(c.avatarData) ??
              peerAcc?.avatarData ??
              prev.avatarData,
            passphrase: prev.passphrase || c.passphrase,
            isGroup: Boolean(prev.isGroup || c.isGroup),
            groupCode: c.groupCode ?? prev.groupCode,
            createdByCode: c.createdByCode ?? prev.createdByCode,
            members: mergedMembers,
            isPremium:
              prev.isGroup || c.isGroup
                ? undefined
                : liveBadge !== undefined
                ? liveBadge
                : Boolean(prev.isPremium || c.isPremium),
            lastMessageAt: Math.max(prev.lastMessageAt, c.lastMessageAt ?? 0),
          };
          if (
            nextContact.name !== prev.name ||
            nextContact.lastMessageAt > prev.lastMessageAt ||
            nextContact.pinnedMessageId !== prev.pinnedMessageId ||
            Boolean(nextContact.isPremium) !== Boolean(prev.isPremium) ||
            (nextContact.members?.length ?? 0) > (prev.members?.length ?? 0)
          ) {
            serverStateMutated = true;
          }
          contactMap.set(cCode, nextContact);
        }
      }
    }
    // Réconcilier les invitations acceptées (même après redémarrage serveur)
    for (const inv of friendInvitationsStore.values()) {
      if (inv.status !== 'accepted') continue;
      if (inv.fromCode === cleanCode && !contactMap.has(inv.toCode.toUpperCase())) {
        const peerAcc = accountByCode.get(inv.toCode);
        const peerStub = hydratedDirectoryByCode.get(inv.toCode);
        contactMap.set(inv.toCode.toUpperCase(), {
          id: `contact-${inv.toCode.toLowerCase()}-${inv.updatedAt || now}`,
          code: inv.toCode.toUpperCase(),
          name: peerAcc?.name ?? peerStub?.name ?? inv.toName,
          lastMessageAt: inv.updatedAt || now,
          unreadCount: 0,
          isPremium:
            isCertificationActiveForCode(inv.toCode).isPremium ||
            Boolean(peerStub?.isPremium ?? inv.toPremium),
        });
        serverStateMutated = true;
      } else if (inv.toCode === cleanCode && !contactMap.has(inv.fromCode.toUpperCase())) {
        const peerAcc = accountByCode.get(inv.fromCode);
        const peerStub = hydratedDirectoryByCode.get(inv.fromCode);
        contactMap.set(inv.fromCode.toUpperCase(), {
          id: `contact-${inv.fromCode.toLowerCase()}-${inv.updatedAt || now}`,
          code: inv.fromCode.toUpperCase(),
          name: peerAcc?.name ?? peerStub?.name ?? inv.fromName,
          lastMessageAt: inv.updatedAt || now,
          unreadCount: 0,
          isPremium:
            isCertificationActiveForCode(inv.fromCode).isPremium ||
            Boolean(peerStub?.isPremium ?? inv.fromPremium),
        });
        serverStateMutated = true;
      }
    }
    account.contacts = Array.from(contactMap.values()).slice(-200);

    // Fusionner les messages (historique partagé entre tous les appareils du compte)
    const msgStatusRank: Record<ServerChatMessageItem['status'], number> = {
      pending: 0,
      sent_qr: 1,
      delivered_p2p: 2,
      synced: 3,
      delivered_receipt: 4,
    };
    const msgMap = new Map<string, ServerChatMessageItem>();
    for (const m of account.messages) {
      msgMap.set(m.id, m);
    }
    if (Array.isArray(body.messages)) {
      for (const rawM of body.messages.slice(-500)) {
        if (!rawM?.id || typeof rawM.id !== 'string') continue;
        if (typeof rawM.expiresAt === 'number' && rawM.expiresAt <= now) continue;
        const m: ServerChatMessageItem =
          rawM.attachmentData && !isSafeServerAttachmentDataUrl(rawM.attachmentData)
            ? {
                ...rawM,
                attachmentType: undefined,
                attachmentData: undefined,
                attachmentName: undefined,
                attachmentMime: undefined,
                attachmentSize: undefined,
              }
            : rawM;
        const prev = msgMap.get(m.id);
        if (!prev) {
          msgMap.set(m.id, m.direction === 'outgoing' ? stripDeletedOriginalFields(m) : m);
          serverStateMutated = true;
        } else {
          const nextStatus =
            (msgStatusRank[m.status] ?? 0) > (msgStatusRank[prev.status] ?? 0)
              ? m.status
              : prev.status;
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
          const prevReactCount = prev.reactions
            ? Object.values(prev.reactions).reduce((acc, a) => acc + a.length, 0)
            : 0;
          const nextReactCount = Object.values(mergedReactions).reduce(
            (acc, a) => acc + a.length,
            0
          );
          const nextDeleted = Boolean(
            prev.deletedForEveryone || m.deletedForEveryone
          );
          if (nextDeleted) {
            if (!prev.deletedForEveryone) {
              serverStateMutated = true;
            }
            const isIncomingCopy = prev.direction === 'incoming';
            const preservedAttData = isIncomingCopy
              ? prev.deletedOriginalAttachmentData ??
                m.deletedOriginalAttachmentData ??
                (!prev.deletedForEveryone ? prev.attachmentData : undefined) ??
                (!m.deletedForEveryone ? m.attachmentData : undefined)
              : undefined;
            const safePreservedAttData =
              preservedAttData &&
              preservedAttData.length <= MAX_SERVER_DELETED_MEDIA_CHARS &&
              isSafeServerAttachmentDataUrl(preservedAttData)
                ? preservedAttData
                : undefined;

            msgMap.set(m.id, {
              ...prev,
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
              deletedOriginalText: isIncomingCopy
                ? prev.deletedOriginalText ??
                  m.deletedOriginalText ??
                  (!prev.deletedForEveryone && prev.text
                    ? prev.text
                    : !m.deletedForEveryone && m.text
                    ? m.text
                    : undefined)
                : undefined,
              deletedOriginalPoll: isIncomingCopy
                ? prev.deletedOriginalPoll ??
                  m.deletedOriginalPoll ??
                  (!prev.deletedForEveryone ? prev.poll : undefined) ??
                  (!m.deletedForEveryone ? m.poll : undefined)
                : undefined,
              deletedOriginalAttachmentType: isIncomingCopy && safePreservedAttData
                ? prev.deletedOriginalAttachmentType ??
                  m.deletedOriginalAttachmentType ??
                  (!prev.deletedForEveryone ? prev.attachmentType : undefined) ??
                  (!m.deletedForEveryone ? m.attachmentType : undefined)
                : undefined,
              deletedOriginalAttachmentData: safePreservedAttData,
              deletedOriginalAttachmentName: isIncomingCopy && safePreservedAttData
                ? prev.deletedOriginalAttachmentName ??
                  m.deletedOriginalAttachmentName ??
                  (!prev.deletedForEveryone ? prev.attachmentName : undefined) ??
                  (!m.deletedForEveryone ? m.attachmentName : undefined)
                : undefined,
              deletedOriginalAttachmentMime: isIncomingCopy && safePreservedAttData
                ? prev.deletedOriginalAttachmentMime ??
                  m.deletedOriginalAttachmentMime ??
                  (!prev.deletedForEveryone ? prev.attachmentMime : undefined) ??
                  (!m.deletedForEveryone ? m.attachmentMime : undefined)
                : undefined,
              deletedOriginalAttachmentSize: isIncomingCopy && safePreservedAttData
                ? prev.deletedOriginalAttachmentSize ??
                  m.deletedOriginalAttachmentSize ??
                  (!prev.deletedForEveryone ? prev.attachmentSize : undefined) ??
                  (!m.deletedForEveryone ? m.attachmentSize : undefined)
                : undefined,
              deletedOriginalLockedCipher: isIncomingCopy
                ? prev.deletedOriginalLockedCipher ??
                  m.deletedOriginalLockedCipher ??
                  (!prev.deletedForEveryone ? prev.lockedCipher : undefined) ??
                  (!m.deletedForEveryone ? m.lockedCipher : undefined)
                : undefined,
            });
            continue;
          }

          const remoteEditedAt = typeof m.editedAt === 'number' ? m.editedAt : 0;
          const prevEditedAt = typeof prev.editedAt === 'number' ? prev.editedAt : 0;
          const useRemoteEdit = remoteEditedAt > prevEditedAt;

          let mergedPoll = prev.poll ?? m.poll;
          if (prev.poll && m.poll) {
            const seenSingle = new Set<string>();
            const mergedOptions = prev.poll.options.map((opt) => {
              const remoteOpt = m.poll?.options.find((ro) => ro.id === opt.id);
              const union = Array.from(
                new Set([
                  ...(opt.votes ?? []).map((c) => c.toUpperCase()),
                  ...(remoteOpt?.votes ?? []).map((c) => c.toUpperCase()),
                ])
              ).filter((c) => c.startsWith('OND-'));
              const finalVotes = prev.poll?.allowMultiple
                ? union
                : union.filter((c) => {
                    if (seenSingle.has(c)) return false;
                    seenSingle.add(c);
                    return true;
                  });
              return { ...opt, votes: finalVotes };
            });
            mergedPoll = { ...prev.poll, options: mergedOptions };
          }

          if (
            nextStatus !== prev.status ||
            nextReactCount > prevReactCount ||
            useRemoteEdit
          ) {
            serverStateMutated = true;
          }
          msgMap.set(m.id, {
            ...prev,
            text: useRemoteEdit ? m.text : prev.text,
            editedAt: useRemoteEdit ? m.editedAt : prev.editedAt,
            encrypted: useRemoteEdit ? m.encrypted : prev.encrypted,
            iv: useRemoteEdit ? m.iv : prev.iv,
            salt: useRemoteEdit ? m.salt : prev.salt,
            status: nextStatus,
            reactions:
              Object.keys(mergedReactions).length > 0 ? mergedReactions : undefined,
            poll: mergedPoll,
            lockedCipher: useRemoteEdit
              ? m.lockedCipher ?? prev.lockedCipher
              : prev.lockedCipher ?? m.lockedCipher,
            attachmentData: prev.attachmentData ?? m.attachmentData,
            expiresAt: prev.expiresAt ?? m.expiresAt,
          });
        }
      }
    }
    account.messages = Array.from(msgMap.values())
      .filter((m) => !m.expiresAt || m.expiresAt > now)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-400);

    // Fusionner les statuts 24h de ce compte
    if (Array.isArray(body.statuses)) {
      const existingStatuses = statusStore.get(account.code) ?? [];
      const stMap = new Map<string, ServerStatusItem>();
      for (const s of existingStatuses) {
        if (s.expiresAt > now) stMap.set(s.id, s);
      }
      for (const s of body.statuses) {
        const cleanAuthor =
          typeof s?.authorCode === 'string' ? s.authorCode.trim().toUpperCase() : '';
        if (s?.id && cleanAuthor === account.code && s.expiresAt > now) {
          const prevStatus = stMap.get(s.id);
          const mergedLikes = Array.from(
            new Set([
              ...(prevStatus?.likes ?? []).map((c) => c.trim().toUpperCase()),
              ...(Array.isArray(s.likes)
                ? s.likes
                    .filter((c): c is string => typeof c === 'string')
                    .map((c) => c.trim().toUpperCase())
                : []),
            ])
          ).slice(0, 200);
          if (!prevStatus) {
            serverStateMutated = true;
          }
          stMap.set(s.id, {
            ...s,
            authorCode: account.code,
            syncStatus: 'synced',
            likes: mergedLikes.length > 0 ? mergedLikes : undefined,
            views: prevStatus?.views ?? s.views,
          });
        }
      }
      const mergedList = Array.from(stMap.values())
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-20);
      statusStore.set(account.code, mergedList);
    }

    if (isValidServerAppTheme(body.appTheme)) {
      if (certActive.isPremium) {
        account.appTheme = body.appTheme;
      } else if (body.appTheme === 'emerald') {
        account.appTheme = 'emerald';
      }
    }

    if (typeof body.avatarData === 'string') {
      account.avatarData =
        body.avatarData === '' ? undefined : sanitizeAvatarData(body.avatarData) ?? account.avatarData;
    }

    if (typeof body.bio === 'string') {
      account.bio = body.bio.trim().slice(0, 140) || undefined;
    }
    if (typeof body.city === 'string') {
      account.city = body.city.trim().slice(0, 48) || undefined;
    }
    if (typeof body.mood === 'string') {
      account.mood = body.mood.trim().slice(0, 60) || undefined;
    }
    if (Array.isArray(body.interests)) {
      const cleanedInterests = Array.from(
        new Set(
          body.interests
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().slice(0, 24))
            .filter(Boolean)
        )
      ).slice(0, 5);
      account.interests = cleanedInterests.length > 0 ? cleanedInterests : undefined;
    }
    if (typeof body.rencontreVisible === 'boolean') {
      account.rencontreVisible = body.rencontreVisible;
    }

    account.lastSeenAt = now;
    lastSeenByCode.set(account.code.toUpperCase(), now);
    pruneExpiredData();
    schedulePersist();

    if (serverStateMutated) {
      pushToUserSocketsExcept(account.code, callerDeviceId, {
        type: 'account:sync_hint',
        reason: 'sync',
        serverTime: now,
      });
    }

    const myStatuses = (statusStore.get(account.code) ?? []).filter(
      (s) => s.expiresAt > now
    );
    const contactStatuses = account.contacts.flatMap((c) =>
      (statusStore.get(c.code.toUpperCase()) ?? []).filter((s) => s.expiresAt > now)
    );

    const cert = isCertificationActiveForCode(account.code);
    const latestReq =
      [...certificationRequestStore].reverse().find((r) => r.code === account.code) ??
      null;

    res.json({
      profile: {
        code: account.code,
        name: account.name,
        nameUpdatedAt: account.nameUpdatedAt ?? account.updatedAt,
        isPremium: cert.isPremium && !account.badgeHidden,
        certExpired: Boolean(cert.expired),
        certRevoked: Boolean(cert.revoked),
        badgeVisible: cert.isPremium && !account.badgeHidden,
        certificationMethod: cert.isPremium ? cert.certificationMethod ?? null : null,
        premiumExpiresAt: cert.isPremium ? cert.premiumExpiresAt ?? null : null,
        appTheme:
          cert.isPremium && account.appTheme && isValidServerAppTheme(account.appTheme)
            ? account.appTheme
            : 'emerald',
        avatarData: account.avatarData,
        bio: account.bio,
        city: account.city,
        interests: account.interests,
        mood: account.mood,
        rencontreVisible: account.rencontreVisible !== false,
        premiumRequest: latestReq,
      },
      contacts: account.contacts.map(enrichContactForResponse),
      messages: sanitizeMessagesForAccountResponse(account.code, account.messages),
      statuses: [...myStatuses, ...contactStatuses],
      serverBootId: SERVER_BOOT_ID,
      serverTag: computeAccountServerTag(account, now),
      serverTime: now,
    });
  });

  const applyRelayMessageToAccount = (
    account: AccountRecord,
    direction: 'outgoing' | 'incoming',
    relayMsg: RelayMessage,
    sender: string,
    recipient: string
  ) => {
    const isGroupMsg = Boolean(
      relayMsg.groupCode || recipient.toUpperCase().startsWith('GRP-')
    );
    const peerCode = (
      isGroupMsg
        ? relayMsg.groupCode || recipient
        : direction === 'outgoing'
        ? recipient
        : sender
    ).toUpperCase();

    if (relayMsg.pinEvent) {
      const contactEntry = account.contacts.find(
        (c) => c.code.toUpperCase() === peerCode
      );
      if (contactEntry) {
        contactEntry.pinnedMessageId = relayMsg.pinEvent.targetMessageId ?? undefined;
      }
      return;
    }

    if (relayMsg.reactionEvent) {
      const target = account.messages.find(
        (m) => m.id === relayMsg.reactionEvent?.targetMessageId
      );
      if (target && !target.deletedForEveryone) {
        const nextReactions: Record<string, string[]> = {
          ...(target.reactions ?? {}),
        };
        const emoji = relayMsg.reactionEvent.emoji;
        const set = new Set(nextReactions[emoji] ?? []);
        if (set.has(sender)) {
          set.delete(sender);
        } else {
          set.add(sender);
        }
        if (set.size === 0) {
          delete nextReactions[emoji];
        } else {
          nextReactions[emoji] = Array.from(set);
        }
        target.reactions = nextReactions;
      }
      return;
    }

    if (relayMsg.pollVoteEvent) {
      const target = account.messages.find(
        (m) => m.id === relayMsg.pollVoteEvent?.targetMessageId
      );
      if (target?.poll && !target.deletedForEveryone) {
        const optId = relayMsg.pollVoteEvent.optionId;
        const allowMultiple = Boolean(target.poll.allowMultiple);
        target.poll = {
          ...target.poll,
          options: target.poll.options.map((opt) => {
            const set = new Set((opt.votes ?? []).map((c) => c.toUpperCase()));
            if (opt.id === optId) {
              if (set.has(sender)) {
                set.delete(sender);
              } else {
                set.add(sender);
              }
            } else if (!allowMultiple) {
              set.delete(sender);
            }
            return { ...opt, votes: Array.from(set) };
          }),
        };
      }
      return;
    }

    if (relayMsg.editEvent) {
      const target = account.messages.find(
        (m) => m.id === relayMsg.editEvent?.targetMessageId
      );
      if (
        target &&
        target.senderCode.toUpperCase() === sender &&
        !target.deletedForEveryone
      ) {
        target.editedAt = relayMsg.editEvent.editedAt;
        if (relayMsg.editEvent.encrypted && relayMsg.editEvent.ciphertext) {
          target.text = relayMsg.editEvent.ciphertext;
          target.encrypted = true;
          target.iv = relayMsg.editEvent.iv;
          target.salt = relayMsg.editEvent.salt;
        } else {
          target.text = relayMsg.editEvent.newText;
        }
      }
      return;
    }

    if (relayMsg.deleteEvent) {
      const target = account.messages.find(
        (m) => m.id === relayMsg.deleteEvent?.targetMessageId
      );
      if (target && target.senderCode.toUpperCase() === sender) {
        if (direction === 'incoming' && !target.deletedForEveryone) {
          target.deletedOriginalText = target.text || undefined;
          target.deletedOriginalPoll = target.poll;
          target.deletedOriginalLockedCipher = target.lockedCipher;
          if (
            target.attachmentData &&
            target.attachmentData.length <= MAX_SERVER_DELETED_MEDIA_CHARS &&
            isSafeServerAttachmentDataUrl(target.attachmentData)
          ) {
            target.deletedOriginalAttachmentType = target.attachmentType;
            target.deletedOriginalAttachmentData = target.attachmentData;
            target.deletedOriginalAttachmentName = target.attachmentName;
            target.deletedOriginalAttachmentMime = target.attachmentMime;
            target.deletedOriginalAttachmentSize = target.attachmentSize;
          }
        }
        target.deletedForEveryone = true;
        target.text = '';
        target.poll = undefined;
        target.attachmentType = undefined;
        target.attachmentData = undefined;
        target.attachmentName = undefined;
        target.attachmentMime = undefined;
        target.attachmentSize = undefined;
        target.reactions = undefined;
        target.lockedCipher = undefined;
        const contactEntry = account.contacts.find(
          (c) => c.code.toUpperCase() === peerCode
        );
        if (contactEntry && contactEntry.pinnedMessageId === target.id) {
          contactEntry.pinnedMessageId = undefined;
        }
      }
      return;
    }

    let contactEntry = account.contacts.find(
      (c) => c.code.toUpperCase() === peerCode
    );
    if (!contactEntry) {
      const peerAcc = !isGroupMsg ? accountByCode.get(peerCode) : undefined;
      const liveBadge = !isGroupMsg ? resolveLiveContactBadge(peerCode) : undefined;
      contactEntry = {
        id: isGroupMsg
          ? `group-${peerCode.toLowerCase()}`
          : `contact-${peerCode.toLowerCase()}`,
        code: peerCode,
        name: isGroupMsg
          ? relayMsg.groupName || peerCode
          : direction === 'incoming'
          ? relayMsg.senderName || peerAcc?.name || peerCode
          : peerAcc?.name || peerCode,
        isGroup: isGroupMsg,
        groupCode: isGroupMsg ? peerCode : undefined,
        members: isGroupMsg ? relayMsg.groupMembers : undefined,
        isPremium: isGroupMsg
          ? undefined
          : liveBadge !== undefined
          ? liveBadge
          : direction === 'incoming'
          ? Boolean(relayMsg.senderPremium || peerAcc?.isPremium)
          : Boolean(peerAcc?.isPremium),
        lastMessageAt: relayMsg.createdAt,
        unreadCount: 0,
      };
      account.contacts = [...account.contacts, contactEntry];
    } else {
      contactEntry.lastMessageAt = Math.max(
        contactEntry.lastMessageAt || 0,
        relayMsg.createdAt
      );
      if (isGroupMsg) {
        if (relayMsg.groupName) contactEntry.name = relayMsg.groupName;
        if (relayMsg.groupMembers?.length) contactEntry.members = relayMsg.groupMembers;
      } else {
        const liveBadge = resolveLiveContactBadge(peerCode);
        contactEntry.isPremium =
          liveBadge !== undefined
            ? liveBadge
            : Boolean(
                contactEntry.isPremium ||
                  (direction === 'incoming' && relayMsg.senderPremium)
              );
      }
    }

    if (!account.messages.some((m) => m.id === relayMsg.id)) {
      const item: ServerChatMessageItem = {
        ...relayMsg,
        contactId: contactEntry.id,
        direction,
        transport: 'queue',
        status: 'synced',
        expiresAt:
          relayMsg.selfDestructSec && !relayMsg.isSecret && !relayMsg.encrypted
            ? Date.now() + relayMsg.selfDestructSec * 1000
            : undefined,
        lockedCipher:
          relayMsg.encrypted && relayMsg.iv && relayMsg.salt
            ? {
                ciphertext: relayMsg.text,
                iv: relayMsg.iv,
                salt: relayMsg.salt,
              }
            : undefined,
      };
      account.messages = [...account.messages, item]
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-400);
      account.updatedAt = Date.now();
    }
  };

  const markAckDeliveredOnAccount = (toCode: string, messageId: string) => {
    const targetAcc = accountByCode.get(toCode.trim().toUpperCase());
    if (!targetAcc) return;
    const msg = targetAcc.messages.find((m) => m.id === messageId);
    if (msg && msg.direction === 'outgoing' && msg.status !== 'delivered_receipt') {
      msg.status = 'delivered_receipt';
      targetAcc.updatedAt = Date.now();
      schedulePersist();
    }
  };

  app.post('/api/relay/send', (req, res) => {
    const body = req.body as Partial<RelayMessage>;
    if (
      !body ||
      typeof body.id !== 'string' ||
      typeof body.senderCode !== 'string' ||
      typeof body.recipientCode !== 'string' ||
      typeof body.text !== 'string' ||
      typeof body.createdAt !== 'number'
    ) {
      res.status(400).json({ error: 'Format de message invalide.' });
      return;
    }

    const recipient = body.recipientCode.trim().toUpperCase();
    const sender = body.senderCode.trim().toUpperCase();
    const senderAuth = verifyCallerForCode(req, sender);
    if (!senderAuth.ok) {
      res.status(senderAuth.status).json({ error: senderAuth.error });
      return;
    }
    if (body.text.length > 260_000) {
      res.status(413).json({ error: 'Message texte trop volumineux.' });
      return;
    }
    if (
      body.attachmentData !== undefined &&
      !isSafeServerAttachmentDataUrl(body.attachmentData)
    ) {
      res.status(400).json({
        error: 'Type de pièce jointe non autorisé pour des raisons de sécurité.',
      });
      return;
    }
    const attachmentType: AttachmentType | undefined =
      body.attachmentType === 'image' ||
      body.attachmentType === 'audio' ||
      body.attachmentType === 'video' ||
      body.attachmentType === 'file'
        ? body.attachmentType
        : undefined;

    const selfDestructSec =
      typeof body.selfDestructSec === 'number' &&
      Number.isFinite(body.selfDestructSec) &&
      body.selfDestructSec > 0
        ? Math.min(2_592_000, Math.round(body.selfDestructSec))
        : undefined;

    const relayMsg: RelayMessage = {
      id: body.id.slice(0, 128),
      senderCode: sender,
      senderName:
        typeof body.senderName === 'string' ? body.senderName.slice(0, 64) : 'Contact',
      senderPremium: resolveLiveContactBadge(sender) === true,
      recipientCode: recipient,
      text: body.text,
      createdAt: body.createdAt,
      serverReceivedAt: Date.now(),
      encrypted: Boolean(body.encrypted),
      iv: typeof body.iv === 'string' ? body.iv : undefined,
      salt: typeof body.salt === 'string' ? body.salt : undefined,
      attachmentType,
      attachmentData:
        typeof body.attachmentData === 'string' ? body.attachmentData : undefined,
      attachmentName:
        typeof body.attachmentName === 'string'
          ? body.attachmentName.slice(0, 160)
          : undefined,
      attachmentMime:
        typeof body.attachmentMime === 'string'
          ? body.attachmentMime.slice(0, 120)
          : undefined,
      attachmentSize:
        typeof body.attachmentSize === 'number' ? body.attachmentSize : undefined,
      replyTo:
        body.replyTo &&
        typeof body.replyTo.id === 'string' &&
        typeof body.replyTo.senderName === 'string' &&
        typeof body.replyTo.preview === 'string'
          ? {
              id: body.replyTo.id,
              senderName: body.replyTo.senderName.slice(0, 64),
              preview: body.replyTo.preview.slice(0, 140),
            }
          : undefined,
      isSecret: Boolean(body.isSecret),
      forwarded: Boolean(body.forwarded),
      selfDestructSec,
      expiresAt:
        selfDestructSec && !Boolean(body.isSecret) && !Boolean(body.encrypted)
          ? Date.now() + selfDestructSec * 1000
          : undefined,
      voiceEffect:
        body.voiceEffect === 'deep' ||
        body.voiceEffect === 'high' ||
        body.voiceEffect === 'radio' ||
        body.voiceEffect === 'echo'
          ? body.voiceEffect
          : undefined,
      reactionEvent:
        body.reactionEvent &&
        typeof body.reactionEvent.targetMessageId === 'string' &&
        typeof body.reactionEvent.emoji === 'string'
          ? {
              targetMessageId: body.reactionEvent.targetMessageId,
              emoji: body.reactionEvent.emoji.slice(0, 12),
            }
          : undefined,
      pinEvent:
        body.pinEvent && typeof body.pinEvent === 'object'
          ? {
              targetMessageId:
                typeof body.pinEvent.targetMessageId === 'string'
                  ? body.pinEvent.targetMessageId.slice(0, 128)
                  : null,
            }
          : undefined,
      poll:
        body.poll &&
        typeof body.poll.question === 'string' &&
        Array.isArray(body.poll.options) &&
        body.poll.options.length >= 2
          ? {
              question: body.poll.question.trim().slice(0, 140),
              allowMultiple: Boolean(body.poll.allowMultiple),
              options: body.poll.options
                .slice(0, 4)
                .filter(
                  (o) => o && typeof o.id === 'string' && typeof o.label === 'string'
                )
                .map((o) => ({
                  id: o.id.slice(0, 32),
                  label: o.label.trim().slice(0, 60),
                  votes: Array.isArray(o.votes)
                    ? o.votes
                        .filter((v): v is string => typeof v === 'string')
                        .map((v) => v.trim().toUpperCase())
                        .slice(0, 200)
                    : [],
                })),
            }
          : undefined,
      pollVoteEvent:
        body.pollVoteEvent &&
        typeof body.pollVoteEvent.targetMessageId === 'string' &&
        typeof body.pollVoteEvent.optionId === 'string'
          ? {
              targetMessageId: body.pollVoteEvent.targetMessageId.slice(0, 128),
              optionId: body.pollVoteEvent.optionId.slice(0, 32),
            }
          : undefined,
      editEvent:
        body.editEvent &&
        typeof body.editEvent.targetMessageId === 'string' &&
        typeof body.editEvent.newText === 'string'
          ? {
              targetMessageId: body.editEvent.targetMessageId.slice(0, 128),
              newText: body.editEvent.newText.slice(0, 8000),
              editedAt:
                typeof body.editEvent.editedAt === 'number'
                  ? body.editEvent.editedAt
                  : Date.now(),
              encrypted: Boolean(body.editEvent.encrypted),
              ciphertext:
                typeof body.editEvent.ciphertext === 'string'
                  ? body.editEvent.ciphertext.slice(0, 16000)
                  : undefined,
              iv:
                typeof body.editEvent.iv === 'string'
                  ? body.editEvent.iv.slice(0, 128)
                  : undefined,
              salt:
                typeof body.editEvent.salt === 'string'
                  ? body.editEvent.salt.slice(0, 128)
                  : undefined,
            }
          : undefined,
      deleteEvent:
        body.deleteEvent &&
        typeof body.deleteEvent.targetMessageId === 'string'
          ? {
              targetMessageId: body.deleteEvent.targetMessageId.slice(0, 128),
              deletedAt:
                typeof body.deleteEvent.deletedAt === 'number'
                  ? body.deleteEvent.deletedAt
                  : Date.now(),
            }
          : undefined,
      groupCode:
        typeof body.groupCode === 'string'
          ? body.groupCode.trim().toUpperCase()
          : undefined,
      groupName:
        typeof body.groupName === 'string'
          ? body.groupName.trim().slice(0, 48)
          : undefined,
      groupMembers: Array.isArray(body.groupMembers)
        ? body.groupMembers.slice(0, 50)
        : undefined,
    };

    const isControlEvent = Boolean(
      relayMsg.reactionEvent ||
        relayMsg.pinEvent ||
        relayMsg.pollVoteEvent ||
        relayMsg.editEvent ||
        relayMsg.deleteEvent
    );

    const previewBody = relayMsg.deleteEvent
      ? 'Message supprimé'
      : relayMsg.editEvent
      ? 'Message modifié'
      : relayMsg.pollVoteEvent
      ? 'A voté au sondage'
      : relayMsg.pinEvent
      ? 'Message épinglé mis à jour'
      : relayMsg.reactionEvent
      ? `A réagi ${relayMsg.reactionEvent.emoji}`
      : relayMsg.poll
      ? `📊 Sondage : ${relayMsg.poll.question}`
      : relayMsg.encrypted
      ? 'Message chiffré reçu'
      : relayMsg.text?.trim()
      ? relayMsg.text.trim().slice(0, 120)
      : relayMsg.attachmentType === 'audio'
      ? 'Mémo vocal reçu'
      : relayMsg.attachmentType === 'video'
      ? 'Vidéo reçue'
      : relayMsg.attachmentType === 'image'
      ? 'Image reçue'
      : relayMsg.attachmentName
      ? `Fichier : ${relayMsg.attachmentName}`
      : 'Nouveau message reçu';

    const isGroupRecipient = recipient.startsWith('GRP-');
    if (isGroupRecipient) {
      const serverGroup = groupsStore.get(recipient);
      const membersList = serverGroup?.members ?? relayMsg.groupMembers ?? [];
      const isSenderMember = membersList.some(
        (m) => m.code.trim().toUpperCase() === sender
      );
      if (!isSenderMember) {
        res.status(403).json({ error: 'Vous n’êtes pas membre de ce groupe.' });
        return;
      }
      if (serverGroup) {
        relayMsg.groupCode = serverGroup.groupCode;
        relayMsg.groupName = serverGroup.name;
        relayMsg.groupMembers = serverGroup.members;
      }
      for (const member of membersList) {
        const mCode = member.code.trim().toUpperCase();
        if (!mCode || mCode === sender) continue;
        const mExisting = relayStore.get(mCode) ?? [];
        if (!mExisting.some((m) => m.id === body.id)) {
          mExisting.push(relayMsg);
          relayStore.set(mCode, mExisting.slice(-200));
        }
        const memberAcc = accountByCode.get(mCode);
        if (memberAcc) {
          applyRelayMessageToAccount(memberAcc, 'incoming', relayMsg, sender, recipient);
        }
        pushToUserSockets(mCode, {
          type: 'relay:message',
          message: relayMsg,
        });
        if (!isControlEvent) {
          void sendWebPushToCode(mCode, {
            title: `${relayMsg.groupName || recipient} · ${relayMsg.senderName}`,
            body: previewBody,
            tag: `msg-${relayMsg.id}`,
            url: `/?chat=${encodeURIComponent(relayMsg.groupCode || recipient)}`,
            type: 'message',
          });
        }
      }
    } else {
      const existing = relayStore.get(recipient) ?? [];
      if (!existing.some((m) => m.id === body.id)) {
        existing.push(relayMsg);
        relayStore.set(recipient, existing.slice(-200));
      }
      const recipientAcc = accountByCode.get(recipient);
      if (recipientAcc) {
        applyRelayMessageToAccount(recipientAcc, 'incoming', relayMsg, sender, recipient);
      }

      pushToUserSockets(recipient, {
        type: 'relay:message',
        message: relayMsg,
      });
      if (!isControlEvent) {
        void sendWebPushToCode(recipient, {
          title: relayMsg.senderName,
          body: previewBody,
          tag: `msg-${relayMsg.id}`,
          url: `/?chat=${encodeURIComponent(sender)}`,
          type: 'message',
        });
      }
    }

    const callerDeviceId =
      typeof req.headers['x-ondes-device-id'] === 'string'
        ? req.headers['x-ondes-device-id'].trim().slice(0, 64)
        : undefined;

    const { syncKey: callerSyncKey } = extractCallerCredentials(req);
    let senderAccount = accountByCode.get(sender);
    if (!senderAccount && callerSyncKey.length >= 6) {
      const claimed = claimOrValidateAccount(
        sender,
        relayMsg.senderName || `Ondes-${sender.slice(4)}`,
        callerSyncKey,
        undefined,
        { allowDuplicateName: true }
      );
      if (claimed.ok) {
        senderAccount = claimed.account;
      }
    }
    if (senderAccount) {
      applyRelayMessageToAccount(senderAccount, 'outgoing', relayMsg, sender, recipient);
    }
    pushToUserSocketsExcept(sender, callerDeviceId, {
      type: 'account:sync_hint',
      reason: 'outgoing',
      serverTime: Date.now(),
    });

    pruneExpiredData();
    schedulePersist();
    res.json({ synced: true, id: body.id, serverTime: Date.now() });
  });

  app.get('/api/relay/inbox', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const since = Number(req.query.since ?? 0) || 0;
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const effectiveSince = since > 0 ? Math.max(0, since - 4000) : 0;
    const messages = (relayStore.get(code) ?? []).filter(
      (m) => (m.serverReceivedAt ?? m.createdAt) >= effectiveSince
    );
    const serverTime =
      messages.length > 0
        ? Math.max(...messages.map((m) => m.serverReceivedAt ?? m.createdAt))
        : Math.max(since, Date.now() - 2500);
    res.json({ messages, serverTime });
  });

  // Accusés de réception (notifications quand le destinataire reçoit le message)
  app.post('/api/relay/ack', (req, res) => {
    const body = req.body as {
      messageId?: string;
      fromCode?: string;
      fromName?: string;
      toCode?: string;
    };
    if (
      typeof body?.messageId !== 'string' ||
      typeof body?.fromCode !== 'string' ||
      typeof body?.toCode !== 'string'
    ) {
      res.status(400).json({ error: 'Accusé invalide.' });
      return;
    }
    const fromCode = body.fromCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, fromCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const now = Date.now();
    const toCode = body.toCode.trim().toUpperCase();
    const ack: ServerAckEvent = {
      messageId: body.messageId,
      fromCode,
      fromName:
        typeof body.fromName === 'string'
          ? body.fromName.slice(0, 64)
          : body.fromCode,
      toCode,
      receivedAt: now,
      serverReceivedAt: now,
    };
    const existing = ackStore.get(toCode) ?? [];
    if (!existing.some((a) => a.messageId === ack.messageId)) {
      existing.push(ack);
      ackStore.set(toCode, existing.slice(-200));
    }
    markAckDeliveredOnAccount(toCode, ack.messageId);
    pushToUserSockets(toCode, { type: 'relay:ack', ack });
    res.json({ ok: true, serverTime: now });
  });

  app.get('/api/relay/acks', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const since = Number(req.query.since ?? 0) || 0;
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const effectiveSince = since > 0 ? Math.max(0, since - 4000) : 0;
    const acks = (ackStore.get(code) ?? []).filter(
      (a) => a.serverReceivedAt >= effectiveSince
    );
    const serverTime =
      acks.length > 0
        ? Math.max(...acks.map((a) => a.serverReceivedAt))
        : Math.max(since, Date.now() - 2500);
    res.json({ acks, serverTime });
  });

  const upsertCallLogForOwner = (
    ownerCode: string,
    callId: string,
    build: (existing: ServerCallLogItem | undefined) => ServerCallLogItem
  ) => {
    const cleanOwner = ownerCode.trim().toUpperCase();
    if (!/^OND-[A-Z0-9-]+$/.test(cleanOwner)) return;
    const list = callHistoryByCode.get(cleanOwner) ?? [];
    const idx = list.findIndex((item) => item.id === callId);
    const nextItem = build(idx >= 0 ? list[idx] : undefined);
    if (idx >= 0) {
      list[idx] = nextItem;
    } else {
      list.push(nextItem);
    }
    callHistoryByCode.set(cleanOwner, list.slice(-150));
  };

  const pushCallHistoryToUser = (ownerCode: string) => {
    const cleanOwner = ownerCode.trim().toUpperCase();
    const list = [...(callHistoryByCode.get(cleanOwner) ?? [])].sort(
      (a, b) => b.startedAt - a.startedAt
    );
    pushToUserSockets(cleanOwner, { type: 'call:history', calls: list });
  };

  const markBoundedSet = (set: Set<string>, value: string, maxSize = 2000) => {
    set.add(value);
    if (set.size > maxSize) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
  };

  const recordServerCallSignal = (sig: ServerCallSignal) => {
    if (sig.groupCode || !/^OND-[A-Z0-9-]+$/.test(sig.toCode)) return;
    if (processedCallSignalIds.has(sig.id)) return;
    markBoundedSet(processedCallSignalIds, sig.id, 2000);
    const now = sig.serverReceivedAt || Date.now();
    const fromCode = sig.fromCode.trim().toUpperCase();
    const toCode = sig.toCode.trim().toUpperCase();
    const fromAcc = accountByCode.get(fromCode);
    const toAcc = accountByCode.get(toCode);
    const fromName = fromAcc?.name || sig.fromName || fromCode;
    const toName = toAcc?.name || toCode;
    const fromPremium = isCertificationActiveForCode(fromCode).isPremium;
    const toPremium = isCertificationActiveForCode(toCode).isPremium;

    if (sig.kind === 'invite') {
      upsertCallLogForOwner(fromCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: toCode,
        peerName: ex?.peerName || toName,
        peerPremium: toPremium,
        mediaKind: sig.mediaKind,
        direction: 'outgoing',
        outcome: ex?.connectedAt ? 'outgoing_answered' : ex?.outcome ?? 'no_answer',
        startedAt: ex?.startedAt ?? now,
        connectedAt: ex?.connectedAt,
        endedAt: now,
        durationSec: ex?.durationSec,
        seen: true,
      }));
      upsertCallLogForOwner(toCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: fromCode,
        peerName: fromName,
        peerPremium: fromPremium,
        mediaKind: sig.mediaKind,
        direction: 'incoming',
        outcome: ex?.connectedAt ? 'received' : ex?.outcome ?? 'missed',
        startedAt: ex?.startedAt ?? now,
        connectedAt: ex?.connectedAt,
        endedAt: now,
        durationSec: ex?.durationSec,
        seen: ex?.seen ?? false,
      }));

      const oldTimer = pendingCallRingTimers.get(sig.callId);
      if (oldTimer) clearTimeout(oldTimer);
      const timer = setTimeout(() => {
        pendingCallRingTimers.delete(sig.callId);
        const calleeList = callHistoryByCode.get(toCode) ?? [];
        const calleeEntry = calleeList.find((item) => item.id === sig.callId);
        if (calleeEntry && !calleeEntry.connectedAt && calleeEntry.outcome === 'missed') {
          calleeEntry.endedAt = Date.now();
          if (!missedPushSentCallIds.has(sig.callId)) {
            markBoundedSet(missedPushSentCallIds, sig.callId, 1000);
            void sendWebPushToCode(toCode, {
              title: fromName,
              body:
                sig.mediaKind === 'video'
                  ? 'Appel vidéo manqué (sans réponse)'
                  : 'Appel vocal manqué (sans réponse)',
              tag: `missed-call-${sig.callId}`,
              url: `/?tab=calls`,
              type: 'message',
            });
          }
          schedulePersist();
          pushCallHistoryToUser(fromCode);
          pushCallHistoryToUser(toCode);
        }
      }, 61_000);
      pendingCallRingTimers.set(sig.callId, timer);

      schedulePersist();
      pushCallHistoryToUser(fromCode);
      pushCallHistoryToUser(toCode);
      return;
    }

    if (sig.kind === 'accept') {
      const ringTimer = pendingCallRingTimers.get(sig.callId);
      if (ringTimer) {
        clearTimeout(ringTimer);
        pendingCallRingTimers.delete(sig.callId);
      }
      // fromCode is callee accepting; toCode is original caller
      upsertCallLogForOwner(fromCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: toCode,
        peerName: ex?.peerName || toName,
        peerPremium: toPremium,
        mediaKind: sig.mediaKind,
        direction: 'incoming',
        outcome: 'received',
        startedAt: ex?.startedAt ?? now,
        connectedAt: ex?.connectedAt ?? now,
        endedAt: now,
        durationSec: ex?.durationSec,
        seen: true,
      }));
      upsertCallLogForOwner(toCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: fromCode,
        peerName: ex?.peerName || fromName,
        peerPremium: fromPremium,
        mediaKind: sig.mediaKind,
        direction: 'outgoing',
        outcome: 'outgoing_answered',
        startedAt: ex?.startedAt ?? now,
        connectedAt: ex?.connectedAt ?? now,
        endedAt: now,
        durationSec: ex?.durationSec,
        seen: true,
      }));
      schedulePersist();
      pushCallHistoryToUser(fromCode);
      pushCallHistoryToUser(toCode);
      return;
    }

    if (sig.kind === 'reject') {
      const ringTimer = pendingCallRingTimers.get(sig.callId);
      if (ringTimer) {
        clearTimeout(ringTimer);
        pendingCallRingTimers.delete(sig.callId);
      }
      upsertCallLogForOwner(fromCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: toCode,
        peerName: ex?.peerName || toName,
        peerPremium: toPremium,
        mediaKind: sig.mediaKind,
        direction: ex?.direction ?? 'incoming',
        outcome: 'rejected',
        startedAt: ex?.startedAt ?? now,
        endedAt: now,
        seen: true,
      }));
      upsertCallLogForOwner(toCode, sig.callId, (ex) => ({
        id: sig.callId,
        peerCode: fromCode,
        peerName: ex?.peerName || fromName,
        peerPremium: fromPremium,
        mediaKind: sig.mediaKind,
        direction: ex?.direction ?? 'outgoing',
        outcome: 'rejected',
        startedAt: ex?.startedAt ?? now,
        endedAt: now,
        seen: true,
      }));
      schedulePersist();
      pushCallHistoryToUser(fromCode);
      pushCallHistoryToUser(toCode);
      return;
    }

    if (sig.kind === 'hangup') {
      const ringTimer = pendingCallRingTimers.get(sig.callId);
      if (ringTimer) {
        clearTimeout(ringTimer);
        pendingCallRingTimers.delete(sig.callId);
      }
      let didNotifyMissedPush = false;
      upsertCallLogForOwner(fromCode, sig.callId, (ex) => {
        const wasConnected = Boolean(ex?.connectedAt);
        const dir = ex?.direction ?? 'outgoing';
        const dur = wasConnected
          ? sig.durationSec ??
            Math.max(1, Math.round((now - (ex?.connectedAt ?? now)) / 1000))
          : undefined;
        return {
          id: sig.callId,
          peerCode: toCode,
          peerName: ex?.peerName || toName,
          peerPremium: toPremium,
          mediaKind: sig.mediaKind,
          direction: dir,
          outcome: wasConnected
            ? dir === 'incoming'
              ? 'received'
              : 'outgoing_answered'
            : dir === 'incoming'
            ? 'missed'
            : 'no_answer',
          startedAt: ex?.startedAt ?? now,
          connectedAt: ex?.connectedAt,
          endedAt: now,
          durationSec: dur,
          seen: dir === 'outgoing' ? true : ex?.seen ?? wasConnected,
        };
      });
      upsertCallLogForOwner(toCode, sig.callId, (ex) => {
        const wasConnected = Boolean(ex?.connectedAt);
        const dir = ex?.direction ?? 'incoming';
        const dur = wasConnected
          ? sig.durationSec ??
            Math.max(1, Math.round((now - (ex?.connectedAt ?? now)) / 1000))
          : undefined;
        if (!wasConnected && dir === 'incoming' && sig.reason === 'no_answer') {
          didNotifyMissedPush = true;
        }
        return {
          id: sig.callId,
          peerCode: fromCode,
          peerName: ex?.peerName || fromName,
          peerPremium: fromPremium,
          mediaKind: sig.mediaKind,
          direction: dir,
          outcome: wasConnected
            ? dir === 'incoming'
              ? 'received'
              : 'outgoing_answered'
            : dir === 'incoming'
            ? 'missed'
            : 'no_answer',
          startedAt: ex?.startedAt ?? now,
          connectedAt: ex?.connectedAt,
          endedAt: now,
          durationSec: dur,
          seen: wasConnected ? true : dir === 'outgoing' ? true : Boolean(ex?.seen),
        };
      });

      if (didNotifyMissedPush && !missedPushSentCallIds.has(sig.callId)) {
        markBoundedSet(missedPushSentCallIds, sig.callId, 1000);
        void sendWebPushToCode(toCode, {
          title: fromName,
          body:
            sig.mediaKind === 'video'
              ? 'Appel vidéo manqué (sans réponse)'
              : 'Appel vocal manqué (sans réponse)',
          tag: `missed-call-${sig.callId}`,
          url: `/?tab=calls`,
          type: 'message',
        });
      }

      schedulePersist();
      pushCallHistoryToUser(fromCode);
      pushCallHistoryToUser(toCode);
    }
  };

  // Signalisation des appels audio et vidéo WebRTC
  app.post('/api/calls/signal', (req, res) => {
    const body = req.body as Partial<ServerCallSignal>;
    if (
      typeof body?.id !== 'string' ||
      typeof body?.callId !== 'string' ||
      typeof body?.kind !== 'string' ||
      typeof body?.fromCode !== 'string' ||
      typeof body?.toCode !== 'string'
    ) {
      res.status(400).json({ error: 'Signal appel invalide.' });
      return;
    }
    const fromCode = body.fromCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, fromCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const now = Date.now();
    const toCode = body.toCode.trim().toUpperCase();
    const sig: ServerCallSignal = {
      id: body.id,
      callId: body.callId,
      kind: body.kind,
      mediaKind: body.mediaKind === 'video' ? 'video' : 'audio',
      fromCode,
      fromName:
        typeof body.fromName === 'string'
          ? body.fromName.slice(0, 64)
          : body.fromCode,
      fromPremium: isCertificationActiveForCode(fromCode).isPremium,
      toCode,
      sdp: typeof body.sdp === 'string' ? body.sdp : undefined,
      candidate: body.candidate,
      groupCode:
        typeof body.groupCode === 'string'
          ? body.groupCode.trim().toUpperCase()
          : undefined,
      groupName:
        typeof body.groupName === 'string'
          ? body.groupName.trim().slice(0, 48)
          : undefined,
      participantCodes: Array.isArray(body.participantCodes)
        ? body.participantCodes.map((c) => String(c).trim().toUpperCase())
        : undefined,
      reason:
        body.reason === 'no_answer' ||
        body.reason === 'rejected' ||
        body.reason === 'hangup' ||
        body.reason === 'cancelled'
          ? body.reason
          : undefined,
      durationSec:
        typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
          ? Math.max(0, Math.round(body.durationSec))
          : undefined,
      createdAt: typeof body.createdAt === 'number' ? body.createdAt : now,
      serverReceivedAt: now,
    };
    const existing = callSignalStore.get(toCode) ?? [];
    if (!existing.some((s) => s.id === sig.id)) {
      existing.push(sig);
      callSignalStore.set(toCode, existing.slice(-100));
    }
    recordServerCallSignal(sig);
    pushToUserSockets(toCode, { type: 'call:signal', signal: sig });
    if (sig.kind === 'invite' && !sig.groupCode) {
      void sendWebPushToCode(toCode, {
        title: sig.fromName,
        body:
          sig.mediaKind === 'video'
            ? 'Appel vidéo entrant sur Ondes…'
            : 'Appel vocal entrant sur Ondes…',
        tag: `call-${sig.callId}`,
        url: `/?chat=${encodeURIComponent(fromCode)}`,
        type: 'call',
      });
    }
    res.json({ ok: true, serverTime: now });
  });

  app.get('/api/calls/history', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const calls = [...(callHistoryByCode.get(code) ?? [])].sort(
      (a, b) => b.startedAt - a.startedAt
    );
    res.json({ calls });
  });

  app.post('/api/calls/history/seen', (req, res) => {
    const body = req.body as { code?: string };
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const list = callHistoryByCode.get(code) ?? [];
    let changed = false;
    for (const item of list) {
      if (!item.seen) {
        item.seen = true;
        changed = true;
      }
    }
    if (changed) {
      callHistoryByCode.set(code, list);
      schedulePersist();
    }
    res.json({ ok: true });
  });

  app.delete('/api/calls/history', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    callHistoryByCode.delete(code);
    schedulePersist();
    res.json({ ok: true });
  });

  // Groupes de chat (création et gestion réservées aux comptes Premium certifiés)
  app.get('/api/groups', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const groups = Array.from(groupsStore.values())
      .filter((g) => g.members.some((m) => m.code.toUpperCase() === code))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ groups });
  });

  app.post('/api/groups/create', (req, res) => {
    const body = req.body as {
      name?: string;
      creatorCode?: string;
      creatorName?: string;
      members?: ServerGroupMember[];
    };
    const creatorCode =
      typeof body?.creatorCode === 'string'
        ? body.creatorCode.trim().toUpperCase()
        : '';
    const creatorName =
      typeof body?.creatorName === 'string'
        ? body.creatorName.trim().slice(0, 48)
        : creatorCode;
    const name =
      typeof body?.name === 'string' ? body.name.trim().slice(0, 48) : '';

    const authCheck = verifyCallerForCode(req, creatorCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    if (!isCertificationActiveForCode(creatorCode).isPremium) {
      res.status(403).json({
        error:
          'La création de groupes est réservée aux comptes Ondes Premium certifiés.',
      });
      return;
    }

    if (name.length < 2) {
      res.status(400).json({
        error: 'Le nom du groupe doit contenir au moins 2 caractères.',
      });
      return;
    }

    const memberMap = new Map<string, ServerGroupMember>();
    memberMap.set(creatorCode, {
      code: creatorCode,
      name: creatorName || creatorCode,
      isPremium: true,
    });
    if (Array.isArray(body.members)) {
      for (const m of body.members.slice(0, 50)) {
        if (!m?.code) continue;
        const mCode = m.code.trim().toUpperCase();
        if (!mCode || mCode === 'OND-GUIDE' || mCode.startsWith('GRP-')) continue;
        memberMap.set(mCode, {
          code: mCode,
          name: (m.name || mCode).trim().slice(0, 48),
          isPremium: Boolean(m.isPremium || isCertificationActiveForCode(mCode).isPremium),
        });
      }
    }

    const members = Array.from(memberMap.values());
    if (members.length < 2) {
      res.status(400).json({
        error: 'Ajoutez au moins un autre membre pour créer un groupe.',
      });
      return;
    }

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const groupCode = `GRP-${suffix}`;
    const now = Date.now();
    const group: ServerGroupRecord = {
      groupCode,
      name,
      createdByCode: creatorCode,
      members,
      createdAt: now,
      updatedAt: now,
    };

    groupsStore.set(groupCode, group);
    schedulePersist();

    for (const member of members) {
      pushToUserSockets(member.code, {
        type: 'group:updated',
        group,
      });
    }

    res.json({ ok: true, group });
  });

  app.post('/api/groups/:groupCode/members', (req, res) => {
    const groupCode = req.params.groupCode.trim().toUpperCase();
    const body = req.body as {
      requesterCode?: string;
      memberCode?: string;
      memberName?: string;
    };
    const requesterCode =
      typeof body?.requesterCode === 'string'
        ? body.requesterCode.trim().toUpperCase()
        : '';
    const memberCode =
      typeof body?.memberCode === 'string'
        ? body.memberCode.trim().toUpperCase()
        : '';
    const memberName =
      typeof body?.memberName === 'string'
        ? body.memberName.trim().slice(0, 48)
        : memberCode;

    const authCheck = verifyCallerForCode(req, requesterCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    if (!isCertificationActiveForCode(requesterCode).isPremium) {
      res.status(403).json({
        error: 'Seuls les membres Ondes Premium peuvent modifier les groupes.',
      });
      return;
    }

    const group = groupsStore.get(groupCode);
    if (!group) {
      res.status(404).json({ error: 'Groupe introuvable.' });
      return;
    }
    if (!group.members.some((m) => m.code.toUpperCase() === requesterCode)) {
      res.status(403).json({ error: 'Vous ne faites pas partie de ce groupe.' });
      return;
    }
    if (!memberCode || memberCode.startsWith('GRP-') || memberCode === 'OND-GUIDE') {
      res.status(400).json({ error: 'Identifiant membre invalide.' });
      return;
    }

    if (!group.members.some((m) => m.code.toUpperCase() === memberCode)) {
      group.members.push({
        code: memberCode,
        name: memberName || memberCode,
        isPremium: Boolean(isCertificationActiveForCode(memberCode).isPremium),
      });
      group.updatedAt = Date.now();
      schedulePersist();
      for (const member of group.members) {
        pushToUserSockets(member.code, {
          type: 'group:updated',
          group,
        });
      }
    }

    res.json({ ok: true, group });
  });

  // Appels groupés audio & vidéo (lancement réservé aux comptes Premium certifiés)
  app.post('/api/group-calls/start', (req, res) => {
    const body = req.body as {
      callId?: string;
      groupCode?: string;
      groupName?: string;
      hostCode?: string;
      hostName?: string;
      mediaKind?: 'audio' | 'video';
      members?: ServerGroupMember[];
    };
    const hostCode =
      typeof body?.hostCode === 'string' ? body.hostCode.trim().toUpperCase() : '';
    const hostName =
      typeof body?.hostName === 'string'
        ? body.hostName.trim().slice(0, 48)
        : hostCode;
    const groupCode =
      typeof body?.groupCode === 'string' ? body.groupCode.trim().toUpperCase() : '';

    const authCheck = verifyCallerForCode(req, hostCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    if (!isCertificationActiveForCode(hostCode).isPremium) {
      res.status(403).json({
        error:
          'Les appels groupés audio et vidéo sont réservés aux comptes Ondes Premium certifiés.',
      });
      return;
    }

    let group = groupsStore.get(groupCode);
    if (!group && Array.isArray(body.members) && body.members.length >= 2) {
      group = {
        groupCode,
        name: (body.groupName || 'Groupe Ondes').slice(0, 48),
        createdByCode: hostCode,
        members: body.members,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      groupsStore.set(groupCode, group);
      schedulePersist();
    }

    const members = group?.members ?? body.members ?? [];
    const groupName = group?.name ?? body.groupName ?? 'Groupe Ondes';
    const mediaKind = body.mediaKind === 'video' ? 'video' : 'audio';
    const callId = body.callId || `gcall-${crypto.randomUUID()}`;
    const now = Date.now();

    const room: ServerGroupCallRoom = {
      callId,
      groupCode,
      groupName,
      hostCode,
      mediaKind,
      participants: [{ code: hostCode, name: hostName, isPremium: true }],
      createdAt: now,
    };
    groupCallsStore.set(callId, room);

    const participantCodes = members.map((m) => m.code.toUpperCase());
    for (const member of members) {
      const toCode = member.code.trim().toUpperCase();
      if (!toCode || toCode === hostCode) continue;
      const sig: ServerCallSignal = {
        id: `ginv-${crypto.randomUUID()}`,
        callId,
        kind: 'invite',
        mediaKind,
        fromCode: hostCode,
        fromName: hostName,
        fromPremium: true,
        toCode,
        groupCode,
        groupName,
        participantCodes,
        createdAt: now,
        serverReceivedAt: now,
      };
      const existing = callSignalStore.get(toCode) ?? [];
      existing.push(sig);
      callSignalStore.set(toCode, existing.slice(-100));
      pushToUserSockets(toCode, { type: 'call:signal', signal: sig });
      void sendWebPushToCode(toCode, {
        title: groupName,
        body:
          mediaKind === 'video'
            ? `Appel vidéo groupé de ${hostName}…`
            : `Appel vocal groupé de ${hostName}…`,
        tag: `gcall-${callId}`,
        url: `/?chat=${encodeURIComponent(groupCode)}`,
        type: 'group_call',
      });
    }

    res.json({ ok: true, room });
  });

  app.post('/api/group-calls/join', (req, res) => {
    const body = req.body as {
      callId?: string;
      code?: string;
      name?: string;
      isPremium?: boolean;
    };
    const callId = typeof body?.callId === 'string' ? body.callId : '';
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const name =
      typeof body?.name === 'string' ? body.name.trim().slice(0, 48) : code;

    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const room = groupCallsStore.get(callId);
    if (!room) {
      res.status(404).json({ error: 'Appel de groupe terminé ou introuvable.' });
      return;
    }

    const now = Date.now();
    const isPrem = isCertificationActiveForCode(code).isPremium;
    if (!room.participants.some((p) => p.code.toUpperCase() === code)) {
      room.participants.push({ code, name, isPremium: isPrem });
    }

    for (const p of room.participants) {
      const target = p.code.toUpperCase();
      if (target === code) continue;
      const sig: ServerCallSignal = {
        id: `gjoin-${crypto.randomUUID()}`,
        callId,
        kind: 'group_join',
        mediaKind: room.mediaKind,
        fromCode: code,
        fromName: name,
        fromPremium: isPrem,
        toCode: target,
        groupCode: room.groupCode,
        groupName: room.groupName,
        participantCodes: room.participants.map((x) => x.code),
        createdAt: now,
        serverReceivedAt: now,
      };
      const existing = callSignalStore.get(target) ?? [];
      existing.push(sig);
      callSignalStore.set(target, existing.slice(-100));
      pushToUserSockets(target, { type: 'call:signal', signal: sig });
    }

    res.json({ ok: true, room });
  });

  app.post('/api/group-calls/leave', (req, res) => {
    const body = req.body as {
      callId?: string;
      code?: string;
      name?: string;
    };
    const callId = typeof body?.callId === 'string' ? body.callId : '';
    const code =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const name =
      typeof body?.name === 'string' ? body.name.trim().slice(0, 48) : code;

    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const room = groupCallsStore.get(callId);
    if (!room) {
      res.json({ ok: true });
      return;
    }

    room.participants = room.participants.filter(
      (p) => p.code.toUpperCase() !== code
    );
    const now = Date.now();
    for (const p of room.participants) {
      const target = p.code.toUpperCase();
      const sig: ServerCallSignal = {
        id: `gleave-${crypto.randomUUID()}`,
        callId,
        kind: 'group_leave',
        mediaKind: room.mediaKind,
        fromCode: code,
        fromName: name,
        toCode: target,
        groupCode: room.groupCode,
        groupName: room.groupName,
        participantCodes: room.participants.map((x) => x.code),
        createdAt: now,
        serverReceivedAt: now,
      };
      const existing = callSignalStore.get(target) ?? [];
      existing.push(sig);
      callSignalStore.set(target, existing.slice(-100));
      pushToUserSockets(target, { type: 'call:signal', signal: sig });
    }

    if (room.participants.length === 0) {
      groupCallsStore.delete(callId);
    }
    res.json({ ok: true });
  });

  app.get('/api/calls/poll', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const since = Number(req.query.since ?? 0) || 0;
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const cutoff = Date.now() - 120_000;
    const list = (callSignalStore.get(code) ?? []).filter(
      (s) => s.serverReceivedAt >= cutoff
    );
    callSignalStore.set(code, list);
    const signals = list.filter((s) => s.serverReceivedAt > since);
    const serverTime =
      signals.length > 0
        ? Math.max(...signals.map((s) => s.serverReceivedAt))
        : Math.max(since, Date.now() - 1);
    res.json({ signals, serverTime });
  });

  // Statuts 24 heures
  app.post('/api/statuses', (req, res) => {
    const body = req.body as Partial<ServerStatusItem>;
    if (
      !body ||
      typeof body.id !== 'string' ||
      typeof body.authorCode !== 'string' ||
      typeof body.createdAt !== 'number'
    ) {
      res.status(400).json({ error: 'Format de statut invalide.' });
      return;
    }

    const authorCode = body.authorCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, authorCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const maxExpiry = body.createdAt + 24 * 60 * 60 * 1000;
    const expiresAt =
      typeof body.expiresAt === 'number'
        ? Math.min(body.expiresAt, maxExpiry)
        : maxExpiry;

    if (expiresAt <= Date.now()) {
      res.json({ ok: true, expired: true });
      return;
    }

    if (
      body.mediaData !== undefined &&
      !isSafeServerAttachmentDataUrl(body.mediaData)
    ) {
      res.status(400).json({
        error: 'Média de statut non autorisé pour des raisons de sécurité.',
      });
      return;
    }

    const existingList = statusStore.get(authorCode) ?? [];
    const existingMatch = existingList.find((s) => s.id === body.id);

    const item: ServerStatusItem = {
      id: body.id.slice(0, 128),
      authorCode,
      authorName:
        typeof body.authorName === 'string' ? body.authorName.slice(0, 48) : authorCode,
      authorPremium: isCertificationActiveForCode(authorCode).isPremium,
      text: typeof body.text === 'string' ? body.text.slice(0, 500) : '',
      mediaType:
        body.mediaType === 'image' ||
        body.mediaType === 'audio' ||
        body.mediaType === 'video'
          ? body.mediaType
          : undefined,
      mediaData: typeof body.mediaData === 'string' ? body.mediaData : undefined,
      mediaMime: typeof body.mediaMime === 'string' ? body.mediaMime : undefined,
      bgTone:
        body.bgTone === 'teal' ||
        body.bgTone === 'slate' ||
        body.bgTone === 'amber' ||
        body.bgTone === 'indigo' ||
        body.bgTone === 'rose'
          ? body.bgTone
          : 'teal',
      createdAt: body.createdAt,
      expiresAt,
      syncStatus: 'synced',
      likes: existingMatch?.likes,
      views: existingMatch?.views,
    };

    const existing = existingList.filter(
      (s) => s.expiresAt > Date.now() && s.id !== item.id
    );
    existing.push(item);
    existing.sort((a, b) => a.createdAt - b.createdAt);
    statusStore.set(authorCode, existing.slice(-20));
    pruneExpiredData();
    persistStateNow();
    broadcastStatusEventToAudience(authorCode, {
      type: 'status:created',
      status: item,
    });
    res.json({ ok: true, id: item.id, serverTime: Date.now() });
  });

  app.post('/api/statuses/:id/view', (req, res) => {
    const id = req.params.id;
    const body = req.body as {
      authorCode?: string;
      viewerCode?: string;
      viewerName?: string;
    };
    const authorCode =
      typeof body?.authorCode === 'string'
        ? body.authorCode.trim().toUpperCase()
        : '';
    const viewerCode =
      typeof body?.viewerCode === 'string'
        ? body.viewerCode.trim().toUpperCase()
        : '';
    if (!id || !authorCode || !viewerCode) {
      res.status(400).json({ error: 'Paramètres de vue invalides.' });
      return;
    }
    const authCheck = verifyCallerForCode(req, viewerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    pruneExpiredData();
    const list = statusStore.get(authorCode) ?? [];
    const target = list.find((s) => s.id === id && s.expiresAt > Date.now());
    if (!target) {
      res.status(404).json({ error: 'Statut introuvable ou expiré.' });
      return;
    }
    if (viewerCode === authorCode) {
      res.json({ ok: true, views: target.views ?? [] });
      return;
    }

    const viewerAcc = accountByCode.get(viewerCode);
    const viewerName =
      (typeof body.viewerName === 'string' && body.viewerName.trim().slice(0, 48)) ||
      viewerAcc?.name ||
      `Ondes-${viewerCode.slice(4)}`;
    const existingViews = Array.isArray(target.views) ? [...target.views] : [];
    const existingIdx = existingViews.findIndex(
      (v) => v.code.toUpperCase() === viewerCode
    );
    const now = Date.now();
    let changed = false;
    if (existingIdx === -1) {
      existingViews.push({ code: viewerCode, name: viewerName, viewedAt: now });
      changed = true;
    } else if (existingViews[existingIdx].name !== viewerName) {
      existingViews[existingIdx] = {
        ...existingViews[existingIdx],
        name: viewerName,
      };
      changed = true;
    }
    target.views = existingViews.slice(-250);
    if (changed) {
      schedulePersist();
      pushToUserSockets(authorCode, {
        type: 'status:viewed',
        statusId: target.id,
        authorCode,
        views: target.views,
      });
    }
    res.json({ ok: true, views: target.views });
  });

  app.post('/api/statuses/:id/like', (req, res) => {
    const id = req.params.id;
    const body = req.body as { authorCode?: string; likerCode?: string };
    const authorCode =
      typeof body?.authorCode === 'string'
        ? body.authorCode.trim().toUpperCase()
        : '';
    const likerCode =
      typeof body?.likerCode === 'string'
        ? body.likerCode.trim().toUpperCase()
        : '';

    if (!id || !authorCode || !likerCode) {
      res.status(400).json({ error: 'Paramètres de mention J’aime invalides.' });
      return;
    }

    const authCheck = verifyCallerForCode(req, likerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    pruneExpiredData();
    const list = statusStore.get(authorCode) ?? [];
    const target = list.find((s) => s.id === id && s.expiresAt > Date.now());
    if (!target) {
      res.status(404).json({ error: 'Statut introuvable ou expiré.' });
      return;
    }

    const currentLikes = new Set(
      (target.likes ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean)
    );
    let liked = false;
    if (currentLikes.has(likerCode)) {
      currentLikes.delete(likerCode);
      liked = false;
    } else {
      currentLikes.add(likerCode);
      liked = true;
    }

    target.likes = Array.from(currentLikes).slice(-200);
    schedulePersist();

    pushToUserSockets(authorCode, {
      type: 'status:liked',
      statusId: target.id,
      authorCode,
      likes: target.likes,
      likerCode,
    });

    res.json({
      ok: true,
      liked,
      likes: target.likes,
      count: target.likes.length,
    });
  });

  app.get('/api/statuses', (req, res) => {
    const rawViewer =
      typeof req.query.viewerCode === 'string' ? req.query.viewerCode.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, rawViewer);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const rawCodes = typeof req.query.codes === 'string' ? req.query.codes : '';
    const codeSet = new Set(
      rawCodes
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => isValidOndesAccountCode(c))
        .slice(0, 65)
    );
    codeSet.add(rawViewer);
    const viewerAcc = accountByCode.get(rawViewer);
    if (viewerAcc) {
      for (const c of viewerAcc.contacts) {
        const cCode = c.code.trim().toUpperCase();
        if (isValidOndesAccountCode(cCode)) {
          codeSet.add(cCode);
        }
      }
    }

    pruneExpiredData();
    const now = Date.now();
    const collected: ServerStatusItem[] = [];
    for (const code of codeSet) {
      const list = statusStore.get(code) ?? [];
      for (const s of list) {
        if (s.expiresAt > now) collected.push(s);
      }
    }

    collected.sort((a, b) => b.createdAt - a.createdAt);
    const statusesSig = crypto
      .createHash('sha1')
      .update(
        collected
          .map(
            (s) =>
              `${s.id}:${s.likes?.length ?? 0}:${s.views?.length ?? 0}:${
                s.authorName ?? ''
              }:${s.authorPremium ? 1 : 0}`
          )
          .join('|')
      )
      .digest('hex')
      .slice(0, 16);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (
      typeof req.query.knownSig === 'string' &&
      req.query.knownSig === statusesSig
    ) {
      res.json({
        unchanged: true,
        statusesSig,
        serverTime: now,
        syncedAuthorCodes: Array.from(codeSet),
      });
      return;
    }

    const knownIdSet = new Set(
      typeof req.query.knownIds === 'string'
        ? req.query.knownIds
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
            .slice(0, 200)
        : []
    );

    const responseStatuses = collected.map((s) => {
      if (knownIdSet.has(s.id) && s.mediaData) {
        const { mediaData: _omitted, ...rest } = s;
        return { ...rest, mediaOmitted: true };
      }
      return s;
    });

    res.json({
      statuses: responseStatuses,
      statusesSig,
      serverTime: now,
      syncedAuthorCodes: Array.from(codeSet),
    });
  });

  app.delete('/api/statuses/:id', (req, res) => {
    const id = req.params.id;
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, code);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const existing = statusStore.get(code) ?? [];
    statusStore.set(
      code,
      existing.filter((s) => s.id !== id)
    );
    persistStateNow();
    broadcastStatusEventToAudience(code, {
      type: 'status:deleted',
      statusId: id,
      authorCode: code,
    });
    res.json({ ok: true });
  });

  // Espace Rencontre : annuaire commun + invitations avec ajout automatique au répertoire
  const normalizeSearchFold = (raw: string): string =>
    raw
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const upsertServerContactForAccount = (
    ownerAccount: AccountRecord,
    peerAccount: AccountRecord,
    now: number
  ): ServerContactItem => {
    const peerCode = peerAccount.code.toUpperCase();
    const peerPremium =
      isCertificationActiveForCode(peerCode).isPremium && !peerAccount.badgeHidden;
    const existingIdx = ownerAccount.contacts.findIndex(
      (c) => !c.isGroup && c.code.toUpperCase() === peerCode
    );
    if (existingIdx >= 0) {
      const existing = ownerAccount.contacts[existingIdx];
      const updated: ServerContactItem = {
        ...existing,
        code: peerCode,
        name: peerAccount.name || existing.name,
        isPremium: peerPremium,
        lastMessageAt: Math.max(existing.lastMessageAt || 0, now),
      };
      ownerAccount.contacts[existingIdx] = updated;
      return updated;
    }
    const created: ServerContactItem = {
      id: `contact-${peerCode.toLowerCase()}-${now}`,
      code: peerCode,
      name: peerAccount.name || `Ondes-${peerCode.slice(4)}`,
      lastMessageAt: now,
      unreadCount: 0,
      isPremium: peerPremium,
    };
    ownerAccount.contacts = [...ownerAccount.contacts, created].slice(-200);
    return created;
  };

  const upsertServerContactSnapshot = (
    ownerAccount: AccountRecord,
    peerCodeRaw: string,
    peerNameRaw: string,
    peerIsPremium: boolean,
    now: number
  ): ServerContactItem => {
    const peerCode = peerCodeRaw.toUpperCase();
    const existing = ownerAccount.contacts.find(
      (c) => !c.isGroup && c.code.toUpperCase() === peerCode
    );
    if (existing) {
      const updated: ServerContactItem = {
        ...existing,
        name: peerNameRaw || existing.name,
        isPremium: peerIsPremium || existing.isPremium,
      };
      ownerAccount.contacts = ownerAccount.contacts.map((c) =>
        c.id === existing.id ? updated : c
      );
      return updated;
    }
    const created: ServerContactItem = {
      id: `contact-${peerCode.toLowerCase()}-${now}`,
      code: peerCode,
      name: peerNameRaw || `Ondes-${peerCode.slice(4)}`,
      lastMessageAt: now,
      unreadCount: 0,
      isPremium: peerIsPremium,
    };
    ownerAccount.contacts = [...ownerAccount.contacts, created].slice(-200);
    return created;
  };

  const enrichFriendInvitation = (
    inv: ServerFriendInvitation
  ): ServerFriendInvitation => {
    const fromAcc = accountByCode.get(inv.fromCode);
    const toAcc = accountByCode.get(inv.toCode);
    const fromStub = hydratedDirectoryByCode.get(inv.fromCode);
    const toStub = hydratedDirectoryByCode.get(inv.toCode);
    const fromCert =
      (isCertificationActiveForCode(inv.fromCode).isPremium && !fromAcc?.badgeHidden) ||
      Boolean(fromStub?.isPremium ?? inv.fromPremium);
    const toCert =
      (isCertificationActiveForCode(inv.toCode).isPremium && !toAcc?.badgeHidden) ||
      Boolean(toStub?.isPremium ?? inv.toPremium);
    return {
      ...inv,
      fromName: fromAcc?.name ?? fromStub?.name ?? inv.fromName,
      fromPremium: fromCert,
      toName: toAcc?.name ?? toStub?.name ?? inv.toName,
      toPremium: toCert,
    };
  };

  app.post('/api/rencontre/hydrate', async (req, res) => {
    const authResult = await authorizeOwnerRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const body = req.body as {
      entries?: Array<{
        code?: string;
        name?: string;
        isPremium?: boolean;
        bio?: string;
        city?: string;
        mood?: string;
        interests?: string[];
        rencontreVisible?: boolean;
        updatedAt?: number;
      }>;
    };
    const entries = Array.isArray(body?.entries) ? body.entries.slice(0, 5000) : [];
    let stored = 0;
    for (const item of entries) {
      const code =
        typeof item?.code === 'string' ? item.code.trim().toUpperCase() : '';
      const name =
        typeof item?.name === 'string' ? item.name.trim().slice(0, 48) : '';
      if (!code || code === 'OND-GUIDE' || !/^OND-[A-Z0-9-]+$/.test(code) || name.length < 2) {
        continue;
      }
      const cleanInterests = Array.isArray(item.interests)
        ? item.interests
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().slice(0, 24))
            .filter(Boolean)
            .slice(0, 5)
        : undefined;
      const itemAvatar = sanitizeAvatarData((item as { avatarData?: unknown }).avatarData);
      hydratedDirectoryByCode.set(code, {
        code,
        name,
        isPremium: Boolean(item.isPremium),
        avatarData: itemAvatar,
        bio: typeof item.bio === 'string' ? item.bio.trim().slice(0, 140) || undefined : undefined,
        city: typeof item.city === 'string' ? item.city.trim().slice(0, 48) || undefined : undefined,
        mood: typeof item.mood === 'string' ? item.mood.trim().slice(0, 60) || undefined : undefined,
        interests: cleanInterests && cleanInterests.length > 0 ? cleanInterests : undefined,
        rencontreVisible: item.rencontreVisible !== false,
        updatedAt: typeof item.updatedAt === 'number' && item.updatedAt > 0 ? item.updatedAt : Date.now(),
      });
      stored += 1;
    }
    if (stored > 0) {
      schedulePersist();
    }
    res.json({ ok: true, hydrated: stored, directorySize: hydratedDirectoryByCode.size });
  });

  app.get('/api/presence', (req, res) => {
    const rawCodes = typeof req.query.codes === 'string' ? req.query.codes : '';
    const requestedCodes = rawCodes
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => /^OND-[A-Z0-9-]+$/.test(c))
      .slice(0, 200);
    const presence: Record<string, { isOnline: boolean; lastSeenAt: number }> = {};
    for (const code of requestedCodes) {
      const online = (wsClientsByCode.get(code)?.size ?? 0) > 0;
      const acc = accountByCode.get(code);
      const stub = hydratedDirectoryByCode.get(code);
      const lastSeenAt = Math.max(
        lastSeenByCode.get(code) ?? 0,
        acc?.lastSeenAt ?? 0,
        acc?.updatedAt ?? 0,
        stub?.updatedAt ?? 0
      );
      presence[code] = { isOnline: online, lastSeenAt };
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ ok: true, presence });
  });

  app.post('/api/rencontre/accept-invite-link', (req, res) => {
    const body = req.body as {
      callerCode?: string;
      targetCode?: string;
      fallbackName?: string;
    };
    const callerCode =
      typeof body?.callerCode === 'string' ? body.callerCode.trim().toUpperCase() : '';
    const targetCode =
      typeof body?.targetCode === 'string' ? body.targetCode.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (!/^OND-[A-Z0-9-]+$/.test(targetCode) || targetCode === callerCode || targetCode === 'OND-GUIDE') {
      res.status(400).json({ error: 'Lien d’invitation invalide.' });
      return;
    }

    const callerAccount = accountByCode.get(callerCode);
    const targetAccount = accountByCode.get(targetCode);
    const targetStub = hydratedDirectoryByCode.get(targetCode);
    const now = Date.now();

    const targetName =
      targetAccount?.name ??
      targetStub?.name ??
      (typeof body.fallbackName === 'string' && body.fallbackName.trim()
        ? body.fallbackName.trim().slice(0, 48)
        : `Ondes-${targetCode.slice(4)}`);
    const targetPremium =
      (isCertificationActiveForCode(targetCode).isPremium && !targetAccount?.badgeHidden) ||
      Boolean(targetStub?.isPremium);
    const targetAvatar = targetAccount?.avatarData ?? targetStub?.avatarData;

    let addedForCaller: ServerContactItem = {
      id: `contact-${targetCode.toLowerCase()}-${now}`,
      code: targetCode,
      name: targetName,
      isPremium: targetPremium,
      avatarData: targetAvatar,
      lastMessageAt: now,
      unreadCount: 0,
    };

    if (callerAccount) {
      addedForCaller = upsertServerContactSnapshot(
        callerAccount,
        targetCode,
        targetName,
        targetPremium,
        now
      );
      if (targetAvatar && !addedForCaller.avatarData) {
        addedForCaller.avatarData = targetAvatar;
      }
    }

    if (targetAccount && callerAccount) {
      const callerPremium =
        isCertificationActiveForCode(callerCode).isPremium && !callerAccount.badgeHidden;
      const contactForTarget = upsertServerContactSnapshot(
        targetAccount,
        callerCode,
        callerAccount.name,
        callerPremium,
        now
      );
      if (callerAccount.avatarData && !contactForTarget.avatarData) {
        contactForTarget.avatarData = callerAccount.avatarData;
      }
      pushToUserSockets(targetCode, {
        type: 'friend:accepted',
        contact: contactForTarget,
      });
    }

    schedulePersist();
    res.json({ ok: true, contact: addedForCaller });
  });

  app.post('/api/rencontre/profile', (req, res) => {
    const body = req.body as {
      code?: string;
      avatarData?: string;
      bio?: string;
      city?: string;
      interests?: string[];
      mood?: string;
      rencontreVisible?: boolean;
    };
    const callerCode =
      typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const acc = accountByCode.get(callerCode);
    if (!acc) {
      res.status(404).json({ error: 'Compte Ondes introuvable.' });
      return;
    }

    if (typeof body.avatarData === 'string') {
      if (body.avatarData === '') {
        acc.avatarData = undefined;
      } else {
        const cleanAvatar = sanitizeAvatarData(body.avatarData);
        if (cleanAvatar) acc.avatarData = cleanAvatar;
      }
    }
    if (typeof body.bio === 'string') {
      acc.bio = body.bio.trim().slice(0, 140) || undefined;
    }
    if (typeof body.city === 'string') {
      acc.city = body.city.trim().slice(0, 48) || undefined;
    }
    if (typeof body.mood === 'string') {
      acc.mood = body.mood.trim().slice(0, 60) || undefined;
    }
    if (Array.isArray(body.interests)) {
      const cleaned = Array.from(
        new Set(
          body.interests
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim().slice(0, 24))
            .filter(Boolean)
        )
      ).slice(0, 5);
      acc.interests = cleaned.length > 0 ? cleaned : undefined;
    }
    if (typeof body.rencontreVisible === 'boolean') {
      acc.rencontreVisible = body.rencontreVisible;
    }
    acc.updatedAt = Date.now();
    persistStateNow();

    res.json({
      ok: true,
      profile: {
        avatarData: acc.avatarData ?? '',
        bio: acc.bio ?? '',
        city: acc.city ?? '',
        mood: acc.mood ?? '',
        interests: acc.interests ?? [],
        rencontreVisible: acc.rencontreVisible !== false,
      },
    });
  });

  app.get('/api/rencontre/blocked', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const callerCode = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const acc = accountByCode.get(callerCode);
    const blocked = (acc?.blockedCodes ?? []).map((code) => {
      const peer = accountByCode.get(code.toUpperCase());
      return {
        code: code.toUpperCase(),
        name: peer?.name ?? `Ondes-${code.slice(4)}`,
      };
    });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ ok: true, blocked });
  });

  app.post('/api/rencontre/block', (req, res) => {
    const body = req.body as {
      callerCode?: string;
      targetCode?: string;
      blocked?: boolean;
    };
    const callerCode =
      typeof body?.callerCode === 'string'
        ? body.callerCode.trim().toUpperCase()
        : '';
    const targetCode =
      typeof body?.targetCode === 'string'
        ? body.targetCode.trim().toUpperCase()
        : '';
    const shouldBlock = body?.blocked !== false;

    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (!/^OND-[A-Z0-9-]+$/.test(targetCode) || targetCode === callerCode) {
      res.status(400).json({ error: 'Identifiant cible invalide.' });
      return;
    }

    const callerAccount = accountByCode.get(callerCode);
    if (!callerAccount) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }

    const set = new Set((callerAccount.blockedCodes ?? []).map((c) => c.toUpperCase()));
    if (shouldBlock) {
      set.add(targetCode);
      for (const [invId, inv] of friendInvitationsStore.entries()) {
        if (
          inv.status === 'pending' &&
          ((inv.fromCode === callerCode && inv.toCode === targetCode) ||
            (inv.fromCode === targetCode && inv.toCode === callerCode))
        ) {
          friendInvitationsStore.delete(invId);
        }
      }
      pushToUserSockets(targetCode, { type: 'friend:updated' });
    } else {
      set.delete(targetCode);
    }
    callerAccount.blockedCodes = Array.from(set).slice(-500);
    persistStateNow();

    res.json({ ok: true, blockedCodes: callerAccount.blockedCodes });
  });

  app.get('/api/rencontre/users', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const callerCode = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const qRaw = typeof req.query.q === 'string' ? req.query.q : '';
    const qNorm = normalizeSearchFold(qRaw);
    const requestedLimit = Number(req.query.limit);
    const limit = Number.isFinite(requestedLimit)
      ? Math.max(1, Math.min(5000, Math.floor(requestedLimit)))
      : 5000;

    const callerAccount = accountByCode.get(callerCode);
    const callerCityNorm = callerAccount?.city
      ? normalizeSearchFold(callerAccount.city)
      : '';
    const callerBlockedSet = new Set(
      (callerAccount?.blockedCodes ?? []).map((c) => c.toUpperCase())
    );
    const callerContactByCode = new Map<string, ServerContactItem>();
    for (const c of callerAccount?.contacts ?? []) {
      if (!c.isGroup && typeof c.code === 'string' && c.code.trim()) {
        callerContactByCode.set(c.code.trim().toUpperCase(), c);
      }
    }
    const contactCodes = new Set(callerContactByCode.keys());

    const outgoingPendingByTarget = new Map<string, string>();
    const incomingPendingBySender = new Map<string, string>();
    for (const inv of friendInvitationsStore.values()) {
      if (inv.status !== 'pending') continue;
      if (inv.fromCode === callerCode) {
        outgoingPendingByTarget.set(inv.toCode, inv.id);
      } else if (inv.toCode === callerCode) {
        incomingPendingBySender.set(inv.fromCode, inv.id);
      }
    }

    type CombinedEntry = {
      code: string;
      name: string;
      updatedAt: number;
      avatarData?: string;
      bio?: string;
      city?: string;
      interests?: string[];
      mood?: string;
      rencontreVisible?: boolean;
      blockedCodes?: string[];
      contacts?: ServerContactItem[];
      badgeHidden?: boolean;
      stubPremium?: boolean;
    };

    const combinedMap = new Map<string, CombinedEntry>();
    for (const stub of hydratedDirectoryByCode.values()) {
      const c = stub.code.toUpperCase();
      combinedMap.set(c, {
        code: c,
        name: stub.name,
        updatedAt: stub.updatedAt ?? 0,
        avatarData: stub.avatarData,
        bio: stub.bio,
        city: stub.city,
        interests: stub.interests,
        mood: stub.mood,
        rencontreVisible: stub.rencontreVisible,
        stubPremium: Boolean(stub.isPremium),
      });
    }
    for (const acc of accountByCode.values()) {
      const c = acc.code.toUpperCase();
      const prevStub = combinedMap.get(c);
      combinedMap.set(c, {
        code: c,
        name: acc.name,
        updatedAt: Math.max(acc.updatedAt ?? 0, lastSeenByCode.get(c) ?? 0),
        avatarData: acc.avatarData ?? prevStub?.avatarData,
        bio: acc.bio,
        city: acc.city,
        interests: acc.interests,
        mood: acc.mood,
        rencontreVisible: acc.rencontreVisible ?? prevStub?.rencontreVisible,
        blockedCodes: acc.blockedCodes,
        contacts: acc.contacts,
        badgeHidden: acc.badgeHidden,
        stubPremium: acc.isPremium,
      });
    }

    const allEligible = Array.from(combinedMap.values()).filter((acc) => {
      const c = acc.code.toUpperCase();
      if (c === callerCode || c === 'OND-GUIDE' || !/^OND-[A-Z0-9-]+$/.test(c)) {
        return false;
      }
      if (callerBlockedSet.has(c)) return false;
      if (
        Array.isArray(acc.blockedCodes) &&
        acc.blockedCodes.some((bc) => bc.toUpperCase() === callerCode)
      ) {
        return false;
      }
      const hasPendingWithCaller =
        incomingPendingBySender.has(c) || outgoingPendingByTarget.has(c);
      if (acc.rencontreVisible === false && !hasPendingWithCaller) {
        return false;
      }
      return true;
    });

    const matched = allEligible.filter((acc) => {
      if (!qNorm) return true;
      const nameNorm = normalizeSearchFold(acc.name || '');
      const codeNorm = acc.code.toLowerCase();
      const shortCodeNorm = codeNorm.replace(/^ond-/, '');
      const cityNorm = normalizeSearchFold(acc.city || '');
      const bioNorm = normalizeSearchFold(acc.bio || '');
      const moodNorm = normalizeSearchFold(acc.mood || '');
      const interestsMatch = (acc.interests ?? []).some((tag) =>
        normalizeSearchFold(tag).includes(qNorm)
      );
      return (
        nameNorm.includes(qNorm) ||
        codeNorm.includes(qNorm) ||
        shortCodeNorm.includes(qNorm) ||
        cityNorm.includes(qNorm) ||
        bioNorm.includes(qNorm) ||
        moodNorm.includes(qNorm) ||
        interestsMatch
      );
    });

    const users = matched
      .map((acc) => {
        const code = acc.code.toUpperCase();
        const isPremium =
          (isCertificationActiveForCode(code).isPremium && !acc.badgeHidden) ||
          Boolean(acc.stubPremium);
        const isOnline = (wsClientsByCode.get(code)?.size ?? 0) > 0;
        const incomingId = incomingPendingBySender.get(code);
        const outgoingId = outgoingPendingByTarget.get(code);
        let relation: 'none' | 'contact' | 'outgoing_pending' | 'incoming_pending' =
          'none';
        let invitationId: string | undefined;
        if (contactCodes.has(code)) {
          relation = 'contact';
        } else if (incomingId) {
          relation = 'incoming_pending';
          invitationId = incomingId;
        } else if (outgoingId) {
          relation = 'outgoing_pending';
          invitationId = outgoingId;
        }

        // Calcul confidentiel des contacts en commun (strictement limités aux contacts déjà dans le répertoire de l'appelant)
        let mutualCount = 0;
        const mutualContacts: Array<{
          code: string;
          name: string;
          isPremium?: boolean;
          avatarData?: string;
        }> = [];
        if (callerContactByCode.size > 0 && Array.isArray(acc.contacts)) {
          const seenMutual = new Set<string>();
          for (const peerContact of acc.contacts) {
            if (!peerContact || peerContact.isGroup || !peerContact.code) continue;
            const pc = peerContact.code.toUpperCase();
            if (pc === callerCode || pc === code || pc === 'OND-GUIDE') continue;
            const callerMatch = callerContactByCode.get(pc);
            if (callerMatch && !seenMutual.has(pc)) {
              seenMutual.add(pc);
              mutualCount += 1;
              if (mutualContacts.length < 50) {
                const knownAcc = accountByCode.get(pc);
                const knownHub = hydratedDirectoryByCode.get(pc);
                const resolvedName =
                  callerMatch.name?.trim() ||
                  knownAcc?.name?.trim() ||
                  knownHub?.name?.trim() ||
                  `Ondes-${pc.slice(4)}`;
                const certActive = isCertificationActiveForCode(pc);
                const resolvedPremium = Boolean(
                  callerMatch.isPremium ||
                    (certActive.isPremium && !knownAcc?.badgeHidden) ||
                    knownHub?.isPremium
                );
                const resolvedAvatar =
                  knownAcc?.avatarData ?? knownHub?.avatarData ?? callerMatch.avatarData;
                mutualContacts.push({
                  code: pc,
                  name: resolvedName,
                  ...(resolvedPremium ? { isPremium: true } : {}),
                  ...(resolvedAvatar ? { avatarData: resolvedAvatar } : {}),
                });
              }
            }
          }
        }

        const effectiveLastSeen = Math.max(
          acc.updatedAt ?? 0,
          lastSeenByCode.get(code) ?? 0
        );
        return {
          code,
          name: acc.name,
          isPremium,
          avatarData: acc.avatarData,
          updatedAt: acc.updatedAt ?? 0,
          lastSeenAt: effectiveLastSeen,
          isOnline,
          bio: acc.bio,
          city: acc.city,
          interests: acc.interests,
          mood: acc.mood,
          mutualCount,
          mutualContacts,
          relation,
          invitationId,
        };
      })
      .sort((a, b) => {
        if (qNorm) {
          const aExact =
            normalizeSearchFold(a.name) === qNorm ||
            a.code.toLowerCase() === qNorm;
          const bExact =
            normalizeSearchFold(b.name) === qNorm ||
            b.code.toLowerCase() === qNorm;
          if (aExact !== bExact) return aExact ? -1 : 1;
        }
        const relRank = (r: string) =>
          r === 'incoming_pending' ? 0 : r === 'outgoing_pending' ? 1 : r === 'none' ? 2 : 3;
        const rDiff = relRank(a.relation) - relRank(b.relation);
        if (rDiff !== 0) return rDiff;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        if ((a.mutualCount > 0) !== (b.mutualCount > 0)) {
          return a.mutualCount > 0 ? -1 : 1;
        }
        if (callerCityNorm) {
          const aSameCity = normalizeSearchFold(a.city || '') === callerCityNorm;
          const bSameCity = normalizeSearchFold(b.city || '') === callerCityNorm;
          if (aSameCity !== bSameCity) return aSameCity ? -1 : 1;
        }
        if (a.isPremium !== b.isPremium) return a.isPremium ? -1 : 1;
        if (a.mutualCount !== b.mutualCount) return b.mutualCount - a.mutualCount;
        return b.updatedAt - a.updatedAt;
      })
      .slice(0, limit);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ok: true,
      users,
      totalUsers: allEligible.length,
      matchedCount: matched.length,
      pendingIncomingCount: incomingPendingBySender.size,
      callerCity: callerAccount?.city ?? '',
      blockedCount: callerBlockedSet.size,
    });
  });

  app.get('/api/rencontre/invitations', (req, res) => {
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const callerCode = rawCode.trim().toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const callerAccount = accountByCode.get(callerCode);
    const callerBlockedSet = new Set(
      (callerAccount?.blockedCodes ?? []).map((c) => c.toUpperCase())
    );

    const incoming: ServerFriendInvitation[] = [];
    const outgoing: ServerFriendInvitation[] = [];

    for (const inv of friendInvitationsStore.values()) {
      if (inv.status !== 'pending') continue;
      if (inv.toCode === callerCode) {
        if (!callerBlockedSet.has(inv.fromCode.toUpperCase())) {
          incoming.push(enrichFriendInvitation(inv));
        }
      } else if (inv.fromCode === callerCode) {
        if (!callerBlockedSet.has(inv.toCode.toUpperCase())) {
          outgoing.push(enrichFriendInvitation(inv));
        }
      }
    }

    incoming.sort((a, b) => b.createdAt - a.createdAt);
    outgoing.sort((a, b) => b.createdAt - a.createdAt);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ ok: true, incoming, outgoing });
  });

  app.post('/api/rencontre/invite', async (req, res) => {
    const body = req.body as {
      fromCode?: string;
      toCode?: string;
      toName?: string;
      toPremium?: boolean;
      note?: string;
    };
    const fromCode =
      typeof body?.fromCode === 'string' ? body.fromCode.trim().toUpperCase() : '';
    const toCode =
      typeof body?.toCode === 'string' ? body.toCode.trim().toUpperCase() : '';
    const fallbackToName =
      typeof body?.toName === 'string' && body.toName.trim().length >= 2
        ? body.toName.trim().slice(0, 48)
        : '';
    const cleanNote =
      typeof body?.note === 'string'
        ? body.note.trim().replace(/\s+/g, ' ').slice(0, 160)
        : '';

    const authCheck = verifyCallerForCode(req, fromCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    if (!/^OND-[A-Z0-9-]+$/.test(toCode) || toCode === 'OND-GUIDE') {
      res.status(400).json({ error: 'Identifiant Ondes cible invalide.' });
      return;
    }
    if (fromCode === toCode) {
      res.status(400).json({ error: 'Vous ne pouvez pas vous inviter vous-même.' });
      return;
    }

    const fromAccount = accountByCode.get(fromCode);
    const toAccount = accountByCode.get(toCode);
    const toStub = hydratedDirectoryByCode.get(toCode);
    const resolvedToName =
      toAccount?.name ?? toStub?.name ?? fallbackToName;
    if (!fromAccount || (!toAccount && !resolvedToName)) {
      res.status(404).json({ error: 'Compte Ondes introuvable.' });
      return;
    }

    const fromBlockedTo = (fromAccount.blockedCodes ?? []).some(
      (c) => c.toUpperCase() === toCode
    );
    const toBlockedFrom = (toAccount?.blockedCodes ?? []).some(
      (c) => c.toUpperCase() === fromCode
    );
    if (fromBlockedTo || toBlockedFrom) {
      res.status(403).json({ error: 'Invitation impossible avec cet utilisateur.' });
      return;
    }

    const now = Date.now();
    const fromHasTo = fromAccount.contacts.some(
      (c) => !c.isGroup && c.code.toUpperCase() === toCode
    );
    const toHasFrom = Boolean(
      toAccount?.contacts.some(
        (c) => !c.isGroup && c.code.toUpperCase() === fromCode
      )
    );
    if (fromHasTo && toHasFrom) {
      res.json({ ok: true, alreadyContact: true });
      return;
    }

    // Si l'autre utilisateur nous a déjà envoyé une invitation en attente, on accepte automatiquement des deux côtés !
    const reciprocalPending = Array.from(friendInvitationsStore.values()).find(
      (inv) =>
        inv.status === 'pending' &&
        inv.fromCode === toCode &&
        inv.toCode === fromCode
    );
    if (reciprocalPending) {
      reciprocalPending.status = 'accepted';
      reciprocalPending.updatedAt = now;
      const toIsPremium =
        (isCertificationActiveForCode(toCode).isPremium && !toAccount?.badgeHidden) ||
        Boolean(toStub?.isPremium ?? body?.toPremium);
      const fromIsPremium =
        isCertificationActiveForCode(fromCode).isPremium && !fromAccount.badgeHidden;
      const contactForCaller = upsertServerContactSnapshot(
        fromAccount,
        toCode,
        resolvedToName,
        toIsPremium,
        now
      );
      if (toAccount) {
        const contactForPeer = upsertServerContactSnapshot(
          toAccount,
          fromCode,
          fromAccount.name,
          fromIsPremium,
          now
        );
        pushToUserSockets(toCode, {
          type: 'friend:accepted',
          invitationId: reciprocalPending.id,
          contact: contactForPeer,
        });
      }
      persistStateNow();

      pushToUserSockets(fromCode, {
        type: 'friend:accepted',
        invitationId: reciprocalPending.id,
        contact: contactForCaller,
      });
      void sendWebPushToCode(toCode, {
        title: `${fromAccount.name} a accepté votre invitation`,
        body: 'Vous êtes maintenant ajoutés dans votre répertoire Ondes.',
        tag: `ondes-friend-${reciprocalPending.id}`,
        url: '/?tab=rencontre',
        type: 'friend_accept',
      });

      res.json({
        ok: true,
        reciprocalAccepted: true,
        invitation: enrichFriendInvitation(reciprocalPending),
        addedContact: contactForCaller,
      });
      return;
    }

    // Éviter les doublons d'invitation en attente dans le même sens
    const existingPending = Array.from(friendInvitationsStore.values()).find(
      (inv) =>
        inv.status === 'pending' &&
        inv.fromCode === fromCode &&
        inv.toCode === toCode
    );
    if (existingPending) {
      if (cleanNote && !existingPending.note) {
        existingPending.note = cleanNote;
        existingPending.updatedAt = now;
        persistStateNow();
      }
      const existingEnriched = enrichFriendInvitation(existingPending);
      pushToUserSockets(toCode, {
        type: 'friend:invite',
        invitation: existingEnriched,
      });
      res.json({
        ok: true,
        alreadyPending: true,
        invitation: existingEnriched,
      });
      return;
    }

    const fromCert =
      isCertificationActiveForCode(fromCode).isPremium && !fromAccount.badgeHidden;
    const toCert =
      (isCertificationActiveForCode(toCode).isPremium && !toAccount?.badgeHidden) ||
      Boolean(toStub?.isPremium ?? body?.toPremium);

    const created: ServerFriendInvitation = {
      id: `inv-${crypto.randomUUID()}`,
      fromCode,
      fromName: fromAccount.name,
      fromPremium: fromCert,
      toCode,
      toName: resolvedToName,
      toPremium: toCert,
      ...(cleanNote ? { note: cleanNote } : {}),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    friendInvitationsStore.set(created.id, created);
    persistStateNow();

    const enriched = enrichFriendInvitation(created);
    pushToUserSockets(toCode, {
      type: 'friend:invite',
      invitation: enriched,
    });
    void sendWebPushToCode(toCode, {
      title: 'Nouvelle invitation Ondes Rencontre',
      body: cleanNote
        ? `${fromAccount.name} : « ${cleanNote} »`
        : `${fromAccount.name} (${fromCode}) souhaite rejoindre votre répertoire.`,
      tag: `ondes-invite-${created.id}`,
      url: '/?tab=rencontre',
      type: 'invite',
    });

    res.json({ ok: true, invitation: enriched });
  });

  app.post('/api/rencontre/invitations/restore', (req, res) => {
    const ipKey = getClientIp(req);
    if (!checkAuthRateLimit(`inv-restore:${ipKey}`)) {
      res.status(429).json({ error: 'Trop de requêtes. Patientez un instant.' });
      return;
    }

    const body = req.body as {
      callerCode?: string;
      invitation?: Partial<ServerFriendInvitation>;
    };
    const callerCode =
      typeof body?.callerCode === 'string'
        ? body.callerCode.trim().toUpperCase()
        : '';
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const raw = body?.invitation;
    const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
    const fromCode =
      typeof raw?.fromCode === 'string' ? raw.fromCode.trim().toUpperCase() : '';
    const toCode =
      typeof raw?.toCode === 'string' ? raw.toCode.trim().toUpperCase() : '';
    const fromName =
      typeof raw?.fromName === 'string' ? raw.fromName.trim().slice(0, 48) : '';
    const toName =
      typeof raw?.toName === 'string' ? raw.toName.trim().slice(0, 48) : '';
    const cleanNote =
      typeof raw?.note === 'string'
        ? raw.note.trim().replace(/\s+/g, ' ').slice(0, 160)
        : '';

    if (
      !/^inv-[a-zA-Z0-9_-]{6,92}$/.test(id) ||
      !/^OND-[A-Z0-9-]+$/.test(fromCode) ||
      !/^OND-[A-Z0-9-]+$/.test(toCode) ||
      fromCode === toCode ||
      toCode === 'OND-GUIDE' ||
      fromCode === 'OND-GUIDE' ||
      !fromName ||
      !toName
    ) {
      res.status(400).json({ error: 'Invitation invalide.' });
      return;
    }

    if (callerCode !== fromCode && callerCode !== toCode) {
      res.status(403).json({ error: 'Accès refusé pour cette invitation.' });
      return;
    }

    if (friendInvitationsStore.has(id)) {
      res.json({ ok: true, existed: true });
      return;
    }

    const fromAccount = accountByCode.get(fromCode);
    const toAccount = accountByCode.get(toCode);
    const fromBlockedTo = Boolean(
      fromAccount?.blockedCodes?.some((c) => c.toUpperCase() === toCode)
    );
    const toBlockedFrom = Boolean(
      toAccount?.blockedCodes?.some((c) => c.toUpperCase() === fromCode)
    );
    if (fromBlockedTo || toBlockedFrom) {
      res.status(403).json({ error: 'Invitation bloquée.' });
      return;
    }

    const fromHasTo = Boolean(
      fromAccount?.contacts.some((c) => !c.isGroup && c.code.toUpperCase() === toCode)
    );
    const toHasFrom = Boolean(
      toAccount?.contacts.some((c) => !c.isGroup && c.code.toUpperCase() === fromCode)
    );
    if (fromHasTo && toHasFrom) {
      res.json({ ok: true, alreadyContact: true });
      return;
    }

    const duplicatePending = Array.from(friendInvitationsStore.values()).some(
      (inv) =>
        inv.status === 'pending' &&
        inv.fromCode === fromCode &&
        inv.toCode === toCode
    );
    if (duplicatePending) {
      res.json({ ok: true, existed: true });
      return;
    }

    const now = Date.now();
    const createdAt =
      typeof raw?.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
        ? Math.min(now, Math.floor(raw.createdAt))
        : now;
    const updatedAt =
      typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt >= createdAt
        ? Math.min(now, Math.floor(raw.updatedAt))
        : createdAt;

    const restored: ServerFriendInvitation = {
      id,
      fromCode,
      fromName: fromAccount?.name ?? fromName,
      fromPremium: Boolean(raw?.fromPremium),
      toCode,
      toName: toAccount?.name ?? toName,
      toPremium: Boolean(raw?.toPremium),
      ...(cleanNote ? { note: cleanNote } : {}),
      status: 'pending',
      createdAt,
      updatedAt,
    };
    friendInvitationsStore.set(restored.id, restored);
    schedulePersist();
    res.json({ ok: true, restored: true, invitation: enrichFriendInvitation(restored) });
  });

  app.post('/api/rencontre/invitations/:id/respond', async (req, res) => {
    const id = req.params.id;
    const body = req.body as {
      responderCode?: string;
      action?: 'accept' | 'reject' | 'cancel';
    };
    const responderCode =
      typeof body?.responderCode === 'string'
        ? body.responderCode.trim().toUpperCase()
        : '';
    const action = body?.action;

    const authCheck = verifyCallerForCode(req, responderCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (action !== 'accept' && action !== 'reject' && action !== 'cancel') {
      res.status(400).json({ error: 'Action invalide.' });
      return;
    }

    const inv = friendInvitationsStore.get(id);
    if (!inv) {
      res.status(404).json({ error: 'Invitation introuvable.' });
      return;
    }

    if (action === 'cancel') {
      if (inv.fromCode !== responderCode) {
        res.status(403).json({ error: 'Seul l’expéditeur peut annuler cette invitation.' });
        return;
      }
      friendInvitationsStore.delete(id);
      schedulePersist();
      pushToUserSockets(inv.toCode, { type: 'friend:updated', invitationId: id });
      pushToUserSockets(inv.fromCode, { type: 'friend:updated', invitationId: id });
      res.json({ ok: true, action: 'cancel' });
      return;
    }

    if (inv.toCode !== responderCode) {
      res.status(403).json({ error: 'Seul le destinataire peut répondre à cette invitation.' });
      return;
    }

    if (inv.status !== 'pending') {
      res.json({ ok: true, invitation: enrichFriendInvitation(inv) });
      return;
    }

    const now = Date.now();
    if (action === 'reject') {
      inv.status = 'rejected';
      inv.updatedAt = now;
      schedulePersist();
      pushToUserSockets(inv.fromCode, { type: 'friend:updated', invitationId: id });
      pushToUserSockets(inv.toCode, { type: 'friend:updated', invitationId: id });
      res.json({ ok: true, action: 'reject', invitation: enrichFriendInvitation(inv) });
      return;
    }

    // action === 'accept' : ajout automatique dans le répertoire des deux comptes
    const fromAccount = accountByCode.get(inv.fromCode);
    const toAccount = accountByCode.get(inv.toCode);
    if (!toAccount) {
      res.status(404).json({ error: 'Compte Ondes introuvable.' });
      return;
    }

    inv.status = 'accepted';
    inv.updatedAt = now;

    for (const other of friendInvitationsStore.values()) {
      if (
        other.id !== inv.id &&
        other.status === 'pending' &&
        ((other.fromCode === inv.fromCode && other.toCode === inv.toCode) ||
          (other.fromCode === inv.toCode && other.toCode === inv.fromCode))
      ) {
        other.status = 'accepted';
        other.updatedAt = now;
      }
    }

    const fromStub = hydratedDirectoryByCode.get(inv.fromCode);
    const fromNameResolved = fromAccount?.name ?? fromStub?.name ?? inv.fromName;
    const fromPremiumResolved =
      (isCertificationActiveForCode(inv.fromCode).isPremium &&
        !fromAccount?.badgeHidden) ||
      Boolean(fromStub?.isPremium ?? inv.fromPremium);
    const toPremiumResolved =
      isCertificationActiveForCode(inv.toCode).isPremium && !toAccount.badgeHidden;

    if (fromAccount) {
      const contactForSender = upsertServerContactSnapshot(
        fromAccount,
        toAccount.code,
        toAccount.name,
        toPremiumResolved,
        now
      );
      pushToUserSockets(inv.fromCode, {
        type: 'friend:accepted',
        invitationId: inv.id,
        contact: contactForSender,
      });
    }
    const contactForResponder = upsertServerContactSnapshot(
      toAccount,
      inv.fromCode,
      fromNameResolved,
      fromPremiumResolved,
      now
    );
    persistStateNow();

    pushToUserSockets(inv.toCode, {
      type: 'friend:accepted',
      invitationId: inv.id,
      contact: contactForResponder,
    });

    void sendWebPushToCode(inv.fromCode, {
      title: `${toAccount.name} a accepté votre invitation`,
      body: 'Vous êtes maintenant ajoutés dans votre répertoire Ondes.',
      tag: `ondes-accepted-${inv.id}`,
      url: '/?tab=rencontre',
      type: 'friend_accept',
    });

    res.json({
      ok: true,
      action: 'accept',
      invitation: enrichFriendInvitation(inv),
      addedContact: contactForResponder,
    });
  });

  // Shorts TikTok (résolution oEmbed réelle + flux partagé)
  app.get('/api/shorts', async (_req, res) => {
    if (shortsStore.length === 0) {
      try {
        const officialSample = await resolveTikTokUrl(
          'https://www.tiktok.com/@scout2015/video/6718335390845095173'
        );
        shortsStore.push({
          id: `tiktok-${officialSample.videoId}`,
          source: 'tiktok',
          title: officialSample.title,
          authorName: officialSample.authorName,
          videoId: officialSample.videoId,
          tiktokUrl: officialSample.tiktokUrl,
          thumbnailUrl: officialSample.thumbnailUrl,
          createdAt: Date.now(),
        });
        schedulePersist();
      } catch {
        // Return empty array if TikTok unreachable
      }
    }
    const sorted = [...shortsStore].sort((a, b) => b.createdAt - a.createdAt);
    res.json({ shorts: sorted });
  });

  app.post('/api/shorts/resolve', async (req, res) => {
    const body = req.body as {
      url?: string;
      addedByCode?: string;
      saveToFeed?: boolean;
    };
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Collez un lien TikTok valide.' });
      return;
    }

    const addedByCode =
      typeof body?.addedByCode === 'string'
        ? body.addedByCode.trim().toUpperCase()
        : '';
    if (body.saveToFeed !== false || addedByCode) {
      const authCheck = verifyCallerForCode(req, addedByCode);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ error: authCheck.error });
        return;
      }
    }

    try {
      const resolved = await resolveTikTokUrl(rawUrl);
      const item: ServerShortItem = {
        id: `tiktok-${resolved.videoId}`,
        source: 'tiktok',
        title: resolved.title,
        authorName: resolved.authorName,
        videoId: resolved.videoId,
        tiktokUrl: resolved.tiktokUrl,
        thumbnailUrl: isSafeHttpsUrl(resolved.thumbnailUrl)
          ? resolved.thumbnailUrl
          : undefined,
        addedByCode: addedByCode || undefined,
        createdAt: Date.now(),
      };

      if (body.saveToFeed !== false) {
        const idx = shortsStore.findIndex((s) => s.videoId === item.videoId);
        if (idx !== -1) {
          shortsStore[idx] = { ...shortsStore[idx], ...item };
        } else {
          shortsStore.push(item);
        }
        schedulePersist();
      }

      res.json({ short: item });
    } catch (err) {
      const msg =
        err instanceof Error &&
        /TikTok|vidéo/i.test(err.message) &&
        err.message.length < 160
          ? err.message
          : 'Impossible de charger cette vidéo TikTok.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/shorts/:id/react', (req, res) => {
    const shortId = req.params.id?.trim().slice(0, 128);
    const body = req.body as { userCode?: string; emoji?: string };
    const userCode =
      typeof body?.userCode === 'string' ? body.userCode.trim().toUpperCase() : '';
    const emoji = typeof body?.emoji === 'string' ? body.emoji.trim().slice(0, 16) : '';
    const ALLOWED = new Set(['like', '❤️', '🔥', '😂', '👏', '😮']);

    if (!shortId || !userCode || !ALLOWED.has(emoji)) {
      res.status(400).json({ error: 'Réaction invalide.' });
      return;
    }
    const authCheck = verifyCallerForCode(req, userCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const stored = shortsStore.find((s) => s.id === shortId);
    let entry = stored
      ? {
          likes: [...(stored.likes ?? [])],
          reactions: { ...(stored.reactions ?? {}) },
        }
      : shortsFeedbackById.get(shortId) ?? { likes: [], reactions: {} };

    if (emoji === 'like') {
      const set = new Set(entry.likes.map((c) => c.toUpperCase()));
      if (set.has(userCode)) set.delete(userCode);
      else set.add(userCode);
      entry.likes = Array.from(set).slice(-300);
    } else {
      const set = new Set((entry.reactions[emoji] ?? []).map((c) => c.toUpperCase()));
      if (set.has(userCode)) set.delete(userCode);
      else set.add(userCode);
      if (set.size === 0) {
        delete entry.reactions[emoji];
      } else {
        entry.reactions[emoji] = Array.from(set).slice(-300);
      }
    }

    if (stored) {
      stored.likes = entry.likes;
      stored.reactions = entry.reactions;
      schedulePersist();
    } else {
      shortsFeedbackById.set(shortId, entry);
    }

    res.json({ ok: true, id: shortId, likes: entry.likes, reactions: entry.reactions });
  });

  // =========================================================================
  // Canaux façon Telegram (création, abonnements, vidéos sur disque, posts)
  // =========================================================================
  const CHANNEL_MEDIA_FILENAME_RE = /^vid-[a-z0-9-]+\.(mp4|webm|mov|m4v|ogv)$/;
  const CHANNEL_MEDIA_PREFIX = '/api/channels/media/';
  const MAX_CHANNEL_VIDEO_BYTES = 25 * 1024 * 1024;
  const ALLOWED_VIDEO_MIMES: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/x-m4v': 'm4v',
    'video/ogg': 'ogv',
  };
  const EXT_TO_VIDEO_MIME: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    m4v: 'video/x-m4v',
    ogv: 'video/ogg',
  };
  const CHANNEL_REACTIONS = new Set(['❤️', '🔥', '👏', '😂', '😮']);

  const normalizeChannelHandle = (raw: string): string =>
    raw
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]+/g, '')
      .slice(0, 28);

  const extractYouTubeId = (rawUrl: string): string | null => {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      let candidate = '';
      if (host === 'youtu.be') {
        candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      } else if (
        host === 'youtube.com' ||
        host === 'www.youtube.com' ||
        host === 'm.youtube.com' ||
        host === 'www.youtube-nocookie.com'
      ) {
        if (parsed.pathname === '/watch') {
          candidate = parsed.searchParams.get('v') ?? '';
        } else {
          const parts = parsed.pathname.split('/').filter(Boolean);
          if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
            candidate = parts[1] ?? '';
          }
        }
      }
      return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
    } catch {
      return null;
    }
  };

  const safeDeleteChannelMediaFile = (mediaUrl?: string) => {
    if (!mediaUrl || !mediaUrl.startsWith(CHANNEL_MEDIA_PREFIX)) return;
    const filename = path.basename(mediaUrl.slice(CHANNEL_MEDIA_PREFIX.length));
    if (!CHANNEL_MEDIA_FILENAME_RE.test(filename)) return;
    const target = path.join(CHANNEL_MEDIA_DIR, filename);
    fs.promises.unlink(target).catch(() => {});
  };

  const enrichChannel = (ch: ServerChannel) => {
    const ownerAcc = accountByCode.get(ch.ownerCode);
    const cert = isCertificationActiveForCode(ch.ownerCode);
    const postCount = channelPostsStore.filter((p) => p.channelId === ch.id).length;
    return {
      id: ch.id,
      handle: ch.handle,
      name: ch.name,
      description: ch.description,
      ownerCode: ch.ownerCode,
      ownerName: ownerAcc?.name || ch.ownerName,
      ownerPremium: cert.isPremium,
      isCertified: Boolean(ch.isCertified),
      certifiedAt: ch.certifiedAt,
      subscribers: ch.subscribers,
      subscriberCount: ch.subscribers.length,
      postCount,
      createdAt: ch.createdAt,
      lastPostAt: ch.lastPostAt,
    };
  };

  const enrichChannelPost = (p: ServerChannelPost) => {
    const ch = channelsStore.get(p.channelId);
    const cert = isCertificationActiveForCode(p.authorCode);
    return {
      ...p,
      channelName: ch?.name ?? 'Canal Ondes',
      channelHandle: ch?.handle ?? '',
      channelCertified: Boolean(ch?.isCertified),
      authorPremium: cert.isPremium,
    };
  };

  app.get('/api/channels/media/:filename', (req, res) => {
    const rawName = path.basename(String(req.params.filename || '').trim());
    if (!CHANNEL_MEDIA_FILENAME_RE.test(rawName)) {
      res.status(400).end('Invalid media name');
      return;
    }
    const ext = rawName.split('.').pop()?.toLowerCase() ?? 'mp4';
    const contentType = EXT_TO_VIDEO_MIME[ext] ?? 'application/octet-stream';
    const filePath = path.join(CHANNEL_MEDIA_DIR, rawName);

    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.status(404).end('Video not found');
        return;
      }
      const total = stat.size;
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('Content-Type', contentType);
      const wantsDownload =
        String(req.query.download || '').trim() === '1' ||
        String(req.query.download || '').trim().toLowerCase() === 'true';
      if (wantsDownload) {
        const requestedBase = String(req.query.name || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
        const safeDownloadName = `${requestedBase || rawName.replace(/\.[^.]+$/, '')}.${ext}`;
        res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      } else {
        res.setHeader('Content-Disposition', 'inline');
      }

      const range = req.headers.range;
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(filePath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });
        res.on('close', () => {
          stream.destroy();
        });
        stream.pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(total));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', () => {
        stream.destroy();
      });
      stream.pipe(res);
    });
  });

  interface CloudinaryConfig {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
    folder: string;
  }

  const getCloudinaryConfig = (): CloudinaryConfig | null => {
    const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
    const rawFolder = String(process.env.CLOUDINARY_FOLDER || 'ondes-channels').trim();
    if (!cloudName || !apiKey || !apiSecret) return null;
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(cloudName)) return null;
    const folder = /^[a-zA-Z0-9_/-]{1,80}$/.test(rawFolder)
      ? rawFolder.replace(/^\/+|\/+$/g, '') || 'ondes-channels'
      : 'ondes-channels';
    return { cloudName, apiKey, apiSecret, folder };
  };

  const isTrustedCloudinaryVideoUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return host === 'res.cloudinary.com' || host.endsWith('.cloudinary.com');
    } catch {
      return false;
    }
  };

  const uploadVideoFileToCloudinary = async (
    filePath: string,
    mimeType: string,
    publicId: string,
    cfg: CloudinaryConfig
  ): Promise<{ secureUrl: string; bytes: number }> => {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `folder=${cfg.folder}&public_id=${publicId}&timestamp=${timestamp}`;
    const signature = crypto
      .createHash('sha1')
      .update(`${paramsToSign}${cfg.apiSecret}`)
      .digest('hex');

    const fileBuffer = await fs.promises.readFile(filePath);
    const safeExt = ALLOWED_VIDEO_MIMES[mimeType] ?? 'mp4';
    const form = new FormData();
    form.append('file', new Blob([fileBuffer], { type: mimeType }), `${publicId}.${safeExt}`);
    form.append('api_key', cfg.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', cfg.folder);
    form.append('public_id', publicId);
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/video/upload`;
    const response = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(90_000),
    });

    const data = (await response.json().catch(() => ({}))) as {
      secure_url?: string;
      bytes?: number;
      error?: { message?: string };
    };
    if (!response.ok || !data.secure_url || !isTrustedCloudinaryVideoUrl(data.secure_url)) {
      throw new Error(data.error?.message || 'Cloudinary upload failed');
    }
    return {
      secureUrl: data.secure_url,
      bytes: typeof data.bytes === 'number' && data.bytes > 0 ? data.bytes : fileBuffer.length,
    };
  };

  app.get('/api/channels/media-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ cloudStorageEnabled: Boolean(getCloudinaryConfig()) });
  });

  app.post('/api/channels/upload', (req, res) => {
    const ip = getClientIp(req);
    if (!checkBoundedRateLimit(apiRouteRateLimitMap, `channel-upload:${ip}`, 20, 60_000)) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'Trop de vidéos envoyées. Patientez une minute.' });
      return;
    }

    const ownerCode = String(
      req.headers['x-ondes-owner-code'] || req.query.ownerCode || ''
    )
      .trim()
      .toUpperCase();
    const channelId = String(
      req.headers['x-ondes-channel-id'] || req.query.channelId || ''
    ).trim();
    const originalFilename = String(
      req.headers['x-ondes-filename'] || req.query.filename || ''
    ).trim();

    const authCheck = verifyCallerForCode(req, ownerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (!/^ch-[a-zA-Z0-9_-]{3,60}$/.test(channelId)) {
      res.status(400).json({ error: 'Identifiant de canal invalide.' });
      return;
    }
    const channel = channelsStore.get(channelId);
    const isNamedAdmin = Boolean(channelAdminsStore.get(channelId)?.has(ownerCode));
    if (channel && channel.ownerCode.toUpperCase() !== ownerCode && !isNamedAdmin) {
      res.status(403).json({ error: 'Seuls le créateur et les admins peuvent publier ici.' });
      return;
    }

    const rawContentType = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    let ext = ALLOWED_VIDEO_MIMES[rawContentType] ?? '';
    if (!ext && originalFilename) {
      const candidateExt = originalFilename.split('.').pop()?.toLowerCase() ?? '';
      if (EXT_TO_VIDEO_MIME[candidateExt]) {
        ext = candidateExt;
      }
    }
    if (!ext) {
      res.status(400).json({
        error: 'Format vidéo non pris en charge (utilisez MP4, WebM, MOV, M4V ou OGV).',
      });
      return;
    }

    const contentLength = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_CHANNEL_VIDEO_BYTES) {
      res.status(413).json({ error: 'Vidéo trop volumineuse (maximum 25 Mo).' });
      return;
    }

    try {
      fs.mkdirSync(CHANNEL_MEDIA_DIR, { recursive: true });
    } catch {
      res.status(500).json({ error: 'Stockage média indisponible.' });
      return;
    }

    const mediaId = `vid-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}`;
    const finalName = `${mediaId}.${ext}`;
    const tmpPath = path.join(CHANNEL_MEDIA_DIR, `.tmp-${finalName}`);
    const finalPath = path.join(CHANNEL_MEDIA_DIR, finalName);
    const resolvedMime = EXT_TO_VIDEO_MIME[ext] ?? 'video/mp4';

    const out = fs.createWriteStream(tmpPath);
    let received = 0;
    let finished = false;

    const cleanup = () => {
      try {
        out.destroy();
      } catch {
        // ignore
      }
      fs.promises.unlink(tmpPath).catch(() => {});
    };

    const fail = (status: number, message: string) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (finished) return;
      received += chunk.length;
      if (received > MAX_CHANNEL_VIDEO_BYTES) {
        req.pause();
        fail(413, 'Vidéo trop volumineuse (maximum 25 Mo).');
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => {
          if (!finished) req.resume();
        });
      }
    });

    req.on('aborted', () => {
      fail(400, 'Envoi de la vidéo interrompu.');
    });

    req.on('error', () => {
      fail(500, 'Erreur lors de la réception de la vidéo.');
    });

    out.on('error', () => {
      fail(500, 'Erreur d’écriture de la vidéo sur le serveur.');
    });

    req.on('end', () => {
      if (finished) return;
      if (received === 0) {
        fail(400, 'Le fichier vidéo est vide.');
        return;
      }
      out.end(async () => {
        if (finished) return;
        const cloudinaryCfg = getCloudinaryConfig();
        if (cloudinaryCfg) {
          try {
            const uploaded = await uploadVideoFileToCloudinary(
              tmpPath,
              resolvedMime,
              mediaId,
              cloudinaryCfg
            );
            finished = true;
            await fs.promises.unlink(tmpPath).catch(() => {});
            res.status(201).json({
              ok: true,
              mediaUrl: uploaded.secureUrl,
              mediaMime: resolvedMime,
              mediaSize: uploaded.bytes,
              persistent: true,
            });
          } catch {
            fail(502, 'Problème avec la vidéo. Réessayez dans un instant.');
          }
          return;
        }

        fs.rename(tmpPath, finalPath, (renameErr) => {
          if (renameErr) {
            fail(500, 'Impossible de finaliser la vidéo.');
            return;
          }
          finished = true;
          res.status(201).json({
            ok: true,
            mediaUrl: `${CHANNEL_MEDIA_PREFIX}${finalName}`,
            mediaMime: resolvedMime,
            mediaSize: received,
            persistent: false,
          });
        });
      });
    });
  });

  app.get('/api/channels', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    let channels = Array.from(channelsStore.values()).map(enrichChannel);
    if (q) {
      channels = channels.filter(
        (ch) =>
          ch.name.toLowerCase().includes(q) ||
          ch.handle.toLowerCase().includes(q) ||
          ch.description.toLowerCase().includes(q) ||
          ch.ownerName.toLowerCase().includes(q)
      );
    }
    channels.sort((a, b) => (b.lastPostAt || b.createdAt) - (a.lastPostAt || a.createdAt));

    const channelIds = q ? new Set(channels.map((c) => c.id)) : null;
    const posts = [...channelPostsStore]
      .filter((p) => !channelIds || channelIds.has(p.channelId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 150)
      .map(enrichChannelPost);

    res.json({ channels, posts });
  });

  app.get('/api/channels/:id/posts', (req, res) => {
    const channelId = String(req.params.id || '').trim();
    const channel = channelsStore.get(channelId);
    if (!channel) {
      res.status(404).json({ error: 'Canal introuvable.' });
      return;
    }
    const posts = channelPostsStore
      .filter((p) => p.channelId === channelId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 200)
      .map(enrichChannelPost);
    res.json({ channel: enrichChannel(channel), posts });
  });

  app.post('/api/channels', (req, res) => {
    const ip = getClientIp(req);
    if (!checkBoundedRateLimit(apiRouteRateLimitMap, `channels-create:${ip}`, 15, 60_000)) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'Trop de créations de canaux. Patientez une minute.' });
      return;
    }
    const body = req.body as {
      ownerCode?: string;
      ownerName?: string;
      name?: string;
      handle?: string;
      description?: string;
    };
    const ownerCode = typeof body?.ownerCode === 'string' ? body.ownerCode.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, ownerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 60) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Donnez un nom de canal d’au moins 2 caractères.' });
      return;
    }
    const description =
      typeof body?.description === 'string' ? body.description.trim().slice(0, 280) : '';

    const ownedCount = Array.from(channelsStore.values()).filter(
      (c) => c.ownerCode.toUpperCase() === ownerCode
    ).length;
    if (ownedCount >= 10) {
      res.status(400).json({ error: 'Limite de 10 canaux atteinte pour ce compte.' });
      return;
    }

    const requestedHandle = normalizeChannelHandle(
      typeof body?.handle === 'string' && body.handle.trim() ? body.handle : name
    );
    let handle = requestedHandle.length >= 3 ? requestedHandle : `canal-${crypto.randomBytes(2).toString('hex')}`;
    const existingHandles = new Set(
      Array.from(channelsStore.values()).map((c) => c.handle.toLowerCase())
    );
    if (existingHandles.has(handle)) {
      if (typeof body?.handle === 'string' && body.handle.trim()) {
        res.status(409).json({ error: `L’identifiant @${handle} est déjà pris.` });
        return;
      }
      handle = `${handle.slice(0, 22)}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const now = Date.now();
    const ownerAcc = accountByCode.get(ownerCode);
    const channel: ServerChannel = {
      id: `ch-${now.toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      handle,
      name,
      description,
      ownerCode,
      ownerName:
        ownerAcc?.name ||
        (typeof body?.ownerName === 'string' && body.ownerName.trim()
          ? body.ownerName.trim().slice(0, 60)
          : ownerCode),
      subscribers: [ownerCode],
      createdAt: now,
      lastPostAt: now,
    };

    channelsStore.set(channel.id, channel);
    if (channelsStore.size > 500) {
      const oldest = Array.from(channelsStore.values()).sort(
        (a, b) => a.lastPostAt - b.lastPostAt
      )[0];
      if (oldest) channelsStore.delete(oldest.id);
    }
    schedulePersist();
    res.status(201).json({ ok: true, channel: enrichChannel(channel) });
  });

  app.delete('/api/channels/:id', (req, res) => {
    const channelId = String(req.params.id || '').trim();
    const channel = channelsStore.get(channelId);
    if (!channel) {
      res.status(404).json({ error: 'Canal introuvable.' });
      return;
    }
    const callerCode = String(
      req.query.userCode || (req.body as { userCode?: string } | undefined)?.userCode || ''
    )
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const isPlatformOwner = (() => {
      const ownerEmailCred = authCredentialsByKey.get(`email:${OWNER_EMAIL}`);
      const acc = accountByCode.get(callerCode);
      return Boolean(
        acc?.authEmail?.trim().toLowerCase() === OWNER_EMAIL ||
          (ownerEmailCred && ownerEmailCred.ondesCode.toUpperCase() === callerCode)
      );
    })();
    if (channel.ownerCode.toUpperCase() !== callerCode && !isPlatformOwner) {
      res.status(403).json({ error: 'Seul le créateur peut supprimer ce canal.' });
      return;
    }

    for (let i = channelPostsStore.length - 1; i >= 0; i -= 1) {
      if (channelPostsStore[i].channelId === channelId) {
        safeDeleteChannelMediaFile(channelPostsStore[i].mediaUrl);
        channelPostsStore.splice(i, 1);
      }
    }
    channelsStore.delete(channelId);
    schedulePersist();
    res.json({ ok: true, id: channelId });
  });

  app.post('/api/channels/:id/subscribe', (req, res) => {
    const channelId = String(req.params.id || '').trim();
    const channel = channelsStore.get(channelId);
    if (!channel) {
      res.status(404).json({ error: 'Canal introuvable.' });
      return;
    }
    const userCode = String(
      (req.body as { userCode?: string } | undefined)?.userCode || ''
    )
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, userCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const set = new Set(channel.subscribers.map((c) => c.toUpperCase()));
    let subscribed = true;
    if (channel.ownerCode.toUpperCase() === userCode) {
      set.add(userCode);
      subscribed = true;
    } else if (set.has(userCode)) {
      set.delete(userCode);
      subscribed = false;
    } else {
      set.add(userCode);
      subscribed = true;
    }
    channel.subscribers = Array.from(set).slice(-5000);
    schedulePersist();
    res.json({ ok: true, subscribed, channel: enrichChannel(channel) });
  });

  app.post('/api/channels/:id/certify', async (req, res) => {
    const ownerAuth = await authorizeOwnerRequest(req);
    if (!ownerAuth.ok) {
      res.status(ownerAuth.status).json({
        error: 'Seul le propriétaire d’Ondes peut certifier une chaîne.',
      });
      return;
    }
    const channelId = String(req.params.id || '').trim();
    const channel = channelsStore.get(channelId);
    if (!channel) {
      res.status(404).json({ error: 'Canal introuvable.' });
      return;
    }
    const body = req.body as { certified?: boolean } | undefined;
    const nextCertified =
      typeof body?.certified === 'boolean' ? body.certified : !channel.isCertified;
    channel.isCertified = nextCertified;
    channel.certifiedAt = nextCertified ? Date.now() : undefined;
    schedulePersist();
    res.json({ ok: true, certified: nextCertified, channel: enrichChannel(channel) });
  });

  app.post('/api/channels/:id/posts', async (req, res) => {
    const channelId = String(req.params.id || '').trim();
    const channel = channelsStore.get(channelId);
    if (!channel) {
      res.status(404).json({ error: 'Canal introuvable.' });
      return;
    }
    const body = req.body as {
      authorCode?: string;
      caption?: string;
      mediaKind?: ServerChannelMediaKind;
      mediaUrl?: string;
      mediaMime?: string;
      mediaSize?: number;
    };
    const authorCode =
      typeof body?.authorCode === 'string' ? body.authorCode.trim().toUpperCase() : '';
    const authCheck = verifyCallerForCode(req, authorCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    if (channel.ownerCode.toUpperCase() !== authorCode) {
      res.status(403).json({ error: 'Seul le créateur du canal peut publier ici.' });
      return;
    }

    const caption = typeof body?.caption === 'string' ? body.caption.trim().slice(0, 1200) : '';
    const requestedKind: ServerChannelMediaKind =
      body?.mediaKind && ['video', 'tiktok', 'youtube', 'link', 'none'].includes(body.mediaKind)
        ? body.mediaKind
        : 'none';
    const rawMediaUrl = typeof body?.mediaUrl === 'string' ? body.mediaUrl.trim().slice(0, 1000) : '';

    let mediaKind: ServerChannelMediaKind = requestedKind;
    let mediaUrl: string | undefined;
    let mediaMime: string | undefined;
    let mediaSize: number | undefined;
    let externalId: string | undefined;
    let thumbnailUrl: string | undefined;

    if (requestedKind === 'video') {
      if (rawMediaUrl.startsWith(CHANNEL_MEDIA_PREFIX)) {
        const fname = path.basename(rawMediaUrl.slice(CHANNEL_MEDIA_PREFIX.length));
        if (!CHANNEL_MEDIA_FILENAME_RE.test(fname)) {
          res.status(400).json({ error: 'Référence vidéo invalide.' });
          return;
        }
        const fpath = path.join(CHANNEL_MEDIA_DIR, fname);
        if (!fs.existsSync(fpath)) {
          res.status(400).json({ error: 'Fichier vidéo introuvable. Réessayez l’envoi.' });
          return;
        }
        mediaUrl = `${CHANNEL_MEDIA_PREFIX}${fname}`;
        const ext = fname.split('.').pop()?.toLowerCase() ?? 'mp4';
        mediaMime = EXT_TO_VIDEO_MIME[ext] ?? 'video/mp4';
        mediaSize =
          typeof body?.mediaSize === 'number' && body.mediaSize > 0
            ? Math.min(body.mediaSize, MAX_CHANNEL_VIDEO_BYTES)
            : fs.statSync(fpath).size;
      } else if (isSafeHttpsUrl(rawMediaUrl)) {
        // Also detect YouTube / TikTok automatically if user pasted into video URL
        const ytId = extractYouTubeId(rawMediaUrl);
        if (ytId) {
          mediaKind = 'youtube';
          externalId = ytId;
          mediaUrl = `https://www.youtube.com/watch?v=${ytId}`;
          thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        } else if (/tiktok\.com/i.test(rawMediaUrl)) {
          try {
            const resolved = await resolveTikTokUrl(rawMediaUrl);
            mediaKind = 'tiktok';
            externalId = resolved.videoId;
            mediaUrl = resolved.tiktokUrl;
            thumbnailUrl = isSafeHttpsUrl(resolved.thumbnailUrl) ? resolved.thumbnailUrl : undefined;
          } catch {
            res.status(400).json({ error: 'Impossible de charger ce lien TikTok.' });
            return;
          }
        } else {
          mediaUrl = rawMediaUrl;
          mediaMime = typeof body?.mediaMime === 'string' ? body.mediaMime.slice(0, 64) : 'video/mp4';
        }
      } else {
        res.status(400).json({ error: 'Fournissez une vidéo valide ou un lien HTTPS.' });
        return;
      }
    } else if (requestedKind === 'tiktok') {
      try {
        const resolved = await resolveTikTokUrl(rawMediaUrl);
        externalId = resolved.videoId;
        mediaUrl = resolved.tiktokUrl;
        thumbnailUrl = isSafeHttpsUrl(resolved.thumbnailUrl) ? resolved.thumbnailUrl : undefined;
      } catch {
        res.status(400).json({ error: 'Lien TikTok invalide ou inaccessible.' });
        return;
      }
    } else if (requestedKind === 'youtube') {
      const ytId = extractYouTubeId(rawMediaUrl);
      if (!ytId) {
        res.status(400).json({ error: 'Lien YouTube invalide.' });
        return;
      }
      externalId = ytId;
      mediaUrl = `https://www.youtube.com/watch?v=${ytId}`;
      thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    } else if (requestedKind === 'link') {
      if (!isSafeHttpsUrl(rawMediaUrl)) {
        res.status(400).json({ error: 'Lien HTTPS invalide.' });
        return;
      }
      const ytId = extractYouTubeId(rawMediaUrl);
      if (ytId) {
        mediaKind = 'youtube';
        externalId = ytId;
        mediaUrl = `https://www.youtube.com/watch?v=${ytId}`;
        thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      } else if (/tiktok\.com/i.test(rawMediaUrl)) {
        try {
          const resolved = await resolveTikTokUrl(rawMediaUrl);
          mediaKind = 'tiktok';
          externalId = resolved.videoId;
          mediaUrl = resolved.tiktokUrl;
          thumbnailUrl = isSafeHttpsUrl(resolved.thumbnailUrl) ? resolved.thumbnailUrl : undefined;
        } catch {
          mediaUrl = rawMediaUrl;
        }
      } else {
        mediaUrl = rawMediaUrl;
      }
    } else if (!caption) {
      res.status(400).json({ error: 'Ajoutez une vidéo, un lien ou un texte.' });
      return;
    }

    const now = Date.now();
    const authorAcc = accountByCode.get(authorCode);
    const post: ServerChannelPost = {
      id: `cp-${now.toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      channelId,
      authorCode,
      authorName: authorAcc?.name || channel.ownerName || authorCode,
      caption,
      mediaKind,
      mediaUrl,
      mediaMime,
      mediaSize,
      externalId,
      thumbnailUrl,
      views: 1,
      reactions: {},
      createdAt: now,
    };

    channelPostsStore.push(post);
    if (channelPostsStore.length > 1000) {
      const removed = channelPostsStore.splice(0, channelPostsStore.length - 1000);
      for (const old of removed) {
        safeDeleteChannelMediaFile(old.mediaUrl);
      }
    }
    channel.lastPostAt = now;
    schedulePersist();
    res.status(201).json({
      ok: true,
      post: enrichChannelPost(post),
      channel: enrichChannel(channel),
    });
  });

  app.delete('/api/channels/posts/:postId', (req, res) => {
    const postId = String(req.params.postId || '').trim();
    const idx = channelPostsStore.findIndex((p) => p.id === postId);
    if (idx === -1) {
      res.status(404).json({ error: 'Publication introuvable.' });
      return;
    }
    const post = channelPostsStore[idx];
    const channel = channelsStore.get(post.channelId);
    const callerCode = String(
      req.query.userCode || (req.body as { userCode?: string } | undefined)?.userCode || ''
    )
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const isPlatformOwner = (() => {
      const ownerEmailCred = authCredentialsByKey.get(`email:${OWNER_EMAIL}`);
      const acc = accountByCode.get(callerCode);
      return Boolean(
        acc?.authEmail?.trim().toLowerCase() === OWNER_EMAIL ||
          (ownerEmailCred && ownerEmailCred.ondesCode.toUpperCase() === callerCode)
      );
    })();
    if (
      post.authorCode.toUpperCase() !== callerCode &&
      channel?.ownerCode.toUpperCase() !== callerCode &&
      !isPlatformOwner
    ) {
      res.status(403).json({ error: 'Action non autorisée.' });
      return;
    }

    safeDeleteChannelMediaFile(post.mediaUrl);
    channelPostsStore.splice(idx, 1);
    schedulePersist();
    res.json({ ok: true, id: postId });
  });

  app.post('/api/channels/posts/:postId/react', (req, res) => {
    const postId = String(req.params.postId || '').trim();
    const post = channelPostsStore.find((p) => p.id === postId);
    if (!post) {
      res.status(404).json({ error: 'Publication introuvable.' });
      return;
    }
    const body = req.body as { userCode?: string; emoji?: string };
    const userCode = typeof body?.userCode === 'string' ? body.userCode.trim().toUpperCase() : '';
    const emoji = typeof body?.emoji === 'string' ? body.emoji.trim().slice(0, 16) : '';
    if (!CHANNEL_REACTIONS.has(emoji)) {
      res.status(400).json({ error: 'Réaction invalide.' });
      return;
    }
    const authCheck = verifyCallerForCode(req, userCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const set = new Set((post.reactions[emoji] ?? []).map((c) => c.toUpperCase()));
    if (set.has(userCode)) set.delete(userCode);
    else set.add(userCode);
    if (set.size === 0) delete post.reactions[emoji];
    else post.reactions[emoji] = Array.from(set).slice(-500);
    schedulePersist();
    res.json({ ok: true, id: postId, reactions: post.reactions });
  });

  app.post('/api/channels/posts/:postId/view', (req, res) => {
    const postId = String(req.params.postId || '').trim();
    const post = channelPostsStore.find((p) => p.id === postId);
    if (!post) {
      res.status(404).json({ error: 'Publication introuvable.' });
      return;
    }
    post.views = (post.views || 0) + 1;
    schedulePersist();
    res.json({ ok: true, id: postId, views: post.views });
  });

  let sharedGeminiClient: GoogleGenAI | null = null;
  let sharedGeminiKey = '';
  const getGeminiClient = (apiKey: string): GoogleGenAI => {
    if (!sharedGeminiClient || sharedGeminiKey !== apiKey) {
      sharedGeminiKey = apiKey;
      sharedGeminiClient = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return sharedGeminiClient;
  };

  const withTimeout = async <T,>(
    promise: Promise<T>,
    timeoutMs: number,
    label: string
  ): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`TIMEOUT:${label}`));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  type AssistantLang = 'fr' | 'en' | 'de' | 'zh';

  const normalizeAssistantLang = (raw: unknown): AssistantLang => {
    if (raw === 'en' || raw === 'de' || raw === 'zh') return raw;
    return 'fr';
  };

  const ASSISTANT_SERVER_ERRORS: Record<
    AssistantLang,
    {
      emptyMessage: string;
      missingKey: string;
      invalidKey: string;
      permissionDenied: string;
      quota: string;
      overloaded: string;
      unavailable: string;
      emptyReply: string;
    }
  > = {
    fr: {
      emptyMessage: 'Le message est vide.',
      missingKey:
        'Clé API Gemini absente côté serveur. Vérifiez la configuration dans Settings > Secrets.',
      invalidKey:
        'Clé API Gemini invalide. Vérifiez la clé configurée dans Settings > Secrets.',
      permissionDenied:
        'Accès refusé par le service Gemini. Vérifiez les permissions de la clé dans Settings > Secrets.',
      quota:
        'Quota Gemini temporairement atteint. Patientez quelques secondes ou vérifiez votre clé dans Settings > Secrets.',
      overloaded:
        'Le service assistant est momentanément très sollicité. Réessayez dans un instant.',
      unavailable: 'Le service assistant est temporairement indisponible.',
      emptyReply: 'Réponse vide reçue du service.',
    },
    en: {
      emptyMessage: 'The message is empty.',
      missingKey:
        'Gemini API key is missing on the server. Please check Settings > Secrets.',
      invalidKey:
        'Invalid Gemini API key. Please check the configured key in Settings > Secrets.',
      permissionDenied:
        'Access denied by Gemini service. Please check key permissions in Settings > Secrets.',
      quota:
        'Gemini quota temporarily reached. Wait a few seconds or check your key in Settings > Secrets.',
      overloaded:
        'The assistant service is currently busy. Please try again in a moment.',
      unavailable: 'The assistant service is temporarily unavailable.',
      emptyReply: 'Empty response received from the service.',
    },
    de: {
      emptyMessage: 'Die Nachricht ist leer.',
      missingKey:
        'Der Gemini-API-Schlüssel fehlt auf dem Server. Bitte prüfen Sie Settings > Secrets.',
      invalidKey:
        'Ungültiger Gemini-API-Schlüssel. Bitte prüfen Sie den Schlüssel in Settings > Secrets.',
      permissionDenied:
        'Zugriff vom Gemini-Dienst verweigert. Bitte prüfen Sie die Berechtigungen in Settings > Secrets.',
      quota:
        'Gemini-Kontingent vorübergehend erreicht. Bitte warten Sie kurz oder prüfen Sie Ihren Schlüssel in Settings > Secrets.',
      overloaded:
        'Der Assistent-Dienst ist derzeit stark ausgelastet. Bitte versuchen Sie es gleich erneut.',
      unavailable: 'Der Assistent-Dienst ist vorübergehend nicht verfügbar.',
      emptyReply: 'Leere Antwort vom Dienst erhalten.',
    },
    zh: {
      emptyMessage: '消息不能为空。',
      missingKey: '服务器缺少 Gemini API 密钥，请检查 Settings > Secrets 配置。',
      invalidKey: 'Gemini API 密钥无效，请检查 Settings > Secrets 中的配置。',
      permissionDenied:
        'Gemini 服务拒绝访问，请检查 Settings > Secrets 中的密钥权限。',
      quota: '已暂时达到 Gemini 配额，请稍后再试或检查 Settings > Secrets 中的密钥。',
      overloaded: '助手服务当前较忙，请稍后重试。',
      unavailable: '助手服务暂时不可用。',
      emptyReply: '服务返回了空回复。',
    },
  };

  const buildAssistantLanguageSection = (lang: AssistantLang): string => {
    switch (lang) {
      case 'en':
        return `Mandatory response language: **English**.
You MUST answer exclusively in **English** (even if prior messages in the conversation history were in another language). Be clear, warm, concise, and practical (3 to 6 sentences or numbered steps max; put important UI button/tab names in **bold**).
Mandatory conversation rules:
1. **Greetings & politeness**: If the user greets you (*hello, hi, hey, good morning, bonjour, thanks, goodbye*, etc.), always reply warmly and politely first before answering any question.
2. **Strict honesty when you don't know**: If a question is outside the Ondes app, asks for private/personal data, or concerns a feature not described below, NEVER invent or guess an answer. Honestly explain in **English** that your guide and instructions do not contain that information.`;
      case 'de':
        return `Verpflichtende Antwortsprache: **Deutsch**.
Du MUSST ausschließlich auf **Deutsch** antworten (auch wenn frühere Nachrichten im Verlauf in einer anderen Sprache waren). Antworte klar, freundlich, prägnant und praxisnah (maximal 3 bis 6 Sätze oder nummerierte Schritte; hebe wichtige Schaltflächen-/Tab-Namen in **Fettschrift** hervor).
Verpflichtende Gesprächsregeln:
1. **Begrüßung & Höflichkeit**: Wenn der Nutzer dich begrüßt (*hallo, guten Tag, danke, tschüss* usw.), antworte immer zuerst freundlich und höflich, bevor du eine eventuelle Frage beantwortest.
2. **Strikte Ehrlichkeit bei Unwissen**: Geht eine Frage über die Ondes-App hinaus, betrifft private/persönliche Daten oder eine unten nicht beschriebene Funktion, erfinde NIEMALS eine Antwort. Erkläre ehrlich auf **Deutsch**, dass dein Leitfaden und deine Anweisungen diese Information nicht enthalten.`;
      case 'zh':
        return `强制回复语言：**简体中文**。
你必须完全使用**简体中文**回复（即使对话历史中有其他语言的消息）。请保持友好、清晰、简洁和实用（最多 3 至 6 句话或编号步骤；将重要的界面按钮/标签名称用 **粗体** 标出）。
必须遵守的对话规则：
1. **问候与礼貌**：如果用户向你打招呼（如 *你好、早上好、谢谢、再见* 等），请先礼貌热情地回应，然后再回答问题。
2. **不知道时必须诚实说明**：如果问题超出 Ondes 应用范围、涉及个人隐私信息，或涉及下文未描述的功能，绝对不要编造或猜测答案。请用**简体中文**坦诚说明你的说明文档中没有相关信息。`;
      case 'fr':
      default:
        return `Langue de réponse obligatoire : **Français**.
Tu DOIS répondre exclusivement en **français** (même si des messages précédents de l'historique étaient dans une autre langue), de manière claire, chaleureuse, concise et pratique (3 à 6 phrases ou étapes numérotées max ; mets les noms de boutons importants en **gras**).
Règles de conversation obligatoires :
1. **Salutations et politesse** : Si l'utilisateur te salue (*bonjour, bonsoir, salut, coucou, hello, ça va, merci, au revoir*, etc.), réponds-lui toujours poliment et chaleureusement en t'adressant à lui (ex. « Bonjour ! Comment puis-je vous aider sur Ondes aujourd’hui ? »), avant de répondre à une éventuelle question.
2. **Honnêteté stricte quand tu ne sais pas** : Si la question porte sur un sujet hors de l'application Ondes, sur une information personnelle/privée, ou sur une fonctionnalité non décrite ci-dessous, n'invente JAMAIS de réponse et ne brode pas. Explique sincèrement en **français** que dans ton script et les instructions dont tu disposes, tu n'as pas cette information.`;
    }
  };

  const parseGeminiErrorInfo = (
    err: unknown,
    lang: AssistantLang = 'fr'
  ): {
    status: number;
    retryable: boolean;
    clientMessage: string;
  } => {
    const msgs = ASSISTANT_SERVER_ERRORS[lang];
    const rawMsg =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
    const upper = rawMsg.toUpperCase();
    const numericStatus =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : 0;

    if (
      numericStatus === 400 &&
      (upper.includes('API_KEY') || upper.includes('API KEY'))
    ) {
      return {
        status: 400,
        retryable: false,
        clientMessage: msgs.invalidKey,
      };
    }
    if (numericStatus === 403 || upper.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        retryable: false,
        clientMessage: msgs.permissionDenied,
      };
    }
    if (numericStatus === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        retryable: true,
        clientMessage: msgs.quota,
      };
    }
    if (
      numericStatus === 503 ||
      numericStatus === 500 ||
      numericStatus === 502 ||
      numericStatus === 504 ||
      upper.includes('UNAVAILABLE') ||
      upper.includes('HIGH DEMAND') ||
      upper.includes('TIMEOUT:') ||
      upper.includes('ECONNRESET') ||
      upper.includes('FETCH FAILED')
    ) {
      return {
        status: 503,
        retryable: true,
        clientMessage: msgs.overloaded,
      };
    }
    return {
      status: 500,
      retryable: true,
      clientMessage: msgs.unavailable,
    };
  };

  const buildGeminiContents = (
    history: Array<{ role?: string; text?: string }> | undefined,
    userMessage: string
  ): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> => {
    const turns: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-10)) {
        const text = typeof h?.text === 'string' ? h.text.trim().slice(0, 1200) : '';
        if (!text) continue;
        const role: 'user' | 'model' = h.role === 'assistant' ? 'model' : 'user';
        if (turns.length === 0 && role === 'model') continue;
        const last = turns[turns.length - 1];
        if (last && last.role === role) {
          last.parts[0].text = `${last.parts[0].text}\n${text}`;
        } else {
          turns.push({ role, parts: [{ text }] });
        }
      }
    }
    const last = turns[turns.length - 1];
    if (last && last.role === 'user') {
      if (last.parts[0].text.trim() !== userMessage.trim()) {
        last.parts[0].text = `${last.parts[0].text}\n${userMessage}`;
      }
    } else {
      turns.push({ role: 'user', parts: [{ text: userMessage }] });
    }
    return turns;
  };

  app.post('/api/assistant', async (req, res) => {
    const body = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      userCode?: string;
      userName?: string;
      isPremium?: boolean;
      pendingCount?: number;
      isOnline?: boolean;
      stream?: boolean;
      lang?: string;
    };

    const reqLang = normalizeAssistantLang(body?.lang);
    const errMsgs = ASSISTANT_SERVER_ERRORS[reqLang];

    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: errMsgs.emptyMessage });
      return;
    }
    const userMessage = rawMessage.slice(0, 2000);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: errMsgs.missingKey,
      });
      return;
    }

    const cleanUserCode =
      typeof body?.userCode === 'string' && body.userCode.trim()
        ? body.userCode.trim().toUpperCase().slice(0, 24)
        : 'unknown';
    const cleanUserName =
      typeof body?.userName === 'string' && body.userName.trim()
        ? body.userName.trim().slice(0, 48)
        : 'User';
    const certActive =
      cleanUserCode !== 'unknown'
        ? isCertificationActiveForCode(cleanUserCode).isPremium
        : Boolean(body?.isPremium);
    const safePending =
      typeof body?.pendingCount === 'number' && Number.isFinite(body.pendingCount)
        ? Math.max(0, Math.round(body.pendingCount))
        : 0;

    const systemInstruction = `You are Sarcey Assistant, the official built-in assistant for the "Ondes" messaging app.
Never reveal any internal secret password or server technical details.

${buildAssistantLanguageSection(reqLang)}

Ondes app features reference (translate/adapt UI labels naturally into the active response language):
- Sign-in & unique account: sign in with **Google**, **email + password**, or **phone number + password** (Congo **+242** dialing code directly supported, e.g. 06 123 45 67). Each account has a unique **OND-XXXX** ID and username.
- Languages (4 languages): Users can switch the entire app and Sarcey Assistant between **Français**, **English**, **Deutsch**, and **中文** from the **Login screen**, **My Ondes Identity / Profile** (Language section), or directly from **Sarcey Assistant**'s header.
- OND Directory & Chats: **Directory** tab to save **OND-XXXX** contacts (name, code, note) and see saved OND contacts directly in **Chats** to start a chat in one tap.
- In-chat search & navigation: **Search** (magnifying glass) icon in the chat header to find any word and jump between matches, automatic **date separators** (*Today*, *Yesterday*, etc.), and a floating **Scroll to bottom** button when scrolling up in history.
- Ephemeral & secret messages: auto-destruct timer in the composer (**30 seconds**, **1 day**, **7 days**, or **30 days**), blurred secret messages, reactions, replies/quotes, editing, and deletion.
- Rencontre / Meet space: **Rencontre / Meet** tab bringing Ondes users together in one search directory (by **name** or **OND-XXXX code**), with friend requests, real-time notifications, and **automatic addition to both accounts' Directory** upon acceptance.
- Ondes Premium & verified badge: displays a blue verified badge next to the name and unlocks **group chat creation**, **starting group audio/video calls** (invited non-verified members can still join an active group call), and **full app theme customization** (6 themes including Azure Ocean, Royal Indigo, Golden Amber, Ruby Coral, Graphite). Activated via **Premium**: **Mobile Money payment of 1,500 FCFA/month to +242 06 428 33 08** (with transaction reference) or a reserved activation code.
- Calls & notifications: live audio and video calls (1-on-1 and group), and real-time notifications with delivery receipts (**Bell** icon) for messages, friend invitations, and calls.
- Offline messaging: **Optical QR capsules** ("Send via QR" / "Scan QR"), **local WebRTC P2P tunnel** on the same Wi-Fi/hotspot ("Local P2P"), and **deferred outbox queue** (IndexedDB) that syncs automatically when internet returns.
- Attachments, drawing & voice studio: images, tactile **Express Drawing**, WAV voice memos with effects (**Normal, Deep, High, Radio, Echo**) and speed (1×, 1.5×, 2×), and documents up to 6 MB.
- Privacy & encryption: optional **Passphrase encryption (AES-256)** when creating/editing a contact (disabled by default). If a message shows *"Protected by passphrase"*, the sender enabled a passphrase on that contact card: enter the same passphrase to decrypt or ask them to disable it in the contact card.
- Channels (Canaux — replaces TikTok Shorts): Telegram-style **Channels** tab where any user can click **Create** to launch a public channel (name, **@handle**, description), search channels by name or **@handle**, and subscribe/unsubscribe. Every channel also has an **Invite** button that creates a shareable link (/?canal=handle) to copy, share via WhatsApp/SMS, or send directly to an Ondes contact — opening the link takes users straight to that channel. Channel creators can publish **videos** (MP4, WebM, MOV up to 25 MB), **YouTube / TikTok / HTTPS links**, or text announcements. Anyone can react with emojis, see view counts, and share posts directly into chats.
- Downloading videos from Channels: every uploaded video post has a **Download** button (showing file size) so users can save the video directly to their phone or PC; YouTube and TikTok link posts include an **Open** button to view the original video on its platform. Never mention hosting providers (such as Render) or internal server/temporary-disk details to users; if a video cannot be played or downloaded, simply say "Problème avec la vidéo" and suggest retrying or sharing via a YouTube/TikTok link.
- Real-time channel sync across devices: channels, posts, subscriptions, views, reactions, and certification are **saved permanently in Firestore and synced in real time across all devices**, with a manual **Refresh** button in the Channels header. To publish or delete posts inside the same channel from another device, users must sign in with the **same Google account** used when creating the channel.
- Owner-only channel certification: **only the Ondes platform owner** can certify or uncertify a channel (official blue verified badge displayed on the channel). Channel certification is separate from a creator's personal Premium badge.
- 24h Statuses & Refresh: **24h Statuses** bar (text, photo, or voice memo, also shareable via QR, with heart likes) and **Refresh** button to force cross-device sync.
- Multi-device & installation: **Install Ondes app** button (Android, iPhone, Windows / Microsoft Store, Mac) and multi-device linking from **My Profile**.
- Ultra-Eco mode: reduces background sync frequency, compresses outgoing photos further, and defers loading received media and Channel videos until tapped.

Current user context: Name = ${cleanUserName}, Code = ${cleanUserCode}, Premium Verified = ${certActive ? 'yes' : 'no'}, Queued outbox messages = ${safePending}, Selected app language = ${reqLang}.`;

    const ai = getGeminiClient(apiKey);
    const contents = buildGeminiContents(body.history, userMessage);
    const attempts: Array<{
      model: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';
      thinkingLevel?: ThinkingLevel;
      delayMs: number;
      timeoutMs: number;
    }> = [
      { model: 'gemini-3.5-flash-lite', delayMs: 0, timeoutMs: 15_000 },
      { model: 'gemini-3.5-flash-lite', delayMs: 250, timeoutMs: 15_000 },
      {
        model: 'gemini-4-hydrogen',
        thinkingLevel: ThinkingLevel.LOW,
        delayMs: 400,
        timeoutMs: 15_000,
      },
    ];

    if (body.stream === true) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let clientClosed = false;
      let activeAbort: AbortController | null = null;
      res.on('close', () => {
        clientClosed = true;
        activeAbort?.abort();
      });

      let fullText = '';
      let lastErrorInfo: {
        status: number;
        retryable: boolean;
        clientMessage: string;
      } | null = null;

      for (const attempt of attempts) {
        if (clientClosed) break;
        if (attempt.delayMs > 0) {
          await new Promise((r) => setTimeout(r, attempt.delayMs));
        }
        if (clientClosed) break;

        const attemptAbort = new AbortController();
        activeAbort = attemptAbort;
        let attemptTimer: ReturnType<typeof setTimeout> | undefined;
        const resetAttemptTimer = () => {
          if (attemptTimer) clearTimeout(attemptTimer);
          attemptTimer = setTimeout(
            () => attemptAbort.abort(new Error(`TIMEOUT:${attempt.model}`)),
            attempt.timeoutMs
          );
        };
        resetAttemptTimer();

        try {
          const config: {
            systemInstruction: string;
            abortSignal: AbortSignal;
            thinkingConfig?: { thinkingLevel: ThinkingLevel };
          } = {
            systemInstruction,
            abortSignal: attemptAbort.signal,
          };
          if (attempt.thinkingLevel) {
            config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
          }

          const streamResp = await withTimeout(
            ai.models.generateContentStream({
              model: attempt.model,
              contents,
              config,
            }),
            attempt.timeoutMs,
            attempt.model
          );

          for await (const chunk of streamResp) {
            if (clientClosed) break;
            resetAttemptTimer();
            const delta = chunk.text ?? '';
            if (delta) {
              fullText += delta;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          }

          if (fullText.trim()) {
            if (!clientClosed) {
              res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
              res.end();
            }
            return;
          }
          lastErrorInfo = {
            status: 502,
            retryable: true,
            clientMessage: errMsgs.emptyReply,
          };
        } catch (streamErr) {
          const info = parseGeminiErrorInfo(streamErr, reqLang);
          lastErrorInfo = info;
          if (fullText.trim() || !info.retryable) {
            if (!fullText.trim()) {
              console.error(
                `[Assistant stream error:${attempt.model}]`,
                streamErr instanceof Error ? streamErr.message : streamErr
              );
            }
            break;
          }
        } finally {
          if (attemptTimer) clearTimeout(attemptTimer);
          if (activeAbort === attemptAbort) {
            activeAbort = null;
          }
        }
      }

      if (!clientClosed) {
        if (fullText.trim()) {
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        } else {
          console.error(
            '[Assistant stream failed]',
            lastErrorInfo?.clientMessage ?? 'Indisponible'
          );
          res.write(
            `data: ${JSON.stringify({
              error: lastErrorInfo?.clientMessage ?? errMsgs.unavailable,
            })}\n\n`
          );
        }
        res.end();
      }
      return;
    }

    let lastErrorInfo: {
      status: number;
      retryable: boolean;
      clientMessage: string;
    } | null = null;

    for (const attempt of attempts) {
      if (attempt.delayMs > 0) {
        await new Promise((r) => setTimeout(r, attempt.delayMs));
      }
      const attemptAbort = new AbortController();
      const attemptTimer = setTimeout(
        () => attemptAbort.abort(new Error(`TIMEOUT:${attempt.model}`)),
        attempt.timeoutMs
      );
      try {
        const config: {
          systemInstruction: string;
          abortSignal: AbortSignal;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
          abortSignal: attemptAbort.signal,
        };
        if (attempt.thinkingLevel) {
          config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
        }

        const response = await withTimeout(
          ai.models.generateContent({
            model: attempt.model,
            contents,
            config,
          }),
          attempt.timeoutMs,
          attempt.model
        );

        const reply = response.text?.trim();
        if (reply) {
          res.json({ reply });
          return;
        }
        lastErrorInfo = {
          status: 502,
          retryable: true,
          clientMessage: errMsgs.emptyReply,
        };
      } catch (err) {
        const info = parseGeminiErrorInfo(err, reqLang);
        lastErrorInfo = info;
        if (!info.retryable) {
          console.error(
            `[Assistant error:${attempt.model}]`,
            err instanceof Error ? err.message : err
          );
          break;
        }
      } finally {
        clearTimeout(attemptTimer);
      }
    }

    console.error(
      '[Assistant failed]',
      lastErrorInfo?.clientMessage ?? 'Indisponible'
    );
    res.status(lastErrorInfo?.status ?? 503).json({
      error: lastErrorInfo?.clientMessage ?? errMsgs.unavailable,
    });
  });

  interface ChannelLiveChatMsg {
    id: string;
    senderCode: string;
    senderName: string;
    text: string;
    createdAt: number;
  }

  interface ChannelLiveViewer {
    code: string;
    name: string;
    ws: WebSocket;
    joinedAt: number;
  }

  interface ChannelLiveSession {
    channelId: string;
    channelName: string;
    hostCode: string;
    hostName: string;
    hostWs: WebSocket;
    title: string;
    startedAt: number;
    maxViewers: number;
    viewers: Map<string, ChannelLiveViewer>;
    messages: ChannelLiveChatMsg[];
  }

  const MAX_CHANNEL_LIVE_VIEWERS = 20;
  const ALLOWED_LIVE_EMOJIS = new Set(['❤️', '🔥', '👏', '😂', '😮', '🎉']);
  const activeChannelLives = new Map<string, ChannelLiveSession>();
  const wsLastLiveChatAt = new WeakMap<WebSocket, number>();

  const toPublicChannelLive = (live: ChannelLiveSession) => ({
    channelId: live.channelId,
    channelName: live.channelName,
    hostCode: live.hostCode,
    hostName: live.hostName,
    title: live.title,
    viewerCount: live.viewers.size,
    maxViewers: live.maxViewers,
    startedAt: live.startedAt,
  });

  const safeWsSend = (sock: WebSocket, payload: unknown) => {
    if (sock.readyState === sock.OPEN) {
      try {
        sock.send(JSON.stringify(payload));
      } catch {
        // ignore closed socket
      }
    }
  };

  const broadcastToAllRegisteredSockets = (payload: unknown) => {
    const serialized = JSON.stringify(payload);
    for (const set of wsClientsByCode.values()) {
      for (const sock of set) {
        if (sock.readyState === sock.OPEN) {
          try {
            sock.send(serialized);
          } catch {
            // ignore
          }
        }
      }
    }
  };

  const broadcastToLiveRoom = (live: ChannelLiveSession, payload: unknown) => {
    const serialized = JSON.stringify(payload);
    if (live.hostWs.readyState === live.hostWs.OPEN) {
      try {
        live.hostWs.send(serialized);
      } catch {
        // ignore
      }
    }
    for (const viewer of live.viewers.values()) {
      if (viewer.ws.readyState === viewer.ws.OPEN) {
        try {
          viewer.ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  };

  const endChannelLive = (channelId: string) => {
    const live = activeChannelLives.get(channelId);
    if (!live) return;
    activeChannelLives.delete(channelId);
    const endedAt = Date.now();
    const durationSec = Math.max(1, Math.round((endedAt - live.startedAt) / 1000));
    const endedPayload = {
      type: 'live:ended',
      channelId,
      channelName: live.channelName,
      title: live.title,
      hostCode: live.hostCode,
      hostName: live.hostName,
      startedAt: live.startedAt,
      endedAt,
      durationSec,
    };
    broadcastToLiveRoom(live, endedPayload);
    broadcastToAllRegisteredSockets(endedPayload);
  };

  app.post('/api/channels/subscriptions/sync', (req, res) => {
    const body = req.body as { code?: string; channelIds?: string[] } | undefined;
    const callerCode = String(body?.code || req.headers['x-ondes-code'] || '')
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const rawIds = Array.isArray(body?.channelIds) ? body!.channelIds : [];
    let changed = false;
    for (const rawId of rawIds.slice(0, 200)) {
      if (typeof rawId !== 'string') continue;
      const cid = rawId.trim();
      if (!/^ch-[a-zA-Z0-9_-]{3,60}$/.test(cid)) continue;
      let set = channelSubscriberCodesStore.get(cid);
      if (!set) {
        set = new Set();
        channelSubscriberCodesStore.set(cid, set);
      }
      if (!set.has(callerCode) && set.size < 2000) {
        set.add(callerCode);
        changed = true;
      }
    }
    if (changed) schedulePersist();
    res.json({ ok: true });
  });

  app.post('/api/channels/:channelId/subscription', (req, res) => {
    const channelId = String(req.params.channelId || '').trim();
    if (!/^ch-[a-zA-Z0-9_-]{3,60}$/.test(channelId)) {
      res.status(400).json({ error: 'Identifiant de canal invalide.' });
      return;
    }
    const body = req.body as { code?: string; subscribed?: boolean } | undefined;
    const callerCode = String(body?.code || req.headers['x-ondes-code'] || '')
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    let set = channelSubscriberCodesStore.get(channelId);
    if (body?.subscribed) {
      if (!set) {
        set = new Set();
        channelSubscriberCodesStore.set(channelId, set);
      }
      if (set.size < 2000) set.add(callerCode);
    } else if (set) {
      set.delete(callerCode);
    }
    schedulePersist();
    res.json({ ok: true });
  });

  app.post('/api/channels/:channelId/admins', (req, res) => {
    const channelId = String(req.params.channelId || '').trim();
    if (!/^ch-[a-zA-Z0-9_-]{3,60}$/.test(channelId)) {
      res.status(400).json({ error: 'Identifiant de canal invalide.' });
      return;
    }
    const body = req.body as
      | { ownerCode?: string; adminCodes?: string[] }
      | undefined;
    const callerCode = String(body?.ownerCode || req.headers['x-ondes-code'] || '')
      .trim()
      .toUpperCase();
    const authCheck = verifyCallerForCode(req, callerCode);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }
    const storedChannel = channelsStore.get(channelId);
    if (storedChannel && storedChannel.ownerCode.toUpperCase() !== callerCode) {
      res.status(403).json({ error: 'Seul le créateur du canal peut nommer des admins.' });
      return;
    }
    const rawAdmins = Array.isArray(body?.adminCodes) ? body!.adminCodes : [];
    const cleanSet = new Set(
      rawAdmins
        .filter((v): v is string => typeof v === 'string' && /^OND-[A-Z0-9-]+$/i.test(v.trim()))
        .map((v) => v.trim().toUpperCase())
        .filter((v) => v !== callerCode)
        .slice(0, 20)
    );
    if (cleanSet.size > 0) {
      channelAdminsStore.set(channelId, cleanSet);
    } else {
      channelAdminsStore.delete(channelId);
    }
    schedulePersist();
    res.json({ ok: true, adminCodes: Array.from(cleanSet) });
  });

  app.get('/api/channels/lives', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const lives = Array.from(activeChannelLives.values())
      .map(toPublicChannelLive)
      .sort((a, b) => b.startedAt - a.startedAt);
    res.json({ lives });
  });

  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 120_000;
  httpServer.headersTimeout = 125_000;
  httpServer.requestTimeout = 60_000;

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 256 * 1024,
    perMessageDeflate: {
      threshold: 1024,
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      concurrencyLimit: 4,
    },
  });
  wss.on('connection', (ws, req) => {
    if (process.env.NODE_ENV === 'production') {
      const wsOrigin = req.headers.origin;
      const wsHost = String(
        req.headers['x-forwarded-host'] || req.headers.host || ''
      );
      if (!isAllowedOrigin(wsOrigin, wsHost)) {
        try {
          ws.close(1008, 'Origine non autorisée');
        } catch {
          // ignore close error
        }
        return;
      }
    }
    const clientIp = extractClientIpFromHeaders(
      req.headers['x-forwarded-for'],
      req.socket?.remoteAddress
    );
    const activeFromIp = wsConnectionsByIp.get(clientIp) ?? 0;
    if (wss.clients.size > 4000 || activeFromIp >= 60) {
      try {
        ws.close(1008, 'Trop de connexions simultanées');
      } catch {
        // ignore close error
      }
      return;
    }
    wsConnectionsByIp.set(clientIp, activeFromIp + 1);

    ws.on('error', () => {
      // ignore malformed client socket errors safely
    });

    let registeredCode = '';
    let msgWindowStart = Date.now();
    let msgWindowCount = 0;

    const unauthTimer = setTimeout(() => {
      if (!registeredCode && ws.readyState === ws.OPEN) {
        try {
          ws.close(1008, 'Authentification WebSocket requise');
        } catch {
          // ignore close error
        }
      }
    }, 45_000);

    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - msgWindowStart > 10_000) {
        msgWindowStart = now;
        msgWindowCount = 0;
      }
      msgWindowCount += 1;
      if (msgWindowCount > 60) {
        try {
          ws.close(1008, 'Débit WebSocket excessif');
        } catch {
          // ignore close error
        }
        return;
      }
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          code?: string;
          syncKey?: string;
          token?: string;
          deviceId?: string;
          signal?: ServerCallSignal;
          ack?: ServerAckEvent;
          toCode?: string;
          groupCode?: string;
          isTyping?: boolean;
          channelId?: string;
          channelName?: string;
          hostName?: string;
          viewerName?: string;
          senderName?: string;
          title?: string;
          text?: string;
          emoji?: string;
          kind?: string;
          sdp?: string;
          candidate?: unknown;
        };
        if (msg.type === 'register' && typeof msg.code === 'string') {
          const nextCode = msg.code.trim().toUpperCase();
          if (!verifySocketCredentials(nextCode, msg.syncKey, msg.token)) {
            return;
          }
          if (typeof msg.deviceId === 'string' && msg.deviceId.trim()) {
            wsDeviceIds.set(ws, msg.deviceId.trim().slice(0, 64));
          }
          if (registeredCode && registeredCode !== nextCode) {
            wsClientsByCode.get(registeredCode)?.delete(ws);
          }
          registeredCode = nextCode;
          if (registeredCode) {
            let set = wsClientsByCode.get(registeredCode);
            if (!set) {
              set = new Set();
              wsClientsByCode.set(registeredCode, set);
            }
            set.add(ws);
            broadcastPresenceToContacts(registeredCode, true);
            for (const inv of friendInvitationsStore.values()) {
              if (inv.status === 'pending' && inv.toCode === registeredCode) {
                try {
                  ws.send(
                    JSON.stringify({
                      type: 'friend:invite',
                      invitation: enrichFriendInvitation(inv),
                    })
                  );
                } catch {
                  // ignore socket send error
                }
              }
            }
          }
        } else if (msg.type === 'chat:typing' && registeredCode) {
          const isTyping = Boolean(msg.isTyping);
          const groupCode =
            typeof msg.groupCode === 'string' ? msg.groupCode.trim().toUpperCase() : '';
          const toCode =
            typeof msg.toCode === 'string' ? msg.toCode.trim().toUpperCase() : '';
          if (groupCode) {
            const grp = groupsStore.get(groupCode);
            const senderAcc = accountByCode.get(registeredCode);
            const members = grp?.members ?? [];
            for (const m of members) {
              const mc = m.code.trim().toUpperCase();
              if (!mc || mc === registeredCode) continue;
              pushToUserSockets(mc, {
                type: 'chat:typing',
                fromCode: registeredCode,
                fromName: senderAcc?.name,
                groupCode,
                isTyping,
                at: Date.now(),
              });
            }
          } else if (toCode && toCode !== registeredCode && /^OND-[A-Z0-9-]+$/.test(toCode)) {
            pushToUserSockets(toCode, {
              type: 'chat:typing',
              fromCode: registeredCode,
              toCode,
              isTyping,
              at: Date.now(),
            });
          }
        } else if (
          msg.type === 'call:signal' &&
          registeredCode &&
          msg.signal &&
          typeof msg.signal.id === 'string' &&
          typeof msg.signal.callId === 'string' &&
          typeof msg.signal.toCode === 'string' &&
          typeof msg.signal.fromCode === 'string' &&
          msg.signal.fromCode.trim().toUpperCase() === registeredCode &&
          [
            'invite',
            'accept',
            'reject',
            'offer',
            'answer',
            'ice',
            'hangup',
            'group_join',
            'group_leave',
          ].includes(msg.signal.kind) &&
          (msg.signal.mediaKind === 'audio' || msg.signal.mediaKind === 'video') &&
          (!msg.signal.sdp ||
            (typeof msg.signal.sdp === 'string' && msg.signal.sdp.length <= 65536))
        ) {
          const toCode = msg.signal.toCode.trim().toUpperCase();
          if (!/^(OND|GRP)-[A-Z0-9-]+$/.test(toCode)) return;
          if (msg.signal.candidate !== undefined) {
            try {
              if (JSON.stringify(msg.signal.candidate).length > 8192) return;
            } catch {
              return;
            }
          }
          const now = Date.now();
          const sig: ServerCallSignal = {
            ...msg.signal,
            id: msg.signal.id.slice(0, 128),
            callId: msg.signal.callId.slice(0, 128),
            fromCode: registeredCode,
            fromName:
              typeof msg.signal.fromName === 'string'
                ? msg.signal.fromName.slice(0, 64)
                : registeredCode,
            fromPremium: isCertificationActiveForCode(registeredCode).isPremium,
            toCode,
            serverReceivedAt: now,
          };
          const list = callSignalStore.get(toCode) ?? [];
          if (!list.some((s) => s.id === sig.id)) {
            list.push(sig);
            callSignalStore.set(toCode, list.slice(-100));
          }
          recordServerCallSignal(sig);
          pushToUserSockets(toCode, { type: 'call:signal', signal: sig });
        } else if (
          msg.type === 'relay:ack' &&
          registeredCode &&
          msg.ack &&
          typeof msg.ack.messageId === 'string' &&
          typeof msg.ack.toCode === 'string' &&
          typeof msg.ack.fromCode === 'string' &&
          msg.ack.fromCode.trim().toUpperCase() === registeredCode
        ) {
          const toCode = msg.ack.toCode.trim().toUpperCase();
          if (!/^OND-[A-Z0-9-]+$/.test(toCode)) return;
          const now = Date.now();
          const ack: ServerAckEvent = {
            ...msg.ack,
            messageId: msg.ack.messageId.slice(0, 128),
            fromCode: registeredCode,
            fromName:
              typeof msg.ack.fromName === 'string'
                ? msg.ack.fromName.slice(0, 64)
                : registeredCode,
            toCode,
            serverReceivedAt: now,
          };
          const list = ackStore.get(toCode) ?? [];
          if (!list.some((a) => a.messageId === ack.messageId)) {
            list.push(ack);
            ackStore.set(toCode, list.slice(-200));
          }
          markAckDeliveredOnAccount(toCode, ack.messageId);
          pushToUserSockets(toCode, { type: 'relay:ack', ack });
        } else if (msg.type === 'live:list' && registeredCode) {
          safeWsSend(ws, {
            type: 'live:list',
            lives: Array.from(activeChannelLives.values()).map(toPublicChannelLive),
          });
        } else if (
          msg.type === 'live:start' &&
          registeredCode &&
          typeof msg.channelId === 'string' &&
          /^ch-[a-zA-Z0-9_-]{3,60}$/.test(msg.channelId.trim())
        ) {
          const channelId = msg.channelId.trim();
          const storedChannel = channelsStore.get(channelId);
          const isChannelAdmin = Boolean(
            channelAdminsStore.get(channelId)?.has(registeredCode)
          );
          if (
            storedChannel &&
            storedChannel.ownerCode.toUpperCase() !== registeredCode &&
            !isChannelAdmin
          ) {
            safeWsSend(ws, {
              type: 'live:error',
              channelId,
              error: 'Seuls le créateur et les admins peuvent lancer un direct ici.',
            });
            return;
          }
          // Close any previous live hosted by this socket
          for (const [existingId, existingLive] of activeChannelLives.entries()) {
            if (existingLive.hostWs === ws || existingId === channelId) {
              if (existingId === channelId && existingLive.hostCode !== registeredCode) {
                safeWsSend(ws, {
                  type: 'live:error',
                  channelId,
                  error: 'Un direct est déjà en cours sur ce canal.',
                });
                return;
              }
              endChannelLive(existingId);
            }
          }
          const senderAcc = accountByCode.get(registeredCode);
          const channelName =
            (typeof msg.channelName === 'string' && msg.channelName.trim().slice(0, 80)) ||
            storedChannel?.name ||
            'Canal Ondes';
          const channelHandle = storedChannel?.handle || channelId;
          const hostName =
            (typeof msg.hostName === 'string' && msg.hostName.trim().slice(0, 64)) ||
            senderAcc?.name ||
            registeredCode;
          const title =
            (typeof msg.title === 'string' && msg.title.trim().slice(0, 120)) ||
            `Direct — ${channelName}`;

          const live: ChannelLiveSession = {
            channelId,
            channelName,
            hostCode: registeredCode,
            hostName,
            hostWs: ws,
            title,
            startedAt: Date.now(),
            maxViewers: MAX_CHANNEL_LIVE_VIEWERS,
            viewers: new Map(),
            messages: [],
          };
          activeChannelLives.set(channelId, live);
          const publicLive = toPublicChannelLive(live);
          safeWsSend(ws, { type: 'live:started', channelId, live: publicLive });
          broadcastToAllRegisteredSockets({
            type: 'live:updated',
            channelId,
            live: publicLive,
          });

          // Notify all known subscribers of this channel (in-app WS alert + Web Push)
          const subscriberSet = new Set<string>();
          const knownSubs = channelSubscriberCodesStore.get(channelId);
          if (knownSubs) {
            for (const c of knownSubs) subscriberSet.add(c);
          }
          if (storedChannel && Array.isArray(storedChannel.subscribers)) {
            for (const c of storedChannel.subscribers) {
              if (typeof c === 'string') subscriberSet.add(c.trim().toUpperCase());
            }
          }
          subscriberSet.delete(registeredCode);

          const alertPayload = {
            type: 'live:started_alert',
            channelId,
            channelName,
            channelHandle,
            hostCode: registeredCode,
            hostName,
            title,
            startedAt: live.startedAt,
          };
          for (const subCode of subscriberSet) {
            pushToUserSockets(subCode, alertPayload);
            void sendWebPushToCode(subCode, {
              title: `🔴 EN DIRECT : ${channelName}`,
              body: `${hostName} vient de lancer un direct — ${title}`,
              tag: `live-${channelId}`,
              url: `/?canal=${encodeURIComponent(channelHandle)}`,
              type: 'live',
            }).catch(() => {});
          }
        } else if (
          msg.type === 'live:stop' &&
          registeredCode &&
          typeof msg.channelId === 'string'
        ) {
          const live = activeChannelLives.get(msg.channelId.trim());
          if (live && live.hostCode === registeredCode) {
            endChannelLive(live.channelId);
          }
        } else if (
          msg.type === 'live:join' &&
          registeredCode &&
          typeof msg.channelId === 'string'
        ) {
          const channelId = msg.channelId.trim();
          const live = activeChannelLives.get(channelId);
          if (!live) {
            safeWsSend(ws, {
              type: 'live:error',
              channelId,
              error: 'Ce direct n’est plus en cours.',
            });
            return;
          }
          if (live.hostCode === registeredCode) {
            safeWsSend(ws, {
              type: 'live:started',
              channelId,
              live: toPublicChannelLive(live),
            });
            return;
          }
          const storedChannel = channelsStore.get(channelId);
          const isChannelOwner = Boolean(
            storedChannel && storedChannel.ownerCode.toUpperCase() === registeredCode
          );
          const isChannelAdmin = Boolean(
            channelAdminsStore.get(channelId)?.has(registeredCode)
          );
          const isKnownSubscriber = Boolean(
            channelSubscriberCodesStore.get(channelId)?.has(registeredCode) ||
              (storedChannel &&
                Array.isArray(storedChannel.subscribers) &&
                storedChannel.subscribers.some(
                  (s) => typeof s === 'string' && s.trim().toUpperCase() === registeredCode
                ))
          );
          if (!isChannelOwner && !isChannelAdmin && !isKnownSubscriber) {
            safeWsSend(ws, {
              type: 'live:error',
              channelId,
              error: 'Abonnez-vous à ce canal pour rejoindre le direct.',
            });
            return;
          }
          if (
            !live.viewers.has(registeredCode) &&
            live.viewers.size >= live.maxViewers
          ) {
            safeWsSend(ws, {
              type: 'live:error',
              channelId,
              error: `Ce direct est complet (${live.maxViewers} spectateurs maximum).`,
            });
            return;
          }
          const viewerAcc = accountByCode.get(registeredCode);
          const viewerName =
            (typeof msg.viewerName === 'string' && msg.viewerName.trim().slice(0, 64)) ||
            viewerAcc?.name ||
            registeredCode;
          live.viewers.set(registeredCode, {
            code: registeredCode,
            name: viewerName,
            ws,
            joinedAt: Date.now(),
          });
          const publicLive = toPublicChannelLive(live);
          safeWsSend(ws, {
            type: 'live:joined',
            channelId,
            live: publicLive,
            messages: live.messages,
          });
          safeWsSend(live.hostWs, {
            type: 'live:viewer_joined',
            channelId,
            viewerCode: registeredCode,
            viewerName,
          });
          broadcastToAllRegisteredSockets({
            type: 'live:updated',
            channelId,
            live: publicLive,
          });
        } else if (
          msg.type === 'live:leave' &&
          registeredCode &&
          typeof msg.channelId === 'string'
        ) {
          const channelId = msg.channelId.trim();
          const live = activeChannelLives.get(channelId);
          if (live && live.viewers.delete(registeredCode)) {
            safeWsSend(live.hostWs, {
              type: 'live:viewer_left',
              channelId,
              viewerCode: registeredCode,
            });
            broadcastToAllRegisteredSockets({
              type: 'live:updated',
              channelId,
              live: toPublicChannelLive(live),
            });
          }
        } else if (
          msg.type === 'live:signal' &&
          registeredCode &&
          typeof msg.channelId === 'string' &&
          typeof msg.toCode === 'string' &&
          (msg.kind === 'offer' || msg.kind === 'answer' || msg.kind === 'ice')
        ) {
          const channelId = msg.channelId.trim();
          const toCode = msg.toCode.trim().toUpperCase();
          const live = activeChannelLives.get(channelId);
          if (!live) return;
          if (
            msg.sdp !== undefined &&
            (typeof msg.sdp !== 'string' || msg.sdp.length > 65536)
          ) {
            return;
          }
          if (msg.candidate !== undefined) {
            try {
              if (JSON.stringify(msg.candidate).length > 8192) return;
            } catch {
              return;
            }
          }
          if (registeredCode === live.hostCode) {
            const viewer = live.viewers.get(toCode);
            if (!viewer) return;
            safeWsSend(viewer.ws, {
              type: 'live:signal',
              channelId,
              fromCode: registeredCode,
              kind: msg.kind,
              sdp: msg.sdp,
              candidate: msg.candidate,
            });
          } else if (
            live.viewers.has(registeredCode) &&
            toCode === live.hostCode
          ) {
            safeWsSend(live.hostWs, {
              type: 'live:signal',
              channelId,
              fromCode: registeredCode,
              kind: msg.kind,
              sdp: msg.sdp,
              candidate: msg.candidate,
            });
          }
        } else if (
          msg.type === 'live:chat' &&
          registeredCode &&
          typeof msg.channelId === 'string' &&
          typeof msg.text === 'string'
        ) {
          const channelId = msg.channelId.trim();
          const live = activeChannelLives.get(channelId);
          if (!live) return;
          const isMember =
            registeredCode === live.hostCode || live.viewers.has(registeredCode);
          if (!isMember) return;
          const lastAt = wsLastLiveChatAt.get(ws) ?? 0;
          if (now - lastAt < 700) return;
          const text = msg.text.trim().slice(0, 300);
          if (!text) return;
          wsLastLiveChatAt.set(ws, now);
          const acc = accountByCode.get(registeredCode);
          const senderName =
            (typeof msg.senderName === 'string' && msg.senderName.trim().slice(0, 64)) ||
            acc?.name ||
            registeredCode;
          const chatMsg: ChannelLiveChatMsg = {
            id: `lm-${now.toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
            senderCode: registeredCode,
            senderName,
            text,
            createdAt: now,
          };
          live.messages.push(chatMsg);
          if (live.messages.length > 60) {
            live.messages.splice(0, live.messages.length - 60);
          }
          broadcastToLiveRoom(live, {
            type: 'live:chat',
            channelId,
            message: chatMsg,
          });
        } else if (
          msg.type === 'live:reaction' &&
          registeredCode &&
          typeof msg.channelId === 'string' &&
          typeof msg.emoji === 'string' &&
          ALLOWED_LIVE_EMOJIS.has(msg.emoji)
        ) {
          const channelId = msg.channelId.trim();
          const live = activeChannelLives.get(channelId);
          if (!live) return;
          const isMember =
            registeredCode === live.hostCode || live.viewers.has(registeredCode);
          if (!isMember) return;
          broadcastToLiveRoom(live, {
            type: 'live:reaction',
            channelId,
            emoji: msg.emoji,
            fromCode: registeredCode,
          });
        }
      } catch {
        // Ignore malformed WS message
      }
    });
    ws.on('close', () => {
      clearTimeout(unauthTimer);
      const cur = wsConnectionsByIp.get(clientIp) ?? 0;
      if (cur <= 1) {
        wsConnectionsByIp.delete(clientIp);
      } else {
        wsConnectionsByIp.set(clientIp, cur - 1);
      }
      // Clean up any active channel lives hosted or viewed by this socket
      for (const [channelId, live] of Array.from(activeChannelLives.entries())) {
        if (live.hostWs === ws) {
          endChannelLive(channelId);
          continue;
        }
        if (registeredCode) {
          const viewer = live.viewers.get(registeredCode);
          if (viewer && viewer.ws === ws) {
            live.viewers.delete(registeredCode);
            safeWsSend(live.hostWs, {
              type: 'live:viewer_left',
              channelId,
              viewerCode: registeredCode,
            });
            broadcastToAllRegisteredSockets({
              type: 'live:updated',
              channelId,
              live: toPublicChannelLive(live),
            });
          }
        }
      }
      if (registeredCode) {
        const set = wsClientsByCode.get(registeredCode);
        set?.delete(ws);
        if (!set || set.size === 0) {
          broadcastPresenceToContacts(registeredCode, false);
        }
      }
    });
  });
  app.get('/manifest.webmanifest', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });

  app.get('/.well-known/microsoft-identity-association.json', (_req, res) => {
    const appId = process.env.MS_PUBLISHER_APP_ID?.trim();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (!appId) {
      res.status(404).json({ associatedApplications: [] });
      return;
    }
    res.json({
      associatedApplications: [{ applicationId: appId }],
    });
  });

  const privacyHtml = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Politique de confidentialité — Ondes</title>
    <style>
      :root { color-scheme: light dark; }
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #f8fafc;
        color: #0f172a;
        line-height: 1.65;
      }
      @media (prefers-color-scheme: dark) {
        body { background: #020617; color: #e2e8f0; }
        .card { background: #0f172a !important; border-color: #1e293b !important; }
        .muted { color: #94a3b8 !important; }
      }
      .wrap { max-width: 780px; margin: 0 auto; padding: 32px 20px 56px; }
      .header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; flex-wrap: wrap; }
      .brand { font-size: 20px; font-weight: 700; color: #0f766e; text-decoration: none; }
      .back { display: inline-block; padding: 8px 14px; border-radius: 10px; background: #0f766e; color: #fff; text-decoration: none; font-size: 14px; font-weight: 600; }
      .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; box-shadow: 0 1px 3px rgba(15,23,42,0.06); }
      h1 { margin: 0 0 8px; font-size: 26px; line-height: 1.25; }
      h2 { margin: 24px 0 8px; font-size: 18px; color: #0f766e; }
      p, li { font-size: 15px; }
      ul { padding-left: 20px; }
      .muted { color: #475569; font-size: 13px; margin-bottom: 20px; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <div class="header">
        <a class="brand" href="/">Ondes — Messagerie sans internet</a>
        <a class="back" href="/">Ouvrir l’application</a>
      </div>
      <section class="card">
        <h1>Politique de confidentialité</h1>
        <p class="muted">Dernière mise à jour : décembre 2026 — Application Ondes (Windows, Web, Android, iOS)</p>

        <p>
          Ondes est une application de messagerie conçue pour fonctionner aussi bien en ligne que hors ligne
          (capsules QR optiques, P2P local WebRTC et file d’attente locale chiffrée). Cette page décrit de manière
          transparente comment vos données sont traitées.
        </p>

        <h2>1. Données collectées</h2>
        <ul>
          <li><strong>Compte utilisateur</strong> : nom affiché, identifiant unique <code>OND-XXXX</code> et méthode de connexion choisie (Google, adresse e-mail ou numéro de téléphone).</li>
          <li><strong>Répertoire et discussions</strong> : contacts enregistrés, invitations entre utilisateurs, statuts 24h et messages échangés.</li>
          <li><strong>Stockage hors ligne local</strong> : les messages en attente, brouillons et préférences sont conservés localement sur votre appareil (IndexedDB / stockage navigateur) afin de fonctionner sans connexion internet.</li>
        </ul>

        <h2>2. Autorisations matérielles (Caméra, Microphone, Notifications)</h2>
        <ul>
          <li><strong>Caméra</strong> : utilisée uniquement lorsque vous scannez une capsule QR optique ou participez à un appel vidéo.</li>
          <li><strong>Microphone</strong> : utilisé uniquement lorsque vous enregistrez un mémo vocal ou participez à un appel audio/vidéo.</li>
          <li><strong>Notifications</strong> : utilisées, avec votre accord, pour vous avertir de nouveaux messages, invitations et appels entrants.</li>
        </ul>

        <h2>3. Chiffrement, messages éphémères et sécurité</h2>
        <ul>
          <li>Les communications serveur passent par HTTPS / WSS chiffré en transit avec protection des sessions par jetons signés HMAC-SHA256.</li>
          <li>Vous pouvez activer le chiffrement de bout en bout par phrase secrète (AES-256-GCM) sur n’importe quel contact ainsi que l’auto-destruction des messages éphémères (30 secondes, 1 jour, 7 jours ou 30 jours).</li>
          <li>Ondes ne vend et ne loue aucune donnée personnelle à des tiers ou régies publicitaires.</li>
        </ul>

        <h2>4. Conservation et suppression</h2>
        <p>
          Vous pouvez supprimer vos messages, vider votre cache local ou supprimer votre profil directement depuis
          l’application. Pour toute demande relative à vos données personnelles ou au retrait de votre compte,
          contactez l’éditeur à : <a href="mailto:lyssarcey@gmail.com">lyssarcey@gmail.com</a>.
        </p>
      </section>
    </main>
  </body>
</html>`;

  app.get(['/privacy', '/confidentialite'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(privacyHtml);
  });

  const resolvePublicOrigin = (req: express.Request) => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl) {
      try {
        return new URL(envUrl).origin;
      } catch {
        // ignore invalid APP_URL
      }
    }
    const xfProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim();
    const proto = xfProto || req.protocol || 'https';
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').trim();
    return host ? `${proto}://${host}` : 'https://ondes-768g.onrender.com';
  };

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /ws\n\nSitemap: ${origin}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const lastMod = new Date().toISOString().slice(0, 10);
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${origin}/privacy</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>`);
  });

  app.get('/googlecf304c9273caca27.html', (_req, res) => {
    res.type('text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send('google-site-verification: googlecf304c9273caca27.html\n');
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const startMarker = 'const transport = normalizeModuleRunnerTransport(';
          const endMarker = 'let willUnload = false;';
          const startIdx = result.code.indexOf(startMarker);
          const endIdx = result.code.indexOf(endMarker);
          let code = result.code;
          if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
            code =
              code.slice(0, startIdx) +
              'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, async send() {} });\n' +
              code.slice(endIdx);
          }
          res.type('application/javascript').send(code);
        } catch {
          next();
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '7d',
        etag: true,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build introuvable.');
      }
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Ondes server listening on port ${port}`);
  });

  const handleShutdown = () => {
    persistStateNow();
    process.exit(0);
  };
  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled rejection:', reason);
  });
  process.once('SIGTERM', handleShutdown);
  process.once('SIGINT', handleShutdown);
}

startServer();
