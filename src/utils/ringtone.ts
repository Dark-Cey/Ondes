export type RingtoneModeId =
  | 'classic'
  | 'marimba'
  | 'crystal'
  | 'pulse'
  | 'discrete'
  | 'silent'
  | 'custom';

export interface CustomRingtoneMeta {
  name: string;
  size: number;
  mimeType: string;
  updatedAt: number;
}

export interface RingtonePreferences {
  mode: RingtoneModeId;
  volume: number; // 0.2 .. 1.0
  vibrate: boolean;
  applyToMessages: boolean;
  customMeta: CustomRingtoneMeta | null;
}

export interface RingtonePresetDefinition {
  id: RingtoneModeId;
  cadenceMs: number;
}

export const RINGTONE_PRESETS: RingtonePresetDefinition[] = [
  { id: 'classic', cadenceMs: 2200 },
  { id: 'marimba', cadenceMs: 2400 },
  { id: 'crystal', cadenceMs: 2300 },
  { id: 'pulse', cadenceMs: 2000 },
  { id: 'discrete', cadenceMs: 2800 },
  { id: 'silent', cadenceMs: 2400 },
  { id: 'custom', cadenceMs: 2400 },
];

const STORAGE_MODE_KEY = 'ondes_ringtone_mode_v1';
const STORAGE_VOLUME_KEY = 'ondes_ringtone_volume_v1';
const STORAGE_VIBRATE_KEY = 'ondes_ringtone_vibrate_v1';
const STORAGE_MSG_KEY = 'ondes_ringtone_apply_messages_v1';
const STORAGE_CUSTOM_META_KEY = 'ondes_ringtone_custom_meta_v1';

const IDB_NAME = 'ondes_ringtone_db';
const IDB_STORE = 'audio';
const IDB_CUSTOM_KEY = 'custom_ringtone';
const MAX_CUSTOM_AUDIO_BYTES = 6 * 1024 * 1024; // 6 MB

let cachedCustomUrl: string | null = null;
let cachedCustomMeta: CustomRingtoneMeta | null = null;
let preloadPromise: Promise<string | null> | null = null;

let activeCallTimer: number | null = null;
let activeCallAudio: HTMLAudioElement | null = null;
let callRingtoneGeneration = 0;

let previewTimer: number | null = null;
let previewAudio: HTMLAudioElement | null = null;
let previewingMode: RingtoneModeId | null = null;
const previewListeners = new Set<(mode: RingtoneModeId | null) => void>();

function isValidMode(val: string | null): val is RingtoneModeId {
  return (
    val === 'classic' ||
    val === 'marimba' ||
    val === 'crystal' ||
    val === 'pulse' ||
    val === 'discrete' ||
    val === 'silent' ||
    val === 'custom'
  );
}

function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 0.8;
  return Math.max(0.2, Math.min(1, vol));
}

export function getRingtonePreferences(): RingtonePreferences {
  if (typeof window === 'undefined') {
    return {
      mode: 'classic',
      volume: 0.8,
      vibrate: true,
      applyToMessages: true,
      customMeta: null,
    };
  }
  let mode: RingtoneModeId = 'classic';
  let volume = 0.8;
  let vibrate = true;
  let applyToMessages = true;
  let customMeta: CustomRingtoneMeta | null = cachedCustomMeta;

  try {
    const rawMode = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (isValidMode(rawMode)) mode = rawMode;

    const rawVol = window.localStorage.getItem(STORAGE_VOLUME_KEY);
    if (rawVol !== null) volume = clampVolume(Number(rawVol));

    const rawVib = window.localStorage.getItem(STORAGE_VIBRATE_KEY);
    if (rawVib !== null) vibrate = rawVib !== 'false';

    const rawMsg = window.localStorage.getItem(STORAGE_MSG_KEY);
    if (rawMsg !== null) applyToMessages = rawMsg !== 'false';

    if (!customMeta) {
      const rawMeta = window.localStorage.getItem(STORAGE_CUSTOM_META_KEY);
      if (rawMeta) {
        const parsed = JSON.parse(rawMeta) as CustomRingtoneMeta;
        if (parsed && typeof parsed.name === 'string') {
          customMeta = parsed;
          cachedCustomMeta = parsed;
        }
      }
    }
  } catch {
    // ignore localStorage restrictions
  }

  if (mode === 'custom' && !customMeta) {
    mode = 'classic';
  }

  return { mode, volume, vibrate, applyToMessages, customMeta };
}

export function saveRingtonePreferences(
  patch: Partial<Omit<RingtonePreferences, 'customMeta'>>
): RingtonePreferences {
  const current = getRingtonePreferences();
  const next: RingtonePreferences = {
    ...current,
    ...patch,
    volume: patch.volume !== undefined ? clampVolume(patch.volume) : current.volume,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, next.mode);
      window.localStorage.setItem(STORAGE_VOLUME_KEY, String(next.volume));
      window.localStorage.setItem(STORAGE_VIBRATE_KEY, String(next.vibrate));
      window.localStorage.setItem(STORAGE_MSG_KEY, String(next.applyToMessages));
    } catch {
      // ignore localStorage errors
    }
  }
  return next;
}

function openRingtoneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

async function idbSetCustomBlob(record: {
  blob: Blob;
  name: string;
  mimeType: string;
  size: number;
  updatedAt: number;
}): Promise<void> {
  const db = await openRingtoneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record, IDB_CUSTOM_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB write failed'));
    };
  });
}

async function idbGetCustomBlob(): Promise<{
  blob: Blob;
  name: string;
  mimeType: string;
  size: number;
  updatedAt: number;
} | null> {
  const db = await openRingtoneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(IDB_CUSTOM_KEY);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as typeof req.result) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('IndexedDB read failed'));
    };
  });
}

async function idbDeleteCustomBlob(): Promise<void> {
  const db = await openRingtoneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(IDB_CUSTOM_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB delete failed'));
    };
  });
}

export async function preloadCustomRingtone(): Promise<string | null> {
  if (cachedCustomUrl) return cachedCustomUrl;
  if (preloadPromise) return preloadPromise;
  preloadPromise = (async () => {
    try {
      const record = await idbGetCustomBlob();
      if (!record || !(record.blob instanceof Blob)) {
        return null;
      }
      const url = URL.createObjectURL(record.blob);
      cachedCustomUrl = url;
      cachedCustomMeta = {
        name: record.name,
        size: record.size,
        mimeType: record.mimeType,
        updatedAt: record.updatedAt,
      };
      try {
        window.localStorage.setItem(
          STORAGE_CUSTOM_META_KEY,
          JSON.stringify(cachedCustomMeta)
        );
      } catch {
        // ignore storage errors
      }
      return url;
    } catch {
      return null;
    } finally {
      preloadPromise = null;
    }
  })();
  return preloadPromise;
}

function validatePlayableAudioUrl(objectUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), 3000);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(true);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    audio.src = objectUrl;
  });
}

export async function saveCustomRingtoneFile(
  file: File
): Promise<{ ok: boolean; meta?: CustomRingtoneMeta; errorCode?: 'too_large' | 'invalid_audio' | 'storage_error' }> {
  if (file.size > MAX_CUSTOM_AUDIO_BYTES) {
    return { ok: false, errorCode: 'too_large' };
  }

  const looksAudio =
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(file.name);
  if (!looksAudio) {
    return { ok: false, errorCode: 'invalid_audio' };
  }

  const tempUrl = URL.createObjectURL(file);
  const playable = await validatePlayableAudioUrl(tempUrl);
  if (!playable) {
    URL.revokeObjectURL(tempUrl);
    return { ok: false, errorCode: 'invalid_audio' };
  }

  const meta: CustomRingtoneMeta = {
    name: file.name,
    size: file.size,
    mimeType: file.type || 'audio/mpeg',
    updatedAt: Date.now(),
  };

  try {
    await idbSetCustomBlob({
      blob: file,
      ...meta,
    });
    if (cachedCustomUrl) {
      URL.revokeObjectURL(cachedCustomUrl);
    }
    cachedCustomUrl = tempUrl;
    cachedCustomMeta = meta;
    try {
      window.localStorage.setItem(STORAGE_CUSTOM_META_KEY, JSON.stringify(meta));
      window.localStorage.setItem(STORAGE_MODE_KEY, 'custom');
    } catch {
      // ignore storage errors
    }
    return { ok: true, meta };
  } catch {
    URL.revokeObjectURL(tempUrl);
    return { ok: false, errorCode: 'storage_error' };
  }
}

export async function removeCustomRingtoneFile(): Promise<void> {
  if (cachedCustomUrl) {
    URL.revokeObjectURL(cachedCustomUrl);
    cachedCustomUrl = null;
  }
  cachedCustomMeta = null;
  try {
    window.localStorage.removeItem(STORAGE_CUSTOM_META_KEY);
    const currentMode = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (currentMode === 'custom') {
      window.localStorage.setItem(STORAGE_MODE_KEY, 'classic');
    }
  } catch {
    // ignore storage errors
  }
  try {
    await idbDeleteCustomBlob();
  } catch {
    // ignore IDB errors
  }
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

interface ToneStep {
  freq: number;
  offset: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
}

function playToneSequence(steps: ToneStep[], volumeScale: number): void {
  try {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    let maxEnd = 0.3;

    for (const step of steps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.type ?? 'sine';
      osc.frequency.setValueAtTime(step.freq, now + step.offset);

      const peak = Math.max(0.01, (step.gain ?? 0.12) * volumeScale);
      const start = now + step.offset;
      const end = start + step.duration;
      if (end - now > maxEnd) maxEnd = end - now;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, Math.ceil((maxEnd + 0.2) * 1000));
  } catch {
    // ignore autoplay restriction
  }
}

function getCallStepsForMode(mode: RingtoneModeId): ToneStep[] {
  switch (mode) {
    case 'marimba':
      return [
        { freq: 523.25, offset: 0, duration: 0.22, type: 'sine', gain: 0.16 },
        { freq: 659.25, offset: 0.14, duration: 0.22, type: 'sine', gain: 0.16 },
        { freq: 783.99, offset: 0.28, duration: 0.28, type: 'sine', gain: 0.17 },
        { freq: 1046.5, offset: 0.44, duration: 0.4, type: 'sine', gain: 0.15 },
      ];
    case 'crystal':
      return [
        { freq: 1046.5, offset: 0, duration: 0.22, type: 'sine', gain: 0.11 },
        { freq: 1318.5, offset: 0.13, duration: 0.24, type: 'sine', gain: 0.11 },
        { freq: 1567.98, offset: 0.26, duration: 0.36, type: 'sine', gain: 0.12 },
        { freq: 1318.5, offset: 0.56, duration: 0.22, type: 'sine', gain: 0.09 },
        { freq: 1567.98, offset: 0.72, duration: 0.42, type: 'sine', gain: 0.11 },
      ];
    case 'pulse':
      return [
        { freq: 587.33, offset: 0, duration: 0.12, type: 'triangle', gain: 0.14 },
        { freq: 739.99, offset: 0.13, duration: 0.12, type: 'triangle', gain: 0.14 },
        { freq: 880, offset: 0.26, duration: 0.16, type: 'triangle', gain: 0.15 },
        { freq: 587.33, offset: 0.52, duration: 0.12, type: 'triangle', gain: 0.14 },
        { freq: 880, offset: 0.65, duration: 0.24, type: 'triangle', gain: 0.16 },
      ];
    case 'discrete':
      return [
        { freq: 659.25, offset: 0, duration: 0.16, type: 'sine', gain: 0.09 },
        { freq: 659.25, offset: 0.26, duration: 0.16, type: 'sine', gain: 0.08 },
      ];
    case 'silent':
      return [];
    case 'classic':
    case 'custom':
    default:
      return [
        { freq: 659.25, offset: 0, duration: 0.18, type: 'triangle', gain: 0.13 },
        { freq: 880, offset: 0.14, duration: 0.34, type: 'triangle', gain: 0.14 },
        { freq: 659.25, offset: 0.58, duration: 0.18, type: 'triangle', gain: 0.12 },
        { freq: 880, offset: 0.72, duration: 0.36, type: 'triangle', gain: 0.14 },
      ];
  }
}

function getMessageStepsForMode(mode: RingtoneModeId): ToneStep[] {
  switch (mode) {
    case 'marimba':
      return [
        { freq: 523.25, offset: 0, duration: 0.12, type: 'sine', gain: 0.11 },
        { freq: 783.99, offset: 0.08, duration: 0.18, type: 'sine', gain: 0.11 },
      ];
    case 'crystal':
      return [
        { freq: 1174.66, offset: 0, duration: 0.14, type: 'sine', gain: 0.09 },
        { freq: 1567.98, offset: 0.09, duration: 0.22, type: 'sine', gain: 0.09 },
      ];
    case 'pulse':
      return [
        { freq: 659.25, offset: 0, duration: 0.09, type: 'triangle', gain: 0.11 },
        { freq: 987.77, offset: 0.09, duration: 0.16, type: 'triangle', gain: 0.11 },
      ];
    case 'discrete':
      return [{ freq: 622.25, offset: 0, duration: 0.11, type: 'sine', gain: 0.07 }];
    case 'silent':
      return [];
    case 'classic':
    case 'custom':
    default:
      return [
        { freq: 587.33, offset: 0, duration: 0.11, type: 'sine', gain: 0.1 },
        { freq: 880, offset: 0.07, duration: 0.17, type: 'sine', gain: 0.1 },
      ];
  }
}

function triggerVibration(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export function playCustomizedNotifySound(
  kind: 'message' | 'receipt' | 'call'
): void {
  const prefs = getRingtonePreferences();

  if (kind === 'receipt') {
    if (prefs.mode === 'silent') return;
    playToneSequence(
      [
        { freq: 784, offset: 0, duration: 0.1, type: 'sine', gain: 0.07 },
        { freq: 1046.5, offset: 0.08, duration: 0.16, type: 'sine', gain: 0.07 },
      ],
      prefs.volume
    );
    return;
  }

  if (kind === 'message') {
    if (prefs.vibrate) {
      triggerVibration(90);
    }
    if (prefs.mode === 'silent') return;
    const toneMode = prefs.applyToMessages ? prefs.mode : 'classic';
    playToneSequence(getMessageStepsForMode(toneMode), prefs.volume);
    return;
  }

  // kind === 'call' (single alert pulse, e.g. urgent notice)
  if (prefs.vibrate) {
    triggerVibration([180, 100, 180]);
  }
  if (prefs.mode === 'silent') return;
  playToneSequence(getCallStepsForMode(prefs.mode), prefs.volume);
}

export function stopCallRingtone(): void {
  callRingtoneGeneration += 1;
  if (activeCallTimer !== null) {
    window.clearInterval(activeCallTimer);
    activeCallTimer = null;
  }
  if (activeCallAudio) {
    try {
      activeCallAudio.pause();
      activeCallAudio.currentTime = 0;
    } catch {
      // ignore audio stop errors
    }
    activeCallAudio = null;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
}

export function startCallRingtone(direction: 'incoming' | 'outgoing'): void {
  stopCallRingtone();
  stopRingtonePreview();
  const gen = callRingtoneGeneration;

  const prefs = getRingtonePreferences();

  if (direction === 'outgoing') {
    const playRingback = () => {
      playToneSequence(
        [
          { freq: 440, offset: 0, duration: 0.45, type: 'sine', gain: 0.07 },
          { freq: 440, offset: 0.55, duration: 0.45, type: 'sine', gain: 0.06 },
        ],
        Math.min(0.85, prefs.volume)
      );
    };
    playRingback();
    activeCallTimer = window.setInterval(playRingback, 2800);
    return;
  }

  // Incoming call: use user's selected ringtone mode + optional vibration
  if (prefs.mode === 'silent') {
    if (prefs.vibrate) {
      triggerVibration([280, 160, 280]);
      activeCallTimer = window.setInterval(() => {
        triggerVibration([280, 160, 280]);
      }, 2400);
    }
    return;
  }

  const startSynthLoop = (synthMode: RingtoneModeId) => {
    if (gen !== callRingtoneGeneration) return;
    const preset =
      RINGTONE_PRESETS.find((p) => p.id === synthMode) ?? RINGTONE_PRESETS[0];
    const playStep = () => {
      if (prefs.vibrate) {
        triggerVibration([260, 140, 260]);
      }
      playToneSequence(getCallStepsForMode(synthMode), prefs.volume);
    };
    playStep();
    activeCallTimer = window.setInterval(playStep, preset.cadenceMs);
  };

  if (prefs.mode === 'custom') {
    const tryPlayCustomUrl = (url: string) => {
      if (gen !== callRingtoneGeneration) return;
      try {
        const audio = new Audio(url);
        audio.loop = true;
        audio.volume = prefs.volume;
        activeCallAudio = audio;
        if (prefs.vibrate) {
          triggerVibration([260, 140, 260]);
          activeCallTimer = window.setInterval(() => {
            triggerVibration([260, 140, 260]);
          }, 2400);
        }
        void audio.play().catch(() => {
          if (gen !== callRingtoneGeneration) return;
          stopCallRingtone();
          // Keep same generation check bypassed cleanly for fallback
          const fallbackGen = callRingtoneGeneration;
          const preset = RINGTONE_PRESETS[0];
          const playFallback = () => {
            if (prefs.vibrate) triggerVibration([260, 140, 260]);
            playToneSequence(getCallStepsForMode('classic'), prefs.volume);
          };
          if (fallbackGen === callRingtoneGeneration) {
            playFallback();
            activeCallTimer = window.setInterval(playFallback, preset.cadenceMs);
          }
        });
      } catch {
        startSynthLoop('classic');
      }
    };

    if (cachedCustomUrl) {
      tryPlayCustomUrl(cachedCustomUrl);
    } else {
      void preloadCustomRingtone().then((url) => {
        if (gen !== callRingtoneGeneration) return;
        if (url) {
          tryPlayCustomUrl(url);
        } else {
          startSynthLoop('classic');
        }
      });
    }
    return;
  }

  startSynthLoop(prefs.mode);
}

function notifyPreviewListeners(mode: RingtoneModeId | null): void {
  previewingMode = mode;
  for (const listener of previewListeners) {
    listener(mode);
  }
}

export function subscribeRingtonePreview(
  listener: (mode: RingtoneModeId | null) => void
): () => void {
  previewListeners.add(listener);
  listener(previewingMode);
  return () => {
    previewListeners.delete(listener);
  };
}

export function stopRingtonePreview(): void {
  if (previewTimer !== null) {
    window.clearTimeout(previewTimer);
    previewTimer = null;
  }
  if (previewAudio) {
    try {
      previewAudio.pause();
      previewAudio.currentTime = 0;
    } catch {
      // ignore
    }
    previewAudio = null;
  }
  if (previewingMode !== null) {
    notifyPreviewListeners(null);
  }
}

export async function previewRingtone(mode?: RingtoneModeId): Promise<void> {
  const prefs = getRingtonePreferences();
  const targetMode = mode ?? prefs.mode;

  if (previewingMode === targetMode) {
    stopRingtonePreview();
    return;
  }

  stopRingtonePreview();
  notifyPreviewListeners(targetMode);

  if (targetMode === 'silent') {
    if (prefs.vibrate) triggerVibration([220, 120, 220]);
    previewTimer = window.setTimeout(() => {
      stopRingtonePreview();
    }, 900);
    return;
  }

  if (targetMode === 'custom') {
    const url = cachedCustomUrl ?? (await preloadCustomRingtone());
    if (url) {
      try {
        const audio = new Audio(url);
        audio.volume = prefs.volume;
        previewAudio = audio;
        audio.onended = () => stopRingtonePreview();
        await audio.play();
        previewTimer = window.setTimeout(() => {
          stopRingtonePreview();
        }, 6500);
        return;
      } catch {
        // fallback to classic tone below
      }
    }
  }

  const steps = getCallStepsForMode(targetMode);
  playToneSequence(steps, prefs.volume);
  if (prefs.vibrate) triggerVibration([200, 100, 200]);

  previewTimer = window.setTimeout(() => {
    stopRingtonePreview();
  }, 1500);
}
