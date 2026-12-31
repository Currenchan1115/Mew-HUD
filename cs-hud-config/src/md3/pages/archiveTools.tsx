import { tr } from '../../i18n'

import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { Icon } from '../components'
import { copyClip, useClips, useDeskHistory } from '../waveDesk'
import type {Player} from '../../api/client'
import {api} from '../../api/client'
import { ArchiveDialog } from './Md3TeamsPage'
import { formats, layoutOf, patchBox, readBox, type Format } from './PlayerStudio'
import { getSettingsSnapshot } from '../settings/cache'
import { SETTINGS_DEFAULTS } from '../settings/model'
import { useFontShelf } from './LayoutType'
import './archiveTools.css'

// One bounded history per open draft. Coalesce repeated edits, never replay server operations.
export function useDraftHistory<T extends object>(identity: string | null, value:T, apply:(v:T)=>void, blocked:boolean) {
  const state=useRef({identity, value, past:[] as T[], future:[] as T[], group:'', at:0})
  const [,rerender]=useState(0)
  useLayoutEffect(()=>{
    const h=state.current
    if(h.identity!==identity||identity===null){
      state.current={identity,value,past:[],future:[],group:'',at:0}
      return
    }
    const changed=(Object.keys(value) as (keyof T)[]).filter(k=>value[k]!==h.value[k])
    if(!changed.length)return
    const key=changed.map(k=>{
      const a=h.value[k], b=value[k]
      if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(b))return String(k)
      return String(k)+'.'+Object.keys(b).filter(j=>Reflect.get(b,j)!==Reflect.get(a,j)).join(',')
    }).join('|'), now=performance.now()
    if(now-h.at>450||key!==h.group||!h.past.length)h.past=[...h.past.slice(-29),h.value]
    h.value=value; h.group=key; h.at=now; h.future=[]
    rerender(n=>n+1)
  })
  const move=(redo:boolean)=>{
    const h=state.current
    const next=(redo?h.future:h.past).pop()
    if(!next)return
    ;(redo?h.past:h.future).push(h.value)
    h.value=next;h.group=''
    apply(next)
  }
  const enabled=!blocked&&identity!==null&&state.current.identity===identity
  useDeskHistory(enabled&&state.current.past.length?()=>move(false):null,
    enabled&&state.current.future.length?()=>move(true):null)
}

export function framingLabel(p:Player,k:Format){
  return tr(formats[k][0])+(layoutOf(p,k)===k?tr('定妆照'):tr('头像'))
}
export function FramingShelf({player,kind,apply,close}:{player:Player;kind:Format;apply:(p:Partial<Player>)=>void;close:()=>void}){
  const layout=layoutOf(player,kind)
  const channel='archive-frame-'+layout
  const clips=useClips<[number,number,number,number]>(channel)
  return <ArchiveDialog title={framingLabel(player,kind)+tr(' · 构图')} onClose={close}>
    <div className="ac-clips">
      <button type="button" onClick={()=>{copyClip(channel,player.displayName||player.steamId||tr('新选手'),readBox(player,layout));close()}}>
        <Icon>content_copy</Icon>{tr("复制当前构图")}</button>
      {clips.filter(c=>Array.isArray(c?.data)&&c.data.length===4&&c.data.every(Number.isFinite)).map(c=><button type="button" key={c.id} onClick={()=>{
        apply(patchBox(layout,c.data));close()
      }}><Icon>content_paste</Icon><b>{c.label}</b><small>{c.data[2]} × {c.data[3]}</small></button>)}
    </div>
  </ArchiveDialog>
}

export function PlayerScreen({player,src,kind,close}:{player:Player;src:string;kind:Format;close:()=>void}){
  const frame=useRef<HTMLIFrameElement>(null)
  const [loaded,load]=useState(false)
  const [model]=useState(()=>getSettingsSnapshot()||SETTINGS_DEFAULTS)
  const [mode,choose]=useState<Format>(kind==='radar'?'wave':kind)
  const [table,showTable]=useState(false)
  const [simple,toggle]=useState(model.hud.simpleCenterCardMode)
  const shelf=useFontShelf(model.hud.typography||{},model.hud.typography||{},true)
  const initialized=useRef(false)
  const [sample]=useState(()=>{
    const match=api.peekActiveMatch()
    const players=api.peekPlayers()||[], teams=api.peekTeams()||[]
    const ids=[player.teamId, [match?.teamA,match?.teamB].find(id=>id&&id!==player.teamId)]
    const clubs=ids.map(id=>teams.find(t=>id&&t.id===id))
    const rosters=ids.map(id=>players.filter(p=>id&&p.teamId===id&&p.id!==player.id).slice(0,5))
    rosters[0].splice(1,0,src.startsWith('data:image/')?{...player,photo:src,photoCenter:src}:player)
    if(rosters[0].length===1){ rosters[0][1]=rosters[0][0]; delete rosters[0][0] }
    return {rosters,clubs}
  })
  useLayoutEffect(()=>{
    const el=frame.current!
    const fit=()=>{el.style.transform='scale('+el.parentElement!.clientWidth/1920+')'}
    const ob=new ResizeObserver(fit)
    ob.observe(el.parentElement!);fit()
    return ()=>ob.disconnect()
  },[])
  useEffect(()=>{
    if(!loaded)return
    const variant=mode
    frame.current?.contentWindow?.postMessage({
      ...(!initialized.current?sample:{}),type:'mew-layout',clean:true,focus:'leftPlayers',panel:0,barStage:0,
      role:table?'table':null,features:{...model.features,killFeed:true,radar:true,scoreboard:true,music:false},
      music:{title:'',artist:'',cover:'',seconds:0},
      hud:{...model.hud,fontSources:shelf.urls,sideCardLayout:variant==='vertical'?'vertical':'horizontal',
        waveSideCards:variant!=='side',radarPlayerMode:'photo',simpleCenterCardMode:simple,cameraConnectionMode:false,radarFollowAction:false,autoCollapseMapBar:false}
    },'*')
    initialized.current=true
  },[model,mode,table,shelf.urls,loaded,sample,simple])
  return <ArchiveDialog title={(player.displayName||player.steamId)+tr(' · HUD 预览')} onClose={close}>
    <div className="ac-screen"><iframe ref={frame} aria-label={tr("选手全屏预览")} width={1920} height={1080}
       src="./layout-hud/index.html" onLoad={()=>load(true)}/></div>
    <div className="ac-views">
      {(['wave','side','vertical'] as const).map(k=><button type="button" key={k} aria-pressed={mode===k} onClick={()=>{choose(k);showTable(false)}}>{tr(formats[k][0])}</button>)}
      <button type="button" aria-pressed={table} onClick={()=>showTable(v=>!v)}>{tr("战绩板")}</button>
      <button type="button" aria-pressed={simple} onClick={()=>toggle(v=>!v)}>{tr("简单中卡")}</button>
    </div>
  </ArchiveDialog>
}
