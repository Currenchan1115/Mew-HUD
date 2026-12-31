import type { Track } from './model'

function canvas(){
  const el=document.createElement('canvas')
  el.width=el.height=224
  return el.getContext('2d',{willReadFrequently:true})!
}
const encode=(ctx:CanvasRenderingContext2D)=>ctx.canvas.toDataURL('image/jpeg',.89)
const prints=new Map<number,string>()
export function sleeve(t?:Track){
  if(t?.cover)return t.cover
  const id=t?.id||'Afterglow'
  const index=id==='Afterglow'?0:id==='Undertow'?1:id==='Orbit'?2:id.charCodeAt(0)%3
  if(prints.has(index))return prints.get(index)!
  const colors=[
    ['#f68d75','#ffe699','#ed5841','#ad3552','#512d52','#272342'],
    ['#c6eacb','#ffffcc','#67c3ba','#428cba','#235281','#182c58'],
    ['#9588ed','#ffe7bb','#fab0d0','#d0508a','#643286','#29235b'],
  ][index]
  const c=canvas()
  c.fillStyle=colors[0];c.fillRect(0,0,224,224)
  c.fillStyle=colors[1];c.beginPath();c.arc([142,68,108][index],85,[56,42,72][index],0,Math.PI*2);c.fill()
  for(let i=0;i<9;i++){
    c.fillStyle=colors[Math.min(5,2+Math.floor(i/2))]
    c.beginPath()
    for(let x=0;x<=224;x++)c.lineTo(x,104+i*15+Math.sin(x/47+index*2+i*.6)*(24-i)+Math.cos(x/24+i*.2)*7)
    c.lineTo(224,224);c.lineTo(0,224);c.fill()
    c.strokeStyle=colors[1]+'76';c.stroke()
  }
  c.fillStyle=colors[1]
  for(const [x,y] of [[32,35],[54,43],[42,69],[185,38]]){
    c.beginPath();c.moveTo(x-5,y);c.quadraticCurveTo(x,y,x,y-8);c.quadraticCurveTo(x,y,x+5,y)
    c.quadraticCurveTo(x,y,x,y+8);c.quadraticCurveTo(x,y,x-5,y);c.fill()
  }
  const url=encode(c)
  prints.set(index,url)
  return url
}
export async function thumbnail(file:Blob){
  const bitmap=await createImageBitmap(file)
  const ctx=canvas(),{width:w,height:h}=bitmap,d=Math.min(w,h)
  ctx.drawImage(bitmap,(w-d)/2,(h-d)/2,d,d,0,0,224,224)
  bitmap.close()
  return encode(ctx)
}
let database:Promise<IDBDatabase>|undefined
export async function coverStore(id:string,cover?:string):Promise<string|undefined>{
  database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('mew.music.art',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('covers')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const db=await database
  return new Promise((resolve,reject)=>{
    const store=db.transaction('covers',cover===undefined?'readonly':'readwrite').objectStore('covers')
    const req=cover===undefined?store.get(id):cover?store.put(cover,id):store.delete(id)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
export async function readTags(file:File){
  const {parseBlob}=await import('music-metadata')
  const {common,format}=await parseBlob(file,{duration:false})
  const pic=common.picture?.[0]
  return {name:common.title,artist:common.artist||common.albumArtist, duration:format.duration,
    cover:pic?await thumbnail(new Blob([new Uint8Array(pic.data)],{type:pic.format})).catch(()=>undefined):undefined}
}
