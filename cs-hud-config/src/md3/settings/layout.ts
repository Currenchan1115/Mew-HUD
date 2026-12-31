import type { ComponentLayout, ComponentLayoutItem, ComponentLayoutKey, SettingsModel } from './model'

export type Key = ComponentLayoutKey
export type Item = ComponentLayoutItem
export type Hud = SettingsModel['hud']
export const items: [Key, string, string][] = [
  ['scoreboard','计分板','scoreboard'], ['radar','小地图','radar'],
  ['leftPlayers','左侧卡','view_sidebar'], ['rightPlayers','右侧卡','view_sidebar'],
  ['centerCard','标准中卡','person'], ['obsCenterCard','简单 / OBS','videocam'],
  ['killFeed','击杀信息','my_location'], ['tips','Tips','lightbulb'],
  ['music','音乐浮窗','music_note'],
]
export const W = 1920, H = 1080
export const limit = (n:number, lo:number, hi:number) => Math.min(hi, Math.max(lo,n))
export const side = (k:Key) => k==='leftPlayers'||k==='rightPlayers'
export const middle = (k:Key) => k==='centerCard'||k==='obsCenterCard'
export const activeCenter = (hud:Hud):Key => hud.cameraConnectionMode || hud.simpleCenterCardMode ? 'obsCenterCard' : 'centerCard'
export const globalScale = (hud:Hud) => limit(hud.overlayScale,.55,1.35)
const cardFactor = (style:Hud['sideCardLayout']) => style==='vertical' ? .6 : 1
export const same = (a:ComponentLayout,b:ComponentLayout) => items.every(([k]) =>
  a[k].x===b[k].x && a[k].y===b[k].y && a[k].scale===b[k].scale && a[k].gap===b[k].gap && (a[k].opacity??1)===(b[k].opacity??1))
export const cardGap=(p:Item,hud:Hud)=>p.gap??(hud.sideCardLayout==='vertical'?7:8)
export const mirrored=({leftPlayers:l,rightPlayers:r}:ComponentLayout,hud:Hud)=>
  l.x===-r.x&&l.y===r.y&&l.scale===r.scale&&cardGap(l,hud)===cardGap(r,hud)

// The old sliders multiply local scale, and the radar adds a CSS transform.
// Fold them in exactly once. The global overlay multiplier remains independent.
export function readLayout(hud:Hud) {
  const result = {...hud.componentLayout}
  const s = hud.componentScale
  const cardScale = s.sideCards/cardFactor(hud.sideCardLayout)
  for (const [k] of items) {
    const base = side(k) ? cardScale : middle(k) ? s.centerCard :
      k==='radar' ? Math.max(.75,hud.radarScale) : k==='killFeed'||k==='music' ? 1 : k==='tips' ? s.tips : s.scoreboard
    result[k] = {...result[k], scale:Number((base*result[k].scale).toFixed(6))}
  }
  return result
}
export const layoutPatch = (componentLayout:ComponentLayout, hud:Hud) => ({
  componentLayout, componentScale:{sideCards:cardFactor(hud.sideCardLayout),centerCard:1,scoreboard:1,tips:1},radarScale:1,
})

// Both horizontal skins share a row. The stacked skin keeps its own pair.
export function changeOrientation(hud:Hud, next:Hud['sideCardLayout']) {
  if (hud.sideCardLayout===next) return {}
  const {leftPlayers,rightPlayers}=readLayout(hud)
  const pair=hud.inactiveSideLayout??{leftPlayers:{x:0,y:0,scale:1},rightPlayers:{x:0,y:0,scale:1}}
  return {
    inactiveSideLayout:{leftPlayers,rightPlayers},
    componentLayout:{...hud.componentLayout,...pair},
    componentScale:{...hud.componentScale,sideCards:cardFactor(next)},
  }
}

// Bounds in the overlay's design space, using its real transform origins.
// A kill feed sample occupies three rows. The scoreboard uses its resting shape.
export function bounds(k:Key, p:Item, hud:Hud & { feedWidth?:number }) {
  const scale = p.scale*globalScale(hud)*(side(k)?cardFactor(hud.sideCardLayout):1)
  const right = k==='rightPlayers'
  const vertical = hud.sideCardLayout==='vertical'
  const box = (x:number,y:number,w:number,h:number,ax=0,ay=0) => ({
    x:x+p.x-w*scale*ax, y:y+p.y-h*scale*ay, w:w*scale, h:h*scale,
  })
  switch(k) {
    case 'scoreboard':return box(960,10,459,92,.5)
    case 'radar':return box(14,14,388,424)
    case 'killFeed':return box(1900,104,hud.feedWidth??500,136,1)
    case 'music':return box(1900,10,352,84,1)
    case 'tips':return box(1920,360,216,216,1)
    case 'centerCard':return box(960,1074,243,227,.5,1)
    case 'obsCenterCard':return box(960,1066,304,hud.cameraConnectionMode&&!hud.simpleCenterCardMode?36:186,.5,1)
    default: {
      const pad=vertical ? Math.max(31,29*scale) : 6
      const spaces=4*cardGap(p,hud)
      const w=vertical?362:108
      const h=vertical?98:180
      return box(right?W-pad:pad,vertical?1072:1074,vertical?w:5*w+spaces,vertical?5*h+spaces:h,right?1:0,1)
    }
  }
}
export type Box = ReturnType<typeof bounds>
export function position(k:Key, scale:number, x:number,y:number,hud:Hud,gap?:number) {
  const origin=bounds(k,{scale,x:0,y:0,gap},hud)
  return {scale,x:Math.round(x-origin.x),y:Math.round(y-origin.y)}
}
export function patchLayout(current:ComponentLayout,k:Key,patch:Partial<Item>,hud:Hud,linked:boolean) {
  const p={...current[k],...patch}
  if(side(k)&&p.gap!=null)p.gap=limit(Math.round(p.gap),0,48)
  p.scale=limit(p.scale,.3,2.52)
  if (p.opacity!=null) p.opacity=Number.isFinite(p.opacity)?limit(p.opacity,0,1):1
  const b=bounds(k,p,hud)
  // Leave a grabbable edge even if the operator wants a deliberate bleed.
  p.x=limit(Math.round(p.x+limit(b.x,Math.min(48,b.w)-b.w,W-Math.min(48,b.w))-b.x),-W,W)
  p.y=limit(Math.round(p.y+limit(b.y,Math.min(36,b.h)-b.h,H-Math.min(36,b.h))-b.y),-H,H)
  const next={...current,[k]:p}
  if (linked && side(k)) {
    const other=k==='leftPlayers'?'rightPlayers':'leftPlayers'
    // Mirroring only controls geometry, never the opposite team's opacity.
    const {opacity,...geometry}=p
    next[other]={...current[other],...geometry,x:-p.x}
  }
  return next
}

function nearest(start:number,size:number,extent:number,targets:number[],threshold:number) {
  let shift=0, line:number|undefined, distance=threshold
  for(const t of targets) {
    for(const v of [start,start+size/2,start+size]){
      const d=Math.abs(v-t)
      if(d<distance && start+t-v>=-.5 && start+t-v+size<=extent+.5) {
        distance=d; shift=t-v; line=t
      }
    }
  }
  return {shift,line}
}
export function magnet(box:Box,others:Box[],safe:boolean,tolerance:number) {
  const axis=(n:number)=>safe ? [0,n/2,n,n*.05,n*.95] : [0,n/2,n]
  const xs=axis(W),ys=axis(H)
  for (const b of others) {
    xs.push(b.x,b.x+b.w/2,b.x+b.w)
    ys.push(b.y,b.y+b.h/2,b.y+b.h)
  }
  return {
    x:nearest(box.x,box.w,W,xs,tolerance),
    y:nearest(box.y,box.h,H,ys,tolerance)
  }
}


export function setOpacity<T extends ComponentLayout>(source:T,keys:Key[],opacity:number):T{
  if(!Number.isFinite(opacity))return source
  const next={...source}
  for(const key of keys)next[key]={...source[key],opacity:limit(opacity,0,1)}
  return next
}
