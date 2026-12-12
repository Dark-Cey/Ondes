import type { VoiceEffect } from '../types/messaging';
import { dataUrlToBlob } from './fileHelpers';

export function mergeFloat32Chunks(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }
  const result = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export function resampleMono(
  input: Float32Array,
  fromRate: number,
  toRate = 16000
): Float32Array {
  if (fromRate <= 0 || input.length === 0) return input;
  if (fromRate === toRate) return input;

  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = srcIndex - low;
    output[i] = input[low] * (1 - frac) + input[high] * frac;
  }
  return output;
}

export function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  if (channels <= 1) {
    return audioBuffer.getChannelData(0).slice();
  }
  const mixed = new Float32Array(length);
  for (let ch = 0; ch < channels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mixed[i] += data[i] / channels;
    }
  }
  return mixed;
}

export function encodePcmToWavBuffer(
  samples: Float32Array,
  sampleRate = 16000
): ArrayBuffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return buffer;
}

export function encodePcmToWavBlob(
  samples: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = 16000
): Blob {
  const resampled = resampleMono(samples, sourceSampleRate, targetSampleRate);
  const wavBuffer = encodePcmToWavBuffer(resampled, targetSampleRate);
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Conversion audio impossible.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur de lecture audio.'));
    reader.readAsDataURL(blob);
  });
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

export async function decodeAudioBlobToWav(blob: Blob): Promise<Blob> {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    throw new Error('AudioContext indisponible.');
  }
  const ctx = new Ctor();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const mono = mixAudioBufferToMono(audioBuffer);
    return encodePcmToWavBlob(mono, audioBuffer.sampleRate, 16000);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function extractWaveformBars(
  blob: Blob,
  barCount = 28
): Promise<number[]> {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) {
    return Array.from({ length: barCount }, () => 0.45);
  }
  const ctx = new Ctor();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const mono = mixAudioBufferToMono(audioBuffer);
    if (mono.length === 0) {
      return Array.from({ length: barCount }, () => 0.35);
    }
    const blockSize = Math.max(1, Math.floor(mono.length / barCount));
    const peaks: number[] = [];
    let maxPeak = 0.01;
    for (let b = 0; b < barCount; b++) {
      const start = b * blockSize;
      const end = Math.min(mono.length, start + blockSize);
      let peak = 0;
      for (let i = start; i < end; i++) {
        const val = Math.abs(mono[i]);
        if (val > peak) peak = val;
      }
      peaks.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }
    return peaks.map((p) => Math.max(0.15, Math.min(1, p / maxPeak)));
  } catch {
    return Array.from({ length: barCount }, (_, idx) =>
      0.28 + ((idx * 17) % 7) * 0.09
    );
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function applyVoiceEffectToWav(
  baseDataUrl: string,
  effect: VoiceEffect
): Promise<{ dataUrl: string; size: number }> {
  const baseBlob = dataUrlToBlob(baseDataUrl, 'audio/wav');
  if (effect === 'normal') {
    return { dataUrl: baseDataUrl, size: baseBlob.size };
  }

  const Ctor = getAudioContextConstructor();
  const OfflineCtor =
    typeof window !== 'undefined'
      ? window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext
      : undefined;

  if (!Ctor || !OfflineCtor) {
    return { dataUrl: baseDataUrl, size: baseBlob.size };
  }

  const decodeCtx = new Ctor();
  let audioBuffer: AudioBuffer;
  try {
    const arr = await baseBlob.arrayBuffer();
    audioBuffer = await decodeCtx.decodeAudioData(arr);
  } finally {
    await decodeCtx.close().catch(() => undefined);
  }

  const targetRate = 16000;
  const playbackRate = effect === 'deep' ? 0.78 : effect === 'high' ? 1.32 : 1;
  const extraTailSec = effect === 'echo' ? 0.65 : 0.05;
  const totalSec = audioBuffer.duration / playbackRate + extraTailSec;
  const frameCount = Math.max(1, Math.ceil(totalSec * targetRate));

  const offline = new OfflineCtor(1, frameCount, targetRate);
  const source = offline.createBufferSource();
  source.buffer = audioBuffer;
  source.playbackRate.value = playbackRate;

  if (effect === 'radio') {
    const bandpass = offline.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1150;
    bandpass.Q.value = 1.6;

    const shaper = offline.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 3.2);
    }
    shaper.curve = curve;

    const gain = offline.createGain();
    gain.gain.value = 1.25;

    source.connect(bandpass);
    bandpass.connect(shaper);
    shaper.connect(gain);
    gain.connect(offline.destination);
  } else if (effect === 'echo') {
    const dry = offline.createGain();
    dry.gain.value = 0.85;

    const delay = offline.createDelay(1.0);
    delay.delayTime.value = 0.19;

    const feedback = offline.createGain();
    feedback.gain.value = 0.42;

    const wet = offline.createGain();
    wet.gain.value = 0.55;

    source.connect(dry);
    dry.connect(offline.destination);

    source.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(offline.destination);
  } else {
    source.connect(offline.destination);
  }

  source.start(0);
  const rendered = await offline.startRendering();
  const mono = mixAudioBufferToMono(rendered);
  const outBlob = encodePcmToWavBlob(mono, targetRate, targetRate);
  const dataUrl = await blobToDataUrl(outBlob);
  return { dataUrl, size: outBlob.size };
}

