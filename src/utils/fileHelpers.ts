import type { AttachmentType } from '../types/messaging';

export const MAX_ATTACHMENT_BYTES = 14 * 1024 * 1024; // 14 Mo max par envoi
export const MAX_STATUS_VIDEO_BYTES = 10 * 1024 * 1024; // 10 Mo max par statut vidéo

export function normalizeAccountName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isPlaceholderOndesName(name?: string | null): boolean {
  if (!name) return true;
  const cleaned = name.trim();
  if (cleaned.length < 2) return true;
  return (
    /^ondes-[a-z0-9]{4,}$/i.test(cleaned) ||
    cleaned.toLowerCase() === 'mon appareil'
  );
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function extractMimeFromDataUrl(dataUrl: string): string {
  const match = /^data:([^;,]+)[;,]/i.exec(dataUrl);
  return match?.[1] ?? 'application/octet-stream';
}

const BLOCKED_ACTIVE_MIME_PATTERN =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/javascript|text\/javascript|application\/x-javascript|text\/vbscript|application\/x-msdownload|application\/x-sh)/i;

export function isSafeAttachmentDataUrl(dataUrl?: string | null): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:')) return false;
  const mime = extractMimeFromDataUrl(trimmed).split(';')[0].trim().toLowerCase();
  if (!mime || BLOCKED_ACTIVE_MIME_PATTERN.test(mime)) {
    return false;
  }
  return true;
}

export function isSafeHttpsUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatEphemeralDurationLabel(seconds: number): string {
  if (seconds >= 2592000) return '30 jours';
  if (seconds >= 604800) return '7 jours';
  if (seconds >= 86400) return '1 jour';
  if (seconds >= 3600) return `${Math.round(seconds / 3600)}h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds}s`;
}

export function formatRemainingEphemeral(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 86400) {
    const days = Math.ceil(s / 86400);
    return `${days}j`;
  }
  if (s >= 3600) {
    const hours = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    return mins > 0 ? `${hours}h${String(mins).padStart(2, '0')}` : `${hours}h`;
  }
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    return `${mins}m`;
  }
  return `${s}s`;
}

export function inferAudioMime(name?: string, mime?: string): string {
  const cleanMime = (mime ?? '').split(';')[0].trim().toLowerCase();
  if (
    cleanMime &&
    cleanMime !== 'application/octet-stream' &&
    cleanMime.startsWith('audio/')
  ) {
    return cleanMime;
  }
  const lower = (name ?? '').toLowerCase();
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.ogg') || lower.endsWith('.oga') || lower.endsWith('.opus')) {
    return 'audio/ogg';
  }
  if (lower.endsWith('.webm') || lower.endsWith('.weba')) return 'audio/webm';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.3gp')) return 'audio/3gpp';
  if (lower.endsWith('.amr')) return 'audio/amr';
  return cleanMime && cleanMime !== 'application/octet-stream'
    ? cleanMime
    : 'audio/wav';
}

export function inferVideoMime(name?: string, mime?: string): string {
  const cleanMime = (mime ?? '').split(';')[0].trim().toLowerCase();
  if (
    cleanMime &&
    cleanMime !== 'application/octet-stream' &&
    cleanMime.startsWith('video/')
  ) {
    return cleanMime;
  }
  const lower = (name ?? '').toLowerCase();
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.3gp')) return 'video/3gpp';
  if (lower.endsWith('.ogv')) return 'video/ogg';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  return cleanMime && cleanMime !== 'application/octet-stream'
    ? cleanMime
    : 'video/mp4';
}

export function dataUrlToBlob(dataUrl: string, overrideMime?: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Format de fichier invalide.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const extracted = extractMimeFromDataUrl(dataUrl);
  const mime =
    overrideMime &&
    overrideMime !== 'application/octet-stream' &&
    (extracted === 'application/octet-stream' || !extracted)
      ? overrideMime
      : extracted || overrideMime || 'application/octet-stream';

  if (header.includes(';base64')) {
    const binary = atob(body.replace(/\s+/g, ''));
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function decodeTextFromDataUrl(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return '';
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);

  if (header.includes(';base64')) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  return decodeURIComponent(body);
}

export function isTextReadableFile(mime?: string, name?: string): boolean {
  const lowerMime = (mime ?? '').toLowerCase();
  const lowerName = (name ?? '').toLowerCase();
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/javascript'
  ) {
    return true;
  }
  return /\.(txt|md|csv|json|xml|log|yaml|yml|ini|conf|js|ts|html|css|py)$/i.test(
    lowerName
  );
}

export function compressImageToDataUrl(
  file: File,
  options?: { maxDim?: number; quality?: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const maxDim = options?.maxDim ?? 960;
      const quality = options?.quality ?? 0.75;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas indisponible.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire l'image."));
    };
    img.src = url;
  });
}

export function compressAvatarToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const sx = Math.max(0, Math.round((img.width - side) / 2));
      const sy = Math.max(0, Math.round((img.height - side) / 2));

      const renderSquare = (dim: number, quality: number): string | null => {
        const canvas = document.createElement('canvas');
        canvas.width = dim;
        canvas.height = dim;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, dim, dim);
        return canvas.toDataURL('image/jpeg', quality);
      };

      let result = renderSquare(128, 0.68);
      if (result && result.length > 20000) {
        result = renderSquare(96, 0.55);
      }
      URL.revokeObjectURL(url);
      if (!result) {
        reject(new Error('Canvas indisponible.'));
        return;
      }
      resolve(result);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire l'image d'avatar."));
    };
    img.src = url;
  });
}

export function compressWallpaperToDataUrl(file: File): Promise<string> {
  return compressImageToDataUrl(file, { maxDim: 720, quality: 0.62 });
}

export async function fileToAttachment(
  file: File,
  options?: { ecoMode?: boolean }
): Promise<{
  type: AttachmentType;
  data: string;
  name: string;
  mime: string;
  size: number;
}> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Fichier trop volumineux (maximum 14 Mo par envoi).');
  }

  if (file.type.startsWith('image/')) {
    const compressed = await compressImageToDataUrl(
      file,
      options?.ecoMode ? { maxDim: 640, quality: 0.52 } : undefined
    );
    return {
      type: 'image',
      data: compressed,
      name: file.name || 'image.jpg',
      mime: 'image/jpeg',
      size: file.size,
    };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Lecture du fichier impossible.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur lors de la lecture du fichier.'));
    reader.readAsDataURL(file);
  });

  const lowerName = file.name.toLowerCase();
  const isVideo =
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|m4v|3gp|avi|ogv)$/i.test(lowerName);
  const isAudio =
    !isVideo &&
    (file.type.startsWith('audio/') ||
      /\.(mp3|wav|m4a|ogg|oga|opus|aac|flac|weba|amr|caf)$/i.test(lowerName));

  const resolvedMime = isVideo
    ? inferVideoMime(file.name, file.type || extractMimeFromDataUrl(dataUrl))
    : isAudio
    ? inferAudioMime(file.name, file.type || extractMimeFromDataUrl(dataUrl))
    : file.type || extractMimeFromDataUrl(dataUrl);

  return {
    type: isVideo ? 'video' : isAudio ? 'audio' : 'file',
    data: dataUrl,
    name: file.name || (isVideo ? 'video.mp4' : isAudio ? 'audio' : 'fichier'),
    mime: resolvedMime,
    size: file.size,
  };
}
