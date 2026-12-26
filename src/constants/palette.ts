import type { FontFamily, StickyThemeId } from '../types/board';

export interface StickyThemeSpec {
  id: StickyThemeId;
  label: string;
  fill: string;
  border: string;
  fold: string;
  text: string;
  swatch: string;
}

export const STICKY_THEMES: Record<StickyThemeId, StickyThemeSpec> = {
  buttercup: {
    id: 'buttercup',
    label: 'Buttercup',
    fill: '#FEF3C7',
    border: '#E9CE7A',
    fold: '#F7DF8E',
    text: '#452C05',
    swatch: '#FDE047',
  },
  blush: {
    id: 'blush',
    label: 'Blush',
    fill: '#FFE4E6',
    border: '#F2B8C1',
    fold: '#FACBD2',
    text: '#4C0D1D',
    swatch: '#FDA4AF',
  },
  mint: {
    id: 'mint',
    label: 'Mint',
    fill: '#DCFCE7',
    border: '#A7DFBA',
    fold: '#BCF0CE',
    text: '#0C3B22',
    swatch: '#86EFAC',
  },
  sky: {
    id: 'sky',
    label: 'Sky',
    fill: '#E0F2FE',
    border: '#A3D3F4',
    fold: '#C2E4FC',
    text: '#0C3554',
    swatch: '#7DD3FC',
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    fill: '#EDE9FE',
    border: '#C8BDF4',
    fold: '#DDD5FC',
    text: '#2E1862',
    swatch: '#C4B5FD',
  },
  peach: {
    id: 'peach',
    label: 'Peach',
    fill: '#FFEDD5',
    border: '#F4C998',
    fold: '#FADAB5',
    text: '#4E2208',
    swatch: '#FDBA74',
  },
};

export const STICKY_THEME_LIST: StickyThemeSpec[] = [
  STICKY_THEMES.buttercup,
  STICKY_THEMES.blush,
  STICKY_THEMES.mint,
  STICKY_THEMES.sky,
  STICKY_THEMES.lavender,
  STICKY_THEMES.peach,
];

export const STROKE_COLORS: { color: string; label: string }[] = [
  { color: '#1E2430', label: 'Ink' },
  { color: '#475569', label: 'Slate' },
  { color: '#4F46E5', label: 'Indigo' },
  { color: '#0284C7', label: 'Ocean' },
  { color: '#059669', label: 'Emerald' },
  { color: '#D97706', label: 'Amber' },
  { color: '#E11D48', label: 'Rose' },
  { color: '#7C3AED', label: 'Violet' },
];

export const SHAPE_FILL_COLORS: { color: string; label: string }[] = [
  { color: 'transparent', label: 'None' },
  { color: '#FFFFFF', label: 'White' },
  { color: '#EEF2FF', label: 'Soft Indigo' },
  { color: '#E0F2FE', label: 'Soft Sky' },
  { color: '#DCFCE7', label: 'Soft Mint' },
  { color: '#FEF3C7', label: 'Soft Yellow' },
  { color: '#FFE4E6', label: 'Soft Rose' },
  { color: '#F3E8FF', label: 'Soft Violet' },
];

export const HIGHLIGHTER_COLORS: { color: string; label: string }[] = [
  { color: '#FDE047', label: 'Sun' },
  { color: '#6EE7B7', label: 'Mint' },
  { color: '#7DD3FC', label: 'Sky' },
  { color: '#F9A8D4', label: 'Pink' },
  { color: '#FDBA74', label: 'Coral' },
  { color: '#C4B5FD', label: 'Lilac' },
];

export const PRESENCE_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
];

export const STROKE_WIDTH_PRESETS = [2, 4, 7, 12];
export const HIGHLIGHTER_WIDTH_PRESETS = [14, 22, 32, 44];
export const FONT_SIZE_PRESETS = [14, 18, 24, 34, 48];

export const FONT_FAMILY_CSS: Record<FontFamily, string> = {
  sans: '"Plus Jakarta Sans", Inter, system-ui, -apple-system, sans-serif',
  hand: 'Caveat, "Segoe Print", "Bradley Hand", cursive',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
};

/**
 * Automatically adjusts default dark/white inks and pure white fills so boards
 * stay legible and harmonious across Light, Warm Paper, and Dark themes
 * without mutating the user's saved colors.
 */
export function resolveAdaptiveColor(
  color: string,
  theme: 'light' | 'dark' | 'paper',
  kind: 'stroke' | 'text',
): string {
  const lower = color.toLowerCase();
  if (theme === 'dark') {
    if (
      lower === '#1e2430' ||
      lower === '#000000' ||
      lower === '#0f172a' ||
      lower === '#111827' ||
      lower === '#1e293b'
    ) {
      return kind === 'text' ? '#F1F5F9' : '#E2E8F0';
    }
    if (lower === '#334155' || lower === '#475569') {
      return '#CBD5E1';
    }
    return color;
  }

  if (theme === 'paper') {
    if (lower === '#1e2430' || lower === '#000000' || lower === '#0f172a') {
      return '#2C241B';
    }
    if (lower === '#ffffff' || lower === '#fff') {
      return '#2C241B';
    }
    if (lower === '#475569') {
      return '#6B5D4D';
    }
    return color;
  }

  // Light theme: ensure pure white strokes don't disappear against light canvas
  if (lower === '#ffffff' || lower === '#fff') {
    return kind === 'stroke' ? '#1E2430' : color;
  }
  return color;
}

export function resolveAdaptiveFill(
  fillColor: string,
  theme: 'light' | 'dark' | 'paper',
): string {
  if (fillColor === 'transparent') return fillColor;
  const lower = fillColor.toLowerCase();
  if (theme === 'dark' && (lower === '#ffffff' || lower === '#fff')) {
    return '#1E2433';
  }
  if (theme === 'paper' && (lower === '#ffffff' || lower === '#fff')) {
    return '#FFFDF7';
  }
  return fillColor;
}
