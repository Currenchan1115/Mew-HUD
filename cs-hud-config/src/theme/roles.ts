export const COLOR_ROLES = [
  'background', 'onBackground', 'surface', 'surfaceDim', 'surfaceBright',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer',
  'surfaceContainerHigh', 'surfaceContainerHighest', 'onSurface',
  'surfaceVariant', 'onSurfaceVariant', 'inverseSurface', 'inverseOnSurface',
  'outline', 'outlineVariant', 'shadow', 'scrim', 'surfaceTint',
  'primary', 'primaryDim', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'primaryFixed', 'primaryFixedDim', 'onPrimaryFixed', 'onPrimaryFixedVariant',
  'inversePrimary', 'secondary', 'secondaryDim', 'onSecondary',
  'secondaryContainer', 'onSecondaryContainer', 'secondaryFixed',
  'secondaryFixedDim', 'onSecondaryFixed', 'onSecondaryFixedVariant',
  'tertiary', 'tertiaryDim', 'onTertiary', 'tertiaryContainer',
  'onTertiaryContainer', 'tertiaryFixed', 'tertiaryFixedDim',
  'onTertiaryFixed', 'onTertiaryFixedVariant', 'error', 'errorDim',
  'onError', 'errorContainer', 'onErrorContainer',
] as const

export const PALETTE_ROLES = [
  'primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant', 'error',
] as const

export const PALETTE_TONES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99, 100] as const

export type ColorRole = typeof COLOR_ROLES[number]
export type PaletteRole = typeof PALETTE_ROLES[number]
export type PaletteTone = typeof PALETTE_TONES[number]

const DIM_FALLBACKS: Partial<Record<ColorRole, ColorRole>> = {
  primaryDim: 'primary',
  secondaryDim: 'secondary',
  tertiaryDim: 'tertiary',
  errorDim: 'error',
}

export function tokenName(key: string) {
  return key
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
}

export function readSchemeRoles(scheme: object) {
  const source = scheme as Record<string, unknown>
  return Object.fromEntries(COLOR_ROLES.map(role => {
    const fallback = DIM_FALLBACKS[role]
    const value = source[role] ?? (fallback ? source[fallback] : undefined)
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Material color role ${role} did not resolve to a color`)
    }
    return [role, value]
  })) as Record<ColorRole, number>
}

export function readSchemePalettes(scheme: object) {
  const source = scheme as Record<string, unknown>
  return Object.fromEntries(PALETTE_ROLES.map(role => {
    const palette = source[`${role}Palette`] as { tone: (tone: number) => number } | undefined
    if (!palette) throw new Error(`Material palette ${role} is unavailable`)
    return [role, Object.fromEntries(PALETTE_TONES.map(tone => [tone, palette.tone(tone)]))]
  })) as Record<PaletteRole, Record<PaletteTone, number>>
}
