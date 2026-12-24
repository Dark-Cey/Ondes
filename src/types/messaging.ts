export type TransportMode = 'queue' | 'qr' | 'p2p' | 'local';

export type DeliveryStatus =
  | 'pending'           // En attente dans la file hors ligne (IndexedDB)
  | 'sent_qr'           // Encapsulé et affiché en QR code optique
  | 'delivered_p2p'     // Transmis directement via P2P local / onglet
  | 'synced'            // Synchronisé via relais réseau
  | 'delivered_receipt'; // Reçu confirmé par l'appareil du destinataire

export type AttachmentType = 'image' | 'audio' | 'video' | 'file';

export type StatusBgTone = 'teal' | 'slate' | 'amber' | 'indigo' | 'rose';

export type VoiceEffect = 'normal' | 'deep' | 'high' | 'radio' | 'echo';

export type ChatThemeTone =
  | 'default'
  | 'teal'
  | 'warm'
  | 'midnight'
  | 'emerald'
  | 'rose'
  | 'sunset';

export type AppThemeId =
  | 'emerald'
  | 'ocean'
  | 'royal'
  | 'amber'
  | 'rose'
  | 'graphite';

export interface ReplyQuote {
  id: string;
  senderName: string;
  preview: string;
}

export interface ReactionEvent {
  targetMessageId: string;
  emoji: string;
}

export interface PinEvent {
  targetMessageId: string | null;
}

export type AuthProviderKind = 'google' | 'email' | 'phone';

export interface UserProfile {
  id: string;
  code: string; // ex: OND-8K3M
  name: string;
  syncKey: string; // Clé secrète de liaison multi-appareils
  lastInboxSync: number;
  lastAccountSync?: number;
  nameUpdatedAt?: number;
  authUid?: string;
  authProvider?: AuthProviderKind;
  authEmail?: string;
  authPhone?: string;
  emailVerified?: boolean;
  isPremium?: boolean;
  premiumSince?: number;
  certificationMethod?: 'passcode' | 'mobile_money' | 'cloud';
  premiumExpiresAt?: number;
  premiumRequest?: {
    id: string;
    payerPhone: string;
    transactionRef: string;
    amountFcfa: number;
    submittedAt: number;
    status: 'pending' | 'approved' | 'rejected';
  };
  notificationsEnabled?: boolean;
  ecoMode?: boolean;
  appTheme?: AppThemeId;
  avatarData?: string;
  bio?: string;
  city?: string;
  interests?: string[];
  mood?: string;
  rencontreVisible?: boolean;
}

export interface GroupMember {
  code: string;
  name: string;
  isPremium?: boolean;
}

export interface Contact {
  id: string;
  code: string;
  name: string;
  note?: string;
  passphrase?: string;
  lastMessageAt: number;
  unreadCount: number;
  isPeerConnected?: boolean;
  themeTone?: ChatThemeTone;
  wallpaperData?: string;
  pinnedMessageId?: string;
  avatarData?: string;
  isPremium?: boolean;
  isGroup?: boolean;
  groupCode?: string;
  createdByCode?: string;
  members?: GroupMember[];
}

export interface PollOption {
  id: string;
  label: string;
  votes: string[];
}

export interface PollData {
  question: string;
  options: PollOption[];
  allowMultiple?: boolean;
}

export interface PollVoteEvent {
  targetMessageId: string;
  optionId: string;
}

export interface MessageEditEvent {
  targetMessageId: string;
  newText: string;
  editedAt: number;
  encrypted?: boolean;
  ciphertext?: string;
  iv?: string;
  salt?: string;
}

export interface MessageDeleteEvent {
  targetMessageId: string;
  deletedAt?: number;
}

export type EphemeralDurationSec = 30 | 86400 | 604800 | 2592000;

export interface ChatMessage {
  id: string;
  contactId: string;
  direction: 'outgoing' | 'incoming';
  senderCode: string;
  senderName: string;
  senderPremium?: boolean;
  recipientCode: string;
  text: string;
  createdAt: number;
  transport: TransportMode;
  status: DeliveryStatus;
  encrypted: boolean;
  lockedCipher?: {
    ciphertext: string;
    iv: string;
    salt: string;
  };
  attachmentType?: AttachmentType;
  attachmentData?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  reactions?: Record<string, string[]>;
  replyTo?: ReplyQuote;
  isSecret?: boolean;
  forwarded?: boolean;
  selfDestructSec?: number;
  expiresAt?: number;
  voiceEffect?: VoiceEffect;
  poll?: PollData;
  editedAt?: number;
  deletedForEveryone?: boolean;
  deletedOriginalText?: string;
  deletedOriginalPoll?: PollData;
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
  groupMembers?: GroupMember[];
}

export interface StatusViewEntry {
  code: string;
  name: string;
  viewedAt: number;
}

export interface StatusItem {
  id: string;
  authorCode: string;
  authorName: string;
  authorPremium?: boolean;
  text: string;
  mediaType?: 'image' | 'audio' | 'video';
  mediaData?: string;
  mediaMime?: string;
  bgTone: StatusBgTone;
  createdAt: number;
  expiresAt: number;
  syncStatus: 'pending' | 'synced' | 'sent_qr';
  likes?: string[];
  views?: StatusViewEntry[];
}

export interface MessageCapsulePayload {
  v: 1;
  kind: 'msg';
  id: string;
  senderCode: string;
  senderName: string;
  senderPremium?: boolean;
  recipientCode: string;
  createdAt: number;
  encrypted: boolean;
  text?: string;
  ciphertext?: string;
  iv?: string;
  salt?: string;
  attachmentType?: AttachmentType;
  attachmentData?: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  replyTo?: ReplyQuote;
  isSecret?: boolean;
  forwarded?: boolean;
  selfDestructSec?: number;
  voiceEffect?: VoiceEffect;
  poll?: PollData;
  reactionEvent?: ReactionEvent;
  pinEvent?: PinEvent;
  pollVoteEvent?: PollVoteEvent;
  editEvent?: MessageEditEvent;
  deleteEvent?: MessageDeleteEvent;
  groupCode?: string;
  groupName?: string;
  groupMembers?: GroupMember[];
}

export interface ContactCardPayload {
  v: 1;
  kind: 'contact';
  code: string;
  name: string;
  isPremium?: boolean;
}

export interface StatusCapsulePayload {
  v: 1;
  kind: 'status';
  id: string;
  authorCode: string;
  authorName: string;
  authorPremium?: boolean;
  text: string;
  bgTone: StatusBgTone;
  createdAt: number;
  expiresAt: number;
}

export interface AccountSyncCapsulePayload {
  v: 1;
  kind: 'account_sync';
  code: string;
  name: string;
  syncKey: string;
}

export interface ShortItem {
  id: string;
  source: 'tiktok' | 'local';
  title: string;
  authorName: string;
  videoId?: string; // TikTok video ID for official embed player
  tiktokUrl?: string;
  thumbnailUrl?: string;
  localDataUrl?: string;
  localMime?: string;
  likes?: string[];
  reactions?: Record<string, string[]>;
  createdAt: number;
}

export type ChannelMediaKind = 'video' | 'tiktok' | 'youtube' | 'link' | 'none';

export interface ChannelItem {
  id: string;
  handle: string;
  name: string;
  description: string;
  ownerCode: string;
  ownerName: string;
  ownerUid?: string;
  ownerPremium?: boolean;
  isCertified?: boolean;
  certifiedAt?: number;
  adminCodes?: string[];
  subscribers: string[];
  subscriberCount: number;
  postCount: number;
  createdAt: number;
  lastPostAt: number;
}

export interface ChannelPost {
  id: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelCertified?: boolean;
  authorCode: string;
  authorName: string;
  authorUid?: string;
  authorPremium?: boolean;
  caption: string;
  mediaKind: ChannelMediaKind;
  mediaUrl?: string;
  mediaMime?: string;
  mediaSize?: number;
  externalId?: string;
  thumbnailUrl?: string;
  views: number;
  reactions: Record<string, string[]>;
  reactionCounts?: {
    heart?: number;
    fire?: number;
    clap?: number;
    laugh?: number;
    wow?: number;
  };
  createdAt: number;
}

export interface ShortCapsulePayload {
  v: 1;
  kind: 'short';
  id: string;
  title: string;
  authorName: string;
  videoId: string;
  tiktokUrl: string;
  thumbnailUrl?: string;
  createdAt: number;
}

export interface P2PSignalPayload {
  v: 1;
  kind: 'offer' | 'answer';
  senderCode: string;
  senderName: string;
  sdp: string;
}

export type CallMediaKind = 'audio' | 'video';

export type CallSignalKind =
  | 'invite'
  | 'accept'
  | 'reject'
  | 'offer'
  | 'answer'
  | 'ice'
  | 'hangup'
  | 'group_join'
  | 'group_leave';

export interface CallSignalPayload {
  id: string;
  callId: string;
  kind: CallSignalKind;
  mediaKind: CallMediaKind;
  fromCode: string;
  fromName: string;
  fromPremium?: boolean;
  toCode: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  groupCode?: string;
  groupName?: string;
  participantCodes?: string[];
  reason?: 'no_answer' | 'rejected' | 'hangup' | 'cancelled';
  durationSec?: number;
  createdAt: number;
  serverReceivedAt?: number;
}

export type CallLogOutcome =
  | 'missed'
  | 'received'
  | 'outgoing_answered'
  | 'no_answer'
  | 'rejected';

export interface CallLogItem {
  id: string;
  peerCode: string;
  peerName: string;
  peerPremium?: boolean;
  mediaKind: CallMediaKind;
  direction: 'incoming' | 'outgoing';
  outcome: CallLogOutcome;
  startedAt: number;
  connectedAt?: number;
  endedAt?: number;
  durationSec?: number;
  seen?: boolean;
}

export interface DeliveryReceiptEvent {
  messageId: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  receivedAt: number;
}

export interface OndesAuthUserPayload {
  authUid: string;
  provider: 'email' | 'phone';
  email?: string;
  phone?: string;
  ondesCode: string;
  displayName: string;
  syncKey: string;
  isPremium?: boolean;
  certificationMethod?: 'passcode' | 'mobile_money';
  premiumExpiresAt?: number;
  appTheme?: AppThemeId;
  contacts?: Contact[];
  messages?: ChatMessage[];
  statuses?: StatusItem[];
  token: string;
}

export type RencontreUserRelation =
  | 'none'
  | 'contact'
  | 'outgoing_pending'
  | 'incoming_pending';

export interface MutualContactSummary {
  code: string;
  name: string;
  isPremium?: boolean;
  avatarData?: string;
}

export interface RencontreUserItem {
  code: string;
  name: string;
  isPremium?: boolean;
  avatarData?: string;
  updatedAt?: number;
  lastSeenAt?: number;
  isOnline?: boolean;
  bio?: string;
  city?: string;
  interests?: string[];
  mood?: string;
  mutualCount?: number;
  mutualContacts?: MutualContactSummary[];
  relation: RencontreUserRelation;
  invitationId?: string;
}

export interface FriendInvitation {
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

