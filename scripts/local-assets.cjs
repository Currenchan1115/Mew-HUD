// Import only known 2.0.1 artwork. Never read an application profile.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const manifest = require('./artwork.json')

function importArt(source, root) {
  if (!fs.existsSync(path.join(source, 'hud', 'assets', 'mew-match')))
    throw Error('Expected the resources/uma-resources directory from Mew HUD 2.0.1')
  const result = {copied:0, unchanged:0, skipped:0}
  const digest = b => createHash('sha256').update(b).digest('hex')
  for (const [name,sha] of Object.entries(manifest)) {
    const file = path.join(source,name)
    const target = path.join(root,name.startsWith('esl-card/') ? 'packaging' : '',name)
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) { result.skipped++; continue }
    const data = fs.readFileSync(file)
    if (digest(data) !== sha) { result.skipped++; continue }
    if (fs.existsSync(target)) {
      const current = fs.readFileSync(target)
      if (digest(current) === sha) result.unchanged++
      else if (name.endsWith('.svg') && current.toString() === require('./labels.cjs').label(name)) {
        fs.writeFileSync(target,data)
        result.copied++
      }
      else result.skipped++
      continue
    }
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.writeFileSync(target,data,{flag:'wx'})
    result.copied++
  }
  return result
}
if (require.main === module) {
  if (!process.argv[2]) throw Error('npm run assets -- "path/to/resources/uma-resources"')
  const result = importArt(process.argv[2],path.resolve(__dirname,'..'))
  console.log(result)
  if (result.skipped) console.warn('Skipped missing or changed artwork. Existing files were preserved.')
  if (!result.copied && !result.unchanged) process.exitCode = 1
}
module.exports = {importArt}
