import type {
  MessageCapsulePayload,
  P2PSignalPayload,
  StatusCapsulePayload,
} from '../types/messaging';
import { encodeP2PSignal } from './capsule';

export interface PeerSession {
  peerCode: string;
  peerName: string;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  state: RTCPeerConnectionState;
}

interface P2PChunkFrame {
  __ondesChunk: true;
  transferId: string;
  index: number;
  total: number;
  data: string;
}

const CHUNK_SIZE = 16000;

export const DEFAULT_ONLINE_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
];

export async function fetchOnlineIceServers(
  code: string,
  headers: Record<string, string>
): Promise<{ iceServers: RTCIceServer[]; turnConfigured: boolean }> {
  try {
    const resp = await fetch(
      `/api/rtc/ice-servers?code=${encodeURIComponent(code)}`,
      { headers }
    );
    if (!resp.ok) {
      return { iceServers: DEFAULT_ONLINE_ICE_SERVERS, turnConfigured: false };
    }
    const data = (await resp.json()) as {
      iceServers?: RTCIceServer[];
      turnConfigured?: boolean;
    };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return {
        iceServers: data.iceServers,
        turnConfigured: Boolean(data.turnConfigured),
      };
    }
  } catch {
    // fallback to Google STUN servers
  }
  return { iceServers: DEFAULT_ONLINE_ICE_SERVERS, turnConfigured: false };
}

export function sendP2PPayload(
  channel: RTCDataChannel,
  payload: MessageCapsulePayload | StatusCapsulePayload
): void {
  const serialized = JSON.stringify(payload);
  if (serialized.length <= CHUNK_SIZE) {
    channel.send(serialized);
    return;
  }

  const transferId = crypto.randomUUID();
  const total = Math.ceil(serialized.length / CHUNK_SIZE);
  for (let i = 0; i < total; i++) {
    const frame: P2PChunkFrame = {
      __ondesChunk: true,
      transferId,
      index: i,
      total,
      data: serialized.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    };
    channel.send(JSON.stringify(frame));
  }
}

function attachChannelReceiver(
  channel: RTCDataChannel,
  onMessage: (payload: MessageCapsulePayload) => void,
  onStatus?: (payload: StatusCapsulePayload) => void
) {
  const buffers = new Map<string, { total: number; parts: string[]; received: number }>();

  const handleParsed = (parsed: unknown) => {
    if (!parsed || typeof parsed !== 'object') return;
    const obj = parsed as Record<string, unknown>;
    if (obj.__ondesChunk === true) {
      const frame = parsed as P2PChunkFrame;
      let entry = buffers.get(frame.transferId);
      if (!entry) {
        entry = {
          total: frame.total,
          parts: new Array<string>(frame.total),
          received: 0,
        };
        buffers.set(frame.transferId, entry);
      }
      if (entry.parts[frame.index] === undefined) {
        entry.parts[frame.index] = frame.data;
        entry.received += 1;
      }
      if (entry.received >= entry.total) {
        buffers.delete(frame.transferId);
        try {
          const full = JSON.parse(entry.parts.join(''));
          handleParsed(full);
        } catch {
          // ignore malformed reassembly
        }
      }
      return;
    }

    if (obj.kind === 'msg') {
      onMessage(parsed as MessageCapsulePayload);
    } else if (obj.kind === 'status' && onStatus) {
      onStatus(parsed as StatusCapsulePayload);
    }
  };

  channel.onmessage = (ev) => {
    try {
      const parsed = JSON.parse(ev.data);
      handleParsed(parsed);
    } catch {
      // ignore malformed frames
    }
  };
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    }, timeoutMs);

    const check = () => {
      if (pc.iceGatheringState === 'complete') {
        window.clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', check);
  });
}

export async function createP2POffer(
  myCode: string,
  myName: string,
  onMessage: (payload: MessageCapsulePayload) => void,
  onStateChange: (state: RTCPeerConnectionState) => void,
  onStatus?: (payload: StatusCapsulePayload) => void
): Promise<{ pc: RTCPeerConnection; channel: RTCDataChannel; offerCapsule: string }> {
  // iceServers vide pour fonctionner sur réseau local / point d'accès sans internet
  const pc = new RTCPeerConnection({ iceServers: [] });
  const channel = pc.createDataChannel('ondes-chat', { ordered: true });

  attachChannelReceiver(channel, onMessage, onStatus);

  pc.onconnectionstatechange = () => {
    onStateChange(pc.connectionState);
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceGathering(pc);

  const localDesc = pc.localDescription;
  if (!localDesc) {
    throw new Error("Impossible de générer l'offre P2P locale.");
  }

  const signal: P2PSignalPayload = {
    v: 1,
    kind: 'offer',
    senderCode: myCode,
    senderName: myName,
    sdp: localDesc.sdp,
  };

  return {
    pc,
    channel,
    offerCapsule: encodeP2PSignal(signal),
  };
}

export async function acceptP2POffer(
  offerSignal: P2PSignalPayload,
  myCode: string,
  myName: string,
  onMessage: (payload: MessageCapsulePayload) => void,
  onChannelReady: (channel: RTCDataChannel) => void,
  onStateChange: (state: RTCPeerConnectionState) => void,
  onStatus?: (payload: StatusCapsulePayload) => void
): Promise<{ pc: RTCPeerConnection; answerCapsule: string }> {
  const pc = new RTCPeerConnection({ iceServers: [] });

  pc.ondatachannel = (ev) => {
    const ch = ev.channel;
    attachChannelReceiver(ch, onMessage, onStatus);
    ch.onopen = () => onChannelReady(ch);
  };

  pc.onconnectionstatechange = () => {
    onStateChange(pc.connectionState);
  };

  await pc.setRemoteDescription({ type: 'offer', sdp: offerSignal.sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitForIceGathering(pc);

  const localDesc = pc.localDescription;
  if (!localDesc) {
    throw new Error("Impossible de générer la réponse P2P locale.");
  }

  const signal: P2PSignalPayload = {
    v: 1,
    kind: 'answer',
    senderCode: myCode,
    senderName: myName,
    sdp: localDesc.sdp,
  };

  return {
    pc,
    answerCapsule: encodeP2PSignal(signal),
  };
}

export async function finalizeP2PAnswer(
  pc: RTCPeerConnection,
  answerSignal: P2PSignalPayload
): Promise<void> {
  await pc.setRemoteDescription({ type: 'answer', sdp: answerSignal.sdp });
}
