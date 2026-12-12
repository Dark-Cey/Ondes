import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';
import {
  blobToDataUrl,
  decodeAudioBlobToWav,
  encodePcmToWavBlob,
  mergeFloat32Chunks,
} from '../utils/audioCodec';

export interface RecordedAudioResult {
  dataUrl: string;
  mimeType: string;
  fileName: string;
  size: number;
}

interface VoiceRecorderButtonProps {
  onRecorded: (result: RecordedAudioResult) => void;
  onError: (msg: string) => void;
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

function pickFallbackMediaMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return '';
}

export const VoiceRecorderButton: React.FC<VoiceRecorderButtonProps> = ({
  onRecorded,
  onError,
}) => {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>([0.2, 0.3, 0.25, 0.35, 0.2]);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(44100);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const mrChunksRef = useRef<BlobPart[]>([]);

  const cleanupHardware = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      analyserRef.current?.disconnect();
      processorRef.current?.disconnect();
      sourceRef.current?.disconnect();
      gainRef.current?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    analyserRef.current = null;
    processorRef.current = null;
    sourceRef.current = null;
    gainRef.current = null;

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupHardware();
    };
  }, []);

  useEffect(() => {
    if (!recording) {
      setElapsedSec(0);
      setLevels([0.2, 0.3, 0.25, 0.35, 0.2]);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (!recording) return;
    const analyser = analyserRef.current;
    if (!analyser) return;

    const bins = new Uint8Array(analyser.frequencyBinCount);
    let lastTick = 0;

    const loop = (ts: number) => {
      if (ts - lastTick >= 75) {
        lastTick = ts;
        analyser.getByteFrequencyData(bins);
        const step = Math.max(1, Math.floor(bins.length / 8));
        const next: number[] = [];
        for (let b = 0; b < 5; b++) {
          const val = bins[Math.min(bins.length - 1, b * step)] / 255;
          next.push(Math.max(0.16, Math.min(1, val * 1.35 + 0.14)));
        }
        setLevels(next);
      }
      rafRef.current = window.requestAnimationFrame(loop);
    };

    rafRef.current = window.requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [recording]);

  const finishRecording = async (mrBlob: Blob | null, mrMime: string) => {
    if (cancelledRef.current) {
      pcmChunksRef.current = [];
      mrChunksRef.current = [];
      return;
    }
    setProcessing(true);
    try {
      const pcmSamples = mergeFloat32Chunks(pcmChunksRef.current);
      pcmChunksRef.current = [];

      let finalBlob: Blob | null = null;
      let finalMime = 'audio/wav';
      let finalExt = 'wav';

      if (pcmSamples.length > 0) {
        finalBlob = encodePcmToWavBlob(
          pcmSamples,
          sampleRateRef.current || 44100,
          16000
        );
      } else if (mrBlob && mrBlob.size > 0) {
        try {
          finalBlob = await decodeAudioBlobToWav(mrBlob);
        } catch {
          finalBlob = mrBlob;
          finalMime = mrMime.split(';')[0] || 'audio/webm';
          finalExt = finalMime.includes('mp4')
            ? 'm4a'
            : finalMime.includes('ogg')
            ? 'ogg'
            : 'webm';
        }
      }

      if (!finalBlob || finalBlob.size === 0) {
        onError('Enregistrement audio vide. Réessayez.');
        return;
      }

      const dataUrl = await blobToDataUrl(finalBlob);
      onRecorded({
        dataUrl,
        mimeType: finalMime,
        fileName: `memo-vocal.${finalExt}`,
        size: finalBlob.size,
      });
    } catch {
      onError('Impossible de finaliser le mémo vocal.');
    } finally {
      setProcessing(false);
    }
  };

  const stopRecording = (abort = false) => {
    cancelledRef.current = abort;
    setRecording(false);
    const recorder = recorderRef.current;
    recorderRef.current = null;

    if (abort) {
      pcmChunksRef.current = [];
      mrChunksRef.current = [];
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = () => {
          cleanupHardware();
        };
        try {
          recorder.stop();
          return;
        } catch {
          // ignore
        }
      }
      cleanupHardware();
      return;
    }

    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const mrBlob =
          mrChunksRef.current.length > 0
            ? new Blob(mrChunksRef.current, { type: mime.split(';')[0] })
            : null;
        mrChunksRef.current = [];
        cleanupHardware();
        finishRecording(mrBlob, mime);
      };
      try {
        recorder.stop();
        return;
      } catch {
        // Fallback below
      }
    }

    cleanupHardware();
    finishRecording(null, 'audio/wav');
  };

  const startRecording = async () => {
    if (processing || recording) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      onError("L'enregistrement vocal n'est pas pris en charge par ce navigateur.");
      return;
    }

    try {
      cancelledRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      pcmChunksRef.current = [];
      mrChunksRef.current = [];

      const AudioCtx = getAudioContextCtor();
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => undefined);
          }
          sampleRateRef.current = ctx.sampleRate;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.65;
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;

          processor.onaudioprocess = (ev) => {
            if (cancelledRef.current) return;
            const channel = ev.inputBuffer.getChannelData(0);
            let hasSignal = false;
            for (let i = 0; i < channel.length; i++) {
              if (channel[i] !== 0) {
                hasSignal = true;
                break;
              }
            }
            if (hasSignal || pcmChunksRef.current.length > 0) {
              pcmChunksRef.current.push(new Float32Array(channel));
            }
          };

          source.connect(analyser);
          analyser.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(ctx.destination);

          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
          sourceRef.current = source;
          processorRef.current = processor;
          gainRef.current = silentGain;
        } catch {
          // AudioContext setup failed; MediaRecorder backup handles capture
        }
      }

      if (typeof MediaRecorder !== 'undefined') {
        try {
          const mime = pickFallbackMediaMime();
          const recorder = mime
            ? new MediaRecorder(stream, { mimeType: mime })
            : new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (!cancelledRef.current && ev.data.size > 0) {
              mrChunksRef.current.push(ev.data);
            }
          };
          recorder.start();
          recorderRef.current = recorder;
        } catch {
          // Ignore if MediaRecorder fails while PCM capture is running
        }
      }

      setRecording(true);
    } catch {
      cleanupHardware();
      onError('Accès au microphone refusé pour le mémo vocal.');
    }
  };

  const formattedTimer = `${Math.floor(elapsedSec / 60)}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  if (recording) {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => stopRecording(true)}
          aria-label="Annuler le mémo vocal"
          title="Annuler l’enregistrement"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 transition-colors shrink-0"
        >
          <Trash2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => stopRecording(false)}
          disabled={processing}
          aria-label="Terminer et joindre le mémo vocal"
          title="Terminer le mémo vocal"
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 text-white hover:bg-rose-700 transition-colors shrink-0"
        >
          <span className="flex items-center gap-0.5 h-4" aria-hidden="true">
            {levels.map((lv, idx) => (
              <span
                key={idx}
                className="w-0.5 rounded-full bg-white/90 transition-all duration-75"
                style={{ height: `${Math.round(lv * 16)}px` }}
              />
            ))}
          </span>
          <span className="font-mono text-xs tabular-nums">{formattedTimer}</span>
          <Square className="h-3.5 w-3.5 fill-current shrink-0" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={processing}
      aria-label="Enregistrer un mémo vocal"
      title="Mémo vocal hors ligne"
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 sm:border-transparent bg-white dark:bg-slate-900 sm:bg-transparent dark:sm:bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-50 sm:hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0"
    >
      <Mic className="h-4 w-4" />
    </button>
  );
};
