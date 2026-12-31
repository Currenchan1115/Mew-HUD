const test = require('node:test')
const assert = require('node:assert/strict')
const { polygons, render } = require('../scripts/radar.cjs')
const { label } = require('../scripts/labels.cjs')
const art = require('../scripts/artwork.json')

test('local artwork list contains only relative image paths', () => {
  for (const name of Object.keys(art)) {
    assert.match(name, /^(hud|esl-card|counter-strike-icons-main)\/[\w/-]+\.(svg|png|gif|webp)$/)
    assert.match(art[name], /^[a-f0-9]{64}$/)
  }
  assert.match(label('weapon-ak47.svg'), />AK47</)
})

test('navigation mesh reader validates vertex references', () => {
  const data = Buffer.alloc(73)
  data.writeUInt32LE(0xfeedface)
  data.writeUInt32LE(36,4)
  data.writeUInt32LE(0xffeedd00,8)
  data.writeUInt32LE(3,12)
  data.writeUInt32LE(1,52)
  data[56]=3
  data[61]=1
  data[65]=2
  assert.equal(polygons(data)[0].length,3)
  data[65]=3
  assert.throws(()=>polygons(data),/vertex index/)
})

test('Nuke stairs stay on one floor', () => {
  const svg = render('de_nuke',[[{x:10,y:40,z:-481},{x:10,y:42,z:-485},{x:12,y:40,z:-485}]])
  const ys = [...svg.matchAll(/,(-?[\d.]+)/g)].map(m=>Number(m[1]))
  assert.equal(ys.length,3)
  assert.ok(Math.max(...ys)-Math.min(...ys)<1)
})
