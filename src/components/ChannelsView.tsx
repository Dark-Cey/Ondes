import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ExternalLink,
  Eye,
  Film,
  Leaf,
  Link2,
  Loader2,
  Megaphone,
  MessageSquareText,
  Plus,
  Radio,
  Search,
  Send,
  Trash2,
  Upload,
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
import { renderTextWithLinks } from '../utils/linkHelpers';
import { VerifiedBadge } from './VerifiedBadge';

interface ChannelsViewProps {
  myCode: string;
  myName: string;
  isOwnerAccount?: boolean;
  contacts: Contact[];
  isOnline: boolean;
  ecoMode?: boolean;
  buildApiHeaders: (includeJson?: boolean, syncKeyOverride?: string) => Record<string, string>;
  syncKey?: string;
  onSendPostToContact: (text: string, contactId: string) => void;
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
  isOwnerAccount = false,
  contacts,
  isOnline,
  ecoMode = false,
  buildApiHeaders,
  syncKey,
  onSendPostToContact,
  onNotice,
}) => {
  const initialCache = useMemo(() => readCache(), []);
  const [channels, setChannels] = useState<ChannelItem[]>(initialCache.channels);
  const [posts, setPosts] = useState<ChannelPost[]>(initialCache.posts);
  const [loading, setLoading] = useState(false);
  const [listTab, setListTab] = useState<ListTab>('feed');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [mobileShowPane, setMobileShowPane] = useState(false);

  // Create channel modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Composer inside selected channel (owner only)
  const [showComposer, setShowComposer] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('video');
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
  const [loadedMediaIds, setLoadedMediaIds] = useState<Record<string, boolean>>({});
  const viewedPostIdsRef = useRef<Set<string>>(new Set());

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

  const fetchChannels = useCallback(async () => {
    if (!isOnline) return;
    setLoading(true);
    setErrorBanner('');
    try {
      const res = await fetch('/api/channels');
      if (!res.ok) throw new Error('Chargement impossible');
      const data = (await res.json()) as {
        channels?: ChannelItem[];
        posts?: ChannelPost[];
      };
      const nextChannels = Array.isArray(data.channels) ? data.channels : [];
      const nextPosts = Array.isArray(data.posts) ? data.posts : [];
      setChannels(nextChannels);
      setPosts(nextPosts);
      writeCache(nextChannels, nextPosts);
    } catch {
      setErrorBanner('Impossible de rafraîchir les canaux pour le moment.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void fetchChannels();
  }, [fetchChannels]);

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

  const displayedPosts = useMemo(() => {
    if (selectedChannel) {
      return posts
        .filter((p) => p.channelId === selectedChannel.id)
        .sort((a, b) => b.createdAt - a.createdAt);
    }
    const q = searchQuery.trim().toLowerCase();
    return [...posts]
      .filter((p) => {
        if (!q) return true;
        return (
          p.caption.toLowerCase().includes(q) ||
          p.channelName.toLowerCase().includes(q) ||
          p.channelHandle.toLowerCase().includes(q) ||
          p.authorName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [posts, searchQuery, selectedChannel]);

  const openChannel = (channelId: string) => {
    setSelectedChannelId(channelId);
    setMobileShowPane(true);
    setShowComposer(false);
    setComposerError('');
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
      fetch(`/api/channels/posts/${encodeURIComponent(postId)}/view`, {
        method: 'POST',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { views?: number } | null) => {
          if (data && typeof data.views === 'number') {
            setPosts((prev) =>
              prev.map((p) => (p.id === postId ? { ...p, views: data.views! } : p))
            );
          }
        })
        .catch(() => {});
    },
    [isOnline]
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
      const res = await fetch('/api/channels', {
        method: 'POST',
        headers: buildApiHeaders(true, syncKey),
        body: JSON.stringify({
          ownerCode: myCode,
          ownerName: myName,
          name: newName.trim(),
          handle: newHandle.trim(),
          description: newDesc.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        channel?: ChannelItem;
        error?: string;
      };
      if (!res.ok || !data.channel) {
        setCreateError(data.error ?? 'Impossible de créer ce canal.');
        return;
      }
      const created = data.channel;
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
      onNotice?.(`Canal « ${created.name} » créé !`);
    } catch {
      setCreateError('Erreur réseau lors de la création du canal.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleSubscribe = async (channel: ChannelItem) => {
    if (!myCode || !isOnline) return;
    try {
      const res = await fetch(
        `/api/channels/${encodeURIComponent(channel.id)}/subscribe`,
        {
          method: 'POST',
          headers: buildApiHeaders(true, syncKey),
          body: JSON.stringify({ userCode: myCode }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        subscribed?: boolean;
        channel?: ChannelItem;
      };
      if (res.ok && data.channel) {
        setChannels((prev) => {
          const next = prev.map((c) => (c.id === channel.id ? data.channel! : c));
          writeCache(next, posts);
          return next;
        });
        onNotice?.(
          data.subscribed
            ? `Abonné à « ${channel.name} »`
            : `Désabonné de « ${channel.name} »`
        );
      }
    } catch {
      onNotice?.('Impossible de mettre à jour l’abonnement.');
    }
  };

  const handleDeleteChannel = async (channel: ChannelItem) => {
    if (!myCode || !isOnline) return;
    try {
      const res = await fetch(
        `/api/channels/${encodeURIComponent(channel.id)}?userCode=${encodeURIComponent(myCode)}`,
        {
          method: 'DELETE',
          headers: buildApiHeaders(false, syncKey),
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        onNotice?.(data.error ?? 'Suppression impossible.');
        return;
      }
      const nextChannels = channels.filter((c) => c.id !== channel.id);
      const nextPosts = posts.filter((p) => p.channelId !== channel.id);
      setChannels(nextChannels);
      setPosts(nextPosts);
      writeCache(nextChannels, nextPosts);
      setSelectedChannelId(null);
      setMobileShowPane(false);
      onNotice?.(`Canal « ${channel.name} » supprimé.`);
    } catch {
      onNotice?.('Erreur réseau lors de la suppression.');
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
        mediaKind = /tiktok\.com/i.test(trimmedLink)
          ? 'tiktok'
          : /youtu(\.be|be\.com)/i.test(trimmedLink)
            ? 'youtube'
            : 'link';
        mediaUrl = trimmedLink;
      }

      const res = await fetch(
        `/api/channels/${encodeURIComponent(selectedChannel.id)}/posts`,
        {
          method: 'POST',
          headers: buildApiHeaders(true, syncKey),
          body: JSON.stringify({
            authorCode: myCode,
            caption: captionInput.trim(),
            mediaKind,
            mediaUrl,
            mediaMime,
            mediaSize,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        post?: ChannelPost;
        channel?: ChannelItem;
        error?: string;
      };
      if (!res.ok || !data.post) {
        setComposerError(data.error ?? 'Impossible de publier ce message.');
        return;
      }

      const nextPosts = [data.post, ...posts];
      const nextChannels = data.channel
        ? channels.map((c) => (c.id === data.channel!.id ? data.channel! : c))
        : channels;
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
        err instanceof Error ? err.message : 'Erreur lors de la publication.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleReactPost = async (post: ChannelPost, emoji: string) => {
    if (!myCode || !isOnline) return;
    // Optimistic update
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== post.id) return p;
        const nextReactions: Record<string, string[]> = { ...(p.reactions ?? {}) };
        const set = new Set((nextReactions[emoji] ?? []).map((c) => c.toUpperCase()));
        if (set.has(myUpper)) set.delete(myUpper);
        else set.add(myUpper);
        if (set.size === 0) delete nextReactions[emoji];
        else nextReactions[emoji] = Array.from(set);
        return { ...p, reactions: nextReactions };
      })
    );

    try {
      const res = await fetch(
        `/api/channels/posts/${encodeURIComponent(post.id)}/react`,
        {
          method: 'POST',
          headers: buildApiHeaders(true, syncKey),
          body: JSON.stringify({ userCode: myCode, emoji }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          reactions?: Record<string, string[]>;
        };
        if (data.ok && data.reactions) {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id ? { ...p, reactions: data.reactions! } : p
            )
          );
        }
      }
    } catch {
      // keep optimistic
    }
  };

  const handleDeletePost = async (post: ChannelPost) => {
    if (!myCode || !isOnline) return;
    try {
      const res = await fetch(
        `/api/channels/posts/${encodeURIComponent(post.id)}?userCode=${encodeURIComponent(myCode)}`,
        {
          method: 'DELETE',
          headers: buildApiHeaders(false, syncKey),
        }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        onNotice?.(data.error ?? 'Suppression impossible.');
        return;
      }
      const nextPosts = posts.filter((p) => p.id !== post.id);
      setPosts(nextPosts);
      setChannels((prev) =>
        prev.map((c) =>
          c.id === post.channelId
            ? { ...c, postCount: Math.max(0, c.postCount - 1) }
            : c
        )
      );
      writeCache(channels, nextPosts);
      onNotice?.('Publication supprimée.');
    } catch {
      onNotice?.('Erreur réseau lors de la suppression.');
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

  const isSelectedOwner = Boolean(
    selectedChannel && myUpper && selectedChannel.ownerCode.toUpperCase() === myUpper
  );
  const isSelectedSubscribed = Boolean(
    selectedChannel &&
      myUpper &&
      selectedChannel.subscribers.some((s) => s.toUpperCase() === myUpper)
  );

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Left pane: Channels directory & filters */}
      <aside
        className={`${
          mobileShowPane ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[320px] xl:w-[350px] shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900`}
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
                      {ch.ownerPremium && <VerifiedBadge size="xs" />}
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{ch.handle} · {ch.subscriberCount} abonné
                      {ch.subscriberCount > 1 ? 's' : ''}
                    </p>
                  </div>
                  {(isMine || isSub) && (
                    <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-teal-700 dark:text-teal-300">
                      {isMine ? 'Créateur' : 'Abonné'}
                    </span>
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
        } flex-1 min-w-0 flex-col bg-slate-50 dark:bg-slate-950`}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-3">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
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
                      {selectedChannel.ownerPremium && <VerifiedBadge size="xs" />}
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{selectedChannel.handle} · {selectedChannel.subscriberCount}{' '}
                      abonné{selectedChannel.subscriberCount > 1 ? 's' : ''} ·{' '}
                      {displayedPosts.length} vidéo
                      {displayedPosts.length > 1 ? 's / posts' : ' / post'}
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

            <div className="flex items-center gap-2 shrink-0">
              {selectedChannel ? (
                <>
                  {isSelectedOwner ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowComposer((v) => !v);
                        setComposerError('');
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Publier</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleToggleSubscribe(selectedChannel)}
                      disabled={!isOnline}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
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

                  {(isSelectedOwner || isOwnerAccount) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteChannel(selectedChannel)}
                      aria-label="Supprimer le canal"
                      title="Supprimer ce canal"
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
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
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Créer un canal</span>
                  <span className="sm:hidden">Créer</span>
                </button>
              )}
            </div>
          </div>

          {selectedChannel?.description && (
            <p className="mx-auto mt-2 max-w-3xl text-xs text-slate-600 dark:text-slate-400">
              {selectedChannel.description}
            </p>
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

            {/* Publish Composer (owner only) */}
            {selectedChannel && isSelectedOwner && showComposer && (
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

                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  {(
                    [
                      { id: 'video', label: 'Vidéo', icon: Video },
                      { id: 'link', label: 'Lien / YT / TT', icon: Link2 },
                      { id: 'text', label: 'Texte', icon: MessageSquareText },
                    ] as Array<{
                      id: ComposerMode;
                      label: string;
                      icon: React.ComponentType<{ className?: string }>;
                    }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setComposerMode(id);
                        setComposerError('');
                      }}
                      className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
                        composerMode === id
                          ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>

                {composerMode === 'video' && (
                  <div className="space-y-2">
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
                  <input
                    type="url"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="Collez un lien YouTube, TikTok ou vidéo HTTPS…"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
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

            {/* Empty State */}
            {displayedPosts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                <Film className="mx-auto h-9 w-9 text-teal-700 dark:text-teal-400" />
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {selectedChannel
                      ? 'Aucune publication dans ce canal'
                      : 'Aucune vidéo publiée pour le moment'}
                  </h4>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selectedChannel
                      ? isSelectedOwner
                        ? 'Publiez votre première vidéo (MP4, WebM, MOV) ou un lien YouTube / TikTok.'
                        : 'Les vidéos publiées par le créateur apparaîtront ici.'
                      : 'Créez votre propre canal façon Telegram pour partager vos vidéos avec tout Ondes.'}
                  </p>
                </div>
                {selectedChannel && isSelectedOwner ? (
                  <button
                    type="button"
                    onClick={() => setShowComposer(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Publier une vidéo</span>
                  </button>
                ) : !selectedChannel ? (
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
                ) : null}
              </div>
            ) : (
              displayedPosts.map((post) => {
                const canDelete = Boolean(
                  myUpper &&
                    (post.authorCode.toUpperCase() === myUpper ||
                      selectedChannel?.ownerCode.toUpperCase() === myUpper ||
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
                            {post.authorPremium && <VerifiedBadge size="xs" />}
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
                      <div className="bg-black">
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          onPlay={() => markPostViewed(post.id)}
                          src={post.mediaUrl}
                          className="max-h-[70dvh] w-full object-contain bg-black"
                        />
                      </div>
                    ) : post.mediaKind === 'tiktok' &&
                      post.externalId &&
                      /^\d+$/.test(post.externalId) ? (
                      isOnline ? (
                        <div className="flex justify-center bg-black py-2">
                          <iframe
                            src={`https://www.tiktok.com/player/v1/${encodeURIComponent(
                              post.externalId
                            )}?embed_from=oembed&music_info=1&description=1&controls=1`}
                            title={post.caption || post.channelName}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="h-[520px] w-full max-w-[320px] border-0 rounded-xl"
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

                    {/* Caption with clickable links */}
                    {post.caption && (
                      <p className="whitespace-pre-wrap break-words px-4 pt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                        {renderTextWithLinks(post.caption)}
                      </p>
                    )}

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
