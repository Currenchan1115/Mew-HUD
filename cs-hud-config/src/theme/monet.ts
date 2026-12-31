import { hexFromArgb } from '@material/material-color-utilities'
import { generateMonetTheme } from './engines/monetStyles'
import {
  DEFAULT_SOURCE,
  extractThemeSources,
  persistSources,
  readPersistedSources,
  waitForImage,
} from './extract'
import { commitThemeCss } from './serialize'
import type {
  AppliedThemeSnapshot,
  ColorMode,
  ContrastLevel,
  DashboardTheme,
  DynamicPaletteSnapshot,
  GeneratedTheme,
  MonetStyle,
  ThemeRequest,
  ThemeSources,
} from './types'

export type {
  AppliedThemeSnapshot,
  ColorMode,
  ContrastLevel,
  DashboardTheme,
  DynamicPaletteSnapshot,
  MonetStyle,
  ThemeSourceMode,
  ThemeSources,
} from './types'

let cachedRequestKey = ''
let cachedThemePromise: Promise<GeneratedTheme & { previewSources: ThemeSources }> | null = null
let applyVersion = 0

function compactKey(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function normalizeMonetStyle(value: unknown): MonetStyle {
  if (value === 'cmf-2026' || value === 'tonal-spot' || value === 'vibrant' || value === 'expressive' || value === 'fruit-salad') {
    return value
  }
  if (value === 'expressive-2025') return 'expressive'
  return 'cmf-2026'
}

export function automaticContrastLevel(forcedColors: boolean, prefersMoreContrast: boolean): ContrastLevel {
  if (forcedColors) return 'high'
  if (prefersMoreContrast) return 'medium'
  return 'standard'
}

export function detectAutomaticContrastLevel(): ContrastLevel {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'standard'
  return automaticContrastLevel(
    window.matchMedia('(forced-colors: active)').matches,
    window.matchMedia('(prefers-contrast: more)').matches,
  )
}

function themeForRequest(
  dynamicColor: boolean,
  dataUrl: string,
  sourceHint: string,
  contrast: ContrastLevel,
  style: MonetStyle,
) {
  const imageKey = dynamicColor && dataUrl ? (sourceHint || compactKey(dataUrl)) : '__default__'
  const requestKey = `${imageKey}:${contrast}:${style}`
  if (cachedThemePromise && cachedRequestKey === requestKey) return cachedThemePromise

  cachedRequestKey = requestKey
  const persisted = dynamicColor && dataUrl ? readPersistedSources(imageKey) : null
  const resolveSources: Promise<ThemeSources> = persisted
    ? Promise.resolve(persisted)
    : dynamicColor && dataUrl
      ? waitForImage(dataUrl)
          .then(extractThemeSources)
          .then(sources => {
            persistSources(imageKey, sources)
            return sources
          })
          .catch(() => [DEFAULT_SOURCE] as ThemeSources)
      : Promise.resolve([DEFAULT_SOURCE])

  cachedThemePromise = resolveSources.then(sources => ({
    ...generateMonetTheme({ style, contrast, sources }),
    // Single-source styles omit the second seed. Keep it for the CMF swatch.
    previewSources: sources,
  }))
  return cachedThemePromise
}

export async function applyDashboardTheme(
  theme: DashboardTheme,
  dynamicColor: boolean,
  dataUrl: string,
  colorMode: ColorMode = 'dark',
  sourceHint = '',
  contrast: ContrastLevel = 'standard',
  style: MonetStyle = 'cmf-2026',
): Promise<AppliedThemeSnapshot | null> {
  const root = document.documentElement
  const requestVersion = ++applyVersion
  root.dataset.dashboardTheme = theme
  if (theme === 'archive') {
    root.dataset.colorMode = colorMode
    return null
  }

  const generated = await themeForRequest(
    dynamicColor,
    dataUrl,
    sourceHint,
    contrast,
    style,
  )
  if (requestVersion !== applyVersion || root.dataset.dashboardTheme !== 'md3-monet') return null
  return { ...commitThemeCss(root, generated, colorMode, contrast), previewSources: generated.previewSources }
}

export function readDynamicPalette(target: HTMLElement = document.documentElement): DynamicPaletteSnapshot {
  const styles = getComputedStyle(target)
  const read = (name: string) => styles.getPropertyValue(name).trim() || '#777970'
  const style = normalizeMonetStyle(target.dataset.monetStyle)
  return {
    style,
    source: read('--md-ref-source-color'),
    tertiarySource: styles.getPropertyValue('--md-ref-tertiary-source-color').trim(),
    primary: read('--md-sys-color-primary'),
    secondary: read('--md-sys-color-secondary'),
    tertiary: read('--md-sys-color-tertiary'),
    primaryContainer: read('--md-sys-color-primary-container'),
    surface: read('--md-sys-color-surface'),
    neutral: read('--md-ref-palette-neutral-50'),
    neutralVariant: read('--md-ref-palette-neutral-variant-50'),
  }
}

export function sourceHex(source: number) {
  return hexFromArgb(source)
}
