import { Blend, Cam16, Hct, QuantizerCelebi, Score, TonalPalette, argbFromHex, argbFromRgb, hexFromArgb } from '@material/material-color-utilities'
import { generateMonetTheme } from './engines/monetStyles'

const FALLBACK_COLOR = '#777970'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function teamPrimary(value?: string, tone?: number) {
  if (!/^#[0-9a-f]{6}$/i.test(value || '')) return null
  const source = Hct.fromInt(argbFromHex(value!))
  const dislikedYellowGreen = source.hue >= 90 && source.hue <= 111 && source.chroma > 16
  const chroma = source.chroma < 8 ? 0 : clamp(source.chroma * 0.9, 20, dislikedYellowGreen ? 40 : 56)
  const primaryTone = clamp(tone ?? source.tone, 56, 64)
  return hexFromArgb(TonalPalette.fromHueAndChroma(source.hue, chroma).tone(primaryTone)).toLowerCase()
}

export function createTeamPrimaryPair(ctValue?: string, tValue?: string) {
  if (!/^#[0-9a-f]{6}$/i.test(ctValue || '') || !/^#[0-9a-f]{6}$/i.test(tValue || '')) return null
  const ct = Hct.fromInt(argbFromHex(ctValue!))
  const t = Hct.fromInt(argbFromHex(tValue!))
  const hueDelta = Math.abs(ct.hue - t.hue)
  const colorsAreClose = Cam16.fromInt(ct.toInt()).distance(Cam16.fromInt(t.toInt())) < 12 || (
    Math.min(hueDelta, 360 - hueDelta) < 16 && Math.abs(ct.tone - t.tone) < 14
  )
  return { ct: teamPrimary(ctValue, colorsAreClose ? 64 : undefined)!, t: teamPrimary(tValue, colorsAreClose ? 56 : undefined)! }
}

const headerColors=new Map<number,string>()
export function createTeamLogoHeaderColor(primaryValue?: string, extractedColors: string[] = []) {
  const primary = /^#[0-9a-f]{6}$/i.test(primaryValue || '') ? primaryValue! : FALLBACK_COLOR
  const primaryArgb = argbFromHex(primary)
  const extracted = extractedColors
    .filter(color => /^#[0-9a-f]{6}$/i.test(color))
    .map(color => Hct.fromInt(argbFromHex(color)))
  const logoSource = extracted.find(color => color.chroma >= 12) || extracted[0]
  const seed = Blend.harmonize(logoSource?.toInt() ?? primaryArgb, primaryArgb)
  const cached=headerColors.get(seed)
  if(cached)return cached
  const monet = generateMonetTheme({
    style: 'tonal-spot',
    contrast: 'standard',
    sources: [seed],
  })
  const color=hexFromArgb(monet.schemes.dark.primaryContainer).toLowerCase()
  if(headerColors.size>=96)headerColors.delete(headerColors.keys().next().value!)
  headerColors.set(seed,color)
  return color
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Unable to read team logo'))
    image.src = source
  })
}

function perceptuallyDistinct(colors: number[], desired: number) {
  const selected: number[] = []
  for (const color of colors) {
    const candidate = Hct.fromInt(color)
    const isDuplicate = selected.some(existing => {
      const current = Hct.fromInt(existing)
      const hueDelta = Math.abs(candidate.hue - current.hue)
      const hueDistance = Math.min(hueDelta, 360 - hueDelta)
      return hueDistance < 12 && Math.abs(candidate.tone - current.tone) < 14
    })
    if (!isDuplicate) selected.push(color)
    if (selected.length === desired) break
  }
  return selected
}

// The local upload endpoint assigns a new filename on every replacement.
// Keep only small colour arrays, never the Image, canvas, or temporary data URLs.
const palettes=new Map<string,Promise<string[]>>()
export async function extractTeamLogoColors(source: string, desired = 4) {
  if(!/^http:\/\/localhost:3000\/team-logos\/team_[a-z0-9]+\.png$/i.test(source))
    return readPalette(source,desired)
  const key=desired+':'+source
  let task=palettes.get(key)
  if(!task){
    task=readPalette(source,desired)
    task.catch(()=>{if(palettes.get(key)===task)palettes.delete(key)})
  }
  palettes.delete(key)
  palettes.set(key,task)
  if(palettes.size>48)palettes.delete(palettes.keys().next().value!)
  return [...await task]
}

async function readPalette(source:string, desired:number) {
  if (!source) return [FALLBACK_COLOR]

  const image = await loadImage(source)
  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  const longestSide = Math.max(naturalWidth, naturalHeight, 1)
  const scale = Math.min(1, 192 / longestSide)
  const width = Math.max(1, Math.round(naturalWidth * scale))
  const height = Math.max(1, Math.round(naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return [FALLBACK_COLOR]
  context.clearRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)

  const bytes = context.getImageData(0, 0, width, height).data
  const pixels: number[] = []
  for (let index = 0; index < bytes.length; index += 4) {
    if (bytes[index + 3] < 72) continue
    pixels.push(argbFromRgb(bytes[index], bytes[index + 1], bytes[index + 2]))
  }
  if (!pixels.length) return [FALLBACK_COLOR]

  const quantized = QuantizerCelebi.quantize(pixels, 64)
  const chromatic = new Map<number, number>()
  let chromaticPopulation = 0
  for (const [color, population] of quantized) {
    const hct = Hct.fromInt(color)
    if (hct.chroma < 6 || hct.tone < 8 || hct.tone > 94) continue
    chromatic.set(color, population)
    chromaticPopulation += population
  }

  // A tiny accent should not overrule a genuinely monochrome logo.
  const useChromatic = chromaticPopulation / pixels.length >= 0.018
  const sourceMap = useChromatic ? chromatic : quantized
  const ranked = Score.score(sourceMap, {
    desired: Math.max(desired * 2, 8),
    fallbackColorARGB: argbFromRgb(119, 121, 112),
    filter: useChromatic,
  })
  const distinct = perceptuallyDistinct(ranked, desired)

  return distinct.map(color => {
    const hct = Hct.fromInt(color)
    if (hct.chroma >= 6) return hexFromArgb(color).toLowerCase()
    const neutral = Hct.from(hct.hue, Math.min(hct.chroma, 6), Math.min(64, Math.max(42, hct.tone)))
    return hexFromArgb(neutral.toInt()).toLowerCase()
  })
}
