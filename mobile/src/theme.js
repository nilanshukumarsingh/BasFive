import { Platform, StatusBar } from 'react-native';

// Consistent safe-area spacing so content never touches the clock/notch/network bar
export const SAFE_TOP =
  Platform.OS === 'android'
    ? (StatusBar.currentHeight || 36) + 12
    : Platform.OS === 'ios'
    ? 52
    : 22;

export const SAFE_BOTTOM =
  Platform.OS === 'android' ? 42 : Platform.OS === 'ios' ? 28 : 16;

// Sleek Obsidian Dark Palette
export const darkColors = {
  bg: '#0c0d10',
  backdrop: '#060709',
  surface: '#14161c',
  surface2: '#1b1e26',
  border: 'rgba(255,255,255,0.09)',
  borderStrong: 'rgba(255,255,255,0.16)',

  text: '#f4f5f7',
  textSecondary: '#cbd5e1',
  muted: '#8b92a1',

  vermilion: '#f2652b',
  vermilionSoft: 'rgba(242,101,43,0.14)',
  vermilionBorder: 'rgba(242,101,43,0.38)',

  emerald: '#10b981',
  emeraldSoft: 'rgba(16,185,129,0.15)',
  emeraldBorder: 'rgba(16,185,129,0.35)',

  amber: '#f59e0b',
  amberSoft: 'rgba(245,158,11,0.15)',
  amberBorder: 'rgba(245,158,11,0.35)',

  danger: '#ef4444',
  dangerSoft: 'rgba(239,68,68,0.15)',
  dangerBorder: 'rgba(239,68,68,0.35)',
};

// Cute Warm Cream / Peach-Milk Light Palette
export const lightColors = {
  bg: '#FFF8F3',
  backdrop: '#F3EAE3',
  surface: '#FFFFFF',
  surface2: '#FBEFE6',
  border: '#EEDFD4',
  borderStrong: '#E2CBBC',

  text: '#1F1815',
  textSecondary: '#4E413B',
  muted: '#86736A',

  vermilion: '#F05D23',
  vermilionSoft: '#FFF0E8',
  vermilionBorder: '#FBCAB3',

  emerald: '#0B8F63',
  emeraldSoft: '#E8FBF3',
  emeraldBorder: '#AEE8CE',

  amber: '#C46D09',
  amberSoft: '#FFF6E5',
  amberBorder: '#F8D89E',

  danger: '#D63D3D',
  dangerSoft: '#FDEEEE',
  dangerBorder: '#F5C2C2',
};

// Default mutable export (kept synced by ThemeProvider for existing imports)
export const colors = { ...darkColors };

export function applyThemePalette(mode) {
  const src = mode === 'light' ? lightColors : darkColors;
  Object.assign(colors, src);
}

export function getWaitTone(mins) {
  if (mins <= 10) return { fg: colors.emerald, bg: colors.emeraldSoft, label: 'Fast' };
  if (mins <= 20) return { fg: colors.amber, bg: colors.amberSoft, label: 'Moderate' };
  return { fg: colors.vermilion, bg: colors.vermilionSoft, label: 'Busy' };
}

export function getCategoryTag(category = '') {
  const c = category.toLowerCase();
  if (c.includes('salon') || c.includes('barber')) return 'SL';
  if (c.includes('clinic') || c.includes('dental')) return 'CL';
  if (c.includes('canteen') || c.includes('food')) return 'CN';
  if (c.includes('repair')) return 'RP';
  return 'B5';
}
