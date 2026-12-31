import { tr } from '../../i18n'
import {useEffect,useState} from 'react'
import { MdIcon } from '../primitives'
import { clipBounds, clock, limit, type Track } from './model'
import { music } from './player'

const shapes=new Map<string,number[]>()
// Decode a low-rate mono copy on demand. Long sets still have a time ruler.
function waveform(t:Track,signal:AbortSignal){
  if(!t.duration||t.duration>720||shapes.has(t.id))return
  const request=new XMLHttpRequest()
  request.open('GET',t.url)
  request.responseType='arraybuffer'
  signal.addEventListener('abort',()=>request.abort(),{once:true})
  request.onprogress=e=>{if(e.loaded>32*1024*1024)request.abort()}
  request.onload=async()=>{
    try{
      const audio=await new OfflineAudioContext(1,1,8000).decodeAudioData(request.response)
      if(signal.aborted)return
      const samples=audio.getChannelData(0),bins=116
      const energy=Array.from({length:bins},(_,i)=>{
        let sum=0
        for(let x=Math.floor(samples.length*i/bins);x<Math.floor(samples.length*(i+1)/bins);x+=4)sum+=samples[x]**2
        return Math.sqrt(sum)
      })
      const peak=Math.max(.001,...energy)
      if(shapes.size>=40)shapes.clear()
      shapes.set(t.id,energy.map(v=>v/peak))
      music.update()
    }catch{/* Unsupported codecs keep the linear time ruler. */}
  }
  request.send()
}
export default function ClipPicker({track:t,cue,setCue}:{track:Track;cue:number;setCue:(value:number)=>void}){
  const [length,setLength]=useState(music.tacticalDuration)
  const span=Math.max(0,length-music.opts.delay)
  const {from,to}=clipBounds(cue,t.duration,span)
  const label=(n:number)=>clock(n)+(Math.floor(n*10)%10?'.'+Math.floor(n*10)%10:'')
  const pos=(n:number)=>100*n/t.duration+'%'
  useEffect(()=>{
    const controller=new AbortController()
    waveform(t,controller.signal)
    return ()=>controller.abort()
  },[t,t.duration])
  function pick(x:number,el:HTMLElement){
    const box=el.getBoundingClientRect()
    setCue(limit(Math.round((x-box.left)/box.width*t.duration*10)/10,0,Math.max(0,Math.floor(t.duration*10-1)/10)))
  }
  const points=shapes.get(t.id)
  return <div className="mu-clip">
    <div className="mu-clip-head"><strong>{label(from)} – {label(to)}</strong>
      <span>{tr("预估")}</span>
      {[...new Set([20,30,40,music.tacticalDuration])].sort((a,b)=>a-b).map(n=><button key={n} aria-pressed={length===n} onClick={()=>setLength(n)}>{n}s</button>)}
    </div>
    <div className="mu-waveform" role="slider" aria-label={tr("战术片段起点")} aria-valuemin={0}
      aria-valuemax={t.duration} aria-valuenow={from} tabIndex={0}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e.clientX,e.currentTarget)}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pick(e.clientX,e.currentTarget)}}
      onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();setCue(limit(cue+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:.1),0,t.duration-.1))
      }}}>
      <b style={{left:pos(from),width:pos(to-from)}}/>
      {(points||Array(116).fill(.15)).map((v,i)=>{
        const time=i*t.duration/116
        return <i key={i} data-lit={time>=from&&time<=to} style={{height:(8+v*79)+'%'}}/>
      })}
      {music.isPreview&&<em style={{left:pos(music.position)}}/>}
    </div>
    <div className="mu-clip-foot">
      <label>{tr("起点")}<input type="number" min="0" max={t.duration} step=".1" value={+cue.toFixed(1)}
        onChange={e=>setCue(limit(+e.target.value,0,t.duration-.1))}/>{tr("秒")}</label>
      <button disabled={!!music.rule||span<=0||music.active&&!music.isPreview} onClick={()=>music.preview(t,cue,span)}>
        <MdIcon filled>{music.isPreview?'stop':'play_arrow'}</MdIcon>{music.isPreview?tr('停止试播'):tr('试播片段')}</button>
    </div>
    <small>{tr("起点优先于「接着播」，按局内剩余时间淡出")}{to-from<span-.05?tr('，曲尾提前结束'):''}</small>
  </div>
}