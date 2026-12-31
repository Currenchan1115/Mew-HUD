import { argbFromHex, hexFromArgb } from '@material/material-color-utilities'
import { describe, expect, it } from 'vitest'
import { generateMonetTheme, previewScheme } from './engines/monetStyles'
import { selectThemeSources } from './extract'
import {
  automaticContrastLevel,
  normalizeMonetStyle,
} from './monet'
import { COLOR_ROLES, PALETTE_ROLES, PALETTE_TONES } from './roles'
import { generateSemanticColors } from './semantic'
import { renderThemeCss } from './serialize'
import type { ColorMode, ContrastLevel, MonetStyle, ThemeRequest } from './types'

const MODES: ColorMode[] = ['light', 'dark']
const CONTRASTS: ContrastLevel[] = ['standard', 'medium', 'high']
const MONET_STYLES: MonetStyle[] = ['tonal-spot', 'vibrant', 'expressive', 'fruit-salad']
const STYLES: MonetStyle[] = ['cmf-2026', ...MONET_STYLES]
const SOURCE = argbFromHex('#4085af')
const TERTIARY_SOURCE = argbFromHex('#cf4c91')

const ROLE_PAIRS = [
  ['primary', 'onPrimary'],
  ['primaryContainer', 'onPrimaryContainer'],
  ['secondary', 'onSecondary'],
  ['secondaryContainer', 'onSecondaryContainer'],
  ['tertiary', 'onTertiary'],
  ['tertiaryContainer', 'onTertiaryContainer'],
  ['error', 'onError'],
  ['errorContainer', 'onErrorContainer'],
  ['surface', 'onSurface'],
  ['surfaceContainer', 'onSurface'],
  ['inverseSurface', 'inverseOnSurface'],
] as const

function channel(value: number) {
  const normalized = value / 255
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

function luminance(argb: number) {
  return 0.2126 * channel((argb >> 16) & 255) + 0.7152 * channel((argb >> 8) & 255) + 0.0722 * channel(argb & 255)
}

function contrast(first: number, second: number) {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

function request(style: MonetStyle, contrastLevel: ContrastLevel = 'standard'): ThemeRequest {
  return { style, contrast: contrastLevel, sources: [SOURCE, TERTIARY_SOURCE] }
}

function paletteSignature(style: MonetStyle, mode: ColorMode) {
  const palettes = generateMonetTheme(request(style)).palettes[mode]
  return ['primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant']
    .map(role => hexFromArgb(palettes[role as keyof typeof palettes][50]))
    .join(':')
}

describe('Material 3 Monet theme matrix', () => {
  it('keeps a vivid, hue-separated second source available for CMF', () => {
    const mutedPurple = argbFromHex('#694d67')
    const ranked = [SOURCE, mutedPurple, TERTIARY_SOURCE]
    expect(selectThemeSources(ranked)).toEqual([SOURCE, TERTIARY_SOURCE])
  })

  it.each(STYLES.flatMap(style => CONTRASTS.map(level => [style, level] as const)))(
    'generates complete %s roles and palettes at internal %s contrast',
    (style, contrastLevel) => {
      const theme = generateMonetTheme(request(style, contrastLevel))
      expect(theme.style).toBe(style)
      expect(theme.specVersion).toBe(style === 'cmf-2026' ? '2026' : style === 'fruit-salad' ? '2021' : '2025')
      for (const mode of MODES) {
        for (const role of COLOR_ROLES) {
          expect(Number.isInteger(theme.schemes[mode][role]), `${style}.${mode}.${role}`).toBe(true)
        }
        for (const paletteRole of PALETTE_ROLES) {
          for (const tone of PALETTE_TONES) {
            expect(Number.isInteger(theme.palettes[mode][paletteRole][tone]), `${style}.${mode}.${paletteRole}.${tone}`).toBe(true)
          }
        }
        for (const [background, foreground] of ROLE_PAIRS) {
          expect(
            contrast(theme.schemes[mode][background], theme.schemes[mode][foreground]),
            `${style}.${mode}.${background}/${foreground}`,
          ).toBeGreaterThanOrEqual(4.5)
        }
        expect(
          contrast(theme.schemes[mode].surface, theme.schemes[mode].outline),
          `${style}.${mode}.surface/outline`,
        ).toBeGreaterThanOrEqual(3)
      }
    },
  )

  it.each(STYLES)('resolves %s light and dark schemes independently', style => {
    const theme = generateMonetTheme(request(style))
    expect(theme.schemes.light).not.toEqual(theme.schemes.dark)
    expect(theme.palettes.light).not.toBe(theme.palettes.dark)
  })

  it('uses the official light/dark palette differences where the 2025 variant defines them', () => {
    for (const style of ['tonal-spot', 'expressive'] as const) {
      const theme = generateMonetTheme(request(style))
      expect(theme.palettes.light.primary[50]).not.toBe(theme.palettes.dark.primary[50])
    }
  })

  it.each(MODES)('builds four structurally distinct Monet palette sets in %s mode', mode => {
    expect(new Set(MONET_STYLES.map(style => paletteSignature(style, mode))).size).toBe(MONET_STYLES.length)
  })

  it('preserves CMF 2026 dual-source relationships while classic Monet styles stay single-source', () => {
    const cmf = generateMonetTheme(request('cmf-2026'))
    const expressive = generateMonetTheme(request('expressive'))
    expect(cmf.sources).toEqual([SOURCE, TERTIARY_SOURCE])
    expect(expressive.sources).toEqual([SOURCE])
    expect(cmf.schemes.light.primaryContainer).toBe(cmf.schemes.dark.primaryContainer)
    expect(cmf.schemes.light.tertiaryContainer).toBe(cmf.schemes.dark.tertiaryContainer)
    expect(cmf.schemes.light.primaryContainer).not.toBe(cmf.schemes.light.tertiaryContainer)
  })

  it('maps automatic contrast from system accessibility state, not saved preferences', () => {
    expect(automaticContrastLevel(false, false)).toBe('standard')
    expect(automaticContrastLevel(false, true)).toBe('medium')
    expect(automaticContrastLevel(true, false)).toBe('high')
    expect(automaticContrastLevel(true, true)).toBe('high')
  })

  it('normalizes current and legacy style identifiers', () => {
    expect(normalizeMonetStyle('vibrant')).toBe('vibrant')
    expect(normalizeMonetStyle('expressive-2025')).toBe('expressive')
    expect(normalizeMonetStyle('cmf-2026')).toBe('cmf-2026')
  })

  it.each(CONTRASTS.flatMap(level => MODES.map(mode => [level, mode] as const)))(
    'keeps domain semantic pairs accessible in internal %s contrast, %s mode',
    (contrastLevel, mode) => {
      const semantic = generateSemanticColors(SOURCE, mode, contrastLevel)
      for (const name of ['success', 'warning', 'danger', 'offline', 'ct', 't']) {
        const suffix = `${name.charAt(0).toUpperCase()}${name.slice(1)}`
        expect(contrast(argbFromHex(semantic[name]), argbFromHex(semantic[`on${suffix}`]))).toBeGreaterThanOrEqual(4.5)
        expect(contrast(argbFromHex(semantic[`${name}Container`]), argbFromHex(semantic[`on${suffix}Container`]))).toBeGreaterThanOrEqual(4.5)
      }
    },
  )

  it('serializes independent light and dark roles, palettes, and semantic colors', () => {
    const theme = generateMonetTheme(request('expressive'))
    const css = renderThemeCss(theme, 'standard')
    expect(css).toContain('[data-color-mode="light"]')
    expect(css).toContain('[data-color-mode="dark"]')
    expect(css).toContain(`--md-ref-palette-primary-50:${hexFromArgb(theme.palettes.light.primary[50])}`)
    expect(css).toContain(`--md-ref-palette-primary-50:${hexFromArgb(theme.palettes.dark.primary[50])}`)
    expect(css).toContain('--mew-sys-color-ct-container:')
    expect(css).toContain('--mew-sys-color-on-t-container:')
    expect(css).toContain('--md-sys-color-primary:')
  })
})

it('previews the applied palette for all styles in both display modes', () => {
  for (const style of STYLES) {
    const request: ThemeRequest = {style, contrast:'standard', sources:[SOURCE, TERTIARY_SOURCE]}
    const theme = generateMonetTheme(request)
    for (const mode of MODES) {
      const colors = theme.schemes[mode]
      expect(previewScheme(request,mode)).toEqual([colors.primary, colors.primaryContainer, colors.tertiary])
    }
  }
})
