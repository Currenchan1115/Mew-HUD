import {
  Hct,
  SchemeExpressive,
  SchemeFruitSalad,
  SchemeTonalSpot,
  SchemeVibrant,
} from '@material/material-color-utilities'
import { Hct as Hct2026 } from '../../vendor/material-color-utilities-5b3618b/hct/hct.js'
import { SchemeCmf } from '../../vendor/material-color-utilities-5b3618b/scheme/scheme_cmf.js'
import { readSchemePalettes, readSchemeRoles } from '../roles'
import type { ColorMode, GeneratedTheme, MonetStyle, ThemeRequest } from '../types'

const CONTRAST_VALUE = { standard: 0, medium: 0.5, high: 1 } as const

function createScheme(style: MonetStyle, source: Hct, mode: ColorMode, contrast: number) {
  const isDark = mode === 'dark'
  switch (style) {
    case 'tonal-spot':
      return new SchemeTonalSpot(source, isDark, contrast, '2025', 'phone')
    case 'vibrant':
      return new SchemeVibrant(source, isDark, contrast, '2025', 'phone')
    case 'expressive':
      return new SchemeExpressive(source, isDark, contrast, '2025', 'phone')
    case 'fruit-salad':
      // MCU currently defines Fruit Salad with the 2021 palette and role rules.
      return new SchemeFruitSalad(source, isDark, contrast, '2021', 'phone')
    case 'cmf-2026':
      throw new Error('CMF 2026 requires its pinned multi-source constructor')
  }
}

function cmfSources(sources: ThemeRequest['sources']) {
  return sources.filter((source): source is number => typeof source === 'number').map(source => Hct2026.fromInt(source))
}

// Compute only the three visible roles, without building five full token sheets.
export function previewScheme({style, contrast, sources}: ThemeRequest, mode: ColorMode) {
  const scheme = style === 'cmf-2026'
    ? new SchemeCmf(cmfSources(sources), mode === 'dark', CONTRAST_VALUE[contrast], '2026', 'phone')
    : createScheme(style, Hct.fromInt(sources[0]), mode, CONTRAST_VALUE[contrast])
  return [scheme.primary, scheme.primaryContainer, scheme.tertiary]
}

export function generateMonetTheme(request: ThemeRequest): GeneratedTheme {
  const contrast = CONTRAST_VALUE[request.contrast]
  if (request.style === 'cmf-2026') {
    const sourceHcts = cmfSources(request.sources)
    const light = new SchemeCmf(sourceHcts, false, contrast, '2026', 'phone')
    const dark = new SchemeCmf(sourceHcts, true, contrast, '2026', 'phone')
    return {
      style: request.style,
      specVersion: '2026',
      sources: request.sources,
      schemes: {
        light: readSchemeRoles(light),
        dark: readSchemeRoles(dark),
      },
      palettes: {
        light: readSchemePalettes(light),
        dark: readSchemePalettes(dark),
      },
    }
  }

  const source = Hct.fromInt(request.sources[0])
  const light = createScheme(request.style, source, 'light', contrast)
  const dark = createScheme(request.style, source, 'dark', contrast)

  return {
    style: request.style,
    specVersion: request.style === 'fruit-salad' ? '2021' : '2025',
    sources: [request.sources[0]],
    schemes: {
      light: readSchemeRoles(light),
      dark: readSchemeRoles(dark),
    },
    palettes: {
      light: readSchemePalettes(light),
      dark: readSchemePalettes(dark),
    },
  }
}
