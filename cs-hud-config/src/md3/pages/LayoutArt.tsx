import { tr } from '../../i18n'
import { useLayoutEffect, useRef, useState } from 'react'
import type {Typography,Role} from '../settings/type'
import { music } from '../music/player'
import { sleeve } from '../music/art'
import { api, type Player } from '../../api/client'
import { H, W, activeCenter, bounds, items, layoutPatch, middle, readLayout, side, type Hud, type Key } from '../settings/layout'
import type { ComponentLayout, SettingsModel } from '../settings/model'

function lineup(testPlayer?:Player,testSide=0){
  const match=api.peekActiveMatch()
  const players=api.peekPlayers()||[],teams=api.peekTeams()||[]
  const ids=[match?.teamA,match?.teamB]
  const rosters=ids.map(id=>players.filter(p=>id&&p.teamId===id).slice(0,5))
  if(testPlayer){
    const row=rosters[testSide]
    for(const roster of rosters){
      const original=roster.findIndex(p=>p.id===testPlayer.id)
      if(original>=0)roster[original]=row[1]
    }
    row[1]=testPlayer
  }
  return {clubs:ids.map(id=>teams.find(t=>id&&t.id===id)),rosters}
}

// One isolated preview instance for every layer. Only positioning data changes
// while dragging. Live match events never enter the editor.
type FrameProps={
  testPlayer?:Player
  testSide?:number
  model:SettingsModel
  data:ComponentLayout
  focus:Key
  clean:boolean
  onMeasure:(width:number)=>void
  panel:number
  role:Role|null
  typography:Typography
  fontSources:Record<string,string>
  barStage:number
  resolution?:readonly [number,number]
  scenario?:string
  selectedCenter?:Key
}
export function LayoutFrame({testPlayer,testSide,model,data,focus,clean,onMeasure,panel,barStage,scenario,selectedCenter,resolution=[W,H],fontSources,typography,role}:FrameProps){
  const [width,height]=resolution
  const frame=useRef<HTMLIFrameElement>(null)
  const [loaded,load]=useState(false)
  const [ready,show]=useState(false)
  const [sample]=useState(()=>lineup(testPlayer,testSide))
  const initialized=useRef(false)
  useLayoutEffect(()=>{
    const el=frame.current!
    const fit=()=>{
      el.style.transform='scale('+parseFloat(getComputedStyle(el.parentElement!).width)/width+')'
    }
    const observer=new ResizeObserver(fit)
    observer.observe(el.parentElement!)
    fit()
    const handle=(e:MessageEvent)=>{
      if(e.source!==el.contentWindow)return
      if(e.data?.type==='mew-layout-ready')show(true)
      if(e.data?.type==='mew-layout-feed'&&e.data.width>0&&e.data.width<=500)onMeasure(e.data.width)
    }
    window.addEventListener('message',handle)
    return ()=>{observer.disconnect();window.removeEventListener('message',handle)}
  },[onMeasure,width])
  useLayoutEffect(()=>{
    if(!loaded)return
    const hud=model.hud
    const center=selectedCenter||(clean||!middle(focus)?activeCenter(hud):focus)
    frame.current?.contentWindow?.postMessage({
      type:'mew-layout',clean,focus,panel,barStage,role,scenario,
      ...(!initialized.current?{...sample,features:{...model.features,music:music.opts.popup},
        music:{title:music.track?.name||'Afterglow',artist:music.track?.artist||'Mew Wave',cover:sleeve(music.track),seconds:music.opts.seconds}}:{}),
      hud:{...hud,typography,fontSources,...layoutPatch(data,hud),radarFollowAction:false,autoCollapseMapBar:false,
        simpleCenterCardMode:center==='obsCenterCard'&&(!hud.cameraConnectionMode||hud.simpleCenterCardMode),
        cameraConnectionMode:center==='obsCenterCard'&&hud.cameraConnectionMode},
    },'*')
    initialized.current=true
  },[model,data,focus,clean,loaded,sample,panel,barStage,fontSources,typography,role,scenario,selectedCenter])
  return <iframe className="le-render" aria-hidden="true" data-ready={ready} width={width} height={height} ref={frame}
    aria-label={tr("HUD 实际组件")} tabIndex={-1} src="./layout-hud/index.html" onLoad={()=>load(true)}/>
}
export function LayoutThumbnail({hud}:{hud:Hud}){
  const data=readLayout(hud)
  return <svg viewBox="0 0 2000 1160" aria-hidden="true">
    <rect x="6" y="6" width="1988" height="1148" rx="120" fill="var(--plate)"/>
    {items.map(([k])=>{
      if(middle(k)&&k!==activeCenter(hud))return null
      const b=bounds(k,data[k],hud)
      return <rect key={k} x={40+b.x} y={40+b.y} width={b.w} height={Math.max(55,b.h)} rx="47"
        fill={k==='rightPlayers'?'var(--md-sys-color-tertiary)':k==='leftPlayers'?'var(--key)':'var(--sub)'} opacity={(side(k)||k==='scoreboard'?1:.68)*(data[k].opacity??1)}/>
    })}
    <path d={`M${W/2+40} 526v108 M946 ${H/2+40}h108`} stroke="var(--key)" strokeWidth="24" strokeLinecap="round"/>
  </svg>
}
