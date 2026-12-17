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

const BLOCKED_EXECUTABLE_EXT_PATTERN =
  /\.(exe|msi|bat|cmd|com|scr|pif|vbs|vbe|js|jse|mjs|cjs|wsf|wsh|ps1|psm1|sh|bash|zsh|dll|sys|drv|cpl|hta|html|htm|xhtml|svg|apk|ipa|jar|reg)$/i;

export type DocumentCategory =
  | 'pdf'
  | 'doc'
  | 'sheet'
  | 'slide'
  | 'archive'
  | 'text'
  | 'ebook'
  | 'other';

export interface DocumentFormatSpec {
  ext: string;
  mime: string;
  category: DocumentCategory;
  label: string;
}

export const DOCUMENT_FORMAT_LIST: DocumentFormatSpec[] = [
  // PDF & Livres numériques (3)
  { ext: 'pdf', mime: 'application/pdf', category: 'pdf', label: 'PDF' },
  { ext: 'epub', mime: 'application/epub+zip', category: 'ebook', label: 'EPUB' },
  { ext: 'djvu', mime: 'image/vnd.djvu', category: 'ebook', label: 'DJVU' },

  // Documents & Traitement de texte (8)
  { ext: 'doc', mime: 'application/msword', category: 'doc', label: 'DOC' },
  {
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    category: 'doc',
    label: 'DOCX',
  },
  {
    ext: 'odt',
    mime: 'application/vnd.oasis.opendocument.text',
    category: 'doc',
    label: 'ODT',
  },
  { ext: 'rtf', mime: 'application/rtf', category: 'doc', label: 'RTF' },
  { ext: 'pages', mime: 'application/vnd.apple.pages', category: 'doc', label: 'PAGES' },
  { ext: 'txt', mime: 'text/plain', category: 'text', label: 'TXT' },
  { ext: 'md', mime: 'text/markdown', category: 'text', label: 'MD' },
  { ext: 'tex', mime: 'application/x-tex', category: 'text', label: 'TEX' },

  // Classeurs & Feuilles de calcul (8)
  { ext: 'xls', mime: 'application/vnd.ms-excel', category: 'sheet', label: 'XLS' },
  {
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    category: 'sheet',
    label: 'XLSX',
  },
  {
    ext: 'xlsm',
    mime: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    category: 'sheet',
    label: 'XLSM',
  },
  {
    ext: 'xlsb',
    mime: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
    category: 'sheet',
    label: 'XLSB',
  },
  {
    ext: 'ods',
    mime: 'application/vnd.oasis.opendocument.spreadsheet',
    category: 'sheet',
    label: 'ODS',
  },
  { ext: 'csv', mime: 'text/csv', category: 'sheet', label: 'CSV' },
  { ext: 'tsv', mime: 'text/tab-separated-values', category: 'sheet', label: 'TSV' },
  { ext: 'numbers', mime: 'application/vnd.apple.numbers', category: 'sheet', label: 'NUMBERS' },

  // Présentations (4)
  { ext: 'ppt', mime: 'application/vnd.ms-powerpoint', category: 'slide', label: 'PPT' },
  {
    ext: 'pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    category: 'slide',
    label: 'PPTX',
  },
  {
    ext: 'odp',
    mime: 'application/vnd.oasis.opendocument.presentation',
    category: 'slide',
    label: 'ODP',
  },
  { ext: 'key', mime: 'application/vnd.apple.keynote', category: 'slide', label: 'KEY' },

  // Archives & Compression (8)
  { ext: 'zip', mime: 'application/zip', category: 'archive', label: 'ZIP' },
  { ext: 'rar', mime: 'application/vnd.rar', category: 'archive', label: 'RAR' },
  { ext: '7z', mime: 'application/x-7z-compressed', category: 'archive', label: '7Z' },
  { ext: 'tar', mime: 'application/x-tar', category: 'archive', label: 'TAR' },
  { ext: 'gz', mime: 'application/gzip', category: 'archive', label: 'GZ' },
  { ext: 'tgz', mime: 'application/gzip', category: 'archive', label: 'TGZ' },
  { ext: 'bz2', mime: 'application/x-bzip2', category: 'archive', label: 'BZ2' },
  { ext: 'xz', mime: 'application/x-xz', category: 'archive', label: 'XZ' },

  // Données structurées, Logs, Calendrier & Code sûr (13)
  { ext: 'json', mime: 'application/json', category: 'text', label: 'JSON' },
  { ext: 'xml', mime: 'application/xml', category: 'text', label: 'XML' },
  { ext: 'yaml', mime: 'application/yaml', category: 'text', label: 'YAML' },
  { ext: 'yml', mime: 'application/yaml', category: 'text', label: 'YML' },
  { ext: 'toml', mime: 'application/toml', category: 'text', label: 'TOML' },
  { ext: 'sql', mime: 'application/sql', category: 'text', label: 'SQL' },
  { ext: 'log', mime: 'text/plain', category: 'text', label: 'LOG' },
  { ext: 'ini', mime: 'text/plain', category: 'text', label: 'INI' },
  { ext: 'conf', mime: 'text/plain', category: 'text', label: 'CONF' },
  { ext: 'ics', mime: 'text/calendar', category: 'text', label: 'ICS' },
  { ext: 'vcf', mime: 'text/vcard', category: 'text', label: 'VCF' },
  { ext: 'css', mime: 'text/css', category: 'text', label: 'CSS' },
  { ext: 'py', mime: 'text/x-python', category: 'text', label: 'PY' },
];

export const DOCUMENT_FORMAT_GROUPS: Array<{
  category: DocumentCategory;
  title: string;
  extensions: string[];
}> = [
  {
    category: 'pdf',
    title: 'PDF & Livres',
    extensions: ['.pdf', '.epub', '.djvu'],
  },
  {
    category: 'doc',
    title: 'Documents & Texte',
    extensions: ['.doc', '.docx', '.odt', '.rtf', '.pages', '.txt', '.md', '.tex'],
  },
  {
    category: 'sheet',
    title: 'Classeurs & Tableurs',
    extensions: ['.xls', '.xlsx', '.xlsm', '.xlsb', '.ods', '.csv', '.tsv', '.numbers'],
  },
  {
    category: 'slide',
    title: 'Présentations',
    extensions: ['.ppt', '.pptx', '.odp', '.key'],
  },
  {
    category: 'archive',
    title: 'Archives compressées',
    extensions: ['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz'],
  },
  {
    category: 'text',
    title: 'Données, Logs & Config',
    extensions: ['.json', '.xml', '.yaml', '.yml', '.toml', '.sql', '.log', '.ini', '.conf', '.ics', '.vcf', '.css', '.py'],
  },
];

const FORMAT_BY_EXT = new Map<string, DocumentFormatSpec>(
  DOCUMENT_FORMAT_LIST.map((item) => [item.ext, item])
);

const FORMAT_BY_MIME = new Map<string, DocumentFormatSpec>([
  ...DOCUMENT_FORMAT_LIST.map((item) => [item.mime.toLowerCase(), item] as const),
  ['application/x-zip-compressed', FORMAT_BY_EXT.get('zip')!],
  ['multipart/x-zip', FORMAT_BY_EXT.get('zip')!],
  ['application/x-rar-compressed', FORMAT_BY_EXT.get('rar')!],
  ['application/x-gzip', FORMAT_BY_EXT.get('gz')!],
  ['text/rtf', FORMAT_BY_EXT.get('rtf')!],
  ['text/xml', FORMAT_BY_EXT.get('xml')!],
  ['text/yaml', FORMAT_BY_EXT.get('yaml')!],
  ['text/x-yaml', FORMAT_BY_EXT.get('yaml')!],
  ['text/comma-separated-values', FORMAT_BY_EXT.get('csv')!],
]);

export interface DocumentMeta {
  ext: string;
  badge: string;
  mime: string;
  category: DocumentCategory;
  categoryLabel: string;
  badgeClass: string;
  iconBgClass: string;
}

function getCategoryStyle(category: DocumentCategory): {
  categoryLabel: string;
  badgeClass: string;
  iconBgClass: string;
} {
  switch (category) {
    case 'pdf':
      return {
        categoryLabel: 'Document PDF',
        badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-200 border-rose-200 dark:border-rose-800/70',
        iconBgClass: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
      };
    case 'doc':
      return {
        categoryLabel: 'Document texte',
        badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-200 border-sky-200 dark:border-sky-800/70',
        iconBgClass: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
      };
    case 'sheet':
      return {
        categoryLabel: 'Classeur / Tableur',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70',
        iconBgClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
      };
    case 'slide':
      return {
        categoryLabel: 'Présentation',
        badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-950/80 dark:text-orange-200 border-orange-200 dark:border-orange-800/70',
        iconBgClass: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300',
      };
    case 'archive':
      return {
        categoryLabel: 'Archive compressée',
        badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-200 border-amber-200 dark:border-amber-800/70',
        iconBgClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
      };
    case 'ebook':
      return {
        categoryLabel: 'Livre numérique',
        badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-200 border-violet-200 dark:border-violet-800/70',
        iconBgClass: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300',
      };
    case 'text':
      return {
        categoryLabel: 'Données & Texte',
        badgeClass: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700',
        iconBgClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
      };
    default:
      return {
        categoryLabel: 'Fichier',
        badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-200 border-teal-200 dark:border-teal-800/70',
        iconBgClass: 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300',
      };
  }
}

export function extractFileExtension(name?: string): string {
  const clean = (name ?? '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.endsWith('.tar.gz')) return 'tgz';
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).replace(/[^a-z0-9]/g, '').slice(0, 10);
}

export function inferDocumentMeta(name?: string, mime?: string): DocumentMeta {
  const ext = extractFileExtension(name);
  const cleanMime = (mime ?? '').split(';')[0].trim().toLowerCase();
  const byExt = ext ? FORMAT_BY_EXT.get(ext) : undefined;
  const byMime =
    cleanMime && cleanMime !== 'application/octet-stream'
      ? FORMAT_BY_MIME.get(cleanMime)
      : undefined;

  const matched = byExt ?? byMime;
  if (matched) {
    const style = getCategoryStyle(matched.category);
    return {
      ext: ext || matched.ext,
      badge: ext ? ext.toUpperCase().slice(0, 8) : matched.label,
      mime:
        cleanMime && cleanMime !== 'application/octet-stream'
          ? cleanMime
          : matched.mime,
      category: matched.category,
      ...style,
    };
  }

  const fallbackCategory: DocumentCategory = cleanMime.startsWith('text/')
    ? 'text'
    : 'other';
  const style = getCategoryStyle(fallbackCategory);
  return {
    ext,
    badge: ext ? ext.toUpperCase().slice(0, 8) : 'FICHIER',
    mime: cleanMime || 'application/octet-stream',
    category: fallbackCategory,
    ...style,
  };
}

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

export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Format de fichier invalide.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mime = extractMimeFromDataUrl(dataUrl);

  if (header.includes(';base64')) {
    const binary = atob(body.replace(/\s+/g, ''));
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { mime, bytes };
  }

  const encoded = new TextEncoder().encode(decodeURIComponent(body));
  return { mime, bytes: encoded };
}

export function dataUrlToBlob(dataUrl: string, overrideMime?: string): Blob {
  const { mime: extracted, bytes } = dataUrlToBytes(dataUrl);
  const mime =
    overrideMime &&
    overrideMime !== 'application/octet-stream' &&
    (extracted === 'application/octet-stream' || !extracted)
      ? overrideMime
      : extracted || overrideMime || 'application/octet-stream';

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: mime });
}

export function decodeTextFromDataUrl(dataUrl: string): string {
  const { bytes } = dataUrlToBytes(dataUrl);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function isTextReadableFile(mime?: string, name?: string): boolean {
  const lowerMime = (mime ?? '').toLowerCase();
  const lowerName = (name ?? '').toLowerCase();
  if (BLOCKED_ACTIVE_MIME_PATTERN.test(lowerMime)) {
    return false;
  }
  if (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerMime === 'application/xml' ||
    lowerMime === 'application/yaml' ||
    lowerMime === 'application/toml' ||
    lowerMime === 'application/sql' ||
    lowerMime === 'application/rtf'
  ) {
    return true;
  }
  return /\.(txt|md|csv|tsv|json|xml|log|yaml|yml|toml|ini|conf|sql|ics|vcf|tex|srt|vtt|css|py|rtf)$/i.test(
    lowerName
  );
}

export function isDelimitedSpreadsheetFile(mime?: string, name?: string): boolean {
  const lowerMime = (mime ?? '').toLowerCase();
  const lowerName = (name ?? '').toLowerCase();
  return (
    lowerMime === 'text/csv' ||
    lowerMime === 'text/tab-separated-values' ||
    lowerMime === 'text/comma-separated-values' ||
    /\.(csv|tsv)$/i.test(lowerName)
  );
}

export interface ParsedTableData {
  headers: string[];
  rows: string[][];
  totalRows: number;
  truncated: boolean;
  delimiter: string;
}

export function parseDelimitedTable(
  rawText: string,
  forceTab = false,
  maxRows = 200,
  maxCols = 32
): ParsedTableData | null {
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) return null;

  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let delimiter = forceTab ? '\t' : ',';
  if (!forceTab) {
    const semicolons = (firstLine.match(/;/g) ?? []).length;
    const commas = (firstLine.match(/,/g) ?? []).length;
    const tabs = (firstLine.match(/\t/g) ?? []).length;
    if (tabs > commas && tabs >= semicolons) delimiter = '\t';
    else if (semicolons > commas) delimiter = ';';
  }

  const parsedRows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      if (row.length < maxCols) row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') i += 1;
      if (row.length < maxCols) row.push(cell);
      parsedRows.push(row);
      row = [];
      cell = '';
      if (parsedRows.length > maxRows + 1) break;
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    if (row.length < maxCols) row.push(cell);
    parsedRows.push(row);
  }

  const nonEmpty = parsedRows.filter((r) => r.some((c) => c.trim().length > 0));
  if (nonEmpty.length === 0) return null;

  const colCount = Math.min(
    maxCols,
    Math.max(...nonEmpty.map((r) => r.length), 1)
  );
  const normalizeRow = (r: string[]) =>
    Array.from({ length: colCount }, (_, idx) => r[idx] ?? '');

  const headers = normalizeRow(nonEmpty[0]);
  const dataRows = nonEmpty.slice(1, maxRows + 1).map(normalizeRow);
  const totalApproxRows = Math.max(0, nonEmpty.length - 1);

  return {
    headers,
    rows: dataRows,
    totalRows: totalApproxRows,
    truncated: nonEmpty.length > maxRows + 1,
    delimiter,
  };
}

export interface ZipArchiveEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  isDir: boolean;
}

export function inspectZipArchiveEntries(
  dataUrl: string,
  maxEntries = 250
): ZipArchiveEntry[] | null {
  try {
    const { bytes } = dataUrlToBytes(dataUrl);
    if (bytes.length < 22) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Locate End of Central Directory signature (0x06054b50)
    const minOffset = Math.max(0, bytes.length - 65557);
    let eocdOffset = -1;
    for (let pos = bytes.length - 22; pos >= minOffset; pos--) {
      if (view.getUint32(pos, true) === 0x06054b50) {
        eocdOffset = pos;
        break;
      }
    }
    if (eocdOffset === -1) return null;

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    if (cdOffset + cdSize > bytes.length) return null;

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const entries: ZipArchiveEntry[] = [];
    let ptr = cdOffset;

    for (let i = 0; i < totalEntries && entries.length < maxEntries; i++) {
      if (ptr + 46 > bytes.length) break;
      if (view.getUint32(ptr, true) !== 0x02014b50) break;

      const compressedSize = view.getUint32(ptr + 20, true);
      const uncompressedSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);

      if (ptr + 46 + nameLen > bytes.length) break;
      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      entries.push({
        name,
        compressedSize,
        uncompressedSize,
        isDir: name.endsWith('/'),
      });
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    return entries;
  } catch {
    return null;
  }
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

function normalizeDataUrlMime(dataUrl: string, resolvedMime: string): string {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const base64Suffix = header.includes(';base64') ? ';base64' : '';
  return `data:${resolvedMime}${base64Suffix},${body}`;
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

  const lowerName = (file.name || '').trim().toLowerCase();
  const cleanFileMime = (file.type || '').split(';')[0].trim().toLowerCase();

  if (
    BLOCKED_EXECUTABLE_EXT_PATTERN.test(lowerName) ||
    (cleanFileMime && BLOCKED_ACTIVE_MIME_PATTERN.test(cleanFileMime))
  ) {
    throw new Error(
      'Ce format de fichier actif ou exécutable est bloqué par sécurité.'
    );
  }

  const isRasterImage =
    (cleanFileMime.startsWith('image/') && cleanFileMime !== 'image/svg+xml') ||
    /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(lowerName);

  if (isRasterImage) {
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

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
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

  const isVideo =
    cleanFileMime.startsWith('video/') ||
    /\.(mp4|mov|webm|mkv|m4v|3gp|avi|ogv)$/i.test(lowerName);
  const isAudio =
    !isVideo &&
    (cleanFileMime.startsWith('audio/') ||
      /\.(mp3|wav|m4a|ogg|oga|opus|aac|flac|weba|amr|caf)$/i.test(lowerName));

  const rawExtractedMime = extractMimeFromDataUrl(rawDataUrl).toLowerCase();
  const resolvedMime = isVideo
    ? inferVideoMime(file.name, cleanFileMime || rawExtractedMime)
    : isAudio
    ? inferAudioMime(file.name, cleanFileMime || rawExtractedMime)
    : inferDocumentMeta(file.name, cleanFileMime || rawExtractedMime).mime;

  const normalizedDataUrl = normalizeDataUrlMime(rawDataUrl, resolvedMime);

  return {
    type: isVideo ? 'video' : isAudio ? 'audio' : 'file',
    data: normalizedDataUrl,
    name: file.name || (isVideo ? 'video.mp4' : isAudio ? 'audio' : 'fichier'),
    mime: resolvedMime,
    size: file.size,
  };
}
