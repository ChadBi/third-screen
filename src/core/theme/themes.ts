import type { Density } from '../spec/types'

/**
 * 主题注册表：新增主题只加一条数据，不再改 CSS 里的固定三块。
 * 渲染层把 `tokens` 生成为 `[data-theme="id"]` 的语义令牌，
 * 主题切换只改根节点属性，不触发 React 重渲染。
 */
export interface ThemeManifest {
  id: string
  title: string
  appearance: 'light' | 'dark'
  tokens: {
    bg: string
    surface: string
    surface2: string
    text: string
    muted: string
    border: string
    accent: string
    accentContrast: string
    danger: string
    warn: string
    success: string
  }
  /** AI 只能从候选里选强调色；手动模式允许任意 hex，但仍校验对比度。 */
  accents: string[]
  tags: string[]
}

export const THEMES: ThemeManifest[] = [
  {
    id: 'dorm-night',
    title: '宿舍夜',
    appearance: 'dark',
    tokens: {
      bg: '#0B0E13',
      surface: '#141A23',
      surface2: '#1D2530',
      text: '#E8EDF5',
      muted: '#8B96A8',
      border: '#2A3340',
      accent: '#7DD3FC',
      accentContrast: '#06202B',
      danger: '#F87171',
      warn: '#FBBF24',
      success: '#4ADE80',
    },
    accents: ['#7DD3FC', '#A3E635', '#FBCFE8', '#FDE68A', '#C4B5FD'],
    tags: ['dorm', 'night', 'default'],
  },
  {
    id: 'home-warm',
    title: '暖家',
    appearance: 'light',
    tokens: {
      bg: '#F6F1E7',
      surface: '#FFFBF3',
      surface2: '#F1E8D8',
      text: '#2B2620',
      muted: '#6F6557',
      border: '#DDD2BF',
      accent: '#A34A08',
      accentContrast: '#FFF7ED',
      danger: '#B91C1C',
      warn: '#92400E',
      success: '#15803D',
    },
    accents: ['#A34A08', '#7C2D12', '#166534', '#1E3A8A', '#6B21A8'],
    tags: ['home', 'warm'],
  },
  {
    id: 'desk-cool',
    title: '冷工位',
    appearance: 'dark',
    tokens: {
      bg: '#0F1210',
      surface: '#171C19',
      surface2: '#202720',
      text: '#E6EFE8',
      muted: '#8A9A90',
      border: '#2A352D',
      accent: '#A3E635',
      accentContrast: '#101A06',
      danger: '#F87171',
      warn: '#FBBF24',
      success: '#4ADE80',
    },
    accents: ['#A3E635', '#7DD3FC', '#FDE68A', '#F9A8D4', '#C4B5FD'],
    tags: ['desk', 'focus'],
  },
  {
    id: 'midnight',
    title: '午夜',
    appearance: 'dark',
    tokens: {
      bg: '#05070C',
      surface: '#0D1219',
      surface2: '#161E28',
      text: '#F2F5FA',
      muted: '#9AA6B8',
      border: '#232D3B',
      accent: '#93C5FD',
      accentContrast: '#04121F',
      danger: '#FB7185',
      warn: '#FCD34D',
      success: '#6EE7B7',
    },
    accents: ['#93C5FD', '#A7F3D0', '#FDE68A', '#FBCFE8', '#DDD6FE'],
    tags: ['night', 'quiet'],
  },
  {
    id: 'paper',
    title: '纸张',
    appearance: 'light',
    tokens: {
      bg: '#FAFAF7',
      surface: '#FFFFFF',
      surface2: '#F0F0EA',
      text: '#1C1B19',
      muted: '#6B675F',
      border: '#DCDCD2',
      accent: '#1D4ED8',
      accentContrast: '#F8FAFF',
      danger: '#B91C1C',
      warn: '#92400E',
      success: '#15803D',
    },
    accents: ['#1D4ED8', '#166534', '#9A3412', '#6B21A8', '#0F172A'],
    tags: ['light', 'note'],
  },
  {
    id: 'mono',
    title: '单色',
    appearance: 'dark',
    tokens: {
      bg: '#141414',
      surface: '#1D1D1D',
      surface2: '#272727',
      text: '#F5F5F5',
      muted: '#A3A3A3',
      border: '#333333',
      accent: '#E5E5E5',
      accentContrast: '#141414',
      danger: '#FCA5A5',
      warn: '#FDE68A',
      success: '#A7F3D0',
    },
    accents: ['#E5E5E5', '#D4D4D4', '#FCA5A5', '#A7F3D0', '#BFDBFE'],
    tags: ['minimal', 'focus'],
  },
  {
    id: 'high-contrast',
    title: '高对比',
    appearance: 'dark',
    tokens: {
      bg: '#000000',
      surface: '#0A0A0A',
      surface2: '#141414',
      text: '#FFFFFF',
      muted: '#D4D4D4',
      border: '#3D3D3D',
      accent: '#FFD400',
      accentContrast: '#000000',
      danger: '#FF5C5C',
      warn: '#FFD400',
      success: '#7CFF6B',
    },
    accents: ['#FFD400', '#00E5FF', '#FF5C5C', '#7CFF6B', '#FFFFFF'],
    tags: ['accessibility', 'kiosk'],
  },
  {
    id: 'sepia',
    title: '旧纸',
    appearance: 'light',
    tokens: {
      bg: '#F4ECD8',
      surface: '#FBF5E6',
      surface2: '#EADFC6',
      text: '#33291C',
      muted: '#6E5C44',
      border: '#D8C8A8',
      accent: '#8C3B00',
      accentContrast: '#FFF6E8',
      danger: '#A21D1D',
      warn: '#8A4B00',
      success: '#14532D',
    },
    accents: ['#8C3B00', '#14532D', '#1E3A8A', '#5B21B6', '#3F2A14'],
    tags: ['warm', 'reading'],
  },
]

export const THEME_IDS = THEMES.map((theme) => theme.id)

export function themeById(id: string): ThemeManifest | null {
  return THEMES.find((theme) => theme.id === id) ?? null
}

export function hasTheme(id: string): boolean {
  return themeById(id) !== null
}

/** 密度只影响间距与基础字号，不改变信息层级。 */
export const DENSITY_SCALE: Record<Density, { space: number; font: number }> = {
  compact: { space: 0.85, font: 0.92 },
  comfortable: { space: 1, font: 1 },
  spacious: { space: 1.18, font: 1.06 },
}

function tokensToCss(tokens: ThemeManifest['tokens']): string {
  return [
    `--bg:${tokens.bg}`,
    `--surface:${tokens.surface}`,
    `--surface-2:${tokens.surface2}`,
    `--text:${tokens.text}`,
    `--muted:${tokens.muted}`,
    `--border:${tokens.border}`,
    `--accent:${tokens.accent}`,
    `--accent-contrast:${tokens.accentContrast}`,
    `--danger:${tokens.danger}`,
    `--warn:${tokens.warn}`,
    `--success:${tokens.success}`,
  ].join(';')
}

/** 由注册表生成 CSS，新增主题无需再改样式文件。 */
export function buildThemeCss(): string {
  return THEMES.map(
    (theme) => `[data-theme='${theme.id}']{color-scheme:${theme.appearance};${tokensToCss(theme.tokens)}}`,
  ).join('\n')
}
