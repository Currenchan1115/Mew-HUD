import { tr, getLanguage } from '../../i18n'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import WaveSeek from './WaveSeek'
import ClipPicker from './ClipPicker'
import { MdIcon, MdSwitch } from '../primitives'
import { ChoiceMenu } from '../DesktopControls'
import { Reveal } from '../Motion'
import { clock, limit } from './model'
import type { Options, Rule, Track } from './model'
import { music as p } from './player'
import { sleeve, thumbnail } from './art'
import '../../../../hud/js/mew-music.js'
import {getSettingsSnapshot,subscribeSettingsSnapshot} from '../settings/cache'

const modes={loop:['repeat','列表循环'],shuffle:['shuffle','随机播放'],repeat:['repeat_one','单曲循环'],once:['format_list_numbered','顺序播完']}
const kinds:Rule[]=['tactical','technical']
const names={get tactical(){return tr('战术暂停')},get technical(){return tr('技术暂停')}}
const usePlayer=()=>useSyncExternalStore(p.subscribe,p.snapshot)
function Btn({label,icon,click,cls='',disabled=false}:{label:string;icon:string;click:()=>void;cls?:string;disabled?:boolean}){
  return <button type="button" className={'mu-btn '+cls} aria-label={label} data-tip={label} disabled={disabled} onClick={click}><MdIcon filled>{icon}</MdIcon></button>
}
function Range({label,value,max,change,step=1,min=0,unit=''}:{label:string;value:number;max:number;change:(n:number)=>void;step?:number;min?:number;unit?:string}){
  return <input className="mu-range" type="range" aria-label={label} min={min} max={max||1} step={step} value={value} aria-valuetext={value+unit}
    style={{'--mu-progress':(limit((value-min)/Math.max(.01,(max||1)-min),0,1)*100)+'%'} as React.CSSProperties}
    onChange={e=>change(Number(e.currentTarget.value))}/>
}
function volume(v:number){p.change({volume:v,muted:false})}
function Volume(){
  const {volume:v,muted}=p.opts
  return <div className="mu-volume">
    <Btn label={muted?tr('取消静音'):tr('静音')} icon={muted||!v?'volume_off':v<50?'volume_down':'volume_up'} click={()=>p.change({muted:!muted})}/>
    <Range label={tr("音乐音量")} max={100} value={muted?0:v} unit="%" change={volume}/><output>{muted?0:v}%</output>
  </div>
}
export function MusicMini({open}:{open:()=>void}){
  usePlayer()
  if(!p.active||!p.track)return null
  return <div className="mu-mini">
    <button type="button" aria-label={tr("打开音乐控制")} onClick={open}><img src={sleeve(p.track)} alt=""/><strong>{p.track.name}</strong></button>
    <Btn icon="pause" label={tr("暂停音乐")} click={()=>p.stop()}/>
    <Btn icon="skip_next" label={tr("下一首")} click={()=>p.move(1)}/>
    <Volume/>
  </div>
}
function Player(){
  const t=p.track,o=p.opts
  const status=p.status==='waiting'?tr('等待起播'):p.status==='loading'?tr('载入中'):p.status==='fading'?tr('淡出中'):p.source==='test'?tr('试播'):
    p.source==='auto'&&p.rule?names[p.rule]:p.active?tr('正在播放'):p.status==='paused'?tr('已暂停'):p.ready?tr('等待暂停'):tr('待播')
  const [icon,modeName]=modes[o.mode]
  const label=tr(modeName)
  const order=Object.keys(modes) as Options['mode'][]
  const duration=p.to
  return <section className="mu-player mu-pane">
    <div className="mu-sleeve" key={t?.id}>
      <div className="mu-blur" style={{backgroundImage:'url('+sleeve(t)+')'}}/>
      <div className="mu-meta">
        <small><b data-play={p.active}/>{status}</small>
        <strong>{t?.name||tr('选择音乐')}</strong>
        <span>{t?.artist||p.queue.name}</span>
      </div>
      <div className="mu-disc" data-play={p.active}><img src={sleeve(t)} alt=""/></div>
      <img className="mu-cover" src={sleeve(t)} alt={tr("专辑封面")}/>
    </div>
    <div className="mu-timeline">
      <WaveSeek key={t?.id} from={p.from} to={duration} position={p.position} playing={p.status==='playing'||p.status==='fading'}/>
    </div>
    <div className="mu-controls">
      <Btn icon={icon} label={label+tr(' · 切换播放顺序')} click={()=>p.change({mode:order[(order.indexOf(o.mode)+1)%order.length]})}/>
      <Btn icon="skip_previous" label={tr("上一首")} disabled={!t} click={()=>p.move(-1)}/>
      <Btn icon={p.active?'pause':'play_arrow'} label={p.active?tr('暂停播放'):tr('播放')} cls={'mu-play '+(p.active?'playing':'')} disabled={!t} click={()=>p.toggle()}/>
      <Btn icon="skip_next" label={tr("下一首")} disabled={!t} click={()=>p.move(1)}/>
      <Btn icon="stop" label={tr("停止并归零")} disabled={!t} click={()=>p.stop(true)}/>
    </div>
    <Volume/>
  </section>
}
function Tune({k,label,max,min=0}:{k:'fadeIn'|'fadeOut'|'delay'|'seconds';label:string;max:number;min?:number}){
  return <div className="mu-tune"><span>{label}</span>
    <Range label={label} value={p.opts[k]} min={min} max={max} step={k==='seconds'?1:.1} unit={tr("秒")} change={v=>p.change({[k]:v})}/>
    <output>{p.opts[k]} s</output></div>
}
function Rules(){
  const o=p.opts
  const [more,setMore]=useState(()=>localStorage.getItem('mew.desk.musicDetails')==='1')
  useEffect(()=>{localStorage.setItem('mew.desk.musicDetails',more?'1':'0')},[more])
  const section=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(!more)return
    const timer=setTimeout(()=>section.current?.scrollIntoView({behavior:'smooth',block:'nearest'}),250)
    return ()=>clearTimeout(timer)
  },[more])
  const [sinks,setSinks]=useState<{value:string;label:string}[]>([])
  useEffect(()=>{
    const media=navigator.mediaDevices
    const load=()=>void media?.enumerateDevices().then(ds=>setSinks(ds.filter(d=>d.kind==='audiooutput'&&d.deviceId&&d.deviceId!=='default')
      .map((d,i)=>({value:d.deviceId,label:d.label||tr('设备 ')+(i+1)})))).catch(()=>{})
    load()
    media?.addEventListener('devicechange',load)
    return ()=>media?.removeEventListener('devicechange',load)
  },[])
  return <section className="mu-pane mu-rules" ref={section}>
    <header><h2>{tr(getLanguage()==='zh-CN'?'暂停时自动播放':'暂停自动播放')}</h2>
      {p.rule&&<small>{p.phase==='paused'?tr('技术暂停'):p.phase==='timeout_ct'?tr('CT 暂停'):tr('T 暂停')}</small>}
      <MdSwitch checked={o.enabled} label={tr("暂停时自动播放")} onChange={enabled=>p.change({enabled})}/>
    </header>
    {kinds.map(k=><div className="mu-rule" key={k}>
      <MdIcon>{k==='technical'?'build':'timer'}</MdIcon><strong data-tip={names[k]}>{getLanguage()==='zh-CN'?names[k]:tr(k==='technical'?'技术暂停音乐':'战术暂停音乐')}</strong>
      <ChoiceMenu label={tr('{0}歌单',names[k])} value={o[k]} options={[{value:'',label:tr('不播放')},...p.data.lists.map(l=>({value:l.id,label:l.name}))]} onChange={v=>p.change({[k]:v})}/>
      <Btn icon={p.source==='test'?'stop':'play_arrow'} label={tr('试播{0} · 10 秒',names[k])} click={()=>p.test(k)} disabled={!!p.rule||!o[k]||p.active&&p.source!=='test'}/>
    </div>)}
    <div className="mu-entry" role="group" aria-label={tr("再次暂停")}>
      <span data-tip={tr("战术暂停按所选片段起播")}>{tr("再次暂停")}</span>
      {([['resume',tr('接着播'),'play_arrow',tr('从上次中断的位置继续')],['next',tr('换一首'),'skip_next',tr('从本歌单换一首')],['restart',tr('从头播'),'replay',tr('从设定的起点重播')]] as const).map(([v,label,icon,hint])=>
        <button key={v} data-tip={hint} aria-pressed={o.entry===v} onClick={()=>p.change({entry:v})}><MdIcon filled>{icon}</MdIcon>{label}</button>)}
    </div>
    <button className="mu-expand" type="button" aria-expanded={more} onClick={()=>setMore(!more)}><MdIcon>tune</MdIcon>{tr("播放细节")}
      <small>{o.fadeIn}{tr("s 淡入 ·")} {o.fadeOut}{tr("s 淡出")}</small><MdIcon>expand_more</MdIcon></button>
    <Reveal open={more}><div className="mu-more">
      <Tune k="delay" label={tr("延迟")} max={15}/><Tune k="fadeIn" label={tr("淡入")} max={8}/><Tune k="fadeOut" label={tr("淡出")} max={8}/>
      <div className="mu-field">{tr("仅 HUD 开启时自动播放")}<MdSwitch label={tr("仅 HUD 开启时自动播放")} checked={o.hudOnly} onChange={hudOnly=>p.change({hudOnly})}/></div>
      <div className="mu-field">{tr("音频输出")}<ChoiceMenu label={tr("音频输出")} options={[{label:tr('系统默认'),value:''},...sinks]} value={o.sink} onChange={sink=>p.change({sink})}/></div>
    </div></Reveal>
  </section>
}
function CardPreview(){
  const light=useSyncExternalStore(subscribeSettingsSnapshot,getSettingsSnapshot)?.hud.hudColorMode==='light'
  const host=useRef<HTMLDivElement>(null)
  const t=p.track
  useEffect(()=>{
    if(!host.current)return
    const el=document.createElement('mew-music') as HTMLElement&{draw:(data:object)=>void}
    host.current.replaceChildren(el)
    el.draw({title:t?.name||'Mew Wave',artist:t?.artist,cover:sleeve(t),seconds:p.opts.seconds})
  },[t?.name,t?.artist,t?.cover,t?.id,p.opts.seconds])
  return <section className="mu-pane mu-popup">
    <header><h2>{tr("音乐浮窗")}</h2><small>{tr("HUD 预览")}</small>
      <MdSwitch checked={p.opts.popup} label={tr("在 HUD 上显示曲名和封面")} onChange={popup=>p.change({popup})}/></header>
    <div className={light?'mu-preview hud-light':'mu-preview'} ref={host}/>
    <div className="mu-pop-actions"><Tune k="seconds" label={tr("停留")} min={3} max={30}/>
      <Btn label={tr("重播 HUD 浮窗")} icon="cast" disabled={!p.opts.popup||!p.active||p.source==='test'} click={()=>p.announce()}/></div>
  </section>
}
function TrackEditor({t,close}:{t:Track;close:()=>void}){
  const [name,setName]=useState(t.name)
  const [artist,setArtist]=useState(t.artist)
  const [gain,setGain]=useState(t.gain)
  const [custom,setCustom]=useState(t.cue!==undefined)
  const [cue,setCue]=useState(t.cue??t.start)
  useEffect(()=>()=>{if(p.isPreview)p.stop()},[])
  const [start,setStart]=useState(String(t.start))
  const [end,setEnd]=useState(t.end?String(t.end):'')
  const [cover,setCover]=useState(t.cover)
  const [confirm,setConfirm]=useState(false)
  const [error,setError]=useState('')
  const duration=t.duration||Infinity
  const invalid=(custom&&(!t.duration||cue>=t.duration))||!name.trim()||!(+start>=0&&+start<duration)||end!==''&&!(+end>+start&&+end<=duration)
  const pic=useRef<HTMLInputElement>(null)
  return <div className="mu-editor">
    <div className="mu-tags"><button type="button" data-tip={tr("更换封面")} aria-label={tr("更换封面")} onClick={()=>pic.current?.click()}><img src={cover||sleeve(t)} alt=""/><MdIcon>add_photo_alternate</MdIcon></button>
      <input hidden ref={pic} type="file" accept="image/*" onChange={async e=>{
        const f=e.target.files?.[0];e.target.value=''
        if(f)try{setCover(await thumbnail(f));setError('')}catch{setError(tr('无法读取图片'))}
      }}/>
      <div><input aria-label={tr("音乐名")} placeholder={tr("音乐名")} value={name} onChange={e=>setName(e.target.value)}/>
      <input aria-label={tr("作者")} placeholder={tr("作者")} value={artist} onChange={e=>setArtist(e.target.value)}/></div>
    </div>
    <div className="mu-field">{tr("战术暂停片段")}<MdSwitch label={tr("战术暂停片段")} checked={custom}
      onChange={v=>{if(p.isPreview)p.stop();setCustom(v)}}/></div>
    {custom&&(t.duration>0?<ClipPicker track={t} cue={cue} setCue={setCue}/>:<small>{tr("播放一次后可选片段")}</small>)}
    {custom&&<small>{tr("常规播放 · 技术暂停")}</small>}
    <div className="mu-cue">
      <label>{tr("起播秒数")}<input type="number" step=".1" min={0} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>{tr("结束秒数")}<input type="number" step=".1" min={0} placeholder={tr("到结尾")} value={end} onChange={e=>setEnd(e.target.value)}/></label>
      {p.track===t&&<Btn label={tr("当前位置设为起点")} icon="flag" click={()=>setStart(p.position.toFixed(1))}/>}
    </div>
    <div className="mu-tune"><span>{tr("曲目音量")}</span><Range label={tr("曲目音量")} min={5} max={150} value={gain} change={setGain}/><output>{gain}%</output></div>
    {(invalid||error)&&<small>{error||tr('请检查曲名和起止时间')}</small>}
    <footer>
      {confirm?<button className="mu-danger" onClick={()=>{p.remove(t);close()}}>{tr("确认移除")}</button>:<Btn icon="delete" label={tr("移除曲目")} click={()=>setConfirm(true)}/>}
      <button onClick={close}>{tr("取消")}</button><button className="mu-primary" disabled={invalid} onClick={()=>{
        if(cover&&cover!==t.cover)p.setCover(t,cover)
        if(p.isPreview)p.stop()
        p.edit(t,{name:name.trim(),artist:artist.trim(),start:+start,end:+end,gain,cue:custom?cue:undefined});close()
      }}>{tr("保存")}</button>
    </footer>
  </div>
}
function Library(){
  const [editing,setEditing]=useState('')
  const [query,setQuery]=useState('')
  const [mode,setMode]=useState<''|'new'|'rename'|'remove'>('')
  const [text,setText]=useState('')
  const [drag,setDrag]=useState('')
  const [target,setTarget]=useState('')
  const [dropping,setDropping]=useState(false)
  const [search,setSearch]=useState(false)
  const input=useRef<HTMLInputElement>(null)
  const tabs=useRef<HTMLDivElement>(null)
  const list=p.list
  const items=list.tracks.filter(t=>(t.name+' '+t.artist).toLowerCase().includes(query.trim().toLowerCase()))
  useEffect(()=>{
    setEditing('');setQuery('');setMode('');setSearch(false)
    const frame=requestAnimationFrame(()=>{
      tabs.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({inline:'nearest',block:'nearest'})
    })
    return ()=>cancelAnimationFrame(frame)
  },[list.id])
  const duplicate=p.data.lists.some(l=>(mode==='new'||l.id!==list.id)&&l.name===text.trim())
  const accept=()=>{
    if(mode==='remove')p.removeList()
    else if(!text.trim()||duplicate)return
    else if(mode==='new')p.newList(text.trim())
    else{list.name=text.trim();p.update(true)}
    setMode('')
  }
  return <section className="mu-library mu-pane" data-drop={dropping} data-drop-label={tr('添加到当前歌单')}
    onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();setDropping(true)}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDropping(false)}}
    onDrop={e=>{e.preventDefault();setDropping(false);if(e.dataTransfer.files.length)void p.add(Array.from(e.dataTransfer.files))}}>
    <header><h2>{tr("歌单")}</h2><Btn icon="add" label={tr("新建歌单")} click={()=>{setEditing('');setSearch(false);setQuery('');setMode('new');setText('')}}/>
      <div className="mu-spacer"/>
      <Btn label={tr("搜索音乐")} icon={search?'close':'search'} click={()=>{setEditing('');setSearch(!search);setQuery('')}}/>
      <button className="mu-primary" onClick={()=>input.current?.click()}><MdIcon>add</MdIcon>{tr("添加音乐")}</button>
      <input hidden ref={input} type="file" accept=".mp3,.flac,.wav,.aac,.ogg,.opus,.webm,.m4a" multiple
        onChange={e=>{void p.add(Array.from(e.target.files||[]));e.target.value=''}}/>
    </header>
    <div className="mu-tabs" ref={tabs}>
      {p.data.lists.map(l=><button key={l.id} aria-pressed={l.id===list.id} onClick={()=>p.select(l.id)}>
        {l.tracks.length?<img src={sleeve(l.tracks[0])} alt=""/>:<MdIcon>queue_music</MdIcon>}
        <strong>{l.name}</strong><small>{l.tracks.length}</small></button>)}
    </div>
    {editing?<div className="mu-list-tools"><Btn label={tr("返回歌单")} icon="arrow_back" click={()=>setEditing('')}/><span>{tr("曲目编辑")}</span></div>:mode?<div className="mu-list-edit">
      {mode==='remove'?<strong>{tr("移除「")}{list.name}{tr("」？保留源文件")}</strong>:
        <input autoFocus placeholder={mode==='new'?tr('新歌单名称'):tr('歌单名称')} value={text} maxLength={48}
          onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter')accept();if(e.key==='Escape')setMode('')}}/>}
      <Btn label={tr("取消")} icon="close" click={()=>setMode('')}/><Btn label={mode==='remove'?tr('确认删除歌单'):duplicate?tr('名称重复'):tr('保存歌单')} disabled={mode!=='remove'&&(!text.trim()||duplicate)} cls="mu-primary" icon="check" click={accept}/>
    </div>:search?<div className="mu-list-edit"><input autoFocus aria-label={tr("搜索曲名或作者")} onKeyDown={e=>{if(e.key==='Escape'){setQuery('');setSearch(false)}}} placeholder={tr("搜索曲名或作者")}  value={query} onChange={e=>setQuery(e.target.value)}/></div>:
    <div className="mu-list-tools">
      <span>{list.tracks.length} {tr("首 ·")} {clock(list.tracks.reduce((total,t)=>total+(t.end||t.duration)-t.start,0))}</span>
      <Btn label={tr("重命名歌单")} icon="edit" click={()=>{setMode('rename');setText(list.name)}}/>
      <Btn label={tr("删除歌单")} icon="delete" disabled={p.data.lists.length===1} click={()=>setMode('remove')}/>
    </div>}
    <div className="mu-tracks" key={list.id+editing}>
      {items.filter(t=>!editing||t.id===editing).map(t=>{
        const current=p.track===t, playing=current&&p.active
        return <article data-current={current} data-drag={drag===t.id} data-target={target===t.id} key={t.id}
          onDragOver={e=>{if(drag){e.preventDefault();setTarget(t.id)}}}
          onDrop={e=>{if(drag){e.preventDefault();p.reorder(drag,t.id);setDrag('');setTarget('')}}}>
          {editing!==t.id&&<div className="mu-track">
            <button draggable={!query} disabled={!!query} aria-label={tr("拖动调整顺序")} data-tip={tr("拖动或按上下键排序")}
              onKeyDown={e=>{if(!query&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const next=list.tracks[list.tracks.indexOf(t)+(e.key==='ArrowUp'?-1:1)];if(next)p.reorder(t.id,next.id)}}}
              onDragStart={e=>{e.dataTransfer.setData('text/plain',t.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setDragImage(e.currentTarget.parentElement!,25,20);setDrag(t.id)}}
              onDragEnd={()=>{setDrag('');setTarget('')}}><MdIcon>drag_indicator</MdIcon></button>
            <button className="mu-song" aria-label={(playing?tr('暂停 '):tr('播放 '))+t.name} onClick={()=>playing?p.stop():p.play(list,t)}>
              <span><img src={sleeve(t)} alt=""/><MdIcon filled>{playing?'pause':'play_arrow'}</MdIcon></span>
              <div><strong>{t.name}</strong><small>{p.broken.has(t.id)?tr('文件不可用'):t.artist||tr('未知作者')}</small></div>
            </button>
            {playing&&<div className="mu-bars"><i/><i/><i/></div>}
            <span className="mu-length">{t.cue!==undefined?<b data-tip={tr("战术片段起点")}><MdIcon>content_cut</MdIcon>{clock(t.cue)}</b>:t.start||t.end?<MdIcon>content_cut</MdIcon>:null}{t.duration?clock((t.end||t.duration)-t.start):'–:––'}</span>
            <Btn label={tr('编辑 ')+t.name} icon={editing===t.id?'expand_less':'tune'} click={()=>setEditing(editing===t.id?'':t.id)}/>
          </div>}
          {editing===t.id&&<TrackEditor t={t} close={()=>setEditing('')}/>}
        </article>
      })}
      {!items.length&&<button className="mu-empty" onClick={()=>query?setQuery(''):input.current?.click()}><MdIcon>{query?'search_off':'library_music'}</MdIcon>{query?tr('清除搜索'):tr('拖入音乐或点击添加')}</button>}
    </div>
    {p.error&&<div role="alert" className="mu-error">{p.error}<Btn icon="close" label={tr("关闭提示")} click={()=>{p.error='';p.update()}}/></div>}
  </section>
}
export default function MusicPage(){
  usePlayer()
  return <div className="mu-desk">
    <div className="mu-left"><Player/><Rules/></div>
    <div className="mu-right"><Library/><CardPreview/></div>
  </div>
}
