import { UpdateCenter } from './updates/Updates'
import { tr } from '../i18n'
import {createPortal} from 'react-dom'
import {getSettingsSnapshot,loadSettingsSnapshot,subscribeSettingsSnapshot} from './settings/cache'
import {searchShortcut,SETTINGS_DEFAULTS} from './settings/model'
import {useAirLock,useDesk,setDesk,toast,readDesk} from './waveDesk'
import {catalog} from './pages/Md3SettingsPage'
import {useState,useEffect,useRef,useSyncExternalStore,type ReactNode} from 'react'
import {api} from '../api/client'
import {MdIcon} from './primitives'
import type {DashboardPage,DeskTarget,Md3AppProps} from './types'
import './desk-tools.css'

type Page={key:DashboardPage;label:string;icon:string}
type Hit={label:string;hint:string;icon:string;target:DeskTarget;terms?:string;command?:string}
const idOf=(h:Hit)=>h.command||JSON.stringify(h.target)
const pageKeys:Record<DashboardPage,string> = {
  wizard:'总览',archive:'档案',matches:'赛事','ai-analysis':'Tips',music:'音乐',settings:'设置','component-layout':'组件布局'
}
function pinLabel({command,target,label}:Hit) {
  if(command) return tr(commands.find(c=>c.command===command)?.label||label)
  if(target.team||target.player||target.match) return label
  return tr(target.label || pageKeys[target.page] || label)
}
function pins(txt:string):Hit[]{
  try{
    const hits:Hit[]=JSON.parse(txt||'[]')
    return hits.filter(h=>h.target && Object.hasOwnProperty.call(pageKeys,h.target.page))
  }catch{return []}
}
const commands:Hit[]=[
  ['health','运行诊断','monitor_heart'],['density','紧凑模式','density_small'],
  ['air','播出锁','shield'],['undo','撤销','undo'],['redo','重做','redo']
].map(([command,label,icon])=>({command,label,icon,target:{page:'wizard'},hint:tr('操作')}))
function run(hit:Hit,app:Md3AppProps){
  switch(hit.command){
    case 'health':window.dispatchEvent(new Event('wave-health'));return
    case 'density':setDesk('density',readDesk('density')==='1'?'0':'1');return
    case 'air':window.dispatchEvent(new Event('wave-protect'));return
    case 'undo':case 'redo':window.dispatchEvent(new CustomEvent('wave-history',{detail:hit.command,cancelable:true}));return
  }
  if(hit.target.team||hit.target.player||hit.target.match||hit.target.setting)app.jump(hit.target)
  else app.setPage(hit.target.page)
}
export function Pins({app}:{app:Md3AppProps}){
  const list=pins(useDesk('pins'))
  return list.length?<nav className="wd-pins">{list.map(h=><button key={idOf(h)} aria-label={pinLabel(h)} data-tip={pinLabel(h)} onClick={()=>run(h,app)}><MdIcon>{h.icon}</MdIcon></button>)}</nav>:null
}
function searchIndex(pages:Page[]):Hit[]{
  const teams=api.peekTeams()||[]
  const club=(id?:string)=>teams.find(t=>t.id===id)?.name||''
  return [
    ...pages.map(p=>({label:p.label,icon:p.icon,hint:tr('页面'),target:{page:p.key}})),
    {label:tr('组件布局'),hint:tr('设置'),terms:tr('字体 位置 缩放'),icon:'dashboard_customize',target:{page:'component-layout'}},
    ...commands.map(c=>({...c,label:tr(c.label),hint:tr('操作')})),
    ...catalog.map(({section,label,keywords})=>({label:tr(label),terms:keywords,hint:tr(section.label),icon:section.icon,target:{page:'settings' as const,setting:section.id,label}})),
    ...teams.filter(t=>t.id).map(t=>({label:t.name||t.gameName||tr('未命名'),terms:t.gameName,icon:'shield',hint:tr('战队'),target:{page:'archive' as const,team:t.id}})),
    ...(api.peekPlayers()||[]).filter(p=>p.id).map(p=>({label:p.displayName||p.demoName||p.steamId,terms:[p.demoName,p.steamId].join(' '),icon:'person',hint:club(p.teamId)||tr('选手'),target:{page:'archive' as const,player:p.id}})),
    ...(api.peekMatches()||[]).map(m=>({label:[club(m.teamA),club(m.teamB)].filter(Boolean).join('  /  ')||m.eventName||tr('未命名赛事'),
      hint:m.eventName||m.format||tr('赛事'),terms:[m.eventStage,...(m.maps||[]).map(v=>v.mapName)].join(' '),icon:'swords',target:{page:'matches' as const,match:m.id}}))
  ]
}
type Health={gsiHz?:number;gsiAgeMs:number|null;connectedClients:number;obsCamera:string;match:{map:string;players:number};uptime:number}
function HealthRows({app}:{app:Md3AppProps}){
  const [info,sample]=useState<{fps?:number|null;issues?:{message:string;at:number}[]}>({})
  const [signal,receive]=useState<Health|null>()
  const [size,measure]=useState(app.hudBounds)
  useEffect(()=>{
    let live=true,timer:number
    async function check(){
      const [s,h]=await Promise.all([api.getStatus(),window.umaAPI?.getHUDStatus().catch(()=>null)])
      if(!live)return
      receive(s);measure(h?.bounds);sample(h||{})
      timer=window.setTimeout(check,1200)
    }
    void check()
    return ()=>{live=false;clearTimeout(timer)}
  },[])
  const age=signal?.gsiAgeMs
  const row=(icon:string,label:string,detail:string,state?:boolean)=><div className="dc-row" data-state={state}>
    <MdIcon>{icon}</MdIcon><span>{label}</span><b>{detail}</b><i/>
  </div>
  return <div className="dc-health">
    {row('dns',tr('本地服务'),signal===undefined?tr('检测中'):!signal?tr('未连接'):signal.connectedClients==null?tr('已连接'):signal.connectedClients+tr(' 个客户端'),signal===undefined?undefined:!!signal)}
    {row('sports_esports',tr('CS2 数据'),!signal?'—':age==null?tr('等待数据'):(signal.gsiHz!=null?signal.gsiHz.toFixed(1)+' Hz · ':'')+(age<1000?age+tr(' 毫秒'):Math.floor(age/1000)+tr(' 秒'))+tr('前'),age==null?undefined:age<5000)}
    {!signal?.match?.players&&signal&&<p className="wd-hint">{tr("观战后仍无数据？请检查「HUD 显示」里的 GSI 配置。")}</p>}
    {row('groups',tr('当前对局'),!signal?.match?.players?'—':[signal.match.map?.replace(/^de_/,''),signal.match.players+tr(' 人')].filter(Boolean).join(' · '))}
    {row('layers',tr('本机覆盖层'),app.hudRunning&&size&&!app.audioOnly?size.width+' × '+size.height+(info.fps?' · '+info.fps+' FPS':''):app.hudLabel,app.hudRunning?true:app.hudReason?false:undefined)}
    {row('videocam',tr('OBS 相机'),!signal?'—':signal.obsCamera==='ready'?tr('已连接'):signal.obsCamera==='waiting'?tr('等待连接'):tr('未启用'),!signal||signal.obsCamera==='off'?undefined:signal.obsCamera==='ready')}
    {!!info.issues?.length&&<details className="wd-issues"><summary>{tr("最近异常 ·")} {info.issues.length}</summary>{info.issues.map((v,i)=><p key={i}>{new Date(v.at).toLocaleTimeString(document.documentElement.lang)}　{v.message}</p>)}</details>}
    {app.hudReason&&<p role="status">{app.hudReason}</p>}
  </div>
}
export function DeskTools({app,pages,clock}:{app:Md3AppProps;pages:Page[];clock:ReactNode}){
  const air=useAirLock(),compact=useDesk('density')==='1'
  const settings=useSyncExternalStore(subscribeSettingsSnapshot,getSettingsSnapshot)
  const findKey=searchShortcut(settings?.application??SETTINGS_DEFAULTS.application)
  useEffect(()=>{void loadSettingsSnapshot().catch(()=>{})},[])
  const saved=pins(useDesk('pins'))
  const [feedback,showFeedback]=useState('')
  const [unlock,ask]=useState(false)
  const toggleAir=()=>{
    if(air&&!unlock){ask(true);toast(tr('再次点击解锁'));return}
    setDesk('airLock',air?'0':'1');ask(false)
    toast(air?tr('已解除播出锁'):tr('已锁定 HUD 开关、阵容与在播赛事'))
  }
  useEffect(()=>{
    let active=true
    void window.umaAPI?.deskLock?.(air).then(ok=>{if(active&&!ok)toast(tr('主进程未确认播出锁'))}).catch(()=>{if(active)toast(tr('主进程未连接'))})
    return ()=>{active=false}
  },[air])
  useEffect(()=>{
    if(!unlock&&!feedback)return
    const id=setTimeout(()=>{ask(false);showFeedback('')},2600)
    return ()=>clearTimeout(id)
  },[feedback,unlock])
  useEffect(()=>{
    const report=(e:Event)=>showFeedback((e as CustomEvent<string>).detail)
    const health=()=>show('health')
    window.addEventListener('wave-health',health)
    window.addEventListener('wave-protect',toggleAir)
    window.addEventListener('wave-feedback',report)
    return ()=>{window.removeEventListener('wave-health',health);window.removeEventListener('wave-protect',toggleAir);window.removeEventListener('wave-feedback',report)}
  },[air,unlock])
  const [mode,open]=useState<'find'|'health'|null>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const [q,search]=useState('')
  const [idx,select]=useState(0)
  const [items,index]=useState<Hit[]>([])
  const hits=items.filter(r=>(r.label+' '+r.hint+' '+(r.terms||'')).toLowerCase().includes(q.toLowerCase().trim())).slice(0,45)
  const close=()=>{dialog.current?.close();open(null)}
  function show(next:'find'|'health'){
    if(document.querySelector('dialog[open],[aria-modal=true]'))return
    search('');select(0);open(next)
    if(next==='find'){
      index(searchIndex(pages))
      void api.prefetchDashboardData().then(()=>index(searchIndex(pages)))
    }
  }
  function go(hit:Hit){
    if(!hit)return
    close()
    run(hit,app)
  }
  useEffect(()=>{
    const hotkey=(event:KeyboardEvent)=>{
      if(!findKey||event.defaultPrevented||event.isComposing||event.repeat)return
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&
        event.shiftKey===findKey.includes('Shift')&&event.altKey===findKey.includes('Alt')){
        event.preventDefault();show('find')
      }
    }
    window.addEventListener('keydown',hotkey)
    return ()=>window.removeEventListener('keydown',hotkey)
  },[findKey])
  useEffect(()=>{
    if(!mode)return
    const el=dialog.current!
    el.showModal()
    el.querySelector('input')?.focus()
    return ()=>el.close()
  },[mode])
  useEffect(()=>{dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})},[idx,q])
  return <div className="dc-tools">
    {feedback&&createPortal(<span className="wd-feedback" role="status">{feedback}</span>,
      document.querySelector('.md3e-app')??document.body)}
    <UpdateCenter blocked={air || app.hudPending || app.hudRunning || app.hudBusy}/>
    <button className="wd-density" aria-label={tr("紧凑模式")} data-tip={compact?tr('标准间距'):tr('紧凑模式')} aria-pressed={compact} onClick={()=>setDesk('density',compact?'0':'1')}><MdIcon>{compact?'density_medium':'density_small'}</MdIcon></button>
    <button className="wd-shield" aria-label={tr("播出锁")} aria-pressed={air} onClick={toggleAir} data-tip={air?tr('解锁播出'):tr('锁定播出')}><MdIcon>{air?'lock':'lock_open'}</MdIcon>{unlock&&<small>{tr("解锁")}</small>}</button>
    <button className="dc-find"  onClick={()=>show('find')} aria-label={tr("全局搜索")} data-tip={findKey?tr('全局搜索 · ')+findKey:tr('全局搜索')}><MdIcon>search</MdIcon>{findKey&&<kbd>{findKey.split('+').join(' ')}</kbd>}</button>
    <button className={'md3e-top-app-status '+(app.hudPending?'is-busy':app.hudRunning?'is-running':'is-stopped')}
      aria-label={tr("运行诊断")} aria-busy={app.hudPending} data-tip={tr("运行诊断")} data-fault={!!app.hudReason||!app.connected} onClick={()=>show('health')}>
      <span className="md3e-hud-status-dot"/><span aria-live="polite">{!app.connected&&app.hudRunning?tr('服务断开'):app.hudLabel}</span>{clock}
    </button>
    {mode&&<dialog ref={dialog} className="dc-modal" aria-label={mode==='find'?tr('全局搜索'):tr('运行诊断')}
      onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close()}}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close()}}}>
      <section>
        <header><MdIcon>{mode==='find'?'search':'monitor_heart'}</MdIcon>
          {mode==='find'?<input aria-label={tr("搜索")} placeholder={tr("搜索选手、战队、赛事或设置")} value={q}
            onChange={e=>{search(e.target.value);select(0)}}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing)return
              if(e.key==='Enter'){e.preventDefault();go(hits[idx])}
              if(hits.length&&['ArrowUp','ArrowDown'].includes(e.key)){
                e.preventDefault();select((idx+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length)
              }
            }}/>:<strong>{tr("运行诊断")}</strong>}
          <button aria-label={tr("关闭")} onClick={close}><MdIcon>close</MdIcon></button>
        </header>
        {mode==='find'?<div role="listbox" className="dc-results">
          {hits.map((r,i)=><div className="wd-result" key={i}><button role="option" aria-selected={idx===i} onClick={()=>go(r)}>
            <MdIcon>{r.icon}</MdIcon><span>{r.label}</span>{(q.trim()||r.hint!==tr('页面'))&&<small>{r.hint}</small>}
          </button>
          {!['redo','undo'].includes(r.command||'')&&<button className="wd-pin" aria-label={(saved.some(h=>idOf(h)===idOf(r))?tr('取消固定 '):tr('固定到总览 '))+r.label} aria-pressed={saved.some(h=>idOf(h)===idOf(r))} data-tip={saved.some(h=>idOf(h)===idOf(r))?tr('取消固定'):tr('固定到总览')} onClick={()=>{
            const old=saved.filter(h=>idOf(h)!==idOf(r))
            if(old.length===saved.length&&old.length>=4){showFeedback(tr('总览最多固定 4 项'));return}
            setDesk('pins',JSON.stringify(old.length===saved.length?[...old,r]:old))
          }}><MdIcon filled={saved.some(h=>idOf(h)===idOf(r))}>push_pin</MdIcon></button>}
          </div>)}
          {feedback&&<small className="wd-hint">{feedback}</small>}
          {!hits.length&&<p>{tr("无匹配结果")}</p>}
        </div>:<>
          <HealthRows app={app}/>
          <footer>
            {app.hudRunning&&<button disabled={app.hudBusy||air} onClick={()=>{close();app.onReloadHUD()}}><MdIcon>refresh</MdIcon>{tr("重新载入")}</button>}
            <button disabled={!app.desktopAvailable||app.hudBusy||air&&(app.hudRunning||app.hudPending)} onClick={()=>{close();app.onToggleHUD()}}><MdIcon>{app.hudRunning?'stop_circle':'play_arrow'}</MdIcon>{app.hudRunning?tr('关闭 HUD'):app.hudPending?tr('取消启动'):app.hudReason?tr('重试'):tr('启动 HUD')}</button>
          </footer>
        </>}
      </section>
    </dialog>}
  </div>
}
