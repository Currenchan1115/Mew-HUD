import { Hct, QuantizerCelebi, Score, argbFromRgb } from '@material/material-color-utilities'
import type { ThemeSources } from './types'

export const DEFAULT_SOURCE = 0xff536675
const CACHE_VERSION = 4

function hueDifference(first: number, second: number) {
  return 180 - Math.abs(Math.abs(first - second) - 180)
}

export function selectThemeSources(ranked: number[]): ThemeSources {
  const primary = ranked[0] || DEFAULT_SOURCE
  const primaryHct = Hct.fromInt(primary)
  const candidates = ranked.slice(1).map((color, index) => {
    const hct = Hct.fromInt(color)
    const hueDistance = hueDifference(primaryHct.hue, hct.hue)
    return {
      color,
      chroma: hct.chroma,
      hueDistance,
      score: hct.chroma + hueDistance * 0.18 - index * 2,
    }
  })
  const expressive = candidates
    .filter(candidate => candidate.hueDistance >= 48 && candidate.chroma >= 24)
    .sort((first, second) => second.score - first.score)[0]
  const fallback = candidates.find(candidate => candidate.color !== primary && candidate.hueDistance >= 24)
  const tertiary = expressive?.color ?? fallback?.color
  return tertiary ? [primary, tertiary] : [primary]
}

function compactKey(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function cacheKey(sourceKey: string) {
  return `mew-theme-sources:v${CACHE_VERSION}:${compactKey(sourceKey)}`
}

export function readPersistedSources(sourceKey: string): ThemeSources | null {
  try {
    const raw = localStorage.getItem(cacheKey(sourceKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { primary?: number; tertiary?: number }
    if (!Number.isInteger(parsed.primary) || Number(parsed.primary) <= 0) return null
    return Number.isInteger(parsed.tertiary) && Number(parsed.tertiary) > 0
      ? [Number(parsed.primary), Number(parsed.tertiary)]
      : [Number(parsed.primary)]
  } catch {
    return null
  }
}

export function persistSources(sourceKey: string, sources: ThemeSources) {
  try {
    localStorage.setItem(cacheKey(sourceKey), JSON.stringify({ primary: sources[0], tertiary: sources[1] }))
  } catch {
    // Theme generation still works when storage is unavailable.
  }
}

export function waitForImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Background image could not be decoded'))
    image.src = dataUrl
  })
}

export function extractThemeSources(image: HTMLImageElement): ThemeSources {
  const maxSide = 192
  const sourceWidth = image.naturalWidth || image.width
  const sourceHeight = image.naturalHeight || image.height
  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight, 1))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return [DEFAULT_SOURCE]
  context.drawImage(image, 0, 0, width, height)

  const bytes = context.getImageData(0, 0, width, height).data
  const pixels: number[] = []
  const centerX = width / 2
  const centerY = height / 2
  for (let index = 0; index < bytes.length; index += 4) {
    if (bytes[index + 3] < 160) continue
    const pixel = index / 4
    const distance = Math.hypot((pixel % width) - centerX, Math.floor(pixel / width) - centerY) / Math.max(width, height)
    const color = argbFromRgb(bytes[index], bytes[index + 1], bytes[index + 2])
    const hct = Hct.fromInt(color)
    if (hct.tone < 8 || hct.tone > 94) continue
    pixels.push(color)
    if (distance < 0.24) pixels.push(color)
  }
  if (!pixels.length) return [DEFAULT_SOURCE]

  const ranked = Score.score(QuantizerCelebi.quantize(pixels, 128), {
    desired: 8,
    fallbackColorARGB: DEFAULT_SOURCE,
    filter: true,
  })
  return selectThemeSources(ranked)
}
