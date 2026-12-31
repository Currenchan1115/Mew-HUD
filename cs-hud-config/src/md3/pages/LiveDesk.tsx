import { tr } from '../../i18n'
import {useEffect,useRef,useState} from 'react'
import type {LiveState} from '../../api/client'
import type {Md3AppProps} from '../types'
import {Icon} from '../components'

const actions=[
  [0,'战绩板','leaderboard'],[6,'队名','badge'],[8,'装备价值','payments'],[9,'回合走势','show_chart'],
  [7,'赛程','calendar_month'],[1,'地图栏','map']
] as const

export function LiveDesk({app,state,background}:{app:Md3AppProps;state:LiveState;background:string}){
  const [frame,draw]=useState<string|null>(null)
  const [locked,lock]=useState(()=>localStorage.getItem('mew.cues.lock')==='yes')
  const [pause,freeze]=useState(false)
  const [busy,send]=useState(false)
  const [note,say]=useState('')
  const [available,detect]=useState(false)
  const stamp=useRef(0)
  const running=app.hudRunning&&!app.audioOnly
  useEffect(()=>{
    if(!running){draw(null);return}
    let active=true,timer:number
    const poll=async()=>{
      if(!pause&&!document.hidden){
        const img=await window.umaAPI?.deskPreview?.().catch(()=>null)
        if(active)draw(img||null)
      }
      if(active)timer=window.setTimeout(poll,900)
    }
    void poll()
    return ()=>{active=false;clearTimeout(timer)}
  },[running,pause])
  useEffect(()=>{
    let live=true,timer:number
    const clients=async()=>{
      const s=await window.umaAPI?.getServerStatus?.().catch(()=>null) as {connectedClients?:number}|null
      if(live){detect(!!s?.connectedClients);timer=window.setTimeout(clients,2500)}
    }
    void clients()
    return ()=>{live=false;clearTimeout(timer)}
  },[])
  useEffect(()=>{if(note){const t=setTimeout(()=>say(''),1800);return ()=>clearTimeout(t)}},[note])
  async function cue(id:number,label:string){
    if(locked||busy||Date.now()-stamp.current<400)return
    stamp.current=Date.now()
    send(true)
    try{
      const ok=await window.umaAPI?.deskCue?.(id)
      say(ok?tr('已发送{0}指令',label):tr('发送失败'))
    }catch{say(tr('发送失败'))}
    finally{send(false)}
  }
  const ready=!app.audioOnly&&app.connected&&(available||running)&&!!window.umaAPI?.deskCue
  const stale=!app.connected||!state._timestamp||!state._updateCount||Date.now()-state._timestamp>5000
  return <div className="dc-live">
    <section className="dc-monitor">
      <header><Icon>monitor</Icon>{tr("本机预览")}
        <small>{!running||!frame?'':pause?tr('预览已暂停'):stale?tr('等待游戏数据'):tr('每秒刷新一次')}</small>
        <button className="dc-mini" disabled={!running} aria-label={pause?tr('恢复预览'):tr('暂停预览')} data-tip={tr("仅影响本机预览")} onClick={()=>freeze(!pause)}><Icon>{pause?'play_arrow':'pause'}</Icon></button>
      </header>
      <div className="dc-view">
        {frame&&running?<div style={{backgroundImage:'url("'+background+'")'}}><img alt={tr("覆盖层采样")} src={frame}/></div>:
          <span><Icon>layers</Icon>{running?pause?tr('预览已暂停'):tr('等待 HUD 画面'):app.hudLabel}</span>}
      </div>
    </section>
    <section className="dc-cues">
      <header>{tr("播出控制")}<button className="dc-mini" aria-label={tr("锁定面板操作")} aria-pressed={locked} data-tip={locked?tr('解锁面板操作'):tr('锁定面板操作')} onClick={()=>{
        localStorage.setItem('mew.cues.lock',locked?'no':'yes');lock(!locked)
      }}><Icon>{locked?'lock':'lock_open'}</Icon></button></header>
      <div className="dc-pads">{actions.map(([id,label,icon])=><button key={id} disabled={locked||busy||!ready}
        aria-label={tr('切换{0}',tr(label))} data-tip={tr('切换{0}',tr(label))} onClick={()=>void cue(id,tr(label))}><Icon>{icon}</Icon>{tr(label)}</button>)}</div>
      <small role="status">{locked?tr('面板操作已锁定'):note||(!ready?tr('等待 HUD 客户端'):tr('控制所有已连接的 HUD'))}</small>
    </section>
    {!!state.players?.length&&<div className="dc-roster">
      {(['CT','T'] as const).map(side=><section key={side} data-team={side}><b>{side}</b>
        {(state.players||[]).filter(p=>p.team===side).sort((a,b)=>(a.observerSlot??10)-(b.observerSlot??10)).slice(0,5).map((p,i)=>
          <span key={p.steamid||i} data-tip={p.name} data-dead={p.isAlive===false}>{p.name}</span>)}
      </section>)}
    </div>}
  </div>
}
