import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  BookUser,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  CornerUpLeft,
  Crown,
  EyeOff,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  Flame,
  Image as ImageIcon,
  Lock,
  LogIn,
  Megaphone,
  MessageSquare,
  MoreVertical,
  Palette,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  Presentation,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Send,
  Settings,
  Smile,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  isFirestoreWritePaused,
  subscribeFirestoreQuotaExhausted,
} from './firebase';
import {
  backfillOwnerRencontreProfilesFromUsers,
  detectAuthProvider,
  ensureAnonymousSessionCounted,
  fetchOwnerRegisteredStats,
  fetchPublicRencontreProfilesFromCloud,
  fetchUrgentAnnouncementFromCloud,
  hasCloudUserDocCached,
  hideOwnerRencontreDuplicateInCloud,
  isUserVerifiedForCloud,
  isVerifiedOwnerUser,
  loadCloudBackup,
  saveCloudBackup,
  subscribeCloudBackup,
  syncFirebaseUserToCloud,
  syncNonGoogleRegistrationToCloud,
  syncRencontreProfileToCloud,
  updateCloudDisplayName,
  updateCloudPremiumStatus,
  type UrgentAnnouncementNotice,
} from './utils/firebaseAccount';
import {
  fetchFriendInvitationsFromCloud,
  markPairInvitationsAcceptedInCloud,
  saveFriendInvitationToCloud,
  updateFriendInvitationStatusInCloud,
} from './utils/firebaseInvitations';
import { AuthModal } from './components/AuthModal';
import { ComposerToolsPopover } from './components/ComposerToolsPopover';
import { EmojiPickerPopover } from './components/EmojiPickerPopover';
import { LegacyMigrationBanner } from './components/LegacyMigrationBanner';
import {
  applyMigrationPayloadToProfile,
  consumeAccountMigrationFromHash,
  type AccountMigrationPayload,
} from './utils/accountMigration';
import type {
  AppThemeId,
  AttachmentType,
  CallLogItem,
  CallLogOutcome,
  CallMediaKind,
  CallSignalPayload,
  ChatMessage,
  ChatThemeTone,
  Contact,
  DeliveryReceiptEvent,
  EphemeralDurationSec,
  FriendInvitation,
  GroupMember,
  MessageCapsulePayload,
  OndesAuthUserPayload,
  PollData,
  RencontreUserItem,
  ReplyQuote,
  ShortItem,
  StatusBgTone,
  StatusCapsulePayload,
  StatusItem,
  UserProfile,
  VoiceEffect,
} from './types/messaging';
import {
  clearConversationMessages,
  createFallbackProfile,
  deleteContactAndMessages,
  deleteMessageById,
  deleteShort,
  deleteStatus,
  getActiveStatuses,
  getAllContacts,
  getAllMessages,
  getAllShorts,
  getOrCreateProfile,
  mergeSyncedAccountState,
  reconcileServerStatuses,
  saveContact,
  saveMessage,
  saveProfile,
  saveShort,
  saveStatus,
  seedStarterGuideIfEmpty,
  updateMessageStatus,
} from './utils/db';
import { decryptText, encryptText } from './utils/crypto';
import {
  encodeMessageCapsule,
  encodeShortCapsule,
  encodeStatusCapsule,
  type DecodedCapsule,
} from './utils/capsule';
import {
  compressImageToDataUrl,
  compressWallpaperToDataUrl,
  fileToAttachment,
  formatBytes,
  formatEphemeralDurationLabel,
  inferDocumentMeta,
  isPlaceholderOndesName,
  isSafeAttachmentDataUrl,
  normalizeAccountName,
} from './utils/fileHelpers';
import { applyVoiceEffectToWav } from './utils/audioCodec';
import {
  DEFAULT_ONLINE_ICE_SERVERS,
  fetchOnlineIceServers,
  sendP2PPayload,
} from './utils/webrtc';
import {
  getNotificationPermissionState,
  hasActiveWebPushSubscription,
  playNotifySound,
  requestAppNotifications,
  sendTestWebPush,
  showSystemNotification,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  type NotificationPermissionState,
} from './utils/notifications';
import { getAppThemeMeta, isAppThemeId } from './utils/themes';
import { startCallRingtone, stopCallRingtone } from './utils/ringtone';
import { useI18n } from './utils/i18n';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { MessageBubble } from './components/MessageBubble';
import { AudioMessagePlayer } from './components/AudioMessagePlayer';
import { SketchPadModal } from './components/SketchPadModal';
import { QRDisplayModal } from './components/QRDisplayModal';
import { QRScannerModal } from './components/QRScannerModal';
import { P2PConnectModal } from './components/P2PConnectModal';
import { NewContactModal } from './components/NewContactModal';
import { ProfileModal } from './components/ProfileModal';
import { OutboxView } from './components/OutboxView';
import {
  VoiceRecorderButton,
  type RecordedAudioResult,
} from './components/VoiceRecorderButton';
import { SarceyAssistantView } from './components/SarceyAssistantView';
import { StatusBar } from './components/StatusBar';
import { CreateStatusModal } from './components/CreateStatusModal';
import { StatusViewerModal } from './components/StatusViewerModal';
import { ChannelsView } from './components/ChannelsView';
import type { ChannelLiveWsEvent } from './components/ChannelLivePanel';
import { DirectoryView } from './components/DirectoryView';
import { RencontreView } from './components/RencontreView';
import { VerifiedBadge } from './components/VerifiedBadge';
import { PremiumModal } from './components/PremiumModal';
import { CallModal, type ActiveCallSession } from './components/CallModal';
import { GroupCreateModal } from './components/GroupCreateModal';
import {
  GroupCallModal,
  type ActiveGroupCallSession,
} from './components/GroupCallModal';
import { WelcomeGuideModal } from './components/WelcomeGuideModal';
import { UsernameSetupGate } from './components/UsernameSetupGate';
import { PollCreateModal } from './components/PollCreateModal';
import { CallsHistoryView } from './components/CallsHistoryView';
import { ForwardMessageModal } from './components/ForwardMessageModal';

const PENDING_USERNAME_CODE_KEY = 'ondes_pending_username_code_v1';
const CHAT_DRAFTS_STORAGE_KEY = 'ondes_chat_drafts_v1';
const MONTHLY_USERNAME_ALERT_PREFIX = 'ondes_username_monthly_alert_v1_';
const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const CALL_RING_TIMEOUT_MS = 60_000;
const INCOMING_RING_TIMEOUT_MS = 62_000;
const CALL_LOGS_STORAGE_PREFIX = 'ondes_call_logs_v1_';

function mergeCallLogLists(
  localList: CallLogItem[],
  remoteList: CallLogItem[]
): CallLogItem[] {
  const byId = new Map<string, CallLogItem>();
  const rankOutcome = (outcome: CallLogOutcome): number => {
    switch (outcome) {
      case 'received':
      case 'outgoing_answered':
        return 3;
      case 'rejected':
        return 2;
      default:
        return 1;
    }
  };
  const ingest = (entry: CallLogItem, isRemote: boolean) => {
    const existing = byId.get(entry.id);
    if (!existing) {
      byId.set(entry.id, { ...entry });
      return;
    }
    const existingRank = rankOutcome(existing.outcome);
    const nextRank = rankOutcome(entry.outcome);
    const chosenOutcome =
      nextRank > existingRank ? entry.outcome : existing.outcome;
    const connectedAt = existing.connectedAt ?? entry.connectedAt;
    const durationSec = Math.max(
      existing.durationSec ?? 0,
      entry.durationSec ?? 0
    );
    byId.set(entry.id, {
      ...existing,
      peerName:
        (isRemote ? entry.peerName : existing.peerName) ||
        existing.peerName ||
        entry.peerName,
      peerPremium: Boolean(existing.peerPremium || entry.peerPremium),
      outcome: chosenOutcome,
      startedAt: Math.min(existing.startedAt, entry.startedAt),
      connectedAt,
      endedAt: Math.max(existing.endedAt ?? 0, entry.endedAt ?? 0) || undefined,
      durationSec: durationSec > 0 ? durationSec : undefined,
      seen:
        chosenOutcome === 'missed'
          ? Boolean(existing.seen || entry.seen)
          : true,
    });
  };
  for (const item of localList) ingest(item, false);
  for (const item of remoteList) ingest(item, true);
  return Array.from(byId.values())
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 150);
}

interface PeerLink {
  pc: RTCPeerConnection;
  channel: RTCDataChannel;
}

interface DraftAttachment {
  type: AttachmentType;
  data: string;
  rawData?: string;
  name: string;
  mime: string;
  size: number;
  voiceEffect?: VoiceEffect;
}

interface EncryptedBundle {
  __ondesBundle: true;
  text: string;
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
}

const VOICE_EFFECTS: Array<{ id: VoiceEffect; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'deep', label: 'Grave' },
  { id: 'high', label: 'Aigu' },
  { id: 'radio', label: 'Radio' },
  { id: 'echo', label: 'Écho' },
];

const THREAD_THEMES: Array<{
  id: ChatThemeTone;
  label: string;
  canvasClass: string;
  swatchClass: string;
}> = [
  {
    id: 'default',
    label: 'Classique',
    canvasClass: 'ondes-canvas-bg',
    swatchClass: 'bg-slate-200 dark:bg-slate-700',
  },
  {
    id: 'teal',
    label: 'Lagon',
    canvasClass:
      'bg-gradient-to-b from-teal-50/90 via-emerald-50/50 to-slate-50 dark:from-teal-950/35 dark:via-slate-950 dark:to-slate-950',
    swatchClass: 'bg-teal-600',
  },
  {
    id: 'warm',
    label: 'Ambre',
    canvasClass:
      'bg-gradient-to-b from-amber-50/80 via-orange-50/40 to-slate-50 dark:from-amber-950/25 dark:via-slate-950 dark:to-slate-950',
    swatchClass: 'bg-amber-600',
  },
  {
    id: 'midnight',
    label: 'Minuit',
    canvasClass:
      'bg-gradient-to-b from-slate-100 via-indigo-50/60 to-slate-50 dark:from-slate-950 dark:via-indigo-950/35 dark:to-slate-950',
    swatchClass: 'bg-indigo-700',
  },
  {
    id: 'emerald',
    label: 'Émeraude',
    canvasClass:
      'bg-gradient-to-b from-emerald-50/90 via-teal-50/50 to-slate-50 dark:from-emerald-950/35 dark:via-slate-950 dark:to-slate-950',
    swatchClass: 'bg-emerald-600',
  },
  {
    id: 'rose',
    label: 'Rosée',
    canvasClass:
      'bg-gradient-to-b from-rose-50/85 via-pink-50/40 to-slate-50 dark:from-rose-950/30 dark:via-slate-950 dark:to-slate-950',
    swatchClass: 'bg-rose-600',
  },
  {
    id: 'sunset',
    label: 'Crépuscule',
    canvasClass:
      'bg-gradient-to-b from-orange-50/85 via-amber-50/45 to-slate-50 dark:from-orange-950/30 dark:via-slate-950 dark:to-slate-950',
    swatchClass: 'bg-orange-600',
  },
];

const WELCOME_SEEN_STORAGE_KEY = 'ondes_welcome_seen_v1';

function formatLastSeenLabel(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const now = Date.now();
  if (now - ts < 60_000) return 'En ligne récemment';
  const d = new Date(ts);
  const today = new Date();
  const isToday =
    d.getDate() === today.getDate() &&
    d.getMonth() === today.getMonth() &&
    d.getFullYear() === today.getFullYear();
  const hm = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  if (isToday) return `Vu aujourd’hui à ${hm}`;
  const dm = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  }).format(d);
  return `Vu le ${dm} à ${hm}`;
}

const AVATAR_TONES = [
  'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200',
  'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
  'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
];

function getAvatarTone(code: string): string {
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function parseDecryptedContent(plain: string): {
  text: string;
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
} {
  if (plain.startsWith('{"__ondesBundle":true')) {
    try {
      const parsed = JSON.parse(plain) as EncryptedBundle;
      if (parsed.__ondesBundle) {
        return {
          text: parsed.text ?? '',
          attachmentType: parsed.attachmentType,
          attachmentData: parsed.attachmentData,
          attachmentName: parsed.attachmentName,
          attachmentMime: parsed.attachmentMime,
          attachmentSize: parsed.attachmentSize,
          replyTo: parsed.replyTo,
          isSecret: parsed.isSecret,
          forwarded: parsed.forwarded,
          selfDestructSec: parsed.selfDestructSec,
          voiceEffect: parsed.voiceEffect,
          poll: parsed.poll,
        };
      }
    } catch {
      // Fallback to raw plain string
    }
  }
  return { text: plain };
}

function makeUniqueContactName(
  desiredName: string,
  code: string,
  existingContacts: Contact[],
  myName: string
): string {
  const trimmed = desiredName.trim() || code;
  const norm = normalizeAccountName(trimmed);
  const collidesWithSelf = normalizeAccountName(myName) === norm;
  const collidesWithContact = existingContacts.some(
    (c) =>
      c.code.toUpperCase() !== code.toUpperCase() &&
      normalizeAccountName(c.name) === norm
  );
  if (!collidesWithSelf && !collidesWithContact) {
    return trimmed;
  }
  return `${trimmed} (${code.toUpperCase()})`;
}

export default function App() {
  const { lang, locale, t } = useI18n();
  const {
    isOnline,
    simulatedOffline,
    setSimulatedOffline,
  } = useOnlineStatus();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [shorts, setShorts] = useState<ShortItem[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'chats' | 'calls' | 'rencontre' | 'directory' | 'shorts' | 'outbox'
  >('chats');
  const [callLogs, setCallLogs] = useState<CallLogItem[]>([]);
  const [showSarceyOverlay, setShowSarceyOverlay] = useState(false);
  const [incomingInvitations, setIncomingInvitations] = useState<
    FriendInvitation[]
  >([]);
  const [outgoingInvitations, setOutgoingInvitations] = useState<
    FriendInvitation[]
  >([]);
  const restoredInviteIdsRef = useRef<Set<string>>(new Set());
  const [pendingAccountMigration, setPendingAccountMigration] =
    useState<AccountMigrationPayload | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');
  const [searchQuery, setSearchQuery] = useState('');

  const [draftText, setDraftText] = useState('');
  const [draftsByContact, setDraftsByContact] = useState<Record<string, string>>(
    () => {
      try {
        const raw = localStorage.getItem(CHAT_DRAFTS_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object') {
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(
            parsed as Record<string, unknown>
          )) {
            if (typeof v === 'string' && v.length > 0) {
              out[k] = v;
            }
          }
          return out;
        }
      } catch {
        // ignore invalid storage
      }
      return {};
    }
  );
  const [draftAttachment, setDraftAttachment] = useState<DraftAttachment | null>(
    null
  );
  const [composerMode, setComposerMode] = useState<
    'normal' | 'secret' | 'ephemeral'
  >('normal');
  const [ephemeralDurationSec, setEphemeralDurationSec] =
    useState<EphemeralDurationSec>(86400);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [applyingEffect, setApplyingEffect] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showThreadMenu, setShowThreadMenu] = useState(false);
  const [showComposerTools, setShowComposerTools] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [activeSearchMatchIdx, setActiveSearchMatchIdx] = useState(0);
  const [typingPeersByContact, setTypingPeersByContact] = useState<
    Record<string, { at: number; fromName?: string }>
  >({});
  const [peerPresenceByCode, setPeerPresenceByCode] = useState<
    Record<string, { isOnline: boolean; lastSeenAt: number }>
  >({});
  const [showWelcomeGuide, setShowWelcomeGuide] = useState(false);

  useEffect(() => {
    setShowThreadMenu(false);
    setShowThemePicker(false);
    setShowComposerTools(false);
    setIsDraggingFile(false);
    setShowEmojiPicker(false);
    setShowThreadSearch(false);
    setThreadSearchQuery('');
    setActiveSearchMatchIdx(0);
    setEditingMessage(null);
  }, [selectedContactId, mobileView]);

  const persistDraftsToStorage = useCallback((next: Record<string, string>) => {
    try {
      localStorage.setItem(CHAT_DRAFTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ondes_dark') === '1';
    } catch {
      return false;
    }
  });

  const [ecoMode, setEcoMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ondes_eco_mode') === '1';
    } catch {
      return false;
    }
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );

  useEffect(() => {
    const updateVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  const [showScanner, setShowScanner] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showCreateStatus, setShowCreateStatus] = useState(false);
  const [viewingAuthorCode, setViewingAuthorCode] = useState<string | null>(null);
  const [contactModalData, setContactModalData] = useState<{
    open: boolean;
    editing: Contact | null;
  }>({ open: false, editing: null });
  const [showP2PModal, setShowP2PModal] = useState(false);
  const [qrDisplay, setQrDisplay] = useState<{
    title: string;
    subtitle: string;
    capsule: string;
    encrypted?: boolean;
  } | null>(null);

  const [toast, setToast] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [connectedPeers, setConnectedPeers] = useState<Record<string, boolean>>({});
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [ownerTotalUsers, setOwnerTotalUsers] = useState<number | null>(() => {
    try {
      localStorage.removeItem('ondes_owner_total_users_v1');
      localStorage.removeItem('ondes_owner_firebase_total_v2');
      const raw = localStorage.getItem('ondes_owner_firebase_total_v3');
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingUsernameSetupCode, setPendingUsernameSetupCode] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(PENDING_USERNAME_CODE_KEY);
      return saved ? saved.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  });
  const [showMonthlyUsernameAlert, setShowMonthlyUsernameAlert] = useState(false);
  const [focusProfileUsername, setFocusProfileUsername] = useState(false);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showGroupCreateModal, setShowGroupCreateModal] = useState(false);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() =>
      getNotificationPermissionState()
    );
  const [notifPromptDismissed, setNotifPromptDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ondes_notif_prompt_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [focusInvitationsNonce, setFocusInvitationsNonce] = useState(0);
  const [initialChannelInvite, setInitialChannelInvite] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const target = (params.get('canal') || params.get('channel') || '').trim();
      if (target) {
        sessionStorage.setItem('ondes_pending_channel_invite', target);
        return target;
      }
      return sessionStorage.getItem('ondes_pending_channel_invite') || null;
    } catch {
      return null;
    }
  });
  const [urgentNotice, setUrgentNotice] =
    useState<UrgentAnnouncementNotice | null>(null);
  const [liveAlert, setLiveAlert] = useState<{
    channelId: string;
    channelName: string;
    channelHandle: string;
    hostName: string;
    title: string;
    startedAt: number;
  } | null>(null);
  const [pendingLiveChannelId, setPendingLiveChannelId] = useState<string | null>(
    null
  );
  const [forwardingMessage, setForwardingMessage] =
    useState<ChatMessage | null>(null);

  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);

  const [activeGroupCall, setActiveGroupCall] =
    useState<ActiveGroupCallSession | null>(null);
  const [groupLocalStream, setGroupLocalStream] =
    useState<MediaStream | null>(null);
  const [groupRemoteStreams, setGroupRemoteStreams] = useState<
    Record<string, MediaStream>
  >({});
  const [groupMicMuted, setGroupMicMuted] = useState(false);
  const [groupCameraOff, setGroupCameraOff] = useState(false);

  const peerLinksRef = useRef<Record<string, PeerLink>>({});
  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const liveEventListenersRef = useRef<Set<(ev: ChannelLiveWsEvent) => void>>(
    new Set()
  );
  const sendLiveWs = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);
  const subscribeLiveEvents = useCallback(
    (listener: (ev: ChannelLiveWsEvent) => void) => {
      liveEventListenersRef.current.add(listener);
      return () => {
        liveEventListenersRef.current.delete(listener);
      };
    },
    []
  );
  const getLiveIceServers = useCallback(() => iceServersRef.current, []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const prevThreadMetaRef = useRef<{
    contactId: string | null;
    count: number;
    lastId: string | null;
  }>({ contactId: null, count: 0, lastId: null });
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const composerToolsBtnRef = useRef<HTMLButtonElement | null>(null);
  const syncingRef = useRef(false);
  const resyncQueuedRef = useRef(false);
  const resyncForceFullRef = useRef(false);
  const inFlightRelayIdsRef = useRef<Set<string>>(new Set());
  const inFlightIncomingIdsRef = useRef<Set<string>>(new Set());
  const processedIncomingIdsRef = useRef<Set<string>>(new Set());
  const lastFullAccountSyncRef = useRef<number>(0);
  const syncedAuthUidRef = useRef<string | null>(null);
  const inFlightHandleAuthRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const lastOwnerRefreshAtRef = useRef<number>(0);
  const lastCloudBackupAtRef = useRef<number>(0);
  const lastInvitePollAtRef = useRef<number>(0);
  const notifiedInviteIdsRef = useRef<Set<string>>(new Set());
  const notifiedAcceptedIdsRef = useRef<Set<string>>(new Set());
  const initialCloudPullUidRef = useRef<string | null>(null);
  const ownerRencontreHydratedUidRef = useRef<string | null>(null);
  const lastSyncedBootIdRef = useRef<string>('');
  const lastSyncedServerTagRef = useRef<string>('');
  const lastUploadedLocalSigRef = useRef<string>('');
  const syncedAttachmentIdsRef = useRef<Set<string>>(new Set());
  const syncedStatusMediaIdsRef = useRef<Set<string>>(new Set());
  const lastStatusesSigRef = useRef<string>('');
  const lastGroupsFetchAtRef = useRef<number>(0);
  const shortsFetchedRef = useRef<boolean>(false);
  const clientDeviceIdRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    lastSyncedServerTagRef.current = '';
    lastUploadedLocalSigRef.current = '';
    syncedAttachmentIdsRef.current.clear();
    syncedStatusMediaIdsRef.current.clear();
    lastStatusesSigRef.current = '';
    lastGroupsFetchAtRef.current = 0;
  }, [profile?.code]);
  const syncPendingMessagesRef = useRef<
    (forceFullAccountSync?: boolean) => Promise<void>
  >(async () => {});
  const activeTabRef = useRef(activeTab);
  const selectedContactIdRef = useRef(selectedContactId);
  const profileRef = useRef<UserProfile | null>(null);
  const reloadStoreRef = useRef<() => Promise<void>>(async () => {});
  const upsertGroupContactRef = useRef<
    (serverGroup: {
      groupCode: string;
      name: string;
      createdByCode: string;
      members: GroupMember[];
      createdAt?: number;
      updatedAt?: number;
    }) => Promise<Contact | void>
  >(async () => undefined);
  const fetchRencontreInvitationsRef = useRef<() => Promise<void>>(async () => {});
  const ingestIncomingPayloadRef = useRef<
    (
      payload: MessageCapsulePayload,
      transport: 'qr' | 'p2p' | 'local',
      status: 'sent_qr' | 'delivered_p2p' | 'synced'
    ) => Promise<void>
  >(async () => {});
  const ingestIncomingStatusRef = useRef<
    (
      payload: StatusCapsulePayload,
      syncStatus: StatusItem['syncStatus']
    ) => Promise<void>
  >(async () => {});
  const handleIncomingAckRef = useRef<(ack: DeliveryReceiptEvent) => Promise<void>>(
    async () => {}
  );
  const handleIncomingCallSignalRef = useRef<
    (sig: CallSignalPayload) => Promise<void>
  >(async () => {});

  const lastAckSyncRef = useRef<number>(0);
  const lastCallPollRef = useRef<number>(Date.now() - 10000);
  const processedAckIdsRef = useRef<Set<string>>(new Set());
  const processedCallSignalIdsRef = useRef<Set<string>>(new Set());
  const callPcRef = useRef<RTCPeerConnection | null>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const typingIdleTimerRef = useRef<number | null>(null);
  const typingTargetRef = useRef<{ code: string; isGroup: boolean } | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ONLINE_ICE_SERVERS);
  const callDisconnectTimerRef = useRef<number | null>(null);
  const callRingTimeoutRef = useRef<number | null>(null);
  const callEndCloseTimerRef = useRef<number | null>(null);
  const activeCallMetaRef = useRef<{
    callId: string;
    peerCode: string;
    peerName: string;
    peerPremium?: boolean;
    mediaKind: CallMediaKind;
    direction: 'outgoing' | 'incoming';
    startedAt: number;
    connectedAt?: number;
  } | null>(null);
  const fetchCallHistoryRef = useRef<() => Promise<void>>(async () => {});

  const activeGroupCallRef = useRef<ActiveGroupCallSession | null>(null);
  const groupLocalStreamRef = useRef<MediaStream | null>(null);
  const groupPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const groupPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(
    new Map()
  );
  const groupDisconnectTimersRef = useRef<Map<string, number>>(new Map());
  const authTokenRef = useRef<string | null>(null);
  const syncKeyRef = useRef<string>('');

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    syncKeyRef.current = profile?.syncKey ?? '';
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    selectedContactIdRef.current = selectedContactId;
  }, [selectedContactId]);

  useEffect(() => {
    if (!showSarceyOverlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSarceyOverlay(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSarceyOverlay]);

  const buildApiHeaders = useCallback(
    (includeJson = false, syncKeyOverride?: string): Record<string, string> => {
      const headers: Record<string, string> = {
        'x-ondes-device-id': clientDeviceIdRef.current,
      };
      if (includeJson) {
        headers['Content-Type'] = 'application/json';
      }
      const sk = syncKeyOverride ?? syncKeyRef.current;
      if (sk) {
        headers['x-ondes-sync-key'] = sk;
      }
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      return headers;
    },
    []
  );

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    activeGroupCallRef.current = activeGroupCall;
  }, [activeGroupCall]);

  const showNotice = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 3800);
  }, []);

  const persistCallLogsToStorage = useCallback(
    (ownerCode: string, nextLogs: CallLogItem[]) => {
      const clean = ownerCode.trim().toUpperCase();
      if (!clean) return;
      try {
        localStorage.setItem(
          `${CALL_LOGS_STORAGE_PREFIX}${clean}`,
          JSON.stringify(nextLogs.slice(0, 150))
        );
      } catch {
        // ignore storage quota errors
      }
    },
    []
  );

  const upsertLocalCallLog = useCallback(
    (entry: CallLogItem) => {
      const ownerCode = profileRef.current?.code;
      setCallLogs((prev) => {
        const merged = mergeCallLogLists(prev, [entry]);
        if (ownerCode) {
          persistCallLogsToStorage(ownerCode, merged);
        }
        return merged;
      });
    },
    [persistCallLogsToStorage]
  );

  const finalizeCallMetaOutcome = useCallback(
    (
      callId: string,
      outcome: CallLogOutcome,
      opts?: { durationSec?: number; seen?: boolean }
    ) => {
      const meta = activeCallMetaRef.current;
      const cur = activeCallRef.current;
      const source =
        meta && meta.callId === callId
          ? meta
          : cur && cur.callId === callId
          ? {
              callId: cur.callId,
              peerCode: cur.peerCode,
              peerName: cur.peerName,
              peerPremium: cur.peerPremium,
              mediaKind: cur.mediaKind,
              direction: cur.direction,
              startedAt: Date.now(),
              connectedAt: undefined,
            }
          : null;
      if (!source) return;
      const now = Date.now();
      const computedDuration =
        opts?.durationSec ??
        (source.connectedAt
          ? Math.max(1, Math.round((now - source.connectedAt) / 1000))
          : undefined);
      upsertLocalCallLog({
        id: source.callId,
        peerCode: source.peerCode.toUpperCase(),
        peerName: source.peerName,
        peerPremium: source.peerPremium,
        mediaKind: source.mediaKind,
        direction: source.direction,
        outcome,
        startedAt: source.startedAt,
        connectedAt: source.connectedAt,
        endedAt: now,
        durationSec: computedDuration,
        seen:
          opts?.seen !== undefined
            ? opts.seen
            : outcome === 'missed'
            ? activeTabRef.current === 'calls'
            : true,
      });
      if (meta && meta.callId === callId) {
        activeCallMetaRef.current = null;
      }
    },
    [upsertLocalCallLog]
  );

  const fetchCallHistory = useCallback(async () => {
    const currentProfile = profileRef.current;
    if (!currentProfile?.code || !isOnline) return;
    try {
      const res = await fetch(
        `/api/calls/history?code=${encodeURIComponent(currentProfile.code)}`,
        {
          cache: 'no-store',
          headers: buildApiHeaders(false, currentProfile.syncKey),
        }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { calls?: CallLogItem[] };
      if (!Array.isArray(data.calls)) return;
      setCallLogs((prev) => {
        const merged = mergeCallLogLists(prev, data.calls ?? []);
        persistCallLogsToStorage(currentProfile.code, merged);
        return merged;
      });
    } catch {
      // ignore transient network error
    }
  }, [buildApiHeaders, isOnline, persistCallLogsToStorage]);

  useEffect(() => {
    fetchCallHistoryRef.current = fetchCallHistory;
  }, [fetchCallHistory]);

  const markMissedCallsSeen = useCallback(() => {
    const currentProfile = profileRef.current;
    if (!currentProfile?.code) return;
    setCallLogs((prev) => {
      if (!prev.some((c) => !c.seen)) return prev;
      const next = prev.map((c) => (c.seen ? c : { ...c, seen: true }));
      persistCallLogsToStorage(currentProfile.code, next);
      return next;
    });
    if (isOnline) {
      fetch('/api/calls/history/seen', {
        method: 'POST',
        headers: buildApiHeaders(true, currentProfile.syncKey),
        body: JSON.stringify({ code: currentProfile.code }),
      }).catch(() => {
        // ignore transient network error
      });
    }
  }, [buildApiHeaders, isOnline, persistCallLogsToStorage]);

  const handleClearCallHistory = useCallback(() => {
    const currentProfile = profileRef.current;
    if (!currentProfile?.code) return;
    setCallLogs([]);
    try {
      localStorage.removeItem(
        `${CALL_LOGS_STORAGE_PREFIX}${currentProfile.code.toUpperCase()}`
      );
    } catch {
      // ignore storage restriction
    }
    if (isOnline) {
      fetch(
        `/api/calls/history?code=${encodeURIComponent(currentProfile.code)}`,
        {
          method: 'DELETE',
          headers: buildApiHeaders(false, currentProfile.syncKey),
        }
      ).catch(() => {
        // ignore transient network error
      });
    }
    showNotice('Journal d’appels effacé.');
  }, [buildApiHeaders, isOnline, showNotice]);

  useEffect(() => {
    if (!profile?.code) {
      setCallLogs([]);
      return;
    }
    try {
      const raw = localStorage.getItem(
        `${CALL_LOGS_STORAGE_PREFIX}${profile.code.toUpperCase()}`
      );
      if (raw) {
        const parsed = JSON.parse(raw) as CallLogItem[];
        if (Array.isArray(parsed)) {
          setCallLogs(parsed);
        }
      } else {
        setCallLogs([]);
      }
    } catch {
      setCallLogs([]);
    }
  }, [profile?.code]);

  useEffect(() => {
    if (activeTab === 'calls') {
      markMissedCallsSeen();
    }
  }, [activeTab, markMissedCallsSeen]);

  const unseenMissedCallsCount = useMemo(
    () => callLogs.filter((c) => c.outcome === 'missed' && !c.seen).length,
    [callLogs]
  );

  const cloudBackupTimerRef = useRef<number | null>(null);
  const quotaNotifiedRef = useRef<boolean>(false);

  const scheduleCloudBackup = useCallback(
    (delayMs?: number) => {
      if (
        !firebaseUser ||
        !isUserVerifiedForCloud(firebaseUser) ||
        isFirestoreWritePaused()
      ) {
        return;
      }
      if (cloudBackupTimerRef.current !== null) {
        window.clearTimeout(cloudBackupTimerRef.current);
      }
      const waitMs = delayMs ?? (ecoMode ? 90_000 : 15_000);
      cloudBackupTimerRef.current = window.setTimeout(() => {
        cloudBackupTimerRef.current = null;
        if (
          !firebaseUser ||
          !isUserVerifiedForCloud(firebaseUser) ||
          isFirestoreWritePaused()
        ) {
          return;
        }
        lastCloudBackupAtRef.current = Date.now();
        Promise.all([getAllContacts(), getAllMessages()])
          .then(([postContacts, postMessages]) =>
            saveCloudBackup(firebaseUser, postContacts, postMessages)
          )
          .catch(() => {
            // ignore non-fatal cloud backup error
          });
      }, waitMs);
    },
    [ecoMode, firebaseUser]
  );

  useEffect(() => {
    return () => {
      if (cloudBackupTimerRef.current !== null) {
        window.clearTimeout(cloudBackupTimerRef.current);
        cloudBackupTimerRef.current = null;
      }
    };
  }, [firebaseUser]);

  useEffect(() => {
    return subscribeFirestoreQuotaExhausted(() => {
      if (quotaNotifiedRef.current) return;
      quotaNotifiedRef.current = true;
      showNotice(
        'Quota gratuit Firestore atteint pour aujourd’hui : sauvegarde cloud en pause jusqu’à minuit (Pacifique). Vos échanges continuent normalement.'
      );
    });
  }, [showNotice]);

  const notifyIncomingFriendInvitation = useCallback(
    (inv: FriendInvitation, targetProfile?: UserProfile | null) => {
      const p = targetProfile ?? profileRef.current ?? profile;
      const myCodeUpper = p?.code?.trim().toUpperCase() ?? '';
      if (!inv?.id || !myCodeUpper) return;
      if (inv.fromCode.trim().toUpperCase() === myCodeUpper) return;

      const storageKey = `ondes_seen_invite_ids_v1_${myCodeUpper}`;
      if (notifiedInviteIdsRef.current.has(inv.id)) return;
      let persistedList: string[] = [];
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            persistedList = parsed.filter((x): x is string => typeof x === 'string');
          }
        }
      } catch {
        // ignore storage restriction
      }
      if (persistedList.includes(inv.id)) {
        notifiedInviteIdsRef.current.add(inv.id);
        return;
      }

      notifiedInviteIdsRef.current.add(inv.id);
      const nextStored = [...persistedList, inv.id].slice(-120);
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextStored));
      } catch {
        // ignore storage restriction
      }

      playNotifySound('message');
      showNotice(
        inv.note
          ? `Nouvelle invitation Rencontre de ${inv.fromName} : « ${inv.note} »`
          : `Nouvelle invitation Rencontre de ${inv.fromName} (${inv.fromCode}).`
      );
      if (p?.notificationsEnabled ?? true) {
        void showSystemNotification(
          'Nouvelle invitation Ondes Rencontre',
          inv.note
            ? `${inv.fromName} : « ${inv.note} »`
            : `${inv.fromName} (${inv.fromCode}) souhaite rejoindre votre répertoire.`,
          `ondes-invite-${inv.id}`,
          { requireInteraction: true }
        );
      }
    },
    [profile, showNotice]
  );

  const notifyAcceptedFriendContact = useCallback(
    (
      contact: Contact,
      invitationId?: string,
      targetProfile?: UserProfile | null
    ) => {
      const p = targetProfile ?? profileRef.current ?? profile;
      const dedupId = invitationId || `${contact.code.toUpperCase()}-${contact.lastMessageAt || 0}`;
      if (notifiedAcceptedIdsRef.current.has(dedupId)) return;
      notifiedAcceptedIdsRef.current.add(dedupId);

      playNotifySound('message');
      showNotice(
        `${contact.name} (${contact.code}) a été ajouté à votre répertoire !`
      );
      if (p?.notificationsEnabled ?? true) {
        void showSystemNotification(
          'Invitation acceptée sur Ondes',
          `${contact.name} (${contact.code}) a rejoint votre répertoire.`,
          `ondes-accepted-${dedupId}`
        );
      }
    },
    [profile, showNotice]
  );

  const fetchRencontreInvitations = useCallback(async () => {
    const code = profile?.code;
    const sk = profile?.syncKey;
    if (!isOnline || !code) return;
    const upperCode = code.trim().toUpperCase();
    lastInvitePollAtRef.current = Date.now();
    try {
      const [serverOutcome, cloudOutcome, localContacts] = await Promise.all([
        fetch(
          `/api/rencontre/invitations?code=${encodeURIComponent(code)}`,
          { cache: 'no-store', headers: buildApiHeaders(false, sk) }
        )
          .then(async (res) => {
            if (!res.ok) return null;
            const data = (await res.json()) as {
              incoming?: FriendInvitation[];
              outgoing?: FriendInvitation[];
            };
            return {
              incoming: Array.isArray(data.incoming) ? data.incoming : [],
              outgoing: Array.isArray(data.outgoing) ? data.outgoing : [],
            };
          })
          .catch(() => null),
        fetchFriendInvitationsFromCloud(upperCode).catch(() => null),
        getAllContacts().catch(() => [] as Contact[]),
      ]);

      if (!serverOutcome && !cloudOutcome) return;

      const existingDirectContactCodes = new Set(
        localContacts
          .filter((c) => !c.isGroup && c.code)
          .map((c) => c.code.toUpperCase())
      );

      const serverIncoming = serverOutcome?.incoming ?? [];
      const serverOutgoing = serverOutcome?.outgoing ?? [];
      const cloudIncoming = cloudOutcome?.incoming ?? [];
      const cloudOutgoing = cloudOutcome?.outgoing ?? [];

      const serverIds = new Set<string>([
        ...serverIncoming.map((i) => i.id),
        ...serverOutgoing.map((i) => i.id),
      ]);

      const mergeList = (
        primary: FriendInvitation[],
        secondary: FriendInvitation[],
        otherSide: 'fromCode' | 'toCode'
      ): FriendInvitation[] => {
        const byPair = new Map<string, FriendInvitation>();
        for (const inv of [...primary, ...secondary]) {
          if (!inv?.id || inv.status !== 'pending') continue;
          const peer = inv[otherSide].toUpperCase();
          if (existingDirectContactCodes.has(peer)) {
            continue;
          }
          const pairKey = `${inv.fromCode.toUpperCase()}->${inv.toCode.toUpperCase()}`;
          if (!byPair.has(pairKey)) {
            byPair.set(pairKey, inv);
          }
        }
        return Array.from(byPair.values()).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
      };

      const nextIncoming = mergeList(serverIncoming, cloudIncoming, 'fromCode');
      const nextOutgoing = mergeList(serverOutgoing, cloudOutgoing, 'toCode');

      setIncomingInvitations(nextIncoming);
      setOutgoingInvitations(nextOutgoing);

      // Sauvegarder en tâche de fond dans Firestore les invitations présentes uniquement sur le serveur
      if (serverOutcome && cloudOutcome) {
        const cloudIds = new Set<string>([
          ...cloudIncoming.map((i) => i.id),
          ...cloudOutgoing.map((i) => i.id),
        ]);
        for (const inv of [...serverIncoming, ...serverOutgoing]) {
          const peer =
            inv.fromCode.toUpperCase() === upperCode
              ? inv.toCode.toUpperCase()
              : inv.fromCode.toUpperCase();
          if (
            !cloudIds.has(inv.id) &&
            !existingDirectContactCodes.has(peer) &&
            inv.fromCode.toUpperCase() === upperCode
          ) {
            void saveFriendInvitationToCloud(inv);
          }
        }

        // Restaurer silencieusement sur le serveur les invitations persistées dans Firestore après redémarrage
        for (const inv of [...nextIncoming, ...nextOutgoing]) {
          if (!serverIds.has(inv.id) && !restoredInviteIdsRef.current.has(inv.id)) {
            restoredInviteIdsRef.current.add(inv.id);
            void fetch('/api/rencontre/invitations/restore', {
              method: 'POST',
              headers: buildApiHeaders(true, sk),
              body: JSON.stringify({
                callerCode: upperCode,
                invitation: inv,
              }),
            }).catch(() => {
              restoredInviteIdsRef.current.delete(inv.id);
            });
          }
        }
      }

      for (const inv of nextIncoming) {
        notifyIncomingFriendInvitation(inv);
      }
    } catch {
      // ignore non-fatal network error
    }
  }, [
    buildApiHeaders,
    isOnline,
    notifyIncomingFriendInvitation,
    profile?.code,
    profile?.syncKey,
  ]);

  useEffect(() => {
    if (isOnline && profile?.code) {
      void fetchRencontreInvitations();
    }
  }, [fetchRencontreInvitations, isOnline, profile?.code]);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('ondes_dark', darkMode ? '1' : '0');
    } catch {
      // ignore storage restriction
    }
  }, [darkMode]);

  const reloadStore = useCallback(async () => {
    try {
      const [p, cList, mList, sList, shList] = await Promise.all([
        getOrCreateProfile(),
        getAllContacts(),
        getAllMessages(),
        getActiveStatuses(),
        getAllShorts(),
      ]);
      const certExpired = Boolean(
        p.certificationMethod === 'mobile_money' &&
          p.premiumExpiresAt &&
          p.premiumExpiresAt <= Date.now()
      );
      const needsReset = Boolean(
        p.isPremium && (certExpired || (!p.certificationMethod && !p.authUid))
      );
      const healedProfile: UserProfile =
        p.isPremium && !p.certificationMethod && p.authUid && !certExpired
          ? { ...p, certificationMethod: 'passcode' }
          : p;
      const normalizedProfile: UserProfile = needsReset
        ? { ...healedProfile, isPremium: false, certificationMethod: undefined }
        : healedProfile;
      if (needsReset || healedProfile !== p) {
        await saveProfile(normalizedProfile);
      }
      setProfile(normalizedProfile);
      if (typeof normalizedProfile.ecoMode === 'boolean') {
        setEcoMode(normalizedProfile.ecoMode);
        try {
          localStorage.setItem(
            'ondes_eco_mode',
            normalizedProfile.ecoMode ? '1' : '0'
          );
        } catch {
          // ignore storage restriction
        }
      }
      setContacts(cList);
      setMessages(mList);
      setStatuses(sList);
      setShorts(shList);
      setSelectedContactId((prev) => prev ?? cList[0]?.id ?? null);
    } catch (err) {
      console.error('Erreur chargement local:', err);
      setProfile((prev) => prev ?? createFallbackProfile());
    }
  }, []);

  const isVerifiedOwnerProfile = Boolean(
    profile?.authUid &&
      profile?.emailVerified &&
      profile?.authEmail?.trim().toLowerCase() === 'lyssarcey@gmail.com'
  );
  const isOwnerAccount = isVerifiedOwnerUser(firebaseUser) || isVerifiedOwnerProfile;
  const isPremiumCertified = Boolean(
    isOwnerAccount ||
      (profile?.certificationMethod &&
        (!profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now()))
  );

  const effectiveAppTheme: AppThemeId = useMemo(() => {
    if (isPremiumCertified && profile?.appTheme && isAppThemeId(profile.appTheme)) {
      return profile.appTheme;
    }
    return 'emerald';
  }, [isPremiumCertified, profile?.appTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (effectiveAppTheme === 'emerald') {
      root.removeAttribute('data-ondes-theme');
    } else {
      root.setAttribute('data-ondes-theme', effectiveAppTheme);
    }
    const metaTheme = getAppThemeMeta(effectiveAppTheme);
    const metaEl = document.querySelector('meta[name="theme-color"]');
    if (metaEl) {
      metaEl.setAttribute('content', metaTheme.themeColor);
    }
    try {
      localStorage.setItem('ondes_app_theme', effectiveAppTheme);
    } catch {
      // ignore storage restriction
    }
  }, [effectiveAppTheme]);

  const upsertGroupContact = useCallback(
    async (serverGroup: {
      groupCode: string;
      name: string;
      createdByCode: string;
      members: GroupMember[];
      createdAt?: number;
      updatedAt?: number;
    }): Promise<Contact> => {
      const cleanGroupCode = serverGroup.groupCode.trim().toUpperCase();
      const existingList = await getAllContacts();
      const existing = existingList.find(
        (c) =>
          c.code.toUpperCase() === cleanGroupCode ||
          c.id === `group-${cleanGroupCode.toLowerCase()}`
      );
      const groupContact: Contact = {
        id: existing?.id ?? `group-${cleanGroupCode.toLowerCase()}`,
        code: cleanGroupCode,
        name: serverGroup.name,
        passphrase: existing?.passphrase,
        themeTone: existing?.themeTone,
        isGroup: true,
        groupCode: cleanGroupCode,
        createdByCode: serverGroup.createdByCode,
        members: serverGroup.members,
        lastMessageAt: Math.max(
          existing?.lastMessageAt ?? 0,
          serverGroup.updatedAt ?? serverGroup.createdAt ?? Date.now()
        ),
        unreadCount: existing?.unreadCount ?? 0,
      };
      await saveContact(groupContact);
      return groupContact;
    },
    []
  );

  useEffect(() => {
    reloadStoreRef.current = reloadStore;
  }, [reloadStore]);

  useEffect(() => {
    upsertGroupContactRef.current = upsertGroupContact;
  }, [upsertGroupContact]);

  useEffect(() => {
    fetchRencontreInvitationsRef.current = fetchRencontreInvitations;
  }, [fetchRencontreInvitations]);

  const applyMigratedAccount = useCallback(
    async (baseProfile: UserProfile, payload: AccountMigrationPayload) => {
      const nextProfile = applyMigrationPayloadToProfile(baseProfile, payload);
      await saveProfile(nextProfile);
      if (payload.contacts.length > 0) {
        await mergeSyncedAccountState({
          contacts: payload.contacts,
          messages: [],
          statuses: [],
        });
      }
      try {
        localStorage.removeItem(PENDING_USERNAME_CODE_KEY);
      } catch {
        // ignore storage restriction
      }
      setPendingUsernameSetupCode(null);
      syncKeyRef.current = nextProfile.syncKey;
      syncedAuthUidRef.current = nextProfile.authUid ?? null;
      lastFullAccountSyncRef.current = 0;
      setProfile(nextProfile);
      setPendingAccountMigration(null);
      await seedStarterGuideIfEmpty(nextProfile);
      await reloadStore();
      window.setTimeout(() => {
        void syncPendingMessagesRef.current(true);
      }, 150);
      showNotice(
        `Même compte conservé (${nextProfile.code}) · Bienvenue sur la nouvelle adresse d’Ondes !`
      );
    },
    [reloadStore, showNotice]
  );

  useEffect(() => {
    let cancelled = false;
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) {
        setProfile((prev) => prev ?? createFallbackProfile());
      }
    }, 1200);

    (async () => {
      try {
        const incomingMigration = consumeAccountMigrationFromHash();
        const p = await getOrCreateProfile();
        if (incomingMigration && !cancelled) {
          const sameCode =
            p.code.trim().toUpperCase() === incomingMigration.code;
          const canAutoApply =
            !p.authUid || sameCode || isPlaceholderOndesName(p.name);
          if (canAutoApply) {
            await applyMigratedAccount(p, incomingMigration);
            return;
          }
          setPendingAccountMigration(incomingMigration);
        }
        if (!cancelled) {
          setProfile((prev) => prev ?? p);
        }
        await seedStarterGuideIfEmpty(p);
        if (!cancelled) {
          await reloadStore();
        }
      } catch (err) {
        console.error('Erreur initialisation profil local:', err);
        if (!cancelled) {
          setProfile((prev) => prev ?? createFallbackProfile());
        }
      } finally {
        window.clearTimeout(safetyTimer);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [applyMigratedAccount, reloadStore]);

  useEffect(() => {
    let settled = false;
    const settleWithUser = (user: FirebaseUser | null) => {
      settled = true;
      window.clearTimeout(authSafetyTimer);
      setFirebaseUser(user && !user.isAnonymous ? user : null);
      setAuthChecked(true);
    };

    const authSafetyTimer = window.setTimeout(() => {
      if (!settled) {
        settleWithUser(auth.currentUser);
      }
    }, 4000);

    void auth.authStateReady().then(() => {
      if (!settled && auth.currentUser) {
        settleWithUser(auth.currentUser);
      }
    });

    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        settleWithUser(user);
      },
      (err) => {
        console.error('Erreur vérification session Firebase:', err);
        settleWithUser(auth.currentUser);
      }
    );

    return () => {
      window.clearTimeout(authSafetyTimer);
      unsub();
    };
  }, []);

  // Charger les Shorts TikTok partagés quand internet est actif (1 fois par session)
  useEffect(() => {
    if (!isOnline || shortsFetchedRef.current) return;
    let cancelled = false;
    fetch('/api/shorts')
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data: { shorts?: ShortItem[] } | null) => {
        if (cancelled || !data) return;
        shortsFetchedRef.current = true;
        if (!data.shorts?.length) return;
        const local = await getAllShorts();
        const existingIds = new Set(local.map((s) => s.id));
        let changed = false;
        for (const item of data.shorts) {
          if (!existingIds.has(item.id)) {
            await saveShort(item);
            changed = true;
          }
        }
        if (changed && !cancelled) {
          setShorts(await getAllShorts());
        }
      })
      .catch(() => {
        // Ignore offline errors
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  // Prune expired 24h statuses periodically
  useEffect(() => {
    const timer = window.setInterval(async () => {
      const active = await getActiveStatuses();
      setStatuses(active);
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-destruct expired ephemeral messages
  useEffect(() => {
    const expiring = messages.filter((m) => Boolean(m.expiresAt));
    if (expiring.length === 0) return;
    const now = Date.now();
    const soonestRemaining = Math.min(
      ...expiring.map((m) => (m.expiresAt ?? now) - now)
    );
    const intervalMs = soonestRemaining <= 120_000 ? 1000 : 30_000;
    const pruneExpiredMessages = async () => {
      const currentNow = Date.now();
      const expired = messages.filter(
        (m) => m.expiresAt && m.expiresAt <= currentNow
      );
      if (expired.length > 0) {
        for (const m of expired) {
          await deleteMessageById(m.id);
        }
        await reloadStore();
      }
    };
    if (soonestRemaining <= 0) {
      void pruneExpiredMessages();
    }
    const timer = window.setInterval(() => {
      void pruneExpiredMessages();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [messages, reloadStore]);

  const sendDeliveryAck = useCallback(
    (payload: MessageCapsulePayload) => {
      if (!profile || payload.reactionEvent) return;
      const ack: DeliveryReceiptEvent = {
        messageId: payload.id,
        fromCode: profile.code,
        fromName: profile.name,
        toCode: payload.senderCode.toUpperCase(),
        receivedAt: Date.now(),
      };

      if (broadcastRef.current) {
        try {
          broadcastRef.current.postMessage({ __ondesAck: true, ack });
        } catch {
          // ignore
        }
      }

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'relay:ack', ack }));
        } catch {
          // ignore
        }
      }

      if (isOnline) {
        fetch('/api/relay/ack', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify(ack),
        }).catch(() => {
          // ignore network error
        });
      }
    },
    [buildApiHeaders, isOnline, profile]
  );

  const handleIncomingAck = useCallback(
    async (ack: DeliveryReceiptEvent) => {
      if (!profile) return;
      if (ack.toCode.toUpperCase() !== profile.code.toUpperCase()) return;
      if (processedAckIdsRef.current.has(ack.messageId)) return;
      processedAckIdsRef.current.add(ack.messageId);

      const allMsgs = await getAllMessages();
      const target = allMsgs.find((m) => m.id === ack.messageId);
      if (
        target &&
        target.direction === 'outgoing' &&
        target.status !== 'delivered_receipt'
      ) {
        await updateMessageStatus(target.id, 'delivered_receipt');
        await reloadStore();
        const senderLabel = ack.fromName || ack.fromCode;
        const notifEnabled = profile.notificationsEnabled ?? true;
        if (notifEnabled) {
          playNotifySound('receipt');
          void showSystemNotification(
            'Message reçu · Ondes',
            `${senderLabel} a bien reçu votre message.`,
            `ack-${ack.messageId}`
          );
          showNotice(`Accusé : ${senderLabel} a reçu votre message.`);
        }
      }
    },
    [profile, reloadStore, showNotice]
  );

  const ingestIncomingPayload = useCallback(
    async (
      payload: MessageCapsulePayload,
      transport: 'qr' | 'p2p' | 'local',
      status: 'sent_qr' | 'delivered_p2p' | 'synced'
    ) => {
      const currentProfile = profileRef.current ?? profile;
      if (!currentProfile || !payload.id) return;
      if (payload.senderCode.toUpperCase() === currentProfile.code.toUpperCase()) return;

      if (
        inFlightIncomingIdsRef.current.has(payload.id) ||
        processedIncomingIdsRef.current.has(payload.id)
      ) {
        return;
      }
      inFlightIncomingIdsRef.current.add(payload.id);

      const markProcessed = (id: string) => {
        if (processedIncomingIdsRef.current.size > 2000) {
          const oldest = processedIncomingIdsRef.current.values().next().value;
          if (oldest) processedIncomingIdsRef.current.delete(oldest);
        }
        processedIncomingIdsRef.current.add(id);
      };

      try {
        const existingMessages = await getAllMessages();

        // Handle reaction toggle event from peer
        if (payload.reactionEvent) {
          markProcessed(payload.id);
          const target = existingMessages.find(
            (m) => m.id === payload.reactionEvent!.targetMessageId
          );
          if (target && !target.deletedForEveryone) {
            const sender = payload.senderCode.toUpperCase();
            const emoji = payload.reactionEvent.emoji;
            const nextReactions: Record<string, string[]> = {
              ...(target.reactions ?? {}),
            };
            const list = new Set(nextReactions[emoji] ?? []);
            if (list.has(sender)) {
              list.delete(sender);
            } else {
              list.add(sender);
            }
            if (list.size === 0) {
              delete nextReactions[emoji];
            } else {
              nextReactions[emoji] = Array.from(list);
            }
            await saveMessage({ ...target, reactions: nextReactions });
            await reloadStore();
            scheduleCloudBackup();
          }
          return;
        }

        // Handle poll vote event from peer
        if (payload.pollVoteEvent) {
          markProcessed(payload.id);
          const target = existingMessages.find(
            (m) => m.id === payload.pollVoteEvent!.targetMessageId
          );
          if (target?.poll && !target.deletedForEveryone) {
            const sender = payload.senderCode.toUpperCase();
            const optId = payload.pollVoteEvent.optionId;
            const allowMultiple = Boolean(target.poll.allowMultiple);
            const nextPoll: PollData = {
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
            await saveMessage({ ...target, poll: nextPoll });
            await reloadStore();
            scheduleCloudBackup();
          }
          return;
        }

        // Handle message edit event from peer
        if (payload.editEvent) {
          markProcessed(payload.id);
          const target = existingMessages.find(
            (m) => m.id === payload.editEvent!.targetMessageId
          );
          if (
            target &&
            target.senderCode.toUpperCase() === payload.senderCode.toUpperCase() &&
            !target.deletedForEveryone
          ) {
            let nextText = payload.editEvent.newText;
            let nextLockedCipher: ChatMessage['lockedCipher'] = target.lockedCipher;
            if (
              payload.editEvent.encrypted &&
              payload.editEvent.ciphertext &&
              payload.editEvent.iv &&
              payload.editEvent.salt
            ) {
              const existingContacts = await getAllContacts();
              const contactMatch = existingContacts.find(
                (c) => c.id === target.contactId
              );
              if (contactMatch?.passphrase) {
                try {
                  nextText = await decryptText(
                    payload.editEvent.ciphertext,
                    payload.editEvent.iv,
                    payload.editEvent.salt,
                    contactMatch.passphrase
                  );
                  nextLockedCipher = undefined;
                } catch {
                  nextText = '';
                  nextLockedCipher = {
                    ciphertext: payload.editEvent.ciphertext,
                    iv: payload.editEvent.iv,
                    salt: payload.editEvent.salt,
                  };
                }
              } else {
                nextText = '';
                nextLockedCipher = {
                  ciphertext: payload.editEvent.ciphertext,
                  iv: payload.editEvent.iv,
                  salt: payload.editEvent.salt,
                };
              }
            }
            await saveMessage({
              ...target,
              text: nextText,
              editedAt: payload.editEvent.editedAt,
              lockedCipher: nextLockedCipher,
            });
            await reloadStore();
            scheduleCloudBackup();
          }
          return;
        }

        // Handle delete-for-everyone event from peer
        if (payload.deleteEvent) {
          markProcessed(payload.id);
          const target = existingMessages.find(
            (m) => m.id === payload.deleteEvent!.targetMessageId
          );
          if (
            target &&
            target.senderCode.toUpperCase() === payload.senderCode.toUpperCase()
          ) {
            await saveMessage({
              ...target,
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
              deletedOriginalText:
                target.deletedOriginalText ??
                (!target.deletedForEveryone && target.text
                  ? target.text
                  : undefined),
              deletedOriginalPoll:
                target.deletedOriginalPoll ??
                (!target.deletedForEveryone ? target.poll : undefined),
              deletedOriginalAttachmentType:
                target.deletedOriginalAttachmentType ??
                (!target.deletedForEveryone ? target.attachmentType : undefined),
              deletedOriginalAttachmentData:
                target.deletedOriginalAttachmentData ??
                (!target.deletedForEveryone ? target.attachmentData : undefined),
              deletedOriginalAttachmentName:
                target.deletedOriginalAttachmentName ??
                (!target.deletedForEveryone ? target.attachmentName : undefined),
              deletedOriginalAttachmentMime:
                target.deletedOriginalAttachmentMime ??
                (!target.deletedForEveryone ? target.attachmentMime : undefined),
              deletedOriginalAttachmentSize:
                target.deletedOriginalAttachmentSize ??
                (!target.deletedForEveryone ? target.attachmentSize : undefined),
              deletedOriginalLockedCipher:
                target.deletedOriginalLockedCipher ??
                (!target.deletedForEveryone ? target.lockedCipher : undefined),
            });
            const existingContacts = await getAllContacts();
            const targetContact = existingContacts.find(
              (c) => c.id === target.contactId
            );
            if (targetContact?.pinnedMessageId === target.id) {
              await saveContact({ ...targetContact, pinnedMessageId: undefined });
            }
            await reloadStore();
            scheduleCloudBackup();
          }
          return;
        }

        // Handle pin toggle event from peer
        if (payload.pinEvent) {
          markProcessed(payload.id);
          const existingContacts = await getAllContacts();
          const isGroupPin = Boolean(
            payload.groupCode || payload.recipientCode.toUpperCase().startsWith('GRP-')
          );
          const matchCode = isGroupPin
            ? (payload.groupCode || payload.recipientCode).toUpperCase()
            : payload.senderCode.toUpperCase();
          const targetContact = existingContacts.find(
            (c) => c.code.toUpperCase() === matchCode
          );
          if (targetContact) {
            const nextPinnedId = payload.pinEvent.targetMessageId ?? undefined;
            await saveContact({ ...targetContact, pinnedMessageId: nextPinnedId });
            await reloadStore();
            scheduleCloudBackup();
          }
          return;
        }

        if (existingMessages.some((m) => m.id === payload.id)) {
          markProcessed(payload.id);
          return;
        }

        const existingContacts = await getAllContacts();
        const isGroupPayload = Boolean(
          payload.groupCode || payload.recipientCode.toUpperCase().startsWith('GRP-')
        );
        let contact: Contact | undefined;

        if (isGroupPayload) {
          const gCode = (payload.groupCode || payload.recipientCode).toUpperCase();
          contact = existingContacts.find(
            (c) =>
              c.code.toUpperCase() === gCode ||
              c.id === `group-${gCode.toLowerCase()}`
          );
          if (!contact) {
            contact = {
              id: `group-${gCode.toLowerCase()}`,
              code: gCode,
              name: payload.groupName || gCode,
              isGroup: true,
              groupCode: gCode,
              members:
                payload.groupMembers ?? [
                  {
                    code: payload.senderCode.toUpperCase(),
                    name: payload.senderName || payload.senderCode,
                    isPremium: Boolean(payload.senderPremium),
                  },
                  {
                    code: currentProfile.code.toUpperCase(),
                    name: currentProfile.name,
                    isPremium: Boolean(currentProfile.isPremium),
                  },
                ],
              lastMessageAt: payload.createdAt,
              unreadCount: 0,
            };
          } else {
            contact = {
              ...contact,
              isGroup: true,
              groupCode: gCode,
              name: payload.groupName || contact.name,
              members: payload.groupMembers?.length
                ? payload.groupMembers
                : contact.members,
            };
          }
        } else {
          contact = existingContacts.find(
            (c) => c.code.toUpperCase() === payload.senderCode.toUpperCase()
          );

          if (!contact) {
            const uniqueName = makeUniqueContactName(
              payload.senderName || payload.senderCode,
              payload.senderCode,
              existingContacts,
              currentProfile.name
            );
            contact = {
              id: `contact-${payload.senderCode.toLowerCase()}`,
              code: payload.senderCode.toUpperCase(),
              name: uniqueName,
              lastMessageAt: payload.createdAt,
              unreadCount: 0,
              isPremium: Boolean(payload.senderPremium),
            };
          } else if (payload.senderPremium && !contact.isPremium) {
            contact = { ...contact, isPremium: true };
          }
        }

        let decryptedText = payload.text ?? '';
        let attachmentType = payload.attachmentType;
        let attachmentData = payload.attachmentData;
        let attachmentName = payload.attachmentName;
        let attachmentMime = payload.attachmentMime;
        let attachmentSize = payload.attachmentSize;
        let replyTo = payload.replyTo;
        let isSecret = payload.isSecret;
        let forwarded = payload.forwarded;
        let selfDestructSec = payload.selfDestructSec;
        let voiceEffect = payload.voiceEffect;
        let poll = payload.poll;
        let lockedCipher: ChatMessage['lockedCipher'] = undefined;

        if (payload.encrypted && payload.ciphertext && payload.iv && payload.salt) {
          if (contact.passphrase) {
            try {
              const plain = await decryptText(
                payload.ciphertext,
                payload.iv,
                payload.salt,
                contact.passphrase
              );
              const parsed = parseDecryptedContent(plain);
              decryptedText = parsed.text;
              if (parsed.attachmentData) {
                attachmentType = parsed.attachmentType;
                attachmentData = parsed.attachmentData;
                attachmentName = parsed.attachmentName;
                attachmentMime = parsed.attachmentMime;
                attachmentSize = parsed.attachmentSize;
              }
              if (parsed.replyTo) replyTo = parsed.replyTo;
              if (parsed.isSecret !== undefined) isSecret = parsed.isSecret;
              if (parsed.forwarded !== undefined) forwarded = parsed.forwarded;
              if (parsed.selfDestructSec !== undefined) {
                selfDestructSec = parsed.selfDestructSec;
              }
              if (parsed.voiceEffect) voiceEffect = parsed.voiceEffect;
              if (parsed.poll) poll = parsed.poll;
            } catch {
              decryptedText = '';
              attachmentType = undefined;
              attachmentData = undefined;
              poll = undefined;
              lockedCipher = {
                ciphertext: payload.ciphertext,
                iv: payload.iv,
                salt: payload.salt,
              };
            }
          } else {
            decryptedText = '';
            attachmentType = undefined;
            attachmentData = undefined;
            poll = undefined;
            lockedCipher = {
              ciphertext: payload.ciphertext,
              iv: payload.iv,
              salt: payload.salt,
            };
          }
        }

        if (attachmentData && !isSafeAttachmentDataUrl(attachmentData)) {
          attachmentType = undefined;
          attachmentData = undefined;
          attachmentName = undefined;
          attachmentMime = undefined;
          attachmentSize = undefined;
        }

        const resolvedSenderName = isGroupPayload
          ? contact.members?.find(
              (m) => m.code.toUpperCase() === payload.senderCode.toUpperCase()
            )?.name ||
            payload.senderName ||
            payload.senderCode
          : contact.name;

        const newMessage: ChatMessage = {
          id: payload.id,
          contactId: contact.id,
          direction: 'incoming',
          senderCode: payload.senderCode.toUpperCase(),
          senderName: resolvedSenderName,
          senderPremium: Boolean(payload.senderPremium),
          recipientCode: isGroupPayload ? contact.code : currentProfile.code,
          text: decryptedText,
          createdAt: payload.createdAt,
          transport,
          status,
          encrypted: payload.encrypted,
          lockedCipher,
          attachmentType,
          attachmentData,
          attachmentName,
          attachmentMime,
          attachmentSize,
          replyTo,
          isSecret,
          forwarded,
          selfDestructSec,
          expiresAt:
            selfDestructSec && !isSecret && !lockedCipher
              ? Date.now() + selfDestructSec * 1000
              : undefined,
          voiceEffect,
          poll,
        };

        const curSelectedId = selectedContactIdRef.current;
        const curTab = activeTabRef.current;
        const isCurrentlyViewing =
          curSelectedId === contact.id && curTab === 'chats';

        const updatedContact: Contact = {
          ...contact,
          lastMessageAt: Math.max(contact.lastMessageAt, payload.createdAt),
          unreadCount:
            isCurrentlyViewing || transport === 'qr'
              ? 0
              : (contact.unreadCount ?? 0) + 1,
        };

        await saveContact(updatedContact);
        await saveMessage(newMessage);
        markProcessed(payload.id);
        await reloadStore();
        scheduleCloudBackup();

        if (transport === 'qr' || !curSelectedId) {
          setSelectedContactId(updatedContact.id);
          setActiveTab('chats');
          setMobileView('thread');
        }

        sendDeliveryAck(payload);

        const notifEnabled = currentProfile.notificationsEnabled ?? true;
        const notifTitle = isGroupPayload
          ? `${updatedContact.name} · ${resolvedSenderName}`
          : updatedContact.name;
        if (notifEnabled) {
          playNotifySound('message');
          void showSystemNotification(
            notifTitle,
            decryptedText ||
              (poll
                ? `📊 Sondage : ${poll.question}`
                : attachmentType === 'audio'
                ? 'Mémo vocal reçu'
                : attachmentType === 'video'
                ? 'Vidéo reçue'
                : attachmentType === 'image'
                ? 'Image reçue'
                : 'Nouveau message reçu'),
            `msg-${payload.id}`
          );
        }
        showNotice(
          isGroupPayload
            ? `${resolvedSenderName} dans ${updatedContact.name}`
            : `Message reçu de ${updatedContact.name}`
        );
      } finally {
        inFlightIncomingIdsRef.current.delete(payload.id);
      }
    },
    [profile, reloadStore, scheduleCloudBackup, sendDeliveryAck, showNotice]
  );

  const ingestIncomingStatus = useCallback(
    async (payload: StatusCapsulePayload, syncStatus: StatusItem['syncStatus']) => {
      if (payload.expiresAt <= Date.now()) return;
      const existing = await getActiveStatuses();
      if (existing.some((s) => s.id === payload.id)) return;

      const item: StatusItem = {
        id: payload.id,
        authorCode: payload.authorCode.toUpperCase(),
        authorName: payload.authorName || payload.authorCode,
        authorPremium: Boolean(payload.authorPremium),
        text: payload.text,
        bgTone: payload.bgTone,
        createdAt: payload.createdAt,
        expiresAt: payload.expiresAt,
        syncStatus,
      };
      await saveStatus(item);
      await reloadStore();
      showNotice(`Statut 24h reçu de ${item.authorName}`);
    },
    [reloadStore, showNotice]
  );

  useEffect(() => {
    ingestIncomingPayloadRef.current = ingestIncomingPayload;
  }, [ingestIncomingPayload]);

  useEffect(() => {
    ingestIncomingStatusRef.current = ingestIncomingStatus;
  }, [ingestIncomingStatus]);

  useEffect(() => {
    handleIncomingAckRef.current = handleIncomingAck;
  }, [handleIncomingAck]);

  // Stop call ringtone helper
  const stopRingtone = useCallback(() => {
    stopCallRingtone();
  }, []);

  const cleanupCallMedia = useCallback(() => {
    stopRingtone();
    if (callRingTimeoutRef.current !== null) {
      window.clearTimeout(callRingTimeoutRef.current);
      callRingTimeoutRef.current = null;
    }
    if (callDisconnectTimerRef.current !== null) {
      window.clearTimeout(callDisconnectTimerRef.current);
      callDisconnectTimerRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (callPcRef.current) {
      try {
        callPcRef.current.close();
      } catch {
        // ignore close error
      }
      callPcRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setMicMuted(false);
    setCameraOff(false);
  }, [stopRingtone]);

  const sendCallSignal = useCallback(
    (signal: CallSignalPayload) => {
      if (broadcastRef.current) {
        try {
          broadcastRef.current.postMessage({ __ondesCallSignal: true, signal });
        } catch {
          // ignore
        }
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'call:signal', signal }));
        } catch {
          // ignore
        }
      }
      if (isOnline) {
        fetch('/api/calls/signal', {
          method: 'POST',
          headers: buildApiHeaders(true),
          body: JSON.stringify(signal),
        }).catch(() => {
          // ignore
        });
      }
    },
    [buildApiHeaders, isOnline]
  );

  const createCallPeerConnection = useCallback(
    (callId: string, peerCode: string, mediaKind: CallMediaKind) => {
      if (!profile) return null;
      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        setRemoteStream(stream);
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendCallSignal({
            id: crypto.randomUUID(),
            callId,
            kind: 'ice',
            mediaKind,
            fromCode: profile.code,
            fromName: profile.name,
            fromPremium: Boolean(profile.isPremium),
            toCode: peerCode.toUpperCase(),
            candidate: ev.candidate.toJSON(),
            createdAt: Date.now(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (callRingTimeoutRef.current !== null) {
            window.clearTimeout(callRingTimeoutRef.current);
            callRingTimeoutRef.current = null;
          }
          if (callDisconnectTimerRef.current !== null) {
            window.clearTimeout(callDisconnectTimerRef.current);
            callDisconnectTimerRef.current = null;
          }
          stopRingtone();
          if (
            activeCallMetaRef.current &&
            activeCallMetaRef.current.callId === callId &&
            !activeCallMetaRef.current.connectedAt
          ) {
            activeCallMetaRef.current.connectedAt = Date.now();
          }
          setActiveCall((prev) =>
            prev && prev.callId === callId
              ? { ...prev, status: 'connected' }
              : prev
          );
        } else if (pc.connectionState === 'disconnected') {
          if (typeof pc.restartIce === 'function') {
            try {
              pc.restartIce();
            } catch {
              // ignore restart error
            }
          }
          if (callDisconnectTimerRef.current === null) {
            callDisconnectTimerRef.current = window.setTimeout(() => {
              callDisconnectTimerRef.current = null;
              const cur = activeCallRef.current;
              if (
                cur &&
                cur.callId === callId &&
                pc.connectionState !== 'connected'
              ) {
                const wasConnected = Boolean(
                  cur.status === 'connected' ||
                    (activeCallMetaRef.current?.callId === callId &&
                      activeCallMetaRef.current.connectedAt)
                );
                finalizeCallMetaOutcome(
                  callId,
                  wasConnected
                    ? cur.direction === 'incoming'
                      ? 'received'
                      : 'outgoing_answered'
                    : cur.direction === 'incoming'
                    ? 'missed'
                    : 'no_answer',
                  { seen: true }
                );
                cleanupCallMedia();
                setActiveCall(null);
                showNotice('Appel terminé (connexion perdue).');
              }
            }, 4500);
          }
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          if (callDisconnectTimerRef.current !== null) {
            window.clearTimeout(callDisconnectTimerRef.current);
            callDisconnectTimerRef.current = null;
          }
          const cur = activeCallRef.current;
          if (cur && cur.callId === callId) {
            const wasConnected = Boolean(
              cur.status === 'connected' ||
                (activeCallMetaRef.current?.callId === callId &&
                  activeCallMetaRef.current.connectedAt)
            );
            finalizeCallMetaOutcome(
              callId,
              wasConnected
                ? cur.direction === 'incoming'
                  ? 'received'
                  : 'outgoing_answered'
                : cur.direction === 'incoming'
                ? 'missed'
                : 'no_answer',
              { seen: true }
            );
            cleanupCallMedia();
            setActiveCall(null);
            showNotice('Appel terminé.');
          }
        }
      };

      callPcRef.current = pc;
      return pc;
    },
    [
      cleanupCallMedia,
      finalizeCallMetaOutcome,
      profile,
      sendCallSignal,
      showNotice,
      stopRingtone,
    ]
  );

  const cleanupGroupCallMedia = useCallback(() => {
    stopRingtone();
    for (const timer of groupDisconnectTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    groupDisconnectTimersRef.current.clear();
    if (groupLocalStreamRef.current) {
      for (const track of groupLocalStreamRef.current.getTracks()) {
        track.stop();
      }
      groupLocalStreamRef.current = null;
    }
    for (const pc of groupPcsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore close error
      }
    }
    groupPcsRef.current.clear();
    groupPendingIceRef.current.clear();
    setGroupLocalStream(null);
    setGroupRemoteStreams({});
    setGroupMicMuted(false);
    setGroupCameraOff(false);
  }, [stopRingtone]);

  const createGroupPeerConnection = useCallback(
    (
      callId: string,
      groupCode: string,
      groupName: string,
      peerCode: string,
      mediaKind: CallMediaKind
    ) => {
      if (!profile) return null;
      const upperPeer = peerCode.trim().toUpperCase();
      const existing = groupPcsRef.current.get(upperPeer);
      if (existing) return existing;

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });

      const local = groupLocalStreamRef.current;
      if (local) {
        for (const track of local.getTracks()) {
          pc.addTrack(track, local);
        }
      }

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        setGroupRemoteStreams((prev) => ({ ...prev, [upperPeer]: stream }));
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendCallSignal({
            id: crypto.randomUUID(),
            callId,
            kind: 'ice',
            mediaKind,
            fromCode: profile.code,
            fromName: profile.name,
            fromPremium: Boolean(isPremiumCertified),
            toCode: upperPeer,
            groupCode,
            groupName,
            candidate: ev.candidate.toJSON(),
            createdAt: Date.now(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          const timer = groupDisconnectTimersRef.current.get(upperPeer);
          if (timer !== undefined) {
            window.clearTimeout(timer);
            groupDisconnectTimersRef.current.delete(upperPeer);
          }
          stopRingtone();
          setActiveGroupCall((prev) =>
            prev && prev.callId === callId
              ? { ...prev, status: 'connected' }
              : prev
          );
        } else if (pc.connectionState === 'disconnected') {
          if (typeof pc.restartIce === 'function') {
            try {
              pc.restartIce();
            } catch {
              // ignore restart error
            }
          }
          if (!groupDisconnectTimersRef.current.has(upperPeer)) {
            const t = window.setTimeout(() => {
              groupDisconnectTimersRef.current.delete(upperPeer);
              if (pc.connectionState !== 'connected') {
                groupPcsRef.current.delete(upperPeer);
                setGroupRemoteStreams((prev) => {
                  if (!prev[upperPeer]) return prev;
                  const copy = { ...prev };
                  delete copy[upperPeer];
                  return copy;
                });
              }
            }, 5000);
            groupDisconnectTimersRef.current.set(upperPeer, t);
          }
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          const timer = groupDisconnectTimersRef.current.get(upperPeer);
          if (timer !== undefined) {
            window.clearTimeout(timer);
            groupDisconnectTimersRef.current.delete(upperPeer);
          }
          groupPcsRef.current.delete(upperPeer);
          setGroupRemoteStreams((prev) => {
            if (!prev[upperPeer]) return prev;
            const copy = { ...prev };
            delete copy[upperPeer];
            return copy;
          });
        }
      };

      groupPcsRef.current.set(upperPeer, pc);
      return pc;
    },
    [isPremiumCertified, profile, sendCallSignal, stopRingtone]
  );

  const connectToGroupPeer = useCallback(
    async (
      callId: string,
      groupCode: string,
      groupName: string,
      peerCode: string,
      mediaKind: CallMediaKind
    ) => {
      if (!profile) return;
      const upperPeer = peerCode.trim().toUpperCase();
      if (!upperPeer || upperPeer === profile.code.toUpperCase()) return;
      const pc = createGroupPeerConnection(
        callId,
        groupCode,
        groupName,
        upperPeer,
        mediaKind
      );
      if (!pc) return;
      // Deterministic offerer rule to prevent WebRTC glare between peers
      if (profile.code.toUpperCase() > upperPeer && pc.signalingState === 'stable') {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendCallSignal({
            id: crypto.randomUUID(),
            callId,
            kind: 'offer',
            mediaKind,
            fromCode: profile.code,
            fromName: profile.name,
            fromPremium: Boolean(isPremiumCertified),
            toCode: upperPeer,
            groupCode,
            groupName,
            sdp: offer.sdp,
            createdAt: Date.now(),
          });
        } catch {
          // ignore offer race
        }
      }
    },
    [createGroupPeerConnection, isPremiumCertified, profile, sendCallSignal]
  );

  const handleIncomingCallSignal = useCallback(
    async (sig: CallSignalPayload) => {
      if (!profile) return;
      if (sig.toCode.toUpperCase() !== profile.code.toUpperCase()) return;
      if (sig.fromCode.toUpperCase() === profile.code.toUpperCase()) return;
      if (processedCallSignalIdsRef.current.has(sig.id)) return;
      processedCallSignalIdsRef.current.add(sig.id);

      const cur = activeCallRef.current;
      const curGroup = activeGroupCallRef.current;

      // Routage dédié aux appels de groupe
      if (sig.groupCode) {
        const gCode = sig.groupCode.toUpperCase();
        const gName = sig.groupName || 'Groupe Ondes';
        const fromUpper = sig.fromCode.toUpperCase();

        if (sig.kind === 'invite') {
          if (cur || (curGroup && curGroup.callId !== sig.callId)) {
            sendCallSignal({
              id: crypto.randomUUID(),
              callId: sig.callId,
              kind: 'reject',
              mediaKind: sig.mediaKind,
              fromCode: profile.code,
              fromName: profile.name,
              fromPremium: Boolean(isPremiumCertified),
              toCode: fromUpper,
              groupCode: gCode,
              groupName: gName,
              createdAt: Date.now(),
            });
            return;
          }
          if (!curGroup) {
            const matchedGroup = contacts.find(
              (c) => c.code.toUpperCase() === gCode
            );
            const initialParticipants: GroupMember[] = matchedGroup?.members
              ?.length
              ? matchedGroup.members
              : [
                  {
                    code: fromUpper,
                    name: sig.fromName || fromUpper,
                    isPremium: Boolean(sig.fromPremium),
                  },
                  {
                    code: profile.code.toUpperCase(),
                    name: profile.name,
                    isPremium: Boolean(isPremiumCertified),
                  },
                ];
            const session: ActiveGroupCallSession = {
              callId: sig.callId,
              groupCode: gCode,
              groupName: matchedGroup?.name || gName,
              hostCode: fromUpper,
              hostName: sig.fromName || fromUpper,
              hostPremium: Boolean(sig.fromPremium),
              mediaKind: sig.mediaKind,
              direction: 'incoming',
              status: 'ringing',
              participants: initialParticipants,
            };
            setActiveGroupCall(session);
            startCallRingtone('incoming');
            if (profile.notificationsEnabled ?? true) {
              void showSystemNotification(
                session.groupName,
                sig.mediaKind === 'video'
                  ? `Appel vidéo groupé de ${session.hostName}…`
                  : `Appel vocal groupé de ${session.hostName}…`,
                `gcall-${sig.callId}`
              );
            }
          }
          return;
        }

        if (!curGroup || curGroup.callId !== sig.callId) return;

        if (sig.kind === 'group_join') {
          stopRingtone();
          setActiveGroupCall((prev) => {
            if (!prev || prev.callId !== sig.callId) return prev;
            const exists = prev.participants.some(
              (p) => p.code.toUpperCase() === fromUpper
            );
            const nextParticipants = exists
              ? prev.participants
              : [
                  ...prev.participants,
                  {
                    code: fromUpper,
                    name: sig.fromName || fromUpper,
                    isPremium: Boolean(sig.fromPremium),
                  },
                ];
            return {
              ...prev,
              status: prev.status === 'ringing' ? 'connecting' : prev.status,
              participants: nextParticipants,
            };
          });
          if (groupLocalStreamRef.current) {
            void connectToGroupPeer(
              sig.callId,
              gCode,
              gName,
              fromUpper,
              curGroup.mediaKind
            );
          }
          return;
        }

        if (sig.kind === 'group_leave') {
          const pc = groupPcsRef.current.get(fromUpper);
          if (pc) {
            try {
              pc.close();
            } catch {
              // ignore
            }
            groupPcsRef.current.delete(fromUpper);
          }
          groupPendingIceRef.current.delete(fromUpper);
          setGroupRemoteStreams((prev) => {
            if (!prev[fromUpper]) return prev;
            const copy = { ...prev };
            delete copy[fromUpper];
            return copy;
          });
          setActiveGroupCall((prev) =>
            prev && prev.callId === sig.callId
              ? {
                  ...prev,
                  participants: prev.participants.filter(
                    (p) => p.code.toUpperCase() !== fromUpper
                  ),
                }
              : prev
          );
          showNotice(`${sig.fromName || fromUpper} a quitté l’appel.`);
          return;
        }

        if (sig.kind === 'offer' && sig.sdp) {
          const pc = createGroupPeerConnection(
            sig.callId,
            gCode,
            gName,
            fromUpper,
            curGroup.mediaKind
          );
          if (!pc) return;
          try {
            await pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
            const queued = groupPendingIceRef.current.get(fromUpper) ?? [];
            for (const ice of queued) {
              await pc.addIceCandidate(ice).catch(() => {});
            }
            groupPendingIceRef.current.delete(fromUpper);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendCallSignal({
              id: crypto.randomUUID(),
              callId: sig.callId,
              kind: 'answer',
              mediaKind: curGroup.mediaKind,
              fromCode: profile.code,
              fromName: profile.name,
              fromPremium: Boolean(isPremiumCertified),
              toCode: fromUpper,
              groupCode: gCode,
              groupName: gName,
              sdp: answer.sdp,
              createdAt: Date.now(),
            });
            stopRingtone();
            setActiveGroupCall((prev) =>
              prev && prev.callId === sig.callId
                ? { ...prev, status: 'connected' }
                : prev
            );
          } catch {
            // ignore peer answer error
          }
          return;
        }

        if (sig.kind === 'answer' && sig.sdp) {
          const pc = groupPcsRef.current.get(fromUpper);
          if (!pc) return;
          try {
            await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
            const queued = groupPendingIceRef.current.get(fromUpper) ?? [];
            for (const ice of queued) {
              await pc.addIceCandidate(ice).catch(() => {});
            }
            groupPendingIceRef.current.delete(fromUpper);
            stopRingtone();
            setActiveGroupCall((prev) =>
              prev && prev.callId === sig.callId
                ? { ...prev, status: 'connected' }
                : prev
            );
          } catch {
            // ignore
          }
          return;
        }

        if (sig.kind === 'ice' && sig.candidate) {
          const pc = groupPcsRef.current.get(fromUpper);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(sig.candidate).catch(() => {});
          } else {
            const list = groupPendingIceRef.current.get(fromUpper) ?? [];
            list.push(sig.candidate);
            groupPendingIceRef.current.set(fromUpper, list);
          }
          return;
        }

        if (sig.kind === 'reject') {
          showNotice(`${sig.fromName || fromUpper} n’est pas disponible.`);
        }
        return;
      }

      if (sig.kind === 'invite') {
        const ageMs =
          Date.now() - (sig.serverReceivedAt ?? sig.createdAt ?? Date.now());
        if (ageMs > 65_000) {
          return;
        }
        if (curGroup || (cur && cur.callId !== sig.callId)) {
          sendCallSignal({
            id: crypto.randomUUID(),
            callId: sig.callId,
            kind: 'reject',
            mediaKind: sig.mediaKind,
            fromCode: profile.code,
            fromName: profile.name,
            fromPremium: Boolean(profile.isPremium),
            toCode: sig.fromCode,
            reason: 'rejected',
            createdAt: Date.now(),
          });
          return;
        }
        if (!cur) {
          if (callEndCloseTimerRef.current !== null) {
            window.clearTimeout(callEndCloseTimerRef.current);
            callEndCloseTimerRef.current = null;
          }
          const matched = contacts.find(
            (c) => c.code.toUpperCase() === sig.fromCode.toUpperCase()
          );
          const session: ActiveCallSession = {
            callId: sig.callId,
            peerCode: sig.fromCode.toUpperCase(),
            peerName: matched?.name || sig.fromName || sig.fromCode,
            peerPremium: Boolean(sig.fromPremium || matched?.isPremium),
            mediaKind: sig.mediaKind,
            direction: 'incoming',
            status: 'ringing',
          };
          activeCallMetaRef.current = {
            callId: sig.callId,
            peerCode: session.peerCode,
            peerName: session.peerName,
            peerPremium: session.peerPremium,
            mediaKind: sig.mediaKind,
            direction: 'incoming',
            startedAt: sig.serverReceivedAt ?? sig.createdAt ?? Date.now(),
          };
          setActiveCall(session);
          startCallRingtone('incoming');

          if (callRingTimeoutRef.current !== null) {
            window.clearTimeout(callRingTimeoutRef.current);
          }
          callRingTimeoutRef.current = window.setTimeout(() => {
            callRingTimeoutRef.current = null;
            const latest = activeCallRef.current;
            if (
              latest &&
              latest.callId === sig.callId &&
              latest.status === 'ringing'
            ) {
              finalizeCallMetaOutcome(sig.callId, 'missed');
              cleanupCallMedia();
              setActiveCall(null);
              showNotice(`Appel manqué de ${session.peerName}.`);
            }
          }, INCOMING_RING_TIMEOUT_MS);

          if (profile.notificationsEnabled ?? true) {
            void showSystemNotification(
              session.peerName,
              sig.mediaKind === 'video'
                ? 'Appel vidéo entrant sur Ondes…'
                : 'Appel vocal entrant sur Ondes…',
              `call-${sig.callId}`
            );
          }
        }
        return;
      }

      if (!cur || cur.callId !== sig.callId) return;

      if (sig.kind === 'accept' && cur.direction === 'outgoing') {
        stopRingtone();
        if (callRingTimeoutRef.current !== null) {
          window.clearTimeout(callRingTimeoutRef.current);
          callRingTimeoutRef.current = null;
        }
        if (
          activeCallMetaRef.current &&
          activeCallMetaRef.current.callId === sig.callId &&
          !activeCallMetaRef.current.connectedAt
        ) {
          activeCallMetaRef.current.connectedAt = Date.now();
        }
        setActiveCall((prev) =>
          prev && prev.callId === sig.callId
            ? { ...prev, status: 'connecting' }
            : prev
        );
        const pc = callPcRef.current;
        if (pc) {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendCallSignal({
              id: crypto.randomUUID(),
              callId: sig.callId,
              kind: 'offer',
              mediaKind: cur.mediaKind,
              fromCode: profile.code,
              fromName: profile.name,
              fromPremium: Boolean(profile.isPremium),
              toCode: cur.peerCode,
              sdp: offer.sdp,
              createdAt: Date.now(),
            });
          } catch {
            finalizeCallMetaOutcome(sig.callId, 'no_answer', { seen: true });
            cleanupCallMedia();
            setActiveCall(null);
            showNotice("Impossible d'établir la connexion audio/vidéo.");
          }
        }
        return;
      }

      if (sig.kind === 'offer' && sig.sdp) {
        const pc =
          callPcRef.current ??
          createCallPeerConnection(sig.callId, cur.peerCode, cur.mediaKind);
        if (!pc) return;
        try {
          await pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
          for (const ice of pendingIceRef.current) {
            await pc.addIceCandidate(ice).catch(() => {
              // ignore bad ICE
            });
          }
          pendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendCallSignal({
            id: crypto.randomUUID(),
            callId: sig.callId,
            kind: 'answer',
            mediaKind: cur.mediaKind,
            fromCode: profile.code,
            fromName: profile.name,
            fromPremium: Boolean(profile.isPremium),
            toCode: cur.peerCode,
            sdp: answer.sdp,
            createdAt: Date.now(),
          });
          if (
            activeCallMetaRef.current &&
            activeCallMetaRef.current.callId === sig.callId &&
            !activeCallMetaRef.current.connectedAt
          ) {
            activeCallMetaRef.current.connectedAt = Date.now();
          }
          setActiveCall((prev) =>
            prev && prev.callId === sig.callId
              ? { ...prev, status: 'connected' }
              : prev
          );
        } catch {
          finalizeCallMetaOutcome(sig.callId, 'missed');
          cleanupCallMedia();
          setActiveCall(null);
          showNotice("Échec lors de la réponse à l'appel.");
        }
        return;
      }

      if (sig.kind === 'answer' && sig.sdp) {
        const pc = callPcRef.current;
        if (!pc) return;
        try {
          await pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
          for (const ice of pendingIceRef.current) {
            await pc.addIceCandidate(ice).catch(() => {
              // ignore bad ICE
            });
          }
          pendingIceRef.current = [];
          stopRingtone();
          if (callRingTimeoutRef.current !== null) {
            window.clearTimeout(callRingTimeoutRef.current);
            callRingTimeoutRef.current = null;
          }
          if (
            activeCallMetaRef.current &&
            activeCallMetaRef.current.callId === sig.callId &&
            !activeCallMetaRef.current.connectedAt
          ) {
            activeCallMetaRef.current.connectedAt = Date.now();
          }
          setActiveCall((prev) =>
            prev && prev.callId === sig.callId
              ? { ...prev, status: 'connected' }
              : prev
          );
        } catch {
          // ignore
        }
        return;
      }

      if (sig.kind === 'ice' && sig.candidate) {
        const pc = callPcRef.current;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(sig.candidate).catch(() => {
            // ignore
          });
        } else {
          pendingIceRef.current.push(sig.candidate);
        }
        return;
      }

      if (sig.kind === 'reject') {
        finalizeCallMetaOutcome(cur.callId, 'rejected', { seen: true });
        cleanupCallMedia();
        setActiveCall(null);
        showNotice('Appel refusé.');
        return;
      }

      if (sig.kind === 'hangup') {
        const wasConnected = Boolean(
          cur.status === 'connected' ||
            (activeCallMetaRef.current?.callId === cur.callId &&
              activeCallMetaRef.current.connectedAt)
        );
        if (wasConnected) {
          finalizeCallMetaOutcome(
            cur.callId,
            cur.direction === 'incoming' ? 'received' : 'outgoing_answered',
            { durationSec: sig.durationSec, seen: true }
          );
          cleanupCallMedia();
          setActiveCall(null);
          showNotice('Appel terminé.');
        } else if (cur.direction === 'incoming') {
          finalizeCallMetaOutcome(cur.callId, 'missed');
          cleanupCallMedia();
          setActiveCall(null);
          showNotice(`Appel manqué de ${cur.peerName}.`);
        } else {
          finalizeCallMetaOutcome(cur.callId, 'no_answer', { seen: true });
          cleanupCallMedia();
          setActiveCall(null);
          showNotice(
            sig.reason === 'no_answer' ? 'Appel sans réponse.' : 'Appel terminé.'
          );
        }
      }
    },
    [
      cleanupCallMedia,
      connectToGroupPeer,
      contacts,
      createCallPeerConnection,
      createGroupPeerConnection,
      finalizeCallMetaOutcome,
      isPremiumCertified,
      profile,
      sendCallSignal,
      showNotice,
      stopRingtone,
    ]
  );

  useEffect(() => {
    handleIncomingCallSignalRef.current = handleIncomingCallSignal;
  }, [handleIncomingCallSignal]);

  // Local multi-tab BroadcastChannel (works offline across tabs/apps on same device)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !profile?.code) return;
    const ch = new BroadcastChannel('ondes-local-channel');
    broadcastRef.current = ch;

    ch.onmessage = (ev) => {
      const currentProfile = profileRef.current;
      if (!currentProfile) return;
      const raw = ev.data as Record<string, unknown> | undefined;
      if (!raw) return;

      if (raw.__ondesAck === true && raw.ack) {
        void handleIncomingAckRef.current(raw.ack as DeliveryReceiptEvent);
        return;
      }

      if (raw.__ondesCallSignal === true && raw.signal) {
        void handleIncomingCallSignalRef.current(raw.signal as CallSignalPayload);
        return;
      }

      if (
        raw.__ondesStatusLike === true &&
        typeof raw.statusId === 'string' &&
        Array.isArray(raw.likes)
      ) {
        const stId = raw.statusId;
        const nextLikes = raw.likes.filter((c): c is string => typeof c === 'string');
        void getActiveStatuses().then(async (active) => {
          const target = active.find((s) => s.id === stId);
          if (target) {
            await saveStatus({ ...target, likes: nextLikes });
            await reloadStoreRef.current();
          }
        });
        return;
      }

      if (raw.__ondesStatusDelete === true && typeof raw.statusId === 'string') {
        void deleteStatus(raw.statusId).then(() => reloadStoreRef.current());
        return;
      }

      const data = raw as unknown as
        | MessageCapsulePayload
        | StatusCapsulePayload;
      const isDirectToMe =
        data.kind === 'msg' &&
        data.recipientCode.toUpperCase() === currentProfile.code.toUpperCase();
      const isGroupForMe =
        data.kind === 'msg' &&
        Boolean(
          data.groupCode || data.recipientCode.toUpperCase().startsWith('GRP-')
        ) &&
        Boolean(
          data.groupMembers?.some(
            (m) => m.code.toUpperCase() === currentProfile.code.toUpperCase()
          )
        );
      if (isDirectToMe || isGroupForMe) {
        void ingestIncomingPayloadRef.current(data, 'local', 'delivered_p2p');
      } else if (data.kind === 'status') {
        void ingestIncomingStatusRef.current(data, 'synced');
      }
    };

    return () => {
      ch.close();
      broadcastRef.current = null;
    };
  }, [profile?.code]);

  // WebSocket temps réel pour messages, groupes, accusés de réception et appels audio/vidéo
  useEffect(() => {
    if (!isOnline || !profile?.code) return;
    const myCode = profile.code;
    const mySyncKey = profile.syncKey;
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        try {
          ws.send(
            JSON.stringify({
              type: 'register',
              code: myCode,
              syncKey: mySyncKey,
              token: authToken ?? undefined,
              deviceId: clientDeviceIdRef.current,
            })
          );
        } catch {
          // ignore
        }
        void syncPendingMessagesRef.current(true);
      };

      ws.onmessage = (ev) => {
        const currentProfile = profileRef.current ?? profile;
        try {
          const parsed = JSON.parse(ev.data as string) as {
            type?: string;
            message?: MessageCapsulePayload & {
              text?: string;
              iv?: string;
              salt?: string;
            };
            ack?: DeliveryReceiptEvent;
            signal?: CallSignalPayload;
            group?: {
              groupCode: string;
              name: string;
              createdByCode: string;
              members: GroupMember[];
              createdAt?: number;
              updatedAt?: number;
            };
            isPremium?: boolean;
            badgeVisible?: boolean;
            certificationMethod?: 'passcode' | 'mobile_money' | null;
            premiumExpiresAt?: number | null;
            appTheme?: string;
            request?: UserProfile['premiumRequest'] | null;
            status?: StatusItem;
            statusId?: string;
            authorCode?: string;
            likes?: string[];
            views?: StatusItem['views'];
            likerCode?: string;
            notice?: UrgentAnnouncementNotice;
            invitation?: FriendInvitation;
            contact?: Contact;
            invitationId?: string;
            fromCode?: string;
            fromName?: string;
            groupCode?: string;
            isTyping?: boolean;
            code?: string;
            isOnline?: boolean;
            lastSeenAt?: number;
            calls?: CallLogItem[];
          };
          if (parsed.type === 'relay:message' && parsed.message) {
            const m = parsed.message;
            void ingestIncomingPayloadRef.current(
              {
                v: 1,
                kind: 'msg',
                id: m.id,
                senderCode: m.senderCode,
                senderName: m.senderName,
                senderPremium: m.senderPremium,
                recipientCode: m.recipientCode,
                createdAt: m.createdAt,
                encrypted: m.encrypted,
                text: m.encrypted ? undefined : m.text,
                ciphertext: m.encrypted ? m.text : undefined,
                iv: m.iv,
                salt: m.salt,
                attachmentType: m.attachmentType,
                attachmentData: m.attachmentData,
                attachmentName: m.attachmentName,
                attachmentMime: m.attachmentMime,
                attachmentSize: m.attachmentSize,
                replyTo: m.replyTo,
                isSecret: m.isSecret,
                forwarded: m.forwarded,
                selfDestructSec: m.selfDestructSec,
                voiceEffect: m.voiceEffect,
                reactionEvent: m.reactionEvent,
                pinEvent: m.pinEvent,
                poll: m.poll,
                pollVoteEvent: m.pollVoteEvent,
                editEvent: m.editEvent,
                deleteEvent: m.deleteEvent,
                groupCode: m.groupCode,
                groupName: m.groupName,
                groupMembers: m.groupMembers,
              },
              'local',
              'synced'
            );
          } else if (parsed.type === 'relay:ack' && parsed.ack) {
            void handleIncomingAckRef.current(parsed.ack);
          } else if (parsed.type === 'call:signal' && parsed.signal) {
            void handleIncomingCallSignalRef.current(parsed.signal);
          } else if (typeof parsed.type === 'string' && parsed.type.startsWith('live:')) {
            const liveEv = parsed as unknown as ChannelLiveWsEvent;
            if (
              liveEv.type === 'live:started_alert' &&
              liveEv.channelId &&
              liveEv.channelName
            ) {
              const alertChannelId = liveEv.channelId;
              const alertChannelName = liveEv.channelName;
              const alertTitle = liveEv.title || `Direct — ${alertChannelName}`;
              const alertHost = liveEv.hostName || 'Créateur';
              setLiveAlert({
                channelId: alertChannelId,
                channelName: alertChannelName,
                channelHandle: liveEv.channelHandle || alertChannelId,
                hostName: alertHost,
                title: alertTitle,
                startedAt: liveEv.startedAt || Date.now(),
              });
              playNotifySound('message');
              if (
                typeof document !== 'undefined' &&
                document.hidden &&
                (profileRef.current?.notificationsEnabled ?? true)
              ) {
                void showSystemNotification(
                  `🔴 EN DIRECT : ${alertChannelName}`,
                  `${alertHost} vient de lancer un direct — ${alertTitle}`,
                  `ondes-live-${alertChannelId}`,
                  { requireInteraction: true }
                );
              }
            } else if (
              liveEv.type === 'live:ended' &&
              liveEv.channelId
            ) {
              const endedId = liveEv.channelId;
              setLiveAlert((prev) => (prev && prev.channelId === endedId ? null : prev));
            }
            for (const listener of liveEventListenersRef.current) {
              try {
                listener(liveEv);
              } catch {
                // ignore subscriber error
              }
            }
          } else if (parsed.type === 'call:history' && Array.isArray(parsed.calls)) {
            setCallLogs((prev) => {
              const merged = mergeCallLogLists(prev, parsed.calls as CallLogItem[]);
              persistCallLogsToStorage(currentProfile.code, merged);
              return merged;
            });
          } else if (parsed.type === 'group:updated' && parsed.group) {
            void upsertGroupContactRef
              .current(parsed.group)
              .then(() => reloadStoreRef.current());
          } else if (parsed.type === 'theme:updated' && isAppThemeId(parsed.appTheme)) {
            const nextTheme = parsed.appTheme;
            setProfile((prev) =>
              prev ? { ...prev, appTheme: nextTheme } : prev
            );
            void getOrCreateProfile().then((cur) =>
              saveProfile({ ...cur, appTheme: nextTheme })
            );
          } else if (parsed.type === 'certification:updated') {
            const nextMethod = parsed.certificationMethod ?? undefined;
            const nextActive = Boolean(parsed.isPremium && nextMethod);
            const wasPremium = Boolean(currentProfile.isPremium);
            const nextProfile: UserProfile = {
              ...currentProfile,
              isPremium: nextActive
                ? parsed.badgeVisible ?? true
                : false,
              certificationMethod: nextActive ? nextMethod : undefined,
              premiumExpiresAt: nextActive
                ? parsed.premiumExpiresAt ?? undefined
                : undefined,
              appTheme: nextActive ? currentProfile.appTheme : 'emerald',
              premiumRequest: parsed.request ?? currentProfile.premiumRequest,
            };
            void saveProfile(nextProfile).then(() => {
              setProfile(nextProfile);
              if (!nextActive && firebaseUser && isUserVerifiedForCloud(firebaseUser)) {
                void updateCloudPremiumStatus(firebaseUser, false).catch(
                  () => undefined
                );
              }
              if (nextActive) {
                showNotice(
                  'Ondes Premium activé · Badge certifié affiché à côté de votre nom.'
                );
              } else if (parsed.request?.status === 'rejected') {
                showNotice(
                  'Votre demande Mobile Money a été refusée. Vérifiez la référence dans Premium.'
                );
              } else if (wasPremium) {
                showNotice('La certification de votre compte a été retirée.');
              }
            });
          } else if (parsed.type === 'status:created' && parsed.status) {
            const incomingSt: StatusItem = {
              ...parsed.status,
              authorCode: parsed.status.authorCode.toUpperCase(),
              syncStatus: 'synced',
            };
            if (incomingSt.expiresAt > Date.now()) {
              void saveStatus(incomingSt).then(() => reloadStoreRef.current());
            }
          } else if (
            parsed.type === 'status:deleted' &&
            typeof parsed.statusId === 'string'
          ) {
            void deleteStatus(parsed.statusId).then(() => reloadStoreRef.current());
          } else if (
            parsed.type === 'status:liked' &&
            typeof parsed.statusId === 'string' &&
            Array.isArray(parsed.likes)
          ) {
            const stId = parsed.statusId;
            const nextLikes = parsed.likes;
            const liker = parsed.likerCode;
            void getActiveStatuses().then(async (active) => {
              const target = active.find((s) => s.id === stId);
              if (target) {
                const prevCount = target.likes?.length ?? 0;
                await saveStatus({ ...target, likes: nextLikes });
                await reloadStoreRef.current();
                if (
                  liker &&
                  liker.toUpperCase() !== currentProfile.code.toUpperCase() &&
                  nextLikes.length > prevCount
                ) {
                  showNotice('Nouveau J’aime sur votre statut 24h.');
                }
              }
            });
          } else if (parsed.type === 'account:sync_hint') {
            lastFullAccountSyncRef.current = 0;
            void syncPendingMessagesRef.current(true);
          } else if (
            parsed.type === 'owner:urgent_notice' &&
            parsed.notice &&
            parsed.notice.expiresAt > Date.now()
          ) {
            const incomingNotice = parsed.notice;
            let dismissedId = '';
            try {
              dismissedId =
                localStorage.getItem('ondes_dismissed_urgent_id') || '';
            } catch {
              // ignore storage restriction
            }
            if (dismissedId !== incomingNotice.id) {
              setUrgentNotice(incomingNotice);
              playNotifySound('call');
              void showSystemNotification(
                incomingNotice.title,
                incomingNotice.message,
                `ondes-urgent-${incomingNotice.id}`,
                { requireInteraction: true }
              );
            }
          } else if (parsed.type === 'friend:invite' && parsed.invitation) {
            const inv = parsed.invitation;
            notifyIncomingFriendInvitation(inv, currentProfile);
            void fetchRencontreInvitationsRef.current();
          } else if (parsed.type === 'friend:accepted' && parsed.contact) {
            const added = parsed.contact;
            void mergeSyncedAccountState({
              contacts: [added],
              messages: [],
              statuses: [],
            }).then(() => reloadStoreRef.current());
            void fetchRencontreInvitationsRef.current();
            notifyAcceptedFriendContact(
              added,
              parsed.invitationId,
              currentProfile
            );
          } else if (parsed.type === 'friend:updated') {
            void fetchRencontreInvitationsRef.current();
          } else if (parsed.type === 'chat:typing') {
            const key = (parsed.groupCode || parsed.fromCode || '')
              .trim()
              .toUpperCase();
            if (key && key !== currentProfile.code.toUpperCase()) {
              setTypingPeersByContact((prev) => {
                const next = { ...prev };
                if (parsed.isTyping) {
                  next[key] = { at: Date.now(), fromName: parsed.fromName };
                } else {
                  delete next[key];
                }
                return next;
              });
            }
          } else if (
            parsed.type === 'presence:update' &&
            typeof parsed.code === 'string'
          ) {
            const cleanCode = parsed.code.trim().toUpperCase();
            if (cleanCode) {
              setPeerPresenceByCode((prev) => ({
                ...prev,
                [cleanCode]: {
                  isOnline: Boolean(parsed.isOnline),
                  lastSeenAt:
                    typeof parsed.lastSeenAt === 'number'
                      ? parsed.lastSeenAt
                      : Date.now(),
                },
              }));
            }
          } else if (
            parsed.type === 'status:viewed' &&
            typeof parsed.statusId === 'string' &&
            Array.isArray(parsed.views)
          ) {
            const stId = parsed.statusId;
            const nextViews = parsed.views;
            void getActiveStatuses().then(async (active) => {
              const target = active.find((s) => s.id === stId);
              if (target) {
                await saveStatus({ ...target, views: nextViews });
                await reloadStoreRef.current();
              }
            });
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    return () => {
      closedByCleanup = true;
      setWsConnected(false);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, isOnline, profile?.code, profile?.syncKey]);

  // Fallback HTTP intelligent : rapide si WebSocket coupé, allégé si WebSocket temps réel actif
  useEffect(() => {
    if (!isOnline || !profile?.code) return;
    if (wsConnected && !isTabVisible) return;
    const myCode = profile.code;
    const mySyncKey = profile.syncKey;
    const pollAckAndCalls = async () => {
      try {
        const [ackRes, callRes] = await Promise.all([
          fetch(
            `/api/relay/acks?code=${encodeURIComponent(myCode)}&since=${
              lastAckSyncRef.current
            }`,
            { headers: buildApiHeaders(false, mySyncKey) }
          ),
          fetch(
            `/api/calls/poll?code=${encodeURIComponent(myCode)}&since=${
              lastCallPollRef.current
            }`,
            { headers: buildApiHeaders(false, mySyncKey) }
          ),
        ]);
        if (ackRes.ok) {
          const data = (await ackRes.json()) as {
            acks: DeliveryReceiptEvent[];
            serverTime: number;
          };
          for (const a of data.acks ?? []) {
            await handleIncomingAckRef.current(a);
          }
          if (data.serverTime) {
            lastAckSyncRef.current = Math.max(
              lastAckSyncRef.current,
              data.serverTime
            );
          }
        }
        if (callRes.ok) {
          const data = (await callRes.json()) as {
            signals: CallSignalPayload[];
            serverTime: number;
          };
          for (const s of data.signals ?? []) {
            await handleIncomingCallSignalRef.current(s);
          }
          if (data.serverTime) {
            lastCallPollRef.current = Math.max(
              lastCallPollRef.current,
              data.serverTime
            );
          }
        }
      } catch {
        // ignore network poll error
      }
    };
    const intervalMs = wsConnected
      ? ecoMode
        ? 35_000
        : 20_000
      : ecoMode
      ? 12_000
      : 3_000;
    const timer = window.setInterval(() => {
      void pollAckAndCalls();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [buildApiHeaders, ecoMode, isOnline, isTabVisible, profile?.code, profile?.syncKey, wsConnected]);

  // Flush queued messages, poll relay inbox, sync 24h statuses, and sync multi-device account
  const syncPendingMessages = useCallback(
    async (forceFullAccountSync = false) => {
      if (!isOnline || !profile) return;
      if (syncingRef.current) {
        resyncQueuedRef.current = true;
        if (forceFullAccountSync) {
          resyncForceFullRef.current = true;
        }
        return;
      }
      syncingRef.current = true;
      setSyncing(true);

      let didMutateStore = false;
      let shouldBackupToCloud = false;

      try {
        const [allMessages, allContacts, activeStatuses] = await Promise.all([
          getAllMessages(),
          getAllContacts(),
          getActiveStatuses(),
        ]);

        const pending = allMessages.filter(
          (m) =>
            m.direction === 'outgoing' &&
            m.status === 'pending' &&
            !inFlightRelayIdsRef.current.has(m.id)
        );

        let sentPendingCount = 0;
        if (pending.length > 0) {
          await Promise.all(
            pending.map(async (msg) => {
              if (inFlightRelayIdsRef.current.has(msg.id)) return;
              inFlightRelayIdsRef.current.add(msg.id);
              try {
                let encryptedPayload: {
                  text: string;
                  encrypted: boolean;
                  iv?: string;
                  salt?: string;
                  attachmentType?: AttachmentType;
                  attachmentData?: string;
                  attachmentName?: string;
                  attachmentMime?: string;
                  attachmentSize?: number;
                } = {
                  text: msg.text,
                  encrypted: false,
                  attachmentType: msg.attachmentType,
                  attachmentData: msg.attachmentData,
                  attachmentName: msg.attachmentName,
                  attachmentMime: msg.attachmentMime,
                  attachmentSize: msg.attachmentSize,
                };

                const targetContact = allContacts.find(
                  (c) => c.id === msg.contactId
                );
                const hasBundleExtras = Boolean(
                  msg.attachmentData ||
                    msg.replyTo ||
                    msg.isSecret ||
                    msg.forwarded ||
                    msg.selfDestructSec ||
                    msg.voiceEffect ||
                    msg.poll
                );
                if (
                  targetContact?.passphrase &&
                  (msg.text || hasBundleExtras)
                ) {
                  const plaintextToEncrypt = hasBundleExtras
                    ? JSON.stringify({
                        __ondesBundle: true,
                        text: msg.text,
                        attachmentType: msg.attachmentType,
                        attachmentData: msg.attachmentData,
                        attachmentName: msg.attachmentName,
                        attachmentMime: msg.attachmentMime,
                        attachmentSize: msg.attachmentSize,
                        replyTo: msg.replyTo,
                        isSecret: msg.isSecret,
                        forwarded: msg.forwarded,
                        selfDestructSec: msg.selfDestructSec,
                        voiceEffect: msg.voiceEffect,
                        poll: msg.poll,
                      } satisfies EncryptedBundle)
                    : msg.text;
                  const enc = await encryptText(
                    plaintextToEncrypt,
                    targetContact.passphrase
                  );
                  encryptedPayload = {
                    text: enc.ciphertext,
                    encrypted: true,
                    iv: enc.iv,
                    salt: enc.salt,
                  };
                }

                const res = await fetch('/api/relay/send', {
                  method: 'POST',
                  headers: buildApiHeaders(true, profile.syncKey),
                  body: JSON.stringify({
                    id: msg.id,
                    senderCode: profile.code,
                    senderName: profile.name,
                    senderPremium: Boolean(isPremiumCertified),
                    recipientCode: msg.recipientCode,
                    text: encryptedPayload.text,
                    createdAt: msg.createdAt,
                    encrypted: encryptedPayload.encrypted,
                    iv: encryptedPayload.iv,
                    salt: encryptedPayload.salt,
                    attachmentType: encryptedPayload.attachmentType,
                    attachmentData: encryptedPayload.attachmentData,
                    attachmentName: encryptedPayload.attachmentName,
                    attachmentMime: encryptedPayload.attachmentMime,
                    attachmentSize: encryptedPayload.attachmentSize,
                    replyTo: encryptedPayload.encrypted
                      ? undefined
                      : msg.replyTo,
                    isSecret: encryptedPayload.encrypted
                      ? undefined
                      : msg.isSecret,
                    forwarded: encryptedPayload.encrypted
                      ? undefined
                      : msg.forwarded,
                    selfDestructSec: encryptedPayload.encrypted
                      ? undefined
                      : msg.selfDestructSec,
                    voiceEffect: encryptedPayload.encrypted
                      ? undefined
                      : msg.voiceEffect,
                    poll: encryptedPayload.encrypted ? undefined : msg.poll,
                    groupCode: targetContact?.isGroup
                      ? targetContact.groupCode || targetContact.code
                      : undefined,
                    groupName: targetContact?.isGroup
                      ? targetContact.name
                      : undefined,
                    groupMembers: targetContact?.isGroup
                      ? targetContact.members
                      : undefined,
                  }),
                });
                if (res.ok) {
                  sentPendingCount += 1;
                  didMutateStore = true;
                  shouldBackupToCloud = true;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === msg.id && m.status === 'pending'
                        ? { ...m, status: 'synced' }
                        : m
                    )
                  );
                  await updateMessageStatus(msg.id, 'synced');
                }
              } finally {
                inFlightRelayIdsRef.current.delete(msg.id);
              }
            })
          );
        }

        // Synchroniser les statuts locaux en attente
        const pendingStatuses = activeStatuses.filter(
          (s) =>
            s.authorCode.toUpperCase() === profile.code.toUpperCase() &&
            s.syncStatus === 'pending'
        );
        for (const st of pendingStatuses) {
          try {
            const stRes = await fetch('/api/statuses', {
              method: 'POST',
              headers: buildApiHeaders(true, profile.syncKey),
              body: JSON.stringify({
                ...st,
                authorCode: profile.code.toUpperCase(),
                authorPremium: Boolean(profile.isPremium || st.authorPremium),
              }),
            });
            if (stRes.ok) {
              didMutateStore = true;
              await saveStatus({
                ...st,
                authorCode: profile.code.toUpperCase(),
                syncStatus: 'synced',
              });
            }
          } catch {
            // keep status pending for next retry without aborting full sync
          }
        }

        // Récupérer la boîte de réception du relais
        let latestInboxSync = profile.lastInboxSync;
        const inboxRes = await fetch(
          `/api/relay/inbox?code=${encodeURIComponent(profile.code)}&since=${
            profile.lastInboxSync
          }`,
          { headers: buildApiHeaders(false, profile.syncKey) }
        );
        if (inboxRes.ok) {
          const data = (await inboxRes.json()) as {
            messages: Array<{
              id: string;
              senderCode: string;
              senderName: string;
              senderPremium?: boolean;
              recipientCode: string;
              text: string;
              createdAt: number;
              encrypted: boolean;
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
              reactionEvent?: { targetMessageId: string; emoji: string };
              pinEvent?: { targetMessageId: string | null };
              poll?: PollData;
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
              groupCode?: string;
              groupName?: string;
              groupMembers?: GroupMember[];
            }>;
            serverTime: number;
          };
          if (data.messages.length > 0) {
            didMutateStore = true;
            shouldBackupToCloud = true;
          }
          for (const item of data.messages) {
            await ingestIncomingPayload(
              {
                v: 1,
                kind: 'msg',
                id: item.id,
                senderCode: item.senderCode,
                senderName: item.senderName,
                senderPremium: item.senderPremium,
                recipientCode: item.recipientCode,
                createdAt: item.createdAt,
                encrypted: item.encrypted,
                text: item.encrypted ? undefined : item.text,
                ciphertext: item.encrypted ? item.text : undefined,
                iv: item.iv,
                salt: item.salt,
                attachmentType: item.attachmentType,
                attachmentData: item.attachmentData,
                attachmentName: item.attachmentName,
                attachmentMime: item.attachmentMime,
                attachmentSize: item.attachmentSize,
                replyTo: item.replyTo,
                isSecret: item.isSecret,
                forwarded: item.forwarded,
                selfDestructSec: item.selfDestructSec,
                voiceEffect: item.voiceEffect,
                reactionEvent: item.reactionEvent,
                pinEvent: item.pinEvent,
                poll: item.poll,
                pollVoteEvent: item.pollVoteEvent,
                editEvent: item.editEvent,
                deleteEvent: item.deleteEvent,
                groupCode: item.groupCode,
                groupName: item.groupName,
                groupMembers: item.groupMembers,
              },
              'local',
              'synced'
            );
          }
          latestInboxSync = Math.max(
            profile.lastInboxSync || 0,
            data.serverTime || 0
          );
        }

        const wsOpen = wsRef.current?.readyState === WebSocket.OPEN;
        const fullSyncCooldownMs = wsOpen
          ? ecoMode
            ? 120_000
            : 45_000
          : ecoMode
          ? 90_000
          : 12_000;
        const shouldRunFullAccountSync =
          forceFullAccountSync ||
          sentPendingCount > 0 ||
          pendingStatuses.length > 0 ||
          Date.now() - lastFullAccountSyncRef.current >= fullSyncCooldownMs;

        let latestAccountSync = profile.lastAccountSync;
        let syncedName = profile.name;
        let syncedCertPatch: Partial<UserProfile> | null = null;
        let syncedRencontrePatch: Partial<UserProfile> | null = null;

        if (shouldRunFullAccountSync) {
          lastFullAccountSyncRef.current = Date.now();
          // Synchroniser les groupes auxquels l'utilisateur appartient (allégé si WS actif)
          if (
            forceFullAccountSync ||
            !wsOpen ||
            Date.now() - lastGroupsFetchAtRef.current >= 60_000
          ) {
            lastGroupsFetchAtRef.current = Date.now();
            try {
              const grpRes = await fetch(
                `/api/groups?code=${encodeURIComponent(profile.code)}`,
                { headers: buildApiHeaders(false, profile.syncKey) }
              );
              if (grpRes.ok) {
                const grpData = (await grpRes.json()) as {
                  groups?: Array<{
                    groupCode: string;
                    name: string;
                    createdByCode: string;
                    members: GroupMember[];
                    createdAt?: number;
                    updatedAt?: number;
                  }>;
                };
                for (const g of grpData.groups ?? []) {
                  await upsertGroupContact(g);
                }
                if ((grpData.groups ?? []).length > 0) {
                  didMutateStore = true;
                }
              }
            } catch {
              // ignore non-fatal group fetch error
            }
          }

          // Synchronisation multi-appareils différentielle pour économiser les données
          const [freshContacts, freshMessages, freshStatuses] = await Promise.all([
            getAllContacts(),
            getAllMessages(),
            getActiveStatuses(),
          ]);

          const ownStatuses = freshStatuses.filter(
            (s) => s.authorCode.toUpperCase() === profile.code.toUpperCase()
          );
          const localSyncSig = [
            profile.code.toUpperCase(),
            profile.name,
            profile.nameUpdatedAt ?? 0,
            effectiveAppTheme,
            profile.bio ?? '',
            profile.city ?? '',
            profile.mood ?? '',
            (profile.interests ?? []).join(','),
            profile.avatarData?.length ?? 0,
            profile.rencontreVisible !== false ? 1 : 0,
            freshContacts
              .map(
                (c) =>
                  `${c.code}:${c.name}:${c.lastMessageAt}:${c.pinnedMessageId ?? ''}:${
                    c.members?.length ?? 0
                  }`
              )
              .join('|'),
            freshMessages
              .slice(-500)
              .map((m) => {
                const rc = m.reactions
                  ? Object.values(m.reactions).reduce((a, r) => a + r.length, 0)
                  : 0;
                const vc = m.poll
                  ? m.poll.options.reduce((a, o) => a + (o.votes?.length ?? 0), 0)
                  : 0;
                return `${m.id}:${m.status}:${m.editedAt ?? 0}:${
                  m.deletedForEveryone ? 1 : 0
                }:${rc}:${vc}`;
              })
              .join('|'),
            ownStatuses
              .map((s) => `${s.id}:${s.likes?.length ?? 0}:${s.views?.length ?? 0}`)
              .join('|'),
          ].join('#');

          const canSkipPayload =
            !forceFullAccountSync &&
            Boolean(lastSyncedBootIdRef.current) &&
            lastUploadedLocalSigRef.current === localSyncSig;

          const buildSyncBody = (allowOmitAttachments: boolean) => {
            const sentAttachIds: string[] = [];
            const sentStatusIds: string[] = [];
            const preparedMessages = freshMessages.map((m) => {
              if (
                allowOmitAttachments &&
                lastSyncedBootIdRef.current &&
                m.attachmentData &&
                syncedAttachmentIdsRef.current.has(m.id)
              ) {
                return { ...m, attachmentData: '__OMITTED_CACHED__' };
              }
              if (m.attachmentData) {
                sentAttachIds.push(m.id);
              }
              return m;
            });
            const preparedStatuses = ownStatuses.map((s) => {
              if (
                allowOmitAttachments &&
                lastSyncedBootIdRef.current &&
                s.mediaData &&
                syncedStatusMediaIdsRef.current.has(s.id)
              ) {
                return { ...s, mediaData: '__OMITTED_CACHED__' };
              }
              if (s.mediaData) {
                sentStatusIds.push(s.id);
              }
              return s;
            });
            return {
              sentAttachIds,
              sentStatusIds,
              payload: {
                code: profile.code,
                name: profile.name,
                nameUpdatedAt: profile.nameUpdatedAt ?? 0,
                syncKey: profile.syncKey,
                isPremium: Boolean(profile.isPremium),
                appTheme: effectiveAppTheme,
                bio: profile.bio,
                city: profile.city,
                interests: profile.interests,
                mood: profile.mood,
                avatarData: profile.avatarData,
                rencontreVisible: profile.rencontreVisible !== false,
                knownServerBootId: lastSyncedBootIdRef.current || undefined,
                knownServerTag: lastSyncedServerTagRef.current || undefined,
                contacts: freshContacts.map(
                  ({ wallpaperData: _localWallpaper, ...rest }) => rest
                ),
                messages: preparedMessages,
                statuses: preparedStatuses,
              },
            };
          };

          let syncRes: Response;
          let sentAttachIds: string[] = [];
          let sentStatusIds: string[] = [];
          if (canSkipPayload) {
            syncRes = await fetch('/api/accounts/sync', {
              method: 'POST',
              headers: buildApiHeaders(true, profile.syncKey),
              body: JSON.stringify({
                code: profile.code,
                name: profile.name,
                nameUpdatedAt: profile.nameUpdatedAt ?? 0,
                syncKey: profile.syncKey,
                skipPayload: true,
                knownServerBootId: lastSyncedBootIdRef.current,
                knownServerTag: lastSyncedServerTagRef.current,
              }),
            });
          } else {
            const built = buildSyncBody(true);
            sentAttachIds = built.sentAttachIds;
            sentStatusIds = built.sentStatusIds;
            syncRes = await fetch('/api/accounts/sync', {
              method: 'POST',
              headers: buildApiHeaders(true, profile.syncKey),
              body: JSON.stringify(built.payload),
            });
          }

          if (syncRes.ok) {
            let syncData = (await syncRes.json()) as {
              unchanged?: boolean;
              needsFullSync?: boolean;
              serverBootId?: string;
              serverTag?: string;
              profile?: {
                code: string;
                name: string;
                nameUpdatedAt?: number;
                isPremium?: boolean;
                certExpired?: boolean;
                certRevoked?: boolean;
                badgeVisible?: boolean;
                certificationMethod?: 'passcode' | 'mobile_money' | null;
                premiumExpiresAt?: number | null;
                appTheme?: string;
                bio?: string;
                city?: string;
                interests?: string[];
                mood?: string;
                avatarData?: string;
                rencontreVisible?: boolean;
                premiumRequest?: UserProfile['premiumRequest'] | null;
              };
              contacts?: Contact[];
              messages?: ChatMessage[];
              statuses?: StatusItem[];
              serverTime: number;
            };

            if (syncData.needsFullSync) {
              syncedAttachmentIdsRef.current.clear();
              syncedStatusMediaIdsRef.current.clear();
              lastSyncedBootIdRef.current = syncData.serverBootId ?? '';
              lastSyncedServerTagRef.current = '';
              lastUploadedLocalSigRef.current = '';
              const fullBuilt = buildSyncBody(false);
              sentAttachIds = fullBuilt.sentAttachIds;
              sentStatusIds = fullBuilt.sentStatusIds;
              const retryRes = await fetch('/api/accounts/sync', {
                method: 'POST',
                headers: buildApiHeaders(true, profile.syncKey),
                body: JSON.stringify(fullBuilt.payload),
              });
              if (retryRes.ok) {
                syncData = (await retryRes.json()) as typeof syncData;
              }
            }

            if (syncData.serverBootId) {
              if (
                lastSyncedBootIdRef.current &&
                lastSyncedBootIdRef.current !== syncData.serverBootId
              ) {
                syncedAttachmentIdsRef.current.clear();
                syncedStatusMediaIdsRef.current.clear();
              }
              lastSyncedBootIdRef.current = syncData.serverBootId;
            }
            if (syncData.serverTag) {
              lastSyncedServerTagRef.current = syncData.serverTag;
            }
            if (!syncData.needsFullSync) {
              lastUploadedLocalSigRef.current = localSyncSig;
              for (const id of sentAttachIds) syncedAttachmentIdsRef.current.add(id);
              for (const id of sentStatusIds) syncedStatusMediaIdsRef.current.add(id);
            }

            if (!syncData.unchanged && syncData.profile) {
              await mergeSyncedAccountState({
                contacts: syncData.contacts ?? [],
                messages: syncData.messages ?? [],
                statuses: syncData.statuses ?? [],
                authoritativeContacts: true,
              });
              didMutateStore = true;
              if (
                (syncData.contacts?.length ?? 0) > freshContacts.length ||
                (syncData.messages?.length ?? 0) > freshMessages.length
              ) {
                shouldBackupToCloud = true;
              }
              latestAccountSync = syncData.serverTime;

              const freshLocal = await getOrCreateProfile();
              const sp = syncData.profile;
              if (sp && freshLocal.code.toUpperCase() === profile.code.toUpperCase()) {
                const incomingName = sp.name?.trim() || '';
                const incomingTs = sp.nameUpdatedAt ?? 0;
                const localTs = freshLocal.nameUpdatedAt ?? 0;
                if (
                  incomingName &&
                  !isPlaceholderOndesName(incomingName) &&
                  (isPlaceholderOndesName(freshLocal.name) || incomingTs > localTs)
                ) {
                  syncedName = incomingName;
                } else {
                  syncedName = freshLocal.name;
                }

                const serverCertMethod = sp.certificationMethod ?? undefined;
                const serverCertActive = Boolean(
                  sp.isPremium ||
                    (serverCertMethod && !sp.certRevoked && !sp.certExpired)
                );
                const localMomoExpired = Boolean(
                  freshLocal.certificationMethod === 'mobile_money' &&
                    freshLocal.premiumExpiresAt &&
                    freshLocal.premiumExpiresAt <= Date.now()
                );
                if (serverCertActive) {
                  syncedCertPatch = {
                    isPremium: sp.badgeVisible ?? freshLocal.isPremium ?? true,
                    certificationMethod: serverCertMethod,
                    premiumExpiresAt: sp.premiumExpiresAt ?? undefined,
                    appTheme: isAppThemeId(sp.appTheme)
                      ? sp.appTheme
                      : freshLocal.appTheme,
                    premiumRequest: sp.premiumRequest ?? freshLocal.premiumRequest,
                  };
                } else if (sp.certRevoked || sp.certExpired || localMomoExpired) {
                  syncedCertPatch = {
                    isPremium: false,
                    certificationMethod: undefined,
                    premiumExpiresAt: undefined,
                    appTheme: 'emerald',
                    premiumRequest: sp.premiumRequest ?? freshLocal.premiumRequest,
                  };
                } else if (
                  sp.premiumRequest &&
                  JSON.stringify(sp.premiumRequest) !==
                    JSON.stringify(freshLocal.premiumRequest ?? null)
                ) {
                  syncedCertPatch = {
                    premiumRequest: sp.premiumRequest,
                  };
                }

                const nextBio = sp.bio ?? freshLocal.bio;
                const nextCity = sp.city ?? freshLocal.city;
                const nextMood = sp.mood ?? freshLocal.mood;
                const nextAvatar =
                  typeof sp.avatarData === 'string' && sp.avatarData
                    ? sp.avatarData
                    : freshLocal.avatarData;
                const nextInterests = Array.isArray(sp.interests)
                  ? sp.interests
                  : freshLocal.interests;
                const nextVisible =
                  typeof sp.rencontreVisible === 'boolean'
                    ? sp.rencontreVisible
                    : freshLocal.rencontreVisible;
                if (
                  nextBio !== freshLocal.bio ||
                  nextCity !== freshLocal.city ||
                  nextMood !== freshLocal.mood ||
                  nextAvatar !== freshLocal.avatarData ||
                  nextVisible !== freshLocal.rencontreVisible ||
                  JSON.stringify(nextInterests ?? []) !==
                    JSON.stringify(freshLocal.interests ?? [])
                ) {
                  syncedRencontrePatch = {
                    bio: nextBio,
                    city: nextCity,
                    mood: nextMood,
                    avatarData: nextAvatar,
                    interests: nextInterests,
                    rencontreVisible: nextVisible,
                  };
                }
              }
            }
          }
          void fetchRencontreInvitationsRef.current();
          void fetchCallHistoryRef.current();
        } else if (
          forceFullAccountSync ||
          Date.now() - lastInvitePollAtRef.current >=
            (wsOpen ? (ecoMode ? 60_000 : 35_000) : ecoMode ? 30_000 : 10_000)
        ) {
          void fetchRencontreInvitationsRef.current();
        }

        // Récupérer les statuts 24h en différentiel (ne retélécharge jamais les médias déjà en cache)
        if ((!ecoMode && !wsOpen) || shouldRunFullAccountSync) {
          try {
            const [latestContactsForStatus, cachedLocalStatuses] = await Promise.all([
              getAllContacts(),
              getActiveStatuses(),
            ]);
            const codesForStatus = Array.from(
              new Set([
                profile.code.toUpperCase(),
                ...latestContactsForStatus
                  .filter((c) => !c.isGroup && c.code.toUpperCase() !== 'OND-GUIDE')
                  .map((c) => c.code.toUpperCase()),
              ])
            );
            const knownIds = cachedLocalStatuses
              .filter((s) => s.syncStatus === 'synced')
              .map((s) => s.id)
              .slice(0, 150);
            const params = new URLSearchParams({
              codes: codesForStatus.join(','),
              viewerCode: profile.code,
            });
            if (lastStatusesSigRef.current && !forceFullAccountSync) {
              params.set('knownSig', lastStatusesSigRef.current);
            }
            if (knownIds.length > 0) {
              params.set('knownIds', knownIds.join(','));
            }
            const stFeedRes = await fetch(`/api/statuses?${params.toString()}`, {
              cache: 'no-store',
              headers: buildApiHeaders(false, profile.syncKey),
            });
            if (stFeedRes.ok) {
              const stFeed = (await stFeedRes.json()) as {
                unchanged?: boolean;
                statusesSig?: string;
                statuses?: Array<StatusItem & { mediaOmitted?: boolean }>;
                syncedAuthorCodes?: string[];
              };
              if (stFeed.statusesSig) {
                lastStatusesSigRef.current = stFeed.statusesSig;
              }
              if (!stFeed.unchanged) {
                const localMediaMap = new Map(
                  cachedLocalStatuses.map((s) => [s.id, s])
                );
                const hydratedStatuses: StatusItem[] = (stFeed.statuses ?? []).map(
                  (item) => {
                    if (item.mediaOmitted && !item.mediaData) {
                      const prevLocal = localMediaMap.get(item.id);
                      if (prevLocal?.mediaData) {
                        return {
                          ...item,
                          mediaType: item.mediaType ?? prevLocal.mediaType,
                          mediaData: prevLocal.mediaData,
                          mediaMime: item.mediaMime ?? prevLocal.mediaMime,
                        };
                      }
                    }
                    return item;
                  }
                );
                const reconciled = await reconcileServerStatuses(
                  hydratedStatuses,
                  stFeed.syncedAuthorCodes ?? codesForStatus
                );
                if (reconciled) {
                  didMutateStore = true;
                }
              }
            }
          } catch {
            // ignore transient status poll error
          }
        }

        const latestLocalProfile = await getOrCreateProfile();
        if (latestLocalProfile.code.toUpperCase() === profile.code.toUpperCase()) {
          const resolvedName =
            syncedName !== profile.name &&
            !isPlaceholderOndesName(syncedName) &&
            (isPlaceholderOndesName(latestLocalProfile.name) ||
              latestLocalProfile.name === profile.name)
              ? syncedName
              : latestLocalProfile.name;

          if (
            didMutateStore ||
            latestInboxSync !== latestLocalProfile.lastInboxSync ||
            resolvedName !== latestLocalProfile.name ||
            syncedCertPatch !== null ||
            syncedRencontrePatch !== null
          ) {
            const updatedProfile: UserProfile = {
              ...latestLocalProfile,
              name: resolvedName,
              ...(syncedCertPatch ?? {}),
              ...(syncedRencontrePatch ?? {}),
              lastInboxSync: latestInboxSync,
              lastAccountSync: latestAccountSync,
            };
            await saveProfile(updatedProfile);
            setProfile(updatedProfile);
          }
        }

        if (didMutateStore) {
          await reloadStore();
        }

        if (
          firebaseUser &&
          isUserVerifiedForCloud(firebaseUser) &&
          initialCloudPullUidRef.current !== firebaseUser.uid
        ) {
          initialCloudPullUidRef.current = firebaseUser.uid;
          try {
            const backup = await loadCloudBackup(firebaseUser);
            if (
              backup &&
              (backup.contacts.length > 0 || backup.messages.length > 0)
            ) {
              await mergeSyncedAccountState({
                contacts: backup.contacts,
                messages: backup.messages,
                statuses: [],
              });
              await reloadStore();
            }
          } catch {
            // ignore non-fatal cloud restore error
          }
        }

        if (
          shouldBackupToCloud &&
          firebaseUser &&
          isUserVerifiedForCloud(firebaseUser)
        ) {
          scheduleCloudBackup();
        }

        if (sentPendingCount > 0) {
          showNotice(
            `${sentPendingCount} message${
              sentPendingCount > 1 ? 's' : ''
            } synchronisé${sentPendingCount > 1 ? 's' : ''}.`
          );
        }
      } catch {
        // Network unreachable
      } finally {
        syncingRef.current = false;
        setSyncing(false);
        if (resyncQueuedRef.current) {
          const nextForce = resyncForceFullRef.current;
          resyncQueuedRef.current = false;
          resyncForceFullRef.current = false;
          window.setTimeout(() => {
            void syncPendingMessagesRef.current(nextForce);
          }, 50);
        }
      }
    },
    [
      buildApiHeaders,
      firebaseUser,
      ingestIncomingPayload,
      isOnline,
      isPremiumCertified,
      profile,
      reloadStore,
      scheduleCloudBackup,
      showNotice,
      upsertGroupContact,
    ]
  );

  useEffect(() => {
    syncPendingMessagesRef.current = syncPendingMessages;
  }, [syncPendingMessages]);

  useEffect(() => {
    if (!isOnline || !profile) return;
    void syncPendingMessages(true);
    if (wsConnected && !isTabVisible) {
      const handleWakeOnly = () => {
        if (document.visibilityState === 'visible') {
          void syncPendingMessages(false);
        }
      };
      window.addEventListener('focus', handleWakeOnly);
      document.addEventListener('visibilitychange', handleWakeOnly);
      return () => {
        window.removeEventListener('focus', handleWakeOnly);
        document.removeEventListener('visibilitychange', handleWakeOnly);
      };
    }
    const intervalMs = wsConnected
      ? ecoMode
        ? 45_000
        : 25_000
      : ecoMode
      ? 35_000
      : 8_000;
    const timer = window.setInterval(() => {
      void syncPendingMessages(false);
    }, intervalMs);
    const handleWakeSync = () => {
      if (document.visibilityState === 'visible') {
        void syncPendingMessages(false);
      }
    };
    window.addEventListener('focus', handleWakeSync);
    document.addEventListener('visibilitychange', handleWakeSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleWakeSync);
      document.removeEventListener('visibilitychange', handleWakeSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ecoMode, isOnline, isTabVisible, profile?.code, profile?.syncKey, wsConnected]);

  // Récupération dynamique des serveurs STUN/TURN pour WebRTC
  useEffect(() => {
    if (!isOnline || !profile?.code) return;
    let cancelled = false;
    fetchOnlineIceServers(
      profile.code,
      buildApiHeaders(false, profile.syncKey)
    ).then(({ iceServers }) => {
      if (!cancelled && iceServers.length > 0) {
        iceServersRef.current = iceServers;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authToken, buildApiHeaders, isOnline, profile?.code, profile?.syncKey]);

  // Rafraîchir l'état de permission navigateur si modifié dans les paramètres du navigateur
  useEffect(() => {
    const refreshPermission = () => {
      const current = getNotificationPermissionState();
      setNotificationPermission((prev) => (prev === current ? prev : current));
    };
    window.addEventListener('focus', refreshPermission);
    document.addEventListener('visibilitychange', refreshPermission);
    return () => {
      window.removeEventListener('focus', refreshPermission);
      document.removeEventListener('visibilitychange', refreshPermission);
    };
  }, []);

  // Synchronisation automatique de l'abonnement Web Push (notifications app fermée)
  useEffect(() => {
    if (!profile?.code) return;
    const enabled = profile.notificationsEnabled ?? true;
    if (isOnline && enabled && notificationPermission === 'granted') {
      void subscribeToWebPush(profile.code, profile.syncKey, authToken).then(
        (ok) => {
          setPushSubscribed(ok);
        }
      );
      return;
    }
    if (isOnline && !enabled) {
      void unsubscribeFromWebPush(profile.code, profile.syncKey, authToken).then(
        () => {
          setPushSubscribed(false);
        }
      );
      return;
    }
    void hasActiveWebPushSubscription().then(setPushSubscribed);
  }, [
    authToken,
    isOnline,
    notificationPermission,
    profile?.code,
    profile?.notificationsEnabled,
    profile?.syncKey,
  ]);

  // Ouverture directe d'une conversation depuis un clic sur notification Push (?chat=...)
  useEffect(() => {
    const openChatByCode = (rawChatCode: string) => {
      const targetCode = rawChatCode.trim().toUpperCase();
      if (!targetCode) return;
      const found = contacts.find(
        (c) =>
          c.code.toUpperCase() === targetCode ||
          c.groupCode?.toUpperCase() === targetCode
      );
      if (found) {
        setSelectedContactId(found.id);
        setActiveTab('chats');
        setMobileView('thread');
      }
    };

    try {
      const params = new URLSearchParams(window.location.search);
      const chatParam = params.get('chat');
      const tabParam = params.get('tab');
      let didConsumeUrlParam = false;
      if (chatParam && contacts.length > 0) {
        openChatByCode(chatParam);
        params.delete('chat');
        didConsumeUrlParam = true;
      } else if (tabParam === 'rencontre') {
        setActiveTab('rencontre');
        setMobileView('list');
        setFocusInvitationsNonce((n) => n + 1);
        params.delete('tab');
        didConsumeUrlParam = true;
      } else if (tabParam === 'calls') {
        setActiveTab('calls');
        setMobileView('list');
        params.delete('tab');
        didConsumeUrlParam = true;
      } else if (params.get('canal') || params.get('channel')) {
        const target = (params.get('canal') || params.get('channel') || '').trim();
        if (target) {
          setInitialChannelInvite(target);
          try {
            sessionStorage.setItem('ondes_pending_channel_invite', target);
          } catch {
            // ignore storage error
          }
          setActiveTab('shorts');
          setMobileView('list');
        }
        params.delete('canal');
        params.delete('channel');
        didConsumeUrlParam = true;
      }
      if (didConsumeUrlParam) {
        const cleaned = params.toString();
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${cleaned ? `?${cleaned}` : ''}`
        );
      }
    } catch {
      // ignore URL error
    }

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (ev: MessageEvent) => {
      const data = ev.data as
        | { type?: string; chatCode?: string; tab?: string; canal?: string }
        | undefined;
      if (data?.type === 'ondes:open-chat' && data.chatCode) {
        openChatByCode(data.chatCode);
      } else if (data?.type === 'ondes:open-tab' && data.tab === 'rencontre') {
        setActiveTab('rencontre');
        setMobileView('list');
        setFocusInvitationsNonce((n) => n + 1);
      } else if (data?.type === 'ondes:open-canal' && typeof data.canal === 'string') {
        const targetCanal = data.canal.trim();
        if (targetCanal) {
          setInitialChannelInvite(targetCanal);
          setActiveTab('shorts');
          setMobileView('list');
        }
      } else if (data?.type === 'ondes:open-tab' && data.tab === 'calls') {
        setActiveTab('calls');
        setMobileView('list');
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [contacts]);

  // Show 2-screen Welcome Guide once per browser once user enters the app
  useEffect(() => {
    if (!authChecked || !profile) return;
    if (!(firebaseUser || profile.authUid)) return;
    try {
      if (localStorage.getItem(WELCOME_SEEN_STORAGE_KEY) !== '1') {
        setShowWelcomeGuide(true);
      }
    } catch {
      // ignore storage error
    }
  }, [authChecked, firebaseUser, profile]);

  const handleCloseWelcomeGuide = useCallback(() => {
    setShowWelcomeGuide(false);
    try {
      localStorage.setItem(WELCOME_SEEN_STORAGE_KEY, '1');
    } catch {
      // ignore storage error
    }
  }, []);

  // Auto-prune stale typing indicators after 4.5s
  useEffect(() => {
    if (Object.keys(typingPeersByContact).length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingPeersByContact((prev) => {
        let changed = false;
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.at < 4500) {
            next[k] = v;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [typingPeersByContact]);

  // Fetch presence (online / last seen) for contacts (paused when hidden; slowed when WS active)
  useEffect(() => {
    if (!isOnline || !profile?.code || !isTabVisible) return;
    const codes = Array.from(
      new Set(
        contacts
          .filter((c) => !c.isGroup && c.code.toUpperCase() !== 'OND-GUIDE')
          .map((c) => c.code.trim().toUpperCase())
      )
    ).slice(0, 60);
    if (codes.length === 0) return;

    let cancelled = false;
    const loadPresence = async () => {
      try {
        const res = await fetch(
          `/api/presence?codes=${encodeURIComponent(codes.join(','))}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          presence?: Record<string, { isOnline: boolean; lastSeenAt: number }>;
        };
        if (data.presence && !cancelled) {
          setPeerPresenceByCode((prev) => ({ ...prev, ...data.presence }));
        }
      } catch {
        // ignore transient error
      }
    };
    void loadPresence();
    const interval = window.setInterval(
      () => void loadPresence(),
      wsConnected || ecoMode ? 60_000 : 25_000
    );
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [contacts, ecoMode, isOnline, isTabVisible, profile?.code, wsConnected]);

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedContactId) ?? null,
    [contacts, selectedContactId]
  );

  const threadMessages = useMemo(
    () => messages.filter((m) => m.contactId === selectedContactId),
    [messages, selectedContactId]
  );

  const pinnedThreadMessage = useMemo(() => {
    if (!selectedContact?.pinnedMessageId) return null;
    return (
      threadMessages.find(
        (m) => m.id === selectedContact.pinnedMessageId && !m.deletedForEveryone
      ) ?? null
    );
  }, [selectedContact?.pinnedMessageId, threadMessages]);

  const threadSearchMatches = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return [] as string[];
    return threadMessages
      .filter(
        (m) =>
          !m.lockedCipher &&
          !m.deletedForEveryone &&
          (m.text?.toLowerCase().includes(q) ||
            m.attachmentName?.toLowerCase().includes(q) ||
            m.poll?.question.toLowerCase().includes(q))
      )
      .map((m) => m.id);
  }, [threadMessages, threadSearchQuery]);

  const pendingMessages = useMemo(
    () =>
      messages.filter((m) => m.direction === 'outgoing' && m.status === 'pending'),
    [messages]
  );

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    );
  }, [contacts, searchQuery]);

  const directoryContacts = useMemo(() => {
    return contacts
      .filter((c) => !c.isGroup && c.code.toUpperCase() !== 'OND-GUIDE')
      .sort((a, b) =>
        a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
      );
  }, [contacts]);

  const viewingAuthorStatuses = useMemo(() => {
    if (!viewingAuthorCode) return [];
    const now = Date.now();
    return statuses
      .filter(
        (s) =>
          s.authorCode.toUpperCase() === viewingAuthorCode.toUpperCase() &&
          s.expiresAt > now
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [statuses, viewingAuthorCode]);

  useEffect(() => {
    const prev = prevThreadMetaRef.current;
    const lastId = threadMessages[threadMessages.length - 1]?.id ?? null;

    if (prev.contactId !== selectedContactId) {
      prevThreadMetaRef.current = {
        contactId: selectedContactId,
        count: threadMessages.length,
        lastId,
      };
      setShowScrollToBottom(false);
      setUnreadBelowCount(0);
      window.requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });
      return;
    }

    const addedCount = threadMessages.length - prev.count;
    if (addedCount > 0 && lastId && lastId !== prev.lastId) {
      const lastMsg = threadMessages[threadMessages.length - 1];
      const scroller = chatScrollRef.current;
      const dist = scroller
        ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
        : 0;
      if (lastMsg?.direction === 'outgoing' || dist <= 160) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        setUnreadBelowCount(0);
      } else {
        setShowScrollToBottom(true);
        setUnreadBelowCount((n) => n + addedCount);
      }
    }

    prevThreadMetaRef.current = {
      contactId: selectedContactId,
      count: threadMessages.length,
      lastId,
    };
  }, [threadMessages, selectedContactId]);

  useEffect(() => {
    if (!showThreadSearch || !threadSearchQuery.trim() || threadSearchMatches.length === 0) {
      return;
    }
    setActiveSearchMatchIdx(0);
    const firstId = threadSearchMatches[0];
    const el = document.getElementById(`msg-${firstId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [showThreadSearch, threadSearchQuery, threadSearchMatches]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom <= 140;
    setShowScrollToBottom(!isNearBottom);
    if (isNearBottom) {
      setUnreadBelowCount(0);
    }
  };

  const scrollToBottomOfChat = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowScrollToBottom(false);
    setUnreadBelowCount(0);
  };

  const buildCapsuleForMessage = async (
    msg: ChatMessage,
    contact: Contact | undefined
  ): Promise<{ capsule: string; encrypted: boolean }> => {
    let payload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: msg.id,
      senderCode: msg.senderCode,
      senderName: msg.senderName,
      recipientCode: msg.recipientCode,
      createdAt: msg.createdAt,
      encrypted: false,
      text: msg.text,
    };

    if (contact?.passphrase && msg.text) {
      const enc = await encryptText(msg.text, contact.passphrase);
      payload = {
        ...payload,
        encrypted: true,
        text: undefined,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        salt: enc.salt,
      };
    }

    return {
      capsule: encodeMessageCapsule(payload),
      encrypted: payload.encrypted,
    };
  };

  const dispatchOutgoingMessage = async (params: {
    targetContact: Contact;
    text: string;
    mode: 'standard' | 'qr';
    replyQuote?: ReplyQuote;
    attachment?: DraftAttachment | null;
    poll?: PollData;
    isSecret?: boolean;
    forwarded?: boolean;
    selfDestructSec?: number;
    clearComposer?: boolean;
  }) => {
    if (!profile) return;
    const {
      targetContact,
      text: trimmed,
      mode,
      replyQuote,
      attachment = null,
      poll,
      isSecret = false,
      forwarded = false,
      selfDestructSec,
      clearComposer = false,
    } = params;
    if (!trimmed && !attachment && !poll) return;

    const now = Date.now();
    const peerLink = peerLinksRef.current[targetContact.code];
    const hasOpenP2P = peerLink?.channel.readyState === 'open';
    const useEncryption = Boolean(targetContact.passphrase);

    let initialStatus: ChatMessage['status'] = 'pending';
    let transport: ChatMessage['transport'] = 'queue';

    if (mode === 'qr') {
      initialStatus = 'sent_qr';
      transport = 'qr';
    } else if (hasOpenP2P) {
      initialStatus = 'delivered_p2p';
      transport = 'p2p';
    }

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      contactId: targetContact.id,
      direction: 'outgoing',
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: targetContact.code,
      text: trimmed,
      createdAt: now,
      transport,
      status: initialStatus,
      encrypted: useEncryption,
      attachmentType: attachment?.type,
      attachmentData: attachment?.data,
      attachmentName: attachment?.name,
      attachmentMime: attachment?.mime,
      attachmentSize: attachment?.size,
      replyTo: replyQuote,
      isSecret,
      forwarded: forwarded || undefined,
      selfDestructSec,
      expiresAt: selfDestructSec ? now + selfDestructSec * 1000 : undefined,
      voiceEffect: attachment?.voiceEffect,
      poll,
    };

    // Affichage instantané dans le fil sans attendre les lectures complètes IndexedDB
    setMessages((prev) => [...prev, msg]);
    setContacts((prev) => {
      const exists = prev.some((c) => c.id === targetContact.id);
      const updatedList = exists
        ? prev.map((c) =>
            c.id === targetContact.id ? { ...c, lastMessageAt: now } : c
          )
        : [{ ...targetContact, lastMessageAt: now }, ...prev];
      updatedList.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
      return updatedList;
    });
    if (clearComposer) {
      setDraftText('');
      setDraftAttachment(null);
      setReplyingTo(null);
      setComposerMode('normal');
      setShowComposerTools(false);
      setShowEmojiPicker(false);
      setDraftsByContact((prev) => {
        if (!(targetContact.id in prev)) return prev;
        const next = { ...prev };
        delete next[targetContact.id];
        persistDraftsToStorage(next);
        return next;
      });
      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      if (
        typingTargetRef.current &&
        wsRef.current?.readyState === WebSocket.OPEN
      ) {
        try {
          const t = typingTargetRef.current;
          wsRef.current.send(
            JSON.stringify({
              type: 'chat:typing',
              ...(t.isGroup ? { groupCode: t.code } : { toCode: t.code }),
              isTyping: false,
            })
          );
        } catch {
          // ignore
        }
        typingTargetRef.current = null;
      }
    }

    const localPersistPromise = Promise.all([
      saveMessage(msg),
      saveContact({ ...targetContact, lastMessageAt: now }),
    ]);

    if (mode === 'qr') {
      await localPersistPromise;
      if (msg.attachmentData) {
        showNotice(
          'Les fichiers et vocaux restent en file locale ou partent en P2P ; seuls les messages texte tiennent dans un QR code.'
        );
        return;
      }
      const { capsule, encrypted } = await buildCapsuleForMessage(
        msg,
        targetContact
      );
      setQrDisplay({
        title: `Capsule pour ${targetContact.name}`,
        subtitle: `De ${profile.name} (${profile.code})`,
        capsule,
        encrypted,
      });
      return;
    }

    // Construire payload complet (y compris audio, images, fichiers, effets, secret, sondage)
    let wirePayload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: msg.id,
      senderCode: profile.code,
      senderName: profile.name,
      senderPremium: Boolean(isPremiumCertified),
      recipientCode: targetContact.code,
      createdAt: now,
      encrypted: false,
      text: msg.text,
      attachmentType: msg.attachmentType,
      attachmentData: msg.attachmentData,
      attachmentName: msg.attachmentName,
      attachmentMime: msg.attachmentMime,
      attachmentSize: msg.attachmentSize,
      replyTo: msg.replyTo,
      isSecret: msg.isSecret,
      forwarded: msg.forwarded,
      selfDestructSec: msg.selfDestructSec,
      voiceEffect: msg.voiceEffect,
      poll: msg.poll,
      groupCode: targetContact.isGroup
        ? targetContact.groupCode || targetContact.code
        : undefined,
      groupName: targetContact.isGroup ? targetContact.name : undefined,
      groupMembers: targetContact.isGroup ? targetContact.members : undefined,
    };

    const hasBundleExtras = Boolean(
      msg.attachmentData ||
        msg.replyTo ||
        msg.isSecret ||
        msg.forwarded ||
        msg.selfDestructSec ||
        msg.voiceEffect ||
        msg.poll
    );
    if (targetContact.passphrase && (msg.text || hasBundleExtras)) {
      const plaintext = hasBundleExtras
        ? JSON.stringify({
            __ondesBundle: true,
            text: msg.text,
            attachmentType: msg.attachmentType,
            attachmentData: msg.attachmentData,
            attachmentName: msg.attachmentName,
            attachmentMime: msg.attachmentMime,
            attachmentSize: msg.attachmentSize,
            replyTo: msg.replyTo,
            isSecret: msg.isSecret,
            forwarded: msg.forwarded,
            selfDestructSec: msg.selfDestructSec,
            voiceEffect: msg.voiceEffect,
            poll: msg.poll,
          } satisfies EncryptedBundle)
        : msg.text;
      const enc = await encryptText(plaintext, targetContact.passphrase);
      wirePayload = {
        v: 1,
        kind: 'msg',
        id: msg.id,
        senderCode: profile.code,
        senderName: profile.name,
        senderPremium: Boolean(isPremiumCertified),
        recipientCode: targetContact.code,
        createdAt: now,
        encrypted: true,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        salt: enc.salt,
        groupCode: targetContact.isGroup
          ? targetContact.groupCode || targetContact.code
          : undefined,
        groupName: targetContact.isGroup ? targetContact.name : undefined,
        groupMembers: targetContact.isGroup
          ? targetContact.members
          : undefined,
      };
    }

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(wirePayload);
      } catch {
        // Ignore cross-tab size limits on huge files
      }
    }

    if (hasOpenP2P && peerLink) {
      try {
        sendP2PPayload(peerLink.channel, wirePayload);
        await localPersistPromise;
        showNotice('Message envoyé en direct via P2P local.');
        return;
      } catch {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, status: 'pending' } : m))
        );
        await updateMessageStatus(msg.id, 'pending');
      }
    }

    if (isOnline) {
      inFlightRelayIdsRef.current.add(msg.id);
      try {
        const res = await fetch('/api/relay/send', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            id: msg.id,
            senderCode: profile.code,
            senderName: profile.name,
            senderPremium: Boolean(isPremiumCertified),
            recipientCode: msg.recipientCode,
            text: wirePayload.encrypted
              ? wirePayload.ciphertext ?? ''
              : wirePayload.text ?? '',
            createdAt: msg.createdAt,
            encrypted: wirePayload.encrypted,
            iv: wirePayload.iv,
            salt: wirePayload.salt,
            attachmentType: wirePayload.encrypted
              ? undefined
              : wirePayload.attachmentType,
            attachmentData: wirePayload.encrypted
              ? undefined
              : wirePayload.attachmentData,
            attachmentName: wirePayload.encrypted
              ? undefined
              : wirePayload.attachmentName,
            attachmentMime: wirePayload.encrypted
              ? undefined
              : wirePayload.attachmentMime,
            attachmentSize: wirePayload.encrypted
              ? undefined
              : wirePayload.attachmentSize,
            replyTo: wirePayload.encrypted ? undefined : wirePayload.replyTo,
            isSecret: wirePayload.encrypted ? undefined : wirePayload.isSecret,
            forwarded: wirePayload.encrypted ? undefined : wirePayload.forwarded,
            selfDestructSec: wirePayload.encrypted
              ? undefined
              : wirePayload.selfDestructSec,
            voiceEffect: wirePayload.encrypted
              ? undefined
              : wirePayload.voiceEffect,
            poll: wirePayload.encrypted ? undefined : wirePayload.poll,
            groupCode: wirePayload.groupCode,
            groupName: wirePayload.groupName,
            groupMembers: wirePayload.groupMembers,
          }),
        });
        await localPersistPromise;
        if (res.ok) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id && m.status === 'pending'
                ? { ...m, status: 'synced' }
                : m
            )
          );
          await updateMessageStatus(msg.id, 'synced');
          scheduleCloudBackup();
        } else {
          let errText = '';
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson?.error) errText = errJson.error;
          } catch {
            // ignore non-json error
          }
          if (errText && (res.status === 400 || res.status === 403 || res.status === 413)) {
            showNotice(errText);
          }
        }
      } catch {
        await localPersistPromise;
      } finally {
        inFlightRelayIdsRef.current.delete(msg.id);
      }
    } else {
      await localPersistPromise;
      showNotice('Enregistré hors ligne dans la file d’attente.');
    }
  };

  const handleSendMessage = async (mode: 'standard' | 'qr') => {
    if (!profile || !selectedContact) return;
    const trimmed = draftText.trim();
    if (!trimmed && !draftAttachment) return;

    const replyQuote: ReplyQuote | undefined = replyingTo
      ? {
          id: replyingTo.id,
          senderName:
            replyingTo.direction === 'outgoing'
              ? profile.name
              : selectedContact.name,
          preview:
            replyingTo.text ||
            (replyingTo.poll
              ? `📊 ${replyingTo.poll.question}`
              : replyingTo.attachmentType === 'audio'
              ? 'Mémo vocal'
              : replyingTo.attachmentType === 'video'
              ? 'Vidéo'
              : replyingTo.attachmentType === 'image'
              ? 'Image'
              : replyingTo.attachmentName ?? 'Fichier'),
        }
      : undefined;

    await dispatchOutgoingMessage({
      targetContact: selectedContact,
      text: trimmed,
      mode,
      replyQuote,
      attachment: draftAttachment,
      isSecret: composerMode === 'secret',
      selfDestructSec:
        composerMode === 'ephemeral' ? ephemeralDurationSec : undefined,
      clearComposer: true,
    });
  };

  const handleCreatePoll = async (poll: PollData) => {
    if (!selectedContact) return;
    setShowPollModal(false);
    await dispatchOutgoingMessage({
      targetContact: selectedContact,
      text: '',
      mode: 'standard',
      poll,
      clearComposer: false,
    });
  };

  const handleConfirmForward = async (targets: Contact[]) => {
    if (!forwardingMessage || targets.length === 0) return;
    const msgToForward = forwardingMessage;
    const attachment: DraftAttachment | null =
      msgToForward.attachmentData && msgToForward.attachmentType
        ? {
            type: msgToForward.attachmentType,
            data: msgToForward.attachmentData,
            name: msgToForward.attachmentName || 'fichier',
            mime: msgToForward.attachmentMime || '',
            size: msgToForward.attachmentSize || 0,
            voiceEffect: msgToForward.voiceEffect,
          }
        : null;
    const forwardedPoll: PollData | undefined = msgToForward.poll
      ? {
          question: msgToForward.poll.question,
          allowMultiple: msgToForward.poll.allowMultiple,
          options: msgToForward.poll.options.map((o) => ({
            id: o.id,
            label: o.label,
            votes: [],
          })),
        }
      : undefined;

    for (const target of targets) {
      await dispatchOutgoingMessage({
        targetContact: target,
        text: msgToForward.text,
        mode: 'standard',
        attachment,
        poll: forwardedPoll,
        forwarded: true,
        clearComposer: false,
      });
    }

    setForwardingMessage(null);
    if (targets.length === 1) {
      setSelectedContactId(targets[0].id);
      setActiveTab('chats');
      showNotice(t('forward.sent_one', { name: targets[0].name }));
    } else {
      showNotice(t('forward.sent_many', { count: targets.length }));
    }
  };

  const handleReplyToStatus = async (status: StatusItem, text: string) => {
    if (!profile) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    const authorUpper = status.authorCode.trim().toUpperCase();
    if (!authorUpper || authorUpper === profile.code.toUpperCase()) return;

    const existingContact = contacts.find(
      (c) => !c.isGroup && c.code.toUpperCase() === authorUpper
    );
    const targetContact: Contact = existingContact ?? {
      id: crypto.randomUUID(),
      code: authorUpper,
      name: status.authorName?.trim() || `Ondes-${authorUpper.slice(4)}`,
      isPremium: Boolean(status.authorPremium),
      lastMessageAt: Date.now(),
      unreadCount: 0,
    };

    const statusPreview =
      status.text?.trim() ||
      (status.mediaType === 'image'
        ? 'Statut photo'
        : status.mediaType === 'video'
        ? 'Statut vidéo'
        : status.mediaType === 'audio'
        ? 'Statut vocal'
        : 'Statut 24h');

    await dispatchOutgoingMessage({
      targetContact,
      text: trimmed,
      mode: 'standard',
      replyQuote: {
        id: `status:${status.id}`,
        senderName: `Statut · ${targetContact.name}`,
        preview: statusPreview.slice(0, 120),
      },
      clearComposer: false,
    });
    if (isOnline) {
      showNotice(`Réponse envoyée à ${targetContact.name}.`);
    }
  };

  const handleToggleReaction = async (targetMsg: ChatMessage, emoji: string) => {
    if (!profile) return;
    const myUpper = profile.code.toUpperCase();
    const nextReactions: Record<string, string[]> = {
      ...(targetMsg.reactions ?? {}),
    };
    const set = new Set(
      (nextReactions[emoji] ?? []).map((c) => c.toUpperCase()).filter(Boolean)
    );
    if (set.has(myUpper)) {
      set.delete(myUpper);
    } else {
      set.add(myUpper);
    }
    if (set.size === 0) {
      delete nextReactions[emoji];
    } else {
      nextReactions[emoji] = Array.from(set);
    }
    await saveMessage({ ...targetMsg, reactions: nextReactions });
    await reloadStore();

    const contact = contacts.find((c) => c.id === targetMsg.contactId);
    if (!contact) return;

    const reactionPayload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: `react-${crypto.randomUUID()}`,
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      createdAt: Date.now(),
      encrypted: false,
      text: '',
      reactionEvent: {
        targetMessageId: targetMsg.id,
        emoji,
      },
      groupCode: contact.isGroup ? contact.groupCode || contact.code : undefined,
      groupName: contact.isGroup ? contact.name : undefined,
      groupMembers: contact.isGroup ? contact.members : undefined,
    };

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(reactionPayload);
      } catch {
        // ignore
      }
    }

    const peerLink = peerLinksRef.current[contact.code];
    if (peerLink?.channel.readyState === 'open') {
      try {
        sendP2PPayload(peerLink.channel, reactionPayload);
      } catch {
        // ignore
      }
    }

    if (isOnline) {
      fetch('/api/relay/send', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          id: reactionPayload.id,
          senderCode: reactionPayload.senderCode,
          senderName: reactionPayload.senderName,
          recipientCode: reactionPayload.recipientCode,
          text: '',
          createdAt: reactionPayload.createdAt,
          encrypted: false,
          reactionEvent: reactionPayload.reactionEvent,
          groupCode: reactionPayload.groupCode,
          groupName: reactionPayload.groupName,
          groupMembers: reactionPayload.groupMembers,
        }),
      })
        .then(() => {
          scheduleCloudBackup();
        })
        .catch(() => {
          // ignore network error
        });
    }
  };

  const handleStartSelfDestruct = async (targetMsg: ChatMessage) => {
    if (!targetMsg.selfDestructSec || targetMsg.expiresAt) return;
    await saveMessage({
      ...targetMsg,
      expiresAt: Date.now() + targetMsg.selfDestructSec * 1000,
    });
    await reloadStore();
  };

  const handleJumpToMessage = (messageId: string) => {
    if (messageId.startsWith('status:')) {
      const statusId = messageId.slice('status:'.length);
      const found = statuses.find(
        (s) => s.id === statusId && s.expiresAt > Date.now()
      );
      if (found) {
        setViewingAuthorCode(found.authorCode.toUpperCase());
      } else {
        showNotice('Ce statut 24h a expiré ou a été supprimé.');
      }
      return;
    }
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleChangeContactTheme = async (tone: ChatThemeTone) => {
    if (!selectedContact) return;
    await saveContact({ ...selectedContact, themeTone: tone });
    await reloadStore();
    setShowThemePicker(false);
  };

  const handleChangeWallpaper = async (file: File) => {
    if (!selectedContact) return;
    try {
      const dataUrl = await compressWallpaperToDataUrl(file);
      await saveContact({ ...selectedContact, wallpaperData: dataUrl });
      await reloadStore();
      setShowThemePicker(false);
      showNotice('Fond d’écran appliqué localement pour cette discussion.');
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : 'Impossible d’utiliser cette image comme fond.'
      );
    }
  };

  const handleRemoveWallpaper = async () => {
    if (!selectedContact) return;
    await saveContact({ ...selectedContact, wallpaperData: undefined });
    await reloadStore();
    setShowThemePicker(false);
    showNotice('Fond d’écran personnalisé retiré.');
  };

  const handleTogglePinMessage = async (targetMsg: ChatMessage) => {
    if (!profile) return;
    const contact = contacts.find((c) => c.id === targetMsg.contactId);
    if (!contact) return;

    const nextPinned = contact.pinnedMessageId !== targetMsg.id;
    await saveContact({
      ...contact,
      pinnedMessageId: nextPinned ? targetMsg.id : undefined,
    });
    await reloadStore();
    showNotice(nextPinned ? 'Message épinglé en haut du fil.' : 'Message désépinglé.');

    const pinPayload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: `pin-${crypto.randomUUID()}`,
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      createdAt: Date.now(),
      encrypted: false,
      text: '',
      pinEvent: {
        targetMessageId: nextPinned ? targetMsg.id : null,
      },
      groupCode: contact.isGroup ? contact.groupCode || contact.code : undefined,
      groupName: contact.isGroup ? contact.name : undefined,
      groupMembers: contact.isGroup ? contact.members : undefined,
    };

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(pinPayload);
      } catch {
        // ignore
      }
    }

    const peerLink = peerLinksRef.current[contact.code];
    if (peerLink?.channel.readyState === 'open') {
      try {
        sendP2PPayload(peerLink.channel, pinPayload);
      } catch {
        // ignore
      }
    }

    if (isOnline) {
      fetch('/api/relay/send', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          id: pinPayload.id,
          senderCode: pinPayload.senderCode,
          senderName: pinPayload.senderName,
          recipientCode: pinPayload.recipientCode,
          text: '',
          createdAt: pinPayload.createdAt,
          encrypted: false,
          pinEvent: pinPayload.pinEvent,
          groupCode: pinPayload.groupCode,
          groupName: pinPayload.groupName,
          groupMembers: pinPayload.groupMembers,
        }),
      })
        .then(() => {
          scheduleCloudBackup();
        })
        .catch(() => {
          // ignore network error
        });
    }
  };

  const handleVotePoll = async (targetMsg: ChatMessage, optionId: string) => {
    if (!profile || !targetMsg.poll || targetMsg.deletedForEveryone) return;
    const myUpper = profile.code.toUpperCase();
    const allowMultiple = Boolean(targetMsg.poll.allowMultiple);
    const nextPoll: PollData = {
      ...targetMsg.poll,
      options: targetMsg.poll.options.map((opt) => {
        const set = new Set((opt.votes ?? []).map((c) => c.toUpperCase()));
        if (opt.id === optionId) {
          if (set.has(myUpper)) {
            set.delete(myUpper);
          } else {
            set.add(myUpper);
          }
        } else if (!allowMultiple) {
          set.delete(myUpper);
        }
        return { ...opt, votes: Array.from(set) };
      }),
    };

    await saveMessage({ ...targetMsg, poll: nextPoll });
    await reloadStore();

    const contact = contacts.find((c) => c.id === targetMsg.contactId);
    if (!contact) return;

    const votePayload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: `vote-${crypto.randomUUID()}`,
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      createdAt: Date.now(),
      encrypted: false,
      text: '',
      pollVoteEvent: {
        targetMessageId: targetMsg.id,
        optionId,
      },
      groupCode: contact.isGroup ? contact.groupCode || contact.code : undefined,
      groupName: contact.isGroup ? contact.name : undefined,
      groupMembers: contact.isGroup ? contact.members : undefined,
    };

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(votePayload);
      } catch {
        // ignore
      }
    }

    const peerLink = peerLinksRef.current[contact.code];
    if (peerLink?.channel.readyState === 'open') {
      try {
        sendP2PPayload(peerLink.channel, votePayload);
      } catch {
        // ignore
      }
    }

    if (isOnline) {
      fetch('/api/relay/send', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          id: votePayload.id,
          senderCode: votePayload.senderCode,
          senderName: votePayload.senderName,
          recipientCode: votePayload.recipientCode,
          text: '',
          createdAt: votePayload.createdAt,
          encrypted: false,
          pollVoteEvent: votePayload.pollVoteEvent,
          groupCode: votePayload.groupCode,
          groupName: votePayload.groupName,
          groupMembers: votePayload.groupMembers,
        }),
      })
        .then(() => {
          scheduleCloudBackup();
        })
        .catch(() => {
          // ignore network error
        });
    }
  };

  const handleStartEditMessage = (targetMsg: ChatMessage) => {
    if (targetMsg.direction !== 'outgoing' || targetMsg.deletedForEveryone || targetMsg.poll) {
      return;
    }
    setReplyingTo(null);
    setEditingMessage(targetMsg);
    setDraftText(targetMsg.text);
  };

  const handleCancelEditMessage = () => {
    setEditingMessage(null);
    setDraftText(
      selectedContact ? draftsByContact[selectedContact.id] ?? '' : ''
    );
  };

  const handleSaveEditedMessage = async () => {
    if (!profile || !editingMessage) return;
    const trimmed = draftText.trim();
    if (!trimmed) {
      showNotice('Le message modifié ne peut pas être vide.');
      return;
    }
    if (trimmed === editingMessage.text.trim()) {
      handleCancelEditMessage();
      return;
    }

    const editedAt = Date.now();
    const targetMsg = editingMessage;
    await saveMessage({
      ...targetMsg,
      text: trimmed,
      editedAt,
    });
    setEditingMessage(null);
    setShowComposerTools(false);
    setShowEmojiPicker(false);
    setDraftText(
      selectedContact ? draftsByContact[selectedContact.id] ?? '' : ''
    );
    await reloadStore();
    showNotice('Message modifié.');

    const contact = contacts.find((c) => c.id === targetMsg.contactId);
    if (!contact) return;

    let editEventPayload: NonNullable<MessageCapsulePayload['editEvent']> = {
      targetMessageId: targetMsg.id,
      newText: trimmed,
      editedAt,
    };
    if (contact.passphrase) {
      const enc = await encryptText(trimmed, contact.passphrase);
      editEventPayload = {
        targetMessageId: targetMsg.id,
        newText: '',
        editedAt,
        encrypted: true,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        salt: enc.salt,
      };
    }

    const wireEdit: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: `edit-${crypto.randomUUID()}`,
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      createdAt: editedAt,
      encrypted: false,
      text: '',
      editEvent: editEventPayload,
      groupCode: contact.isGroup ? contact.groupCode || contact.code : undefined,
      groupName: contact.isGroup ? contact.name : undefined,
      groupMembers: contact.isGroup ? contact.members : undefined,
    };

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(wireEdit);
      } catch {
        // ignore
      }
    }

    const peerLink = peerLinksRef.current[contact.code];
    if (peerLink?.channel.readyState === 'open') {
      try {
        sendP2PPayload(peerLink.channel, wireEdit);
      } catch {
        // ignore
      }
    }

    if (isOnline) {
      fetch('/api/relay/send', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          id: wireEdit.id,
          senderCode: wireEdit.senderCode,
          senderName: wireEdit.senderName,
          recipientCode: wireEdit.recipientCode,
          text: '',
          createdAt: wireEdit.createdAt,
          encrypted: false,
          editEvent: wireEdit.editEvent,
          groupCode: wireEdit.groupCode,
          groupName: wireEdit.groupName,
          groupMembers: wireEdit.groupMembers,
        }),
      })
        .then(() => {
          scheduleCloudBackup();
        })
        .catch(() => {
          // ignore network error
        });
    }
  };

  const handleDeleteMessageForEveryone = async (targetMsg: ChatMessage) => {
    if (!profile || targetMsg.direction !== 'outgoing') return;
    if (editingMessage?.id === targetMsg.id) {
      handleCancelEditMessage();
    }
    if (replyingTo?.id === targetMsg.id) {
      setReplyingTo(null);
    }

    await saveMessage({
      ...targetMsg,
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
    });

    const contact = contacts.find((c) => c.id === targetMsg.contactId);
    if (contact?.pinnedMessageId === targetMsg.id) {
      await saveContact({ ...contact, pinnedMessageId: undefined });
    }
    await reloadStore();
    showNotice('Message supprimé pour tout le monde.');

    if (!contact) return;

    const deletePayload: MessageCapsulePayload = {
      v: 1,
      kind: 'msg',
      id: `del-${crypto.randomUUID()}`,
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      createdAt: Date.now(),
      encrypted: false,
      text: '',
      deleteEvent: {
        targetMessageId: targetMsg.id,
        deletedAt: Date.now(),
      },
      groupCode: contact.isGroup ? contact.groupCode || contact.code : undefined,
      groupName: contact.isGroup ? contact.name : undefined,
      groupMembers: contact.isGroup ? contact.members : undefined,
    };

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage(deletePayload);
      } catch {
        // ignore
      }
    }

    const peerLink = peerLinksRef.current[contact.code];
    if (peerLink?.channel.readyState === 'open') {
      try {
        sendP2PPayload(peerLink.channel, deletePayload);
      } catch {
        // ignore
      }
    }

    if (isOnline) {
      fetch('/api/relay/send', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          id: deletePayload.id,
          senderCode: deletePayload.senderCode,
          senderName: deletePayload.senderName,
          recipientCode: deletePayload.recipientCode,
          text: '',
          createdAt: deletePayload.createdAt,
          encrypted: false,
          deleteEvent: deletePayload.deleteEvent,
          groupCode: deletePayload.groupCode,
          groupName: deletePayload.groupName,
          groupMembers: deletePayload.groupMembers,
        }),
      })
        .then(() => {
          scheduleCloudBackup();
        })
        .catch(() => {
          // ignore network error
        });
    }
  };

  const handleDraftTextChange = (nextVal: string) => {
    setDraftText(nextVal);
    if (!selectedContact || !profile) return;
    if (!editingMessage) {
      const cId = selectedContact.id;
      setDraftsByContact((prev) => {
        const next = { ...prev };
        if (nextVal.length > 0) {
          next[cId] = nextVal;
        } else {
          delete next[cId];
        }
        persistDraftsToStorage(next);
        return next;
      });
    }
    const targetCode = (selectedContact.groupCode || selectedContact.code)
      .trim()
      .toUpperCase();
    if (!targetCode || targetCode === 'OND-GUIDE') return;
    const isGroup = Boolean(selectedContact.isGroup);

    const sendTyping = (isTyping: boolean) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      try {
        wsRef.current.send(
          JSON.stringify({
            type: 'chat:typing',
            ...(isGroup ? { groupCode: targetCode } : { toCode: targetCode }),
            isTyping,
          })
        );
      } catch {
        // ignore socket error
      }
    };

    if (nextVal.trim().length > 0) {
      const now = Date.now();
      if (
        typingTargetRef.current?.code !== targetCode ||
        now - lastTypingSentAtRef.current > 1800
      ) {
        lastTypingSentAtRef.current = now;
        typingTargetRef.current = { code: targetCode, isGroup };
        sendTyping(true);
      }
      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
      }
      typingIdleTimerRef.current = window.setTimeout(() => {
        sendTyping(false);
        typingTargetRef.current = null;
        typingIdleTimerRef.current = null;
      }, 2200);
    } else if (typingTargetRef.current) {
      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      sendTyping(false);
      typingTargetRef.current = null;
    }
  };

  const handleJumpToSearchMatch = (direction: -1 | 1) => {
    if (threadSearchMatches.length === 0) return;
    const nextIdx =
      (activeSearchMatchIdx + direction + threadSearchMatches.length) %
      threadSearchMatches.length;
    setActiveSearchMatchIdx(nextIdx);
    const targetId = threadSearchMatches[nextIdx];
    const el = document.getElementById(`msg-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handlePublishStatus = async (data: {
    text: string;
    bgTone: StatusBgTone;
    mediaType?: 'image' | 'audio' | 'video';
    mediaData?: string;
    mediaMime?: string;
    shareAsQR?: boolean;
  }) => {
    if (!profile) return;
    const now = Date.now();
    const authorCode = profile.code.toUpperCase();
    const item: StatusItem = {
      id: crypto.randomUUID(),
      authorCode,
      authorName: profile.name,
      authorPremium: Boolean(profile.isPremium),
      text: data.text,
      mediaType: data.mediaType,
      mediaData: data.mediaData,
      mediaMime: data.mediaMime,
      bgTone: data.bgTone,
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      syncStatus: data.shareAsQR ? 'sent_qr' : 'pending',
    };

    await saveStatus(item);
    setShowCreateStatus(false);
    await reloadStore();

    const statusPayload: StatusCapsulePayload = {
      v: 1,
      kind: 'status',
      id: item.id,
      authorCode: item.authorCode,
      authorName: item.authorName,
      authorPremium: Boolean(profile.isPremium),
      text: item.text,
      bgTone: item.bgTone,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
    };

    if (!item.mediaData && broadcastRef.current) {
      broadcastRef.current.postMessage(statusPayload);
    }

    if (!item.mediaData) {
      for (const link of Object.values(peerLinksRef.current)) {
        if (link.channel.readyState === 'open') {
          try {
            sendP2PPayload(link.channel, statusPayload);
          } catch {
            // ignore peer error
          }
        }
      }
    }

    if (data.shareAsQR) {
      setQrDisplay({
        title: `Statut 24h de ${profile.name}`,
        subtitle: 'Valable 24 heures · Scannable sans internet',
        capsule: encodeStatusCapsule(statusPayload),
      });
      return;
    }

    if (isOnline) {
      try {
        const res = await fetch('/api/statuses', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            ...item,
            authorPremium: Boolean(profile.isPremium || item.authorPremium),
          }),
        });
        if (res.ok) {
          await saveStatus({ ...item, syncStatus: 'synced' });
          await reloadStore();
          showNotice('Statut 24h publié et synchronisé.');
        } else {
          void syncPendingMessages(true);
          showNotice('Statut 24h enregistré · synchronisation en cours.');
        }
      } catch {
        void syncPendingMessages(true);
        showNotice('Statut 24h enregistré · synchronisation en attente.');
      }
    } else {
      showNotice('Statut 24h enregistré hors ligne.');
    }
  };

  const handleDeleteStatus = async (statusId: string) => {
    await deleteStatus(statusId);
    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage({
          __ondesStatusDelete: true,
          statusId,
        });
      } catch {
        // ignore broadcast error
      }
    }
    if (isOnline && profile) {
      fetch(
        `/api/statuses/${encodeURIComponent(statusId)}?code=${encodeURIComponent(
          profile.code
        )}`,
        {
          method: 'DELETE',
          headers: buildApiHeaders(false, profile.syncKey),
        }
      ).catch(() => {
        // ignore network error
      });
    }
    await reloadStore();
    showNotice('Statut supprimé.');
  };

  const handleToggleStatusLike = async (status: StatusItem) => {
    if (!profile) return;
    const myUpper = profile.code.toUpperCase();
    const existing = new Set(
      (status.likes ?? []).map((c) => c.toUpperCase()).filter(Boolean)
    );
    if (existing.has(myUpper)) {
      existing.delete(myUpper);
    } else {
      existing.add(myUpper);
    }
    const optimisticLikes = Array.from(existing);
    await saveStatus({ ...status, likes: optimisticLikes });
    await reloadStore();

    if (broadcastRef.current) {
      try {
        broadcastRef.current.postMessage({
          __ondesStatusLike: true,
          statusId: status.id,
          likes: optimisticLikes,
        });
      } catch {
        // ignore broadcast error
      }
    }

    if (isOnline) {
      try {
        const res = await fetch(
          `/api/statuses/${encodeURIComponent(status.id)}/like`,
          {
            method: 'POST',
            headers: buildApiHeaders(true, profile.syncKey),
            body: JSON.stringify({
              authorCode: status.authorCode,
              likerCode: profile.code,
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; likes?: string[] };
          if (data.ok && Array.isArray(data.likes)) {
            await saveStatus({ ...status, likes: data.likes });
            await reloadStore();
          }
        }
      } catch {
        // ignore transient network error; local optimistic state stays saved
      }
    }
  };

  const handleViewStatus = useCallback(
    async (status: StatusItem) => {
      if (!profile || !isOnline) return;
      if (status.authorCode.toUpperCase() === profile.code.toUpperCase()) return;
      try {
        const res = await fetch(
          `/api/statuses/${encodeURIComponent(status.id)}/view`,
          {
            method: 'POST',
            headers: buildApiHeaders(true, profile.syncKey),
            body: JSON.stringify({
              authorCode: status.authorCode,
              viewerCode: profile.code,
              viewerName: profile.name,
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            views?: StatusItem['views'];
          };
          if (data.ok && Array.isArray(data.views)) {
            await saveStatus({ ...status, views: data.views });
            await reloadStore();
          }
        }
      } catch {
        // ignore transient network error
      }
    },
    [buildApiHeaders, isOnline, profile, reloadStore]
  );

  const handleLinkAccount = async (
    code: string,
    syncKey: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!profile) return { ok: false, error: 'Profil non initialisé.' };
    if (!isOnline) {
      return {
        ok: false,
        error:
          'Une connexion internet est requise pour récupérer l’historique d’un compte existant.',
      };
    }

    const normalizedCode = code.trim().toUpperCase();
    const normalizedSyncKey = syncKey.trim().toUpperCase();

    try {
      const res = await fetch('/api/accounts/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: normalizedCode,
          syncKey: normalizedSyncKey,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        profile?: {
          code: string;
          name: string;
          nameUpdatedAt?: number;
          syncKey: string;
          isPremium?: boolean;
          certExpired?: boolean;
          badgeVisible?: boolean;
          certificationMethod?: 'passcode' | 'mobile_money' | null;
          premiumExpiresAt?: number | null;
          appTheme?: string;
          avatarData?: string;
          premiumRequest?: UserProfile['premiumRequest'] | null;
        };
        contacts?: Contact[];
        messages?: ChatMessage[];
        statuses?: StatusItem[];
        serverTime?: number;
      };
      if (!res.ok || !data.profile) {
        return {
          ok: false,
          error: data.error ?? 'Impossible de lier ce compte.',
        };
      }

      const linkedCertMethod = data.profile.certificationMethod ?? undefined;
      const keepSameLocalCert = Boolean(
        !data.profile.certExpired &&
          !linkedCertMethod &&
          profile.code.toUpperCase() === data.profile.code.toUpperCase() &&
          profile.certificationMethod &&
          (!profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now())
      );
      const effectiveMethod =
        linkedCertMethod ?? (keepSameLocalCert ? profile.certificationMethod : undefined);
      const effectivePremium = linkedCertMethod
        ? data.profile.badgeVisible ?? Boolean(data.profile.isPremium)
        : keepSameLocalCert
        ? Boolean(profile.isPremium)
        : false;
      const effectiveExpires = linkedCertMethod
        ? data.profile.premiumExpiresAt ?? undefined
        : keepSameLocalCert
        ? profile.premiumExpiresAt
        : undefined;

      const linkedProfile: UserProfile = {
        ...profile,
        code: data.profile.code,
        name:
          !isPlaceholderOndesName(data.profile.name) ||
          isPlaceholderOndesName(profile.name)
            ? data.profile.name
            : profile.name,
        nameUpdatedAt:
          data.profile.nameUpdatedAt ?? profile.nameUpdatedAt ?? Date.now(),
        syncKey: data.profile.syncKey,
        avatarData: data.profile.avatarData || profile.avatarData,
        isPremium: effectivePremium,
        certificationMethod: effectiveMethod,
        premiumExpiresAt: effectiveExpires,
        appTheme:
          effectiveMethod && isAppThemeId(data.profile.appTheme)
            ? data.profile.appTheme
            : effectiveMethod && profile.appTheme && isAppThemeId(profile.appTheme)
            ? profile.appTheme
            : 'emerald',
        premiumRequest: data.profile.premiumRequest ?? undefined,
        lastInboxSync: 0,
        lastAccountSync: data.serverTime ?? Date.now(),
      };
      syncKeyRef.current = linkedProfile.syncKey;
      lastFullAccountSyncRef.current = 0;
      lastCloudBackupAtRef.current = 0;
      await saveProfile(linkedProfile);
      setProfile(linkedProfile);
      await mergeSyncedAccountState({
        contacts: data.contacts ?? [],
        messages: data.messages ?? [],
        statuses: data.statuses ?? [],
      });
      await reloadStore();
      window.setTimeout(() => {
        void syncPendingMessagesRef.current(true);
      }, 60);
      showNotice(`Compte ${linkedProfile.name} (${linkedProfile.code}) synchronisé.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erreur réseau pendant la liaison.' };
    }
  };

  const handleSaveProfileName = async (
    newName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!profile) return { ok: false, error: 'Profil indisponible.' };
    const trimmed = newName.trim();
    const norm = normalizeAccountName(trimmed);

    const localCollision = contacts.find(
      (c) =>
        c.code.toUpperCase() !== profile.code.toUpperCase() &&
        normalizeAccountName(c.name) === norm
    );
    if (localCollision) {
      return {
        ok: false,
        error: `Ce nom est déjà utilisé par votre contact ${localCollision.code}.`,
      };
    }

    if (isOnline) {
      try {
        const res = await fetch('/api/accounts/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: profile.code,
            name: trimmed,
            syncKey: profile.syncKey,
            isPremium: Boolean(profile.isPremium),
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          return {
            ok: false,
            error: data.error ?? 'Ce nom est déjà utilisé.',
          };
        }
      } catch {
        return {
          ok: false,
          error: 'Impossible de vérifier le nom en ligne pour le moment.',
        };
      }
    }

    const updated: UserProfile = {
      ...profile,
      name: trimmed,
      nameUpdatedAt: Date.now(),
    };
    await saveProfile(updated);
    setProfile(updated);
    if (firebaseUser && isUserVerifiedForCloud(firebaseUser) && isOnline) {
      updateCloudDisplayName(firebaseUser, trimmed).catch(() => {
        // Cloud update failed non-fatally
      });
    }
    try {
      localStorage.setItem(
        `${MONTHLY_USERNAME_ALERT_PREFIX}${updated.code.toUpperCase()}`,
        String(Date.now())
      );
    } catch {
      // ignore storage restriction
    }
    setShowMonthlyUsernameAlert(false);
    showNotice('Nom unique enregistré.');
    return { ok: true };
  };

  const handleCompleteSignupUsername = async (
    newName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await handleSaveProfileName(newName);
    if (!res.ok) return res;
    try {
      localStorage.removeItem(PENDING_USERNAME_CODE_KEY);
    } catch {
      // ignore storage restriction
    }
    setPendingUsernameSetupCode(null);
    return { ok: true };
  };

  const handleSetPremium = useCallback(
    async (
      enabled: boolean,
      meta?: Partial<
        Pick<
          UserProfile,
          'certificationMethod' | 'premiumExpiresAt' | 'premiumRequest'
        >
      >
    ) => {
      if (!profile) return;
      const updated: UserProfile = {
        ...profile,
        isPremium: enabled,
        premiumSince: enabled
          ? profile.premiumSince ?? Date.now()
          : profile.premiumSince,
        ...(meta ?? {}),
      };
      await saveProfile(updated);
      setProfile(updated);

      if (isOnline) {
        fetch('/api/accounts/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: updated.code,
            name: updated.name,
            syncKey: updated.syncKey,
            isPremium: enabled,
          }),
        }).catch(() => {
          // ignore network failure
        });
        if (firebaseUser && isUserVerifiedForCloud(firebaseUser)) {
          updateCloudPremiumStatus(firebaseUser, enabled).catch(() => {
            // ignore non-fatal firestore update error
          });
        }
      }

      showNotice(
        enabled
          ? 'Ondes Premium activé · Badge certifié affiché à côté de votre nom.'
          : 'Badge certifié masqué.'
      );
    },
    [firebaseUser, isOnline, profile, showNotice]
  );

  const handleVerifyCertificationPasscode = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) {
        return { ok: false, error: 'Profil non chargé.' };
      }
      if (!isOnline) {
        return {
          ok: false,
          error: 'Connexion internet requise pour vérifier le code de certification.',
        };
      }
      try {
        const resp = await fetch('/api/premium/verify-code', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            code: profile.code,
            passcode,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          error?: string;
        };
        if (!resp.ok || !data.ok) {
          return {
            ok: false,
            error:
              data.error ??
              'Code de certification incorrect. Réglez 1 500 FCFA/mois via Mobile Money au +242 06 428 33 08.',
          };
        }
        await handleSetPremium(true, {
          certificationMethod: 'passcode',
          premiumExpiresAt: undefined,
          premiumRequest: undefined,
        });
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Impossible de contacter le serveur de certification.',
        };
      }
    },
    [buildApiHeaders, handleSetPremium, isOnline, profile]
  );

  const handleSubmitMobileMoneyRequest = useCallback(
    async (
      payerPhone: string,
      transactionRef: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) {
        return { ok: false, error: 'Profil non chargé.' };
      }
      if (!isOnline) {
        return {
          ok: false,
          error: 'Connexion internet requise pour enregistrer la demande.',
        };
      }
      try {
        const resp = await fetch('/api/premium/mobile-money-request', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            code: profile.code,
            name: profile.name,
            payerPhone,
            transactionRef,
          }),
        });
        const data = (await resp.json()) as {
          ok?: boolean;
          error?: string;
          request?: UserProfile['premiumRequest'];
        };
        if (!resp.ok || !data.ok || !data.request) {
          return {
            ok: false,
            error: data.error ?? 'Impossible d’enregistrer le paiement.',
          };
        }
        const updated: UserProfile = {
          ...profile,
          premiumRequest: data.request,
        };
        await saveProfile(updated);
        setProfile(updated);
        showNotice(
          'Demande Mobile Money envoyée · En attente de validation.'
        );
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Erreur réseau lors de l’envoi de la demande.',
        };
      }
    },
    [buildApiHeaders, isOnline, profile, showNotice]
  );

  const handleRefreshCertificationStatus = useCallback(async () => {
    if (!profile || !isOnline) return;
    try {
      const resp = await fetch(
        `/api/premium/status?code=${encodeURIComponent(profile.code)}`,
        { headers: buildApiHeaders(false, profile.syncKey) }
      );
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        isPremium?: boolean;
        certExpired?: boolean;
        certRevoked?: boolean;
        badgeVisible?: boolean;
        certificationMethod?: 'passcode' | 'mobile_money' | null;
        premiumExpiresAt?: number | null;
        request?: UserProfile['premiumRequest'] | null;
      };

      const nextRequest = data.request ?? profile.premiumRequest;
      const requestChanged =
        JSON.stringify(nextRequest ?? null) !==
        JSON.stringify(profile.premiumRequest ?? null);

      if (data.isPremium && data.certificationMethod) {
        const targetBadgeVisible = data.badgeVisible ?? true;
        const targetExpires = data.premiumExpiresAt ?? undefined;
        const needsUpdate =
          profile.certificationMethod !== data.certificationMethod ||
          profile.premiumExpiresAt !== targetExpires ||
          profile.isPremium !== targetBadgeVisible ||
          requestChanged;

        if (needsUpdate) {
          const wasCertified = Boolean(
            profile.certificationMethod &&
              (!profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now())
          );
          if (!wasCertified) {
            await handleSetPremium(targetBadgeVisible, {
              certificationMethod: data.certificationMethod,
              premiumExpiresAt: targetExpires,
              premiumRequest: nextRequest,
            });
          } else {
            const updated: UserProfile = {
              ...profile,
              isPremium: targetBadgeVisible,
              certificationMethod: data.certificationMethod,
              premiumExpiresAt: targetExpires,
              premiumRequest: nextRequest,
            };
            await saveProfile(updated);
            setProfile(updated);
          }
        }
        return;
      }

      const localMomoExpired = Boolean(
        profile.certificationMethod === 'mobile_money' &&
          profile.premiumExpiresAt &&
          profile.premiumExpiresAt <= Date.now()
      );
      const shouldRevoke = Boolean(
        data.certExpired ||
          data.certRevoked ||
          localMomoExpired ||
          (data.request?.status === 'rejected' &&
            profile.certificationMethod === 'mobile_money' &&
            !profile.isPremium)
      );

      if (shouldRevoke) {
        const updated: UserProfile = {
          ...profile,
          isPremium: false,
          certificationMethod: undefined,
          premiumExpiresAt: undefined,
          appTheme: 'emerald',
          premiumRequest: nextRequest,
        };
        await saveProfile(updated);
        setProfile(updated);
      } else if (requestChanged) {
        const updated: UserProfile = {
          ...profile,
          premiumRequest: nextRequest,
        };
        await saveProfile(updated);
        setProfile(updated);
      }
    } catch {
      // ignore non-fatal check error
    }
  }, [buildApiHeaders, handleSetPremium, isOnline, profile]);

  const handleToggleBadgeVisibility = useCallback(
    async (visible: boolean) => {
      if (!profile) return;
      const isNotExpired =
        !profile.premiumExpiresAt || profile.premiumExpiresAt > Date.now();
      if (visible && (!profile.certificationMethod || !isNotExpired)) {
        showNotice(
          'Certification requise (code ou 1 500 FCFA/mois via Mobile Money).'
        );
        return;
      }
      await handleSetPremium(visible);
    },
    [handleSetPremium, profile, showNotice]
  );

  const handleChangeAppTheme = useCallback(
    async (
      themeId: AppThemeId
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) {
        return { ok: false, error: 'Profil non chargé.' };
      }
      if (themeId !== 'emerald' && !isPremiumCertified) {
        return {
          ok: false,
          error:
            'Activez Ondes Premium pour personnaliser le thème de l’application.',
        };
      }

      const updated: UserProfile = {
        ...profile,
        appTheme: themeId,
      };
      await saveProfile(updated);
      setProfile(updated);

      if (isOnline) {
        fetch('/api/premium/theme', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            code: profile.code,
            appTheme: themeId,
          }),
        }).catch(() => {
          // ignore offline/transient network error; local preference saved
        });
      }

      const meta = getAppThemeMeta(themeId);
      showNotice(`Thème « ${meta.label} » appliqué.`);
      return { ok: true };
    },
    [buildApiHeaders, isOnline, isPremiumCertified, profile, showNotice]
  );

  const handleDismissNotifPrompt = useCallback(() => {
    setNotifPromptDismissed(true);
    try {
      localStorage.setItem('ondes_notif_prompt_dismissed_v1', '1');
    } catch {
      // ignore storage restriction
    }
  }, []);

  const handleToggleNotifications = async () => {
    if (!profile) return;
    const currentlyEnabled = profile.notificationsEnabled ?? true;
    if (!currentlyEnabled || notificationPermission !== 'granted') {
      const perm = await requestAppNotifications();
      setNotificationPermission(perm);
      if (perm !== 'default') {
        handleDismissNotifPrompt();
      }
      const updated: UserProfile = {
        ...profile,
        notificationsEnabled: true,
      };
      await saveProfile(updated);
      setProfile(updated);
      playNotifySound('receipt');
      if (perm === 'granted' && isOnline) {
        const subOk = await subscribeToWebPush(
          updated.code,
          updated.syncKey,
          authToken
        );
        setPushSubscribed(subOk);
      }
      showNotice(
        perm === 'granted'
          ? 'Notifications et Push arrière-plan activés.'
          : 'Alertes sonores activées dans Ondes (autorisez le navigateur pour les alertes système).'
      );
      return;
    }

    const updated: UserProfile = {
      ...profile,
      notificationsEnabled: false,
    };
    await saveProfile(updated);
    setProfile(updated);
    if (isOnline) {
      await unsubscribeFromWebPush(updated.code, updated.syncKey, authToken);
      setPushSubscribed(false);
    }
    showNotice('Notifications mises en pause.');
  };

  const handleToggleEcoMode = useCallback(() => {
    setEcoMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ondes_eco_mode', next ? '1' : '0');
      } catch {
        // ignore storage restriction
      }
      if (profile) {
        const updated: UserProfile = {
          ...profile,
          ecoMode: next,
        };
        setProfile(updated);
        void saveProfile(updated);
      }
      showNotice(
        next
          ? 'Mode Ultra-Éco activé : consommation internet réduite au minimum.'
          : 'Mode Ultra-Éco désactivé.'
      );
      return next;
    });
  }, [profile, showNotice]);

  const handleTestWebPush = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (!profile || !isOnline) {
      return { ok: false, error: 'Connexion internet requise.' };
    }
    if (!pushSubscribed) {
      const subOk = await subscribeToWebPush(
        profile.code,
        profile.syncKey,
        authToken
      );
      setPushSubscribed(subOk);
      if (!subOk) {
        return { ok: false, error: 'Autorisez les notifications du navigateur.' };
      }
    }
    return sendTestWebPush(profile.code, profile.syncKey, authToken);
  }, [authToken, isOnline, profile, pushSubscribed]);

  const startCall = async (contact: Contact, mediaKind: CallMediaKind) => {
    if (!profile) return;
    if (activeCallRef.current && activeCallRef.current.status !== 'ended') {
      showNotice('Un appel est déjà en cours.');
      return;
    }
    if (callEndCloseTimerRef.current !== null) {
      window.clearTimeout(callEndCloseTimerRef.current);
      callEndCloseTimerRef.current = null;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      showNotice("Votre navigateur ne supporte pas les appels audio/vidéo.");
      return;
    }

    const callId = crypto.randomUUID();
    const peerUpper = contact.code.toUpperCase();
    const session: ActiveCallSession = {
      callId,
      peerCode: peerUpper,
      peerName: contact.name,
      peerPremium: contact.isPremium,
      mediaKind,
      direction: 'outgoing',
      status: 'ringing',
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mediaKind === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      activeCallMetaRef.current = {
        callId,
        peerCode: peerUpper,
        peerName: contact.name,
        peerPremium: contact.isPremium,
        mediaKind,
        direction: 'outgoing',
        startedAt: Date.now(),
      };
      setActiveCall(session);

      const pc = createCallPeerConnection(callId, contact.code, mediaKind);
      if (pc) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      startCallRingtone('outgoing');

      sendCallSignal({
        id: crypto.randomUUID(),
        callId,
        kind: 'invite',
        mediaKind,
        fromCode: profile.code,
        fromName: profile.name,
        fromPremium: Boolean(profile.isPremium),
        toCode: peerUpper,
        createdAt: Date.now(),
      });

      if (callRingTimeoutRef.current !== null) {
        window.clearTimeout(callRingTimeoutRef.current);
      }
      callRingTimeoutRef.current = window.setTimeout(() => {
        callRingTimeoutRef.current = null;
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId || cur.status !== 'ringing') {
          return;
        }
        stopRingtone();
        sendCallSignal({
          id: crypto.randomUUID(),
          callId,
          kind: 'hangup',
          reason: 'no_answer',
          mediaKind,
          fromCode: profile.code,
          fromName: profile.name,
          fromPremium: Boolean(profile.isPremium),
          toCode: peerUpper,
          createdAt: Date.now(),
        });
        cleanupCallMedia();
        finalizeCallMetaOutcome(callId, 'no_answer', { seen: true });
        setActiveCall({
          ...cur,
          status: 'ended',
          errorMessage: 'Sans réponse',
        });
        showNotice('Appel sans réponse.');
        callEndCloseTimerRef.current = window.setTimeout(() => {
          callEndCloseTimerRef.current = null;
          setActiveCall((prev) => (prev?.callId === callId ? null : prev));
        }, 2400);
      }, CALL_RING_TIMEOUT_MS);
    } catch {
      activeCallMetaRef.current = null;
      cleanupCallMedia();
      setActiveCall(null);
      showNotice(
        mediaKind === 'video'
          ? 'Autorisez l’accès au micro et à la caméra pour passer un appel vidéo.'
          : 'Autorisez l’accès au microphone pour passer un appel vocal.'
      );
    }
  };

  const handleAcceptIncomingCall = async () => {
    const cur = activeCallRef.current;
    if (!cur || !profile) return;
    stopRingtone();
    if (callRingTimeoutRef.current !== null) {
      window.clearTimeout(callRingTimeoutRef.current);
      callRingTimeoutRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: cur.mediaKind === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      if (
        activeCallMetaRef.current &&
        activeCallMetaRef.current.callId === cur.callId &&
        !activeCallMetaRef.current.connectedAt
      ) {
        activeCallMetaRef.current.connectedAt = Date.now();
      }
      setActiveCall((prev) =>
        prev && prev.callId === cur.callId
          ? { ...prev, status: 'connecting' }
          : prev
      );

      const pc = createCallPeerConnection(cur.callId, cur.peerCode, cur.mediaKind);
      if (pc) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      sendCallSignal({
        id: crypto.randomUUID(),
        callId: cur.callId,
        kind: 'accept',
        mediaKind: cur.mediaKind,
        fromCode: profile.code,
        fromName: profile.name,
        fromPremium: Boolean(profile.isPremium),
        toCode: cur.peerCode,
        createdAt: Date.now(),
      });
    } catch {
      handleRejectIncomingCall();
      showNotice("Impossible d'accéder au microphone ou à la caméra.");
    }
  };

  const handleRejectIncomingCall = () => {
    const cur = activeCallRef.current;
    if (cur && profile) {
      finalizeCallMetaOutcome(cur.callId, 'rejected', { seen: true });
      sendCallSignal({
        id: crypto.randomUUID(),
        callId: cur.callId,
        kind: 'reject',
        reason: 'rejected',
        mediaKind: cur.mediaKind,
        fromCode: profile.code,
        fromName: profile.name,
        fromPremium: Boolean(profile.isPremium),
        toCode: cur.peerCode,
        createdAt: Date.now(),
      });
    }
    cleanupCallMedia();
    setActiveCall(null);
  };

  const handleHangupCall = () => {
    const cur = activeCallRef.current;
    if (cur?.status === 'ended') {
      if (callEndCloseTimerRef.current !== null) {
        window.clearTimeout(callEndCloseTimerRef.current);
        callEndCloseTimerRef.current = null;
      }
      cleanupCallMedia();
      setActiveCall(null);
      return;
    }
    if (cur && profile) {
      const meta = activeCallMetaRef.current;
      const connectedAt =
        meta && meta.callId === cur.callId ? meta.connectedAt : undefined;
      const wasConnected = Boolean(cur.status === 'connected' || connectedAt);
      const durationSec = connectedAt
        ? Math.max(1, Math.round((Date.now() - connectedAt) / 1000))
        : undefined;
      finalizeCallMetaOutcome(
        cur.callId,
        wasConnected
          ? cur.direction === 'incoming'
            ? 'received'
            : 'outgoing_answered'
          : cur.direction === 'incoming'
          ? 'missed'
          : 'no_answer',
        { durationSec, seen: true }
      );
      sendCallSignal({
        id: crypto.randomUUID(),
        callId: cur.callId,
        kind: 'hangup',
        reason: wasConnected ? 'hangup' : 'cancelled',
        durationSec,
        mediaKind: cur.mediaKind,
        fromCode: profile.code,
        fromName: profile.name,
        fromPremium: Boolean(profile.isPremium),
        toCode: cur.peerCode,
        createdAt: Date.now(),
      });
    }
    cleanupCallMedia();
    setActiveCall(null);
  };

  const handleToggleCallMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !micMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setMicMuted(nextMuted);
  };

  const handleToggleCallCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !cameraOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setCameraOff(nextOff);
  };

  const handleCreateGroup = async (
    name: string,
    members: GroupMember[]
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!profile) return { ok: false, error: 'Profil non chargé.' };
    if (!isPremiumCertified) {
      setShowPremiumModal(true);
      return {
        ok: false,
        error:
          'La création de groupes est réservée aux comptes Ondes Premium certifiés.',
      };
    }
    if (!isOnline) {
      return {
        ok: false,
        error: 'Connexion internet requise pour créer un groupe.',
      };
    }

    try {
      const resp = await fetch('/api/groups/create', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          name,
          creatorCode: profile.code,
          creatorName: profile.name,
          members,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        group?: {
          groupCode: string;
          name: string;
          createdByCode: string;
          members: GroupMember[];
          createdAt?: number;
          updatedAt?: number;
        };
      };
      if (!resp.ok || !data.ok || !data.group) {
        if (resp.status === 403) {
          void handleRefreshCertificationStatus();
          setShowPremiumModal(true);
        }
        return {
          ok: false,
          error: data.error ?? 'Impossible de créer ce groupe.',
        };
      }

      const saved = await upsertGroupContact(data.group);
      await reloadStore();
      setSelectedContactId(saved.id);
      setActiveTab('chats');
      setMobileView('thread');
      showNotice(`Groupe « ${saved.name} » créé.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erreur réseau lors de la création du groupe.' };
    }
  };

  const startGroupCall = async (contact: Contact, mediaKind: CallMediaKind) => {
    if (!profile) return;
    if (!isPremiumCertified) {
      showNotice(
        'Les appels groupés audio et vidéo sont réservés aux comptes Ondes Premium certifiés.'
      );
      setShowPremiumModal(true);
      return;
    }
    if (activeCallRef.current || activeGroupCallRef.current) {
      showNotice('Un appel est déjà en cours.');
      return;
    }
    if (!isOnline) {
      showNotice('Connexion internet requise pour lancer un appel groupé.');
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      showNotice('Votre navigateur ne supporte pas les appels audio/vidéo.');
      return;
    }

    const callId = `gcall-${crypto.randomUUID()}`;
    const groupCode = (contact.groupCode || contact.code).toUpperCase();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mediaKind === 'video',
      });
      groupLocalStreamRef.current = stream;
      setGroupLocalStream(stream);

      const resp = await fetch('/api/group-calls/start', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          callId,
          groupCode,
          groupName: contact.name,
          hostCode: profile.code,
          hostName: profile.name,
          mediaKind,
          members: contact.members ?? [],
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        room?: {
          callId: string;
          groupCode: string;
          groupName: string;
          hostCode: string;
          mediaKind: CallMediaKind;
          participants: GroupMember[];
        };
      };

      if (!resp.ok || !data.ok || !data.room) {
        cleanupGroupCallMedia();
        if (resp.status === 403) {
          void handleRefreshCertificationStatus();
          setShowPremiumModal(true);
        }
        showNotice(
          data.error ?? "Impossible de démarrer l'appel groupé."
        );
        return;
      }

      setActiveGroupCall({
        callId: data.room.callId,
        groupCode: data.room.groupCode,
        groupName: data.room.groupName,
        hostCode: profile.code.toUpperCase(),
        hostName: profile.name,
        hostPremium: true,
        mediaKind,
        direction: 'outgoing',
        status: 'ringing',
        participants: data.room.participants,
      });

      startCallRingtone('outgoing');
    } catch {
      cleanupGroupCallMedia();
      setActiveGroupCall(null);
      showNotice(
        mediaKind === 'video'
          ? 'Autorisez l’accès au micro et à la caméra pour lancer un appel vidéo groupé.'
          : 'Autorisez l’accès au microphone pour lancer un appel vocal groupé.'
      );
    }
  };

  const handleAcceptIncomingGroupCall = async () => {
    const cur = activeGroupCallRef.current;
    if (!cur || !profile) return;
    stopRingtone();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: cur.mediaKind === 'video',
      });
      groupLocalStreamRef.current = stream;
      setGroupLocalStream(stream);

      const resp = await fetch('/api/group-calls/join', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          callId: cur.callId,
          code: profile.code,
          name: profile.name,
          isPremium: Boolean(isPremiumCertified),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        room?: { participants: GroupMember[] };
      };
      if (!resp.ok || !data.ok || !data.room) {
        cleanupGroupCallMedia();
        setActiveGroupCall(null);
        showNotice(data.error ?? "Cet appel de groupe n'est plus actif.");
        return;
      }

      setActiveGroupCall((prev) =>
        prev && prev.callId === cur.callId
          ? {
              ...prev,
              status: 'connecting',
              participants: data.room!.participants,
            }
          : prev
      );

      for (const participant of data.room.participants) {
        if (participant.code.toUpperCase() !== profile.code.toUpperCase()) {
          void connectToGroupPeer(
            cur.callId,
            cur.groupCode,
            cur.groupName,
            participant.code,
            cur.mediaKind
          );
        }
      }
    } catch {
      cleanupGroupCallMedia();
      setActiveGroupCall(null);
      showNotice("Impossible d'accéder au microphone ou à la caméra.");
    }
  };

  const handleRejectIncomingGroupCall = () => {
    const cur = activeGroupCallRef.current;
    if (cur && profile) {
      sendCallSignal({
        id: crypto.randomUUID(),
        callId: cur.callId,
        kind: 'reject',
        mediaKind: cur.mediaKind,
        fromCode: profile.code,
        fromName: profile.name,
        fromPremium: Boolean(isPremiumCertified),
        toCode: cur.hostCode,
        groupCode: cur.groupCode,
        groupName: cur.groupName,
        createdAt: Date.now(),
      });
    }
    cleanupGroupCallMedia();
    setActiveGroupCall(null);
  };

  const handleHangupGroupCall = () => {
    const cur = activeGroupCallRef.current;
    if (cur && profile && isOnline) {
      fetch('/api/group-calls/leave', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          callId: cur.callId,
          code: profile.code,
          name: profile.name,
        }),
      }).catch(() => {
        // ignore network error
      });
    }
    cleanupGroupCallMedia();
    setActiveGroupCall(null);
  };

  const handleToggleGroupMic = () => {
    const stream = groupLocalStreamRef.current;
    if (!stream) return;
    const nextMuted = !groupMicMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setGroupMicMuted(nextMuted);
  };

  const handleToggleGroupCamera = () => {
    const stream = groupLocalStreamRef.current;
    if (!stream) return;
    const nextOff = !groupCameraOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setGroupCameraOff(nextOff);
  };

  const handleAuthenticated = useCallback(
    async (user: FirebaseUser, options?: { isNewSignup?: boolean }) => {
      if (user.isAnonymous) return;
      if (
        inFlightHandleAuthRef.current &&
        inFlightHandleAuthRef.current.uid === user.uid
      ) {
        return inFlightHandleAuthRef.current.promise;
      }

      const task = (async () => {
        const currentProfile = profile ?? (await getOrCreateProfile());
        const provider = detectAuthProvider(user);
        const verified = isUserVerifiedForCloud(user);

      if (!verified) {
        const unverifiedProfile: UserProfile = {
          ...currentProfile,
          authUid: user.uid,
          authProvider: provider,
          authEmail: user.email ?? undefined,
          authPhone: user.phoneNumber ?? undefined,
          emailVerified: false,
        };
        await saveProfile(unverifiedProfile);
        setProfile(unverifiedProfile);
        setFirebaseUser(user);
        showNotice('Vérifiez votre e-mail pour activer la sauvegarde cloud.');
        return;
      }

      let nextProfile: UserProfile = {
        ...currentProfile,
        authUid: user.uid,
        authProvider: provider,
        authEmail: user.email ?? undefined,
        authPhone: user.phoneNumber ?? undefined,
        emailVerified: true,
      };
      let detectedNewCloudRecord = false;

      if (isOnline) {
        try {
          const res = await syncFirebaseUserToCloud(user, currentProfile);
          if (res.isNewCloudRecord) {
            detectedNewCloudRecord = true;
          }
          if (res.verified && res.cloudAccount) {
            const cloud = res.cloudAccount;
            const ownerAccount = isVerifiedOwnerUser(user);
            const sameLocalCode =
              cloud.ondesCode.toUpperCase() === currentProfile.code.toUpperCase();
            const localValidCert = Boolean(
              sameLocalCode &&
                currentProfile.certificationMethod &&
                (!currentProfile.premiumExpiresAt ||
                  currentProfile.premiumExpiresAt > Date.now())
            );
            let serverCertMethod: UserProfile['certificationMethod'] =
              sameLocalCode && currentProfile.certificationMethod
                ? currentProfile.certificationMethod
                : undefined;
            let serverCertActive = Boolean(
              (localValidCert && currentProfile.isPremium) ||
                cloud.isPremium ||
                ownerAccount
            );
            let serverCertExpires = sameLocalCode
              ? currentProfile.premiumExpiresAt
              : undefined;
            try {
              const certResp = await fetch(
                `/api/premium/status?code=${encodeURIComponent(cloud.ondesCode)}`,
                { headers: buildApiHeaders(false, cloud.syncKey) }
              );
              if (certResp.ok) {
                const certData = (await certResp.json()) as {
                  isPremium?: boolean;
                  certExpired?: boolean;
                  certRevoked?: boolean;
                  badgeVisible?: boolean;
                  certificationMethod?: 'passcode' | 'mobile_money' | null;
                  premiumExpiresAt?: number | null;
                };
                if (certData.isPremium && certData.certificationMethod) {
                  serverCertActive = certData.badgeVisible ?? true;
                  serverCertMethod = certData.certificationMethod;
                  serverCertExpires = certData.premiumExpiresAt ?? undefined;
                } else if (
                  (certData.certExpired || certData.certRevoked) &&
                  !ownerAccount
                ) {
                  serverCertActive = false;
                  serverCertMethod = undefined;
                  serverCertExpires = undefined;
                  if (cloud.isPremium) {
                    void updateCloudPremiumStatus(user, false).catch(
                      () => undefined
                    );
                  }
                } else if (cloud.isPremium || ownerAccount) {
                  serverCertActive = true;
                  serverCertMethod =
                    (sameLocalCode ? currentProfile.certificationMethod : undefined) ??
                    'passcode';
                } else if (localValidCert) {
                  serverCertActive = Boolean(currentProfile.isPremium);
                  serverCertMethod = currentProfile.certificationMethod;
                  serverCertExpires = currentProfile.premiumExpiresAt;
                } else {
                  serverCertActive = false;
                  serverCertMethod = undefined;
                  serverCertExpires = undefined;
                }
              }
            } catch {
              // preserve local/cloud certification on transient network check error
              if (serverCertActive && !serverCertMethod) {
                serverCertMethod = 'passcode';
              }
            }

            if (serverCertActive && !serverCertMethod) {
              serverCertMethod = 'passcode';
            }

            const bestDisplayName = !isPlaceholderOndesName(cloud.displayName)
              ? cloud.displayName
              : user.displayName && !isPlaceholderOndesName(user.displayName)
              ? user.displayName.trim().slice(0, 48)
              : !isPlaceholderOndesName(currentProfile.name)
              ? currentProfile.name
              : cloud.displayName || currentProfile.name;

            if (cloud.ondesCode !== currentProfile.code) {
              const linked = await handleLinkAccount(
                cloud.ondesCode,
                cloud.syncKey
              );
              if (!linked.ok) {
                nextProfile = {
                  ...nextProfile,
                  code: cloud.ondesCode,
                  name: bestDisplayName,
                  nameUpdatedAt: !isPlaceholderOndesName(bestDisplayName)
                    ? Date.now()
                    : currentProfile.nameUpdatedAt,
                  syncKey: cloud.syncKey,
                  isPremium: serverCertActive,
                  certificationMethod: serverCertMethod,
                  premiumExpiresAt: serverCertExpires,
                  lastInboxSync: 0,
                };
              } else {
                const reloaded = await getOrCreateProfile();
                const finalLinkedName = !isPlaceholderOndesName(reloaded.name)
                  ? reloaded.name
                  : bestDisplayName;
                nextProfile = {
                  ...reloaded,
                  name: finalLinkedName,
                  nameUpdatedAt: !isPlaceholderOndesName(finalLinkedName)
                    ? Math.max(reloaded.nameUpdatedAt ?? 0, Date.now())
                    : reloaded.nameUpdatedAt,
                  authUid: user.uid,
                  authProvider: cloud.authProvider,
                  authEmail: user.email ?? undefined,
                  authPhone: user.phoneNumber ?? undefined,
                  isPremium: serverCertActive,
                  certificationMethod: serverCertMethod,
                  premiumExpiresAt: serverCertExpires,
                  appTheme: serverCertActive
                    ? reloaded.appTheme && reloaded.appTheme !== 'emerald'
                      ? reloaded.appTheme
                      : currentProfile.appTheme ?? 'emerald'
                    : 'emerald',
                  emailVerified: true,
                };
              }
            } else {
              nextProfile = {
                ...nextProfile,
                name: bestDisplayName,
                nameUpdatedAt: !isPlaceholderOndesName(bestDisplayName)
                  ? Math.max(currentProfile.nameUpdatedAt ?? 0, Date.now())
                  : currentProfile.nameUpdatedAt,
                isPremium: serverCertActive,
                certificationMethod: serverCertMethod,
                premiumExpiresAt: serverCertExpires,
              };
            }
          }
        } catch (err) {
          console.error('Erreur synchro compte Firebase:', err);
        }
      }

      syncedAuthUidRef.current = `${user.uid}:1`;
      await saveProfile(nextProfile);
      setProfile(nextProfile);
      setFirebaseUser(user);
      setShowAuthModal(false);

      const resolvedCodeUpper = nextProfile.code.toUpperCase();
      if (options?.isNewSignup === true || detectedNewCloudRecord) {
        try {
          localStorage.setItem(PENDING_USERNAME_CODE_KEY, resolvedCodeUpper);
        } catch {
          // ignore storage restriction
        }
        setPendingUsernameSetupCode(resolvedCodeUpper);
      } else if (options?.isNewSignup === false) {
        try {
          localStorage.removeItem(PENDING_USERNAME_CODE_KEY);
        } catch {
          // ignore storage restriction
        }
        setPendingUsernameSetupCode(null);
      }
      if (isOnline) {
        try {
          const idToken = await user.getIdToken();
          await fetch('/api/auth/google/session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              idToken,
              ondesCode: nextProfile.code,
              name: nextProfile.name,
              nameUpdatedAt: nextProfile.nameUpdatedAt ?? Date.now(),
              syncKey: nextProfile.syncKey,
            }),
          }).catch(() => {
            // ignore non-fatal google session ping
          });
        } catch {
          // ignore token retrieval error
        }
        try {
          initialCloudPullUidRef.current = user.uid;
          const backup = await loadCloudBackup(user);
          if (
            backup &&
            (backup.contacts.length > 0 || backup.messages.length > 0)
          ) {
            await mergeSyncedAccountState({
              contacts: backup.contacts,
              messages: backup.messages,
              statuses: [],
            });
          }
        } catch {
          // ignore non-fatal cloud backup restore error
        }
      }
      await reloadStore();
      resyncQueuedRef.current = true;
      resyncForceFullRef.current = true;
      window.setTimeout(() => {
        void syncPendingMessagesRef.current(true);
      }, 60);

        const providerLabel =
          provider === 'google'
            ? 'Google'
            : provider === 'phone'
            ? 'téléphone'
            : 'e-mail';
        showNotice(`Connecté via ${providerLabel} · Compte ${nextProfile.code}`);
      })();

      inFlightHandleAuthRef.current = { uid: user.uid, promise: task };
      try {
        await task;
      } finally {
        if (inFlightHandleAuthRef.current?.promise === task) {
          inFlightHandleAuthRef.current = null;
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isOnline, profile, reloadStore, showNotice]
  );

  useEffect(() => {
    if (!authChecked || !profile) return;
    if (!firebaseUser) {
      syncedAuthUidRef.current = null;
      initialCloudPullUidRef.current = null;
      return;
    }

    const syncTag = `${firebaseUser.uid}:${firebaseUser.emailVerified ? '1' : '0'}`;
    const needsCloudUserWrite =
      isUserVerifiedForCloud(firebaseUser) &&
      !isFirestoreWritePaused() &&
      !hasCloudUserDocCached(firebaseUser.uid);
    if (
      syncedAuthUidRef.current !== syncTag &&
      (profile.authUid !== firebaseUser.uid ||
        profile.emailVerified !== isUserVerifiedForCloud(firebaseUser) ||
        needsCloudUserWrite)
    ) {
      syncedAuthUidRef.current = syncTag;
      void handleAuthenticated(firebaseUser);
    }
  }, [authChecked, firebaseUser, handleAuthenticated, profile]);

  // Synchronisation cloud Firestore temps réel entre appareils pour un compte Google/vérifié
  useEffect(() => {
    if (!authChecked || !isOnline || !firebaseUser || !profile?.code) return;
    if (!isUserVerifiedForCloud(firebaseUser)) return;
    let cancelled = false;

    if (initialCloudPullUidRef.current !== firebaseUser.uid) {
      initialCloudPullUidRef.current = firebaseUser.uid;
      void loadCloudBackup(firebaseUser)
        .then(async (backup) => {
          if (cancelled || !backup) return;
          if (backup.contacts.length > 0 || backup.messages.length > 0) {
            await mergeSyncedAccountState({
              contacts: backup.contacts,
              messages: backup.messages,
              statuses: [],
            });
            if (!cancelled) {
              await reloadStore();
            }
          }
        })
        .catch(() => {
          // ignore non-fatal initial cloud pull error
        });
    }

    const unsub = subscribeCloudBackup(firebaseUser, (backup) => {
      if (cancelled) return;
      void mergeSyncedAccountState({
        contacts: backup.contacts,
        messages: backup.messages,
        statuses: [],
      })
        .then(() => {
          if (!cancelled) {
            return reloadStore();
          }
          return undefined;
        })
        .catch(() => {
          // ignore transient merge error
        });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authChecked, firebaseUser, isOnline, profile?.code, reloadStore]);

  // Publier le profil Rencontre courant dans Firestore uniquement pour un compte authentifié et nommé
  const rencontreInterestsKey = (profile?.interests ?? []).join('|');
  useEffect(() => {
    if (!authChecked || !isOnline || !profile?.code) return;
    if (!firebaseUser && !profile.authUid) return;
    if (
      pendingUsernameSetupCode &&
      pendingUsernameSetupCode === profile.code.toUpperCase()
    ) {
      return;
    }
    if (isPlaceholderOndesName(profile.name)) return;
    if (isFirestoreWritePaused()) return;
    const snapshotProfile = profile;
    const timer = window.setTimeout(() => {
      void syncRencontreProfileToCloud(snapshotProfile, firebaseUser).catch(
        () => false
      );
    }, 1_500);
    return () => {
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authChecked,
    firebaseUser,
    isOnline,
    pendingUsernameSetupCode,
    profile?.authUid,
    profile?.avatarData,
    profile?.bio,
    profile?.city,
    profile?.code,
    rencontreInterestsKey,
    profile?.isPremium,
    profile?.mood,
    profile?.name,
    profile?.rencontreVisible,
  ]);

  useEffect(() => {
    if (!authChecked || !isOnline || !firebaseUser) return;
    if (!isVerifiedOwnerUser(firebaseUser)) return;
    if (ownerRencontreHydratedUidRef.current === firebaseUser.uid) return;
    ownerRencontreHydratedUidRef.current = firebaseUser.uid;
    let cancelled = false;
    void (async () => {
      try {
        const entries = await backfillOwnerRencontreProfilesFromUsers(firebaseUser);
        if (cancelled || entries.length === 0) return;
        const idToken = await firebaseUser.getIdToken();
        if (cancelled) return;
        await fetch('/api/rencontre/hydrate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ entries }),
        });
      } catch {
        // non-fatal owner backfill failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, isOnline]);

  useEffect(() => {
    if (!isOnline || !firebaseUser || !profile?.code || !profile?.syncKey) return;
    if (!isUserVerifiedForCloud(firebaseUser)) return;
    let cancelled = false;
    firebaseUser
      .getIdToken()
      .then((idToken) => {
        if (cancelled) return;
        return fetch('/api/auth/google/session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            idToken,
            ondesCode: profile.code,
            name: profile.name,
            nameUpdatedAt: profile.nameUpdatedAt ?? 0,
            syncKey: profile.syncKey,
          }),
        });
      })
      .catch(() => {
        // ignore non-fatal session registration
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isOnline, profile?.code, profile?.name, profile?.nameUpdatedAt, profile?.syncKey]);

  const commitOwnerTotalUsers = useCallback((nextTotal: number) => {
    if (!Number.isFinite(nextTotal) || nextTotal < 0) return;
    const cleanNext = Math.floor(nextTotal);
    setOwnerTotalUsers(cleanNext);
    try {
      localStorage.setItem('ondes_owner_firebase_total_v3', String(cleanNext));
      localStorage.removeItem('ondes_owner_firebase_total_v2');
      localStorage.removeItem('ondes_owner_total_users_v1');
    } catch {
      // ignore storage restriction
    }
  }, []);

  const refreshOwnerTotalUsers = useCallback(async () => {
    const liveAuth = auth.currentUser;
    const verifiedFirebase =
      firebaseUser &&
      liveAuth &&
      !liveAuth.isAnonymous &&
      liveAuth.uid === firebaseUser.uid &&
      isVerifiedOwnerUser(liveAuth)
        ? liveAuth
        : null;
    const verifiedProfile =
      profile?.authUid &&
      profile?.emailVerified &&
      profile?.authEmail?.trim().toLowerCase() === 'lyssarcey@gmail.com';
    if (!verifiedFirebase && !verifiedProfile) {
      setOwnerTotalUsers(null);
      return;
    }
    if (!isOnline || !verifiedFirebase) return;
    try {
      const stats = await fetchOwnerRegisteredStats(verifiedFirebase, {
        forceFresh: true,
      });
      commitOwnerTotalUsers(stats.totalUsers);
    } catch {
      // ignore non-fatal background count failure
    }
  }, [commitOwnerTotalUsers, firebaseUser, isOnline, profile?.authEmail, profile?.authUid, profile?.emailVerified]);

  useEffect(() => {
    if (!isOwnerAccount) {
      setOwnerTotalUsers(null);
      return;
    }
    const now = Date.now();
    if (now - lastOwnerRefreshAtRef.current < 5 * 60_000) {
      return;
    }
    lastOwnerRefreshAtRef.current = now;
    void refreshOwnerTotalUsers();
  }, [isOwnerAccount, refreshOwnerTotalUsers]);

  // Récupérer l'éventuelle annonce urgente active du propriétaire
  useEffect(() => {
    if (!authChecked || !isOnline) return;
    let cancelled = false;
    const loadActiveUrgent = async () => {
      const [serverNotice, cloudNotice] = await Promise.all([
        fetch('/api/urgent-notice', { cache: 'no-store' })
          .then((r) => (r.ok ? (r.json() as Promise<{ notice?: UrgentAnnouncementNotice | null }>) : null))
          .then((d) => d?.notice ?? null)
          .catch(() => null),
        fetchUrgentAnnouncementFromCloud().catch(() => null),
      ]);
      if (cancelled) return;
      const candidates = [serverNotice, cloudNotice].filter(
        (n): n is UrgentAnnouncementNotice =>
          Boolean(n && n.expiresAt > Date.now())
      );
      if (candidates.length === 0) return;
      candidates.sort((a, b) => b.createdAt - a.createdAt);
      const newest = candidates[0];
      try {
        if (localStorage.getItem('ondes_dismissed_urgent_id') === newest.id) {
          return;
        }
      } catch {
        // ignore storage restriction
      }
      setUrgentNotice(newest);
    };
    void loadActiveUrgent();
    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, isOnline]);

  // Enregistre immédiatement tout compte téléphone / e-mail / anonyme actif dans Firestore
  // pour que le compteur total soit persistant en temps réel sans attendre une visite admin.
  useEffect(() => {
    if (!authChecked || !isOnline || !profile?.code) return;
    if (firebaseUser && !firebaseUser.isAnonymous) return;

    if (
      profile.authUid &&
      (profile.authProvider === 'phone' || profile.authProvider === 'email')
    ) {
      void syncNonGoogleRegistrationToCloud(profile.code, profile.authProvider).catch(() => {
        // non-fatal if anonymous auth is not enabled yet in Firebase Console
      });
      return;
    }

    if (auth.currentUser?.isAnonymous) {
      void ensureAnonymousSessionCounted(auth.currentUser, profile.code);
    }
  }, [authChecked, firebaseUser, isOnline, profile?.authProvider, profile?.authUid, profile?.code]);

  // Rappel mensuel (1 fois par mois) pour les utilisateurs déjà inscrits
  useEffect(() => {
    if (!authChecked || !profile?.code) return;
    const isAuthed = Boolean(firebaseUser || profile.authUid);
    if (!isAuthed) {
      setShowMonthlyUsernameAlert(false);
      return;
    }
    const upperCode = profile.code.toUpperCase();
    if (pendingUsernameSetupCode && pendingUsernameSetupCode === upperCode) {
      return;
    }
    const storageKey = `${MONTHLY_USERNAME_ALERT_PREFIX}${upperCode}`;
    try {
      const raw = localStorage.getItem(storageKey);
      const lastAlertAt = raw ? Number(raw) : 0;
      const isDue =
        !raw ||
        !Number.isFinite(lastAlertAt) ||
        Date.now() - lastAlertAt >= ONE_MONTH_MS;
      if (isDue) {
        localStorage.setItem(storageKey, String(Date.now()));
        setShowMonthlyUsernameAlert(true);
      }
    } catch {
      // ignore storage restriction
    }
  }, [
    authChecked,
    firebaseUser,
    pendingUsernameSetupCode,
    profile?.authUid,
    profile?.code,
  ]);

  const handleOndesAuthenticated = useCallback(
    async (
      session: OndesAuthUserPayload,
      options?: { isNewSignup?: boolean }
    ) => {
      const currentProfile = profile ?? (await getOrCreateProfile());
      setAuthToken(session.token);
      if (
        auth.currentUser &&
        (!auth.currentUser.isAnonymous || options?.isNewSignup === true)
      ) {
        setFirebaseUser(null);
        try {
          await signOut(auth);
        } catch {
          // ignore
        }
      }

      await mergeSyncedAccountState({
        contacts: session.contacts ?? [],
        messages: session.messages ?? [],
        statuses: session.statuses ?? [],
      });

      let serverCertMethod: 'passcode' | 'mobile_money' | undefined =
        session.certificationMethod;
      let serverCertActive = Boolean(session.isPremium && serverCertMethod);
      let serverCertExpires = session.premiumExpiresAt;

      if (isOnline) {
        try {
          const certResp = await fetch(
            `/api/premium/status?code=${encodeURIComponent(session.ondesCode)}`,
            {
              headers: {
                Authorization: `Bearer ${session.token}`,
                ...(session.syncKey ? { 'x-ondes-sync-key': session.syncKey } : {}),
              },
            }
          );
          if (certResp.ok) {
            const certData = (await certResp.json()) as {
              isPremium?: boolean;
              certExpired?: boolean;
              badgeVisible?: boolean;
              certificationMethod?: 'passcode' | 'mobile_money' | null;
              premiumExpiresAt?: number | null;
            };
            if (certData.isPremium && certData.certificationMethod) {
              serverCertActive = certData.badgeVisible ?? true;
              serverCertMethod = certData.certificationMethod;
              serverCertExpires = certData.premiumExpiresAt ?? undefined;
            } else if (certData.certExpired) {
              serverCertActive = false;
              serverCertMethod = undefined;
              serverCertExpires = undefined;
            }
          }
        } catch {
          // ignore non-fatal check
        }
      }

      const resolvedSessionName = !isPlaceholderOndesName(session.displayName)
        ? session.displayName
        : !isPlaceholderOndesName(currentProfile.name)
        ? currentProfile.name
        : session.displayName || currentProfile.name;

      const nextProfile: UserProfile = {
        ...currentProfile,
        code: session.ondesCode,
        name: resolvedSessionName,
        nameUpdatedAt: !isPlaceholderOndesName(resolvedSessionName)
          ? Math.max(currentProfile.nameUpdatedAt ?? 0, Date.now())
          : currentProfile.nameUpdatedAt,
        syncKey: session.syncKey,
        authUid: session.authUid,
        authProvider: session.provider,
        authEmail: session.email,
        authPhone: session.phone,
        emailVerified: true,
        isPremium: serverCertActive,
        certificationMethod: serverCertMethod,
        premiumExpiresAt: serverCertExpires,
        appTheme:
          serverCertActive && isAppThemeId(session.appTheme)
            ? session.appTheme
            : 'emerald',
        lastInboxSync: 0,
        lastAccountSync: Date.now(),
      };

      syncedAuthUidRef.current = session.authUid;
      syncKeyRef.current = nextProfile.syncKey;
      lastFullAccountSyncRef.current = 0;
      await saveProfile(nextProfile);
      setProfile(nextProfile);
      setShowAuthModal(false);
      const resolvedCodeUpper = nextProfile.code.toUpperCase();
      if (options?.isNewSignup === true) {
        try {
          localStorage.setItem(PENDING_USERNAME_CODE_KEY, resolvedCodeUpper);
        } catch {
          // ignore storage restriction
        }
        setPendingUsernameSetupCode(resolvedCodeUpper);
      } else {
        try {
          localStorage.removeItem(PENDING_USERNAME_CODE_KEY);
        } catch {
          // ignore storage restriction
        }
        setPendingUsernameSetupCode(null);
      }
      if (isOnline) {
        await Promise.race([
          syncNonGoogleRegistrationToCloud(
            nextProfile.code,
            session.provider
          ).catch(() => null),
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      }
      await reloadStore();
      resyncQueuedRef.current = true;
      window.setTimeout(() => {
        void syncPendingMessagesRef.current(true);
      }, 60);

      showNotice(
        session.provider === 'phone'
          ? `Connecté par téléphone (${session.phone ?? ''}) · Compte ${nextProfile.code}`
          : `Connecté par e-mail · Compte ${nextProfile.code}`
      );
    },
    [isOnline, profile, reloadStore, showNotice]
  );

  const handleSignOutAuth = async () => {
    if (profile && isOnline) {
      void unsubscribeFromWebPush(profile.code, profile.syncKey, authToken);
      setPushSubscribed(false);
    }
    if (authToken && isOnline) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {
        // ignore logout network errors
      });
    }
    setAuthToken(null);
    try {
      await signOut(auth);
    } catch {
      // ignore sign out error
    }
    if (profile) {
      const updated: UserProfile = {
        ...profile,
        authUid: undefined,
        authProvider: undefined,
        authEmail: undefined,
        authPhone: undefined,
        emailVerified: undefined,
        isPremium: false,
        certificationMethod: undefined,
        premiumExpiresAt: undefined,
        premiumRequest: undefined,
      };
      await saveProfile(updated);
      setProfile(updated);
    }
    syncedAuthUidRef.current = null;
    try {
      localStorage.removeItem(PENDING_USERNAME_CODE_KEY);
    } catch {
      // ignore storage restriction
    }
    setPendingUsernameSetupCode(null);
    setShowMonthlyUsernameAlert(false);
    setShowProfileModal(false);
    setShowAuthModal(false);
    showNotice('Déconnecté de votre compte.');
  };

  const handleShareMessageAsQR = async (msg: ChatMessage) => {
    const contact = contacts.find((c) => c.id === msg.contactId);
    const { capsule, encrypted } = await buildCapsuleForMessage(msg, contact);
    setQrDisplay({
      title: `Capsule pour ${contact?.name ?? msg.recipientCode}`,
      subtitle: 'Transfert optique sans internet',
      capsule,
      encrypted,
    });
  };

  const handleDecodedQR = async (decoded: DecodedCapsule) => {
    setShowScanner(false);
    if (decoded.type === 'message') {
      await ingestIncomingPayload(decoded.data, 'qr', 'sent_qr');
      return;
    }
    if (decoded.type === 'status') {
      await ingestIncomingStatus(decoded.data, 'sent_qr');
      setViewingAuthorCode(decoded.data.authorCode);
      return;
    }
    if (decoded.type === 'account_sync') {
      if (!profile) return;
      if (isOnline) {
        const res = await handleLinkAccount(decoded.data.code, decoded.data.syncKey);
        if (!res.ok) {
          showNotice(res.error ?? 'Échec de liaison du compte.');
        }
      } else {
        const updated: UserProfile = {
          ...profile,
          code: decoded.data.code.toUpperCase(),
          name: decoded.data.name,
          syncKey: decoded.data.syncKey,
          lastInboxSync: 0,
        };
        await saveProfile(updated);
        await reloadStore();
        showNotice(
          `Identité ${updated.code} adoptée hors ligne. La synchronisation complète démarrera dès le retour du réseau.`
        );
      }
      return;
    }
    if (decoded.type === 'contact') {
      const existing = contacts.find(
        (c) => c.code.toUpperCase() === decoded.data.code.toUpperCase()
      );
      if (existing) {
        setSelectedContactId(existing.id);
        setActiveTab('chats');
        setMobileView('thread');
        showNotice(`${existing.name} est déjà dans vos contacts.`);
        return;
      }
      const uniqueName = makeUniqueContactName(
        decoded.data.name,
        decoded.data.code,
        contacts,
        profile?.name ?? ''
      );
      const added: Contact = {
        id: `contact-${decoded.data.code.toLowerCase()}`,
        code: decoded.data.code.toUpperCase(),
        name: uniqueName,
        lastMessageAt: Date.now(),
        unreadCount: 0,
        isPremium: Boolean(decoded.data.isPremium),
      };
      await saveContact(added);
      await reloadStore();
      setSelectedContactId(added.id);
      setActiveTab('chats');
      setMobileView('thread');
      showNotice(`Contact ajouté : ${added.name}`);
      return;
    }
    if (decoded.type === 'short') {
      const shortItem: ShortItem = {
        id: decoded.data.id || `tiktok-${decoded.data.videoId}`,
        source: 'tiktok',
        title: decoded.data.title,
        authorName: decoded.data.authorName,
        videoId: decoded.data.videoId,
        tiktokUrl: decoded.data.tiktokUrl,
        thumbnailUrl: decoded.data.thumbnailUrl,
        createdAt: Date.now(),
      };
      await saveShort(shortItem);
      await reloadStore();
      setActiveTab('shorts');
      showNotice(`Short TikTok ajouté : ${shortItem.title}`);
      return;
    }
    if (decoded.type === 'p2p') {
      showNotice(
        'Signal P2P détecté. Ouvrez le bouton « P2P local » dans la discussion avec votre contact.'
      );
    }
  };

  const handleAddTikTokShort = async (
    url: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isOnline) {
      return {
        ok: false,
        error: 'Connexion internet requise pour charger un lien TikTok.',
      };
    }
    try {
      const res = await fetch('/api/shorts/resolve', {
        method: 'POST',
        headers: buildApiHeaders(true, profile?.syncKey),
        body: JSON.stringify({
          url,
          addedByCode: profile?.code,
          saveToFeed: true,
        }),
      });
      const data = (await res.json()) as { short?: ShortItem; error?: string };
      if (!res.ok || !data.short) {
        return {
          ok: false,
          error: data.error ?? 'Impossible de charger cette vidéo TikTok.',
        };
      }
      await saveShort(data.short);
      await reloadStore();
      showNotice(`Short ajouté : ${data.short.title}`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erreur réseau lors du chargement TikTok.' };
    }
  };

  const handleAddLocalVideoShort = async (
    file: File
  ): Promise<{ ok: boolean; error?: string }> => {
    if (file.size > 10 * 1024 * 1024) {
      return {
        ok: false,
        error: 'Vidéo trop volumineuse (maximum 10 Mo en stockage local).',
      };
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Lecture vidéo impossible.'));
        };
        reader.onerror = () => reject(new Error('Erreur de lecture vidéo.'));
        reader.readAsDataURL(file);
      });

      const item: ShortItem = {
        id: `local-${crypto.randomUUID()}`,
        source: 'local',
        title: file.name.replace(/\.[^.]+$/, '') || 'Vidéo locale',
        authorName: profile?.name ?? 'Mon appareil',
        localDataUrl: dataUrl,
        localMime: file.type || 'video/mp4',
        createdAt: Date.now(),
      };
      await saveShort(item);
      await reloadStore();
      showNotice('Vidéo locale ajoutée aux Shorts hors ligne.');
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : 'Impossible d’importer la vidéo.',
      };
    }
  };

  const handleDeleteShort = async (id: string) => {
    await deleteShort(id);
    await reloadStore();
    showNotice('Short retiré.');
  };

  const handleReactShort = async (item: ShortItem, reaction: string) => {
    if (!profile) return;
    const myUpper = profile.code.toUpperCase();
    const nextLikes = [...(item.likes ?? [])];
    const nextReactions: Record<string, string[]> = { ...(item.reactions ?? {}) };

    if (reaction === 'like') {
      const set = new Set(nextLikes.map((c) => c.toUpperCase()));
      if (set.has(myUpper)) set.delete(myUpper);
      else set.add(myUpper);
      const optimistic: ShortItem = { ...item, likes: Array.from(set) };
      await saveShort(optimistic);
      await reloadStore();
    } else {
      const set = new Set((nextReactions[reaction] ?? []).map((c) => c.toUpperCase()));
      if (set.has(myUpper)) set.delete(myUpper);
      else set.add(myUpper);
      if (set.size === 0) delete nextReactions[reaction];
      else nextReactions[reaction] = Array.from(set);
      const optimistic: ShortItem = { ...item, reactions: nextReactions };
      await saveShort(optimistic);
      await reloadStore();
    }

    if (isOnline) {
      try {
        const res = await fetch(
          `/api/shorts/${encodeURIComponent(item.id)}/react`,
          {
            method: 'POST',
            headers: buildApiHeaders(true, profile.syncKey),
            body: JSON.stringify({
              userCode: profile.code,
              emoji: reaction,
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            likes?: string[];
            reactions?: Record<string, string[]>;
          };
          if (data.ok) {
            await saveShort({
              ...item,
              likes: Array.isArray(data.likes) ? data.likes : item.likes,
              reactions: data.reactions ?? item.reactions,
            });
            await reloadStore();
          }
        }
      } catch {
        // ignore transient network error
      }
    }
  };

  const handleShareShortAsQR = (item: ShortItem) => {
    if (item.source !== 'tiktok' || !item.videoId || !item.tiktokUrl) return;
    const capsule = encodeShortCapsule({
      v: 1,
      kind: 'short',
      id: item.id,
      title: item.title,
      authorName: item.authorName,
      videoId: item.videoId,
      tiktokUrl: item.tiktokUrl,
      thumbnailUrl: item.thumbnailUrl,
      createdAt: item.createdAt,
    });
    setQrDisplay({
      title: `Short TikTok · ${item.authorName}`,
      subtitle: 'Scannable avec Ondes pour ouvrir ce Short',
      capsule,
    });
  };

  const handleSendShortToContact = async (item: ShortItem, contactId: string) => {
    if (!profile) return;
    const contact = contacts.find((c) => c.id === contactId);
    if (!contact) return;

    const now = Date.now();
    const isLocalVideo = item.source === 'local' && Boolean(item.localDataUrl);
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      contactId: contact.id,
      direction: 'outgoing',
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      text:
        item.source === 'tiktok'
          ? `Short TikTok (${item.authorName}) : ${item.title}\n${item.tiktokUrl ?? ''}`
          : `Vidéo courte : ${item.title}`,
      createdAt: now,
      transport: 'queue',
      status: 'pending',
      encrypted: Boolean(contact.passphrase),
      attachmentType: isLocalVideo ? 'video' : undefined,
      attachmentData: isLocalVideo ? item.localDataUrl : undefined,
      attachmentName: isLocalVideo ? `${item.title}.mp4` : undefined,
      attachmentMime: isLocalVideo ? item.localMime || 'video/mp4' : undefined,
    };

    await saveMessage(msg);
    await saveContact({ ...contact, lastMessageAt: now });
    await reloadStore();
    setSelectedContactId(contact.id);
    setActiveTab('chats');
    setMobileView('thread');
    if (isOnline) {
      syncPendingMessages();
    } else {
      showNotice(`Short mis en file d’attente pour ${contact.name}.`);
    }
  };

  const handleSendChannelPostToContact = async (
    text: string,
    contactId: string
  ) => {
    if (!profile) return;
    const contact = contacts.find((c) => c.id === contactId);
    if (!contact) return;

    const now = Date.now();
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      contactId: contact.id,
      direction: 'outgoing',
      senderCode: profile.code,
      senderName: profile.name,
      recipientCode: contact.code,
      text,
      createdAt: now,
      transport: 'queue',
      status: 'pending',
      encrypted: Boolean(contact.passphrase),
    };

    await saveMessage(msg);
    await saveContact({ ...contact, lastMessageAt: now });
    await reloadStore();
    setSelectedContactId(contact.id);
    setActiveTab('chats');
    setMobileView('thread');
    if (isOnline) {
      syncPendingMessages();
      showNotice(`Publication partagée avec ${contact.name}.`);
    } else {
      showNotice(`Publication mise en file d’attente pour ${contact.name}.`);
    }
  };

  const handleUnlockEncrypted = async (
    msg: ChatMessage,
    passphrase: string
  ): Promise<boolean> => {
    if (!msg.lockedCipher) return false;
    try {
      const plain = await decryptText(
        msg.lockedCipher.ciphertext,
        msg.lockedCipher.iv,
        msg.lockedCipher.salt,
        passphrase
      );
      const parsed = parseDecryptedContent(plain);
      const updated: ChatMessage = {
        ...msg,
        text: parsed.text,
        attachmentType: parsed.attachmentData ? parsed.attachmentType : msg.attachmentType,
        attachmentData: parsed.attachmentData ?? msg.attachmentData,
        attachmentName: parsed.attachmentName ?? msg.attachmentName,
        attachmentMime: parsed.attachmentMime ?? msg.attachmentMime,
        attachmentSize: parsed.attachmentSize ?? msg.attachmentSize,
        replyTo: parsed.replyTo ?? msg.replyTo,
        isSecret: parsed.isSecret ?? msg.isSecret,
        forwarded: parsed.forwarded ?? msg.forwarded,
        selfDestructSec: parsed.selfDestructSec ?? msg.selfDestructSec,
        voiceEffect: parsed.voiceEffect ?? msg.voiceEffect,
        poll: parsed.poll ?? msg.poll,
        lockedCipher: undefined,
      };
      await saveMessage(updated);
      const contact = contacts.find((c) => c.id === msg.contactId);
      if (contact && !contact.passphrase) {
        await saveContact({ ...contact, passphrase });
      }
      await reloadStore();
      return true;
    } catch {
      return false;
    }
  };

  const handleSaveContactModal = async (data: {
    id?: string;
    name: string;
    code: string;
    note: string;
    passphrase: string;
  }) => {
    const existing = data.id
      ? contacts.find((c) => c.id === data.id)
      : contacts.find((c) => c.code.toUpperCase() === data.code.toUpperCase());

    const contact: Contact = {
      ...(existing ?? {}),
      id: existing?.id ?? `contact-${data.code.toLowerCase()}-${Date.now()}`,
      code: data.code.toUpperCase(),
      name: data.name,
      note: data.note,
      passphrase: data.passphrase || undefined,
      lastMessageAt: existing?.lastMessageAt ?? Date.now(),
      unreadCount: existing?.unreadCount ?? 0,
    };

    await saveContact(contact);
    await reloadStore();
    setContactModalData({ open: false, editing: null });

    if (activeTab === 'directory') {
      showNotice(
        `${contact.name} (${contact.code}) ${
          existing ? 'mis à jour' : 'enregistré dans votre répertoire'
        }.`
      );
    } else {
      setSelectedContactId(contact.id);
      setActiveTab('chats');
      setMobileView('thread');
    }

    if (isOnline) {
      void syncPendingMessages(true);
    }
  };

  const handleSendFriendInvitation = async (
    targetUser: RencontreUserItem,
    note?: string
  ) => {
    if (!profile) return;
    if (!isOnline) {
      showNotice('Connexion internet requise pour envoyer une invitation.');
      return;
    }
    try {
      const res = await fetch('/api/rencontre/invite', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          fromCode: profile.code,
          toCode: targetUser.code,
          toName: targetUser.name,
          toPremium: Boolean(targetUser.isPremium),
          note: note?.trim().slice(0, 160) || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        alreadyContact?: boolean;
        alreadyPending?: boolean;
        reciprocalAccepted?: boolean;
        invitation?: FriendInvitation;
        addedContact?: Contact;
      };
      if (!res.ok) {
        showNotice(data.error || "Impossible d'envoyer l'invitation.");
        return;
      }
      if (data.reciprocalAccepted && data.addedContact) {
        await mergeSyncedAccountState({
          contacts: [data.addedContact],
          messages: [],
          statuses: [],
        });
        await reloadStore();
        void markPairInvitationsAcceptedInCloud(profile.code, targetUser.code);
        showNotice(
          `${targetUser.name} vous avait déjà invité · Ajouté automatiquement à votre répertoire !`
        );
      } else if (data.alreadyContact) {
        void markPairInvitationsAcceptedInCloud(profile.code, targetUser.code);
        showNotice(`${targetUser.name} est déjà dans votre répertoire.`);
      } else if (data.alreadyPending) {
        if (data.invitation) {
          void saveFriendInvitationToCloud(data.invitation);
        }
        showNotice(`Invitation déjà en attente pour ${targetUser.name}.`);
      } else {
        if (data.invitation) {
          const createdInv = data.invitation;
          setOutgoingInvitations((prev) =>
            prev.some((i) => i.id === createdInv.id)
              ? prev
              : [createdInv, ...prev]
          );
          await saveFriendInvitationToCloud(createdInv);
        }
        showNotice(`Invitation envoyée à ${targetUser.name} (${targetUser.code}).`);
      }
      await fetchRencontreInvitations();
    } catch {
      showNotice("Erreur réseau lors de l'envoi de l'invitation.");
    }
  };

  const handleRespondFriendInvitation = async (
    invitationId: string,
    action: 'accept' | 'reject' | 'cancel'
  ) => {
    if (!profile) return;
    if (!isOnline) {
      showNotice('Connexion internet requise pour répondre à une invitation.');
      return;
    }
    const cloudNextStatus =
      action === 'accept'
        ? 'accepted'
        : action === 'reject'
        ? 'rejected'
        : 'cancelled';
    const localInv =
      incomingInvitations.find((i) => i.id === invitationId) ??
      outgoingInvitations.find((i) => i.id === invitationId) ??
      null;

    try {
      let res = await fetch(
        `/api/rencontre/invitations/${encodeURIComponent(invitationId)}/respond`,
        {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            responderCode: profile.code,
            action,
          }),
        }
      );

      // Si le serveur a redémarré entre-temps et ne connaît plus l'invitation, on la restaure puis on réessaie
      if (res.status === 404 && localInv && action === 'accept') {
        const restoreRes = await fetch('/api/rencontre/invitations/restore', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            callerCode: profile.code,
            invitation: localInv,
          }),
        });
        if (restoreRes.ok) {
          res = await fetch(
            `/api/rencontre/invitations/${encodeURIComponent(invitationId)}/respond`,
            {
              method: 'POST',
              headers: buildApiHeaders(true, profile.syncKey),
              body: JSON.stringify({
                responderCode: profile.code,
                action,
              }),
            }
          );
        }
      }

      if (res.status === 404 && (action === 'cancel' || action === 'reject')) {
        await updateFriendInvitationStatusInCloud(invitationId, cloudNextStatus);
        setIncomingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
        setOutgoingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
        showNotice(
          action === 'cancel' ? 'Invitation annulée.' : 'Invitation refusée.'
        );
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        addedContact?: Contact;
      };
      if (!res.ok) {
        showNotice(data.error || 'Impossible de traiter cette invitation.');
        return;
      }
      await updateFriendInvitationStatusInCloud(invitationId, cloudNextStatus);
      setIncomingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
      setOutgoingInvitations((prev) => prev.filter((i) => i.id !== invitationId));

      if (action === 'accept' && data.addedContact) {
        await mergeSyncedAccountState({
          contacts: [data.addedContact],
          messages: [],
          statuses: [],
        });
        await reloadStore();
        void markPairInvitationsAcceptedInCloud(
          profile.code,
          data.addedContact.code
        );
        showNotice(
          `${data.addedContact.name} (${data.addedContact.code}) a été ajouté à votre répertoire !`
        );
      } else if (action === 'reject') {
        showNotice('Invitation refusée.');
      } else if (action === 'cancel') {
        showNotice('Invitation annulée.');
      }
      await fetchRencontreInvitations();
    } catch {
      showNotice('Erreur réseau lors du traitement de l’invitation.');
    }
  };

  const handleUpdateRencontreProfile = async (patch: {
    avatarData?: string;
    bio?: string;
    city?: string;
    interests?: string[];
    mood?: string;
    rencontreVisible?: boolean;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!profile) return { ok: false, error: 'Profil indisponible.' };
    if (!isOnline) {
      return {
        ok: false,
        error: 'Connexion internet requise pour modifier votre profil Rencontre.',
      };
    }
    try {
      const res = await fetch('/api/rencontre/profile', {
        method: 'POST',
        headers: buildApiHeaders(true, profile.syncKey),
        body: JSON.stringify({
          code: profile.code,
          ...patch,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        profile?: {
          avatarData?: string;
          bio?: string;
          city?: string;
          mood?: string;
          interests?: string[];
          rencontreVisible?: boolean;
        };
      };
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || 'Impossible de mettre à jour le profil Rencontre.',
        };
      }
      const freshLocal = await getOrCreateProfile();
      const resolvedAvatar =
        typeof data.profile?.avatarData === 'string'
          ? data.profile.avatarData || undefined
          : typeof patch.avatarData === 'string'
          ? patch.avatarData || undefined
          : freshLocal.avatarData;
      const updatedProfile: UserProfile = {
        ...freshLocal,
        avatarData: resolvedAvatar,
        bio: data.profile?.bio ?? patch.bio ?? freshLocal.bio,
        city: data.profile?.city ?? patch.city ?? freshLocal.city,
        mood: data.profile?.mood ?? patch.mood ?? freshLocal.mood,
        interests:
          data.profile?.interests ?? patch.interests ?? freshLocal.interests,
        rencontreVisible:
          data.profile?.rencontreVisible ??
          patch.rencontreVisible ??
          freshLocal.rencontreVisible,
      };
      await saveProfile(updatedProfile);
      setProfile(updatedProfile);
      void syncRencontreProfileToCloud(updatedProfile, firebaseUser).catch(() => false);
      showNotice('Profil Rencontre enregistré.');
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Erreur réseau lors de la sauvegarde du profil Rencontre.',
      };
    }
  };

  const handleSaveAvatar = async (
    avatarData: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!profile) return { ok: false, error: 'Profil indisponible.' };
    const freshLocal = await getOrCreateProfile();
    const cleaned = avatarData.trim() || undefined;
    const updatedLocal: UserProfile = {
      ...freshLocal,
      avatarData: cleaned,
    };
    await saveProfile(updatedLocal);
    setProfile(updatedLocal);

    if (isOnline) {
      try {
        await fetch('/api/rencontre/profile', {
          method: 'POST',
          headers: buildApiHeaders(true, profile.syncKey),
          body: JSON.stringify({
            code: profile.code,
            avatarData: cleaned ?? '',
          }),
        });
      } catch {
        // ignore transient network error; local avatar stays saved
      }
      void syncRencontreProfileToCloud(updatedLocal, firebaseUser).catch(() => false);
    }

    showNotice(cleaned ? 'Photo de profil mise à jour.' : 'Photo de profil retirée.');
    return { ok: true };
  };

  const handleOwnerRemoveFromRencontre = async (
    targetUser: RencontreUserItem
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isOwnerAccount || !firebaseUser || !isVerifiedOwnerUser(firebaseUser)) {
      return { ok: false, error: 'Action réservée au propriétaire.' };
    }
    if (!isOnline) {
      return { ok: false, error: 'Connexion Internet requise.' };
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      const [serverResp, cloudOk] = await Promise.all([
        fetch('/api/owner/rencontre/remove', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            targetCode: targetUser.code,
            fallbackName: targetUser.name,
          }),
        })
          .then((r) => r.ok)
          .catch(() => false),
        hideOwnerRencontreDuplicateInCloud(
          firebaseUser,
          targetUser.code,
          targetUser.name
        ).catch(() => false),
      ]);
      if (!serverResp && !cloudOk) {
        return {
          ok: false,
          error: 'Impossible de retirer ce doublon pour le moment.',
        };
      }
      showNotice(`${targetUser.name} (${targetUser.code}) retiré d’Ondes Rencontre.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erreur lors de la suppression du doublon.' };
    }
  };

  const handleOpenContactByCode = (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    const match = contacts.find(
      (c) => !c.isGroup && c.code.toUpperCase() === clean
    );
    if (match) {
      handleOpenContact(match);
    } else {
      setActiveTab('directory');
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      file.type.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|m4v|3gp|avi|ogv)$/i.test(file.name)
    ) {
      try {
        const attachment = await fileToAttachment(file, { ecoMode });
        setDraftAttachment(attachment);
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Erreur lors de l'import de la vidéo."
        );
      }
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(
        file,
        ecoMode ? { maxDim: 640, quality: 0.52 } : undefined
      );
      setDraftAttachment({
        type: 'image',
        data: compressed,
        name: file.name || 'image.jpg',
        mime: 'image/jpeg',
        size: file.size,
      });
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : "Erreur lors de l'import de l'image."
      );
    }
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const attachment = await fileToAttachment(file, { ecoMode });
      setDraftAttachment(attachment);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : "Erreur lors de l'import de la vidéo."
      );
    }
  };

  const attachFileObject = async (file: File) => {
    try {
      const attachment = await fileToAttachment(file, { ecoMode });
      if (!isSafeAttachmentDataUrl(attachment.data)) {
        showNotice('Ce type de fichier actif n’est pas autorisé pour des raisons de sécurité.');
        return;
      }
      setDraftAttachment(attachment);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : "Erreur lors de l'import du fichier."
      );
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await attachFileObject(file);
  };

  const handleAudioRecorded = (result: RecordedAudioResult) => {
    setDraftAttachment({
      type: 'audio',
      data: result.dataUrl,
      rawData: result.dataUrl,
      name: result.fileName,
      mime: result.mimeType,
      size: result.size,
      voiceEffect: 'normal',
    });
  };

  const handleSelectVoiceEffect = async (effect: VoiceEffect) => {
    if (!draftAttachment || draftAttachment.type !== 'audio' || applyingEffect) {
      return;
    }
    const baseData = draftAttachment.rawData ?? draftAttachment.data;
    setApplyingEffect(true);
    try {
      const transformed = await applyVoiceEffectToWav(baseData, effect);
      setDraftAttachment({
        ...draftAttachment,
        rawData: baseData,
        data: transformed.dataUrl,
        size: transformed.size,
        mime: 'audio/wav',
        voiceEffect: effect,
      });
    } catch {
      showNotice("Impossible d'appliquer cet effet vocal.");
    } finally {
      setApplyingEffect(false);
    }
  };

  const handleOpenContact = async (contact: Contact) => {
    setSelectedContactId(contact.id);
    setActiveTab('chats');
    setMobileView('thread');
    setEditingMessage(null);
    setReplyingTo(null);
    setDraftText(draftsByContact[contact.id] ?? '');
    if (contact.unreadCount > 0) {
      await saveContact({ ...contact, unreadCount: 0 });
      await reloadStore();
    }
  };

  const handleDeletePending = async (msgId: string) => {
    await updateMessageStatus(msgId, 'synced');
    await reloadStore();
  };

  const handleClearThread = async () => {
    if (!selectedContact) return;
    await clearConversationMessages(selectedContact.id);
    await reloadStore();
    showNotice('Messages de la conversation effacés.');
  };

  const handleDeleteContact = async () => {
    if (!selectedContact) return;
    await deleteContactAndMessages(selectedContact.id);
    setSelectedContactId(null);
    setMobileView('list');
    await reloadStore();
    showNotice('Contact supprimé.');
  };

  const handleDeleteContactById = async (contactId: string) => {
    await deleteContactAndMessages(contactId);
    if (selectedContactId === contactId) {
      setSelectedContactId(null);
      setMobileView('list');
    }
    await reloadStore();
    showNotice('Contact supprimé du répertoire.');
  };

  const handleManualRefresh = async () => {
    if (!isOnline) {
      await reloadStore();
      showNotice('Hors ligne · données locales affichées.');
      return;
    }
    await Promise.all([
      syncPendingMessages(true),
      handleRefreshCertificationStatus(),
      refreshOwnerTotalUsers(),
      fetchCallHistory(),
    ]);
    await reloadStore();
    showNotice('Discussions, contacts et statuts actualisés.');
  };

  const isSelectedPeerConnected = Boolean(
    selectedContact && connectedPeers[selectedContact.code]
  );

  const showMobileBottomNav = !(activeTab === 'chats' && mobileView === 'thread');

  if (!authChecked || !profile) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 ondes-canvas-bg text-slate-900 dark:text-slate-100 p-6">
        <img
          src="/icon.svg"
          alt="Ondes"
          className="h-12 w-12 rounded-2xl shadow-sm"
          referrerPolicy="no-referrer"
        />
        <p className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
          Chargement d’Ondes…
        </p>
      </div>
    );
  }

  const isAuthenticatedAccount = Boolean(firebaseUser || profile.authUid);

  if (!isAuthenticatedAccount) {
    return (
      <>
        <LegacyMigrationBanner profile={profile} contacts={contacts} />
        <AuthModal
          fullPage
          isOnline={isOnline}
          canDismiss={false}
          currentUser={null}
          localProfile={{
            code: profile.code,
            name: profile.name,
            syncKey: profile.syncKey,
          }}
          onAuthenticated={handleAuthenticated}
          onOndesAuth={handleOndesAuthenticated}
        />
      </>
    );
  }

  const needsUsernameSetup =
    isAuthenticatedAccount &&
    pendingUsernameSetupCode !== null &&
    pendingUsernameSetupCode === profile.code.toUpperCase();

  if (needsUsernameSetup) {
    return (
      <>
        <LegacyMigrationBanner profile={profile} contacts={contacts} />
        <UsernameSetupGate
          profile={profile}
          contacts={contacts}
          isOnline={isOnline}
          onSaveUsername={handleCompleteSignupUsername}
          onSignOut={handleSignOutAuth}
        />
      </>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <LegacyMigrationBanner profile={profile} contacts={contacts} />
      {pendingAccountMigration && (
        <div
          role="region"
          aria-label="Confirmation de transfert de compte"
          className="shrink-0 border-b border-teal-200 bg-teal-50 px-3 py-2.5 text-teal-950 dark:border-teal-800 dark:bg-teal-950/70 dark:text-teal-100 sm:px-5"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs sm:text-sm min-w-0">
              Un autre compte Ondes a été ouvert depuis l’ancienne adresse :{' '}
              <span className="font-semibold">
                {pendingAccountMigration.name} ({pendingAccountMigration.code})
              </span>
              . Voulez-vous utiliser ce compte sur cet appareil ?
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void applyMigratedAccount(profile, pendingAccountMigration);
                }}
                className="min-h-[34px] rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
              >
                Utiliser ce compte
              </button>
              <button
                type="button"
                onClick={() => setPendingAccountMigration(null)}
                className="min-h-[34px] rounded-lg border border-teal-300 bg-white px-3 py-1 text-xs font-semibold text-teal-900 hover:bg-teal-100 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200 dark:hover:bg-slate-800 transition-colors"
              >
                Garder {profile.code}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Top Bar Contract: 1-row, 3 zones */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 sm:gap-3 lg:gap-4 xl:gap-6 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-5 lg:px-6 z-20">
        <button
          type="button"
          onClick={() => {
            setActiveTab('chats');
            setMobileView('list');
          }}
          className="inline-flex min-h-[44px] items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          <img
            src="/icon.svg"
            alt=""
            className="h-7 w-7 rounded-lg shadow-xs"
            referrerPolicy="no-referrer"
          />
          <span>Ondes</span>
        </button>

        <nav className="hidden lg:flex items-center gap-3 xl:gap-5 text-sm font-medium text-slate-600 dark:text-slate-400 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeTab === 'chats'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            {t('nav.chats')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calls')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeTab === 'calls'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            <span>{t('nav.calls')}</span>
            {unseenMissedCallsCount > 0 && (
              <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-md bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                {unseenMissedCallsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rencontre')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeTab === 'rencontre'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            <span>{t('nav.rencontre')}</span>
            {incomingInvitations.length > 0 && (
              <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-md bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                {incomingInvitations.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 tabular-nums ${
              activeTab === 'directory'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            {t('nav.directory')} ({directoryContacts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shorts')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeTab === 'shorts'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            {t('nav.channels')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('outbox')}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-slate-100 tabular-nums ${
              activeTab === 'outbox'
                ? 'text-teal-700 dark:text-teal-400 font-semibold'
                : ''
            }`}
          >
            <span className="xl:hidden">{t('nav.outbox')}</span>
            <span className="hidden xl:inline">{t('nav.outbox_full')}</span> ({pendingMessages.length})
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isOwnerAccount && (
            <button
              type="button"
              onClick={() => {
                void refreshOwnerTotalUsers();
                setShowProfileModal(true);
              }}
              aria-label={
                ownerTotalUsers !== null
                  ? `${ownerTotalUsers} ${t('header.on_ondes')}`
                  : t('header.registered')
              }
              title={
                ownerTotalUsers !== null
                  ? `${ownerTotalUsers} ${t('header.on_ondes')}`
                  : t('header.registered')
              }
              className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 sm:border-teal-200/70 dark:sm:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/40 px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <Users className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">
                {ownerTotalUsers !== null ? ownerTotalUsers : '·'}
              </span>
              <span className="hidden sm:inline">
                {ownerTotalUsers !== null ? `${ownerTotalUsers} ${t('header.on_ondes')}` : t('header.registered')}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={syncing}
            aria-label={t('common.refresh')}
            title={t('common.refresh')}
            className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0 lg:h-10 lg:w-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 lg:border-transparent bg-white dark:bg-slate-900 lg:bg-transparent dark:lg:bg-transparent sm:px-3 lg:px-0 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 ${
                syncing ? 'animate-spin' : ''
              }`}
            />
            <span className="hidden sm:inline lg:hidden">
              {syncing ? t('common.syncing') : t('common.refresh')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            aria-label={t('header.profile_title')}
            title={t('header.profile_title')}
            className="hidden lg:inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <User className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            aria-label={t('header.scan_qr')}
            className="inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 sm:gap-2 rounded-xl bg-teal-700 px-3 sm:px-3.5 py-2 text-xs font-medium text-white shadow-xs shadow-teal-900/15 hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">{t('header.qr_short')}</span>
            <span className="hidden sm:inline">{t('header.scan_qr')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            aria-label={t('header.profile_title')}
            title={t('header.profile_title')}
            className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <User className="h-4 w-4" />
          </button>
        </div>
      </header>

      {urgentNotice && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 border-b border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/70 px-4 py-2 text-amber-950 dark:text-amber-100 shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <p className="min-w-0 text-xs leading-snug line-clamp-2">
              <span className="font-bold">{urgentNotice.title} — </span>
              <span>{urgentNotice.message}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem('ondes_dismissed_urgent_id', urgentNotice.id);
              } catch {
                // ignore storage restriction
              }
              setUrgentNotice(null);
            }}
            aria-label="Fermer l’annonce urgente"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 hover:bg-amber-200/70 dark:hover:bg-amber-900/60 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {liveAlert && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 border-b border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/75 px-3.5 sm:px-4 py-2 text-rose-950 dark:text-rose-100 shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 animate-pulse" />
            <p className="min-w-0 text-xs leading-snug line-clamp-2">
              <span className="font-bold">EN DIRECT · {liveAlert.channelName} — </span>
              <span>
                {liveAlert.hostName} : {liveAlert.title}
              </span>
            </p>
          </div>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const targetId = liveAlert.channelId;
                setLiveAlert(null);
                setPendingLiveChannelId(targetId);
                setActiveTab('shorts');
                setMobileView('list');
              }}
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Regarder</span>
            </button>
            <button
              type="button"
              onClick={() => setLiveAlert(null)}
              aria-label="Fermer l’alerte de direct"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-800 dark:text-rose-200 hover:bg-rose-200/70 dark:hover:bg-rose-900/60 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showMonthlyUsernameAlert && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2.5 border-b border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/90 dark:bg-indigo-950/50 px-3.5 sm:px-6 py-2 text-slate-800 dark:text-slate-100 shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <User className="h-4 w-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
            <p className="min-w-0 text-xs leading-snug">
              <span className="font-semibold">
                {t('banner.username_reminder')}
              </span>
              <span className="hidden sm:inline text-slate-600 dark:text-slate-300">
                {' '}
                · {profile.name}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowMonthlyUsernameAlert(false);
                setFocusProfileUsername(true);
                setShowProfileModal(true);
              }}
              className="inline-flex min-h-[34px] items-center rounded-lg bg-indigo-700 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-800 transition-colors whitespace-nowrap"
            >
              {t('common.change')}
            </button>
            <button
              type="button"
              onClick={() => setShowMonthlyUsernameAlert(false)}
              aria-label={t('common.later')}
              className="inline-flex min-h-[34px] items-center rounded-lg px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/50 transition-colors whitespace-nowrap"
            >
              {t('common.later')}
            </button>
          </div>
        </div>
      )}

      {typeof window !== 'undefined' &&
        'Notification' in window &&
        notificationPermission === 'default' &&
        (profile.notificationsEnabled ?? true) &&
        !notifPromptDismissed && (
          <div
            role="region"
            aria-label={t('banner.enable_notif_title')}
            className="flex items-center justify-between gap-2.5 border-b border-teal-200/80 dark:border-teal-800/60 bg-teal-50/90 dark:bg-teal-950/45 px-3.5 sm:px-6 py-2 text-slate-800 dark:text-slate-100 shrink-0"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <p className="min-w-0 text-xs leading-snug">
                <span className="font-semibold">{t('banner.enable_notif_title')}</span>
                <span className="hidden sm:inline text-slate-600 dark:text-slate-300">
                  {' '}
                  {t('banner.enable_notif_desc')}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleNotifications}
                className="inline-flex min-h-[34px] items-center rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                {t('common.enable')}
              </button>
              <button
                type="button"
                onClick={handleDismissNotifPrompt}
                aria-label={t('common.later')}
                className="inline-flex min-h-[34px] items-center rounded-lg px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-teal-100/70 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap"
              >
                {t('common.later')}
              </button>
            </div>
          </div>
        )}

      {!isOnline && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 border-b border-amber-200/80 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/45 px-3.5 sm:px-6 py-2 text-xs text-amber-900 dark:text-amber-100 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
            <span className="truncate font-medium">
              {t('banner.offline')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {pendingMessages.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('outbox')}
                className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/40 whitespace-nowrap"
              >
                {t('nav.outbox')} ({pendingMessages.length})
              </button>
            )}
            {simulatedOffline && (
              <button
                type="button"
                onClick={() => setSimulatedOffline(false)}
                className="rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
              >
                {t('banner.leave_airplane')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar: Contacts & Statuts 24h */}
        <aside
          className={`relative ${
            mobileView === 'thread' ||
            activeTab === 'calls' ||
            activeTab === 'rencontre' ||
            activeTab === 'directory' ||
            activeTab === 'outbox' ||
            activeTab === 'shorts'
              ? 'hidden lg:flex'
              : 'flex'
          } w-full lg:w-[340px] xl:w-[380px] shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900`}
        >
          {/* Compact Profile & Connectivity Row */}
          <div className="border-b border-slate-100 dark:border-slate-800/80 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              {profile ? (
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="inline-flex min-h-[44px] items-center gap-2.5 min-w-0 rounded-xl px-1.5 -ml-1.5 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors text-left"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
                    {profile.avatarData ? (
                      <img
                        src={profile.avatarData}
                        alt={profile.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <User className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {profile.name}
                      </span>
                      {profile.isPremium && <VerifiedBadge size="xs" />}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isOnline ? (
                        <Wifi className="h-3 w-3 text-teal-700 dark:text-teal-400 shrink-0" />
                      ) : (
                        <WifiOff className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span className={isOnline ? '' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                        {isOnline ? t('common.online') : t('common.offline')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-teal-700 dark:text-teal-400 truncate">
                        {profile.code}
                      </span>
                      {ecoMode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                            {t('sidebar.eco')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  {isOnline ? (
                    <Wifi className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  )}
                  <span>{isOnline ? t('sidebar.network_ready') : t('common.offline')}</span>
                </div>
              )}

              <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('calls')}
                  aria-label={t('calls.title')}
                  title={t('calls.title')}
                  className="lg:hidden relative inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Phone className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>{t('nav.calls')}</span>
                  {unseenMissedCallsCount > 0 && (
                    <span className="inline-flex min-w-[16px] h-[16px] items-center justify-center rounded-md bg-rose-600 px-1 text-[9px] font-bold text-white tabular-nums">
                      {unseenMissedCallsCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  aria-label={t('profile.notifications')}
                  title={
                    (profile?.notificationsEnabled ?? true) &&
                    notificationPermission === 'granted'
                      ? t('common.enabled')
                      : t('common.enable')
                  }
                  className={`hidden lg:flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                    (profile?.notificationsEnabled ?? true) &&
                    notificationPermission === 'granted'
                      ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/50'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {profile?.notificationsEnabled ?? true ? (
                    <Bell className="h-4 w-4" />
                  ) : (
                    <BellOff className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowPremiumModal(true)}
                  aria-label="Ondes Premium"
                  title="Ondes Premium & Badge certifié"
                  className={`hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                    isPremiumCertified
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-sky-600 dark:hover:text-sky-400'
                  }`}
                >
                  <Crown className="h-4 w-4" />
                </button>

                {!firebaseUser && !profile?.authUid && (
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    aria-label="Se connecter"
                    title="Se connecter à mon compte"
                    className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors"
                  >
                    <LogIn className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Grand bouton Installer l'app (toujours visible tant que non installée) */}
          <div className="px-4 pt-3 empty:hidden">
            <PWAInstallButton variant="prominent" />
          </div>

          {/* Search & Add Contact */}
          <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('sidebar.search_placeholder')}
                className="w-full min-h-[44px] rounded-xl border border-transparent bg-slate-100/80 dark:bg-slate-800/70 pl-10 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowGroupCreateModal(true)}
              aria-label="Nouveau groupe (Premium)"
              title={
                isPremiumCertified
                  ? 'Créer un groupe de discussion'
                  : 'Créer un groupe (Ondes Premium requis)'
              }
              className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-400 transition-colors shrink-0"
            >
              <Users className="h-5 w-5" />
              {!isPremiumCertified && (
                <Crown className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-white dark:bg-slate-900 p-0.5 text-sky-600 dark:text-sky-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setContactModalData({ open: true, editing: null })}
              aria-label={t('main.add_contact')}
              title={t('main.add_contact')}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-400 transition-colors shrink-0"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>

          {/* Statuts 24 heures */}
          <StatusBar
            profile={profile}
            statuses={statuses}
            syncing={syncing}
            isOnline={isOnline}
            onRefresh={() => void handleManualRefresh()}
            onCreateStatus={() => setShowCreateStatus(true)}
            onOpenAuthorStatuses={(authorCode) => setViewingAuthorCode(authorCode)}
          />

          {/* Contact List */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1 pb-28 lg:pb-20">
            {filteredContacts.length === 0 ? (
              searchQuery.trim() ? (
                <div className="px-6 py-10 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t('sidebar.no_match', { query: searchQuery.trim() })}
                </div>
              ) : (
                <div className="m-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 text-center space-y-3.5">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t('sidebar.empty_title')}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {t('sidebar.empty_desc')}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setContactModalData({ open: true, editing: null })
                      }
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('sidebar.add')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowScanner(true)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <QrCode className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>{t('header.scan_qr')}</span>
                    </button>
                  </div>
                </div>
              )
            ) : (
              filteredContacts.map((contact) => {
                const contactMsgs = messages.filter(
                  (m) => m.contactId === contact.id
                );
                const lastMsg = contactMsgs[contactMsgs.length - 1];
                const queuedCount = contactMsgs.filter(
                  (m) => m.direction === 'outgoing' && m.status === 'pending'
                ).length;
                const isSelected =
                  selectedContactId === contact.id && activeTab === 'chats';
                const initials = contact.name
                  .split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();

                const savedDraft = draftsByContact[contact.id]?.trim();

                const previewText = lastMsg
                  ? lastMsg.deletedForEveryone
                    ? t('sidebar.deleted_msg')
                    : lastMsg.lockedCipher
                    ? t('sidebar.encrypted_msg')
                    : lastMsg.poll
                    ? `📊 ${lastMsg.poll.question}`
                    : lastMsg.text ||
                      (lastMsg.attachmentType === 'image'
                        ? 'Image'
                        : lastMsg.attachmentType === 'video'
                        ? `Vidéo : ${lastMsg.attachmentName ?? 'clip'}`
                        : lastMsg.attachmentType === 'file'
                        ? `Fichier : ${lastMsg.attachmentName ?? 'document'}`
                        : 'Mémo vocal')
                  : contact.isGroup
                  ? `${contact.members?.length ?? 0} ${t('common.members')}`
                  : contact.note || contact.code;

                const contactUpper = (contact.groupCode || contact.code).toUpperCase();
                const isContactTyping = Boolean(
                  typingPeersByContact[contactUpper] &&
                    Date.now() - typingPeersByContact[contactUpper].at < 4500
                );
                const contactPresence = !contact.isGroup
                  ? peerPresenceByCode[contact.code.toUpperCase()]
                  : undefined;

                return (
                  <button
                    key={contact.id}
                    type="button"
                    onClick={() => handleOpenContact(contact)}
                    className={`flex w-full min-h-[72px] lg:min-h-[64px] items-center gap-3.5 rounded-2xl px-3.5 py-3 lg:py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-teal-50/90 dark:bg-teal-950/35 ring-1 ring-teal-600/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        className={`flex h-12 w-12 items-center justify-center overflow-hidden rounded-full font-display text-sm font-semibold ${getAvatarTone(
                          contact.code
                        )}`}
                      >
                        {contact.isGroup ? (
                          <Users className="h-5 w-5" />
                        ) : contact.avatarData ? (
                          <img
                            src={contact.avatarData}
                            alt={contact.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          initials || 'ON'
                        )}
                      </div>
                      {contactPresence?.isOnline && (
                        <span
                          aria-label={t('common.online')}
                          className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="truncate text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                            {contact.name}
                          </span>
                          {contact.isPremium && <VerifiedBadge size="xs" />}
                          {contact.passphrase && (
                            <Lock
                              className="h-3 w-3 text-teal-700 dark:text-teal-400 shrink-0"
                              aria-label={t('common.encrypted')}
                            />
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] tabular-nums shrink-0">
                          {contact.unreadCount > 0 && (
                            <span className="font-semibold text-teal-700 dark:text-teal-400">
                              {contact.unreadCount}{' '}
                              {contact.unreadCount > 1
                                ? t('sidebar.new_plural')
                                : t('sidebar.new_singular')}
                            </span>
                          )}
                          {contact.unreadCount > 0 && lastMsg && (
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              ·
                            </span>
                          )}
                          {lastMsg && (
                            <span className="text-slate-400">
                              {new Intl.DateTimeFormat(locale, {
                                hour: '2-digit',
                                minute: '2-digit',
                              }).format(new Date(lastMsg.createdAt))}
                            </span>
                          )}
                        </div>
                      </div>
                      {isContactTyping ? (
                        <p className="mt-1 truncate text-xs font-medium text-teal-700 dark:text-teal-400">
                          {t('sidebar.typing')}
                        </p>
                      ) : savedDraft ? (
                        <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            {t('sidebar.draft')}{' '}
                          </span>
                          {savedDraft}
                        </p>
                      ) : (
                        <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                          {queuedCount > 0 && (
                            <span className="font-medium text-amber-700 dark:text-amber-400">
                              {queuedCount} {t('sidebar.queued')} ·{' '}
                            </span>
                          )}
                          {previewText}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {activeTab === 'chats' && (
            <button
              type="button"
              onClick={() => setShowSarceyOverlay(true)}
              aria-label={
                lang === 'en'
                  ? 'Open Sarcey Assistant'
                  : lang === 'de'
                  ? 'Sarcey-Assistent öffnen'
                  : lang === 'zh'
                  ? '打开 Sarcey 助手'
                  : 'Ouvrir Sarcey Assistant'
              }
              title={
                lang === 'de'
                  ? 'Sarcey-Assistent'
                  : lang === 'zh'
                  ? 'Sarcey 助手'
                  : 'Sarcey Assistant'
              }
              className="absolute bottom-20 right-4 lg:bottom-4 lg:right-4 z-20 inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-teal-700 hover:bg-teal-800 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-teal-950/25 border border-teal-600/40 transition-all active:scale-95 whitespace-nowrap"
            >
              <Bot className="h-5 w-5 shrink-0" />
              <span>Sarcey</span>
            </button>
          )}
        </aside>

        {/* Right Area: Assistant, Outbox, or Active Thread */}
        <main
          className={`relative ${
            mobileView === 'list' && activeTab === 'chats'
              ? 'hidden lg:flex'
              : 'flex'
          } min-w-0 flex-1 flex-col ${
            activeTab === 'chats' && selectedContact?.themeTone
              ? THREAD_THEMES.find((t) => t.id === selectedContact.themeTone)
                  ?.canvasClass ?? 'ondes-canvas-bg'
              : 'ondes-canvas-bg'
          }`}
        >
          {activeTab === 'chats' && selectedContact?.wallpaperData && (
            <>
              <img
                src={selectedContact.wallpaperData}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-white/75 dark:bg-slate-950/75 backdrop-blur-[1px]"
              />
            </>
          )}
          {activeTab === 'calls' && profile ? (
            <CallsHistoryView
              calls={callLogs}
              contacts={contacts}
              onStartCall={(peerCode, peerName, mediaKind, peerPremium) => {
                const clean = peerCode.trim().toUpperCase();
                const matched = contacts.find(
                  (c) => !c.isGroup && c.code.toUpperCase() === clean
                );
                const targetContact: Contact = matched ?? {
                  id: `call-peer-${clean}`,
                  code: clean,
                  name: peerName || clean,
                  isPremium: peerPremium,
                  lastMessageAt: Date.now(),
                  unreadCount: 0,
                };
                void startCall(targetContact, mediaKind);
              }}
              onOpenChatByCode={(peerCode, peerName) => {
                const clean = peerCode.trim().toUpperCase();
                const matched = contacts.find(
                  (c) => !c.isGroup && c.code.toUpperCase() === clean
                );
                if (matched) {
                  void handleOpenContact(matched);
                  return;
                }
                const created: Contact = {
                  id: crypto.randomUUID(),
                  code: clean,
                  name: peerName || clean,
                  lastMessageAt: Date.now(),
                  unreadCount: 0,
                };
                void saveContact(created)
                  .then(() => reloadStore())
                  .then(() => handleOpenContact(created));
              }}
              onClearHistory={handleClearCallHistory}
              onBackToChats={() => {
                setActiveTab('chats');
                setMobileView('list');
              }}
            />
          ) : activeTab === 'rencontre' && profile ? (
            <RencontreView
              myCode={profile.code}
              profile={profile}
              isOnline={isOnline}
              contacts={contacts}
              incomingInvitations={incomingInvitations}
              outgoingInvitations={outgoingInvitations}
              buildHeaders={(includeJson) =>
                buildApiHeaders(includeJson, profile.syncKey)
              }
              onSendInvitation={handleSendFriendInvitation}
              onRespondInvitation={handleRespondFriendInvitation}
              onOpenContactByCode={handleOpenContactByCode}
              onRefreshInvitations={fetchRencontreInvitations}
              onUpdateRencontreProfile={handleUpdateRencontreProfile}
              onFetchCloudUsers={
                profile
                  ? async () => {
                      const cloudList = await fetchPublicRencontreProfilesFromCloud(
                        profile.code
                      );
                      if (firebaseUser && isVerifiedOwnerUser(firebaseUser)) {
                        void (async () => {
                          try {
                            const entries =
                              await backfillOwnerRencontreProfilesFromUsers(
                                firebaseUser
                              );
                            if (entries.length === 0) return;
                            const idToken = await firebaseUser.getIdToken();
                            await fetch('/api/rencontre/hydrate', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${idToken}`,
                              },
                              body: JSON.stringify({ entries }),
                            });
                          } catch {
                            // non-fatal background hydration
                          }
                        })();
                      }
                      return cloudList;
                    }
                  : undefined
              }
              onNotify={showNotice}
              isOwnerAccount={isOwnerAccount}
              onOwnerRemoveFromRencontre={handleOwnerRemoveFromRencontre}
              focusInvitationsNonce={focusInvitationsNonce}
            />
          ) : activeTab === 'directory' && profile ? (
            <DirectoryView
              myCode={profile.code}
              myName={profile.name}
              contacts={contacts}
              onSaveContact={handleSaveContactModal}
              onOpenContact={handleOpenContact}
              onEditContact={(c) =>
                setContactModalData({ open: true, editing: c })
              }
              onDeleteContact={handleDeleteContactById}
              onOpenScanner={() => setShowScanner(true)}
            />
          ) : activeTab === 'shorts' ? (
            <ChannelsView
              myCode={profile?.code ?? ''}
              myName={profile?.name ?? ''}
              firebaseUser={firebaseUser}
              isOwnerAccount={isOwnerAccount}
              contacts={contacts}
              isOnline={isOnline}
              ecoMode={ecoMode}
              buildApiHeaders={buildApiHeaders}
              getOwnerIdToken={
                firebaseUser ? () => firebaseUser.getIdToken() : undefined
              }
              syncKey={profile?.syncKey}
              initialChannelInvite={initialChannelInvite}
              onConsumeChannelInvite={() => {
                setInitialChannelInvite(null);
                try {
                  sessionStorage.removeItem('ondes_pending_channel_invite');
                } catch {
                  // ignore storage error
                }
              }}
              onSendPostToContact={(text, contactId) =>
                void handleSendChannelPostToContact(text, contactId)
              }
              wsConnected={wsConnected}
              getIceServers={getLiveIceServers}
              sendLiveWs={sendLiveWs}
              subscribeLiveEvents={subscribeLiveEvents}
              pendingLiveChannelId={pendingLiveChannelId}
              onConsumeLiveChannel={() => setPendingLiveChannelId(null)}
              onNotice={showNotice}
            />
          ) : activeTab === 'outbox' ? (
            <OutboxView
              pendingMessages={pendingMessages}
              contacts={contacts}
              isOnline={isOnline}
              syncing={syncing}
              onSyncNow={() => syncPendingMessages(true)}
              onShareAsQR={handleShareMessageAsQR}
              onOpenContact={(contactId) => {
                setSelectedContactId(contactId);
                setActiveTab('chats');
                setMobileView('thread');
              }}
              onDeletePending={handleDeletePending}
            />
          ) : selectedContact ? (
            <>
              {/* Thread Header */}
              <div className="relative flex min-h-[64px] shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-2.5 z-10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label={t('thread.back_chats')}
                    className="lg:hidden flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <div className="relative hidden sm:block shrink-0">
                    <div
                      className={`flex h-10 w-10 items-center justify-center overflow-hidden rounded-full font-display text-xs font-semibold ${getAvatarTone(
                        selectedContact.code
                      )}`}
                    >
                      {selectedContact.isGroup ? (
                        <Users className="h-5 w-5" />
                      ) : selectedContact.avatarData ? (
                        <img
                          src={selectedContact.avatarData}
                          alt={selectedContact.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        selectedContact.name
                          .split(' ')
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()
                      )}
                    </div>
                    {!selectedContact.isGroup &&
                      peerPresenceByCode[selectedContact.code.toUpperCase()]
                        ?.isOnline && (
                        <span
                          aria-label={t('common.online')}
                          className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500"
                        />
                      )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h1 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {selectedContact.name}
                      </h1>
                      {selectedContact.isPremium && <VerifiedBadge size="xs" />}
                    </div>
                    {(() => {
                      const activeKey = (
                        selectedContact.groupCode || selectedContact.code
                      ).toUpperCase();
                      const typingInfo = typingPeersByContact[activeKey];
                      const isTypingNow = Boolean(
                        typingInfo && Date.now() - typingInfo.at < 4500
                      );
                      const presence = !selectedContact.isGroup
                        ? peerPresenceByCode[selectedContact.code.toUpperCase()]
                        : undefined;

                      if (isTypingNow) {
                        return (
                          <p className="truncate text-xs font-medium text-teal-700 dark:text-teal-400">
                            {selectedContact.isGroup && typingInfo?.fromName
                              ? `${typingInfo.fromName} ${t('thread.writing')}`
                              : t('sidebar.typing')}
                          </p>
                        );
                      }

                      return (
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {presence?.isOnline ? (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              {t('common.online')} ·{' '}
                            </span>
                          ) : presence?.lastSeenAt ? (
                            <span>
                              {formatLastSeenLabel(presence.lastSeenAt)} ·{' '}
                            </span>
                          ) : null}
                          <span className="font-mono">{selectedContact.code}</span>
                          {selectedContact.isGroup && (
                            <> · {selectedContact.members?.length ?? 0} {t('common.members')}</>
                          )}
                          {selectedContact.passphrase && (
                            <span className="text-teal-700 dark:text-teal-400">
                              {' '}
                              · {t('common.encrypted')}
                            </span>
                          )}
                          {isSelectedPeerConnected && (
                            <span className="text-teal-700 dark:text-teal-400 font-medium">
                              {' '}
                              · {t('thread.p2p_active')}
                            </span>
                          )}
                        </p>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      selectedContact.isGroup
                        ? startGroupCall(selectedContact, 'audio')
                        : startCall(selectedContact, 'audio')
                    }
                    aria-label={
                      selectedContact.isGroup
                        ? 'Appel vocal groupé (Premium)'
                        : 'Appel vocal'
                    }
                    title={
                      selectedContact.isGroup
                        ? isPremiumCertified
                          ? 'Lancer un appel audio groupé'
                          : 'Appel audio groupé réservé aux comptes Premium'
                        : 'Passer un appel audio'
                    }
                    className="relative flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 shrink-0 transition-colors"
                  >
                    <Phone className="h-4 w-4" />
                    {selectedContact.isGroup && !isPremiumCertified && (
                      <Crown className="absolute -top-1 -right-1 h-3 w-3 text-sky-600 dark:text-sky-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectedContact.isGroup
                        ? startGroupCall(selectedContact, 'video')
                        : startCall(selectedContact, 'video')
                    }
                    aria-label={
                      selectedContact.isGroup
                        ? 'Appel vidéo groupé (Premium)'
                        : 'Appel vidéo'
                    }
                    title={
                      selectedContact.isGroup
                        ? isPremiumCertified
                          ? 'Lancer un appel vidéo groupé'
                          : 'Appel vidéo groupé réservé aux comptes Premium'
                        : 'Passer un appel vidéo'
                    }
                    className="relative flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 shrink-0 transition-colors"
                  >
                    <Video className="h-4 w-4" />
                    {selectedContact.isGroup && !isPremiumCertified && (
                      <Crown className="absolute -top-1 -right-1 h-3 w-3 text-sky-600 dark:text-sky-400" />
                    )}
                  </button>

                  {!selectedContact.isGroup && (
                    <button
                      type="button"
                      onClick={() => setShowP2PModal(true)}
                      className={`hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isSelectedPeerConnected
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                          : 'border-slate-200/80 dark:border-slate-700/80 bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Radio className="h-3.5 w-3.5" />
                      <span>{t('thread.p2p_local')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreadSearch((v) => !v);
                      setThreadSearchQuery('');
                      setActiveSearchMatchIdx(0);
                    }}
                    aria-label="Rechercher dans la conversation"
                    title="Rechercher un message dans ce fil"
                    className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl transition-colors shrink-0 ${
                      showThreadSearch
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowThemePicker((v) => !v)}
                    aria-label="Ambiance de la discussion"
                    title="Personnaliser le fond de discussion"
                    className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                  >
                    <Palette className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setContactModalData({ open: true, editing: selectedContact })
                    }
                    aria-label="Paramètres du contact"
                    title="Modifier ou chiffrer cette discussion"
                    className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearThread}
                    aria-label="Vider la conversation"
                    title="Effacer les messages"
                    className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>

                  {/* Menu mobile regroupant les options secondaires */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowThemePicker(false);
                      setShowThreadMenu((v) => !v);
                    }}
                    aria-label="Plus d’actions"
                    aria-expanded={showThreadMenu}
                    className="sm:hidden flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>

                {showThreadMenu && (
                  <div className="sm:hidden absolute right-3 top-[62px] z-30 w-56 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl space-y-1">
                    {!selectedContact.isGroup && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowThreadMenu(false);
                          setShowP2PModal(true);
                        }}
                        className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Radio className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <span>
                          {isSelectedPeerConnected ? 'P2P local actif' : 'Connexion P2P locale'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowThreadMenu(false);
                        setShowThemePicker(true);
                      }}
                      className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Palette className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>Ambiance & fond d’écran</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowThreadMenu(false);
                        setContactModalData({ open: true, editing: selectedContact });
                      }}
                      className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-4 w-4 text-slate-500 shrink-0" />
                      <span>Paramètres et chiffrement</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowThreadMenu(false);
                        handleClearThread();
                      }}
                      className="flex w-full min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                      <span>Effacer la discussion</span>
                    </button>
                  </div>
                )}

                {showThemePicker && (
                  <div className="absolute right-3 sm:right-6 top-[62px] z-30 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-xl space-y-3">
                    <div>
                      <p className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Ambiance du fil
                      </p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {THREAD_THEMES.map((t) => {
                          const active =
                            (selectedContact.themeTone ?? 'default') === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleChangeContactTheme(t.id)}
                              className={`flex flex-col items-center gap-1 rounded-xl p-1.5 text-[10px] transition-colors ${
                                active
                                  ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span
                                className={`relative flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 dark:border-slate-600 ${t.swatchClass}`}
                              >
                                {active && <Check className="h-3 w-3 text-white drop-shadow-xs" />}
                              </span>
                              <span className="truncate max-w-full">{t.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-slate-200/80 dark:border-slate-800 pt-2.5 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Image de fond locale
                      </p>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                          <Upload className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                          <span>Choisir une photo</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) void handleChangeWallpaper(file);
                            }}
                            className="hidden"
                          />
                        </label>
                        {selectedContact.wallpaperData && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveWallpaper()}
                            aria-label="Retirer le fond personnalisé"
                            className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* In-Thread Search Bar */}
              {showThreadSearch && (
                <div className="relative z-10 flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      autoFocus
                      value={threadSearchQuery}
                      onChange={(e) => {
                        setThreadSearchQuery(e.target.value);
                        setActiveSearchMatchIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && threadSearchMatches.length > 0) {
                          e.preventDefault();
                          handleJumpToSearchMatch(e.shiftKey ? -1 : 1);
                        }
                      }}
                      placeholder={t('thread.search_placeholder')}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  {threadSearchQuery.trim() && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {threadSearchMatches.length > 0
                        ? `${activeSearchMatchIdx + 1} / ${threadSearchMatches.length}`
                        : t('thread.no_results')}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={threadSearchMatches.length === 0}
                    onClick={() => handleJumpToSearchMatch(-1)}
                    aria-label="Résultat précédent"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={threadSearchMatches.length === 0}
                    onClick={() => handleJumpToSearchMatch(1)}
                    aria-label="Résultat suivant"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowThreadSearch(false);
                      setThreadSearchQuery('');
                    }}
                    aria-label={t('common.close')}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Pinned Message Banner */}
              {pinnedThreadMessage && (
                <div className="relative z-10 flex items-center justify-between gap-2 border-b border-amber-200/80 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/50 backdrop-blur-md px-3 sm:px-6 py-2">
                  <button
                    type="button"
                    onClick={() => handleJumpToMessage(pinnedThreadMessage.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Pin className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {t('thread.pinned_msg')} ·{' '}
                        {pinnedThreadMessage.direction === 'outgoing'
                          ? profile?.name
                          : pinnedThreadMessage.senderName || selectedContact.name}
                      </p>
                      <p className="truncate text-xs text-slate-700 dark:text-slate-200">
                        {pinnedThreadMessage.lockedCipher
                          ? t('sidebar.encrypted_msg')
                          : pinnedThreadMessage.poll
                          ? `📊 ${pinnedThreadMessage.poll.question}`
                          : pinnedThreadMessage.text ||
                            pinnedThreadMessage.attachmentName ||
                            'Pièce jointe'}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePinMessage(pinnedThreadMessage)}
                    aria-label={t('thread.unpin')}
                    title={t('thread.unpin')}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/50 shrink-0"
                  >
                    <PinOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Message Feed */}
              <div
                onDragOver={(e) => {
                  if (e.dataTransfer?.types?.includes('Files')) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (!isDraggingFile) setIsDraggingFile(true);
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    e.currentTarget === e.target ||
                    !e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    setIsDraggingFile(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const droppedFile = e.dataTransfer?.files?.[0];
                  if (droppedFile && !editingMessage) {
                    void attachFileObject(droppedFile);
                  }
                }}
                className="relative flex-1 min-h-0 flex flex-col"
              >
                {isDraggingFile && (
                  <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-500 bg-teal-50/90 dark:bg-teal-950/85 backdrop-blur-xs text-center p-6">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm">
                      <Upload className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-teal-950 dark:text-teal-100">
                      Déposez votre fichier pour l’envoyer à {selectedContact.name}
                    </p>
                    <p className="text-xs text-teal-800/80 dark:text-teal-300/80">
                      PDF, ZIP, RAR, Word, Excel / Classeurs, PowerPoint, CSV, Images, Vidéos… (max 14 Mo)
                    </p>
                  </div>
                )}
                <div
                  ref={chatScrollRef}
                  onScroll={handleChatScroll}
                  className="relative z-0 flex-1 overflow-y-auto px-4 sm:px-6 py-5"
                >
                  <div className="mx-auto max-w-3xl space-y-4">
                    {threadMessages.length === 0 ? (
                      <div className="mx-auto max-w-md rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-6 sm:p-8 text-center shadow-xs my-8">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {t('thread.no_messages', { name: selectedContact.name })}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {t('thread.no_messages_hint')}
                        </p>
                      </div>
                    ) : (
                      threadMessages.map((msg, idx) => {
                        const msgDate = new Date(msg.createdAt);
                        const prevDate =
                          idx > 0 ? new Date(threadMessages[idx - 1].createdAt) : null;
                        const showDaySeparator =
                          idx === 0 ||
                          !prevDate ||
                          msgDate.getFullYear() !== prevDate.getFullYear() ||
                          msgDate.getMonth() !== prevDate.getMonth() ||
                          msgDate.getDate() !== prevDate.getDate();

                        let dayLabel = '';
                        if (showDaySeparator) {
                          const nowDate = new Date();
                          const todayMidnight = new Date(
                            nowDate.getFullYear(),
                            nowDate.getMonth(),
                            nowDate.getDate()
                          ).getTime();
                          const msgMidnight = new Date(
                            msgDate.getFullYear(),
                            msgDate.getMonth(),
                            msgDate.getDate()
                          ).getTime();
                          const diffDays = Math.round(
                            (todayMidnight - msgMidnight) / (1000 * 60 * 60 * 24)
                          );
                          if (diffDays === 0) {
                            dayLabel = t('common.today');
                          } else if (diffDays === 1) {
                            dayLabel = t('common.yesterday');
                          } else {
                            const formatted = new Intl.DateTimeFormat(locale, {
                              weekday: 'long',
                              day: 'numeric',
                              month: 'long',
                              ...(msgDate.getFullYear() !== nowDate.getFullYear()
                                ? { year: 'numeric' as const }
                                : {}),
                            }).format(msgDate);
                            dayLabel =
                              formatted.charAt(0).toUpperCase() + formatted.slice(1);
                          }
                        }

                        return (
                          <React.Fragment key={msg.id}>
                            {showDaySeparator && (
                              <div className="my-3 flex items-center gap-3">
                                <span className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800/90" />
                                <span className="rounded-full border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 px-3 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 shadow-2xs">
                                  {dayLabel}
                                </span>
                                <span className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800/90" />
                              </div>
                            )}
                            <MessageBubble
                              message={msg}
                              myCode={profile?.code ?? ''}
                              isGroup={Boolean(selectedContact.isGroup)}
                              ecoMode={ecoMode}
                              isPinned={selectedContact.pinnedMessageId === msg.id}
                              isActiveSearchMatch={Boolean(
                                showThreadSearch &&
                                  threadSearchQuery.trim() &&
                                  threadSearchMatches[activeSearchMatchIdx] === msg.id
                              )}
                              canRevealDeleted={Boolean(
                                isPremiumCertified && msg.direction !== 'outgoing'
                              )}
                              searchQuery={showThreadSearch ? threadSearchQuery : undefined}
                              onShareAsQR={handleShareMessageAsQR}
                              onUnlockEncrypted={handleUnlockEncrypted}
                              onReply={(m) => {
                                setEditingMessage(null);
                                setReplyingTo(m);
                              }}
                              onToggleReaction={handleToggleReaction}
                              onTogglePin={handleTogglePinMessage}
                              onJumpToMessage={handleJumpToMessage}
                              onStartSelfDestruct={handleStartSelfDestruct}
                              onVotePoll={handleVotePoll}
                              onEdit={handleStartEditMessage}
                              onForward={(m) => setForwardingMessage(m)}
                              onDeleteForEveryone={handleDeleteMessageForEveryone}
                            />
                          </React.Fragment>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {showScrollToBottom && threadMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={scrollToBottomOfChat}
                    aria-label="Revenir en bas de la discussion"
                    title="Revenir aux derniers messages"
                    className="absolute bottom-4 right-4 sm:right-6 z-20 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-teal-700 dark:text-teal-300 shadow-lg hover:bg-teal-50 dark:hover:bg-slate-800 transition-all active:scale-95"
                  >
                    <ArrowDown className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline">{t('thread.bottom')}</span>
                    {unreadBelowCount > 0 && (
                      <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        {unreadBelowCount > 99 ? '99+' : unreadBelowCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* Responsive Composer Dock */}
              <div className="relative z-10 shrink-0 border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 sm:px-6 sm:py-3.5 pb-safe">
                <div className="mx-auto max-w-3xl space-y-2">
                  {editingMessage && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/35 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Pencil className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-semibold text-teal-900 dark:text-teal-200">
                            {t('composer.edit_msg')}
                          </span>
                          <p className="truncate text-slate-600 dark:text-slate-400">
                            {editingMessage.text}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelEditMessage}
                        aria-label={t('common.cancel')}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {replyingTo && !editingMessage && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <CornerUpLeft className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {t('composer.reply_to', {
                              name:
                                replyingTo.direction === 'outgoing'
                                  ? profile?.name ?? ''
                                  : selectedContact.name,
                            })}
                          </span>
                          <p className="truncate text-slate-500 dark:text-slate-400">
                            {replyingTo.text ||
                              (replyingTo.poll
                                ? `📊 ${replyingTo.poll.question}`
                                : replyingTo.attachmentName || 'Pièce jointe')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        aria-label={t('common.cancel')}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {composerMode !== 'normal' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        {composerMode === 'secret' ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            {t('composer.secret_active')}
                          </>
                        ) : (
                          <>
                            <Flame className="h-3.5 w-3.5" />
                            {t('composer.ephemeral_active', {
                              duration: formatEphemeralDurationLabel(ephemeralDurationSec),
                            })}
                          </>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {composerMode === 'ephemeral' &&
                          (
                            [
                              { sec: 86400, label: '1j' },
                              { sec: 604800, label: '7j' },
                              { sec: 2592000, label: '30j' },
                              { sec: 30, label: '30s' },
                            ] as Array<{ sec: EphemeralDurationSec; label: string }>
                          ).map((opt) => (
                            <button
                              key={opt.sec}
                              type="button"
                              onClick={() => setEphemeralDurationSec(opt.sec)}
                              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
                                ephemeralDurationSec === opt.sec
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-amber-100/80 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 hover:bg-amber-200/80'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => setComposerMode('normal')}
                          className="ml-1 text-[11px] font-semibold hover:underline"
                        >
                          {t('composer.disable')}
                        </button>
                      </div>
                    </div>
                  )}

                  {draftAttachment && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {draftAttachment.type === 'image' ? (
                            <img
                              src={draftAttachment.data}
                              alt="Aperçu"
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 rounded-lg object-cover shrink-0"
                            />
                          ) : draftAttachment.type === 'video' ? (
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 shrink-0">
                              <Film className="h-5 w-5" />
                            </div>
                          ) : draftAttachment.type === 'audio' ? (
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 shrink-0">
                              <FileAudio className="h-5 w-5" />
                            </div>
                          ) : (() => {
                            const draftMeta = inferDocumentMeta(
                              draftAttachment.name,
                              draftAttachment.mime
                            );
                            const DraftDocIcon =
                              draftMeta.category === 'sheet'
                                ? FileSpreadsheet
                                : draftMeta.category === 'archive'
                                ? FileArchive
                                : draftMeta.category === 'slide'
                                ? Presentation
                                : FileText;
                            return (
                              <div
                                className={`flex h-10 w-10 items-center justify-center rounded-lg shrink-0 ${draftMeta.iconBgClass}`}
                              >
                                <DraftDocIcon className="h-5 w-5" />
                              </div>
                            );
                          })()}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {draftAttachment.type === 'file' && (() => {
                                const draftMeta = inferDocumentMeta(
                                  draftAttachment.name,
                                  draftAttachment.mime
                                );
                                return (
                                  <span
                                    className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${draftMeta.badgeClass}`}
                                  >
                                    {draftMeta.badge}
                                  </span>
                                );
                              })()}
                              <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                {draftAttachment.name}
                              </p>
                            </div>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {draftAttachment.type === 'file'
                                ? `${inferDocumentMeta(draftAttachment.name, draftAttachment.mime).categoryLabel} · `
                                : ''}
                              {formatBytes(draftAttachment.size)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDraftAttachment(null)}
                          aria-label="Retirer la pièce jointe"
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {draftAttachment.type === 'video' && (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          src={draftAttachment.data}
                          className="max-h-48 w-full rounded-lg bg-black"
                        />
                      )}

                      {draftAttachment.type === 'audio' && (
                        <div className="space-y-2">
                          <AudioMessagePlayer
                            dataUrl={draftAttachment.data}
                            fileName={draftAttachment.name}
                            mimeType={draftAttachment.mime}
                            voiceEffect={draftAttachment.voiceEffect}
                            variant="incoming"
                            showHeader={false}
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                              {t('composer.voice_effect')}
                            </span>
                            {VOICE_EFFECTS.map((eff) => {
                              const active =
                                (draftAttachment.voiceEffect ?? 'normal') ===
                                eff.id;
                              return (
                                <button
                                  key={eff.id}
                                  type="button"
                                  disabled={applyingEffect}
                                  onClick={() => handleSelectVoiceEffect(eff.id)}
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'bg-teal-700 text-white'
                                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  } disabled:opacity-50`}
                                >
                                  {eff.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Unified Sleek Composer Dock (Mobile & Desktop) */}
                  <div className="relative flex flex-col sm:flex-row sm:items-end gap-2.5">
                    {showComposerTools && !editingMessage && (
                      <ComposerToolsPopover
                        anchorRef={composerToolsBtnRef}
                        composerMode={composerMode}
                        ephemeralDurationSec={ephemeralDurationSec}
                        canSendQr={Boolean(draftText.trim() && !draftAttachment)}
                        onImagePick={handleImagePick}
                        onVideoPick={handleVideoPick}
                        onFilePick={handleFilePick}
                        onOpenPoll={() => setShowPollModal(true)}
                        onOpenSketch={() => setShowSketchPad(true)}
                        onToggleMode={(mode) =>
                          setComposerMode((m) => (m === mode ? 'normal' : mode))
                        }
                        onSelectEphemeralDuration={(sec) =>
                          setEphemeralDurationSec(sec)
                        }
                        onSendQr={() => void handleSendMessage('qr')}
                        onClose={() => setShowComposerTools(false)}
                      />
                    )}
                    {showEmojiPicker && (
                      <EmojiPickerPopover
                        anchorRef={emojiToggleBtnRef}
                        onSelectEmoji={(emoji) => {
                          const inputEl = composerInputRef.current;
                          const start =
                            inputEl?.selectionStart ?? draftText.length;
                          const end =
                            inputEl?.selectionEnd ?? draftText.length;
                          const nextVal =
                            draftText.slice(0, start) +
                            emoji +
                            draftText.slice(end);
                          handleDraftTextChange(nextVal);
                          const nextCaret = start + emoji.length;
                          window.requestAnimationFrame(() => {
                            const el = composerInputRef.current;
                            if (!el) return;
                            el.focus();
                            try {
                              el.setSelectionRange(nextCaret, nextCaret);
                            } catch {
                              // ignore caret range error on unsupported browser
                            }
                          });
                        }}
                        onClose={() => setShowEmojiPicker(false)}
                      />
                    )}
                    <div className="relative flex items-end gap-1 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus-within:border-teal-600 focus-within:bg-white dark:focus-within:bg-slate-900 sm:flex-1 sm:order-2">
                      <textarea
                        ref={composerInputRef}
                        rows={1}
                        value={draftText}
                        onChange={(e) => handleDraftTextChange(e.target.value)}
                        onPaste={(e) => {
                          if (editingMessage) return;
                          const pastedFile = e.clipboardData?.files?.[0];
                          if (pastedFile) {
                            e.preventDefault();
                            void attachFileObject(pastedFile);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            setShowEmojiPicker(false);
                            setShowComposerTools(false);
                            if (editingMessage) {
                              void handleSaveEditedMessage();
                            } else {
                              void handleSendMessage('standard');
                            }
                          } else if (e.key === 'Escape') {
                            if (showEmojiPicker || showComposerTools) {
                              e.preventDefault();
                              setShowEmojiPicker(false);
                              setShowComposerTools(false);
                            }
                          }
                        }}
                        placeholder={
                          editingMessage
                            ? t('composer.placeholder_edit')
                            : isOnline
                            ? t('composer.placeholder_online', { name: selectedContact.name })
                            : t('composer.placeholder_offline', { name: selectedContact.name })
                        }
                        className="min-h-[44px] max-h-32 flex-1 resize-none bg-transparent pl-3.5 sm:pl-4 pr-1 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        ref={emojiToggleBtnRef}
                        type="button"
                        onClick={() => {
                          setShowComposerTools(false);
                          setShowEmojiPicker((v) => !v);
                        }}
                        aria-label={
                          showEmojiPicker
                            ? 'Fermer les émojis'
                            : 'Ouvrir les émojis'
                        }
                        aria-expanded={showEmojiPicker}
                        title="Émojis"
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          showEmojiPicker
                            ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Smile className="h-[19px] w-[19px]" strokeWidth={2.2} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between sm:justify-start gap-2 sm:contents">
                      {!editingMessage && (
                        <div className="flex items-center gap-1.5 sm:gap-1 sm:order-1">
                          <button
                            ref={composerToolsBtnRef}
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setShowComposerTools((v) => !v);
                            }}
                            aria-label="Joindre et options"
                            aria-expanded={showComposerTools}
                            title="Fichier, sondage, croquis, secret, QR…"
                            className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors shrink-0 ${
                              showComposerTools || composerMode !== 'normal'
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                : 'border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-50 sm:hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Plus
                              className={`h-[19px] w-[19px] transition-transform duration-150 ${
                                showComposerTools ? 'rotate-45' : ''
                              }`}
                              strokeWidth={2.2}
                            />
                          </button>

                          <label
                            title="Joindre un document, PDF, ZIP ou classeur (40+ formats)"
                            aria-label="Joindre un document ou fichier"
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-50 sm:hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                          >
                            <Paperclip className="h-[19px] w-[19px]" strokeWidth={2.1} />
                            <input
                              type="file"
                              onChange={handleFilePick}
                              className="hidden"
                            />
                          </label>

                          <label
                            title="Joindre une photo ou une vidéo"
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-50 sm:hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                          >
                            <ImageIcon className="h-[19px] w-[19px]" strokeWidth={2.1} />
                            <input
                              type="file"
                              accept="image/*,video/*"
                              onChange={handleImagePick}
                              className="hidden"
                            />
                          </label>

                          <VoiceRecorderButton
                            onRecorded={handleAudioRecorded}
                            onError={showNotice}
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-2 sm:order-3 ml-auto sm:ml-0">
                        <button
                          type="button"
                          onClick={() =>
                            editingMessage
                              ? void handleSaveEditedMessage()
                              : void handleSendMessage('standard')
                          }
                          disabled={
                            editingMessage
                              ? !draftText.trim()
                              : !draftText.trim() && !draftAttachment
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white shadow-xs shadow-teal-900/15 hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                        >
                          {editingMessage ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                          <span>
                            {editingMessage
                              ? t('common.save')
                              : isOnline || isSelectedPeerConnected
                              ? t('common.send')
                              : t('composer.queue_send')}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
                <MessageSquare className="h-6 w-6 text-teal-700 dark:text-teal-400" />
              </div>
              <p className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('main.start_title')}
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {profile?.code ? (
                  <>
                    {t('main.your_id')}{' '}
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                      {profile.code}
                    </span>{' '}
                    · {t('main.id_features')}
                  </>
                ) : (
                  t('main.fallback_features')
                )}
              </p>
              {directoryContacts.length > 0 && (
                <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-md">
                  {directoryContacts.slice(0, 5).map((c) => (
                    <button
                      key={`empty-${c.id}`}
                      type="button"
                      onClick={() => handleOpenContact(c)}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-teal-600 transition-colors"
                    >
                      <span className="truncate max-w-[120px]">{c.name}</span>
                      <span className="font-mono text-[10px] text-teal-700 dark:text-teal-400">
                        {c.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setContactModalData({ open: true, editing: null })}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors"
                >
                  <UserPlus className="h-4 w-4" />
                  {t('main.add_contact')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  {t('header.scan_qr')}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (4 Core Tabs, contextual 5th Outbox Tab when needed) */}
      {showMobileBottomNav && (() => {
        const showOutboxTab =
          pendingMessages.length > 0 || activeTab === 'outbox';
        return (
          <nav
            aria-label="Navigation principale"
            className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 grid h-14 ${
              showOutboxTab ? 'grid-cols-5' : 'grid-cols-4'
            } border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-safe`}
          >
            <button
              type="button"
              aria-label={t('nav.chats')}
              title={t('nav.chats')}
              onClick={() => {
                setActiveTab('chats');
                setMobileView('list');
              }}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                activeTab === 'chats'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold'
                  : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {activeTab === 'chats' && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-teal-700 dark:bg-teal-400" />
              )}
              <MessageSquare className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
              <span className="max-w-full truncate text-[10px] leading-none tracking-tight">
                {t('nav.chats_short')}
              </span>
            </button>
            <button
              type="button"
              aria-label={t('nav.rencontre')}
              title={t('nav.rencontre')}
              onClick={() => setActiveTab('rencontre')}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                activeTab === 'rencontre'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold'
                  : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {activeTab === 'rencontre' && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-teal-700 dark:bg-teal-400" />
              )}
              <div className="relative inline-flex items-center justify-center">
                <Compass className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
                {incomingInvitations.length > 0 && (
                  <span className="absolute -right-2.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-rose-600 px-1 text-[9px] font-bold text-white tabular-nums">
                    {incomingInvitations.length}
                  </span>
                )}
              </div>
              <span className="max-w-full truncate text-[10px] leading-none tracking-tight">
                {t('nav.rencontre')}
              </span>
            </button>
            <button
              type="button"
              aria-label={t('nav.directory')}
              title={t('nav.directory')}
              onClick={() => setActiveTab('directory')}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                activeTab === 'directory'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold'
                  : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {activeTab === 'directory' && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-teal-700 dark:bg-teal-400" />
              )}
              <BookUser className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
              <span className="max-w-full truncate text-[10px] leading-none tracking-tight">
                {t('nav.directory')}
              </span>
            </button>
            <button
              type="button"
              aria-label={t('nav.channels')}
              title={t('nav.channels')}
              onClick={() => setActiveTab('shorts')}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                activeTab === 'shorts'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold'
                  : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {activeTab === 'shorts' && (
                <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-teal-700 dark:bg-teal-400" />
              )}
              <Megaphone className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
              <span className="max-w-full truncate text-[10px] leading-none tracking-tight">
                {t('nav.channels')}
              </span>
            </button>
            {showOutboxTab && (
              <button
                type="button"
                aria-label={`${t('nav.outbox_full')} (${pendingMessages.length})`}
                title={t('nav.outbox_full')}
                onClick={() => setActiveTab('outbox')}
                className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-0.5 transition-colors ${
                  activeTab === 'outbox'
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold'
                    : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {activeTab === 'outbox' && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-teal-700 dark:bg-teal-400" />
                )}
                <div className="relative inline-flex items-center justify-center">
                  <Clock className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
                  {pendingMessages.length > 0 && (
                    <span className="absolute -right-2.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-amber-600 px-1 text-[9px] font-bold text-white tabular-nums">
                      {pendingMessages.length}
                    </span>
                  )}
                </div>
                <span className="max-w-full truncate text-[10px] leading-none tracking-tight">
                  {t('nav.outbox')}
                </span>
              </button>
            )}
          </nav>
        );
      })()}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 lg:bottom-5 left-1/2 z-50 -translate-x-1/2 max-w-[90vw] rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-medium text-white dark:text-slate-900 shadow-lg text-center"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      {qrDisplay && (
        <QRDisplayModal
          title={qrDisplay.title}
          subtitle={qrDisplay.subtitle}
          capsuleString={qrDisplay.capsule}
          encrypted={qrDisplay.encrypted}
          onClose={() => setQrDisplay(null)}
        />
      )}

      {showScanner && (
        <QRScannerModal
          onDecoded={handleDecodedQR}
          onClose={() => setShowScanner(false)}
        />
      )}

      {showCreateStatus && (
        <CreateStatusModal
          isOnline={isOnline}
          onPublish={handlePublishStatus}
          onError={showNotice}
          onClose={() => setShowCreateStatus(false)}
        />
      )}

      {viewingAuthorCode && profile && viewingAuthorStatuses.length > 0 && (
        <StatusViewerModal
          statuses={viewingAuthorStatuses}
          myCode={profile.code}
          contacts={contacts}
          onToggleLike={handleToggleStatusLike}
          onViewStatus={handleViewStatus}
          onReplyStatus={handleReplyToStatus}
          onOpenChatWithAuthor={handleOpenContactByCode}
          onDeleteStatus={handleDeleteStatus}
          onShareAsQR={(st) => {
            setViewingAuthorCode(null);
            setQrDisplay({
              title: `Statut 24h de ${st.authorName}`,
              subtitle: 'Valable 24 heures · Scannable sans internet',
              capsule: encodeStatusCapsule({
                v: 1,
                kind: 'status',
                id: st.id,
                authorCode: st.authorCode,
                authorName: st.authorName,
                text: st.text,
                bgTone: st.bgTone,
                createdAt: st.createdAt,
                expiresAt: st.expiresAt,
              }),
            });
          }}
          onClose={() => setViewingAuthorCode(null)}
        />
      )}

      {contactModalData.open && (
        <NewContactModal
          initialContact={contactModalData.editing}
          existingContacts={contacts}
          myName={profile?.name ?? ''}
          onSave={handleSaveContactModal}
          onDelete={
            contactModalData.editing
              ? () => {
                  setContactModalData({ open: false, editing: null });
                  handleDeleteContact();
                }
              : undefined
          }
          onOpenScanner={() => {
            setContactModalData({ open: false, editing: null });
            setShowScanner(true);
          }}
          onClose={() => setContactModalData({ open: false, editing: null })}
        />
      )}

      {showProfileModal && profile && (
        <ProfileModal
          profile={profile}
          contacts={contacts}
          isOnline={isOnline}
          syncing={syncing}
          darkMode={darkMode}
          activeTheme={effectiveAppTheme}
          firebaseUser={firebaseUser}
          authToken={authToken}
          ownerTotalUsersHint={ownerTotalUsers}
          onOwnerStatsUpdated={commitOwnerTotalUsers}
          notificationPermission={notificationPermission}
          pushSubscribed={pushSubscribed}
          ecoMode={ecoMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onChangeTheme={handleChangeAppTheme}
          onToggleNotifications={handleToggleNotifications}
          onToggleEcoMode={handleToggleEcoMode}
          onTestWebPush={handleTestWebPush}
          onOpenPremiumModal={() => setShowPremiumModal(true)}
          onSaveProfile={handleSaveProfileName}
          onSaveAvatar={handleSaveAvatar}
          onUpdateRencontreProfile={handleUpdateRencontreProfile}
          onLinkAccount={handleLinkAccount}
          onForceSync={() => syncPendingMessages(true)}
          onOpenScanner={() => setShowScanner(true)}
          onOpenAuthModal={() => setShowAuthModal(true)}
          onOpenWelcomeGuide={() => {
            setShowProfileModal(false);
            setShowWelcomeGuide(true);
          }}
          onSignOutAuth={handleSignOutAuth}
          simulatedOffline={simulatedOffline}
          onToggleSimulatedOffline={() => setSimulatedOffline((v) => !v)}
          pendingCount={pendingMessages.length}
          onOpenOutbox={() => setActiveTab('outbox')}
          autoFocusUsername={focusProfileUsername}
          onClose={() => {
            setFocusProfileUsername(false);
            setShowProfileModal(false);
          }}
        />
      )}

      {forwardingMessage && (
        <ForwardMessageModal
          message={forwardingMessage}
          contacts={contacts}
          currentContactId={selectedContactId}
          onConfirm={handleConfirmForward}
          onClose={() => setForwardingMessage(null)}
        />
      )}

      {showWelcomeGuide && (
        <WelcomeGuideModal
          userName={profile?.name}
          onClose={handleCloseWelcomeGuide}
        />
      )}

      {showPremiumModal && profile && (
        <PremiumModal
          profile={profile}
          isOnline={isOnline}
          activeTheme={effectiveAppTheme}
          onChangeTheme={handleChangeAppTheme}
          onVerifyPasscode={handleVerifyCertificationPasscode}
          onSubmitMobileMoney={handleSubmitMobileMoneyRequest}
          onRefreshStatus={handleRefreshCertificationStatus}
          onToggleBadgeVisibility={handleToggleBadgeVisibility}
          onClose={() => setShowPremiumModal(false)}
        />
      )}

      {showGroupCreateModal && profile && (
        <GroupCreateModal
          isPremiumCertified={isPremiumCertified}
          isOnline={isOnline}
          contacts={contacts}
          onCreateGroup={handleCreateGroup}
          onOpenPremium={() => setShowPremiumModal(true)}
          onClose={() => setShowGroupCreateModal(false)}
        />
      )}

      {activeCall && (
        <CallModal
          call={activeCall}
          localStream={localStream}
          remoteStream={remoteStream}
          micMuted={micMuted}
          cameraOff={cameraOff}
          onAcceptIncoming={handleAcceptIncomingCall}
          onRejectIncoming={handleRejectIncomingCall}
          onHangup={handleHangupCall}
          onToggleMic={handleToggleCallMic}
          onToggleCamera={handleToggleCallCamera}
        />
      )}

      {activeGroupCall && profile && (
        <GroupCallModal
          call={activeGroupCall}
          myCode={profile.code}
          myName={profile.name}
          localStream={groupLocalStream}
          remoteStreams={groupRemoteStreams}
          micMuted={groupMicMuted}
          cameraOff={groupCameraOff}
          onAcceptIncoming={handleAcceptIncomingGroupCall}
          onRejectIncoming={handleRejectIncomingGroupCall}
          onHangup={handleHangupGroupCall}
          onToggleMic={handleToggleGroupMic}
          onToggleCamera={handleToggleGroupCamera}
        />
      )}

      {showAuthModal && (
        <AuthModal
          isOnline={isOnline}
          canDismiss={true}
          currentUser={firebaseUser}
          localProfile={
            profile
              ? {
                  code: profile.code,
                  name: profile.name,
                  syncKey: profile.syncKey,
                }
              : null
          }
          onAuthenticated={handleAuthenticated}
          onOndesAuth={handleOndesAuthenticated}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {showPollModal && selectedContact && (
        <PollCreateModal
          recipientName={selectedContact.name}
          onCreatePoll={(poll) => void handleCreatePoll(poll)}
          onClose={() => setShowPollModal(false)}
        />
      )}

      {showSketchPad && (
        <SketchPadModal
          onAttachSketch={(dataUrl, size) => {
            setDraftAttachment({
              type: 'image',
              data: dataUrl,
              name: `croquis-${new Date().toISOString().slice(11, 16).replace(':', 'h')}.png`,
              mime: 'image/png',
              size,
            });
            setShowSketchPad(false);
          }}
          onClose={() => setShowSketchPad(false)}
        />
      )}

      {showP2PModal && profile && selectedContact && (
        <P2PConnectModal
          profile={profile}
          contact={selectedContact}
          isConnected={isSelectedPeerConnected}
          onConnected={(pc, channel, peerCode) => {
            peerLinksRef.current[selectedContact.code] = { pc, channel };
            peerLinksRef.current[peerCode] = { pc, channel };
            setConnectedPeers((prev) => ({
              ...prev,
              [selectedContact.code]: true,
              [peerCode]: true,
            }));
          }}
          onIncomingP2PMessage={(payload) => {
            ingestIncomingPayload(payload, 'p2p', 'delivered_p2p');
          }}
          onClose={() => setShowP2PModal(false)}
        />
      )}
      {showSarceyOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            lang === 'en'
              ? 'Sarcey Assistant conversation'
              : lang === 'de'
              ? 'Sarcey-Assistent-Gespräch'
              : lang === 'zh'
              ? 'Sarcey 助手对话'
              : 'Conversation Sarcey Assistant'
          }
          onClick={() => setShowSarceyOverlay(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4 lg:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[88dvh] sm:h-[82vh] w-full sm:max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
          >
            <SarceyAssistantView
              profile={profile}
              pendingCount={pendingMessages.length}
              isOnline={isOnline}
              isPremiumCertified={isPremiumCertified}
              onOpenPremium={() => {
                setShowSarceyOverlay(false);
                setShowPremiumModal(true);
              }}
              onOpenScanner={() => {
                setShowSarceyOverlay(false);
                setShowScanner(true);
              }}
              onClose={() => setShowSarceyOverlay(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
