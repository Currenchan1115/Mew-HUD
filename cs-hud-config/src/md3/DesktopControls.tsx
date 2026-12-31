import { tr } from '../i18n'
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './components'
import { PixelPicker } from './PixelPicker'

type Anchor = RefObject<HTMLButtonElement>
export function Flyout({anchor,close,label,children,id,kind,pick}:{
  anchor:Anchor,close:()=>void,label:string,children:ReactNode,id:string,kind:string,pick?:()=>void
}){
  const ref=useRef<HTMLDivElement>(null)
  const dismiss=useRef(close)
  dismiss.current=close
  useLayoutEffect(()=>{
    const el=ref.current!, button=anchor.current!
    el.setAttribute('popover','manual')
    el.showPopover()
    function position(){
      const a=button.getBoundingClientRect()
      const available=innerHeight-24
      const w=el.offsetWidth,h=Math.min(available,el.offsetHeight)
      const left=Math.max(12,Math.min(innerWidth-w-12,a.left+(a.width-w)/2))
      const below=a.bottom+8
      const y=below+h<innerHeight-10 ? below : a.top>h+16 ? a.top-h-8 : a.top+(a.height-h)/2
      el.style.left=left+'px'
      el.style.top=Math.max(12,Math.min(innerHeight-h-12,y))+'px'
      el.style.transformOrigin=(a.left+a.width*.5-left)+'px '+(y>=a.bottom?'top':'bottom')
    }
    position()
    const outside=(event:Event)=>{
      if(!el.hasAttribute('data-picking')&&event.target instanceof Node&&!el.contains(event.target)&&!button.contains(event.target))dismiss.current()
    }
    const key=(event:KeyboardEvent)=>{
      if(event.isComposing)return
      if(event.key==='Escape'){
        event.preventDefault()
        event.stopImmediatePropagation()
        dismiss.current()
        button.focus({preventScroll:true})
      }else if(event.key==='Tab'){
        const nodes=[...el.querySelectorAll<HTMLElement>('button:enabled:not([tabindex="-1"]),input:enabled,[tabindex="0"]')]
        const end=event.shiftKey?0:nodes.length-1
        if(nodes[end]===document.activeElement){
          event.preventDefault()
          nodes[event.shiftKey?nodes.length-1:0]?.focus()
        }
      }
    }
    const scroll=(event:Event)=>{
      if(event.target instanceof Node&&!el.contains(event.target))position()
    }
    const resize=new ResizeObserver(position)
    resize.observe(el)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    document.addEventListener('keydown',key,true)
    document.addEventListener('scroll',scroll,true)
    window.addEventListener('resize',position)
    el.querySelector<HTMLElement>('[data-initial]')?.focus({preventScroll:true})
    return ()=>{
      resize.disconnect()
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
      document.removeEventListener('keydown',key,true)
      document.removeEventListener('scroll',scroll,true)
      window.removeEventListener('resize',position)
      if(el.matches(':popover-open'))el.hidePopover()
    }
  },[anchor])
  return createPortal(<div className={'mw-popup mw-'+kind} id={id} ref={ref} role="dialog" aria-label={label}
    onKeyDown={e=>{
      e.stopPropagation()
      if(pick&&!e.nativeEvent.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&e.key.toLowerCase()==='i'){
        e.preventDefault()
        pick()
      }
    }} onClick={e=>e.stopPropagation()}>{children}</div>,
    anchor.current?.closest('dialog')||document.body)
}

type Option={value:string,label:string,icon?:ReactNode,search?:string}
export function ChoiceMenu({label,value,options,onChange,disabled=false}:{
  label:string,value:string,options:Option[],onChange:(value:string)=>void,disabled?:boolean
}){
  const anchor=useRef<HTMLButtonElement>(null)
  const id=useId()
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [cursor,setCursor]=useState(0)
  const selected=options.find(o=>o.value===value)
  const term=query.normalize('NFKC').trim().toLowerCase()
  const rows=term?options.filter(o=>(o.label+' '+(o.search||'')).normalize('NFKC').toLowerCase().includes(term)):options
  function show(){
    setOpen(true)
    setQuery('')
    setCursor(Math.max(0,options.indexOf(selected!)))
  }
  function choose(o:Option){
    setOpen(false)
    onChange(o.value)
    anchor.current?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(open)document.getElementById(id+'-'+cursor)?.scrollIntoView({block:'nearest'})
  },[cursor,query,open,id])
  return <>
    <button className="mw-choice" type="button" ref={anchor} disabled={disabled} aria-label={label}
      aria-haspopup="dialog" aria-controls={open?id:undefined} aria-expanded={open}
      onKeyDown={e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();show()}}}
      onClick={()=>open?setOpen(false):show()}>
      {selected?.icon}<strong>{selected?.label||label}</strong><Icon>expand_more</Icon>
    </button>
    {open&&<Flyout anchor={anchor} id={id} label={label} kind="options" close={()=>setOpen(false)}>
      <div className="mw-find"><Icon>search</Icon>
        <input role="combobox" data-initial aria-label={tr('搜索')+label} aria-expanded="true" aria-controls={id+'-list'}
          aria-activedescendant={rows[cursor]?id+'-'+cursor:undefined}
          value={query} placeholder={tr("搜索")} autoComplete="off" onChange={e=>{setQuery(e.target.value);setCursor(0)}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing||!rows.length)return
            if(e.key==='Enter'){e.preventDefault();if(rows[cursor])choose(rows[cursor])}
            if(['ArrowDown','ArrowUp'].includes(e.key)){
              e.preventDefault()
              setCursor((cursor+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length)
            }
          }}/>
        <button type="button" aria-label={tr("关闭")} onClick={()=>{setOpen(false);anchor.current?.focus()}}><Icon>close</Icon></button>
      </div>
      <div className="mw-items" role="listbox" id={id+'-list'} aria-label={label}>
        {rows.map((o,i)=><button type="button" role="option" aria-selected={o.value===value} id={id+'-'+i}
          key={o.value} data-current={i===cursor||undefined} tabIndex={-1} onClick={()=>choose(o)}>
          {o.icon}<strong>{o.label}</strong>{o.value===value&&<Icon>check</Icon>}
        </button>)}
        {!rows.length&&<div className="mw-empty">{tr("没有匹配项")}</div>}
      </div>
    </Flyout>}
  </>
}

type HSV={h:number,s:number,v:number}
const bound=(v:number)=>Math.min(1,Math.max(0,v))
function hsv(hex:string,hue=0):HSV {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  const v=Math.max(r,g,b),d=v-Math.min(r,g,b)
  const h=!d?hue:((v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360
  return {h,s:v?d/v:0,v}
}
function rgb({h,s,v}:HSV){
  return '#'+[5,3,1].map(n=>{
    const k=(n+h/60)%6
    return Math.round((v-v*s*bound(Math.min(k,4-k)))*255).toString(16).padStart(2,'0')
  }).join('')
}
let recent:string[]=[]
const byteAlpha=(hex:string)=>hex.length===9?parseInt(hex.slice(7),16):255
const rgbaHex=(hex:string,a:number)=>hex.slice(0,7)+(a<255?a.toString(16).padStart(2,'0'):'')
const checker='repeating-conic-gradient(#8c8c93 0 25%,#e4e4ea 0 50%) center / 10px 10px'
const chip=(v:string)=>v.length===9?'linear-gradient('+v+','+v+'),'+checker:v
export function ColorWell({label,value,onChange,onPreview,compact=false,allowAlpha=false}:{
  label:string,value:string,onChange:(v:string)=>void,onPreview?:(hex:string|null)=>void,compact?:boolean,allowAlpha?:boolean
}){
  const id=useId()
  const anchor=useRef<HTMLButtonElement>(null)
  const safe=(allowAlpha?/^#[0-9a-f]{6}([0-9a-f]{2})?$/i:/^#[0-9a-f]{6}$/i).test(value)?value:'#777970'
  const [alpha,setAlpha]=useState(()=>byteAlpha(safe))
  const [open,setOpen]=useState(false)
  const [color,paint]=useState(()=>hsv(safe))
  const [sampling,sampleAt]=useState<{x:number,y:number}>()
  const [error,setError]=useState('')
  const code=useRef<HTMLInputElement>(null)
  function pick(x=innerWidth/2,y=innerHeight/2){
    setError('')
    sampleAt({x,y})
  }
  function sampled(hex?:string,message=''){
    sampleAt(undefined)
    setError(message)
    if(hex)choose(rgbaHex(hex,alpha))
    requestAnimationFrame(()=>code.current?.focus({preventScroll:true}))
  }
  const [text,setText]=useState(safe)
  const swatch=open?rgbaHex(rgb(color),alpha):safe
  const [red,green,blue]=[1,3,5].map(i=>parseInt(swatch.slice(i,i+2),16))
  const icon=(red*299+green*587+blue*114)>145000?'#171821':'#fff'
  const validHex=(v:string)=>(allowAlpha?/^#[\da-f]{6}([\da-f]{2})?$/i:/^#[\da-f]{6}$/i).test(v)
  const valid=validHex(text)
  const preview=rgbaHex(rgb(color),alpha)
  const live=useRef(onPreview)
  live.current=onPreview
  useLayoutEffect(()=>{
    if(!open||!live.current)return
    const next=preview===safe.toLowerCase()?null:preview
    const tick=requestAnimationFrame(()=>live.current?.(next))
    return ()=>cancelAnimationFrame(tick)
  },[open,preview,safe])
  useLayoutEffect(()=>{
    if(open)return ()=>live.current?.(null)
  },[open])
  const change=(next:HSV)=>{paint(next);setText(rgbaHex(rgb(next),alpha))}
  const choose=(hex:string)=>{paint(hsv(hex,color.h));setAlpha(byteAlpha(hex));setText(hex)}
  function finish(save:boolean){
    if(save&&valid){
      recent=[preview,...recent.filter(c=>c!==preview)].slice(0,8)
      if(preview!==safe.toLowerCase())onChange(preview)
    }
    setOpen(false)
    anchor.current?.focus({preventScroll:true})
  }
  function sample(e:React.PointerEvent<HTMLDivElement>){
    const r=e.currentTarget.getBoundingClientRect()
    change({...color,s:bound((e.clientX-r.left)/r.width),v:bound(1-(e.clientY-r.top)/r.height)})
  }
  const swatches=[...new Set([...recent.filter(c=>allowAlpha||c.length===7),'#7c8df5','#e36c81','#fda550','#52cc9e','#46b6ed','#ac88f7','#f2f1f8','#20232c'])].slice(0,8)
  return <>
    <button type="button" ref={anchor} aria-label={label} aria-expanded={open} aria-haspopup="dialog"
      className={'mw-color'+(compact?' is-compact':'')} onClick={e=>{
        choose(safe);setError('');setOpen(!open)
        if(!open&&e.shiftKey)pick(e.clientX,e.clientY)
      }}>
      <i style={{background:chip(swatch),'--swatch-icon':icon} as React.CSSProperties}><Icon>colorize</Icon></i>
      {!compact&&<><span>{label}<strong>{(open?preview:safe).toUpperCase()}</strong></span><Icon>expand_more</Icon></>}
    </button>
    {open&&<Flyout anchor={anchor} id={id} label={label} kind="palette" pick={pick} close={()=>{sampleAt(undefined);setOpen(false)}}>
      <div className="mw-head"><strong>{label}</strong>
        <button className="mw-dropper" type="button" aria-label={tr('吸管取色')} aria-keyshortcuts="I"
          data-tip={tr('吸管取色')+' · I'} onClick={e=>e.detail?pick(e.clientX,e.clientY):pick()}><Icon>colorize</Icon></button>
        <button aria-label={tr("恢复原色")} type="button" data-tip={tr("恢复原色")} onClick={()=>choose(safe)}><Icon>restart_alt</Icon></button>
      </div>
      {error&&<div className="mw-sample-error" role="status">{error}</div>}
      {sampling&&<PixelPicker start={sampling} finish={sampled}/>}
      <div className="mw-plane" style={{backgroundColor:'hsl('+color.h+' 100% 50%)'}}
        tabIndex={0} role="group" aria-label={tr("左右调饱和度，上下调亮度")}
        onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);sample(e)}}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))sample(e)}}
        onKeyDown={e=>{
          const step=e.shiftKey?.1:.01
          if(e.key.startsWith('Arrow')){
            e.preventDefault()
            change({...color,s:bound(color.s+step*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))),
              v:bound(color.v+step*(Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown')))})
          }
        }}>
        <i style={{left:color.s*100+'%',top:(1-color.v)*100+'%',background:rgb(color)}}/>
      </div>
      <input className="mw-hue" type="range" min={0} max={360} aria-label={tr("色相")} value={Math.round(color.h)}
        onChange={e=>change({...color,h:+e.target.value})}/>
      {allowAlpha&&<label className="mw-alpha" style={{'--mw-rgb':rgb(color)} as React.CSSProperties}>
        <input className="mw-hue" type="range" min={0} max={100} step={1} aria-label={tr('不透明度')}
          value={Math.round(alpha*100/255)} onChange={ev=>{
            const n=Math.round(Number(ev.target.value)*255/100)
            setAlpha(n);setText(rgbaHex(rgb(color),n))
          }}/>
        <output>{Math.round(alpha*100/255)}%</output>
      </label>}
      <div className="mw-swatches">{swatches.map(c=><button type="button" style={{background:chip(c)}} key={c}
        aria-pressed={c===preview} aria-label={c} data-tip={c.toUpperCase()} onClick={()=>choose(c.length===9?c:rgbaHex(c,alpha))}/>)}</div>
      <div className="mw-edit">
        <button type="button" data-tip={tr("恢复原色")} aria-label={tr("原色与新色")} onClick={()=>choose(safe)}
          style={{background:'linear-gradient(90deg,'+safe+' 50%,'+preview+' 50%),'+checker}}/>
        <input ref={code} data-initial value={text} aria-label={tr("十六进制色值")} aria-invalid={!valid} spellCheck={false}
          onFocus={e=>e.currentTarget.select()} onChange={e=>{
            const hex='#'+e.target.value.trim().replace(/^#/,'').slice(0,allowAlpha?8:6)
            setText(hex)
            if(validHex(hex)){paint(hsv(hex,color.h));if(hex.length===9)setAlpha(byteAlpha(hex))}
          }} onKeyDown={e=>{if(e.key==='Enter'&&valid){e.preventDefault();finish(true)}}}/>
        <button type="button" aria-label={tr("取消改色")} onClick={()=>finish(false)}><Icon>close</Icon></button>
        <button type="button" disabled={!valid} aria-label={tr("应用颜色")} onClick={()=>finish(true)}><Icon>check</Icon></button>
      </div>
    </Flyout>}
  </>
}
