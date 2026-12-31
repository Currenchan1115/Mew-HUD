const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadTheme() {
  const context = {};
  context.globalThis = context;
  const source = fs.readFileSync(path.join(__dirname, '..', 'hud', 'js', 'hct-team-theme.js'), 'utf8');
  vm.runInNewContext(source, context);
  return context.UmaHctTeamTheme;
}

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map(value => {
    const channel = Number.parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const lighter = Math.max(luminance(a), luminance(b));
  const darker = Math.min(luminance(a), luminance(b));
  return (lighter + 0.05) / (darker + 0.05);
}

test('team palette produces stable semantic roles for difficult source colors', () => {
  const theme = loadTheme();
  const hex = /^#[0-9a-f]{6}$/i;
  for (const source of ['#ffffff', '#000000', '#777777', '#ffd600', '#39ff14', '#00c8ff', '#153a8a', '#d600ff', '#7f8b21']) {
    const palette = theme.createPalette(source);
    for (const role of ['primary', 'soft', 'dark', 'bg', 'trail', 'shadow', 'stats', 'bright', 'outline', 'onPrimary', 'onSoft']) {
      assert.match(palette[role], hex, `${source} ${role}`);
    }
    assert.equal(palette.contrastAudit.onPrimary, true, `${source} onPrimary contrast`);
    assert.equal(palette.contrastAudit.onSoft, true, `${source} onSoft contrast`);
    assert.equal(palette.contrastAudit.brightOnDark, true, `${source} bright contrast`);
  }
});

test('neutral team colors remain neutral', () => {
  const theme = loadTheme();
  const palette = theme.createPalette('#ffffff');
  const channels = palette.primary.slice(1).match(/.{2}/g).map(value => Number.parseInt(value, 16));
  assert.ok(Math.max(...channels) - Math.min(...channels) <= 1);
});

test('light containers stay calm and retain readable foregrounds', () => {
  const theme = loadTheme();
  for (const source of ['#ff3377', '#7c8df5', '#ffd600', '#39ff14', '#777777']) {
    const palette = theme.createPalette(source);
    assert.ok(contrast(palette.onSoft, palette.soft) >= 7, source);
    assert.ok(contrast('#ffffff', palette.primary) >= 2.7, source);
  }
});

test('new palette variants keep readable semantic foreground pairs', () => {
  const theme = loadTheme();
  const styles = ['cmf-2026', 'tonal-spot', 'vibrant', 'expressive', 'fruit-salad'];
  const sources = ['#ff3377', '#3344aa', '#33ddaa', '#f4b600', '#267fb6', '#770103'];
  for (const style of styles) {
    for (const source of sources) {
      const palette = theme.createPalette(source, { style });
      assert.equal(palette.contrastAudit.onPrimary, true, `${style} ${source} primary`);
      assert.equal(palette.contrastAudit.onSoft, true, `${style} ${source} soft`);
      assert.equal(palette.contrastAudit.brightOnDark, true, `${style} ${source} bright`);
    }
  }
});

test('near-identical team colors receive tone separation without changing identity hue', () => {
  const theme = loadTheme();
  const pair = theme.createPalettePair('#7c8df5', '#7d8ef4');
  assert.equal(pair.adjusted, true);
  assert.equal(pair.ct.separationAdjusted, true);
  assert.notEqual(pair.ct.primary, pair.t.primary);

  const distinct = theme.createPalettePair('#0077cc', '#e43863');
  assert.equal(distinct.adjusted, false);
});

test('content extraction uses dominant and hue-separated colors from the full logo', () => {
  const theme = loadTheme();
  const rgba = new Uint8ClampedArray(96 * 96 * 4);
  for (let index = 0; index < rgba.length; index += 4) {
    const pixel = (index / 4) % 96;
    rgba[index] = pixel < 48 ? 230 : 24;
    rgba[index + 1] = pixel < 48 ? 40 : 80;
    rgba[index + 2] = pixel < 48 ? 60 : 220;
    rgba[index + 3] = 255;
  }
  const seeds = theme.extractImageSeeds(rgba);
  assert.ok(seeds);
  assert.match(seeds.primary, /^#[0-9a-f]{6}$/i);
  assert.match(seeds.secondary, /^#[0-9a-f]{6}$/i);
  assert.notEqual(seeds.primary, seeds.secondary);

  const cmf = theme.createPalette(seeds.primary, {
    style: 'cmf-2026',
    secondarySource: seeds.secondary,
  });
  assert.equal(cmf.secondarySource, seeds.secondary);
});

test('broadcast tones keep text readable and similar clubs distinct through a side swap', () => {
  const theme = loadTheme();
  for (const style of ['mew','cmf-2026','tonal-spot','vibrant','expressive','fruit-salad']) {
    const first = theme.createPalettePair('#27874a', '#27874a', style);
    const second = theme.createPalettePair('#27874a', '#27874a', style, { ctIsTeamB: true });
    const a = theme.broadcastColors(first.ct);
    const b = theme.broadcastColors(first.t);
    assert.deepEqual(a, theme.broadcastColors(second.t));
    assert.deepEqual(b, theme.broadcastColors(second.ct));
    for (const key of ['water','soft','score','light']) assert.notEqual(a[key], b[key]);
    for (const roles of [a,b]) {
      assert.ok(contrast(roles.paper, roles.score) >= 4.5, style);
      assert.ok(contrast(roles.light, roles.pool) >= 4.5, style);
      assert.ok(contrast(roles.soft, roles.dark) >= 4.5, style);
    }
  }
});

test('light broadcast ink stays legible across seed extremes, side swaps and cloned frames', async () => {
  const theme = loadTheme();
  for (const seed of ['#000000','#ffffff','#ffd600','#ec8a18','#ff2233','#45ff33','#2288ff','#b143ff']) {
    const pair = await theme.resolvePair({mode:'custom',ct:seed,t:seed});
    for (const palette of [pair.ct,pair.t]) {
      const b = theme.broadcastColors(JSON.parse(JSON.stringify(palette)));
      assert.ok(contrast(b.paper,b.panel) >= 3, seed);
      assert.ok(contrast(b.paper,b.score) >= 4.5, seed);
      assert.ok(contrast(b.on,b.shade) >= 4.5, seed);
    }
  }
});

test('orange has a red-orange supporting color and a lighter apricot highlight', async () => {
  const theme = loadTheme();
  const {ct,t} = await theme.resolvePair({mode:'custom',ct:'#ec8a18',t:'invalid'});
  const rgb = hex => hex.slice(1).match(/../g).map(c=>parseInt(c,16));
  const [red,green] = rgb(ct.broadcast.panel);
  assert.ok(red > 200 && red > green * 2);
  assert.ok(rgb(ct.broadcast.light)[1] > rgb(ct.broadcast.water)[1]);
  assert.equal(t.source,theme.defaults.t);
});

const logoStyles = ['cmf-2026','tonal-spot','vibrant','expressive','fruit-salad'];
const rgbChannels = hex => hex.slice(1).match(/../g).map(c => parseInt(c,16));

test('Monet fills keep crest identity and distinct styles without recolouring Mew', () => {
  const theme = loadTheme();
  const original = theme.createPalettePair('#f5c400','#01be6e','mew');
  assert.equal(original.ct.broadcast.water,'#d28d26');
  assert.equal(original.t.broadcast.water,'#00b267');
  const fills = new Set();
  for (const style of logoStyles) {
    const {ct,t} = theme.createPalettePair('#fff243','#00c170',style);
    const [r,g,b] = rgbChannels(ct.broadcast.water);
    const [red,green,blue] = rgbChannels(t.broadcast.water);
    assert.ok(r>200 && g>170 && b<85, style+' yellow');
    assert.ok(green>180 && green-red>100 && green-blue>55, style+' green');
    if (style==='vibrant') assert.ok(r>=240 && green>=200);
    fills.add(ct.broadcast.water);
    for (const neutral of ['#000000','#808080','#ffffff']) {
      const palette = theme.createPalette(neutral,{style});
      for (const role of ['water','crest','panel','dark']) {
        const channels = rgbChannels(palette.broadcast[role]);
        assert.ok(Math.max(...channels)-Math.min(...channels)<=1,style+' '+role);
      }
    }
  }
  assert.equal(fills.size,logoStyles.length);
});

test('Monet broadcast foreground contrast survives extreme seeds and similar-team separation', () => {
  const theme = loadTheme();
  for (const style of logoStyles) {
    for (const seed of ['#000000','#ffffff','#ffce00','#fa5e17','#ff0033','#00ef54','#00bfc5','#002eff','#972bff','#7e8122']) {
      const pair = theme.createPalettePair(seed,seed,style);
      for (const {broadcast:b} of [pair.ct,pair.t]) {
        for (const [ink,paper,minimum] of [['paper','panel',3],['paper','score',4.5],['on','shade',4.5],['light','pool',4.5],['soft','dark',4.5]]) {
          const ratio = contrast(b[ink],b[paper]);
          assert.ok(ratio>=minimum, [style,seed,ink,paper,ratio].join(' '));
        }
      }
    }
  }
});

test('CMF reserves the second crest colour for supporting surfaces and highlights', () => {
  const theme = loadTheme();
  const primary = '#20c380';
  const one = theme.createPalette(primary,{style:'cmf-2026'}).broadcast;
  const two = theme.createPalette(primary,{style:'cmf-2026',secondarySource:'#216bff'}).broadcast;
  for (const role of ['water','panel']) assert.equal(one[role],two[role]);
  for (const role of ['dark','crest']) assert.notEqual(one[role],two[role]);
});

test('logo sampling is repeatable and ignores tiny accents and transparent borders', () => {
  const theme = loadTheme();
  const pixels = new Uint8ClampedArray(32*32*4);
  for (let i=0;i<740;i++) pixels.set(i===0?[0,0,255,255]:[246,68,30,255],i*4);
  const first = theme.extractImageSeeds(pixels,true);
  assert.equal(first.primary,'#f6441e');
  assert.equal(first.secondary,null);
  for (let i=0;i<3;i++) assert.deepEqual(theme.extractImageSeeds(pixels,true),first);
  for (let i=0;i<170;i++) pixels.set([0,0,255,255],i*4);
  assert.equal(theme.extractImageSeeds(pixels,true).secondary,'#0000ff');
});
