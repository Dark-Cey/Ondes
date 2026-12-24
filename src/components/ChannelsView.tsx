import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Leaf,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  MessageSquareText,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  Users,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ChannelItem,
  ChannelMediaKind,
  ChannelPost,
  Contact,
} from '../types/messaging';
import {
  createChannelInCloud,
  createChannelPostInCloud,
  deleteChannelInCloud,
  deleteChannelPostInCloud,
  fetchChannelsAndPostsFromCloud,
  formatFriendlyChannelError,
  incrementChannelPostViewInCloud,
  setChannelCertifiedInCloud,
  subscribeChannelsAndPostsInCloud,
  toggleChannelPostReactionInCloud,
  toggleChannelSubscriptionInCloud,
  updateChannelAdminsInCloud,
} from '../utils/firebaseChannels';
import { renderTextWithLinks } from '../utils/linkHelpers';
import { VerifiedBadge } from './VerifiedBadge';
import {
  ChannelLivePanel,
  type ChannelLiveSummary,
  type ChannelLiveWsEvent,
  type EndedChannelLiveInfo,
} from './ChannelLivePanel';

interface ChannelsViewProps {
  myCode: string;
  myName: string;
  firebaseUser?: User | null;
  isOwnerAccount?: boolean;
  contacts: Contact[];
  isOnline: boolean;
  ecoMode?: boolean;
  buildApiHeaders: (includeJson?: boolean, syncKeyOverride?: string) => Record<string, string>;
  getOwnerIdToken?: () => Promise<string>;
  syncKey?: string;
  initialChannelInvite?: string | null;
  onConsumeChannelInvite?: () => void;
  onSendPostToContact: (text: string, contactId: string) => void;
  wsConnected?: boolean;
  getIceServers?: () => RTCIceServer[];
  sendLiveWs?: (payload: Record<string, unknown>) => boolean;
  subscribeLiveEvents?: (listener: (ev: ChannelLiveWsEvent) => void) => () => void;
  pendingLiveChannelId?: string | null;
  onConsumeLiveChannel?: () => void;
  onNotice?: (message: string) => void;
}

type ListTab = 'feed' | 'explore' | 'mine';
type ComposerMode = 'video' | 'link' | 'text';

const CHANNEL_REACTIONS = ['❤️', '🔥', '👏', '😂', '😮'];
const CACHE_KEY = 'ondes_channels_cache_v1';
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'À l’instant';
  if (diffSec < 3600) return `Il y a ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Il y a ${Math.floor(diffSec / 3600)} h`;
  const d = new Date(timestamp);
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function formatLiveDuration(totalSec: number): string {
  const sec = Math.max(1, Math.round(totalSec));
  if (sec < 60) return `${sec} s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h} h ${String(m).padStart(2, '0')} min`;
  }
  return s > 0 ? `${m} min ${String(s).padStart(2, '0')} s` : `${m} min`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function avatarColorClass(seed: string): string {
  const palette = [
    'from-teal-600 to-emerald-600',
    'from-sky-600 to-cyan-600',
    'from-indigo-600 to-blue-600',
    'from-violet-600 to-purple-600',
    'from-rose-600 to-pink-600',
    'from-amber-600 to-orange-600',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

function safeHttpsUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
    return null;
  } catch {
    return null;
  }
}

function isLocalChannelMediaUrl(url?: string): boolean {
  return Boolean(url && /^\/api\/channels\/media\/vid-[a-z0-9-]+\.(mp4|webm|mov|m4v|ogv)$/.test(url));
}

function extractYouTubeIdClient(rawUrl: string): string | null {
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
}

function isDirectVideoHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      (host === 'res.cloudinary.com' || host.endsWith('.cloudinary.com')) &&
      parsed.pathname.includes('/video/upload/')
    ) {
      return true;
    }
    return /\.(mp4|webm|mov|m4v|ogv)(?:$)/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function buildCloudinaryDownloadUrl(url: string, baseSlug: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'res.cloudinary.com' && !host.endsWith('.cloudinary.com')) return null;
    const marker = '/video/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const safeSlug = baseSlug.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'ondes-video';
    const before = parsed.pathname.slice(0, idx + marker.length);
    const after = parsed.pathname.slice(idx + marker.length);
    if (after.startsWith('fl_attachment')) return parsed.toString();
    parsed.pathname = `${before}fl_attachment:${safeSlug}/${after}`;
    return parsed.toString();
  } catch {
    return null;
  }
}

function readCache(): { channels: ChannelItem[]; posts: ChannelPost[] } {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { channels: [], posts: [] };
    const parsed = JSON.parse(raw) as {
      channels?: ChannelItem[];
      posts?: ChannelPost[];
    };
    return {
      channels: Array.isArray(parsed.channels) ? parsed.channels : [],
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
    };
  } catch {
    return { channels: [], posts: [] };
  }
}

function writeCache(channels: ChannelItem[], posts: ChannelPost[]) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        channels: channels.slice(0, 100),
        posts: posts.slice(0, 100),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  myCode,
  myName,
  firebaseUser = null,
  isOwnerAccount = false,
  contacts,
  isOnline,
  ecoMode = false,
  buildApiHeaders,
  getOwnerIdToken,
  syncKey,
  initialChannelInvite = null,
  onConsumeChannelInvite,
  onSendPostToContact,
  wsConnected = false,
  getIceServers,
  sendLiveWs,
  subscribeLiveEvents,
  pendingLiveChannelId = null,
  onConsumeLiveChannel,
  onNotice,
}) => {
  const initialCache = useMemo(() => readCache(), []);
  const [channels, setChannels] = useState<ChannelItem[]>(initialCache.channels);
  const [posts, setPosts] = useState<ChannelPost[]>(initialCache.posts);
  const [currentAuthUid, setCurrentAuthUid] = useState<string>(firebaseUser?.uid ?? '');
  const [loading, setLoading] = useState(false);
  const [listTab, setListTab] = useState<ListTab>('feed');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [mobileShowPane, setMobileShowPane] = useState(false);
  const [activeLives, setActiveLives] = useState<Record<string, ChannelLiveSummary>>({});
  const [liveSession, setLiveSession] = useState<{
    mode: 'host' | 'viewer';
    channelId: string;
    channelName: string;
  } | null>(null);

  // Create channel modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Composer inside selected channel (owner only)
  const [showComposer, setShowComposer] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('link');
  const [cloudVideoStorageEnabled, setCloudVideoStorageEnabled] = useState<boolean | null>(
    null
  );
  const [captionInput, setCaptionInput] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [selectedVideoPreviewUrl, setSelectedVideoPreviewUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [composerError, setComposerError] = useState('');

  // UI state
  const [errorBanner, setErrorBanner] = useState('');
  const [sharePostId, setSharePostId] = useState<string | null>(null);
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [showAdminsPanel, setShowAdminsPanel] = useState(false);
  const [adminCodeInput, setAdminCodeInput] = useState('');
  const [savingAdmins, setSavingAdmins] = useState(false);
  const [adminsError, setAdminsError] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [certifyingChannelId, setCertifyingChannelId] = useState<string | null>(null);
  const [downloadingPostId, setDownloadingPostId] = useState<string | null>(null);
  const [loadedMediaIds, setLoadedMediaIds] = useState<Record<string, boolean>>({});
  const [videoErrors, setVideoErrors] = useState<Record<string, 'missing' | 'playback'>>({});
  const [videoRetryKeys, setVideoRetryKeys] = useState<Record<string, number>>({});
  const viewedPostIdsRef = useRef<Set<string>>(new Set());
  const syncedSubSigRef = useRef<string>('');

  const myUpper = myCode.trim().toUpperCase();

  useEffect(() => {
    if (!selectedVideoFile) {
      setSelectedVideoPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedVideoFile);
    setSelectedVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedVideoFile]);

  useEffect(() => {
    if (!showComposer || !isOnline || cloudVideoStorageEnabled !== null) return;
    let cancelled = false;
    fetch('/api/channels/media-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cloudStorageEnabled?: boolean } | null) => {
        if (!cancelled && data && typeof data.cloudStorageEnabled === 'boolean') {
          setCloudVideoStorageEnabled(data.cloudStorageEnabled);
        }
      })
      .catch(() => {
        // leave null silently
      });
    return () => {
      cancelled = true;
    };
  }, [showComposer, isOnline, cloudVideoStorageEnabled]);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    fetch('/api/channels/lives')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { lives?: ChannelLiveSummary[] } | null) => {
        if (cancelled || !Array.isArray(data?.lives)) return;
        const map: Record<string, ChannelLiveSummary> = {};
        for (const l of data.lives) {
          map[l.channelId] = l;
        }
        setActiveLives(map);
      })
      .catch(() => {
        // ignore transient error
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, wsConnected]);

  useEffect(() => {
    if (!subscribeLiveEvents) return;
    const unsub = subscribeLiveEvents((ev) => {
      if (ev.type === 'live:list' && Array.isArray(ev.lives)) {
        const map: Record<string, ChannelLiveSummary> = {};
        for (const l of ev.lives) {
          map[l.channelId] = l;
        }
        setActiveLives(map);
      } else if (
        (ev.type === 'live:updated' || ev.type === 'live:started') &&
        ev.live
      ) {
        const next = ev.live;
        setActiveLives((prev) => ({ ...prev, [next.channelId]: next }));
      } else if (ev.type === 'live:ended' && ev.channelId) {
        const endedId = ev.channelId;
        setActiveLives((prev) => {
          if (!prev[endedId]) return prev;
          const copy = { ...prev };
          delete copy[endedId];
          return copy;
        });
      }
    });
    if (wsConnected && sendLiveWs) {
      sendLiveWs({ type: 'live:list' });
    }
    return unsub;
  }, [subscribeLiveEvents, wsConnected, sendLiveWs]);

  // Keep server informed of the user's subscribed channels so live alerts reach them
  useEffect(() => {
    if (!isOnline || !myCode || channels.length === 0) return;
    const subIds = channels
      .filter((ch) =>
        ch.subscribers.some((s) => s.toUpperCase() === myUpper)
      )
      .map((ch) => ch.id)
      .sort();
    if (subIds.length === 0) return;
    const sig = `${myUpper}:${subIds.join(',')}`;
    if (syncedSubSigRef.current === sig) return;
    syncedSubSigRef.current = sig;
    fetch('/api/channels/subscriptions/sync', {
      method: 'POST',
      headers: buildApiHeaders(true, syncKey),
      body: JSON.stringify({ code: myCode, channelIds: subIds }),
    }).catch(() => {
      // Allow retry later if offline/transient failure
      syncedSubSigRef.current = '';
    });
  }, [buildApiHeaders, channels, isOnline, myCode, myUpper, syncKey]);

  const legacyMigratedRef = useRef(false);
  const authUidKey = firebaseUser?.uid ?? '';
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  const onNoticeRef = useRef(onNotice);
  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
    onNoticeRef.current = onNotice;
    if (firebaseUser?.uid) {
      setCurrentAuthUid(firebaseUser.uid);
    }
  }, [firebaseUser, onNotice]);

  const migrateLegacyLocalChannels = useCallback(
    async (cloudChannels: ChannelItem[]) => {
      if (legacyMigratedRef.current || !myUpper || !isOnline) return;
      legacyMigratedRef.current = true;
      const legacyMine = initialCache.channels.filter((ch) => {
        if (ch.ownerUid) return false;
        if (ch.ownerCode.trim().toUpperCase() !== myUpper) return false;
        return !cloudChannels.some(
          (cc) =>
            cc.id === ch.id ||
            (cc.handle && ch.handle && cc.handle.toLowerCase() === ch.handle.toLowerCase()) ||
            cc.name.trim().toLowerCase() === ch.name.trim().toLowerCase()
        );
      });
      if (legacyMine.length === 0) return;
      let migratedCount = 0;
      for (const old of legacyMine.slice(0, 5)) {
        try {
          await createChannelInCloud({
            name: old.name,
            handle: old.handle,
            description: old.description || '',
            ownerCode: myCode,
            ownerName: myName || old.ownerName || myCode,
            preferredUser: firebaseUserRef.current,
          });
          migratedCount += 1;
        } catch {
          // ignore individual migration error
        }
      }
      if (migratedCount > 0) {
        onNoticeRef.current?.(
          migratedCount === 1
            ? 'Votre ancien canal a été synchronisé dans le cloud.'
            : `${migratedCount} anciens canaux ont été synchronisés dans le cloud.`
        );
      }
    },
    [initialCache.channels, isOnline, myCode, myName, myUpper]
  );

  const migrateRef = useRef(migrateLegacyLocalChannels);
  useEffect(() => {
    migrateRef.current = migrateLegacyLocalChannels;
  }, [migrateLegacyLocalChannels]);

  const fetchChannels = useCallback(
    async (manual = false) => {
      if (!isOnline) return;
      setLoading(true);
      setErrorBanner('');
      try {
        const cloudData = await fetchChannelsAndPostsFromCloud(
          myCode,
          firebaseUserRef.current
        );
        if (cloudData) {
          setCurrentAuthUid(cloudData.authUid);
          setChannels(cloudData.channels);
          setPosts(cloudData.posts);
          writeCache(cloudData.channels, cloudData.posts);
          void migrateRef.current(cloudData.channels);
          if (manual) {
            onNoticeRef.current?.('Canaux synchronisés.');
          }
        }
      } catch (err) {
        setErrorBanner(
          formatFriendlyChannelError(
            err,
            'Impossible de rafraîchir les canaux pour le moment.'
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [isOnline, myCode]
  );

  // Real-time cross-device sync via Firestore onSnapshot
  useEffect(() => {
    if (!isOnline) return;
    setLoading(true);
    setErrorBanner('');
    const unsub = subscribeChannelsAndPostsInCloud({
      myCode,
      preferredUser: firebaseUserRef.current,
      onUpdate: (cloudData) => {
        setCurrentAuthUid(cloudData.authUid);
        setChannels(cloudData.channels);
        setPosts(cloudData.posts);
        writeCache(cloudData.channels, cloudData.posts);
        setLoading(false);
        void migrateRef.current(cloudData.channels);
      },
      onError: (err) => {
        setLoading(false);
        setErrorBanner(
          formatFriendlyChannelError(
            err,
            'Impossible de synchroniser les canaux en temps réel.'
          )
        );
      },
    });
    return () => {
      unsub();
    };
  }, [authUidKey, isOnline, myCode]);

  // Refresh when app returns to foreground
  useEffect(() => {
    if (!isOnline) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchChannels(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [fetchChannels, isOnline]);

  const selectedChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) ?? null,
    [channels, selectedChannelId]
  );

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      const isMine =
        myUpper &&
        (ch.ownerCode.toUpperCase() === myUpper ||
          ch.subscribers.some((s) => s.toUpperCase() === myUpper));
      if (listTab === 'mine' && !isMine) return false;
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.handle.toLowerCase().includes(q) ||
        ch.description.toLowerCase().includes(q) ||
        ch.ownerName.toLowerCase().includes(q)
      );
    });
  }, [channels, listTab, myUpper, searchQuery]);

  const canAccessChannel = useCallback(
    (ch: ChannelItem | null | undefined): boolean => {
      if (!ch) return false;
      if (isOwnerAccount) return true;
      if (currentAuthUid && ch.ownerUid && ch.ownerUid === currentAuthUid) return true;
      if (myUpper && ch.ownerCode.toUpperCase() === myUpper) return true;
      if (
        myUpper &&
        Array.isArray(ch.adminCodes) &&
        ch.adminCodes.some((c) => c.toUpperCase() === myUpper)
      ) {
        return true;
      }
      return Boolean(
        myUpper && ch.subscribers.some((s) => s.toUpperCase() === myUpper)
      );
    },
    [currentAuthUid, isOwnerAccount, myUpper]
  );

  const displayedPosts = useMemo(() => {
    if (selectedChannel) {
      if (!canAccessChannel(selectedChannel)) return [];
      return posts
        .filter((p) => p.channelId === selectedChannel.id)
        .sort((a, b) => b.createdAt - a.createdAt);
    }
    const q = searchQuery.trim().toLowerCase();
    return [...posts]
      .filter((p) => {
        const ch = channels.find((c) => c.id === p.channelId);
        if (!canAccessChannel(ch)) return false;
        if (!q) return true;
        return (
          p.caption.toLowerCase().includes(q) ||
          p.channelName.toLowerCase().includes(q) ||
          p.channelHandle.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [canAccessChannel, channels, posts, searchQuery, selectedChannel]);

  const openChannel = (channelId: string) => {
    setSelectedChannelId(channelId);
    setMobileShowPane(true);
    setShowComposer(false);
    setShowInvitePanel(false);
    setShowAdminsPanel(false);
    setAdminsError('');
    setComposerError('');
  };

  // Auto-open live session when clicking "Regarder" on a live notification banner
  useEffect(() => {
    if (!pendingLiveChannelId) return;
    const found = channels.find((c) => c.id === pendingLiveChannelId);
    const liveSummary = activeLives[pendingLiveChannelId];
    const targetName = found?.name || liveSummary?.channelName || 'Canal Ondes';
    setSelectedChannelId(pendingLiveChannelId);
    setMobileShowPane(true);
    setShowComposer(false);
    setShowInvitePanel(false);
    setShowAdminsPanel(false);
    if (found && canAccessChannel(found)) {
      setLiveSession({
        mode: 'viewer',
        channelId: pendingLiveChannelId,
        channelName: targetName,
      });
    } else if (found) {
      onNoticeRef.current?.(
        `Abonnez-vous à « ${found.name} » pour rejoindre le direct.`
      );
    }
    onConsumeLiveChannel?.();
  }, [activeLives, canAccessChannel, channels, onConsumeLiveChannel, pendingLiveChannelId]);

  // Auto-open channel when arriving from an invite link (?canal=handle or ?channel=id)
  useEffect(() => {
    if (!initialChannelInvite) return;
    const target = initialChannelInvite.trim().replace(/^@+/, '').toLowerCase();
    if (!target) {
      onConsumeChannelInvite?.();
      return;
    }
    const found = channels.find(
      (c) =>
        c.id.toLowerCase() === target ||
        (c.handle && c.handle.toLowerCase() === target)
    );
    if (found) {
      setSelectedChannelId(found.id);
      setMobileShowPane(true);
      setShowComposer(false);
      setShowInvitePanel(false);
      onConsumeChannelInvite?.();
      onNoticeRef.current?.(`Canal « ${found.name} » ouvert via le lien d’invitation.`);
    } else if (!loading && channels.length > 0 && isOnline) {
      // Wait briefly until first cloud sync finishes before dismissing
      const timer = window.setTimeout(() => {
        onConsumeChannelInvite?.();
      }, 2500);
      return () => window.clearTimeout(timer);
    }
  }, [channels, initialChannelInvite, isOnline, loading, onConsumeChannelInvite]);

  const buildChannelInviteUrl = (channel: ChannelItem): string => {
    const slug = (channel.handle || channel.id).replace(/^@+/, '').trim();
    return `${window.location.origin}/?canal=${encodeURIComponent(slug)}`;
  };

  const handleCopyInviteLink = async (channel: ChannelItem) => {
    const url = buildChannelInviteUrl(channel);
    try {
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      onNoticeRef.current?.('Lien d’invitation copié !');
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      onNoticeRef.current?.(`Lien : ${url}`);
    }
  };

  const handleShareInviteLink = async (channel: ChannelItem) => {
    const url = buildChannelInviteUrl(channel);
    const shareText = `Rejoins mon canal Ondes « ${channel.name} » (@${channel.handle}) :`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Canal Ondes : ${channel.name}`,
          text: shareText,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await handleCopyInviteLink(channel);
  };

  const openFeed = () => {
    setListTab('feed');
    setSelectedChannelId(null);
    setMobileShowPane(true);
    setShowComposer(false);
  };

  const markPostViewed = useCallback(
    (postId: string) => {
      if (!isOnline || viewedPostIdsRef.current.has(postId)) return;
      viewedPostIdsRef.current.add(postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, views: p.views + 1 } : p))
      );
      void incrementChannelPostViewInCloud(postId, firebaseUser);
    },
    [firebaseUser, isOnline]
  );

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (!myCode) {
      setCreateError('Créez ou connectez votre profil Ondes d’abord.');
      return;
    }
    if (!isOnline) {
      setCreateError('Connexion internet requise pour créer un canal.');
      return;
    }
    setCreateError('');
    setCreating(true);
    try {
      const created = await createChannelInCloud({
        ownerCode: myCode,
        ownerName: myName,
        name: newName.trim(),
        handle: newHandle.trim(),
        description: newDesc.trim(),
        preferredUser: firebaseUser,
      });
      setChannels((prev) => {
        const next = [created, ...prev.filter((c) => c.id !== created.id)];
        writeCache(next, posts);
        return next;
      });
      setNewName('');
      setNewHandle('');
      setNewDesc('');
      setShowCreateModal(false);
      setSelectedChannelId(created.id);
      setMobileShowPane(true);
      setShowComposer(true);
      onNotice?.(`Canal « ${created.name} » créé et sauvegardé !`);
    } catch (err) {
      setCreateError(
        formatFriendlyChannelError(
          err,
          'Impossible de créer ce canal pour le moment.'
        )
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleSubscribe = async (channel: ChannelItem) => {
    if (!myCode || !isOnline) return;
    const currentlySub = channel.subscribers.some(
      (s) => s.toUpperCase() === myUpper
    );
    try {
      const res = await toggleChannelSubscriptionInCloud(
        channel.id,
        currentlySub,
        firebaseUser
      );
      setChannels((prev) => {
        const next = prev.map((c) => {
          if (c.id !== channel.id) return c;
          const nextSubs = res.subscribed
            ? Array.from(new Set([...c.subscribers, myCode]))
            : c.subscribers.filter((s) => s.toUpperCase() !== myUpper);
          return {
            ...c,
            subscribers: nextSubs,
            subscriberCount: Math.max(0, c.subscriberCount + res.subscriberCountDelta),
          };
        });
        const nextPosts = res.subscribed
          ? posts
          : posts.filter((p) => p.channelId !== channel.id);
        if (!res.subscribed) {
          setPosts(nextPosts);
          setLiveSession((cur) => (cur?.channelId === channel.id ? null : cur));
        }
        writeCache(next, nextPosts);
        return next;
      });
      await fetch(`/api/channels/${encodeURIComponent(channel.id)}/subscription`, {
        method: 'POST',
        headers: buildApiHeaders(true, syncKey),
        body: JSON.stringify({ code: myCode, subscribed: res.subscribed }),
      }).catch(() => {
        // non-fatal best effort sync
      });
      if (res.subscribed) {
        void fetchChannels(false);
      }
      onNotice?.(
        res.subscribed
          ? `Abonné à « ${channel.name} »`
          : `Désabonné de « ${channel.name} »`
      );
    } catch (err) {
      onNotice?.(
        formatFriendlyChannelError(err, 'Impossible de mettre à jour l’abonnement.')
      );
    }
  };

  const handleUpdateChannelAdmins = async (
    channel: ChannelItem,
    nextAdminCodes: string[]
  ): Promise<boolean> => {
    if (!myCode || !isOnline || savingAdmins) return false;
    setAdminsError('');
    setSavingAdmins(true);
    const normalized = Array.from(
      new Set(
        nextAdminCodes
          .map((c) => c.trim().toUpperCase())
          .filter(
            (c) =>
              /^OND-[A-Z0-9-]+$/.test(c) &&
              c.length >= 4 &&
              c.length <= 24 &&
              c !== channel.ownerCode.toUpperCase()
          )
      )
    ).slice(0, 20);
    try {
      const saved = await updateChannelAdminsInCloud(
        channel.id,
        normalized,
        firebaseUser
      );
      setChannels((prev) => {
        const next = prev.map((c) =>
          c.id === channel.id ? { ...c, adminCodes: saved } : c
        );
        writeCache(next, posts);
        return next;
      });
      await fetch(`/api/channels/${encodeURIComponent(channel.id)}/admins`, {
        method: 'POST',
        headers: buildApiHeaders(true, syncKey),
        body: JSON.stringify({ ownerCode: myCode, adminCodes: saved }),
      }).catch(() => {
        // Firestore remains authoritative
      });
      onNotice?.('Liste des admins mise à jour.');
      return true;
    } catch (err) {
      setAdminsError(
        formatFriendlyChannelError(
          err,
          'Impossible de mettre à jour les admins pour le moment.'
        )
      );
      return false;
    } finally {
      setSavingAdmins(false);
    }
  };

  const handleDeleteChannel = async (channel: ChannelItem) => {
    if (!myCode || !isOnline) return;
    try {
      await deleteChannelInCloud(channel.id, firebaseUser);
      const nextChannels = channels.filter((c) => c.id !== channel.id);
      const nextPosts = posts.filter((p) => p.channelId !== channel.id);
      setChannels(nextChannels);
      setPosts(nextPosts);
      writeCache(nextChannels, nextPosts);
      setSelectedChannelId(null);
      setMobileShowPane(false);
      onNotice?.(`Canal « ${channel.name} » supprimé.`);
    } catch (err) {
      onNotice?.(
        formatFriendlyChannelError(
          err,
          'Suppression impossible (réservée au créateur ou propriétaire).'
        )
      );
    }
  };

  const handleToggleCertifyChannel = async (channel: ChannelItem) => {
    if (!isOwnerAccount || !isOnline || certifyingChannelId) return;
    setCertifyingChannelId(channel.id);
    const nextCertified = !channel.isCertified;
    try {
      await setChannelCertifiedInCloud(channel.id, nextCertified, firebaseUser);
      const nextChannels = channels.map((c) =>
        c.id === channel.id
          ? {
              ...c,
              isCertified: nextCertified,
              certifiedAt: nextCertified ? Date.now() : undefined,
            }
          : c
      );
      const nextPosts = posts.map((p) =>
        p.channelId === channel.id ? { ...p, channelCertified: nextCertified } : p
      );
      setChannels(nextChannels);
      setPosts(nextPosts);
      writeCache(nextChannels, nextPosts);
      onNotice?.(
        nextCertified
          ? `Chaîne « ${channel.name} » certifiée.`
          : `Certification retirée pour « ${channel.name} ».`
      );
    } catch (err) {
      onNotice?.(
        formatFriendlyChannelError(
          err,
          'Seul le propriétaire d’Ondes vérifié peut certifier une chaîne.'
        )
      );
    } finally {
      setCertifyingChannelId(null);
    }
  };

  const uploadVideoFileWithProgress = (
    channelId: string,
    file: File
  ): Promise<{ mediaUrl: string; mediaMime: string; mediaSize: number }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/channels/upload');
      const authHeaders = buildApiHeaders(false, syncKey);
      for (const [k, v] of Object.entries(authHeaders)) {
        xhr.setRequestHeader(k, v);
      }
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      xhr.setRequestHeader('x-ondes-owner-code', myCode);
      xhr.setRequestHeader('x-ondes-channel-id', channelId);
      xhr.setRequestHeader('x-ondes-filename', encodeURIComponent(file.name));

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}') as {
            ok?: boolean;
            mediaUrl?: string;
            mediaMime?: string;
            mediaSize?: number;
            error?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && data.mediaUrl) {
            resolve({
              mediaUrl: data.mediaUrl,
              mediaMime: data.mediaMime || file.type || 'video/mp4',
              mediaSize: data.mediaSize || file.size,
            });
          } else {
            reject(new Error(data.error ?? 'Échec de l’envoi de la vidéo.'));
          }
        } catch {
          reject(new Error('Réponse serveur invalide lors de l’envoi vidéo.'));
        }
      };

      xhr.onerror = () => reject(new Error('Erreur réseau pendant l’envoi de la vidéo.'));
      xhr.onabort = () => reject(new Error('Envoi de la vidéo annulé.'));
      xhr.send(file);
    });
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannel || publishing) return;
    if (!canManageSelectedChannel) {
      setComposerError('Seuls le créateur et les admins peuvent publier dans ce canal.');
      return;
    }
    if (!isOnline) {
      setComposerError('Connexion internet requise pour publier dans un canal.');
      return;
    }

    setComposerError('');
    setUploadProgress(0);

    if (composerMode === 'video' && !selectedVideoFile && !linkInput.trim()) {
      setComposerError('Sélectionnez une vidéo à publier depuis votre appareil.');
      return;
    }
    if (composerMode === 'link' && !linkInput.trim()) {
      setComposerError('Collez un lien YouTube, TikTok ou vidéo HTTPS.');
      return;
    }
    if (composerMode === 'text' && !captionInput.trim()) {
      setComposerError('Écrivez un message à publier.');
      return;
    }

    setPublishing(true);
    try {
      let mediaKind: ChannelMediaKind = 'none';
      let mediaUrl: string | undefined;
      let mediaMime: string | undefined;
      let mediaSize: number | undefined;
      let externalId: string | undefined;
      let thumbnailUrl: string | undefined;

      if (composerMode === 'video' && selectedVideoFile) {
        const uploaded = await uploadVideoFileWithProgress(
          selectedChannel.id,
          selectedVideoFile
        );
        mediaKind = 'video';
        mediaUrl = uploaded.mediaUrl;
        mediaMime = uploaded.mediaMime;
        mediaSize = uploaded.mediaSize;
      } else if (composerMode === 'link' || (composerMode === 'video' && linkInput.trim())) {
        const trimmedLink = linkInput.trim();
        const ytId = extractYouTubeIdClient(trimmedLink);
        if (ytId) {
          mediaKind = 'youtube';
          externalId = ytId;
          mediaUrl = `https://www.youtube.com/watch?v=${ytId}`;
          thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        } else if (/tiktok\.com/i.test(trimmedLink)) {
          const resolveRes = await fetch('/api/shorts/resolve', {
            method: 'POST',
            headers: buildApiHeaders(true, syncKey),
            body: JSON.stringify({
              url: trimmedLink,
              addedByCode: myCode,
              saveToFeed: false,
            }),
          });
          const resolveData = (await resolveRes.json().catch(() => ({}))) as {
            short?: { videoId?: string; tiktokUrl?: string; thumbnailUrl?: string };
            error?: string;
          };
          if (!resolveRes.ok || !resolveData.short?.videoId) {
            setComposerError(
              resolveData.error ?? 'Lien TikTok invalide ou inaccessible.'
            );
            return;
          }
          mediaKind = 'tiktok';
          externalId = resolveData.short.videoId;
          mediaUrl = resolveData.short.tiktokUrl || trimmedLink;
          thumbnailUrl = resolveData.short.thumbnailUrl;
        } else {
          const validated = safeHttpsUrl(trimmedLink);
          if (!validated) {
            setComposerError('Lien HTTPS invalide.');
            return;
          }
          if (isDirectVideoHttpsUrl(validated)) {
            mediaKind = 'video';
            mediaUrl = validated;
            mediaMime = /\.webm(?:[?#]|$)/i.test(validated)
              ? 'video/webm'
              : /\.mov(?:[?#]|$)/i.test(validated)
                ? 'video/quicktime'
                : 'video/mp4';
          } else {
            mediaKind = 'link';
            mediaUrl = validated;
          }
        }
      }

      const createdPost = await createChannelPostInCloud({
        channel: selectedChannel,
        authorCode: myCode,
        authorName: myName,
        caption: captionInput.trim(),
        mediaKind,
        mediaUrl,
        mediaMime,
        mediaSize,
        externalId,
        thumbnailUrl,
        preferredUser: firebaseUser,
      });

      const nextPosts = [createdPost, ...posts];
      const nextChannels = channels.map((c) =>
        c.id === selectedChannel.id
          ? {
              ...c,
              postCount: c.postCount + 1,
              lastPostAt: createdPost.createdAt,
            }
          : c
      );
      setPosts(nextPosts);
      setChannels(nextChannels);
      writeCache(nextChannels, nextPosts);

      setCaptionInput('');
      setLinkInput('');
      setSelectedVideoFile(null);
      setUploadProgress(0);
      setShowComposer(false);
      onNotice?.('Publié dans le canal !');
    } catch (err) {
      setComposerError(
        formatFriendlyChannelError(err, 'Erreur lors de la publication.')
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleReactPost = async (post: ChannelPost, emoji: string) => {
    if (!myCode || !isOnline) return;
    try {
      const updated = await toggleChannelPostReactionInCloud(
        post.id,
        emoji,
        myCode,
        post.reactionCounts,
        firebaseUser
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                reactions: updated.reactions,
                reactionCounts: updated.reactionCounts,
              }
            : p
        )
      );
    } catch {
      // ignore transient error
    }
  };

  const handleDeletePost = async (post: ChannelPost) => {
    if (!myCode || !isOnline) return;
    try {
      await deleteChannelPostInCloud(post.id, post.channelId, firebaseUser);
      const nextPosts = posts.filter((p) => p.id !== post.id);
      const nextChannels = channels.map((c) =>
        c.id === post.channelId
          ? { ...c, postCount: Math.max(0, c.postCount - 1) }
          : c
      );
      setPosts(nextPosts);
      setChannels(nextChannels);
      writeCache(nextChannels, nextPosts);
      onNotice?.('Publication supprimée.');
    } catch (err) {
      onNotice?.(formatFriendlyChannelError(err, 'Suppression impossible.'));
    }
  };

  const handleVideoFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setComposerError('');
    if (file.size > MAX_VIDEO_BYTES) {
      setComposerError('Vidéo trop volumineuse (maximum 25 Mo).');
      return;
    }
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      setComposerError('Choisissez un fichier vidéo valide (MP4, WebM, MOV…).');
      return;
    }
    setSelectedVideoFile(file);
  };

  const buildVideoDownloadFilename = (post: ChannelPost): string => {
    const extMatch = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(post.mediaUrl || '');
    const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
    const rawLabel = (post.caption || post.channelName || 'ondes-video')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return `${rawLabel || 'ondes-video'}.${ext}`;
  };

  const handleDownloadVideo = async (post: ChannelPost) => {
    if (!post.mediaUrl || downloadingPostId === post.id) return;
    if (!isOnline) {
      onNotice?.('Connexion internet requise pour télécharger cette vidéo.');
      return;
    }

    const fileName = buildVideoDownloadFilename(post);
    if (isLocalChannelMediaUrl(post.mediaUrl)) {
      const baseSlug = fileName.replace(/\.[^.]+$/, '');
      const downloadUrl = `${post.mediaUrl}?download=1&name=${encodeURIComponent(baseSlug)}`;
      setDownloadingPostId(post.id);
      try {
        const check = await fetch(downloadUrl, { method: 'HEAD' });
        if (!check.ok) {
          onNotice?.('Problème avec la vidéo.');
          return;
        }
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        onNotice?.('Téléchargement de la vidéo lancé…');
      } catch {
        onNotice?.('Impossible de télécharger cette vidéo pour le moment.');
      } finally {
        setDownloadingPostId(null);
      }
      return;
    }

    const safeLink = safeHttpsUrl(post.mediaUrl);
    if (!safeLink) return;
    const baseSlug = fileName.replace(/\.[^.]+$/, '');
    const cloudinaryDownload = buildCloudinaryDownloadUrl(safeLink, baseSlug);
    const a = document.createElement('a');
    a.href = cloudinaryDownload ?? safeLink;
    if (!cloudinaryDownload) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (cloudinaryDownload) {
      onNotice?.('Téléchargement de la vidéo lancé…');
    }
  };

  const isSelectedOwnerByUid = Boolean(
    selectedChannel && currentAuthUid && selectedChannel.ownerUid === currentAuthUid
  );
  const isSelectedOwnerByCode = Boolean(
    selectedChannel && myUpper && selectedChannel.ownerCode.toUpperCase() === myUpper
  );
  const isSelectedOwner = isSelectedOwnerByUid || (isSelectedOwnerByCode && !selectedChannel?.ownerUid);
  const isSelectedAdmin = Boolean(
    selectedChannel &&
      myUpper &&
      Array.isArray(selectedChannel.adminCodes) &&
      selectedChannel.adminCodes.some((c) => c.toUpperCase() === myUpper)
  );
  const canManageSelectedChannel = isSelectedOwner || isSelectedAdmin;
  const isSelectedOwnerDifferentSession = Boolean(
    selectedChannel && isSelectedOwnerByCode && selectedChannel.ownerUid && currentAuthUid && selectedChannel.ownerUid !== currentAuthUid
  );
  const isSelectedSubscribed = Boolean(
    selectedChannel &&
      myUpper &&
      selectedChannel.subscribers.some((s) => s.toUpperCase() === myUpper)
  );
  const canViewSelectedChannel = selectedChannel
    ? canAccessChannel(selectedChannel)
    : true;

  return (
    <div className="flex flex-1 min-h-0 w-full max-w-full overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Left pane: Channels directory & filters */}
      <aside
        className={`${
          mobileShowPane ? 'hidden lg:flex' : 'flex'
        } w-full min-w-0 lg:w-[320px] xl:w-[350px] shrink-0 flex-col overflow-x-hidden border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900`}
      >
        <div className="shrink-0 border-b border-slate-100 dark:border-slate-800 px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                <Megaphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                  Canaux
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Publiez vos vidéos comme sur Telegram
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!isOnline || loading}
                onClick={() => void fetchChannels(true)}
                aria-label="Synchroniser les canaux"
                title="Synchroniser les canaux"
                className="flex h-[36px] w-[36px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-teal-600' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setShowCreateModal(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors shrink-0 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Créer</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un canal ou @identifiant…"
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
            {(
              [
                { id: 'feed', label: 'Fil' },
                { id: 'explore', label: 'Explorer' },
                { id: 'mine', label: 'Abonnés' },
              ] as Array<{ id: ListTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setListTab(tab.id);
                  if (tab.id === 'feed') {
                    setSelectedChannelId(null);
                  }
                }}
                className={`min-h-[32px] rounded-lg px-2 text-xs font-medium transition-colors ${
                  listTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-20 lg:pb-4 divide-y divide-slate-100 dark:divide-slate-800/70">
          {/* Quick access to global video feed */}
          <button
            type="button"
            onClick={openFeed}
            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
              selectedChannelId === null
                ? 'bg-teal-50/80 dark:bg-teal-950/35'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-xs">
              <Radio className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                Fil de tous les canaux
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {posts.length} publication{posts.length > 1 ? 's' : ''} récente
                {posts.length > 1 ? 's' : ''}
              </p>
            </div>
          </button>

          {loading && channels.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              <span>Chargement des canaux…</span>
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2.5">
              <Megaphone className="mx-auto h-7 w-7 text-slate-400" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {listTab === 'mine'
                  ? 'Aucun canal créé ou suivi pour le moment.'
                  : 'Aucun canal trouvé.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setShowCreateModal(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Créer le premier canal</span>
              </button>
            </div>
          ) : (
            filteredChannels.map((ch) => {
              const active = selectedChannelId === ch.id;
              const isMine = myUpper && ch.ownerCode.toUpperCase() === myUpper;
              const isAdmin =
                myUpper &&
                Array.isArray(ch.adminCodes) &&
                ch.adminCodes.some((c) => c.toUpperCase() === myUpper);
              const isSub =
                myUpper && ch.subscribers.some((s) => s.toUpperCase() === myUpper);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => openChannel(ch.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                    active
                      ? 'bg-teal-50/80 dark:bg-teal-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${avatarColorClass(
                      ch.id
                    )} text-xs font-bold text-white shadow-xs`}
                  >
                    {getInitials(ch.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ch.name}
                      </span>
                      {ch.isCertified && (
                        <VerifiedBadge
                          size="xs"
                          label="Chaîne certifiée par le propriétaire d’Ondes"
                        />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{ch.handle} · {ch.subscriberCount} abonné
                      {ch.subscriberCount > 1 ? 's' : ''}
                    </p>
                  </div>
                  {activeLives[ch.id] && (isMine || isAdmin || isSub || isOwnerAccount) ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                      <span>Direct</span>
                    </span>
                  ) : isMine || isAdmin || isSub ? (
                    <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:text-teal-300">
                      {isMine ? 'Créateur' : isAdmin ? 'Admin' : 'Abonné'}
                    </span>
                  ) : (
                    <Lock
                      className="h-3.5 w-3.5 shrink-0 text-slate-400"
                      aria-label="Contenu réservé aux abonnés"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right pane: Feed or Selected Channel */}
      <section
        className={`${
          mobileShowPane ? 'flex' : 'hidden lg:flex'
        } flex-1 min-w-0 w-full max-w-full flex-col overflow-x-hidden bg-slate-50 dark:bg-slate-950`}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-3">
          <div className="mx-auto flex max-w-3xl flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileShowPane(false)}
                aria-label="Retour aux canaux"
                className="flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>

              {selectedChannel ? (
                <>
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${avatarColorClass(
                      selectedChannel.id
                    )} text-xs font-bold text-white`}
                  >
                    {getInitials(selectedChannel.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <h3 className="truncate font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                        {selectedChannel.name}
                      </h3>
                      {selectedChannel.isCertified && (
                        <VerifiedBadge
                          size="xs"
                          label="Chaîne certifiée par le propriétaire d’Ondes"
                        />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{selectedChannel.handle} · {selectedChannel.subscriberCount}{' '}
                      abonné{selectedChannel.subscriberCount > 1 ? 's' : ''} ·{' '}
                      {canViewSelectedChannel
                        ? displayedPosts.length
                        : selectedChannel.postCount}{' '}
                      publication
                      {(canViewSelectedChannel
                        ? displayedPosts.length
                        : selectedChannel.postCount) > 1
                        ? 's'
                        : ''}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-600 to-emerald-600 text-white">
                    <Radio className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                      Fil des canaux
                    </h3>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Dernières vidéos et annonces de la communauté Ondes
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap sm:justify-end">
              {selectedChannel ? (
                <>
                  {canManageSelectedChannel ? (
                    <>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => {
                          if (!isOnline) {
                            onNotice?.('Connexion internet requise pour lancer un direct.');
                            return;
                          }
                          setShowComposer(false);
                          setLiveSession({
                            mode: 'host',
                            channelId: selectedChannel.id,
                            channelName: selectedChannel.name,
                          });
                        }}
                        title="Lancer un direct caméra dans ce canal"
                        className="inline-flex min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 whitespace-nowrap disabled:opacity-50"
                      >
                        <Radio className="h-3.5 w-3.5" />
                        <span>Direct</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowComposer((v) => !v);
                          setComposerError('');
                        }}
                        className="inline-flex min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Publier</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleToggleSubscribe(selectedChannel)}
                      disabled={!isOnline}
                      className={`inline-flex min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        isSelectedSubscribed
                          ? 'border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200'
                          : 'bg-teal-700 text-white hover:bg-teal-800'
                      }`}
                    >
                      {isSelectedSubscribed ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Abonné</span>
                        </>
                      ) : (
                        <>
                          <Users className="h-3.5 w-3.5" />
                          <span>S’abonner</span>
                        </>
                      )}
                    </button>
                  )}

                  {isSelectedOwner && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAdminsPanel((v) => !v);
                        setShowInvitePanel(false);
                        setAdminsError('');
                      }}
                      aria-label="Gérer les admins"
                      title="Nommer ou retirer des admins de ce canal"
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        showAdminsPanel
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:text-indigo-700 dark:hover:text-indigo-300'
                      }`}
                    >
                      <UserCog className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Admins</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowInvitePanel((v) => !v);
                      setShowAdminsPanel(false);
                    }}
                    aria-label="Inviter par lien"
                    title="Inviter sur ce canal par lien"
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      showInvitePanel
                        ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300'
                    }`}
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Inviter</span>
                  </button>

                  {isOwnerAccount && (
                    <button
                      type="button"
                      disabled={!isOnline || certifyingChannelId === selectedChannel.id}
                      onClick={() => void handleToggleCertifyChannel(selectedChannel)}
                      aria-label={
                        selectedChannel.isCertified ? 'Chaîne certifiée' : 'Certifier la chaîne'
                      }
                      title={
                        selectedChannel.isCertified
                          ? 'Retirer la certification de cette chaîne'
                          : 'Certifier cette chaîne (propriétaire uniquement)'
                      }
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        selectedChannel.isCertified
                          ? 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-400 hover:text-sky-700 dark:hover:text-sky-300'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {selectedChannel.isCertified ? 'Certifiée' : 'Certifier'}
                      </span>
                    </button>
                  )}

                  {(isSelectedOwner || isOwnerAccount) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteChannel(selectedChannel)}
                      aria-label="Supprimer le canal"
                      title="Supprimer ce canal"
                      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setShowCreateModal(true);
                  }}
                  className="inline-flex min-h-[38px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Créer un canal</span>
                  <span className="sm:hidden">Créer un canal</span>
                </button>
              )}
            </div>
          </div>

          {selectedChannel?.description && (
            <p className="mx-auto mt-2 max-w-3xl text-xs text-slate-600 dark:text-slate-400">
              {selectedChannel.description}
            </p>
          )}

          {selectedChannel && showInvitePanel && (
            <div className="mx-auto mt-3 max-w-3xl rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/35 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 break-words text-xs font-semibold text-teal-900 dark:text-teal-200">
                  Lien d’invitation au canal « {selectedChannel.name} »
                </p>
                <button
                  type="button"
                  onClick={() => setShowInvitePanel(false)}
                  aria-label="Fermer"
                  className="shrink-0 rounded-lg p-1 text-teal-700/70 hover:bg-teal-100 dark:text-teal-300/70 dark:hover:bg-teal-900/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  value={buildChannelInviteUrl(selectedChannel)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 flex-1 min-h-[38px] rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 font-mono focus:outline-none"
                />
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink(selectedChannel)}
                    className="inline-flex min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    {inviteCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Copié</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copier</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareInviteLink(selectedChannel)}
                    className="inline-flex min-h-[38px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/40"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Partager</span>
                  </button>
                </div>
              </div>

              {contacts.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-teal-200/70 dark:border-teal-900/70">
                  <p className="text-[11px] font-medium text-teal-800/80 dark:text-teal-300/80">
                    Envoyer à un contact Ondes :
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {contacts.slice(0, 12).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          const url = buildChannelInviteUrl(selectedChannel);
                          const text = [
                            `📢 Rejoins mon canal Ondes : ${selectedChannel.name} (@${selectedChannel.handle})`,
                            selectedChannel.description || '',
                            url,
                          ]
                            .filter(Boolean)
                            .join('\n');
                          onSendPostToContact(text, c.id);
                          setShowInvitePanel(false);
                          onNoticeRef.current?.(`Invitation envoyée à ${c.name}.`);
                        }}
                        className="inline-flex min-h-[30px] items-center rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-teal-500"
                      >
                        <span className="truncate max-w-[140px]">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {selectedChannel && isSelectedOwner && showAdminsPanel && (
            <div className="mx-auto mt-3 max-w-3xl rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/35 p-3 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                    Admins du canal « {selectedChannel.name} »
                  </p>
                  <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300/80">
                    Seuls vous et les admins nommés pouvez publier et lancer des directs (max 20).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdminsPanel(false)}
                  aria-label="Fermer"
                  className="shrink-0 rounded-lg p-1 text-indigo-700/70 hover:bg-indigo-100 dark:text-indigo-300/70 dark:hover:bg-indigo-900/50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Current admins */}
              <div className="space-y-1.5">
                {(selectedChannel.adminCodes ?? []).length === 0 ? (
                  <p className="text-[11px] italic text-slate-500 dark:text-slate-400">
                    Aucun admin nommé pour le moment — vous seul pouvez publier.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedChannel.adminCodes ?? []).map((code) => {
                      const matched = contacts.find(
                        (c) => c.code.toUpperCase() === code.toUpperCase()
                      );
                      return (
                        <span
                          key={code}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
                        >
                          <span className="truncate max-w-[160px]">
                            {matched ? `${matched.name} (${code})` : code}
                          </span>
                          <button
                            type="button"
                            disabled={savingAdmins || !isOnline}
                            onClick={() => {
                              const next = (selectedChannel.adminCodes ?? []).filter(
                                (c) => c.toUpperCase() !== code.toUpperCase()
                              );
                              void handleUpdateChannelAdmins(selectedChannel, next);
                            }}
                            aria-label={`Retirer ${code}`}
                            className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 disabled:opacity-50"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Manual code form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const candidate = adminCodeInput.trim().toUpperCase();
                  if (!/^OND-[A-Z0-9-]+$/.test(candidate) || candidate.length > 24) {
                    setAdminsError('Saisissez un code Ondes valide (ex. OND-ABC123).');
                    return;
                  }
                  if (candidate === selectedChannel.ownerCode.toUpperCase()) {
                    setAdminsError('Vous êtes déjà le créateur du canal.');
                    return;
                  }
                  const current = selectedChannel.adminCodes ?? [];
                  if (current.some((c) => c.toUpperCase() === candidate)) {
                    setAdminsError('Cet utilisateur est déjà admin.');
                    return;
                  }
                  if (current.length >= 20) {
                    setAdminsError('Limite maximale de 20 admins atteinte.');
                    return;
                  }
                  void handleUpdateChannelAdmins(selectedChannel, [...current, candidate]).then(
                    (ok) => {
                      if (ok) setAdminCodeInput('');
                    }
                  );
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={adminCodeInput}
                  onChange={(e) => {
                    setAdminCodeInput(e.target.value);
                    if (adminsError) setAdminsError('');
                  }}
                  placeholder="Code Ondes (ex. OND-ABC123)"
                  className="w-full min-w-0 flex-1 min-h-[38px] rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingAdmins || !isOnline}
                  className="inline-flex min-h-[38px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {savingAdmins ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Nommer admin</span>
                </button>
              </form>

              {adminsError && (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {adminsError}
                </p>
              )}

              {/* Quick appoint from contacts */}
              {contacts.some(
                (c) =>
                  !c.isGroup &&
                  /^OND-[A-Z0-9-]+$/i.test(c.code) &&
                  c.code.toUpperCase() !== selectedChannel.ownerCode.toUpperCase() &&
                  !(selectedChannel.adminCodes ?? []).some(
                    (a) => a.toUpperCase() === c.code.toUpperCase()
                  )
              ) && (
                <div className="space-y-1.5 pt-2 border-t border-indigo-200/70 dark:border-indigo-900/70">
                  <p className="text-[11px] font-medium text-indigo-800/80 dark:text-indigo-300/80">
                    Nommer rapidement un contact :
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {contacts
                      .filter(
                        (c) =>
                          !c.isGroup &&
                          /^OND-[A-Z0-9-]+$/i.test(c.code) &&
                          c.code.toUpperCase() !== selectedChannel.ownerCode.toUpperCase() &&
                          !(selectedChannel.adminCodes ?? []).some(
                            (a) => a.toUpperCase() === c.code.toUpperCase()
                          )
                      )
                      .slice(0, 12)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          disabled={savingAdmins || !isOnline}
                          onClick={() => {
                            const current = selectedChannel.adminCodes ?? [];
                            if (current.length >= 20) {
                              setAdminsError('Limite maximale de 20 admins atteinte.');
                              return;
                            }
                            void handleUpdateChannelAdmins(selectedChannel, [
                              ...current,
                              c.code.toUpperCase(),
                            ]);
                          }}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500 disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                          <span className="truncate max-w-[140px]">{c.name}</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Feed Content */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 pb-24 lg:pb-8">
          <div className="mx-auto max-w-2xl space-y-4">
            {!isOnline && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>Hors ligne : affichage des canaux mis en cache.</span>
              </div>
            )}

            {errorBanner && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorBanner}</span>
              </div>
            )}

            {isSelectedOwnerDifferentSession && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Ce canal a été créé depuis une autre session : connectez le même compte Google pour y publier ou le supprimer.
                </span>
              </div>
            )}

            {/* Active Live Panel (host or viewer) */}
            {liveSession &&
              getIceServers &&
              sendLiveWs &&
              subscribeLiveEvents &&
              (selectedChannel?.id === liveSession.channelId ||
                selectedChannelId === null) && (
                <ChannelLivePanel
                  key={`${liveSession.mode}-${liveSession.channelId}`}
                  mode={liveSession.mode}
                  channelId={liveSession.channelId}
                  channelName={liveSession.channelName}
                  myCode={myCode}
                  myName={myName}
                  initialLive={activeLives[liveSession.channelId] ?? null}
                  wsConnected={wsConnected}
                  getIceServers={getIceServers}
                  sendLiveWs={sendLiveWs}
                  subscribeLiveEvents={subscribeLiveEvents}
                  onHostLiveEnded={(info: EndedChannelLiveInfo) => {
                    const targetChannel = channels.find((c) => c.id === info.channelId);
                    if (!targetChannel || !myCode) return;
                    const viewersPart =
                      info.peakViewers > 0
                        ? ` · ${info.peakViewers} spectateur${
                            info.peakViewers > 1 ? 's' : ''
                          }`
                        : '';
                    const recapCaption = [
                      `🔴 Direct terminé · « ${info.title} »`,
                      `Durée : ${formatLiveDuration(info.durationSec)}${viewersPart}`,
                    ].join('\n');
                    void createChannelPostInCloud({
                      channel: targetChannel,
                      authorCode: myCode,
                      authorName: myName,
                      caption: recapCaption,
                      mediaKind: 'none',
                      preferredUser: firebaseUser,
                    })
                      .then((createdPost) => {
                        setPosts((prev) => {
                          if (prev.some((p) => p.id === createdPost.id)) return prev;
                          const next = [createdPost, ...prev];
                          setChannels((prevCh) => {
                            const nextCh = prevCh.map((c) =>
                              c.id === targetChannel.id
                                ? {
                                    ...c,
                                    postCount: c.postCount + 1,
                                    lastPostAt: createdPost.createdAt,
                                  }
                                : c
                            );
                            writeCache(nextCh, next);
                            return nextCh;
                          });
                          return next;
                        });
                        onNotice?.('Message de fin de direct publié dans le canal.');
                      })
                      .catch(() => {
                        // non-fatal if offline or permission lost
                      });
                  }}
                  onClose={() => setLiveSession(null)}
                  onNotice={onNotice}
                />
              )}

            {/* Live Banner inside selected channel or feed when a channel is broadcasting */}
            {!liveSession &&
              selectedChannel &&
              canViewSelectedChannel &&
              activeLives[selectedChannel.id] && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-3.5 sm:px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 animate-pulse" />
                      <span>EN DIRECT</span>
                      <span aria-hidden="true" className="text-rose-300 dark:text-rose-700">
                        ·
                      </span>
                      <span className="tabular-nums font-medium">
                        {activeLives[selectedChannel.id].viewerCount}/
                        {activeLives[selectedChannel.id].maxViewers} spectateurs
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {activeLives[selectedChannel.id].title}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() =>
                      setLiveSession({
                        mode:
                          myUpper &&
                          activeLives[selectedChannel.id].hostCode.toUpperCase() === myUpper
                            ? 'host'
                            : 'viewer',
                        channelId: selectedChannel.id,
                        channelName: selectedChannel.name,
                      })
                    }
                    className="inline-flex min-h-[38px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>
                      {myUpper &&
                      activeLives[selectedChannel.id].hostCode.toUpperCase() === myUpper
                        ? 'Reprendre le direct'
                        : 'Rejoindre'}
                    </span>
                  </button>
                </div>
              )}

            {!liveSession &&
              !selectedChannel &&
              Object.values(activeLives).filter((live) => {
                const ch = channels.find((c) => c.id === live.channelId);
                return canAccessChannel(ch);
              }).length > 0 && (
                <div className="space-y-2">
                  {Object.values(activeLives)
                    .filter((live) => {
                      const ch = channels.find((c) => c.id === live.channelId);
                      return canAccessChannel(ch);
                    })
                    .map((live) => (
                      <div
                        key={live.channelId}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-3.5 sm:px-4 py-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 animate-pulse" />
                            <span>EN DIRECT</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[160px] sm:max-w-none">{live.channelName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium">
                              {live.viewerCount}/{live.maxViewers}
                            </span>
                          </div>
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {live.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => {
                            openChannel(live.channelId);
                            setLiveSession({
                              mode:
                                myUpper && live.hostCode.toUpperCase() === myUpper
                                  ? 'host'
                                  : 'viewer',
                              channelId: live.channelId,
                              channelName: live.channelName,
                            });
                          }}
                          className="inline-flex min-h-[38px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Radio className="h-3.5 w-3.5" />
                          <span>Regarder</span>
                        </button>
                      </div>
                    ))}
                </div>
              )}

            {/* Read-only notice for non-admin subscribers */}
            {selectedChannel && canViewSelectedChannel && !canManageSelectedChannel && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                <span>Seuls le créateur et les admins peuvent publier dans ce canal.</span>
              </div>
            )}

            {/* Publish Composer (owner & admins only) */}
            {selectedChannel && canManageSelectedChannel && showComposer && (
              <form
                onSubmit={handlePublishPost}
                className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Nouvelle publication dans « {selectedChannel.name} »
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowComposer(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  {(
                    [
                      { id: 'link', label: 'Lien / YT / TT', shortLabel: 'Lien', icon: Link2 },
                      { id: 'video', label: 'Vidéo', shortLabel: 'Vidéo', icon: Video },
                      { id: 'text', label: 'Texte', shortLabel: 'Texte', icon: MessageSquareText },
                    ] as Array<{
                      id: ComposerMode;
                      label: string;
                      shortLabel: string;
                      icon: React.ComponentType<{ className?: string }>;
                    }>
                  ).map(({ id, label, shortLabel, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setComposerMode(id);
                        setComposerError('');
                      }}
                      className={`inline-flex min-h-[36px] min-w-0 items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors ${
                        composerMode === id
                          ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline truncate">{label}</span>
                      <span className="sm:hidden truncate">{shortLabel}</span>
                    </button>
                  ))}
                </div>

                {composerMode === 'video' && (
                  <div className="space-y-2">
                    {cloudVideoStorageEnabled === false && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                        Astuce gratuite : pour que vos vidéos restent toujours disponibles, publiez plutôt un lien YouTube (non répertorié) ou TikTok dans l’onglet « Lien / YT / TT ».
                      </div>
                    )}
                    <label className="flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-center hover:border-teal-500 transition-colors">
                      <Upload className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {selectedVideoFile
                          ? `${selectedVideoFile.name} (${formatFileSize(selectedVideoFile.size)})`
                          : 'Choisir une vidéo depuis votre appareil (MP4, WebM, MOV · max 25 Mo)'}
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg,video/*"
                        onChange={handleVideoFilePick}
                        className="hidden"
                      />
                    </label>
                    {selectedVideoPreviewUrl && (
                      <div className="relative overflow-hidden rounded-xl bg-black">
                        <video
                          controls
                          playsInline
                          src={selectedVideoPreviewUrl}
                          className="max-h-60 w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setSelectedVideoFile(null)}
                          className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-white hover:bg-black"
                          aria-label="Retirer la vidéo"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {composerMode === 'link' && (
                  <div className="space-y-1.5">
                    <input
                      type="url"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="Collez un lien YouTube, TikTok ou vidéo HTTPS (.mp4)…"
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Gratuit et permanent : YouTube (même en mode non répertorié), TikTok ou lien vidéo direct (.mp4).
                    </p>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  maxLength={1200}
                  placeholder={
                    composerMode === 'text'
                      ? 'Écrivez votre annonce pour les abonnés du canal…'
                      : 'Ajoutez une légende ou un lien (facultatif)…'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />

                {publishing && uploadProgress > 0 && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full bg-teal-600 transition-all"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Envoi de la vidéo : {uploadProgress}%
                    </p>
                  </div>
                )}

                {composerError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {composerError}
                  </p>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowComposer(false)}
                    className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={publishing || !isOnline}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {publishing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Publication…</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        <span>Publier</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Subscriber-only Lock Gate OR Empty State */}
            {selectedChannel && !canViewSelectedChannel ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-10 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                  <Lock className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Contenu réservé aux abonnés
                  </h4>
                  <p className="mx-auto max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Abonnez-vous au canal « {selectedChannel.name} » pour débloquer ses{' '}
                    {selectedChannel.postCount} publication
                    {selectedChannel.postCount > 1 ? 's' : ''}, ses vidéos et ses directs.
                  </p>
                  {activeLives[selectedChannel.id] && (
                    <p className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                      <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                      <span>Un direct est en cours en ce moment</span>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => void handleToggleSubscribe(selectedChannel)}
                  className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Users className="h-4 w-4" />
                  <span>S’abonner pour débloquer</span>
                </button>
              </div>
            ) : displayedPosts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                <Film className="mx-auto h-9 w-9 text-teal-700 dark:text-teal-400" />
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {selectedChannel
                      ? 'Aucune publication dans ce canal'
                      : channels.length > 0
                        ? 'Abonnez-vous à un canal pour voir son contenu'
                        : 'Aucune vidéo publiée pour le moment'}
                  </h4>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selectedChannel
                      ? canManageSelectedChannel
                        ? 'Publiez votre première vidéo (MP4, WebM, MOV) ou un lien YouTube / TikTok.'
                        : 'Les vidéos publiées par le créateur et les admins apparaîtront ici.'
                      : channels.length > 0
                        ? 'Le contenu des canaux est réservé à leurs abonnés. Choisissez un canal à suivre dans « Explorer ».'
                        : 'Créez votre propre canal façon Telegram pour partager vos vidéos avec tout Ondes.'}
                  </p>
                </div>
                {selectedChannel && canManageSelectedChannel ? (
                  <button
                    type="button"
                    onClick={() => setShowComposer(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Publier une vidéo</span>
                  </button>
                ) : !selectedChannel ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {channels.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setListTab('explore');
                          setMobileShowPane(false);
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 px-4 text-xs font-medium text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                      >
                        <Megaphone className="h-4 w-4" />
                        <span>Explorer les canaux</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setCreateError('');
                        setShowCreateModal(true);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Créer mon canal</span>
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              displayedPosts.map((post) => {
                const postChannel = channels.find((c) => c.id === post.channelId);
                const isPostChannelAdmin = Boolean(
                  myUpper &&
                    Array.isArray(postChannel?.adminCodes) &&
                    postChannel.adminCodes.some((c) => c.toUpperCase() === myUpper)
                );
                const canDelete = Boolean(
                  myUpper &&
                    (post.authorCode.toUpperCase() === myUpper ||
                      postChannel?.ownerCode.toUpperCase() === myUpper ||
                      isPostChannelAdmin ||
                      isOwnerAccount)
                );
                const ecoBlocked =
                  ecoMode &&
                  !loadedMediaIds[post.id] &&
                  (post.mediaKind === 'video' ||
                    post.mediaKind === 'tiktok' ||
                    post.mediaKind === 'youtube');
                const safeLink = safeHttpsUrl(post.mediaUrl);

                return (
                  <article
                    key={post.id}
                    onMouseEnter={() => markPostViewed(post.id)}
                    className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
                  >
                    {/* Post header */}
                    <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5">
                      <button
                        type="button"
                        onClick={() => openChannel(post.channelId)}
                        className="flex items-center gap-2.5 min-w-0 text-left group"
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${avatarColorClass(
                            post.channelId
                          )} text-[11px] font-bold text-white`}
                        >
                          {getInitials(post.channelName)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                              {post.channelName}
                            </span>
                            {post.channelCertified && (
                              <VerifiedBadge
                                size="xs"
                                label="Chaîne certifiée par le propriétaire d’Ondes"
                              />
                            )}
                          </div>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            @{post.channelHandle} · {formatRelativeTime(post.createdAt)}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3.5 w-3.5" />
                          {post.views}
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post)}
                            aria-label="Supprimer cette publication"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Media Block */}
                    {ecoBlocked ? (
                      <div className="mx-4 mb-3 flex flex-col items-center justify-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-8 text-center">
                        <Leaf className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          Mode Ultra-Éco actif — vidéo en pause
                          {post.mediaSize ? ` (${formatFileSize(post.mediaSize)})` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setLoadedMediaIds((prev) => ({ ...prev, [post.id]: true }));
                            markPostViewed(post.id);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-xs font-medium text-white hover:bg-teal-800"
                        >
                          <Film className="h-3.5 w-3.5" />
                          <span>Charger la vidéo</span>
                        </button>
                      </div>
                    ) : post.mediaKind === 'video' &&
                      (isLocalChannelMediaUrl(post.mediaUrl) || safeLink) ? (
                      videoErrors[post.id] ? (
                        <div className="mx-4 mb-2 flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/35 px-4 py-6 text-center">
                          <AlertCircle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                            Problème avec la vidéo
                          </p>
                          <p className="max-w-sm text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            Impossible de charger cette vidéo pour le moment.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setVideoErrors((prev) => {
                                const next = { ...prev };
                                delete next[post.id];
                                return next;
                              });
                              setVideoRetryKeys((prev) => ({
                                ...prev,
                                [post.id]: (prev[post.id] ?? 0) + 1,
                              }));
                            }}
                            className="mt-1 inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Réessayer</span>
                          </button>
                        </div>
                      ) : (
                        <div className="bg-black">
                          <video
                            key={`${post.id}-${videoRetryKeys[post.id] ?? 0}`}
                            controls
                            playsInline
                            preload="metadata"
                            onPlay={() => markPostViewed(post.id)}
                            onError={() => {
                              const url = post.mediaUrl;
                              if (isLocalChannelMediaUrl(url) && url) {
                                void fetch(url, { method: 'HEAD' })
                                  .then((res) => {
                                    setVideoErrors((prev) => ({
                                      ...prev,
                                      [post.id]: res.status === 404 ? 'missing' : 'playback',
                                    }));
                                  })
                                  .catch(() => {
                                    setVideoErrors((prev) => ({
                                      ...prev,
                                      [post.id]: 'playback',
                                    }));
                                  });
                              } else {
                                setVideoErrors((prev) => ({
                                  ...prev,
                                  [post.id]: 'playback',
                                }));
                              }
                            }}
                            src={post.mediaUrl}
                            className="max-h-[70dvh] w-full object-contain bg-black"
                          />
                        </div>
                      )
                    ) : post.mediaKind === 'tiktok' &&
                      post.externalId &&
                      /^\d+$/.test(post.externalId) ? (
                      isOnline ? (
                        <div className="flex justify-center bg-black px-2 py-2 overflow-hidden">
                          <iframe
                            src={`https://www.tiktok.com/player/v1/${encodeURIComponent(
                              post.externalId
                            )}?embed_from=oembed&music_info=1&description=1&controls=1`}
                            title={post.caption || post.channelName}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-[460px] sm:h-[520px] w-full max-w-[320px] border-0 rounded-xl"
                          />
                        </div>
                      ) : (
                        <div className="mx-4 mb-3 rounded-xl bg-slate-900 p-6 text-center text-xs text-slate-300">
                          Reconnectez-vous pour lire cette vidéo TikTok.
                        </div>
                      )
                    ) : post.mediaKind === 'youtube' &&
                      post.externalId &&
                      /^[a-zA-Z0-9_-]{11}$/.test(post.externalId) ? (
                      isOnline ? (
                        <div className="aspect-video w-full bg-black">
                          <iframe
                            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                              post.externalId
                            )}`}
                            title={post.caption || post.channelName}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-full w-full border-0"
                          />
                        </div>
                      ) : (
                        <div className="mx-4 mb-3 rounded-xl bg-slate-900 p-6 text-center text-xs text-slate-300">
                          Reconnectez-vous pour lire cette vidéo YouTube.
                        </div>
                      )
                    ) : post.mediaKind === 'link' && safeLink ? (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-teal-700 dark:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="truncate">{safeLink}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ) : null}

                    {/* Caption with clickable links (special clean card for ended live recap) */}
                    {post.caption &&
                      (post.mediaKind === 'none' &&
                      post.caption.startsWith('🔴 Direct terminé') ? (
                        <div className="mx-4 mt-1 flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                            <Radio className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            {(() => {
                              const [headline, ...rest] = post.caption.split('\n');
                              return (
                                <>
                                  <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {headline.replace(/^🔴\s*/, '')}
                                  </p>
                                  {rest.length > 0 && (
                                    <p className="break-words text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                                      {rest.join(' · ')}
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap break-words px-4 pt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                          {renderTextWithLinks(post.caption)}
                        </p>
                      ))}

                    {/* Reactions & Share */}
                    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CHANNEL_REACTIONS.map((emoji) => {
                          const list = post.reactions?.[emoji] ?? [];
                          const active =
                            myUpper && list.some((c) => c.toUpperCase() === myUpper);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleReactPost(post, emoji)}
                              aria-pressed={Boolean(active)}
                              className={`inline-flex min-h-[30px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-all active:scale-95 ${
                                active
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 font-semibold'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span>{emoji}</span>
                              {list.length > 0 && (
                                <span className="tabular-nums text-[11px]">
                                  {list.length}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {post.mediaKind === 'video' &&
                          (isLocalChannelMediaUrl(post.mediaUrl) || safeLink) && (
                            <button
                              type="button"
                              disabled={!isOnline || downloadingPostId === post.id}
                              onClick={() => void handleDownloadVideo(post)}
                              aria-label="Télécharger la vidéo"
                              title="Télécharger cette vidéo sur votre appareil"
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:bg-teal-50 dark:hover:bg-teal-950/40 disabled:opacity-50"
                            >
                              {downloadingPostId === post.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700 dark:text-teal-400" />
                              ) : (
                                <Download className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                              )}
                              <span>Télécharger</span>
                              {post.mediaSize ? (
                                <span className="hidden sm:inline text-[10px] text-slate-400 tabular-nums">
                                  ({formatFileSize(post.mediaSize)})
                                </span>
                              ) : null}
                            </button>
                          )}

                        {(post.mediaKind === 'youtube' || post.mediaKind === 'tiktok') &&
                          safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                              <span>Ouvrir</span>
                            </a>
                          )}

                        {contacts.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSharePostId((prev) => (prev === post.id ? null : post.id))
                            }
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Send className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                            <span>Partager</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {sharePostId === post.id && contacts.length > 0 && (
                      <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-2.5 space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-500">
                          Envoyer dans une discussion :
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {contacts.slice(0, 12).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                const shareLines = [
                                  `📢 Canal Ondes : ${post.channelName} (@${post.channelHandle})`,
                                ];
                                if (post.caption) shareLines.push(post.caption);
                                if (post.mediaUrl) {
                                  const fullUrl = post.mediaUrl.startsWith('/')
                                    ? `${window.location.origin}${post.mediaUrl}`
                                    : post.mediaUrl;
                                  shareLines.push(fullUrl);
                                }
                                onSendPostToContact(shareLines.join('\n'), c.id);
                                setSharePostId(null);
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-teal-500"
                            >
                              <span className="truncate max-w-[140px]">{c.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Create Channel Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          onClick={() => !creating && setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateChannel}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                  <Megaphone className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Créer un canal
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Partagez vos vidéos avec vos abonnés Ondes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nom du canal *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Humour Brazza, Tutos Code, Actus…"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Identifiant @ (optionnel)
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    @
                  </span>
                  <input
                    type="text"
                    maxLength={28}
                    value={newHandle}
                    onChange={(e) => setNewHandle(e.target.value)}
                    placeholder="mon_canal"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-7 pr-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description (optionnelle)
                </label>
                <textarea
                  rows={2}
                  maxLength={280}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Expliquez ce que vous partagez dans ce canal…"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            {createError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{createError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating || newName.trim().length < 2}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Création…</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>Créer le canal</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
