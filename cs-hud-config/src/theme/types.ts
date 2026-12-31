import type { ColorRole, PaletteRole, PaletteTone } from './roles'

export type DashboardTheme = 'md3-monet' | 'archive'
export type ColorMode = 'light' | 'dark'
export type ContrastLevel = 'standard' | 'medium' | 'high'
export type MonetStyle = 'cmf-2026' | 'tonal-spot' | 'vibrant' | 'expressive' | 'fruit-salad'
export type ThemeSourceMode = 'default' | 'wallpaper' | 'manual'
export type ThemeSources = [primary: number, tertiary?: number]

export type ThemeRequest = {
  style: MonetStyle
  contrast: ContrastLevel
  sources: ThemeSources
}

export type GeneratedTheme = {
  style: MonetStyle
  specVersion: '2021' | '2025' | '2026'
  sources: ThemeSources
  schemes: Record<ColorMode, Record<ColorRole, number>>
  palettes: Record<ColorMode, Record<PaletteRole, Record<PaletteTone, number>>>
}

export type AppliedThemeSnapshot = {
  previewSources?: ThemeSources
  style: MonetStyle
  specVersion: '2021' | '2025' | '2026'
  source: string
  tertiarySource: string
  mode: ColorMode
  contrast: ContrastLevel
  roles: Record<string, string>
}

export type DynamicPaletteSnapshot = {
  style: MonetStyle
  source: string
  tertiarySource: string
  primary: string
  secondary: string
  tertiary: string
  primaryContainer: string
  surface: string
  neutral: string
  neutralVariant: string
}
