import React, { useEffect, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import type { CallMediaKind } from '../types/messaging';
import { useI18n } from '../utils/i18n';
import { VerifiedBadge } from './VerifiedBadge';

export interface ActiveCallSession {
  callId: string;
  peerCode: string;
  peerName: string;
  peerPremium?: boolean;
  mediaKind: CallMediaKind;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected' | 'ended';
  errorMessage?: string;
}

interface CallModalProps {
  call: ActiveCallSession;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micMuted: boolean;
  cameraOff: boolean;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onHangup: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export const CallModal: React.FC<CallModalProps> = ({
  call,
  localStream,
  remoteStream,
  micMuted,
  cameraOff,
  onAcceptIncoming,
  onRejectIncoming,
  onHangup,
  onToggleMic,
  onToggleCamera,
}) => {
  const { t } = useI18n();
  const [elapsedSec, setElapsedSec] = useState(0);
  const [ringElapsedSec, setRingElapsedSec] = useState(0);

  useEffect(() => {
    if (call.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [call.status, call.callId]);

  useEffect(() => {
    if (call.status !== 'ringing') {
      setRingElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setRingElapsedSec(Math.min(60, Math.floor((Date.now() - start) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [call.status, call.callId]);

  const attachLocalVideo = (el: HTMLVideoElement | null) => {
    if (el && localStream && el.srcObject !== localStream) {
      el.srcObject = localStream;
    }
  };

  const attachRemoteMedia = (el: HTMLVideoElement | HTMLAudioElement | null) => {
    if (el && remoteStream && el.srcObject !== remoteStream) {
      el.srcObject = remoteStream;
    }
  };

  const initials =
    call.peerName
      .split(' ')
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'ON';

  const statusText = (() => {
    if (call.errorMessage) return call.errorMessage;
    if (call.status === 'ringing') {
      if (call.direction === 'incoming') {
        return call.mediaKind === 'video'
          ? t('callmodal.incoming_video')
          : t('callmodal.incoming_audio');
      }
      return `${t('callmodal.ringing')} (${formatDuration(ringElapsedSec)} / 01:00)`;
    }
    if (call.status === 'connecting') return t('callmodal.connecting');
    if (call.status === 'connected') return formatDuration(elapsedSec);
    return t('callmodal.ended');
  })();

  const isEndedNoAnswer =
    call.status === 'ended' && Boolean(call.errorMessage);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-0 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Appel ${call.mediaKind} avec ${call.peerName}`}
        className="relative flex h-full w-full sm:h-[82dvh] sm:max-w-2xl flex-col justify-between overflow-hidden sm:rounded-3xl border-0 sm:border border-slate-800 bg-slate-900 text-white shadow-2xl"
      >
        {/* Remote video / audio canvas */}
        {call.mediaKind === 'video' && remoteStream ? (
          <video
            ref={attachRemoteMedia}
            autoPlay
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          remoteStream && (
            <audio ref={attachRemoteMedia} autoPlay className="hidden" />
          )
        )}

        {/* Scrim overlay for contrast */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/20 to-slate-950/85" />

        {/* Top Bar: Peer Identity & Status */}
        <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-6 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate font-display text-lg font-bold text-white">
                {call.peerName}
              </h2>
              {call.peerPremium && <VerifiedBadge size="sm" />}
            </div>
            <p
              className={`mt-0.5 text-xs tabular-nums ${
                isEndedNoAnswer ? 'font-semibold text-rose-300' : 'text-slate-300'
              }`}
            >
              {call.mediaKind === 'video'
                ? t('callmodal.video_call')
                : t('callmodal.audio_call')}{' '}
              · {statusText}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-300 shrink-0">
            {call.peerCode}
          </span>
        </div>

        {/* Center Avatar when audio or waiting for remote video */}
        {(!remoteStream || call.mediaKind === 'audio' || isEndedNoAnswer) && (
          <div className="relative z-10 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <div
              className={`flex h-28 w-28 items-center justify-center rounded-full font-display text-3xl font-bold text-white shadow-lg ${
                isEndedNoAnswer
                  ? 'bg-rose-700/80 ring-4 ring-rose-500/40'
                  : 'bg-teal-700/80 ring-4 ring-teal-500/30'
              }`}
            >
              {initials}
            </div>
            <p
              className={`text-sm font-medium ${
                isEndedNoAnswer ? 'text-rose-200 font-semibold' : 'text-slate-200'
              }`}
            >
              {statusText}
            </p>
          </div>
        )}

        {/* Local Picture-in-Picture video preview */}
        {call.mediaKind === 'video' && localStream && !cameraOff && (
          <div className="absolute right-4 bottom-28 z-20 h-36 w-24 sm:h-44 sm:w-32 overflow-hidden rounded-2xl border border-white/25 bg-slate-950 shadow-xl">
            <video
              ref={attachLocalVideo}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          </div>
        )}

        {/* Bottom Controls */}
        <div className="relative z-10 px-6 pb-8 pt-4 pb-safe">
          {call.status === 'ended' ? (
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={onHangup}
                aria-label={t('common.close')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-slate-800 hover:bg-slate-700 border border-white/15 px-6 text-sm font-semibold text-white shadow-lg transition-colors"
              >
                <PhoneOff className="h-4 w-4 text-rose-400" />
                <span>{t('common.close')}</span>
              </button>
            </div>
          ) : call.direction === 'incoming' && call.status === 'ringing' ? (
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={onRejectIncoming}
                aria-label="Refuser l’appel"
                className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-700 transition-colors"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={onAcceptIncoming}
                aria-label="Répondre à l’appel"
                className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 transition-colors"
              >
                {call.mediaKind === 'video' ? (
                  <Video className="h-6 w-6" />
                ) : (
                  <Phone className="h-6 w-6" />
                )}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={micMuted ? 'Réactiver le micro' : 'Couper le micro'}
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors ${
                  micMuted
                    ? 'border-white/30 bg-white text-slate-900'
                    : 'border-white/20 bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {micMuted ? (
                  <MicOff className="h-5 w-5" />
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>

              {call.mediaKind === 'video' && (
                <button
                  type="button"
                  onClick={onToggleCamera}
                  aria-label={cameraOff ? 'Activer la caméra' : 'Couper la caméra'}
                  className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors ${
                    cameraOff
                      ? 'border-white/30 bg-white text-slate-900'
                      : 'border-white/20 bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {cameraOff ? (
                    <VideoOff className="h-5 w-5" />
                  ) : (
                    <Video className="h-5 w-5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onHangup}
                aria-label={t('callmodal.hangup')}
                className="flex h-14 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-700 transition-colors"
              >
                <PhoneOff className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
