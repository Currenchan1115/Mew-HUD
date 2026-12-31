import {useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react'
import {createPortal} from 'react-dom'
import type {UpdateStatus, UpdateAction, UpdateMode} from '../../electron'
import {getLanguage, tr} from '../../i18n'
import {MdIcon} from '../primitives'
import {Saucer} from '../WaveMark'
import {toast} from '../waveDesk'
import './updates.css'

const releases = 'https://github.com/Currenchan1115/Mew-HUD/releases'
const initial:UpdateStatus = {state:'idle'}
let latest = initial
const subscribers = new Set<()=>void>()
function listen(fn:()=>void) {
  subscribers.add(fn)
  return ()=>{subscribers.delete(fn)}
}
function receive(next:UpdateStatus) {
  if (!next || (next.revision??0)<(latest.revision??0)) return
  latest=next
  subscribers.forEach(fn=>fn())
}
const useUpdate = ()=>useSyncExternalStore(listen,()=>latest)
const view = ()=>window.dispatchEvent(new Event('mew-update-details'))
const modes = [
  ['ask','notifications','提醒我','启动时检查，有新版本时提醒我'],
  ['silent','cloud_download','静默更新','空闲时自动下载，完全退出应用时安装'],
  ['manual','touch_app','手动检查','仅在点击检查更新时连接服务器'],
] as const

function headline(s: UpdateStatus) {
  if(s.packaged===false) return tr('开发版')
  if(s.deferred) return tr('等待空闲时下载')
  switch(s.state){
    case 'checking': return tr('正在检查更新')
    case 'available': return tr('新版本可用')
    case 'downloading': return tr((s.percent||0)>=100?'正在校验':'正在下载')
    case 'downloaded': return tr(s.installOnQuit?'退出时自动安装':'更新已准备好')
    case 'installing': return tr('正在准备安装')
    case 'not-available': return tr('已是最新版本')
    case 'error': return tr(s.stage==='download'?'下载失败':s.stage==='install'?'安装失败':'检查失败')
    case 'dismissed': return tr(s.version===s.ignoredVersion?'已跳过此版本':'新版本可用')
    default: return tr('应用更新')
  }
}
function lastCheck(s:UpdateStatus) {
  const dt=s.checkedAt && new Date(s.checkedAt)
  return dt ? tr('上次检查 · {0}',dt.toLocaleString(getLanguage(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})) : tr('尚未检查')
}
function problem(s:UpdateStatus) {
  return tr(s.code==='space'?'可用空间不足，请清理磁盘后重试。':s.code==='network'?'网络连接失败，请稍后重试。':
    s.code==='feed'?'暂时无法读取版本信息。':'暂时无法完成更新，请稍后重试。')
}
async function request(action: UpdateAction) {
  try {
    const result=await window.umaAPI?.updateAction(action)
    return result?.success ? '' : result?.error || tr('更新操作失败')
  } catch { return tr('更新操作失败') }
}
export function UpdateSettings() {
  const s=useUpdate()
  const [saving,setSaving]=useState(false)
  const mode=s.mode||'ask'
  const change=async(value:UpdateMode)=>{
    if(saving||value===mode)return
    setSaving(true)
    const error=await request(`mode:${value}`)
    if(error)toast(error)
    setSaving(false)
  }
  return <div className="md3e-setting-block up-settings">
    <div><strong>{tr('应用更新')}</strong><UpdateButton/></div>
    <div role="group" aria-label={tr('应用更新')}>
      {modes.map(([value,icon,label,detail])=><button type="button" key={value}
        disabled={saving||!s.mode||s.state==='installing'} aria-pressed={mode===value}
        onClick={()=>void change(value)} data-tip={tr(detail)}>
        <MdIcon>{mode===value?'check':icon}</MdIcon>{tr(label)}</button>)}
    </div>
    <small>{!s.mode?tr('重启管理台后可使用新版更新设置。'):tr(modes.find(m=>m[0]===mode)![3])}</small>
  </div>
}

export function UpdateButton(){
  const s=useUpdate()
  const brief=s.state==='idle'||s.state==='not-available'
  const launch=()=>{
    view()
    if(s.packaged&&brief)void request('check').then(msg=>{if(msg&&latest.state!=='error')toast(msg)})
  }
  return <button type="button" className="up-launch" onClick={launch} data-tip={lastCheck(s)}>
    <MdIcon>{brief?'system_update_alt':symbol(s)}</MdIcon>
    {brief?tr(s.packaged?'检查更新':'查看更新'):headline(s)}
    {s.state==='downloading'&&<b>{Math.floor(s.percent||0)}%</b>}
  </button>
}
function symbol(s:UpdateStatus){
  switch(s.state){
    case 'error':return 'error'
    case 'downloading':return 'downloading'
    case 'downloaded':return 'task_alt'
    case 'installing':return 'restart_alt'
    case 'not-available':return 'check'
    case 'checking':return 'sync'
    default:return 'arrow_upward'
  }
}
function size(bytes:number){
  const unit=bytes>=1073741824?3:bytes>=1048576?2:1
  return (bytes/1024**unit).toLocaleString(getLanguage(),{maximumFractionDigits:1})+' '+['','KB','MB','GB'][unit]
}
function Transfer({s}:{s:UpdateStatus}){
  const speed=s.bytesPerSecond||0
  const eta=s.total&&speed?Math.ceil((s.total-(s.transferred||0))/speed):0
  return <div className="up-stats">
    <span>{s.total?size(s.transferred||0)+' / '+size(s.total):tr('后台下载中')}</span>
    {speed>0&&<span>{size(speed)}/s</span>}
    {eta>0&&<span>{eta>=60?tr('约 {0} 分钟',Math.ceil(eta/60)):tr('约 {0} 秒',eta)}</span>}
  </div>
}

// GitHub releases may contain HTML or Markdown. Render bounded plain text only.
function releaseText(input=''){
  return input.slice(0,12000).replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi,'\n')
    .replace(/<li[^>]*>/gi,'• ').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&')
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/^#+\s*/gm,'').replace(/\*\*/g,'')
    .replace(/^[*-]\s+/gm,'• ').replace(/\n{3,}/g,'\n\n').trim()
}
function Artwork({s}:{s:UpdateStatus}){
  const active=s.state==='downloading'
  const percent=Math.max(0,Math.min(100,s.percent||0))
  const newest=s.version&&s.state!=='not-available'&&s.version!==__MEW_VERSION__
  return <div className="up-art" data-moving={active} data-flow={active||s.state==='checking'||s.state==='installing'}>
    <svg className="up-sea" viewBox="0 0 530 136" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 94C86 33 202 205 368 63S516 30 550 7V138H0Z" fill="var(--mew-wave-sky-60)" />
      <path d="M0 114C122 58 196 183 383 85Q456 41 540 72V140H0Z" fill="var(--md-ref-palette-primary-50)" />
      <path d="M0 120C113 67 247 194 426 100Q497 68 540 92V140H0Z" fill="var(--md-ref-palette-primary-30)" />
    </svg>
    <svg className="up-ship" style={active?{
      left: (8+percent*.74)+'%',
      bottom: (2+Math.sin((percent-53)*.045)*9)+'%',
      rotate: (-10-21*Math.cos((percent-53)*.045))+'deg',
    }:undefined} viewBox="0 0 1024 1024" aria-hidden="true"><Saucer/></svg>
    <div><span>Mew HUD</span><strong>v{newest?s.version:__MEW_VERSION__}</strong></div>
    {active&&<div className="up-track" role="progressbar" aria-label={tr('更新进度')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(percent)}>
      <i style={{width:percent+'%'}}/>
    </div>}
  </div>
}
type Props={s:UpdateStatus; blocked:boolean; close:()=>void}
function Detail({s,blocked,close}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const [confirm,ask]=useState(false)
  const state=s.state
  const dev=s.packaged===false
  const legacy=s.packaged===undefined
  const transfer=state==='downloading'
  const ready=state==='downloaded'
  const failed=state==='error'
  const available=state==='available'||state==='dismissed'
  const ignored=state==='dismissed'&&s.ignoredVersion===s.version
  const restarting=state==='installing'
  const frozen=blocked||restarting
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useEffect(()=>{ask(false);setError('');setPending(false)},[state])
  useEffect(()=>{if(blocked)ask(false)},[blocked])
  async function act(action:UpdateAction){
    if(pending||restarting)return
    if(action==='install'||action==='retry'&&s.stage==='install'){
      if(blocked)return
      if(!confirm){ask(true);return}
      const restart=()=>{void request(action).then(msg=>{if(msg&&latest.state!=='error')toast(msg)})}
      for(const area of ['layout','archive','matches']){
        if(!window.dispatchEvent(new CustomEvent(area+'-before-leave',{cancelable:true,detail:restart}))){
          close()
          return
        }
      }
      restart()
      return
    }
    setPending(true)
    setError('')
    const result=await request(action)
    setPending(false)
    if(result){if(latest.state!=='error')setError(result);return}
    if(action==='later'||action==='ignore')close()
  }
  const action=(id:UpdateAction,text:string,primary=false,disabled=false)=>
    <button type="button" className={primary?'up-main':''} disabled={disabled||pending} onClick={()=>void act(id)}>{tr(text)}</button>
  const notes=available||ready?releaseText(s.releaseNotes):''
  const details=legacy?tr('重启管理台后可使用新版更新设置。'):dev?tr('开发版不下载更新，可前往 GitHub 查看正式版本。'):
    failed?frozen&&s.stage==='install'?tr('关闭 HUD 并解除播出锁后才能重启安装。'):problem(s):ready?(frozen?tr('关闭 HUD 并解除播出锁后才能重启安装。'):confirm?tr('重启前请保存未提交的修改。'):
    s.installOnQuit?tr('回到托盘不会安装更新。'):tr('保存好当前工作后，重启 Mew HUD 完成安装。')):
    s.deferred?tr('已暂停自动下载'):available&&!ignored?tr('当前版本')+'  v'+__MEW_VERSION__:
    state==='idle'||state==='not-available'||ignored?lastCheck(s):''
  return <dialog className="up-dialog" ref={dialog} aria-labelledby="up-title" onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div className="up-inner">
      <Artwork s={s}/>
      <button type="button" className="up-close" onClick={close} aria-label={tr('关闭')}><MdIcon>close</MdIcon></button>
      <div className="up-body">
        <h2 id="up-title" aria-live="polite">
          {confirm?tr('重启并安装')+(['zh-CN','ja'].includes(getLanguage())?'？':'?'):headline(s)}
          {transfer&&<output>{Math.floor(s.percent||0)}%</output>}
        </h2>
        {transfer?<Transfer s={s}/>:details&&<p>{details}</p>}
        {error&&<p role="alert">{error}</p>}
        {notes&&(available||ready)&&!confirm&&<section className="up-notes" tabIndex={0} aria-label={tr('更新内容')}>{notes}</section>}
        <footer>
          <a href={releases} target="_blank" rel="noreferrer" onClick={e=>{
            if(!window.umaAPI?.openExternal)return
            e.preventDefault()
            void window.umaAPI.openExternal(releases).then(r=>{if(!r.success)setError(tr('无法打开链接'))}).catch(()=>setError(tr('无法打开链接')))
          }}>{tr('版本记录')}<MdIcon>arrow_outward</MdIcon></a>
          {dev||legacy?<button className="up-main" onClick={close}>{tr('关闭')}</button>:
           confirm?<><button onClick={()=>ask(false)}>{tr('取消')}</button>{action(failed?'retry':'install','重启安装',true,frozen)}</>:
           ready?<>{action(s.installOnQuit?'unschedule':'later',s.installOnQuit?'取消退出时安装':'退出时安装')}{action('install','重启并安装',true,frozen)}</>:
           transfer?<>{action('cancel','取消下载')}<button className="up-main" onClick={close}>{tr('在后台下载')}</button></>:
           failed? action('retry','重试',true,s.stage==='install'&&frozen):
           s.deferred?action('cancel','取消下载'):
           available?<>{ignored?action('check','重新检查'):action('ignore','跳过此版本')}{action('download','下载更新',true)}</>:
           restarting||state==='checking'?<button onClick={close}>{tr('收起更新')}</button>:action('check','检查更新',true)}
        </footer>
      </div>
    </div>
  </dialog>
}

export function UpdateCenter({blocked}:{blocked:boolean}){
  const s=useUpdate()
  const [open,show]=useState(false)
  const [notice,notify]=useState(false)
  const seen=useRef('')
  useEffect(()=>{
    const api=window.umaAPI
    if(!api?.onUpdateStatus||!api?.getUpdateStatus)return
    let mounted=true
    const off=api.onUpdateStatus(receive)
    void api.getUpdateStatus().then(v=>{if(mounted)receive(v)}).catch(()=>{})
    return ()=>{mounted=false;off()}
  },[])
  useEffect(()=>{
    const reveal=()=>{notify(false);show(true)}
    window.addEventListener('mew-update-details',reveal)
    return ()=>window.removeEventListener('mew-update-details',reveal)
  },[])
  useEffect(()=>{
    const key=s.state+'/'+s.version
    if(open)seen.current=key
    if(blocked||open||s.mute||s.mode!=='ask'||!(s.state==='available'||s.state==='downloaded')){
      notify(false)
      return
    }
    if(seen.current===key)return
    let timeout:number
    const offer=()=>{
      if(document.hidden||document.querySelector('dialog[open]')||seen.current===key)return
      seen.current=key
      notify(true)
      timeout=window.setTimeout(()=>notify(false),8500)
    }
    offer()
    document.addEventListener('visibilitychange',offer)
    return ()=>{clearTimeout(timeout);document.removeEventListener('visibilitychange',offer)}
  },[blocked,open,s.mute,s.mode,s.state,s.version])
  const active=s.state==='downloading'||s.state==='downloaded'||s.state==='installing'||
    (s.state==='available'&&!s.mute)||(s.state==='error'&&!s.automatic&&!s.mute)
  const host=document.querySelector('.md3e-app')
  return <>
    {active&&<button className="up-status" onClick={view} data-tip={headline(s)} aria-label={headline(s)}>
      <MdIcon>{symbol(s)}</MdIcon>{s.state==='downloading'&&<b>{Math.floor(s.percent||0)}%</b>}
    </button>}
    {host&&notice&&!blocked&&!open&&createPortal(<aside className="up-notice" role="status">
      <button onClick={view}><MdIcon>{symbol(s)}</MdIcon><span>{headline(s)}<strong>Mew HUD {s.version}</strong></span></button>
      <button aria-label={tr('收起更新')} onClick={()=>{notify(false);if(s.state==='available')void request('later')}}><MdIcon>close</MdIcon></button>
    </aside>,host)}
    {host&&open&&createPortal(<Detail s={s} blocked={blocked} close={()=>show(false)}/>,host)}
  </>
}
