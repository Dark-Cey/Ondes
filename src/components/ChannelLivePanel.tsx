import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Loader2,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Send,
  Users,
  Volume2,
  X,
} from 'lucide-react';

export interface ChannelLiveSummary {
  channelId: string;
  channelName: string;
  hostCode: string;
  hostName: string;
  title: string;
  viewerCount: number;
  maxViewers: number;
  startedAt: number;
}

export interface ChannelLiveChatMessage {
  id: string;
  senderCode: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface ChannelLiveWsEvent {
  type: string;
  channelId?: string;
  live?: ChannelLiveSummary;
  lives?: ChannelLiveSummary[];
  messages?: ChannelLiveChatMessage[];
  message?: ChannelLiveChatMessage;
  viewerCode?: string;
  viewerName?: string;
  fromCode?: string;
  fromName?: string;
  kind?: 'offer' | 'answer' | 'ice';
  sdp?: string;
  candidate?: RTCIceCandidateInit;
  emoji?: string;
  error?: string;
  channelName?: string;
  channelHandle?: string;
  hostCode?: string;
  hostName?: string;
  title?: string;
  startedAt?: number;
  endedAt?: number;
  durationSec?: number;
}

export interface EndedChannelLiveInfo {
  channelId: string;
  channelName: string;
  title: string;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  peakViewers: number;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  leftPct: number;
}

interface ChannelLivePanelProps {
  mode: 'host' | 'viewer';
  channelId: string;
  channelName: string;
  myCode: string;
  myName: string;
  initialLive?: ChannelLiveSummary | null;
  wsConnected: boolean;
  getIceServers: () => RTCIceServer[];
  sendLiveWs: (payload: Record<string, unknown>) => boolean;
  subscribeLiveEvents: (listener: (ev: ChannelLiveWsEvent) => void) => () => void;
  onHostLiveEnded?: (info: EndedChannelLiveInfo) => void;
  onClose: () => void;
  onNotice?: (message: string) => void;
}

const LIVE_REACTIONS = ['❤️', '🔥', '👏', '😂', '😮'];
const MAX_VIEWERS_DEFAULT = 20;

function formatElapsed(startedAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const ChannelLivePanel: React.FC<ChannelLivePanelProps> = ({
  mode,
  channelId,
  channelName,
  myCode,
  myName,
  initialLive = null,
  wsConnected,
  getIceServers,
  sendLiveWs,
  subscribeLiveEvents,
  onHostLiveEnded,
  onClose,
  onNotice,
}) => {
  const [phase, setPhase] = useState<'setup' | 'connecting' | 'live' | 'ended' | 'error'>(
    mode === 'host' ? 'setup' : 'connecting'
  );
  const [errorText, setErrorText] = useState('');
  const [titleInput, setTitleInput] = useState(
    initialLive?.title || `Direct — ${channelName}`
  );
  const [activeLive, setActiveLive] = useState<ChannelLiveSummary | null>(initialLive);
  const [messages, setMessages] = useState<ChannelLiveChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceByPeerRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const isBroadcastingRef = useRef(false);
  const liveStartedAtRef = useRef<number>(initialLive?.startedAt ?? 0);
  const liveTitleRef = useRef<string>(initialLive?.title || `Direct — ${channelName}`);
  const peakViewersRef = useRef<number>(initialLive?.viewerCount ?? 0);
  const hasReportedEndedRef = useRef(false);
  const sendLiveWsRef = useRef(sendLiveWs);
  const getIceServersRef = useRef(getIceServers);
  const onHostLiveEndedRef = useRef(onHostLiveEnded);
  const onNoticeRef = useRef(onNotice);
  useEffect(() => {
    onHostLiveEndedRef.current = onHostLiveEnded;
  }, [onHostLiveEnded]);
  const hostCodeRef = useRef(initialLive?.hostCode ?? '');

  useEffect(() => {
    sendLiveWsRef.current = sendLiveWs;
  }, [sendLiveWs]);
  useEffect(() => {
    getIceServersRef.current = getIceServers;
  }, [getIceServers]);
  useEffect(() => {
    onNoticeRef.current = onNotice;
  }, [onNotice]);
  useEffect(() => {
    if (activeLive?.hostCode) {
      hostCodeRef.current = activeLive.hostCode;
    }
  }, [activeLive?.hostCode]);

  useEffect(() => {
    if (phase !== 'live' || !activeLive?.startedAt) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [phase, activeLive?.startedAt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const spawnReaction = useCallback((emoji: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const leftPct = 14 + Math.random() * 72;
    setReactions((prev) => [...prev.slice(-14), { id, emoji, leftPct }]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2100);
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const pc of hostPeersRef.current.values()) {
      try {
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
    }
    hostPeersRef.current.clear();
    if (viewerPeerRef.current) {
      try {
        viewerPeerRef.current.onicecandidate = null;
        viewerPeerRef.current.ontrack = null;
        viewerPeerRef.current.onconnectionstatechange = null;
        viewerPeerRef.current.close();
      } catch {
        // ignore
      }
      viewerPeerRef.current = null;
    }
    pendingIceByPeerRef.current.clear();
  }, []);

  const stopLocalMedia = useCallback(() => {
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      localStreamRef.current = null;
    }
    if (videoRef.current && mode === 'host') {
      videoRef.current.srcObject = null;
    }
  }, [mode]);

  const flushPendingIce = useCallback(async (peerKey: string, pc: RTCPeerConnection) => {
    const queue = pendingIceByPeerRef.current.get(peerKey);
    if (!queue || queue.length === 0) return;
    pendingIceByPeerRef.current.delete(peerKey);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const createHostPeerForViewer = useCallback(
    async (viewerCode: string) => {
      const stream = localStreamRef.current;
      if (!stream || !viewerCode) return;
      const existing = hostPeersRef.current.get(viewerCode);
      if (existing) {
        try {
          existing.close();
        } catch {
          // ignore
        }
        hostPeersRef.current.delete(viewerCode);
      }
      pendingIceByPeerRef.current.delete(viewerCode);

      const pc = new RTCPeerConnection({ iceServers: getIceServersRef.current() });
      hostPeersRef.current.set(viewerCode, pc);

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendLiveWsRef.current({
            type: 'live:signal',
            channelId,
            toCode: viewerCode,
            kind: 'ice',
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (hostPeersRef.current.get(viewerCode) === pc) {
            hostPeersRef.current.delete(viewerCode);
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendLiveWsRef.current({
          type: 'live:signal',
          channelId,
          toCode: viewerCode,
          kind: 'offer',
          sdp: offer.sdp,
        });
      } catch {
        try {
          pc.close();
        } catch {
          // ignore
        }
        if (hostPeersRef.current.get(viewerCode) === pc) {
          hostPeersRef.current.delete(viewerCode);
        }
      }
    },
    [channelId]
  );

  const ensureHostCamera = useCallback(
    async (requestedFacing: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorText('Votre appareil ne permet pas l’accès à la caméra.');
        setPhase('error');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: requestedFacing,
            width: { ideal: 640, max: 1280 },
            height: { ideal: 480, max: 720 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        return stream;
      } catch {
        setErrorText('Autorisez l’accès à la caméra et au micro pour lancer le direct.');
        setPhase('error');
        return null;
      }
    },
    []
  );

  // Request camera preview for host on setup
  useEffect(() => {
    if (mode !== 'host') return;
    let cancelled = false;
    setStartingCamera(true);
    void ensureHostCamera('user').then((stream) => {
      setStartingCamera(false);
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!stream) return;
      localStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, ensureHostCamera]);

  // Attach local or remote video when phase changes
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (mode === 'host' && localStreamRef.current && el.srcObject !== localStreamRef.current) {
      el.srcObject = localStreamRef.current;
      void el.play().catch(() => {});
    } else if (
      mode === 'viewer' &&
      remoteStreamRef.current &&
      el.srcObject !== remoteStreamRef.current
    ) {
      el.srcObject = remoteStreamRef.current;
      void el.play().catch(() => setNeedsTapToPlay(true));
    }
  }, [mode, phase, hasRemoteStream]);

  // Subscribe to live WS events
  useEffect(() => {
    const unsubscribe = subscribeLiveEvents((ev) => {
      if (ev.channelId && ev.channelId !== channelId) return;

      if (ev.type === 'live:started' && mode === 'host' && ev.live) {
        isBroadcastingRef.current = true;
        hasReportedEndedRef.current = false;
        liveStartedAtRef.current = ev.live.startedAt || Date.now();
        liveTitleRef.current = ev.live.title || `Direct — ${channelName}`;
        peakViewersRef.current = Math.max(peakViewersRef.current, ev.live.viewerCount || 0);
        setActiveLive(ev.live);
        setNowMs(Date.now());
        setPhase('live');
        setErrorText('');
      } else if (ev.type === 'live:joined' && mode === 'viewer' && ev.live) {
        hostCodeRef.current = ev.live.hostCode;
        setActiveLive(ev.live);
        setMessages(Array.isArray(ev.messages) ? ev.messages : []);
        setNowMs(Date.now());
        setPhase('live');
      } else if (ev.type === 'live:updated' && ev.live) {
        if (mode === 'host') {
          peakViewersRef.current = Math.max(peakViewersRef.current, ev.live.viewerCount || 0);
        }
        setActiveLive(ev.live);
      } else if (ev.type === 'live:ended') {
        if (mode === 'host' && isBroadcastingRef.current && !hasReportedEndedRef.current) {
          hasReportedEndedRef.current = true;
          const endedAt = ev.endedAt || Date.now();
          const startedAt = ev.startedAt || liveStartedAtRef.current || endedAt;
          const durationSec =
            ev.durationSec || Math.max(1, Math.round((endedAt - startedAt) / 1000));
          onHostLiveEndedRef.current?.({
            channelId,
            channelName,
            title: ev.title || liveTitleRef.current || `Direct — ${channelName}`,
            startedAt,
            endedAt,
            durationSec,
            peakViewers: peakViewersRef.current,
          });
        }
        isBroadcastingRef.current = false;
        closeAllPeers();
        setPhase('ended');
      } else if (ev.type === 'live:error') {
        setErrorText(ev.error || 'Impossible de rejoindre ce direct.');
        setPhase('error');
      } else if (ev.type === 'live:viewer_joined' && mode === 'host' && ev.viewerCode) {
        void createHostPeerForViewer(ev.viewerCode);
      } else if (ev.type === 'live:viewer_left' && mode === 'host' && ev.viewerCode) {
        const pc = hostPeersRef.current.get(ev.viewerCode);
        if (pc) {
          try {
            pc.close();
          } catch {
            // ignore
          }
          hostPeersRef.current.delete(ev.viewerCode);
        }
        pendingIceByPeerRef.current.delete(ev.viewerCode);
      } else if (ev.type === 'live:signal' && ev.fromCode && ev.kind) {
        if (mode === 'host') {
          const pc = hostPeersRef.current.get(ev.fromCode);
          if (!pc) return;
          if (ev.kind === 'answer' && ev.sdp) {
            void pc
              .setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: ev.sdp }))
              .then(() => flushPendingIce(ev.fromCode!, pc))
              .catch(() => {});
          } else if (ev.kind === 'ice' && ev.candidate) {
            if (pc.remoteDescription) {
              void pc.addIceCandidate(new RTCIceCandidate(ev.candidate)).catch(() => {});
            } else {
              const q = pendingIceByPeerRef.current.get(ev.fromCode) ?? [];
              q.push(ev.candidate);
              pendingIceByPeerRef.current.set(ev.fromCode, q.slice(-30));
            }
          }
        } else {
          // Viewer side
          if (ev.kind === 'offer' && ev.sdp) {
            hostCodeRef.current = ev.fromCode;
            if (viewerPeerRef.current) {
              try {
                viewerPeerRef.current.close();
              } catch {
                // ignore
              }
            }
            const pc = new RTCPeerConnection({ iceServers: getIceServersRef.current() });
            viewerPeerRef.current = pc;

            pc.ontrack = (trackEv) => {
              const incoming = trackEv.streams[0] ?? new MediaStream([trackEv.track]);
              remoteStreamRef.current = incoming;
              setHasRemoteStream(true);
              if (videoRef.current) {
                videoRef.current.srcObject = incoming;
                void videoRef.current.play().catch(() => setNeedsTapToPlay(true));
              }
            };

            pc.onicecandidate = (iceEv) => {
              if (iceEv.candidate) {
                sendLiveWsRef.current({
                  type: 'live:signal',
                  channelId,
                  toCode: ev.fromCode,
                  kind: 'ice',
                  candidate: iceEv.candidate.toJSON(),
                });
              }
            };

            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'connected') {
                setPhase('live');
              } else if (pc.connectionState === 'failed') {
                setErrorText('Connexion vidéo interrompue. Essayez de quitter et rejoindre.');
              }
            };

            void pc
              .setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: ev.sdp }))
              .then(() => flushPendingIce(ev.fromCode!, pc))
              .then(() => pc.createAnswer())
              .then((answer) => pc.setLocalDescription(answer).then(() => answer))
              .then((answer) => {
                sendLiveWsRef.current({
                  type: 'live:signal',
                  channelId,
                  toCode: ev.fromCode,
                  kind: 'answer',
                  sdp: answer.sdp,
                });
              })
              .catch(() => {
                setErrorText('Impossible de démarrer la lecture du direct.');
              });
          } else if (ev.kind === 'ice' && ev.candidate) {
            const pc = viewerPeerRef.current;
            if (pc && pc.remoteDescription) {
              void pc.addIceCandidate(new RTCIceCandidate(ev.candidate)).catch(() => {});
            } else {
              const key = ev.fromCode;
              const q = pendingIceByPeerRef.current.get(key) ?? [];
              q.push(ev.candidate);
              pendingIceByPeerRef.current.set(key, q.slice(-30));
            }
          }
        }
      } else if (ev.type === 'live:chat' && ev.message) {
        const incoming = ev.message;
        setMessages((prev) =>
          prev.some((m) => m.id === incoming.id) ? prev : [...prev.slice(-59), incoming]
        );
      } else if (ev.type === 'live:reaction' && ev.emoji) {
        spawnReaction(ev.emoji);
      }
    });

    return unsubscribe;
  }, [
    channelId,
    mode,
    subscribeLiveEvents,
    createHostPeerForViewer,
    flushPendingIce,
    closeAllPeers,
    spawnReaction,
  ]);

  // Viewer joins automatically once WS is ready
  useEffect(() => {
    if (mode !== 'viewer') return;
    if (!wsConnected) {
      setErrorText('Connexion en cours au direct…');
      return;
    }
    setErrorText('');
    const sent = sendLiveWsRef.current({
      type: 'live:join',
      channelId,
      viewerName: myName || myCode,
    });
    if (!sent) {
      setErrorText('Connexion temps réel indisponible. Réessayez dans un instant.');
      setPhase('error');
    }
  }, [mode, channelId, myCode, myName, wsConnected]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (mode === 'host' && isBroadcastingRef.current) {
        sendLiveWsRef.current({ type: 'live:stop', channelId });
      } else if (mode === 'viewer') {
        sendLiveWsRef.current({ type: 'live:leave', channelId });
      }
      isBroadcastingRef.current = false;
      closeAllPeers();
      stopLocalMedia();
    };
  }, [mode, channelId, closeAllPeers, stopLocalMedia]);

  const handleStartLive = () => {
    if (!wsConnected) {
      onNoticeRef.current?.('Connexion temps réel indisponible. Patientez quelques secondes.');
      return;
    }
    if (!localStreamRef.current) {
      setErrorText('Caméra non disponible.');
      return;
    }
    setPhase('connecting');
    setErrorText('');
    const ok = sendLiveWs({
      type: 'live:start',
      channelId,
      channelName,
      hostName: myName || myCode,
      title: titleInput.trim() || `Direct — ${channelName}`,
    });
    if (!ok) {
      setErrorText('Impossible de démarrer le direct pour le moment.');
      setPhase('setup');
    }
  };

  const handleClose = () => {
    if (mode === 'host' && isBroadcastingRef.current) {
      if (!hasReportedEndedRef.current) {
        hasReportedEndedRef.current = true;
        const endedAt = Date.now();
        const startedAt = liveStartedAtRef.current || endedAt;
        const durationSec = Math.max(1, Math.round((endedAt - startedAt) / 1000));
        onHostLiveEndedRef.current?.({
          channelId,
          channelName,
          title: liveTitleRef.current || titleInput.trim() || `Direct — ${channelName}`,
          startedAt,
          endedAt,
          durationSec,
          peakViewers: peakViewersRef.current,
        });
      }
      sendLiveWs({ type: 'live:stop', channelId });
      isBroadcastingRef.current = false;
    } else if (mode === 'viewer') {
      sendLiveWs({ type: 'live:leave', channelId });
    }
    closeAllPeers();
    stopLocalMedia();
    onClose();
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !next;
    }
    setMicMuted(next);
  };

  const toggleCam = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !camOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !next;
    }
    setCamOff(next);
  };

  const flipCamera = async () => {
    if (mode !== 'host') return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    const nextStream = await ensureHostCamera(nextFacing);
    if (!nextStream) return;
    const newVideoTrack = nextStream.getVideoTracks()[0];
    const oldStream = localStreamRef.current;
    if (!newVideoTrack || !oldStream) {
      nextStream.getTracks().forEach((t) => t.stop());
      return;
    }
    // Preserve mic mute state
    newVideoTrack.enabled = !camOff;
    nextStream.getAudioTracks().forEach((t) => t.stop());

    for (const oldTrack of oldStream.getVideoTracks()) {
      oldStream.removeTrack(oldTrack);
      oldTrack.stop();
    }
    oldStream.addTrack(newVideoTrack);

    for (const pc of hostPeersRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newVideoTrack).catch(() => {});
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = oldStream;
    }
    setFacingMode(nextFacing);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    if (
      sendLiveWs({
        type: 'live:chat',
        channelId,
        text: trimmed.slice(0, 300),
        senderName: myName || myCode,
      })
    ) {
      setChatInput('');
    }
  };

  const handleSendReaction = (emoji: string) => {
    spawnReaction(emoji);
    sendLiveWs({ type: 'live:reaction', channelId, emoji });
  };

  const handleManualPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    void el
      .play()
      .then(() => setNeedsTapToPlay(false))
      .catch(() => {
        el.muted = true;
        void el.play().catch(() => {});
      });
  };

  const viewerCount = activeLive?.viewerCount ?? 0;
  const maxViewers = activeLive?.maxViewers ?? MAX_VIEWERS_DEFAULT;

  return (
    <div className="w-full max-w-full overflow-hidden rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-slate-950 text-white shadow-sm">
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold tracking-wide whitespace-nowrap ${
              phase === 'live' ? 'text-rose-400' : 'text-slate-300'
            }`}
          >
            {phase === 'live' && (
              <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500 animate-pulse" />
            )}
            <Radio className="h-3.5 w-3.5 shrink-0" />
            <span>
              {phase === 'live'
                ? 'EN DIRECT'
                : phase === 'ended'
                  ? 'TERMINÉ'
                  : mode === 'host'
                    ? 'DIRECT'
                    : 'CONNEXION…'}
            </span>
          </span>
          {phase === 'live' && activeLive?.startedAt && (
            <>
              <span className="text-white/30" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[11px] sm:text-xs tabular-nums text-white/80">
                {formatElapsed(activeLive.startedAt, nowMs)}
              </span>
            </>
          )}
          <span className="text-white/30" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs tabular-nums text-white/85 whitespace-nowrap">
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>
              {viewerCount}/{maxViewers}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-600 transition-colors whitespace-nowrap"
        >
          <X className="h-3.5 w-3.5" />
          <span>{mode === 'host' && phase === 'live' ? 'Terminer' : 'Quitter'}</span>
        </button>
      </div>

      {/* Video stage */}
      <div className="relative aspect-[4/3] sm:aspect-video max-h-[55dvh] w-full bg-black overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={mode === 'host'}
          className={`h-full w-full object-cover ${
            mode === 'host' && facingMode === 'user' ? '-scale-x-100' : ''
          }`}
        />

        {/* Floating reactions */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {reactions.map((r) => (
            <span
              key={r.id}
              style={{ left: `${r.leftPct}%` }}
              className="absolute bottom-6 text-2xl animate-bounce motion-reduce:animate-none drop-shadow"
            >
              {r.emoji}
            </span>
          ))}
        </div>

        {/* Viewer waiting / connecting overlay */}
        {mode === 'viewer' && phase === 'live' && !hasRemoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 px-4 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-rose-400" />
            <p className="text-xs text-white/85">Réception du flux vidéo…</p>
          </div>
        )}

        {/* Autoplay fallback button for viewers */}
        {mode === 'viewer' && needsTapToPlay && hasRemoteStream && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55">
            <button
              type="button"
              onClick={handleManualPlay}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-500"
            >
              <Volume2 className="h-4 w-4" />
              <span>Activer le son et la vidéo</span>
            </button>
          </div>
        )}

        {/* Host camera loading */}
        {mode === 'host' && startingCamera && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/85">
            <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
            <p className="text-xs text-white/80">Ouverture de la caméra…</p>
          </div>
        )}

        {/* Camera off overlay */}
        {mode === 'host' && camOff && phase !== 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900">
            <CameraOff className="h-8 w-8 text-slate-400" />
            <p className="text-xs text-slate-300">Caméra coupée</p>
          </div>
        )}

        {/* Ended / Error overlays */}
        {(phase === 'ended' || phase === 'error') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-5 text-center">
            <p className="text-sm font-semibold text-white">
              {phase === 'ended' ? 'Le direct est terminé.' : errorText || 'Direct indisponible.'}
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/25"
            >
              Fermer
            </button>
          </div>
        )}

        {/* Bottom gradient title + host controls */}
        {phase !== 'ended' && phase !== 'error' && (
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3.5 pb-3 pt-10">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {activeLive?.title || titleInput || channelName}
              </p>
              <p className="truncate text-[11px] text-white/75">
                {activeLive?.hostName || myName} · {channelName}
              </p>
            </div>

            {mode === 'host' && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={micMuted ? 'Activer le micro' : 'Couper le micro'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    micMuted ? 'bg-rose-600 text-white' : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={toggleCam}
                  aria-label={camOff ? 'Activer la caméra' : 'Couper la caméra'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    camOff ? 'bg-rose-600 text-white' : 'bg-white/20 text-white hover:bg-white/30'
                  }`}
                >
                  {camOff ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void flipCamera()}
                  aria-label="Changer de caméra"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Host setup bar */}
      {mode === 'host' && (phase === 'setup' || phase === 'connecting') && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 border-t border-white/10 p-3">
          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            maxLength={120}
            placeholder="Titre de votre direct…"
            className="w-full min-w-0 flex-1 min-h-[40px] rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs text-white placeholder:text-white/50 focus:border-teal-400 focus:outline-none"
          />
          <button
            type="button"
            disabled={phase === 'connecting' || startingCamera || !wsConnected}
            onClick={handleStartLive}
            className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 whitespace-nowrap"
          >
            {phase === 'connecting' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Radio className="h-4 w-4" />
            )}
            <span>Lancer le direct</span>
          </button>
        </div>
      )}

      {/* Live chat & reactions */}
      {phase === 'live' && (
        <div className="border-t border-white/10 bg-slate-900/90 p-3 space-y-2.5">
          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
            {messages.length === 0 ? (
              <p className="py-2 text-center text-[11px] text-white/45">
                Envoyez un message ou une réaction pour animer le direct.
              </p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="text-xs leading-snug text-white/90 break-words">
                  <span className="font-semibold text-teal-300">{m.senderName} : </span>
                  <span>{m.text}</span>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {LIVE_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleSendReaction(emoji)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm hover:bg-white/20 transition-colors"
                aria-label={`Réagir avec ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>

          <form onSubmit={handleSendChat} className="flex w-full items-center gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={300}
              placeholder="Écrire dans le chat du direct…"
              className="w-full min-w-0 flex-1 min-h-[38px] rounded-xl border border-white/15 bg-white/10 px-3 text-xs text-white placeholder:text-white/50 focus:border-teal-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim()}
              aria-label="Envoyer"
              className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white hover:bg-teal-500 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
