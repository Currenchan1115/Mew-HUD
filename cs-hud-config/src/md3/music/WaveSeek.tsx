import { tr } from '../../i18n'
import {useLayoutEffect, useRef, useState} from 'react'
import {music} from './player'
import {clock,limit} from './model'

const inset=8
type Props={from:number;to:number;position:number;playing:boolean}
type Drag={id:number;offset:number;time:number}
export default function WaveSeek({from,to,position,playing}:Props){
  const rail=useRef<HTMLDivElement>(null)
  const wave=useRef<SVGPathElement>(null)
  const rest=useRef<SVGPathElement>(null)
  const stop=useRef<SVGCircleElement>(null)
  const grip=useRef<HTMLElement>(null)
  const drag=useRef<Drag|null>(null)
  const wake=useRef(()=>{})
  const [preview,show]=useState<number|null>(null)
  const [scrub,setScrub]=useState<number|null>(null)
  const [focus,setFocus]=useState(false)
  const span=to-from
  const enabled=span>0&&Number.isFinite(span)
  const value=enabled?limit(scrub??position,from,to):from
  const tip=enabled?(scrub??preview??(focus?value:null)):null
  useLayoutEffect(()=>{
    const node=rail.current!, stroke=wave.current!, tail=rest.current!, dot=stop.current!, handle=grip.current!
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    let frame=0,previous=0,phase=0,amplitude=0,held=0,visible=true
    let width=0
    function request(){
      if(visible&&!frame&&!document.hidden)frame=requestAnimationFrame(draw)
    }
    function draw(now:number){
      frame=0
      if(!visible||document.hidden)return
      if(!width)width=node.clientWidth
      const dt=previous?Math.min(.05,(now-previous)/1000):.016
      previous=now
      const dragging=drag.current!==null
      const moving=enabled&&!media.matches&&!dragging&&(music.status==='playing'||music.status==='fading')
      const target=moving?3:0
      amplitude=media.matches?0:target+(amplitude-target)*Math.exp(-dt*13)
      held=Number(dragging)+(held-Number(dragging))*Math.exp(-dt*18)
      if(moving)phase=(phase+dt*2.6)%(Math.PI*2)
      const ratio=enabled?limit(((drag.current?.time??music.position)-from)/span,0,1):0
      const end=width-inset,x=inset+(end-inset)*ratio,gap=10+2*held
      const until=x-gap
      // Bandopa's 32px travelling wave fades onto the baseline at both ends.
      let d=''
      if(until>inset){
        d='M8 0'
        if(amplitude>.01){
          for(let px=inset+1.5;px<until;px+=1.5){
            const envelope=Math.min(1,(px-inset)/12,(until-px)/12)
            const y=Math.sin((px-inset)*Math.PI/16-phase)*amplitude*envelope
            d+='L'+px+' '+y.toFixed(2)
          }
        }
        d+='L'+until+' 0'
      }
      stroke.setAttribute('d',d)
      tail.setAttribute('d',end>x+gap?'M'+(x+gap)+' 0H'+end:'')
      dot.setAttribute('cx',String(end))
      dot.style.opacity=end-x>gap+6?'1':'0'
      handle.style.left=x+'px'
      if(moving||Math.abs(amplitude-target)>.01||Math.abs(held-Number(dragging))>.01)request()
    }
    const resize=new ResizeObserver(()=>{width=node.clientWidth;request()})
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)request()})
    resize.observe(node);observer.observe(node)
    wake.current=request
    media.addEventListener('change',request)
    document.addEventListener('visibilitychange',request)
    request()
    return ()=>{
      cancelAnimationFrame(frame);resize.disconnect();observer.disconnect()
      media.removeEventListener('change',request)
      document.removeEventListener('visibilitychange',request)
    }
  },[from,span,enabled])
  useLayoutEffect(()=>{wake.current()},[position,playing,scrub])
  useLayoutEffect(()=>{
    drag.current=null;setScrub(null);show(null)
  },[from,to])
  const at=(x:number)=>{
    const rect=rail.current!.getBoundingClientRect()
    return from+span*limit((x-rect.left-inset)/Math.max(1,rect.width-2*inset),0,1)
  }
  function cancel(){
    drag.current=null;setScrub(null);show(null);wake.current()
  }
  return <div className="mu-seek" data-playing={playing} data-scrub={scrub!==null}>
    <div ref={rail} role="slider" aria-label={tr("播放进度")} aria-disabled={!enabled} tabIndex={enabled?0:-1}
      aria-valuemin={from} aria-valuemax={to} aria-valuenow={value} aria-valuetext={clock(value)+' / '+clock(to)}
      onFocus={e=>setFocus(e.currentTarget.matches(':focus-visible'))} onBlur={()=>setFocus(false)}
      onPointerDown={e=>{
        if(!enabled||e.button!==0||drag.current)return
        e.preventDefault()
        setFocus(false)
        const rect=e.currentTarget.getBoundingClientRect()
        const delta=e.clientX-rect.left-inset-(rect.width-2*inset)*limit((music.position-from)/span,0,1)
        const offset=Math.abs(delta)<=(e.pointerType==='touch'?22:12)?delta:0
        drag.current={id:e.pointerId,offset,time:at(e.clientX-offset)}
        e.currentTarget.setPointerCapture(e.pointerId)
        setScrub(drag.current.time)
      }}
      onPointerMove={e=>{
        if(!enabled)return
        const current=drag.current
        if(current&&current.id===e.pointerId){
          current.time=at(e.clientX-current.offset);setScrub(current.time)
        }else if(!current&&e.pointerType!=='touch')show(at(e.clientX))
      }}
      onPointerLeave={()=>show(null)}
      onPointerUp={e=>{
        if(drag.current?.id!==e.pointerId)return
        const target=at(e.clientX-drag.current.offset)
        cancel();music.seek(target)
      }}
      onPointerCancel={cancel} onLostPointerCapture={()=>{if(drag.current)cancel()}}
      onKeyDown={e=>{
        if(!enabled)return
        const step=e.shiftKey?10:5
        const map:Record<string,number>={Home:from,End:to,ArrowLeft:value-step,ArrowRight:value+step,ArrowDown:value-step,ArrowUp:value+step,PageUp:value+span/10,PageDown:value-span/10}
        if(Object.prototype.hasOwnProperty.call(map,e.key)){e.preventDefault();e.stopPropagation();show(null);setFocus(true);music.seek(map[e.key])}
      }}>
      <svg aria-hidden="true"><g transform="translate(0 21)"><path ref={rest}/><path ref={wave}/><circle ref={stop} r="2"/></g></svg>
      <i ref={grip} aria-hidden="true"/>
      {tip!==null&&<b aria-hidden="true" style={{left:'clamp(23px, calc(8px + (100% - 16px) * '+limit((tip-from)/span,0,1)+'), 100% - 23px)'}}>{clock(tip)}</b>}
    </div>
    <div className="mu-times"><span>{clock(value)}</span><span>{clock(to)}</span></div>
  </div>
}
