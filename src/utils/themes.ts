import type { AppThemeId } from '../types/messaging';

export interface AppThemeDefinition {
  id: AppThemeId;
  label: string;
  description: string;
  premiumOnly: boolean;
  primaryHex: string;
  secondaryHex: string;
  softHex: string;
  themeColor: string;
}

export const APP_THEMES: AppThemeDefinition[] = [
  {
    id: 'emerald',
    label: 'Émeraude',
    description: 'Classique Ondes',
    premiumOnly: false,
    primaryHex: '#0F766E',
    secondaryHex: '#115E59',
    softHex: '#CCFBF1',
    themeColor: '#0F766E',
  },
  {
    id: 'ocean',
    label: 'Océan Azur',
    description: 'Bleu profond lumineux',
    premiumOnly: true,
    primaryHex: '#0369A1',
    secondaryHex: '#075985',
    softHex: '#E0F2FE',
    themeColor: '#0369A1',
  },
  {
    id: 'royal',
    label: 'Indigo Royal',
    description: 'Violet nocturne intense',
    premiumOnly: true,
    primaryHex: '#4338CA',
    secondaryHex: '#3730A3',
    softHex: '#E0E7FF',
    themeColor: '#4338CA',
  },
  {
    id: 'amber',
    label: 'Ambre Doré',
    description: 'Chaleur solaire cuivrée',
    premiumOnly: true,
    primaryHex: '#B45309',
    secondaryHex: '#92400E',
    softHex: '#FEF3C7',
    themeColor: '#B45309',
  },
  {
    id: 'rose',
    label: 'Corail Rubis',
    description: 'Carmin vif contrasté',
    premiumOnly: true,
    primaryHex: '#BE123C',
    secondaryHex: '#9F1239',
    softHex: '#FFE4E6',
    themeColor: '#BE123C',
  },
  {
    id: 'graphite',
    label: 'Graphite',
    description: 'Ardoise sobre et pure',
    premiumOnly: true,
    primaryHex: '#334155',
    secondaryHex: '#1E293B',
    softHex: '#F1F5F9',
    themeColor: '#334155',
  },
];

export function isAppThemeId(value: unknown): value is AppThemeId {
  return (
    value === 'emerald' ||
    value === 'ocean' ||
    value === 'royal' ||
    value === 'amber' ||
    value === 'rose' ||
    value === 'graphite'
  );
}

export function getAppThemeMeta(themeId?: AppThemeId): AppThemeDefinition {
  return APP_THEMES.find((t) => t.id === themeId) ?? APP_THEMES[0];
}
