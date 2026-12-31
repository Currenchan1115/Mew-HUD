import { tr } from '../../i18n'
import { extent, shiftGroup, arrange, spacing } from '../settings/layoutTools'
import { useAirLock, useClips, copyClip } from '../waveDesk'
import { LayoutShelf, ClipChooser } from './LayoutShelf'
import { ChoiceMenu } from '../DesktopControls'
import { Presence } from '../Motion'
import { labels, normalizeType, standard, type Typeface } from '../settings/type'
import './layout-extra.css'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react'
import { MdIcon } from '../primitives'
import { ConfirmDialog } from './Md3TeamsPage'
import { music } from '../music/player'
import { PageNotice } from '../components'
import { getSettingsSnapshot, setSettingsSnapshot } from '../settings/cache'
import { SETTINGS_DEFAULTS, type ComponentLayout as Positions } from '../settings/model'
import { activeCenter, bounds, globalScale, H, items as rawItems, layoutPatch, limit, magnet, middle, patchLayout, position, readLayout, same as samePositions, side, W, type Item, type Key } from '../settings/layout'
import { LayoutType, useFontShelf } from './LayoutType'
import type {Typography,Role} from '../settings/type'
import { LayoutFrame } from './LayoutArt'
import { cardGap, mirrored, setOpacity } from '../settings/layout'
import type { DashboardPage } from '../types'

type Layout=Positions & {typography?:Typography}
const same=(a:Layout,b:Layout)=>samePositions(a,b)&&JSON.stringify(a.typography||{})===JSON.stringify(b.typography||{})
const focusFor:Record<Role,Key>={
  all:'scoreboard',score:'scoreboard',timer:'scoreboard',board:'scoreboard',team:'scoreboard',
  name:'leftPlayers',health:'leftPlayers',money:'leftPlayers',stats:'leftPlayers',slot:'leftPlayers',
  feed:'killFeed',radar:'radar',table:'scoreboard',music:'music',tips:'tips'
}
type Drag = { keys:Key[]; id:number; x:number; y:number; ratio:number; key:Key; handle:string; original:Layout }
type Guide = { x?:number; y?:number }
const screens=[
  [1920,1080],[2560,1440],[3840,2160],[3440,1440],[1920,1200],[1440,1080]
] as const
const modes=[['normal','常规'],['death','阵亡'],['flash','闪白'],['clutch','残局'],['pause','战术暂停']]
const corners=['nw','ne','sw','se']
const alignment = [
  ['align_horizontal_left','左对齐'],['align_horizontal_center','水平居中'],['align_horizontal_right','右对齐'],
  ['align_vertical_top','顶部对齐'],['align_vertical_center','垂直居中'],['align_vertical_bottom','底部对齐'],
]
const pct=(n:number)=>Math.round(n*100)
function Field({value,label,unit,step=1,change,mixed=false}:{value:number;mixed?:boolean;label:string;unit:string;step?:number;change:(n:number)=>void}) {
  const [draft,edit]=useState<string|null>(null)
  const cancel=useRef(false)
  return <label className="le-value" data-tip={label}>
    <input type="number" step={step} aria-label={label} value={draft??(mixed?'':value)} placeholder={mixed?'—':undefined}
      onFocus={e=>e.currentTarget.select()}
      onChange={e=>edit(e.currentTarget.value)}
      onKeyDown={e=>{
        if(e.key==='Enter'||e.key==='Escape'){cancel.current=e.key==='Escape';e.currentTarget.blur()}
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault()
          edit(String((draft?Number(draft):value)+(e.key==='ArrowUp'?1:-1)*(e.shiftKey?10:step)))
        }
      }}
      onBlur={()=>{
        if(!cancel.current&&draft?.trim()&&Number.isFinite(+draft))change(+draft)
        edit(null);cancel.current=false
      }}/>
    <span>{unit}</span>
  </label>
}
const pref=(id:string,initial:boolean)=>localStorage.getItem('mew.layout.'+id)===null?initial:localStorage.getItem('mew.layout.'+id)==='true'
function useTool(id:string,initial=false){
  const [on,toggle]=useState(()=>pref(id,initial))
  return [on,()=>{localStorage.setItem('mew.layout.'+id,String(!on));toggle(!on)}] as const
}
export default function Md3ComponentLayoutPage({setPage}:{setPage:(page:DashboardPage)=>void}){
  const [model]=useState(()=>getSettingsSnapshot()||SETTINGS_DEFAULTS)
  const [feedWidth,measureFeed]=useState(500)
  const hud={...model.hud,feedWidth}
  const [base,setBase]=useState<Layout>(()=>({...readLayout(hud),typography:hud.typography}))
  const locked=useAirLock()
  const [collection,plans]=useState(false)
  const [clips,clip]=useState(false)
  const [scenario,simulate]=useState('normal')
  const [screen,resize]=useState(()=>screens.findIndex(([w,h])=>w+'x'+h===localStorage.getItem('mew.layout.resolution')))
  const [typeMode,setTypeMode]=useState(false)
  const [role,setRole]=useState<Role|null>(null)
  const sidebar=useRef<HTMLElement>(null)
  const [data,setData]=useState(base)
  const items = rawItems.map(([key,label,icon]):[Key,string,string]=>[key,tr(label),icon])
  const [key,setPrimary]=useState<Key>(()=>items.find(([k])=>k===localStorage.getItem('mew.layout.selection'))?.[0]||'scoreboard')
  useEffect(()=>{if(!typeMode)localStorage.setItem('mew.layout.selection',key)},[key,typeMode])
  const [group,groupWith]=useState<Key[]>([])
  const keys=[key,...group]
  const multi=group.length>0
  const select=(k:Key)=>{setPrimary(k);groupWith([])}
  const toggleKey=(k:Key)=>{
    if(keys.includes(k)){
      if(keys.length===1)return
      const [first,...rest]=keys.filter(v=>v!==k)
      setPrimary(first);groupWith(rest)
    }else{
      setPrimary(k);groupWith(keys.filter(v=>!middle(v)||!middle(k)))
    }
  }
  const shelf=useFontShelf(data.typography||{},base.typography||{},typeMode)
  const chooseRole=(id:Role|null,target?:Key)=>{
    if(id)select(target||focusFor[id])
    setRole(id)
    if(sidebar.current)sidebar.current.scrollTop=0
  }
  const [grid,toggleGrid]=useTool('grid')
  const [safe,toggleSafe]=useTool('safe')
  const [snap,toggleSnap]=useTool('snap',true)
  const [scene,toggleScene]=useTool('scene',true)
  const [magnify,toggleZoom]=useTool('fontZoom',true)
  const [clean,preview]=useState(false)
  const [comparing,compare]=useState(false)
  const [panel,setPanel]=useState(0)
  const [barStage,setBarStage]=useState(0)
  const showPreview=(open:boolean)=>{
    preview(open)
    simulate('normal')
    setPanel(0)
    setBarStage(0)
  }
  const [mirror,link]=useState(()=>mirrored(base,hud))
  const linked=mirror&&mirrored(data,hud)&&!multi
  const [guides,guide]=useState<Guide>({})
  const [busy,saving]=useState(false)
  const [leave,ask]=useState<{run:()=>void}|null>(null)
  const [notice,notify]=useState<{text:string;error?:boolean}|null>(null)
  const stage=useRef<HTMLDivElement>(null)
  const space=useRef<HTMLDivElement>(null)
  const [view,look]=useState({s:1,x:0,y:0})
  const [hand,grab]=useState(false)
  const [viewport,setViewport]=useState({x:1,y:1})
  useEffect(()=>{
    const area=space.current!,screen=stage.current!
    const monitor=new ResizeObserver(()=>{
      if(screen.offsetWidth&&screen.offsetHeight)setViewport({x:area.clientWidth/screen.offsetWidth,y:area.clientHeight/screen.offsetHeight})
    })
    monitor.observe(area);monitor.observe(screen)
    return ()=>monitor.disconnect()
  },[])
  const pan=useRef<{id:number;x:number;y:number}|null>(null)
  const resetView=()=>look({s:1,x:0,y:0})
  useEffect(()=>{
    resetView()
    grab(false)
    if(typeMode||clean)return
    const area=space.current!
    const wheel=(e:WheelEvent)=>{
      if(!stage.current||drag.current||e.ctrlKey||!e.deltaY)return
      e.preventDefault()
      const rect=stage.current.getBoundingClientRect()
      const dx=(e.clientX-rect.left)/rect.width-.5,dy=(e.clientY-rect.top)/rect.height-.5
      look(v=>{
        const s=limit(Math.round(v.s*Math.exp(-limit(e.deltaY,-180,180)*.0019)*100)/100,1,4)
        const edge=(s-1)/2
        return {s,x:limit(v.x+dx*(v.s-s),-edge,edge),y:limit(v.y+dy*(v.s-s),-edge,edge)}
      })
    }
    const down=(e:KeyboardEvent)=>{
      if(e.code!=='Space'||e.target instanceof HTMLInputElement||document.querySelector('dialog[open]'))return
      if(!area.matches(':hover')||drag.current)return
      e.preventDefault();grab(true)
    }
    const release=()=>{grab(false);pan.current=null}
    const up=(e:KeyboardEvent)=>{if(e.code==='Space')release()}
    area.addEventListener('wheel',wheel,{passive:false})
    window.addEventListener('keydown',down)
    window.addEventListener('keyup',up)
    window.addEventListener('blur',release)
    return ()=>{
      area.removeEventListener('wheel',wheel)
      window.removeEventListener('keydown',down)
      window.removeEventListener('keyup',up)
      window.removeEventListener('blur',release)
    }
  },[typeMode,clean])
  const drag=useRef<Drag|null>(null)
  const slider=useRef<Layout|null>(null)
  const [moving,move]=useState(false)
  const history=useRef<{undo:Layout[];redo:Layout[]}>({undo:[],redo:[]})
  const repeat=useRef({name:'',at:0})
  const [,refresh]=useState(0)
  const current=useRef(data)
  const dirty=!same(data,base)
  const value=data[key]
  const gap=cardGap(value,hud)
  const box=bounds(key,value,hud)
  const zoom=typeMode&&magnify&&!clean&&role&&role!=='all'&&role!=='table'
    ?Math.max(1,Math.min(3,W*.86/box.w,H*.85/box.h)):1
  const camera={'--lt-zoom':zoom,
    '--lt-x':limit(50-(box.x+box.w/2)*zoom*100/W,100-zoom*100,0)+'%',
    '--lt-y':limit(50-(box.y+box.h/2)*zoom*100/H,100-zoom*100,0)+'%'
  } as CSSProperties
  const center=(!clean&&keys.find(middle))||activeCenter(hud)
  const enabled=(k:Key)=>k==='music'?music.opts.popup:middle(k)?activeCenter(hud)===k:k==='radar'||k==='scoreboard'||k==='killFeed'?model.features[k]:true
  const visible=items.filter(([k])=>(!middle(k)||k===center)&&(!clean||enabled(k)))
  const outside=box.x<-.51||box.y<-.51||box.x+box.w>W+.51||box.y+box.h>H+.51
  const union=extent(keys.map(k=>bounds(k,data[k],hud)))
  const distances=moving&&!typeMode?spacing(union,visible.filter(([k])=>!keys.includes(k)&&enabled(k)).map(([k])=>bounds(k,data[k],hud))):[]
  const [width,height]=clean?screens[Math.max(0,screen)]:screens[0]
  const [,,icon]=items.find(([k])=>k===key)!
  const title=items.find(([k])=>k===key)![1]
  const apply=(next:Layout)=>{current.current=next;setData(next)}
  const commit=(next:Layout,from=current.current,group='')=>{
    if(same(from,next))return
    const h=history.current, now=performance.now()
    if(!group||group!==repeat.current.name||now-repeat.current.at>(group.startsWith('type:')?10000:330)||!h.undo.length)h.undo=[...h.undo.slice(-59),from]
    repeat.current={name:group,at:now}
    h.redo=[]
    apply(next);refresh(i=>i+1)
  }
  const update=(patch:Partial<Item>,group='')=>commit(patchLayout(current.current,key,patch,hud,linked),current.current,group)
  const clipboard=useClips<Typeface|Item>(typeMode?'typeface':'component')
  const activeRole=role||'all'
  const clipTarget=typeMode?tr(labels[activeRole][0]):title
  const copy=()=>{
    if(multi&&!typeMode)return
    if(typeMode){
      const t=data.typography?.[activeRole]||data.typography?.all||standard
      const font=t.face==='original'?tr('原版'):shelf.files.find(v=>v.id===t.face)?.name||(!t.face.includes('.')?t.face:tr('导入字体'))
      copyClip('typeface',clipTarget+' · '+font+' '+t.size+'%',t)
    }else copyClip('component',title+' · '+pct(value.scale)+tr('% · 不透明度 ')+pct(value.opacity??1)+'% · '+value.x+', '+value.y,value)
  }
  const paste=(item:Typeface|Item)=>{
    if(!item||typeof item!=='object')return
    if(typeMode&&'face' in item){
      const type=normalizeType({[activeRole]:item})[activeRole]
      if(type)commit({...data,typography:{...data.typography,[activeRole]:type}})
    }else if(!typeMode&&'scale' in item&&[item.scale,item.x,item.y].every(Number.isFinite)){
      update({scale:item.scale,x:item.x,y:item.y,opacity:item.opacity??1,...(side(key)&&Number.isFinite(item.gap)?{gap:item.gap}:{})})
    }
  }
  const load=(next:Layout)=>{
    commit(next)
    link(mirrored(next,hud));select(key)
    notify({text:tr('已载入方案')})
  }
  const undo=(redo=false)=>{
    if(drag.current||busy)return
    const h=history.current
    const next=(redo?h.redo:h.undo).pop()
    if(!next)return
    ;(redo?h.undo:h.redo).push(current.current)
    repeat.current.name=''
    apply(next)
  }
  const point=(x:number,y:number)=>update(position(key,value.scale,x,y,hud,value.gap))
  const align=(i:number)=>{
    if(multi){commit(arrange(data,keys,hud,i));return}
    if(i<3)point((W-box.w)*i/2,box.y)
    else point(box.x,(H-box.h)*(i-3)/2)
  }
  const fit=()=>{
    const scale=Math.max(.3,Math.floor(value.scale*Math.min(1,W/box.w,H/box.h)*1000)/1000)
    const b=bounds(key,{...value,scale},hud)
    update(position(key,scale,limit(b.x,0,W-b.w),limit(b.y,0,H-b.h),hud,value.gap))
  }
  const detail=(k:Key)=>{
    if(typeMode)return
    select(k)
    const b=bounds(k,data[k],hud)
    const s=limit(Math.round(Math.min(W*.74/b.w,H*.72/b.h)*100)/100,1,4)
    const edge=(s-1)/2
    look({s,x:limit((.5-(b.x+b.w/2)/W)*s,-edge,edge),y:limit((.5-(b.y+b.h/2)/H)*s,-edge,edge)})
    requestAnimationFrame(()=>sidebar.current?.querySelector('.le-controls')?.scrollIntoView({behavior:'smooth',block:'nearest'}))
  }
  const start=(e:Press<HTMLButtonElement>,k:Key)=>{
    if(!e.isPrimary||e.button!==0||clean||busy||drag.current)return
    const handle=(e.target as HTMLElement).dataset.handle||''
    if(e.ctrlKey||e.metaKey||e.shiftKey&&!keys.includes(k)){toggleKey(k);return}
    const layers=keys.includes(k)?keys:[k]
    if(layers.length===1)select(k)
    const rect=stage.current!.getBoundingClientRect()
    drag.current={keys:layers,id:e.pointerId,x:e.clientX,y:e.clientY,ratio:W/rect.width,key:k,handle,original:current.current}
    e.currentTarget.setPointerCapture(e.pointerId)
    move(true)
  }
  const track=(e:Press<HTMLButtonElement>)=>{
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    const k=d.key, start=d.original[k], b=bounds(k,start,hud)
    let dx=(e.clientX-d.x)*d.ratio,dy=(e.clientY-d.y)*d.ratio
    if(d.handle){
      const left=d.handle.includes('w'),top=d.handle.includes('n')
      const delta=((left?-dx:dx)*b.w+(top?-dy:dy)*b.h)/(b.w*b.w+b.h*b.h)
      const scale=limit(Math.round(start.scale*(1+delta)*100)/100,.3,2.52)
      const size=bounds(k,{...start,scale},hud)
      const p=position(k,scale,b.x+(left?b.w-size.w:0),b.y+(top?b.h-size.h:0),hud,start.gap)
      apply(patchLayout(d.original,k,p,hud,linked))
      return
    }
    const lock=e.shiftKey?(Math.abs(dx)>Math.abs(dy)?'y':'x'):''
    if(lock==='y')dy=0
    if(lock==='x')dx=0
    const lines:Guide={}
    if(snap&&!e.altKey){
      const groupBox=d.keys.length>1?extent(d.keys.map(v=>bounds(v,d.original[v],hud))):b
      const others=visible.filter(([v])=>!d.keys.includes(v)&&enabled(v)&&!(linked&&side(k)&&side(v)))
      const hit=magnet({...groupBox,x:groupBox.x+dx,y:groupBox.y+dy},others.map(([v])=>bounds(v,d.original[v],hud)),safe,5*d.ratio)
      if(lock!=='x'&&dx){dx+=hit.x.shift;lines.x=hit.x.line}
      if(lock!=='y'&&dy){dy+=hit.y.shift;lines.y=hit.y.line}
    }
    guide(lines)
    apply(d.keys.length>1?shiftGroup(d.original,d.keys,hud,dx,dy):patchLayout(d.original,k,{x:start.x+dx,y:start.y+dy},hud,linked))
  }
  const finish=(cancel=false)=>{
    if(!drag.current)return
    const from=drag.current.original
    drag.current=null;move(false);guide({})
    if(cancel)apply(from)
    else commit(current.current,from)
  }
  const finishSlider=(cancel=false)=>{
    const from=slider.current
    slider.current=null
    if(from)cancel?apply(from):commit(current.current,from)
  }
  const opacity=pct(value.opacity??1)
  const mixed=keys.some(k=>pct(data[k].opacity??1)!==opacity)
  const changeOpacity=(n:number)=>{
    const next=setOpacity(current.current,keys,Math.round(n)/100)
    if(slider.current)apply(next)
    else commit(next,current.current,'opacity'+keys.join())
  }
  const opacityField=<div className="le-gap lp-opacity" key={keys.join()}>
    <strong data-tip={tr('HUD 整体 ')+pct(hud.overlayOpacity)+'%'+(mixed?'':tr(' · 叠加后 ')+Math.round(opacity*hud.overlayOpacity)+'%')}>{tr("不透明度")}</strong>
    <input type="range" min="0" max="100" step="1" value={opacity} aria-label={tr("组件不透明度")}
      aria-valuetext={mixed?tr('多种不透明度'):opacity+'%'} style={{backgroundSize:opacity+'% 100%'}}
      onPointerDown={()=>{slider.current=current.current}} onChange={e=>changeOpacity(Number(e.target.value))}
      onPointerCancel={()=>finishSlider(true)} onPointerUp={()=>finishSlider()} onLostPointerCapture={()=>finishSlider()} onBlur={()=>finishSlider()}/>
    <Field label={tr("不透明度百分比")} unit="%" value={opacity} mixed={mixed} change={changeOpacity}/>
  </div>
  const save=async()=>{
    if(locked){notify({text:tr('播出已锁定'),error:true});return}
    if(busy||drag.current||!window.umaAPI)return
    const next=current.current
    if(same(next,base))return
    saving(true)
    try{
      const {typography={},...positions}=next
      const hudPatch=samePositions(next,base)?{typography}:{...layoutPatch(positions,hud),typography}
      const result=await window.umaAPI.saveConfig({hud:hudPatch})
      if(!result.success)throw new Error(result.error||tr('保存失败'))
      const snapshot=getSettingsSnapshot()||model
      setSettingsSnapshot({...snapshot,hud:{...snapshot.hud,...hudPatch}})
      setBase(next);notify({text:tr('布局已保存')})
    }catch(err){notify({text:err instanceof Error?err.message:tr('未能保存布局'),error:true})}
    finally{saving(false)}
  }
  useEffect(()=>{
    if(!notice)return
    const timer=window.setTimeout(()=>notify(null),notice.error?4500:1900)
    return ()=>window.clearTimeout(timer)
  },[notice])
  useEffect(()=>{
    const before=(e:Event)=>{
      if(!dirty&&!busy)return
      e.preventDefault()
      if(!busy)ask({run:(e as CustomEvent<()=>void>).detail})
    }
    const hotkey=(e:KeyboardEvent)=>{
      if(busy||leave||e.isComposing||comparing||e.defaultPrevented||document.querySelector('dialog[open],:popover-open'))return
      const typing=e.target instanceof HTMLInputElement
      const cmd=e.ctrlKey||e.metaKey
      if(cmd&&e.key.toLowerCase()==='s'){
        e.preventDefault()
        if(e.target instanceof HTMLInputElement)e.target.blur()
        void save();return
      }
      if(typing||e.target instanceof HTMLTextAreaElement)return
      if(cmd&&!clean&&!moving&&(typeMode||!multi)){
        if(e.key.toLowerCase()==='c'){e.preventDefault();copy();return}
        if(e.key.toLowerCase()==='v'&&clipboard.length){
          e.preventDefault()
          if(e.shiftKey)clip(true)
          else paste(clipboard[0].data)
          return
        }
      }
      if(e.key==='Escape'){
        if(drag.current)finish(true)
        else if(clean)showPreview(false)
        else if(typeMode&&role)chooseRole(null)
        else if(multi)select(key)
        else if(view.s>1)resetView()
        else setPage('settings')
        return
      }
      if(drag.current)return
      if(cmd&&['z','y'].includes(e.key.toLowerCase())){
        e.preventDefault();undo(e.shiftKey||e.key.toLowerCase()==='y');return
      }
      const delta:Record<string,number[]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}
      const dir=delta[e.key]
      if(dir&&!clean&&!typeMode){
        e.preventDefault()
        const step=e.shiftKey?10:1
        if(multi){commit(shiftGroup(data,keys,hud,step*dir[0],step*dir[1]),data,'move'+keys.join());return}
        update({x:value.x+step*dir[0],y:value.y+step*dir[1]},'move'+key)
      }
    }
    const changeHistory=(e:Event)=>{
      if(!document.querySelector('dialog[open]'))undo((e as CustomEvent<string>).detail==='redo')
    }
    window.addEventListener('wave-history',changeHistory)
    window.addEventListener('layout-before-leave',before)
    window.addEventListener('keydown',hotkey)
    return ()=>{window.removeEventListener('wave-history',changeHistory);window.removeEventListener('layout-before-leave',before);window.removeEventListener('keydown',hotkey)}
  })
  const tool=(symbol:string,label:string,action:()=>void,pressed?:boolean,disabled=false)=>
    <button type="button" data-tip={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={action}><MdIcon>{symbol}</MdIcon></button>

  return <div className="le-root" data-clean={clean}>
    <header className="le-top">
      <button className="le-back" onClick={()=>setPage('settings')}><MdIcon>arrow_back</MdIcon>{tr("设置")}</button>
      <div className="le-tools">
        {tool('undo',tr('撤销 · Ctrl Z'),()=>undo(),undefined,!history.current.undo.length)}
        {tool('redo',tr('重做 · Ctrl Shift Z'),()=>undo(true),undefined,!history.current.redo.length)}
      </div>
      <div className="le-tools lp-tools">
        {tool('collections_bookmark',tr('布局方案'),()=>plans(true))}
        {tool('content_copy',tr('复制')+clipTarget+' · Ctrl C',copy,undefined,multi&&!typeMode)}
        {tool('content_paste',tr('剪贴板 · Ctrl Shift V'),()=>clip(true),undefined,!clipboard.length||multi&&!typeMode)}
      </div>
      <div className="le-spacer"/>
      {dirty&&<button className="le-compare" aria-pressed={comparing} data-tip={tr("按住查看上次保存的布局")}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);compare(true)}}
        onPointerUp={()=>compare(false)} onPointerCancel={()=>compare(false)} onLostPointerCapture={()=>compare(false)}
        onKeyDown={e=>{if(e.key===' ')compare(true)}} onKeyUp={()=>compare(false)} onBlur={()=>compare(false)}>
        <MdIcon>compare</MdIcon>{tr("按住对比")}
      </button>}
      <button className="lp-reset" disabled={locked} data-tip={locked?tr('播出已锁定'):typeMode?tr('恢复所有字体'):tr('恢复全部组件的默认位置和比例')} onClick={()=>commit(typeMode?{...data,typography:{}}:{...SETTINGS_DEFAULTS.hud.componentLayout,typography:data.typography})}><MdIcon>restart_alt</MdIcon>{typeMode?tr('重置字体'):tr('重置布局')}</button>
      <button className="le-save" data-tip={locked?tr('播出已锁定'):'Ctrl S'} disabled={locked||!dirty||busy||!window.umaAPI} onClick={()=>void save()}>
        <MdIcon>{locked?'lock':dirty?'save':'check'}</MdIcon>{locked?tr('播出已锁定'):busy?tr('正在保存'):dirty?tr('保存布局'):tr('已保存')}
      </button>
    </header>
    <section className="le-stage">
      <header>
        <div className="le-tools">
          {typeMode?tool('zoom_in',tr('放大当前文字所在组件'),toggleZoom,magnify):<>
          {tool('grid_4x4',tr('网格'),toggleGrid,grid)}
          {tool('crop_free',tr('安全区 · 5%'),toggleSafe,safe)}
          {tool('align_center',tr('智能吸附 · Alt 暂停'),toggleSnap,snap)}</>}
        </div>
        {clean&&model.features.scoreboard&&<div className="le-panels" aria-label={tr("计分板预览")}>
          {[tr('常规'),tr('装备价值'),tr('回合走势')].map((s,i)=><button key={s} aria-pressed={panel===i} onClick={()=>{simulate('normal');setPanel(i)}}>{s}</button>)}
        </div>}
        {clean&&model.features.radar&&tool('map',[tr('收起地图栏'),tr('收起道具栏'),tr('展开地图栏和道具栏')][barStage],()=>setBarStage((barStage+1)%3),barStage>0)}
        <div className="le-spacer"/>
        {tool('landscape',tr('地图背景'),toggleScene,scene)}
        <button className="le-look" aria-pressed={clean} onClick={()=>showPreview(!clean)}>
          <MdIcon>{clean?'edit':'visibility'}</MdIcon>{clean?tr('编辑'):tr('预览')}
        </button>
      </header>
      <div className="le-space" ref={space} data-hand={hand}
        onPointerDownCapture={e=>{
          if(typeMode||clean||drag.current||(!hand&&e.button!==1))return
          e.preventDefault();e.stopPropagation()
          pan.current={id:e.pointerId,x:e.clientX-view.x*stage.current!.offsetWidth,y:e.clientY-view.y*stage.current!.offsetHeight}
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e=>{
          const p=pan.current,el=stage.current
          if(!p||!el||p.id!==e.pointerId)return
          const edge=(view.s-1)/2
          look({...view,x:limit((e.clientX-p.x)/el.offsetWidth,-edge,edge),y:limit((e.clientY-p.y)/el.offsetHeight,-edge,edge)})
        }}
        onLostPointerCapture={()=>{pan.current=null}}
        onPointerUp={()=>{pan.current=null}} onPointerCancel={()=>{pan.current=null}}>
        <div ref={stage} style={{width:'min(100cqw,'+(width/height*100)+'cqh)',aspectRatio:width+'/'+height,transform:'translate('+view.x*100+'%,'+view.y*100+'%) scale('+view.s+')'}} className="le-screen"  data-type={typeMode} data-scene={scene} data-clean={clean||comparing} data-moving={moving} aria-label={tr("HUD 画布")}>
          <div className="le-cross"/>
          <div className="lt-camera" style={camera}>
          <LayoutFrame resolution={[width,height]} selectedCenter={center} scenario={scenario} role={typeMode?role:null} model={model} typography={(comparing?base:data).typography||{}} fontSources={shelf.urls} data={comparing?base:data} focus={key} clean={clean} onMeasure={measureFeed} panel={panel} barStage={barStage}/>
          </div>
          {!typeMode&&grid&&!clean&&!comparing&&<div className="le-grid"/>}
          {!typeMode&&safe&&!clean&&!comparing&&<div className="le-safe"/>}
          {zoom===1&&(!typeMode||role!=='table')&&!clean&&!comparing&&visible.map(([k,label])=>{
            const b=bounds(k,data[k],hud),active=!clean&&keys.includes(k)
            return <button key={k} type="button" className="le-item" data-key={k}
              aria-label={typeMode?label+tr(' · 编辑字体'):label+tr(' · 拖动定位')} aria-pressed={active} data-off={!enabled(k)}
              tabIndex={clean?-1:0} style={{left:b.x/W*100+'%',top:b.y/H*100+'%',width:b.w/W*100+'%',height:b.h/H*100+'%'}}
              onPointerDown={e=>{if(!typeMode)start(e,k)}} onPointerMove={track} onPointerUp={()=>finish()}
              onPointerCancel={()=>finish(true)} onLostPointerCapture={()=>finish()}
              onDoubleClick={()=>detail(k)}
              onClick={e=>{
                if(e.detail===0&&!typeMode){if(e.ctrlKey||e.metaKey||e.shiftKey)toggleKey(k);else select(k)}
                if(typeMode)chooseRole(k==='scoreboard'?'score':k==='killFeed'?'feed':k==='radar'||k==='tips'||k==='music'?k:'name',k)
              }}>
              {active&&!multi&&!typeMode&&corners.map(c=><i key={c} data-handle={c} data-tip={tr("拖动缩放")}/>)}
            </button>
          })}
          {distances.map((d,i)=><b className="lp-line" key={i} data-axis={d.axis} style={{
            left:d.x/W*100+'%',top:d.y/H*100+'%',width:d.axis==='x'?d.length/W*100+'%':1,height:d.axis==='y'?d.length/H*100+'%':1
          }}><span style={{scale:1/view.s}}>{Math.round(d.length)}</span></b>)}
          {guides.x!==undefined&&<i className="le-guide-x" style={{left:guides.x/W*100+'%'}}/>}
          {guides.y!==undefined&&<i className="le-guide-y" style={{top:guides.y/H*100+'%'}}/>}
        </div>
      </div>
      <footer className="lp-footer">
        {clean?<ChoiceMenu label={tr("输出预览")} value={String(Math.max(0,screen))} options={screens.map(([w,h],i)=>({value:String(i),label:w+' × '+h}))} onChange={v=>{
          resize(+v);const [w,h]=screens[+v];localStorage.setItem('mew.layout.resolution',w+'x'+h)
        }}/>:!typeMode?<button className="dc-zoom" onClick={resetView} data-tip={tr("滚轮缩放 · 空格拖动 · 点击复位")} aria-label={tr("重置画布视图")}>
          {view.s>1?<svg viewBox="0 0 1920 1080" className="lp-map" aria-label={tr("可视区域")}>
            {visible.map(([k])=>{
              const b=bounds(k,data[k],hud)
              return <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} rx="32" fill="currentColor" opacity={keys.includes(k)?1:.4}/>
            })}
            <rect x={(.5-(.5*viewport.x+view.x)/view.s)*W} y={(.5-(.5*viewport.y+view.y)/view.s)*H} width={W*viewport.x/view.s} height={H*viewport.y/view.s} fill="var(--key)" fillOpacity=".18" stroke="var(--key)" strokeWidth="55"/>
          </svg>:<MdIcon>fit_screen</MdIcon>}{pct(view.s)}%</button>:<span>1920 × 1080</span>}
        <span className="lp-hint">{clean?tr('场景仅用于预览'):typeMode?zoom>1?tr('仅放大预览'):tr('点选组件调整字体'):moving?'X '+value.x+'　Y '+value.y+'　'+pct(value.scale)+'%':multi?tr('拖动组合 · Esc 取消多选'):tr('Ctrl 多选 · 双击编辑 · 滚轮缩放')}</span>
        {(clean||!typeMode)&&<ChoiceMenu label={tr("模拟场景")} value={scenario} options={modes.map(([value,label])=>({value,label:tr(label)}))}
          onChange={v=>{simulate(v);setPanel(0)}}/>}
      </footer>
    </section>
    <aside className="le-sidebar" ref={sidebar}>
      <div className="lt-mode">
        <button aria-pressed={!typeMode} onClick={()=>{setTypeMode(false);preview(false);chooseRole(null)}}><MdIcon>dashboard</MdIcon>{tr("布局")}</button>
        <button aria-pressed={typeMode} onClick={()=>{simulate('normal');select(key);setTypeMode(true);preview(false);chooseRole(null)}}><MdIcon>text_fields</MdIcon>{tr("字体")}</button>
      </div>
      {typeMode?<LayoutType value={data.typography||{}} role={role} choose={chooseRole} shelf={shelf}
        notice={(text,error)=>notify({text,error})}
        change={(typography,group)=>commit({...current.current,typography},current.current,group)}/>:<>
      <nav aria-label={tr("选择 HUD 组件")}>
        {items.map(([k,label,symbol])=><button key={k} data-tip={label+' · '+pct(data[k].scale)+tr('% · 不透明度 ')+pct(data[k].opacity??1)+tr('% · Ctrl 多选')} data-key={k}
          aria-pressed={keys.includes(k)} onDoubleClick={()=>detail(k)} onClick={e=>{
            if(e.ctrlKey||e.metaKey||e.shiftKey)toggleKey(k)
            else {select(k);if(view.s>1)detail(k)}
            preview(false)
          }}>
          <MdIcon filled={keys.includes(k)}>{symbol}</MdIcon>{label}
          {enabled(k)&&data[k].opacity===0&&<i data-tip={tr("不透明度为 0%")}/>}
          {!enabled(k)&&<i data-tip={middle(k)?tr('备用布局'):tr('已关闭')}/>}
        </button>)}
      </nav>
      {multi?<section className="le-controls lp-group">
        <header><MdIcon>select_all</MdIcon><strong>{tr("已选")} {keys.length} {tr("项")}</strong><div className="le-spacer"/>{tool('close',tr('取消多选'),()=>select(key))}</header>
        {opacityField}
        <div className="le-align" role="group" aria-label={tr("组合对齐")}>
          {alignment.map(([symbol,label],i)=><button key={symbol} data-tip={tr(label)} aria-label={tr(label)} onClick={()=>align(i)}><MdIcon>{symbol}</MdIcon></button>)}
        </div>
        <div className="le-axes">
          <button disabled={keys.length<3} onClick={()=>align(6)}><MdIcon>horizontal_distribute</MdIcon>{tr("水平等距")}</button>
          <button disabled={keys.length<3} onClick={()=>align(7)}><MdIcon>vertical_distribute</MdIcon>{tr("垂直等距")}</button>
        </div>
        <small>{keys.length<3?tr('再选一项可等距分布'):tr('拖动任一选中组件可整体移动')}</small>
      </section>:<section className="le-controls" key={key}>
        <header><MdIcon>{icon}</MdIcon><strong>{title}</strong>
          <div className="le-spacer"/>{tool('restart_alt',tr('重置选中组件'),()=>update({x:0,y:0,scale:1,gap:undefined,opacity:1}),undefined,locked)}
        </header>
        {!enabled(key)&&<small>{middle(key)?tr('切换中卡样式后显示'):key==='music'?tr('已在音乐页关闭'):tr('已在显示设置中关闭')}</small>}
        {side(key)&&<button className="le-link" aria-pressed={linked} onClick={()=>{
          if(!linked)commit(patchLayout(data,key,value,hud,true))
          link(!linked)
        }}><MdIcon>{linked?'link':'link_off'}</MdIcon>{tr("左右镜像")}<MdIcon>{linked?'toggle_on':'toggle_off'}</MdIcon></button>}
        <div className="le-scale">
          <strong data-tip={tr('相对 HUD 整体比例 ')+pct(globalScale(hud))+'%'}>{tr("缩放")}</strong>
          <Field value={pct(value.scale)} label={tr("缩放比例")} unit="%" change={n=>update({scale:n/100})}/>
        </div>
        <div className="le-range">
          {tool('remove',tr('缩小 1%'),()=>update({scale:(pct(value.scale)-1)/100},'scale'+key))}
          <input aria-label={tr("组件缩放")} type="range" min="30" max="252" value={pct(value.scale)}
            style={{backgroundSize:(pct(value.scale)-30)/222*100+'% 100%'}}
            onPointerDown={()=>{slider.current=current.current}}
            onChange={e=>{
              const p={scale:Number(e.target.value)/100}
              if(slider.current)apply(patchLayout(current.current,key,p,hud,linked))
              else update(p,'scale'+key)
            }}
            onPointerCancel={()=>finishSlider(true)} onPointerUp={()=>finishSlider()} onLostPointerCapture={()=>finishSlider()} onBlur={()=>finishSlider()}/>
          {tool('add',tr('放大 1%'),()=>update({scale:(pct(value.scale)+1)/100},'scale'+key))}
        </div>
        {opacityField}
        {side(key)&&<div className="le-gap">
          <strong>{tr("间距")}</strong>
          <input type="range" aria-label={tr("侧卡间距")} min="0" max="48" value={gap} style={{backgroundSize:gap/48*100+'% 100%'}}
            onPointerDown={()=>{slider.current=current.current}}
            onChange={e=>{
              const patch={gap:Number(e.target.value)}
              if(slider.current)apply(patchLayout(current.current,key,patch,hud,linked))
              else update(patch,'gap'+key)
            }}
            onPointerCancel={()=>finishSlider(true)} onPointerUp={()=>finishSlider()} onLostPointerCapture={()=>finishSlider()} onBlur={()=>finishSlider()}/>
          <Field label={tr("间距像素")} unit="px" value={gap} change={gap=>update({gap})}/>
        </div>}
        <div className="le-label"><strong>{tr("位置偏移")}</strong><span>px</span></div>
        <div className="le-axes">
          <Field label={tr("水平偏移")} unit="X" value={value.x} change={x=>update({x:Math.round(x)})}/>
          <Field label={tr("垂直偏移")} unit="Y" value={value.y} change={y=>update({y:Math.round(y)})}/>
        </div>
        <div className="le-align" role="group" aria-label={tr("画面对齐")}>
          {alignment.map(([symbol,label],i)=><button key={symbol} type="button" data-tip={tr(label)} aria-label={tr(label)} onClick={()=>align(i)}><MdIcon>{symbol}</MdIcon></button>)}
        </div>
        {outside&&<button className="le-fit" onClick={fit}><MdIcon>fit_screen</MdIcon>{tr("移回画面")}</button>}
      </section>}
      </>}
    </aside>
    <Presence>{collection&&<LayoutShelf hud={hud} data={data} load={load} close={()=>plans(false)}/>}</Presence>
    <ClipChooser open={clips} close={()=>clip(false)} rows={clipboard} paste={paste} title={clipTarget}/>
    <ConfirmDialog open={!!leave} title={tr("离开布局编辑？")} description={tr("布局尚未保存。")} confirmLabel={tr("放弃修改")} onCancel={()=>ask(null)} onConfirm={()=>leave?.run()}/>
    <PageNotice notice={notice}/>
  </div>
}
