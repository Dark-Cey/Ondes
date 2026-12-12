import React, { useEffect, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import type { CallMediaKind, GroupMember } from '../types/messaging';
import { VerifiedBadge } from './VerifiedBadge';

export interface ActiveGroupCallSession {
  callId: string;
  groupCode: string;
  groupName: string;
  hostCode: string;
  hostName: string;
  hostPremium?: boolean;
  mediaKind: CallMediaKind;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected';
  participants: GroupMember[];
}

interface GroupCallModalProps {
  call: ActiveGroupCallSession;
  myCode: string;
  myName: string;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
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

export const GroupCallModal: React.FC<GroupCallModalProps> = ({
  call,
  myCode,
  myName,
  localStream,
  remoteStreams,
  micMuted,
  cameraOff,
  onAcceptIncoming,
  onRejectIncoming,
  onHangup,
  onToggleMic,
  onToggleCamera,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);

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
  }, [call.callId, call.status]);

  const remoteParticipants = call.participants.filter(
    (p) => p.code.toUpperCase() !== myCode.toUpperCase()
  );

  const statusText =
    call.status === 'ringing'
      ? call.direction === 'incoming'
        ? call.mediaKind === 'video'
          ? `Appel vidéo de groupe de ${call.hostName}…`
          : `Appel vocal de groupe de ${call.hostName}…`
        : 'Invitation des membres…'
      : call.status === 'connecting'
      ? 'Connexion au groupe…'
      : formatDuration(elapsedSec);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-0 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Appel de groupe ${call.groupName}`}
        className="relative flex h-full w-full sm:h-[86dvh] sm:max-w-3xl flex-col justify-between overflow-hidden sm:rounded-3xl border-0 sm:border border-slate-800 bg-slate-900 text-white shadow-2xl"
      >
        {/* Header */}
        <div className="relative z-10 flex items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700/80 text-white">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-display text-base font-bold text-white">
                  {call.groupName}
                </h2>
                {call.hostPremium && <VerifiedBadge size="xs" />}
              </div>
              <p className="text-xs text-slate-300 tabular-nums">
                {call.mediaKind === 'video' ? 'Appel vidéo groupé' : 'Appel vocal groupé'} ·{' '}
                {statusText}
              </p>
            </div>
          </div>
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 shrink-0">
            {call.participants.length} connecté
            {call.participants.length > 1 ? 's' : ''}
          </span>
        </div>

        {/* Participant Grid */}
        <div className="relative flex-1 overflow-y-auto p-4 sm:p-6">
          {call.direction === 'incoming' && call.status === 'ringing' ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-teal-700/80 ring-4 ring-teal-500/30">
                <Users className="h-10 w-10 text-white" />
              </div>
              <div>
                <p className="font-display text-lg font-bold text-white">
                  {call.groupName}
                </p>
                <p className="mt-1 text-xs text-slate-300">{statusText}</p>
              </div>
            </div>
          ) : (
            <div
              className={`grid gap-3 h-full ${
                remoteParticipants.length <= 1
                  ? 'grid-cols-1'
                  : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {remoteParticipants.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-950/60 p-6 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-slate-300">
                    <Users className="h-7 w-7" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-200">
                    En attente des autres membres du groupe…
                  </p>
                </div>
              ) : (
                remoteParticipants.map((participant) => {
                  const stream = remoteStreams[participant.code.toUpperCase()];
                  const hasVideo = Boolean(
                    call.mediaKind === 'video' &&
                      stream &&
                      stream.getVideoTracks().length > 0
                  );
                  const initials =
                    participant.name
                      .split(' ')
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase() || 'ON';

                  return (
                    <div
                      key={participant.code}
                      className="relative flex min-h-[180px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-950"
                    >
                      {hasVideo && stream ? (
                        <video
                          ref={(el) => {
                            if (el && el.srcObject !== stream) {
                              el.srcObject = stream;
                            }
                          }}
                          autoPlay
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <>
                          {stream && (
                            <audio
                              ref={(el) => {
                                if (el && el.srcObject !== stream) {
                                  el.srcObject = stream;
                                }
                              }}
                              autoPlay
                              className="hidden"
                            />
                          )}
                          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-teal-700/80 font-display text-xl font-bold text-white">
                            {initials}
                          </div>
                        </>
                      )}

                      <div className="absolute bottom-2.5 left-3 flex items-center gap-1.5 rounded-lg bg-slate-950/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                        <span>{participant.name}</span>
                        {participant.isPremium && <VerifiedBadge size="xs" />}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Local PiP video */}
          {call.mediaKind === 'video' && localStream && !cameraOff && (
            <div className="absolute right-5 bottom-5 z-20 h-32 w-24 overflow-hidden rounded-2xl border border-white/25 bg-slate-950 shadow-xl">
              <video
                ref={(el) => {
                  if (el && el.srcObject !== localStream) {
                    el.srcObject = localStream;
                  }
                }}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-1 left-1.5 text-[10px] font-medium text-white/90">
                {myName}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="relative z-10 border-t border-slate-800/80 px-6 py-5 pb-safe">
          {call.direction === 'incoming' && call.status === 'ringing' ? (
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={onRejectIncoming}
                aria-label="Refuser l’appel de groupe"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-700"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={onAcceptIncoming}
                aria-label="Rejoindre l’appel de groupe"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700"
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
                  aria-label={
                    cameraOff ? 'Activer la caméra' : 'Couper la caméra'
                  }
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
                aria-label="Quitter l’appel de groupe"
                className="flex h-14 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-700"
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
