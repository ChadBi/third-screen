import type { ThemeMode } from './model'

/** 与 src/styles/tokens.css 保持一致，用于对比度校验。 */
export const THEME_BG: Record<ThemeMode, string> = {
  'dorm-night': '#0B0E13',
  'home-warm': '#F6F1E7',
  'desk-cool': '#0F1210',
}
