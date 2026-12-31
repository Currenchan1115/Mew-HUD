// Small text marks keep equipment readable in builds without local artwork.
const fs = require('node:fs')
const path = require('node:path')
const labels = {
  '06-molotov':'M', '09-c4':'C4', '11-armor':'AR', '13-decoy-grenade':'D',
  img01Kill1:'K', img02Death1:'D', img03Money1:'$', img04SmokeGrenade1:'S',
  img07RoundFragGrenade2:'HE', img10DefusePliers1:'KIT', img5Kill1:'5',
  imgIncendiaryGrenadeVector1:'IN', imgVector:'F', imgVector1:'H', imgSelectedItems3:'AWP',
  '1-kill':'1','2-kill':'2','3-kill':'3','4-kill':'4'
}
function label(file) {
  const key = path.basename(file,'.svg')
  const weapon = key.startsWith('weapon-') || key === 'imgSelectedItems3'
  const value = labels[key] || key.replace('weapon-','').replace('_silencer','-S').toUpperCase()
  const w = weapon ? 88 : 32
  const size = Math.min(28,Math.floor(w * 1.3 / value.length))
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' 32"><text x="50%" y="52%" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-size="'+size+'" font-weight="900" fill="white">'+value+'</text></svg>\n'
}
if (require.main === module) {
  for (const name of Object.keys(require('./artwork.json'))) {
    if (!/^hud\/(assets\/mew-glyphs|group3\/assets)\/[\w-]+\.svg$/.test(name)) continue
    const key = path.basename(name,'.svg')
    if (!labels[key] && !key.startsWith('weapon-')) continue
    const dest = path.resolve(__dirname,'..',name)
    if (fs.existsSync(dest)) continue
    fs.mkdirSync(path.dirname(dest), {recursive:true})
    fs.writeFileSync(dest,label(name),{flag:'wx'})
  }
}
module.exports = {label}
