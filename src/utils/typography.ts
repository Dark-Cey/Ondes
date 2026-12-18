export type FontFamilyId =
  | 'modern'
  | 'rounded'
  | 'editorial'
  | 'geo'
  | 'mono';

export type FontSizeId = 'sm' | 'md' | 'lg' | 'xl';

export interface FontFamilyOption {
  id: FontFamilyId;
  sansStack: string;
  displayStack: string;
  previewFamily: string;
}

export interface FontSizeOption {
  id: FontSizeId;
  rootPx: number;
  labelKey: 'font.size_sm' | 'font.size_md' | 'font.size_lg' | 'font.size_xl';
}

export const FONT_FAMILY_OPTIONS: FontFamilyOption[] = [
  {
    id: 'modern',
    sansStack: "'DM Sans', system-ui, sans-serif",
    displayStack: "'Plus Jakarta Sans', system-ui, sans-serif",
    previewFamily: "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif",
  },
  {
    id: 'rounded',
    sansStack: "'Nunito', system-ui, sans-serif",
    displayStack: "'Nunito', system-ui, sans-serif",
    previewFamily: "'Nunito', system-ui, sans-serif",
  },
  {
    id: 'editorial',
    sansStack: "'Lora', Georgia, serif",
    displayStack: "'Lora', Georgia, serif",
    previewFamily: "'Lora', Georgia, serif",
  },
  {
    id: 'geo',
    sansStack: "'Urbanist', system-ui, sans-serif",
    displayStack: "'Urbanist', system-ui, sans-serif",
    previewFamily: "'Urbanist', system-ui, sans-serif",
  },
  {
    id: 'mono',
    sansStack: "'IBM Plex Mono', ui-monospace, monospace",
    displayStack: "'IBM Plex Mono', ui-monospace, monospace",
    previewFamily: "'IBM Plex Mono', ui-monospace, monospace",
  },
];

export const FONT_SIZE_OPTIONS: FontSizeOption[] = [
  { id: 'sm', rootPx: 14, labelKey: 'font.size_sm' },
  { id: 'md', rootPx: 16, labelKey: 'font.size_md' },
  { id: 'lg', rootPx: 17.5, labelKey: 'font.size_lg' },
  { id: 'xl', rootPx: 19, labelKey: 'font.size_xl' },
];

const STORAGE_FONT_FAMILY_KEY = 'ondes_font_family_v1';
const STORAGE_FONT_SIZE_KEY = 'ondes_font_size_v1';

export interface TypographyPreferences {
  fontFamily: FontFamilyId;
  fontSize: FontSizeId;
}

function isValidFontFamily(val: string | null): val is FontFamilyId {
  return (
    val === 'modern' ||
    val === 'rounded' ||
    val === 'editorial' ||
    val === 'geo' ||
    val === 'mono'
  );
}

function isValidFontSize(val: string | null): val is FontSizeId {
  return val === 'sm' || val === 'md' || val === 'lg' || val === 'xl';
}

export function isMobilePhoneDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const minDim = Math.min(width, height);
  const isCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const uaMobile =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    ) &&
    !/iPad|Tablet|PlayBook|Silk/i.test(navigator.userAgent);

  // Smartphones en portrait (< 640 px) ou smartphones en paysage (écran tactile avec petit côté < 600 px)
  // Les tablettes (>= 640 px et petit côté >= 600 px) et les PC restent sur 'md' (Normal).
  if (width < 640) return true;
  if ((isCoarsePointer || uaMobile) && minDim < 600) return true;
  return false;
}

export function getDefaultFontSizeForDevice(): FontSizeId {
  return isMobilePhoneDevice() ? 'sm' : 'md';
}

export function getTypographyPreferences(): TypographyPreferences {
  if (typeof window === 'undefined') {
    return { fontFamily: 'modern', fontSize: 'md' };
  }
  let fontFamily: FontFamilyId = 'modern';
  let fontSize: FontSizeId = getDefaultFontSizeForDevice();
  try {
    const rawFamily = window.localStorage.getItem(STORAGE_FONT_FAMILY_KEY);
    if (isValidFontFamily(rawFamily)) fontFamily = rawFamily;

    const rawSize = window.localStorage.getItem(STORAGE_FONT_SIZE_KEY);
    if (isValidFontSize(rawSize)) fontSize = rawSize;
  } catch {
    // ignore storage access issues
  }
  return { fontFamily, fontSize };
}

export function hasCustomFontSizePreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return isValidFontSize(window.localStorage.getItem(STORAGE_FONT_SIZE_KEY));
  } catch {
    return false;
  }
}

export function applyTypographyPreferences(
  prefs: TypographyPreferences = getTypographyPreferences()
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const familyMeta =
    FONT_FAMILY_OPTIONS.find((f) => f.id === prefs.fontFamily) ??
    FONT_FAMILY_OPTIONS[0];
  const sizeMeta =
    FONT_SIZE_OPTIONS.find((s) => s.id === prefs.fontSize) ??
    FONT_SIZE_OPTIONS[1];

  root.setAttribute('data-ondes-font', familyMeta.id);
  root.setAttribute('data-ondes-font-size', sizeMeta.id);
  root.style.setProperty('--font-sans', familyMeta.sansStack);
  root.style.setProperty('--font-display', familyMeta.displayStack);
  root.style.fontSize = `${sizeMeta.rootPx}px`;
}

export function setTypographyPreferences(
  patch: Partial<TypographyPreferences>
): TypographyPreferences {
  const current = getTypographyPreferences();
  const next: TypographyPreferences = {
    fontFamily: patch.fontFamily ?? current.fontFamily,
    fontSize: patch.fontSize ?? current.fontSize,
  };
  if (typeof window !== 'undefined') {
    try {
      if (patch.fontFamily !== undefined) {
        window.localStorage.setItem(STORAGE_FONT_FAMILY_KEY, next.fontFamily);
      }
      if (patch.fontSize !== undefined) {
        window.localStorage.setItem(STORAGE_FONT_SIZE_KEY, next.fontSize);
      }
    } catch {
      // ignore storage errors
    }
  }
  applyTypographyPreferences(next);
  return next;
}
