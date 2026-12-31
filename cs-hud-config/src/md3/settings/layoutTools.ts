import {bounds,patchLayout,W,H,limit,type Key,type Box,type Hud} from './layout'
import type {ComponentLayout} from './model'

export function extent(boxes: Box[]): Box {
  const x=Math.min(...boxes.map(b=>b.x)), y=Math.min(...boxes.map(b=>b.y))
  return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y}
}
export function shiftGroup<T extends ComponentLayout>(source:T,keys:Key[],hud:Hud,x:number,y:number):T {
  // Clamp the shared delta once. Clamping each layer separately distorts a group near the edges.
  const deltas=keys.map(k=>{
    const p=source[k], n=patchLayout(source,k,{x:p.x+x,y:p.y+y},hud,false)[k]
    return {x:n.x-p.x,y:n.y-p.y}
  })
  const dx=(x>0?Math.min:Math.max)(...deltas.map(d=>d.x))
  const dy=(y>0?Math.min:Math.max)(...deltas.map(d=>d.y))
  const result={...source}
  for(const k of keys)result[k]={...source[k],x:source[k].x+dx,y:source[k].y+dy}
  return result
}

export function arrange<T extends ComponentLayout>(source:T,keys:Key[],hud:Hud,action:number):T {
  const axis=action<3||action===6?'x':'y', size=axis==='x'?'w':'h'
  const sorted=keys.map(k=>({k,b:bounds(k,source[k],hud)})).sort((a,b)=>a.b[axis]-b.b[axis])
  const rect=extent(sorted.map(item=>item.b))
  if(action>=6 && keys.length<3)return source
  let target=rect[axis],result=source
  const gap=(rect[size]-sorted.reduce((n,p)=>n+p.b[size],0))/(keys.length-1)
  for(const {b,k} of sorted){
    const dest=action<6?rect[axis]+(rect[size]-b[size])*(action%3)/2:target
    result=patchLayout(result,k,{[axis]:source[k][axis]+dest-b[axis]},hud,false) as T
    target+=b[size]+gap
  }
  return result
}

export type Measure={axis:'x'|'y'; x:number;y:number;length:number}
export function spacing(rect:Box,others:Box[]):Measure[] {
  const list:Measure[]=[]
  for(const axis of ['x','y'] as const){
    const cross=axis==='x'?'y':'x',size=axis==='x'?'w':'h',other=axis==='x'?'h':'w'
    for(const ahead of [false,true]){
      const start=rect[axis]+(ahead?rect[size]:0)
      let end=ahead?(axis==='x'?W:H):0
      if(ahead?start>=end:start<=end)continue
      let line=rect[cross]+rect[other]/2
      for(const b of others){
        const a=Math.max(rect[cross],b[cross]),z=Math.min(rect[cross]+rect[other],b[cross]+b[other])
        if(z<=a)continue
        const edge=b[axis]+(ahead?0:b[size])
        if(ahead?(edge<start||edge>end):(edge>start||edge<end))continue
        end=edge;line=(a+z)/2
      }
      const length=Math.abs(end-start),p=Math.min(start,end)
      if(length>=1)list.push({axis,x:axis==='x'?p:limit(line,0,W),y:axis==='y'?p:limit(line,0,H),length})
    }
  }
  return list
}
