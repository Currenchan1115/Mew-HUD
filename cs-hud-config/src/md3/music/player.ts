import { tr } from '../../i18n'
import type { MusicPhase } from '../../electron'
import { clipBounds, entryPoint, audioURL, defaults, limit, readLibrary, ruleFor, stepTrack, storageKey } from './model'
import { coverStore, readTags, sleeve } from './art'
import type { Library, Options, Playlist, Rule, Track } from './model'

// One transport for the entire dashboard. Switching routes never remounts the audio.
export class MusicPlayer {
  data:Library=defaults()
  status:'idle'|'waiting'|'loading'|'playing'|'fading'|'paused'='idle'
  source:'manual'|'test'|'auto'='manual'
  phase:string|null=null
  hud=false
  tacticalDuration=30
  private deadline:number|null=null
  private clipTimer?:number
  private audition?:{cue:number;duration:number}
  private clip?:{from:number;to:number}
  get from(){return this.clip?.from??this.track?.start??0}
  get to(){return this.clip?.to??(this.track?.end||this.track?.duration||0)}
  get isPreview(){return !!this.audition}
  private get remaining(){return this.deadline===null?Infinity:Math.max(0,(this.deadline-Date.now())/1000)}
  private scheduleClip(){
    window.clearTimeout(this.clipTimer)
    if(!this.clip||!this.audio||this.status!=='playing')return
    const seconds=Math.min(this.clip.to-this.audio.currentTime,this.audition?Infinity:this.remaining)
    const fade=Math.min(this.opts.fadeOut,Math.max(0,seconds))
    this.clipTimer=window.setTimeout(()=>this.release(fade),Math.max(0,seconds-fade)*1000)
  }
  preview(t:Track,cue:number,duration:number){
    if(this.rule||duration<=0)return
    if(this.audition){this.stop();return}
    if(this.active)return
    this.detach()
    const list=this.list
    this.checkpoint={list,cursor:list.cursor,position:list.position,lastPlayed:list.lastPlayed}
    this.audition={cue,duration}
    this.source='test'
    this.owner=list.id
    list.cursor=t.id
    this.load()
  }
  error=''
  broken=new Set<string>()
  private owner=''
  private audio?:HTMLAudioElement
  private level=0
  private fadeTimer?:number
  private delayTimer?:number
  private testTimer?:number
  private revision=0
  private listeners=new Set<()=>void>()
  private lastPersist=0
  private first=true
  private checkpoint?:{list:Playlist;cursor:string;position:number;lastPlayed?:string}
  private restoreTest(){
    if(!this.checkpoint)return
    const {list,cursor,position,lastPlayed}=this.checkpoint
    if(list.tracks.some(t=>t.id===cursor))Object.assign(list,{cursor,position,lastPlayed})
    this.checkpoint=undefined
  }
  snapshot=()=>this.revision
  subscribe=(f:()=>void)=>{this.listeners.add(f);return ()=>{this.listeners.delete(f)}}
  update=(save=false)=>{
    if(save){
      try{localStorage.setItem(storageKey,JSON.stringify(this.data,(key,v)=>{
        if(key==='cover')return undefined
        if(v===this.checkpoint?.list&&this.checkpoint){
          const {cursor,position,lastPlayed}=this.checkpoint
          return {...v,cursor,position,lastPlayed}
        }
        return v
      }))}
      catch{this.error=tr('歌单无法保存，请检查本地存储空间')}
    }
    this.revision++
    this.listeners.forEach(f=>f())
  }
  connect(){
    if(this.first){
      this.first=false
      try{this.data=readLibrary(localStorage.getItem(storageKey))}catch{this.error=tr('无法读取歌单')}
      for(const list of this.data.lists)for(const t of list.tracks){
        void coverStore(t.id).then(url=>{if(url&&!t.cover){t.cover=url;this.update()}}).catch(()=>{})
      }
      this.update()
    }
    let live=true,received=false
    const off=window.umaAPI?.onMusicPhase?.(phase=>{received=true;this.signal(phase)})
    void window.umaAPI?.getMusicPhase?.().then(phase=>{if(live&&!received)this.signal(phase)})
    const persist=()=>this.update(true)
    window.addEventListener('pagehide',persist)
    return ()=>{off?.();live=false;window.removeEventListener('pagehide',persist)}
  }
  get opts(){return this.data.options}
  get list(){return this.data.lists.find(l=>l.id===this.data.selected)!}
  get queue(){return this.data.lists.find(l=>l.id===this.owner)||this.list}
  get track(){return this.queue.tracks.find(t=>t.id===this.queue.cursor)||this.queue.tracks[0]}
  get active(){return this.status!=='paused'&&this.status!=='idle'}
  get rule(){return ruleFor(this.phase)}
  get ready(){return this.opts.enabled&&(!this.opts.hudOnly||this.hud)}
  get position(){return this.audio?.currentTime??this.queue.position}
  setHud(on:boolean){
    if(this.hud===on)return
    this.hud=on
    if(this.opts.hudOnly)this.reconcile()
    this.update()
  }
  signal(event:MusicPhase){
    const value=event?.phase??null
    this.deadline=event?.endsAt??null
    if(event&&ruleFor(value)==='tactical'&&event.duration>1)this.tacticalDuration=Math.round(event.duration)
    if(this.phase===value){
      if(this.clip&&this.source==='auto'&&this.audio&&this.track){
        this.clip.to=Math.min(this.track.duration,this.audio.currentTime+this.remaining)
        this.scheduleClip()
        this.update()
      }
      return
    }
    this.phase=value
    if(this.source==='test')this.stop()
    this.reconcile()
    this.update()
  }
  private reconcile(){
    const rule=this.rule
    if(this.ready&&rule&&this.opts[rule]){
      this.trigger(rule,false)
    }else if(this.source==='auto'&&this.active)this.release()
  }
  private trigger(rule:Rule,test:boolean){
    const list=this.data.lists.find(l=>l.id===this.opts[rule])
    if(!list?.tracks.length){
      if(this.source!=='manual')this.stop()
      this.error=tr('暂停歌单没有可播放的曲目')
      this.update()
      return
    }
    this.detach()
    if(test)this.checkpoint={list,cursor:list.cursor,position:list.position,lastPlayed:list.lastPlayed}
    this.source=test?'test':'auto'
    this.owner=list.id
    this.error=''
    this.status='waiting'
    if(!test)this.hideCard()
    window.umaAPI?.musicAwake?.(true)
    const start=()=>{
      Object.assign(list,entryPoint(list,this.opts))
      this.load()
      if(test)this.testTimer=window.setTimeout(()=>this.release(),10000)
    }
    if(this.opts.delay>0)this.delayTimer=window.setTimeout(start,this.opts.delay*1000)
    else start()
    this.update()
  }
  test(rule:Rule){
    if(this.rule)return
    if(this.source==='test'&&this.active){this.release();return}
    if(!this.active)this.trigger(rule,true)
  }
  change(patch:Partial<Options>){
    const before=this.ready
    const prior=this.rule&&this.opts[this.rule]
    Object.assign(this.opts,patch)
    this.applyLevel()
    if(patch.popup===false||patch.muted||patch.volume===0)this.hideCard()
    if(this.audio&&patch.sink!==undefined){
      const current=this.audio
      void this.route(current).then(ok=>{
        if(!ok&&this.audio===current){this.error=tr('输出设备不可用，请重新选择');this.stop()}
      })
    }
    if(this.ready!==before||prior!==(this.rule&&this.opts[this.rule]))this.reconcile()
    this.update(true)
  }
  private async route(el:HTMLAudioElement){
    if(!el.setSinkId)return !this.opts.sink
    try{await el.setSinkId(this.opts.sink);return true}
    catch{return false}
  }
  private applyLevel(){
    if(!this.audio)return
    this.audio.volume=limit(this.opts.volume/100*(this.track?.gain??100)/100*this.level,0,1)
    this.audio.muted=this.opts.muted
  }
  private ramp(target:number,seconds:number,done?:()=>void){
    window.clearInterval(this.fadeTimer)
    const from=this.level,begin=performance.now()
    const tick=()=>{
      const p=seconds>0?Math.min(1,(performance.now()-begin)/(1000*seconds)):1
      this.level=from+(target-from)*(.5-.5*Math.cos(Math.PI*p))
      this.applyLevel()
      if(p===1){window.clearInterval(this.fadeTimer);done?.()}
    }
    if(seconds>0&&from!==target)this.fadeTimer=window.setInterval(tick,24)
    else seconds=0
    tick()
  }
  private detach(){
    window.clearTimeout(this.delayTimer)
    window.clearTimeout(this.testTimer)
    this.unload()
    this.restoreTest()
    this.audition=undefined
  }
  private unload(){
    window.clearTimeout(this.clipTimer)
    this.clip=undefined
    window.clearInterval(this.fadeTimer)
    const a=this.audio
    if(a){
      if(a.readyState>0)this.queue.position=a.currentTime
      this.audio=undefined
      a.onended=a.onerror=a.ontimeupdate=a.onloadedmetadata=null
      a.pause()
      a.removeAttribute('src')
      a.load()
    }
  }
  private release(seconds=this.opts.fadeOut){
    window.clearTimeout(this.clipTimer)
    if(this.status!=='playing'){this.stop();return}
    this.status='fading'
    this.ramp(0,seconds,()=>this.stop())
    this.update()
  }
  private hideCard(){
    window.umaAPI?.showMusicCard?.(null)
  }
  stop(reset=false){
    this.detach()
    if(this.source!=='test')this.hideCard()
    if(reset)this.queue.position=0
    this.status=reset?'idle':'paused'
    this.source='manual'
    window.umaAPI?.musicAwake?.(false)
    this.update(true)
  }
  toggle(){
    if(this.active){this.stop();return}
    this.play(this.queue,this.track)
  }
  play(list:Playlist,track?:Track){
    if(!track)return
    const auto=this.ready&&this.rule&&this.opts[this.rule]
    this.detach()
    this.source=auto?'auto':'manual'
    this.owner=list.id
    if(track.id!==list.cursor){list.cursor=track.id;list.position=0}
    this.error=''
    this.broken.delete(track.id)
    this.load()
  }
  move(delta:number,natural=false){
    if(this.status==='fading'||this.audition||natural&&this.clip){this.stop();return}
    if(this.status==='waiting'){
      window.clearTimeout(this.delayTimer)
      if(this.source==='test')this.testTimer=window.setTimeout(()=>this.release(),10000)
    }
    if(!this.active&&this.ready&&this.rule&&this.opts[this.rule])this.source='auto'
    const list=this.queue
    const next=stepTrack(list,this.opts.mode,delta,natural,this.broken)
    if(!next){
      this.stop(true)
      if(natural&&this.opts.mode==='once')list.cursor=list.tracks[0]?.id||''
      this.update(true)
      return
    }
    this.unload()
    list.cursor=next.id
    list.position=0
    this.load(true)
  }
  seek(seconds:number){
    const t=this.track
    if(!t)return
    const pos=limit(seconds,this.from,Math.max(this.from,this.to-.05))
    this.queue.position=pos
    if(this.audio?.readyState)this.audio.currentTime=pos
    this.scheduleClip()
    this.update(true)
  }
  private load(continuing=false){
    const list=this.queue,t=this.track
    if(!t||this.source==='auto'&&this.rule==='tactical'&&this.remaining<.15){this.stop();return}
    this.owner=list.id
    list.cursor=t.id
    this.status='loading'
    const a=new Audio()
    this.audio=a
    this.level=0
    this.applyLevel()
    window.umaAPI?.musicAwake?.(true)
    const fail=()=>{
      if(this.audio!==a)return
      if(this.status==='fading'){this.stop();return}
      this.error=t.name+tr(' 无法播放，请检查文件位置或格式')
      this.broken.add(t.id)
      this.move(1,true)
    }
    a.onerror=fail
    a.onloadedmetadata=()=>{
      if(this.audio!==a||!Number.isFinite(a.duration))return
      t.duration=a.duration
      if(t.start>=t.duration)t.start=0
      if(t.end>t.duration)t.end=0
      const cue=this.audition?.cue??(this.source==='auto'&&this.rule==='tactical'?t.cue:undefined)
      if(cue!==undefined){
        this.clip=clipBounds(cue,t.duration,this.audition?.duration??this.remaining)
        if(this.clip.to-this.clip.from<.1){this.stop();return}
        a.currentTime=this.clip.from
      }else a.currentTime=list.position>=t.start&&list.position<(t.end||t.duration)-.15?list.position:t.start
      this.update(true)
    }
    a.ontimeupdate=()=>{
      if(this.audio!==a)return
      list.position=a.currentTime
      if(!this.clip&&t.end&&a.currentTime>=t.end){this.move(1,true);return}
      const now=Date.now()
      const save=now-this.lastPersist>5000
      if(save)this.lastPersist=now
      this.update(save)
    }
    a.onended=()=>{if(this.audio===a)this.move(1,true)}
    a.src=t.url
    void (async()=>{
      if(this.opts.sink&&!await this.route(a)){
        if(this.audio!==a)return
        this.error=tr('输出设备不可用，请重新选择')
        this.stop()
        return
      }
      if(this.audio!==a)return
      try{await a.play()}catch{fail();return}
      if(this.audio!==a)return
      this.status='playing'
      this.scheduleClip()
      if(this.source!=='test')list.lastPlayed=t.id
      if(this.opts.popup&&this.source!=='test'&&!this.opts.muted&&this.opts.volume)this.announce()
      this.ramp(1,continuing ? .18 : this.source==='manual' ? .12 : this.opts.fadeIn)
      this.update(true)
    })()
    this.update(true)
  }
  announce(){
    const t=this.track
    if(!t)return
    const card={title:t.name,artist:t.artist,cover:sleeve(t),seconds:this.opts.seconds}
    window.umaAPI?.showMusicCard?.(card)
  }
  setCover(t:Track,cover:string){
    t.cover=cover
    this.update()
    void coverStore(t.id,cover).catch(()=>{this.error=tr('封面无法保存');this.update()})
  }
  select(id:string){
    this.data.selected=id
    if(!this.active)this.owner=id
    this.update(true)
  }
  newList(name:string){
    const id=crypto.randomUUID()
    this.data.lists.push({id,name,tracks:[],cursor:'',position:0})
    this.select(id)
  }
  removeList(){
    if(this.data.lists.length<2)return
    const id=this.list.id
    if(this.queue.id===id){this.stop(true);this.owner=''}
    for(const t of this.list.tracks)void coverStore(t.id,'').catch(()=>{})
    this.data.lists=this.data.lists.filter(l=>l.id!==id)
    for(const k of ['technical','tactical'] as const)if(this.opts[k]===id)this.opts[k]=''
    this.select(this.data.lists[0].id)
  }
  edit(t:Track,patch:Partial<Track>){
    Object.assign(t,patch)
    if(this.track===t&&!this.clip){
      this.applyLevel()
      if(this.position<t.start||t.end&&this.position>=t.end)this.seek(t.start)
    }
    this.update(true)
  }
  remove(t:Track){
    const list=this.list
    const index=list.tracks.indexOf(t)
    if(index<0)return
    const current=this.track===t
    const advance=current&&!this.audition&&this.status==='playing'&&list.tracks.length>1
    if(advance)this.unload()
    else if(current)this.stop(true)
    list.tracks.splice(index,1)
    void coverStore(t.id,'').catch(()=>{})
    if(list.cursor===t.id){
      list.cursor=list.tracks[index%list.tracks.length]?.id||''
      list.position=0
    }
    if(advance)this.load(true)
    this.update(true)
  }
  reorder(from:string,to:string){
    const ts=this.list.tracks,i=ts.findIndex(t=>t.id===from),j=ts.findIndex(t=>t.id===to)
    if(i>=0&&j>=0&&i!==j)ts.splice(j,0,ts.splice(i,1)[0])
    this.update(true)
  }
  async add(files:File[],list=this.list){
    if(!files.length)return
    const added:{t:Track;file:File}[]=[]
    const seen=new Set(list.tracks.map(t=>t.url.toLowerCase()))
    for(const file of files){
      const url=audioURL(window.umaAPI?.musicFilePath?.(file)||'')
      if(!url||seen.has(url.toLowerCase()))continue
      seen.add(url.toLowerCase())
      const base=file.name.replace(/\.[^.]+$/,'')
      const split=base.indexOf(' - ')
      const t={id:crypto.randomUUID(),url,name:split<0?base:base.slice(split+3),artist:split<0?'':base.slice(0,split),
        start:0,end:0,gain:100,duration:0}
      added.push({t,file})
      list.tracks.push(t)
    }
    this.error=added.length?'':tr('没有新的音频，请检查格式或重复曲目')
    if(!list.cursor&&added.length)list.cursor=added[0].t.id
    this.update(true)
    for(const {t,file} of added){
      if(!this.data.lists.includes(list))break
      const {name,artist}=t
      const tags=await readTags(file).catch(()=>null)
      if(!list.tracks.includes(t)||!tags)continue
      if(tags.name&&t.name===name)t.name=tags.name
      if(tags.artist&&t.artist===artist)t.artist=tags.artist
      if(tags.duration)t.duration=tags.duration
      if(tags.cover&&!t.cover)this.setCover(t,tags.cover)
      this.update()
    }
    this.update(true)
  }
}
export const music=new MusicPlayer()
