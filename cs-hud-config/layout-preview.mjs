// Bundle the actual broadcast renderers for editing while the game/server are off.
// Replace only their data sources. Never load GSI, control hotkeys or a live socket.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

function resources() {
  const hud = resolve('..','hud')
  const read = file => readFileSync(resolve(hud,file),'utf8')
  const files = new Map()
  const copy = file => files.set(file,readFileSync(resolve(hud,file)))
  const replace = (s,pattern,value) => {
    const next=s.replace(pattern,value)
    if (next===s) throw Error('Check layout preview integration at '+pattern)
    return next
  }
  for (const dir of ['assets/mew-match','assets/mew-glyphs','group3','group3/assets','group3/assets/poke-holo']) {
    if (!existsSync(resolve(hud,dir))) continue
    for(const it of readdirSync(resolve(hud,dir),{withFileTypes:true})) {
      if(!it.isFile()||/^(preview-|\.|test)/.test(it.name)) continue
      if(/\.(js|html|svg|png|webp|gif|css|woff2|txt)$/.test(it.name))copy(dir+'/'+it.name)
    }
  }
  for (const file of ['assets/fonts/Quicksand-Variable.ttf','fonts/Comfortaa-Variable.ttf','fonts/LeagueGothic-Variable.ttf','fonts/ArchivoBlack-Regular.ttf','fonts/BarlowCondensed-Black.ttf','fonts/BebasNeue-Regular.ttf'])copy(file)
  const page=read
  const html=page('10card-md3.html')
  for (const m of html.matchAll(/(?:href|src)=['"]((?:js|css)\/[\w.-]+\.(?:js|css))['"]/g)) copy(m[1])
  for (const file of ['assets/mew-radar/de_mirage.svg','assets/mew-radar/de_mirage.png','radar_assets/de_mirage_overlay_buyzones.png']) {
    if (existsSync(resolve(hud,file))) copy(file)
  }
  let main=replace(html,/  fetch\('\/api\/hud-config'\)[\s\S]*?\.catch\(function \(\) \{\}\);/,'')
  main=replace(main,/  function connect\(\) \{[\s\S]*?  function handleMessage\(msg\)/,'  function handleMessage(msg)')
  main=replace(main,/  applySideCardLayoutMode\(\);\s*connect\(\);/,'  window.layoutInit = handleInit; window.layoutState = handleState;')
  main=replace(main,/return apiBase \+ '\/player-photos\/' \+ encodeURIComponent\(photoFile\) \+ '\?v=' \+ playerPhotoRevision;/g,'return photoFile;')
  main=replace(main,"frame.src = '/vertical-sidecards.html?", "frame.src = 'vertical-sidecards.html?")
  main=main.replace('</body>','<script src="preview.js"></script></body>')
  let vertical=page('vertical-sidecards.html').replaceAll('src="/','src="').replace("frame.src='/group3/", "frame.src='group3/")
  vertical=replace(vertical,/  function connect\(\)\{var ws=new WebSocket[^\n]+/, `  window.addEventListener('message', e=>{
    if(e.source!==parent)return;
    if(e.data?.type==='layout-sample')handle(e.data.sample);
    if(e.data?.type==='layout-edit'){config.hud=e.data.hud;applyConfig()}
  });
  parent.postMessage({type:'columns-ready'},'*');`)
  vertical=replace(vertical,"value.charAt(0)==='/'?value:'/player-photos/'+encodeURIComponent(value)","value")
  if (/new WebSocket/.test(main+vertical)) throw Error('Layout preview must remain offline')
  let radar=read('js/md3-radar.js')
  radar=replace(radar,'var maps = null;', 'var maps = '+read('radar_assets/maps.json')+';')
  radar=replace(radar,/      if \(root && root.fetch\) \{[\s\S]*?      if \(lastState \|\|/,'      if (lastState ||')
  radar=replace(radar,/var portraitSrc = apiBase[^;]+;/,'var portraitSrc = playerRecord.photo;')
  files.set('js/md3-radar.js',radar)
  // Sample profiles already carry resolved images. This also keeps base64 photos intact.
  const board='js/md3-stats-board.legacy.js'
  let stats=replace(read(board),"return base + '/player-photos/' + encodeURIComponent(record.photo);","return record.photo;")
  stats=replace(stats,"photo=url?url+'?v='+asNum(this.context.photoRevision):''","photo=url")
  files.set(board,stats)
  files.set('tips.html',`<!doctype html><html lang="zh-CN"><meta charset="UTF-8">
    <link href="css/md3-ai-insights.css" rel="stylesheet">
    <link href="css/mew-light.css" rel="stylesheet">
    <style>
    @font-face{font-family:MewFredoka;src:url(assets/mew-match/fredoka.woff2);font-weight:300 700}
    @font-face{font-family:MewHan;src:url(assets/mew-match/lxgw975-sc-700.woff2);font-weight:700;size-adjust:92%}
    body{margin:0;overflow:hidden}
    #md3-ai-insight-host{top:16px;right:16px}
    </style><body>
    <div class="md3-ai-insight-host" id="md3-ai-insight-host"></div>
    <script src="js/md3-ai-insights.js"></script><script>
      addEventListener('message',e=>{
        if(e.source!==parent||e.data?.type!=='tip-preview')return
        const {item,play}=e.data
        document.body.classList.toggle('hud-light',e.data.light===true)
        window.MD3AIInsights.preview(item,play)
      })
    </script></body></html>`)
  files.set('index.html',main)
  files.set('vertical-sidecards.html',vertical)
  files.set('preview.js',readFileSync('layout-frame.js'))
  return files
}

export default function preview(){
  return {
    name:'mew-layout-preview',
    generateBundle(){
      for(const [file,source] of resources())this.emitFile({type:'asset',fileName:'layout-hud/'+file,source})
    },
    configureServer(server){
      const files=resources()
      server.middlewares.use('/layout-hud/',(req,res,next)=>{
        const name=req.url.slice(1).split('?')[0]
        if(!files.has(name))return next()
        const types={js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2'}
        res.setHeader('Content-Type',types[name.split('.').pop()]||'application/octet-stream')
        res.end(files.get(name))
      })
    },
  }
}
