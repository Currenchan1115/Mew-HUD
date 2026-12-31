import { Hct } from '../../cs-hud-config/node_modules/@material/material-color-utilities/hct/hct.js';
import { Cam16 } from '../../cs-hud-config/node_modules/@material/material-color-utilities/hct/cam16.js';
import { TonalPalette } from '../../cs-hud-config/node_modules/@material/material-color-utilities/palettes/tonal_palette.js';
import { SchemeTonalSpot } from '../../cs-hud-config/node_modules/@material/material-color-utilities/scheme/scheme_tonal_spot.js';
import { SchemeVibrant } from '../../cs-hud-config/node_modules/@material/material-color-utilities/scheme/scheme_vibrant.js';
import { SchemeExpressive } from '../../cs-hud-config/node_modules/@material/material-color-utilities/scheme/scheme_expressive.js';
import { SchemeFruitSalad } from '../../cs-hud-config/node_modules/@material/material-color-utilities/scheme/scheme_fruit_salad.js';
import { argbFromHex, hexFromArgb } from '../../cs-hud-config/node_modules/@material/material-color-utilities/utils/string_utils.js';
import { argbFromRgb, labFromArgb } from '../../cs-hud-config/node_modules/@material/material-color-utilities/utils/color_utils.js';
import { QuantizerWu } from '../../cs-hud-config/node_modules/@material/material-color-utilities/quantize/quantizer_wu.js';
import { QuantizerCelebi } from '../../cs-hud-config/node_modules/@material/material-color-utilities/quantize/quantizer_celebi.js';
import { Score } from '../../cs-hud-config/node_modules/@material/material-color-utilities/score/score.js';
import { Hct as Hct2026 } from '../../cs-hud-config/src/vendor/material-color-utilities-5b3618b/hct/hct.ts';
import { SchemeCmf } from '../../cs-hud-config/src/vendor/material-color-utilities-5b3618b/scheme/scheme_cmf.ts';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHex(value) {
  const match = String(value || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1].length === 3
    ? match[1].split('').map(part => part + part).join('')
    : match[1];
  return `#${hex.toLowerCase()}`;
}

// The WebSocket HUD, preview and HLAE generator sample independently. Material's
// Wsmeans has a random initialization. For crests, keep its Wu starting colours
// and count pixels by nearest Lab centroid so every renderer ranks the same mark.
function logoHistogram(pixels) {
  const bins = new QuantizerWu().quantize(pixels,16);
  const centers = bins.map(labFromArgb);
  const unique = new Map();
  for (const pixel of pixels) unique.set(pixel,(unique.get(pixel)||0)+1);
  const counts = new Map();
  for (const [pixel,count] of unique) {
    const [l,a,b] = labFromArgb(pixel);
    let best = 0, distance = Infinity;
    for (let i=0;i<centers.length;i++) {
      const q = centers[i];
      const delta = (l-q[0])**2 + (a-q[1])**2 + (b-q[2])**2;
      if (delta < distance) { distance=delta; best=i; }
    }
    const id = bins[best];
    counts.set(id,(counts.get(id)||0)+count);
  }
  return counts;
}

/**
 * Extract source colors from an RGBA image using the same quantize/score path
 * used by Material's content-based dynamic color. The caller supplies pixels
 * as an RGBA byte array; transparent padding is ignored before quantization.
 */
function extractImageSeeds(rgba, teamLogo = false) {
  if (!rgba || typeof rgba.length !== 'number') return null;
  const pixels = [];
  const chromaticPixels = [];
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    const alpha = rgba[index + 3] / 255;
    if (alpha < 0.28) continue;
    const red = rgba[index];
    const green = rgba[index + 1];
    const blue = rgba[index + 2];
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const chroma = (max - min) / 255;
    const luminance = (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255;
    // Matte white/black padding is common in uploaded logos. Keep a neutral
    // fallback, but let genuine chromatic marks drive the theme when present.
    const matte = chroma < 0.08 && (luminance > 0.96 || luminance < 0.035);
    const weight = alpha * (0.35 + chroma * 1.8) * (matte ? 0.12 : 1);
    const repeats = Math.max(1, Math.min(7, Math.round(weight * 3)));
    for (let repeat = 0; repeat < repeats; repeat += 1) {
      const argb = argbFromRgb(red, green, blue);
      pixels.push(argb);
      if (!matte) chromaticPixels.push(argb);
    }
  }
  if (pixels.length === 0) return null;
  const samples = chromaticPixels.length >= 16 ? chromaticPixels : pixels;
  const quantized = teamLogo ? logoHistogram(samples) : QuantizerCelebi.quantize(samples,16);
  const ranked = Score.score(quantized, { desired: 4, filter: false });
  if (!ranked.length) return null;
  const primary = hexFromArgb(ranked[0]);
  const primaryHct = Hct.fromInt(ranked[0]);
  const secondaryArgb = ranked.slice(1).find((argb) => {
    const hct = Hct.fromInt(argb);
    return hct.chroma >= 12 && hueDistance(primaryHct.hue, hct.hue) >= 24 &&
      (!teamLogo || quantized.get(argb) >= samples.length * .025);
  });
  return {
    primary,
    secondary: secondaryArgb ? hexFromArgb(secondaryArgb) : null,
  };
}

function relativeLuminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(channel => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return (0.2126 * channels[0]) + (0.7152 * channels[1]) + (0.0722 * channels[2]);
}

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function hueDistance(a, b) {
  const delta = Math.abs(a - b);
  return Math.min(delta, 360 - delta);
}

// Only semantic foreground/background pairs that carry readable text or key
// icons are audited. Decorative trails, shadows and non-text fills are not
// treated as text contrast pairs.
function readableContrastAudit({ primary, onPrimary, soft, onSoft, dark, bright }) {
  return {
    onPrimary: contrastRatio(onPrimary, primary) >= 4.5,
    onSoft: contrastRatio(onSoft, soft) >= 4.5,
    brightOnDark: contrastRatio(bright, dark) >= 3,
  };
}

// Store only the resolved hex roles. Vertical cards cross a structured-clone boundary.
function rememberRamp(palette, ramp, separation = 0) {
  const neutral = ramp.chroma < 8;
  const hue = ramp.hue;
  // Orange needs a red bias under bright type. At the same tone, a fixed
  // golden hue clips to brown. Greens instead cool toward teal in shadow.
  const orange = clamp((hue - 30) / 29, 0, 1) * clamp((112 - hue) / 32, 0, 1);
  const warmth = clamp((hue - 30) * .72, 0, 38) * clamp((120 - hue) / 18, 0, 1);
  // Interpolate across hue families so dragging the custom picker cannot
  // make the surface jump from a warm tint to a cool one at the boundary.
  const stops = [[0,-16,16], [42,-14,15], [92,-14,6], [124,21,-9],
    [159,24,16], [194,24,8], [244,18,-12], [275,14,-18],
    [315,-18,7], [360,-16,16]];
  const n = stops.findIndex(([h],i) => i > 0 && h >= hue);
  const a = stops[n-1], bStop = stops[n];
  const u = (hue - a[0]) / (bStop[0] - a[0]);
  const shadow = a[1] + (bStop[1] - a[1]) * u - warmth * .79;
  const drift = a[2] + (bStop[2] - a[2]) * u - orange * 5;
  const energy = neutral ? 0 : clamp(ramp.chroma * 1.12, 33, 74);
  const swatch = (tone, chroma, offset = 0, spread = 0) =>
    hexFromArgb(Hct.from(hue + offset, neutral ? 0 : chroma, tone + spread * separation).toInt());
  const depth = Math.min(32, energy * .52);
  const b = {
    pool: swatch(20, depth * .63, shadow * 1.42, 2),
    dark: swatch(26, depth * .83, shadow * 1.15, 2),
    base: swatch(32, depth, shadow, 3),
    shade: swatch(38 + orange * 4, energy * (.68 + orange * .28), shadow * .85, 3),
    score: swatch(43, energy * .90, shadow * .54 - warmth * .2, 3),
    rim: swatch(55, energy, shadow * .3 - warmth * .25, 5),
    water: swatch(64, energy, -warmth * .53, 6),
    crest: swatch(75, energy * (.9 - orange * .14), drift - orange * 7, 7),
    light: swatch(80, energy * .86, drift * .5, 7),
    soft: swatch(87, energy * .61, drift * .4, 6),
    on: swatch(93, 16, drift * .4),
    paper: swatch(98, 8),
    panel: swatch(50 + orange * 3, Math.min(62, energy) + orange * 15, shadow * .17 - warmth * .52, 4),
    smoke: swatch(71, Math.min(30, energy * .48), 0, 6),
    glow: swatch(69, energy * 1.14, -warmth * .36, 8),
  };
  palette.broadcast = b;
  return palette;
}

function broadcastColors(palette) {
  return palette?.broadcast || null;
}

// Tuned for translucent dark broadcast surfaces. Columns are HCT tones, not RGB multipliers.
// Keep a common contrast budget but give each Material scheme its own light distribution.
const broadcastTones = {
  //               pool dark base shade score panel water crest light soft
  'cmf-2026':     [ 18,  25,  32,   37,   43,   54,   68,   78,   82,   88 ],
  'tonal-spot':   [ 24,  30,  35,   39,   43,   54,   72,   81,   85,   91 ],
  'vibrant':      [ 16,  22,  29,   36,   44,   57,   66,   77,   81,   88 ],
  'expressive':   [ 19,  24,  29,   35,   41,   52,   66,   78,   84,   90 ],
  'fruit-salad':  [ 21,  27,  33,   38,   43,   55,   69,   79,   83,   89 ],
};

function monetBroadcast(scheme, source, style, bias = 0) {
  const [pool,dark,base,shade,score,panel,water,crest,light,soft] = broadcastTones[style];
  const {primaryPalette:p, secondaryPalette:s, tertiaryPalette:t, neutralPalette:n,
    neutralVariantPalette:v} = scheme;
  const neutral = source.chroma < 8;
  const fruit = style === 'fruit-salad';
  const cmf = style === 'cmf-2026';
  const expressive = style === 'expressive';
  const vivid = style === 'vibrant';
  const calm = style === 'tonal-spot';
  // Fruit Salad rotates primary and secondary by -50 degrees. Its tertiary
  // retains the logo hue. Keep the rotation for the supporting surfaces.
  const identity = fruit ? t : p;
  // Material's primary tones are intended for broad UI surfaces. Recover
  // colour from the actual crest for narrow fills and small broadcast graphics.
  const energy = clamp(source.chroma,32,94);
  const chroma = calm ? p.chroma*.63+energy*.59 :
    vivid ? Math.max(p.chroma+14,energy) : cmf ? Math.max(54,energy*1.15) :
    expressive ? p.chroma*.68+energy*.82 : p.chroma*.74+energy*.58;
  // Compress warm hues into amber as the tone drops instead of turning yellow
  // into olive. On greens move the shadows a little towards emerald.
  const gold = clamp((source.hue-30)/50,0,1)*clamp((124-source.hue)/18,0,1);
  const mint = clamp((source.hue-130)/24,0,1)*clamp((216-source.hue)/42,0,1);
  const tilt = (vivid ? 47 : fruit ? 40 : expressive ? 30 : 35)*gold -
    (fruit ? 5 : expressive ? 14 : vivid ? 11 : 8)*mint;
  const accent = (offset, factor=1) => ({hue:identity.hue-tilt*offset,chroma:chroma*factor});
  const sample = (family, tone, limit=Infinity) => hexFromArgb(
    Hct.from(family.hue,neutral ? 0 : Math.min(family.chroma,limit),tone).toInt());
  const surface = (family, strength) => ({hue:family.hue,chroma:Math.max(family.chroma,strength)});
  // Yellow and green reach peak chroma higher in the gamut than reds and blues.
  // Offset the translucent fill before compositing, leaving the text tones alone.
  const lift = neutral ? 0 : gold * (vivid ? 16 : calm ? 7 : 10) +
    mint * (vivid ? 7 : calm ? 1 : 3);
  // Reds, purples and blues lose saturation rapidly above T60 in sRGB.
  const peak = vivid && !neutral ? 6 * (1 - Math.max(gold,mint)) : 0;
  const fillTone = Math.min(84, water + lift - peak + bias*7);
  const crestTone = Math.min(94, Math.max(fillTone + 9, crest + lift*.82 - peak*.65 + bias*6));
  const cast = expressive ? t : fruit ? s : cmf ? t : vivid ? s : v;
  const body = expressive ? s : fruit ? p : cmf ? s : vivid ? s : v;
  // Avoid murky olive in the team plate. Retain CMF's second colour and
  // Expressive's counter-hue, even for yellow crests.
  const backing = family => {
    if (fruit && mint) return {hue:family.hue + 25*mint, chroma:family.chroma};
    if (expressive || hueDistance(family.hue,source.hue) > 22 || !gold) return family;
    return {hue:family.hue-(calm ? 19 : 38)*gold, chroma:family.chroma};
  };
  const highlight = cmf ? surface(t,chroma*.89) : vivid ? surface(s,chroma*.95) :
    fruit ? {hue:identity.hue-15,chroma} : accent(.02,.91);
  // A single club retains the same tone offset on both sides of halftime.
  // Score backs carry small type, panels carry large numerals (4.5:1 / 3:1).
  return {
    pool:  sample(surface(expressive ? s : n,calm ? 9 : 16),pool+bias*3,18),
    dark:  sample(surface(backing(cast),calm ? 17 : 32),dark+bias*3,expressive ? 28 : 36),
    base:  sample(surface(backing(body),calm ? 21 : 36),base+bias*4,vivid ? 44 : 35),
    shade: sample(surface(backing(cmf ? t : expressive ? v : s),calm ? 23 : 38),shade+bias*3,vivid ? 52 : 40),
    score: sample(accent(1.14),score+bias*2),
    panel: sample(accent(1),Math.min(58,panel+bias*3)),
    rim:   sample(expressive || cmf ? t : s,panel+7+bias*4,60),
    water: sample(accent(.31),fillTone),
    crest: sample(highlight,crestTone),
    light: sample(accent(.18),light+bias*6),
    soft:  sample(accent(.1,.76),soft+bias*5,48),
    on:    sample(v,94,13),
    paper: sample(n,98,7),
    smoke: sample(accent(.25,.7),water+6+bias*6,41),
    glow:  sample(accent(.2,1.13),fillTone+3),
  };
}

function createMaterialPalette(source, style, options = {}) {
  const sourceArgb = argbFromHex(source);
  const sourceHct = Hct.fromInt(sourceArgb);
  const isDark = true;
  const contrast = 0;
  let scheme;
  if (style === 'cmf-2026') {
    const sources = [Hct2026.fromInt(sourceArgb)];
    if (options.secondarySource) {
      const secondaryArgb = argbFromHex(options.secondarySource);
      if (secondaryArgb !== sourceArgb) sources.push(Hct2026.fromInt(secondaryArgb));
    }
    scheme = new SchemeCmf(sources, isDark, contrast, '2026', 'phone');
  } else {
    scheme = style === 'tonal-spot'
      ? new SchemeTonalSpot(sourceHct, isDark, contrast, '2025', 'phone')
      : style === 'vibrant'
        ? new SchemeVibrant(sourceHct, isDark, contrast, '2025', 'phone')
        : style === 'expressive'
          ? new SchemeExpressive(sourceHct, isDark, contrast, '2025', 'phone')
          : new SchemeFruitSalad(sourceHct, isDark, contrast, '2021', 'phone');
  }
  const hex = value => hexFromArgb(value);
  const tone = (role, value) => hex(scheme[`${role}Palette`].tone(value));
  const primary = hex(scheme.primary);
  const onPrimary = hex(scheme.onPrimary);
  const secondary = hex(scheme.secondary);
  const onSecondary = hex(scheme.onSecondary);
  const secondaryContainer = hex(scheme.secondaryContainer);
  const onSecondaryContainer = hex(scheme.onSecondaryContainer);
  const soft = hex(scheme.primaryContainer);
  const onSoft = hex(scheme.onPrimaryContainer);
  const dark = hex(scheme.surfaceVariant);
  const generatedBright = onSoft;
  // Bright is used for HP/ammo text and equipment icons over the HUD's dark
  // layer. Keep the generated role when it is readable; otherwise use the
  // scheme's surface foreground rather than hand-tuning a raw color.
  const bright = contrastRatio(generatedBright, dark) >= 3
    ? generatedBright
    : hex(scheme.onSurface);
  // HUD semantics: the delayed HP trail belongs to the same team identity
  // family as the live HP fill; it is not a secondary status color.
  const trail = tone('primary', 70);
  // K/D and supporting stat surfaces are deliberately lower emphasis. CMF's
  // tertiary family can carry the logo's second scored color here, while the
  // other variants use their official secondary family.
  const stats = style === 'cmf-2026' ? tone('tertiary', 40) : tone('secondary', 40);
  return {
    broadcast: monetBroadcast(scheme, sourceHct, style, options.separation),
    primary,
    secondary,
    onSecondary,
    secondaryContainer,
    onSecondaryContainer,
    soft,
    dark,
    bg: hex(scheme.surface),
    trail,
    shadow: tone('neutralVariant', 24),
    stats,
    bright,
    outline: hex(scheme.outline),
    onPrimary,
    onSoft,
    iconFilter: onPrimary === '#000000' ? 'brightness(0)' : 'brightness(0) invert(1)',
    sourceTone: sourceHct.tone,
    source,
    secondarySource: options.secondarySource || null,
    contrastAudit: readableContrastAudit({ primary, onPrimary, soft, onSoft, dark, bright }),
    separationAdjusted: Boolean(options.separationAdjusted),
    style,
  };
}

function createPalette(value, options = {}) {
  const source = normalizeHex(value);
  if (!source) return null;

  const sourceHct = Hct.fromInt(argbFromHex(source));
  const style = Object.hasOwn(broadcastTones,options.style) ? options.style : 'mew';
  if (style !== 'mew') return createMaterialPalette(source, style, options);
  const isNeutral = sourceHct.chroma < 8;
  const isDislikedYellowGreen = sourceHct.hue >= 90 && sourceHct.hue <= 111 && sourceHct.chroma > 16;
  const accentChroma = isNeutral ? 0 : clamp(sourceHct.chroma, 26, isDislikedYellowGreen ? 43 : 65);
  const primaryTone = clamp(options.primaryTone ?? 62, 56, 64);
  const statsTone = 42;
  const shadowTone = 49;
  const family = scale => TonalPalette.fromHueAndChroma(sourceHct.hue, accentChroma * scale);
  const accent = family(1);
  const container = family(.46);
  const neutralVariant = family(.36);
  const neutral = family(.22);
  const trail = family(.78);
  const shadow = family(.94);
  const stats = family(.8);
  const color = (palette, tone) => hexFromArgb(palette.tone(tone));
  const primary = color(accent, primaryTone);
  const darkOnPrimary = color(neutral, 8);
  const lightOnPrimary = color(neutral, 98);
  const useDarkOnPrimary = contrastRatio(darkOnPrimary, primary) >= contrastRatio(lightOnPrimary, primary);
  let onPrimary = useDarkOnPrimary ? darkOnPrimary : lightOnPrimary;
  if (contrastRatio(onPrimary, primary) < 4.5) onPrimary = contrastRatio('#000000', primary) >= contrastRatio('#ffffff', primary) ? '#000000' : '#ffffff';
  return rememberRamp({
    primary, soft: color(container, 82), dark: color(neutralVariant, 29), bg: color(neutral, 21),
    trail: color(trail, 72), shadow: color(shadow, shadowTone), stats: color(stats, statsTone),
    bright: color(container, 94), outline: color(neutralVariant, 64), onPrimary,
    onSoft: color(neutral, 14), iconFilter: onPrimary === '#000000' || onPrimary === darkOnPrimary ? 'brightness(0)' : 'brightness(0) invert(1)',
    contrastAudit: readableContrastAudit({ primary, onPrimary, soft: color(container, 82), onSoft: color(neutral, 14), dark: color(neutralVariant, 29), bright: color(container, 94) }),
    sourceTone: sourceHct.tone, source, separationAdjusted: Boolean(options.separationAdjusted), style,
  }, accent, options.separation);
}

function createPalettePair(ctValue, tValue, style = 'mew', options = {}) {
  const ctSource = normalizeHex(ctValue);
  const tSource = normalizeHex(tValue);
  if (!ctSource || !tSource) return null;

  const ctHct = Hct.fromInt(argbFromHex(ctSource));
  const tHct = Hct.fromInt(argbFromHex(tSource));
  const appearanceDistance = Cam16.fromInt(argbFromHex(ctSource)).distance(Cam16.fromInt(argbFromHex(tSource)));
  // Tones are normalized downstream, so compare hue even for light/dark variants.
  const colorsAreClose = appearanceDistance < 12 || (ctHct.chroma < 8 && tHct.chroma < 8) || (
    ctHct.chroma >= 8 && tHct.chroma >= 8 && hueDistance(ctHct.hue, tHct.hue) < 13
  ) || (
    hueDistance(ctHct.hue, tHct.hue) < 16 &&
    Math.abs(ctHct.tone - tHct.tone) < 14
  );

  if (!colorsAreClose) {
    return {
      ct: createPalette(ctSource, { style, secondarySource: options.ctSecondarySource }),
      t: createPalette(tSource, { style, secondarySource: options.tSecondarySource }),
      adjusted: false,
      style,
    };
  }

  // Close colors get different lightness levels. Keep each level with its club across halftime.
  const bias = options.ctIsTeamB ? -1 : 1;
  return {
    ct: createPalette(ctSource, {
      primaryTone: style === 'mew' ? 60 + bias * 4 : undefined, separation: bias,
      separationAdjusted: true, style, secondarySource: options.ctSecondarySource,
    }),
    t: createPalette(tSource, {
      primaryTone: style === 'mew' ? 60 - bias * 4 : undefined, separation: -bias,
      separationAdjusted: true,
      style,
      secondarySource: options.tSecondarySource,
    }),
    adjusted: true,
    style,
  };
}

const defaults = { ct: '#397fff', t: '#ff505e' };
const logoSeeds = new Map();
function sampleLogo(url) {
  if (!url) return Promise.resolve(null);
  if (logoSeeds.has(url)) return logoSeeds.get(url);
  const task = new Promise(resolve => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    const timer = setTimeout(() => finish(null), 3000);
    function finish(value) {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(value);
    }
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        ctx.drawImage(image, 0, 0, 96, 96);
        finish(extractImageSeeds(ctx.getImageData(0, 0, 96, 96).data,true));
      } catch { finish(null); }
    };
    image.onerror = () => finish(null);
    image.src = url;
  });
  if (logoSeeds.size >= 64) logoSeeds.delete(logoSeeds.keys().next().value);
  logoSeeds.set(url, task);
  task.then(value => { if (!value && logoSeeds.get(url) === task) logoSeeds.delete(url); });
  return task;
}

// HUD, iframe and console share seed selection, fallback and halftime handling.
async function resolvePair({ mode, style, ct, t, ctLogo, tLogo, ctIsTeamB }) {
  if (mode !== 'team') style = 'mew';
  const [a,b] = style && style !== 'mew'
    ? await Promise.all([sampleLogo(ctLogo), sampleLogo(tLogo)]) : [];
  const seed = (logo, archive, fallback) => {
    if (mode !== 'team' && mode !== 'custom') return fallback;
    const color = normalizeHex(archive);
    if (!logo?.primary) return color || fallback;
    // A monochrome crest often has a colour counterpart in the team's archive.
    if (color && Hct.fromInt(argbFromHex(logo.primary)).chroma < 8 &&
        Hct.fromInt(argbFromHex(color)).chroma >= 8) return color;
    return logo.primary;
  };
  return createPalettePair(
    seed(a,ct,defaults.ct),
    seed(b,t,defaults.t),
    style || 'mew', {
      ctIsTeamB: mode === 'team' && ctIsTeamB,
      ctSecondarySource: a?.secondary, tSecondarySource: b?.secondary,
    });
}

globalThis.UmaHctTeamTheme = {
  createPalette, createPalettePair, extractImageSeeds, broadcastColors, defaults, resolvePair
};
