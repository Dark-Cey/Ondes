import React, { useEffect, useRef, useState } from 'react';
import { Download, FileAudio, Loader2, Pause, Play } from 'lucide-react';
import type { VoiceEffect } from '../types/messaging';
import { decodeAudioBlobToWav, extractWaveformBars } from '../utils/audioCodec';
import { dataUrlToBlob, inferAudioMime } from '../utils/fileHelpers';

interface AudioMessagePlayerProps {
  dataUrl: string;
  fileName?: string;
  mimeType?: string;
  voiceEffect?: VoiceEffect;
  variant?: 'outgoing' | 'incoming' | 'dark' | 'light';
  autoPlay?: boolean;
  showHeader?: boolean;
}

const EFFECT_LABELS: Record<VoiceEffect, string> = {
  normal: '',
  deep: 'Voix Grave',
  high: 'Voix Aiguë',
  radio: 'Talkie Radio',
  echo: 'Écho',
};

const SPEED_OPTIONS = [1, 1.5, 2] as const;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

export const AudioMessagePlayer: React.FC<AudioMessagePlayerProps> = ({
  dataUrl,
  fileName = 'memo-vocal.wav',
  mimeType,
  voiceEffect,
  variant = 'incoming',
  autoPlay = false,
  showHeader = true,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sourceBlobRef = useRef<Blob | null>(null);
  const createdUrlsRef = useRef<string[]>([]);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const webAudioTimerRef = useRef<number | null>(null);

  const [playableUrl, setPlayableUrl] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [waveform, setWaveform] = useState<number[]>(() =>
    Array.from({ length: 28 }, (_, i) => 0.28 + ((i * 7) % 5) * 0.14)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [playError, setPlayError] = useState(false);

  const playbackSpeed = SPEED_OPTIONS[speedIndex];

  const stopWebAudio = () => {
    if (webAudioTimerRef.current !== null) {
      window.clearInterval(webAudioTimerRef.current);
      webAudioTimerRef.current = null;
    }
    if (webAudioSourceRef.current) {
      try {
        webAudioSourceRef.current.stop();
        webAudioSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      webAudioSourceRef.current = null;
    }
    if (webAudioCtxRef.current) {
      webAudioCtxRef.current.close().catch(() => undefined);
      webAudioCtxRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    setPlayError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    stopWebAudio();

    if (!dataUrl) {
      sourceBlobRef.current = null;
      setPlayableUrl('');
      setDownloadUrl('');
      return;
    }

    const inferredMime = inferAudioMime(fileName, mimeType);

    try {
      const blob = dataUrlToBlob(dataUrl, inferredMime);
      sourceBlobRef.current = blob;
      const url = URL.createObjectURL(blob);
      createdUrlsRef.current.push(url);
      setPlayableUrl(url);
      setDownloadUrl(url);

      extractWaveformBars(blob, 28).then((bars) => {
        if (!cancelled) setWaveform(bars);
      });
    } catch {
      sourceBlobRef.current = null;
      setPlayableUrl(dataUrl);
      setDownloadUrl(dataUrl);
    }

    return () => {
      cancelled = true;
      stopWebAudio();
      for (const u of createdUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      createdUrlsRef.current = [];
    };
  }, [dataUrl, fileName, mimeType]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, playableUrl]);

  const tryTranscodeToWav = async (): Promise<string | null> => {
    const blob = sourceBlobRef.current;
    if (!blob) return null;
    setIsConverting(true);
    try {
      const wavBlob = await decodeAudioBlobToWav(blob);
      const wavUrl = URL.createObjectURL(wavBlob);
      createdUrlsRef.current.push(wavUrl);
      sourceBlobRef.current = wavBlob;
      setPlayableUrl(wavUrl);
      setPlayError(false);
      return wavUrl;
    } catch {
      return null;
    } finally {
      setIsConverting(false);
    }
  };

  const playViaWebAudioFallback = async (): Promise<boolean> => {
    const blob = sourceBlobRef.current;
    const Ctor = getAudioContextCtor();
    if (!blob || !Ctor) return false;

    try {
      stopWebAudio();
      const ctx = new Ctor();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const arr = await blob.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arr);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = playbackSpeed;
      src.connect(ctx.destination);

      const startedAt = ctx.currentTime;
      setDuration(buffer.duration);
      setCurrentTime(0);
      setIsPlaying(true);
      setPlayError(false);

      webAudioCtxRef.current = ctx;
      webAudioSourceRef.current = src;

      webAudioTimerRef.current = window.setInterval(() => {
        const elapsed = (ctx.currentTime - startedAt) * playbackSpeed;
        setCurrentTime(Math.min(buffer.duration, elapsed));
      }, 150);

      src.onended = () => {
        stopWebAudio();
        setIsPlaying(false);
        setCurrentTime(0);
      };

      src.start(0);
      return true;
    } catch {
      stopWebAudio();
      return false;
    }
  };

  useEffect(() => {
    if (!autoPlay || !playableUrl || !audioRef.current) return;
    audioRef.current.play().catch(() => {
      // Autoplay might be blocked until user taps Play
    });
  }, [autoPlay, playableUrl]);

  const handleTogglePlay = async () => {
    if (isConverting) return;

    if (webAudioSourceRef.current) {
      stopWebAudio();
      setIsPlaying(false);
      return;
    }

    const el = audioRef.current;
    if (!el) return;

    if (!el.paused) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    el.playbackRate = playbackSpeed;

    try {
      setPlayError(false);
      await el.play();
      setIsPlaying(true);
    } catch {
      const wavUrl = await tryTranscodeToWav();
      if (wavUrl && audioRef.current) {
        audioRef.current.src = wavUrl;
        audioRef.current.playbackRate = playbackSpeed;
        audioRef.current.load();
        try {
          await audioRef.current.play();
          setIsPlaying(true);
          return;
        } catch {
          // Continue to Web Audio fallback
        }
      }
      const ok = await playViaWebAudioFallback();
      if (!ok) {
        setPlayError(true);
        setIsPlaying(false);
      }
    }
  };

  const handleNativeError = async () => {
    if (isConverting || !sourceBlobRef.current) {
      setPlayError(true);
      return;
    }
    if (sourceBlobRef.current.type === 'audio/wav') {
      setPlayError(true);
      return;
    }
    const wavUrl = await tryTranscodeToWav();
    if (!wavUrl) {
      setPlayError(true);
    }
  };

  const handleBarSeek = (barIdx: number) => {
    if (!audioRef.current || !Number.isFinite(audioRef.current.duration)) return;
    const ratio = (barIdx + 0.5) / waveform.length;
    const target = ratio * audioRef.current.duration;
    audioRef.current.currentTime = target;
    setCurrentTime(target);
  };

  const isOutgoing = variant === 'outgoing' || variant === 'dark';
  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const effectLabel = voiceEffect ? EFFECT_LABELS[voiceEffect] : '';

  return (
    <div
      className={`rounded-xl p-2.5 space-y-2 ${
        variant === 'outgoing'
          ? 'bg-teal-900/45 text-white'
          : variant === 'dark'
          ? 'bg-black/30 text-white'
          : 'bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100'
      }`}
    >
      {showHeader && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <FileAudio className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{fileName}</span>
            {effectLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="opacity-80">{effectLabel}</span>
              </>
            )}
          </span>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download={fileName}
              className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 hover:underline ${
                isOutgoing
                  ? 'text-teal-100'
                  : 'text-teal-700 dark:text-teal-400'
              }`}
            >
              <Download className="h-3 w-3" />
              <span>Enregistrer</span>
            </a>
          )}
        </div>
      )}

      {playableUrl && (
        <audio
          ref={audioRef}
          src={playableUrl}
          preload="auto"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onError={handleNativeError}
          className="hidden"
        />
      )}

      <div className="flex items-center gap-2.5 min-w-[220px]">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={!playableUrl || isConverting}
          aria-label={isPlaying ? 'Mettre en pause' : 'Lire le message audio'}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
            isOutgoing
              ? 'bg-white text-teal-800 hover:bg-teal-50'
              : 'bg-teal-700 text-white hover:bg-teal-800'
          } disabled:opacity-50`}
        >
          {isConverting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 ml-0.5" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div
            className="flex h-7 items-center gap-[3px]"
            role="group"
            aria-label="Progression audio"
          >
            {waveform.map((amp, idx) => {
              const barRatio = (idx + 1) / waveform.length;
              const active = barRatio <= progressRatio && progressRatio > 0;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleBarSeek(idx)}
                  aria-label={`Aller à ${Math.round(barRatio * 100)}%`}
                  className="flex h-full flex-1 items-center justify-center focus:outline-none"
                >
                  <span
                    style={{ height: `${Math.round(amp * 100)}%` }}
                    className={`w-full rounded-full transition-colors ${
                      active
                        ? isOutgoing
                          ? 'bg-white'
                          : 'bg-teal-700 dark:bg-teal-400'
                        : isOutgoing
                        ? 'bg-white/35 hover:bg-white/55'
                        : 'bg-slate-300 dark:bg-slate-700 hover:bg-slate-400'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <div
            className={`flex items-center justify-between text-[11px] tabular-nums ${
              isOutgoing ? 'text-teal-100/85' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span>{formatTime(currentTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : 'Audio'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            setSpeedIndex((i) => (i + 1) % SPEED_OPTIONS.length)
          }
          title="Changer la vitesse de lecture"
          className={`min-h-[30px] min-w-[36px] rounded-lg px-1.5 text-[11px] font-mono font-semibold tabular-nums transition-colors shrink-0 ${
            isOutgoing
              ? 'bg-white/15 text-white hover:bg-white/25'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {playbackSpeed}×
        </button>
      </div>

      {playError && (
        <p className="text-[11px] opacity-90">
          Lecture impossible dans ce navigateur. Touchez « Enregistrer » pour l’ouvrir sur votre appareil.
        </p>
      )}
    </div>
  );
};
