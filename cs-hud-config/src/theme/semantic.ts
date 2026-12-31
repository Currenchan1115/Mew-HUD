import { Blend, Hct, SchemeContent, argbFromHex, hexFromArgb } from '@material/material-color-utilities'
import type { ColorMode, ContrastLevel } from './types'

const CONTRAST_VALUE = { standard: 0, medium: 0.5, high: 1 } as const
const SEMANTIC_SEEDS = {
  success: '#2E7D32',
  warning: '#A66300',
  danger: '#BA1A1A',
  offline: '#665F5A',
  ct: '#4D78C9',
  t: '#B36B20',
} as const

type SemanticName = keyof typeof SEMANTIC_SEEDS
type SemanticColors = Record<string, string>

function titleCase(value: SemanticName) {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`
}

export function generateSemanticColors(
  source: number,
  mode: ColorMode,
  contrast: ContrastLevel,
): SemanticColors {
  const colors: SemanticColors = {}
  for (const [name, seed] of Object.entries(SEMANTIC_SEEDS) as [SemanticName, string][]) {
    const harmonized = Blend.harmonize(argbFromHex(seed), source)
    const scheme = new SchemeContent(
      Hct.fromInt(harmonized),
      mode === 'dark',
      CONTRAST_VALUE[contrast],
      '2025',
      'phone',
    )
    const suffix = titleCase(name)
    colors[name] = hexFromArgb(scheme.primary)
    colors[`on${suffix}`] = hexFromArgb(scheme.onPrimary)
    colors[`${name}Container`] = hexFromArgb(scheme.primaryContainer)
    colors[`on${suffix}Container`] = hexFromArgb(scheme.onPrimaryContainer)
  }
  return colors
}
