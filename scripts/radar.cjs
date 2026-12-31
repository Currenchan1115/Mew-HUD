// Read only the embedded NAV stream of a local CS2 map. Never export VPK files.
const fs = require('node:fs')
const path = require('node:path')
const maps = require('../hud/radar_assets/maps.json')
const { geometry } = require('../hud/js/mew-radar.js')
const { positionToPerc } = require('../hud/js/md3-radar.js')

function navStream(file, map) {
  const fd = fs.openSync(file, 'r')
  function read(offset, size) {
    if (size > 64 * 1024 * 1024) throw Error('Oversized VPK entry')
    const data = Buffer.alloc(size)
    if (fs.readSync(fd, data, 0, size, offset) !== size) throw Error('Incomplete VPK')
    return data
  }
  try {
    const header = read(0, 28)
    if (header.readUInt32LE() !== 0x55aa1234 || header.readUInt32LE(4) !== 2)
      throw Error('Expected VPK v2')
    const tree = read(28, header.readUInt32LE(8))
    let i = 0
    function word() {
      const end = tree.indexOf(0, i)
      if (end < 0) throw Error('Incomplete VPK index')
      const s = tree.toString('utf8', i, end)
      i = end + 1
      return s
    }
    for (let ext; (ext = word());)
      for (let folder; (folder = word());)
        for (let name; (name = word());) {
          const preload = tree.readUInt16LE(i + 4)
          const archive = tree.readUInt16LE(i + 6)
          const offset = tree.readUInt32LE(i + 8)
          const length = tree.readUInt32LE(i + 12)
          i += 18 + preload
          if (folder === 'maps' && name === map && ext === 'nav') {
            if (archive !== 32767) throw Error('Expected an embedded navigation mesh')
            return Buffer.concat([tree.subarray(i - preload, i), read(28 + tree.length + offset, length)])
          }
        }
    throw Error('No navigation mesh')
  } finally { fs.closeSync(fd) }
}

function polygons(data) {
  if (data.readUInt32LE() !== 0xfeedface || data.readUInt32LE(4) !== 36)
    throw Error('Expected CS2 NAV version 36')
  let i = data.indexOf(Buffer.from([0, 221, 238, 255]))
  if (i < 0) throw Error('No NAV vertices')
  i += 4
  function uint() { i += 4; return data.readUInt32LE(i - 4) }
  function count() {
    const n = uint()
    if (!n || n > 200000) throw Error('Invalid mesh size')
    return n
  }
  const vertices = Array.from({length: count()}, () => {
    const x = data.readFloatLE(i), y = data.readFloatLE(i+4), z = data.readFloatLE(i+8)
    i += 12
    if (![x,y,z].every(Number.isFinite)) throw Error('Invalid vertex')
    return {x,y,z}
  })
  return Array.from({length: count()}, () => {
    const n = data.readUInt8(i++)
    if (n < 3 || n > 32) throw Error('Invalid face')
    const face = Array.from({length:n}, () => vertices[uint()])
    if (face.includes(undefined)) throw Error('Invalid vertex index')
    uint()
    return face
  })
}

// Project the whole face to one floor so stairs never cross the split.
function render(name, faces) {
  const meta = maps[name], box = geometry[name]
  const layers = ['', '']
  for (const face of faces) {
    const z = face.reduce((h,v) => h + v.z, 0) / face.length
    const lower = meta.splits.some(({bounds:b}) => z > b.bottom && z < b.top)
    const points = face.map(({x,y}) => {
      const u = positionToPerc({x,y,z}, 'x', meta)
      const v = positionToPerc({x,y,z}, 'y', meta)
      return (260+(u*20.48-box.cx)*box.scale).toFixed(2)+','+
             (220.5+(2048-v*20.48-box.cy)*box.scale).toFixed(2)
    })
    layers[Number(lower)] += 'M'+points.join(' ')+'Z'
  }
  const shape = layers.map((d,i) => d && '<path fill="'+(i?'#65819a':'#809cb4')+
    '" stroke="#7591a9" stroke-width=".65" d="'+d+'"/>').join('')
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="882" viewBox="0 0 520 441">'+shape+'</svg>\n'
}

if (require.main === module) {
  if (!process.argv[2]) throw Error('npm run radar -- "path/to/game/csgo/maps"')
  const target = path.resolve(__dirname, '../hud/assets/mew-radar')
  fs.mkdirSync(target, {recursive:true})
  let generated = 0
  for (const name of Object.keys(maps)) {
    const file = path.join(process.argv[2], name+'.vpk')
    if (!fs.existsSync(file)) continue
    try {
      const faces = polygons(navStream(file,name))
      fs.writeFileSync(path.join(target,name+'.svg'), render(name,faces))
      console.log(name, faces.length, 'faces')
      generated++
    } catch (e) { console.error(name, e.message); process.exitCode = 1 }
  }
  if (!generated) throw Error('No compatible CS2 maps found')
}
module.exports = { navStream, polygons, render }
