import { Hct, hexFromArgb } from '@material/material-color-utilities'
import { COLOR_ROLES, PALETTE_ROLES, PALETTE_TONES, tokenName } from './roles'
import { generateSemanticColors } from './semantic'
import type { AppliedThemeSnapshot, ColorMode, ContrastLevel, GeneratedTheme } from './types'

const STYLE_ID = 'mew-md3-color-roles'

// Some single-source palettes give both waves the same hue. Separate only the mark.
function waveSky({ primary, tertiary }: GeneratedTheme['palettes'][ColorMode]) {
  const sea = Hct.fromInt(primary[50])
  const sky = Hct.fromInt(tertiary[50])
  const delta = Math.abs(sea.hue - sky.hue)
  const separate = Math.min(delta, 360 - delta) < 30 || sky.chroma < 8
  return ([50, 60, 80] as const).map(tone => {
    const color = separate
      ? Hct.from(sea.hue + 68, Math.max(26, sky.chroma), tone).toInt()
      : tertiary[tone]
    return `--mew-wave-sky-${tone}:${hexFromArgb(color)}`
  })
}

function declarations(theme: GeneratedTheme, mode: ColorMode, contrast: ContrastLevel) {
  const colors = COLOR_ROLES.map(role => `--md-sys-color-${tokenName(role)}:${hexFromArgb(theme.schemes[mode][role])}`)
  const palettes = PALETTE_ROLES.flatMap(paletteRole => PALETTE_TONES.map(tone =>
    `--md-ref-palette-${tokenName(paletteRole)}-${tone}:${hexFromArgb(theme.palettes[mode][paletteRole][tone])}`,
  ))
  const semantic = Object.entries(generateSemanticColors(theme.sources[0], mode, contrast))
    .map(([role, value]) => `--mew-sys-color-${tokenName(role)}:${value}`)
  return [`color-scheme:${mode}`, ...colors, ...palettes, ...semantic, ...waveSky(theme.palettes[mode])].join(';')
}

export function renderThemeCss(theme: GeneratedTheme, contrast: ContrastLevel) {
  return `:root[data-dashboard-theme="md3-monet"][data-color-mode="light"]{${declarations(theme, 'light', contrast)}}` +
    `:root[data-dashboard-theme="md3-monet"][data-color-mode="dark"]{${declarations(theme, 'dark', contrast)}}`
}

export function commitThemeCss(
  root: HTMLElement,
  generated: GeneratedTheme,
  mode: ColorMode,
  contrast: ContrastLevel,
): AppliedThemeSnapshot {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = renderThemeCss(generated, contrast)

  root.style.setProperty('--md-ref-source-color', hexFromArgb(generated.sources[0]))
  root.style.setProperty('--md-ref-tertiary-source-color', generated.sources[1] ? hexFromArgb(generated.sources[1]) : '')
  root.dataset.monetStyle = generated.style
  root.dataset.themeContrast = contrast
  root.dataset.colorMode = mode

  const computed = getComputedStyle(root)
  const roles = Object.fromEntries(COLOR_ROLES.map(role => [role, computed.getPropertyValue(`--md-sys-color-${tokenName(role)}`).trim()]))
  return {
    style: generated.style,
    specVersion: generated.specVersion,
    source: hexFromArgb(generated.sources[0]),
    tertiarySource: generated.sources[1] ? hexFromArgb(generated.sources[1]) : '',
    mode,
    contrast,
    roles,
  }
}
