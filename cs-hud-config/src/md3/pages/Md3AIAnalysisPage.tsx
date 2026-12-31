import {tr} from '../../i18n'
import {useDraftHistory} from './archiveTools'
import {useEffect,useState,useSyncExternalStore,useMemo,useRef,useCallback,type CSSProperties} from 'react'
import {api,type AIAnalysisSnapshot,type TipCopy,type TipStatus} from '../../api/client'
import {Icon} from '../components'
import {rearrange} from '../Motion'
import {moveVisible,pointerSort,commitSort,reordered} from '../pointerSort'
import {getSettingsSnapshot,subscribeSettingsSnapshot} from '../settings/cache'
import {SETTINGS_DEFAULTS} from '../settings/model'
import {copyOf,draft,id,presets,restore,sameCopy,storageKey,styles,selectedTips,suggestions,sourceLabel,type Draft} from '../tips'
const backgrounds = import.meta.glob<string>("../../assets/map-backgrounds/*", { eager:true, query:"?url", import:"default" })
const defaultBackground = new URL("../../assets/wave.svg", import.meta.url).href
const mirage = backgrounds['../../assets/map-backgrounds/mirage.png'] || defaultBackground

function Tiny({label,icon,run,disabled=false,active}:{label:string;icon:string;run:()=>void;disabled?:boolean;active?:boolean}){
  return <button className="tp-tiny" type="button" onClick={run} data-tip={label} aria-label={label} disabled={disabled} aria-pressed={active}><Icon>{icon}</Icon></button>
}
function Monitor({item,light}:{item:TipCopy;light:boolean}){
  const frame=useRef<HTMLIFrameElement>(null)
  useEffect(()=>{
    const el=frame.current!
    const ro=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      el.style.setProperty('--preview-scale',String(Math.min(1.55,(width-155)/216,height/258)))
    })
    ro.observe(el.parentElement!)
    return ()=>ro.disconnect()
  },[])
  const [play,setPlay]=useState(false)
  const {body,seconds}=item
  const send=useCallback((animate:boolean)=>{
    frame.current?.contentWindow?.postMessage({type:'tip-preview',play:animate,light,
      item:{body:body.trim(),seconds}},'*')
  },[body,seconds,light])
  useEffect(()=>{setPlay(false);send(false)},[send,item.id])
  useEffect(()=>{
    if(!play)return
    send(true)
    const timer=setTimeout(()=>{send(false);setPlay(false)},seconds*1000+330)
    return ()=>clearTimeout(timer)
  },[play])
  return <div className="tp-monitor" style={{'--map':'url('+mirage+')'} as CSSProperties}>
    <span><Icon>visibility</Icon>{tr('预览')}</span>
    <iframe ref={frame} style={{visibility:body.trim()?'visible':'hidden'}} aria-label={tr('Tips 场内预览')} tabIndex={-1} src="./layout-hud/tips.html" onLoad={()=>send(play)}/>
    <button className="tp-replay" disabled={!body.trim()} onClick={()=>{if(play)send(false);setPlay(!play)}}><Icon>{play?'stop':'replay'}</Icon>{tr(play?'停止':'试播')}</button>
  </div>
}

export default function Md3AIAnalysisPage(){
  const [desk,setDesk]=useState(restore)
  const {rows,library}=desk
  const current=rows.find(r=>r.id===desk.selected)||rows[0]
  const queue=useMemo(()=>selectedTips(rows),[rows])
  const marked=rows.filter(r=>r.enabled).length
  const [audition,auditionTip]=useState<TipCopy|null>(null)
  const [tab,setTab]=useState<'common'|'stats'|'saved'>(()=>{
    const old=localStorage.getItem('mew.desk.tipTab')
    return old==='stats'||old==='saved'?old:'common'
  })
  useEffect(()=>{localStorage.setItem('mew.desk.tipTab',tab)},[tab])
  const [snapshot,setSnapshot]=useState<AIAnalysisSnapshot|null>(null)
  const [refreshing,setRefreshing]=useState(false)
  const [status,setStatus]=useState<TipStatus|null>(null)
  const [sending,setSending]=useState(false)
  useDraftHistory('tips',desk,setDesk,sending)
  const [notice,setNotice]=useState<{text:string;count?:number;undo?:()=>void}|null>(null)
  const list=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLTextAreaElement>(null)
  const request=useRef(0)
  const lock=useRef(false)
  const settings=useSyncExternalStore(subscribeSettingsSnapshot,getSettingsSnapshot)||SETTINGS_DEFAULTS
  const app=settings.application
  const shortcut=app.tipsQuickSendShortcutEnabled?app.tipsQuickSendShortcut.replace('CommandOrControl','Ctrl'):''
  const warn=(e:unknown)=>setNotice({text:e instanceof Error?e.message:'操作失败，请稍后重试'})
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>setNotice(null),notice.undo?5200:3200)
    return ()=>clearTimeout(timer)
  },[notice])
  useEffect(()=>{
    try{localStorage.setItem(storageKey,JSON.stringify(desk))}
    catch{setNotice({text:'本地存储不可用，稿件仅在本页保留'})}
  },[desk])
  useEffect(()=>{
    window.umaAPI?.setTipsQuickSendPayload?.(queue).catch(warn)
  },[queue])
  const poll=useCallback(async()=>{
    if(lock.current)return
    const seq=++request.current
    try{
      const response=await api.tipsStatus()
      if(request.current===seq)setStatus(Array.isArray(response.insights)?response:null)
    }catch{if(request.current===seq)setStatus(null)}
  },[])
  useEffect(()=>{
    let mounted=true
    const init=async()=>{
      if(!mounted)return
      await poll()
      if(mounted)timer=window.setTimeout(init,document.hidden?2800:650)
    }
    let timer=0
    init()
    const update=()=>api.getAIAnalysisData().then(s=>{if(mounted)setSnapshot(s)}).catch(()=>{})
    update()
    const watch=setInterval(update,12000)
    const quick=window.umaAPI?.onTipsQuickSendStatus?.(s=>{
      if(s.state==='sent')void poll()
    })
    return ()=>{mounted=false;clearTimeout(timer);clearInterval(watch);quick?.()}
  },[poll])
  const refresh=async()=>{
    if(refreshing)return
    setRefreshing(true)
    try{setSnapshot(await api.getAIAnalysisData())}
    catch(e){warn(e)}
    finally{setRefreshing(false)}
  }
  const send=async(action:'stop'|'next'|TipCopy[])=>{
    if(lock.current)return
    lock.current=true;request.current++;setSending(true)
    try{
      const res=typeof action==='string'?await api.controlTips(action,status?.cue||0):await api.publishAIInsights(action)
      setStatus(res)
      if(Array.isArray(action)&&status?.cue)setNotice({text:'已追加 {0} 条',count:action.length})
    }catch(e){warn(e)}
    finally{lock.current=false;setSending(false)}
  }
  const edit=(patch:Partial<Draft>,key=current.id)=>setDesk(d=>({...d,rows:d.rows.map(r=>r.id===key?{...r,...patch}:r)}))
  const select=(key:string)=>setDesk(d=>({...d,selected:key}))
  const add=(source?:TipCopy,force=false)=>{
    const value={...(source||draft()),id:id(),enabled:false}
    const replace=!force&&!current.title.trim()&&!current.body.trim()
    if(!replace&&rows.length>=60){setNotice({text:'播单已满，请先删除一条'});return}
    rearrange(list.current,()=>{
      setDesk(d=>({...d,selected:value.id,rows:replace?d.rows.map(r=>r.id===current.id?value:r):[...d.rows,value]}))
      requestAnimationFrame(()=>{
        list.current?.querySelector('[data-sort-id="'+value.id+'"]')?.scrollIntoView({block:'nearest'})
        if(!source)input.current?.focus()
      })
    })
  }
  const remove=()=>{
    const pos=rows.indexOf(current)
    const left=rows.filter(r=>r!==current)
    const empty=draft()
    if(!left.length)left.push(empty)
    rearrange(list.current,()=>setDesk(d=>({...d,selected:left[Math.min(left.length-1,pos)].id,rows:left})))
    setNotice({text:'已移除稿件',undo:()=>{
      setDesk(d=>{
        const restored=d.rows.filter(r=>r.id!==empty.id||r.body||r.title)
        restored.splice(pos,0,{...current,enabled:current.enabled&&restored.filter(r=>r.enabled).length<6})
        return {...d,rows:restored,selected:current.id}
      })
    }})
  }
  const favorite=library.some(r=>sameCopy(r,current))
  const star=()=>{
    setDesk(d=>({...d,library:favorite?d.library.filter(r=>!sameCopy(r,current)):[{...copyOf(current),id:id()},...d.library]}))
    if(!favorite)setTab('saved')
  }
  const auto=useMemo(()=>suggestions(snapshot),[snapshot])
  const sources=tab==='saved'?library:tab==='stats'?auto:presets
  useEffect(()=>{auditionTip(null)},[tab,current.id,current.body])
  const connected=!!status?.outputs
  const live=status?.insights[0]
  const pending=status?.pending||0
  const [armed,arm]=useState<number|null>(null)
  useEffect(()=>{
    if(armed===null)return
    const timer=setTimeout(()=>arm(null),2500)
    return ()=>clearTimeout(timer)
  },[armed])
  const confirming=!!pending&&armed!==null&&armed===status?.cue
  const canSend=connected&&!sending
  const insert=(name:string)=>{
    const field=input.current
    if(!field)return
    const {selectionStart:start,selectionEnd:end}=field
    const body=current.body.slice(0,start)+name+current.body.slice(end)
    if(body.length>48){setNotice({text:'最多 48 字'});return}
    edit({body,title:''});field.focus()
    requestAnimationFrame(()=>field.setSelectionRange(start+name.length,start+name.length))
  }
  const unavailable=tr(!status?'服务未连接':!connected?'等待 HUD 画面':'就绪')
  return <section className="tip-desk">
    <div className="tp-left">
      <section className="tp-list">
        <div className="tp-head"><strong>{tr('播单')}</strong>
          <button className="tp-add" onClick={()=>add()}><Icon>add</Icon>{tr('新建')}</button>
        </div>
        <div ref={list} className="tp-rows">
          {rows.map((r,i)=><div key={r.id} data-sort-id={r.id} data-kind={r.kind} data-active={current===r}>
            <button className="tp-grip" data-tip={tr('拖动排序 · ↑ ↓')} aria-label={tr('调整顺序')} onPointerDown={e=>pointerSort(e,list.current,(from,to)=>setDesk(d=>({...d,rows:moveVisible(d.rows,d.rows,from,to)})))}
              onKeyDown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();commitSort(list.current!,()=>setDesk(d=>({...d,rows:reordered(d.rows,i,i+(e.key==='ArrowUp'?-1:1))})))}}}><Icon>drag_indicator</Icon></button>
            <button className="tp-check" aria-pressed={r.enabled} aria-label={tr(r.enabled?'移出连播':'加入连播')} data-tip={tr(r.enabled?'移出连播':'加入连播')}
              onClick={()=>{if(!r.enabled&&marked>=6)setNotice({text:'一次最多连播 6 条'});else edit({enabled:!r.enabled},r.id)}}>
              <span>{r.enabled?<Icon>check</Icon>:String(i+1).padStart(2,'0')}</span>
            </button>
            <button className="tp-row" aria-pressed={current===r} onClick={()=>select(r.id)}>
              <strong>{r.title.trim()||r.body.trim()||tr('空白稿')}</strong>
              {r.title.trim()&&r.body.trim()&&<small>{r.body.trim()}</small>}
              <span>{live?.id===r.id?<Icon>graphic_eq</Icon>:tr('{0}s',r.seconds)}</span>
            </button>
          </div>)}
        </div>
        <button className="tp-batch" disabled={!canSend||!queue.length||queue.length+pending>12} onClick={()=>send(queue)}
          data-tip={queue.length?(shortcut||tr('按播单顺序播出')):tr('点击稿件序号加入连播')}><Icon>playlist_play</Icon>{tr(live?'追加连播':'连播')}{queue.length?' · '+tr('{0} 条 · {1}s',queue.length,queue.reduce((a,b)=>a+b.seconds,0)):''}
          {!queue.length&&<span>{tr('点序号勾选')}</span>}{!!queue.length&&shortcut&&<kbd>{shortcut}</kbd>}
        </button>
      </section>
      <section className="tp-library">
        <div className="tp-tabs">
          {(['common','stats','saved'] as const).map((t,i)=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>
            <Icon>{['bolt','monitoring','bookmark'][i]}</Icon>{tr(['常用','比赛','收藏'][i])}</button>)}
        </div>
        {tab==='stats'&&<div className="tp-source-head">
          <Tiny icon="refresh" label={tr('刷新比赛数据')} disabled={refreshing} run={()=>refresh()}/>
          <span>{tr('{0} 回合',snapshot?.match.roundsPlayed||0)}</span>
        </div>}
        <div className="tp-sources" key={tab}>
          {sources.map(r=>{
            const label=sourceLabel(r)
            return <div key={r.id} data-kind={r.kind}>
            <button onClick={()=>{auditionTip(null);add(r)}} data-tip={current.body.trim()?label.body:undefined}
              onMouseEnter={()=>{if(!current.body.trim())auditionTip(r)}} onMouseLeave={()=>auditionTip(null)}
              onFocus={()=>{if(!current.body.trim())auditionTip(r)}} onBlur={()=>auditionTip(null)}><i><Icon>{styles[r.kind][1]}</Icon></i>
              <span><strong>{label.title}</strong><small>{label.body}</small></span><Icon>add</Icon></button>
            {tab==='saved'&&<Tiny icon="bookmark_remove" label={tr('取消收藏')} run={()=>setDesk(d=>({...d,library:d.library.filter(v=>v.id!==r.id)}))}/>}
          </div>})}
          {!sources.length&&<div className="tp-empty"><Icon>{tab==='saved'?'bookmark_border':'monitoring'}</Icon>
            {tr(tab==='saved'?'暂无收藏':'等待比赛数据')}</div>}
        </div>
      </section>
    </div>
    <div className="tp-right">
      <Monitor item={audition||current} light={settings.hud.hudColorMode==='light'}/>
      <section className="tp-compose">
        <div className="tp-tools">
          <div className="tp-time"><Icon>timer</Icon>
            {[5,8,12].map(n=><button key={n} aria-pressed={current.seconds===n} onClick={()=>edit({seconds:n})}>{tr('{0}s',n)}</button>)}
          </div>
          <Tiny icon={favorite?'bookmark':'bookmark_border'} label={tr(favorite?'取消收藏':'收藏稿件')} active={favorite} run={star} disabled={!current.body.trim()}/>
          <Tiny icon="content_copy" label={tr('复制稿件')} run={()=>add(current,true)}/>
          <Tiny icon="delete" label={tr('删除稿件')} run={remove}/>
        </div>
        <div className="tp-fields" key={current.id}>
          <label><textarea ref={input} aria-label={tr('正文')} placeholder={tr('输入趣事或比赛数据')} value={current.body} maxLength={48} onChange={e=>edit({body:e.target.value,title:''})}/>{current.body.length>=36&&<span>{tr('还可写 {0} 字',48-current.body.length)}</span>}</label>
        </div>
        {snapshot?.players.length ? <div className="tp-players">
          {(['CT','T'] as const).map(side=><div key={side} data-side={side}><strong>{side}</strong>
            {snapshot.players.filter(p=>p.side===side&&p.name).map((p,i)=>
              <button key={i} data-tip={tr('插入 {0}',p.name)} onClick={()=>insert(String(p.name))}>{p.name}</button>)}</div>)}
        </div>:null}
      </section>
      <div className="tp-output" data-live={!!live} data-connected={connected}>
        <div className="tp-signal" role="status">
          <i/><strong data-tip={live?.body}>{live&&connected?tr('播出中 · {0}',live.title):unavailable}</strong>
          {live&&<small>{tr(pending?'{0}s · 待播 {1}':'{0}s',Math.ceil(status!.remaining/1000),pending)}</small>}
          {live&&<span className="mw-progress" role="progressbar" aria-label={tr('播出剩余时间')}
            aria-valuemin={0} aria-valuemax={live.seconds} aria-valuenow={Math.ceil(status!.remaining/1000)}>
            <span style={{transform:'scaleX('+Math.max(0,Math.min(1,status!.remaining/(live.seconds*1000)))+')'}}/>
          </span>}
        </div>
        {live&&<><Tiny label={tr('下一条')} icon="skip_next" disabled={sending||!pending} run={()=>send('next')}/>
          <button className="tp-stop" disabled={sending} data-tip={tr(pending?'撤下当前并清空待播':'撤下当前')} onClick={()=>{
            if(pending&&!confirming){arm(status?.cue??null);return}
            arm(null);void send('stop')
          }}><Icon>stop</Icon>{confirming?tr('清空 {0} 条？',pending):tr('撤下')}</button></>}
        <button className="tp-send" data-tip={connected?tr(live?'加入待播':'播出当前稿件'):unavailable} disabled={!canSend||!current.body.trim()||pending>=12} onClick={()=>send([copyOf(current)])}>
          <Icon>{live?'playlist_add':'play_arrow'}</Icon>{tr(live?'追加':'播出')}</button>
      </div>
    </div>
    {notice&&<div className="tp-notice" role="status"><span>{tr(notice.text,notice.count)}</span>
      {notice.undo&&<button onClick={()=>{notice.undo?.();setNotice(null)}}>{tr('撤销')}</button>}
      <Tiny icon="close" label={tr('关闭提示')} run={()=>setNotice(null)}/></div>}
  </section>
}
