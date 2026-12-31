export type Track = {
  id:string; name:string; artist:string; cover?:string; url:string; duration:number; cue?:number; start:number; end:number; gain:number
}
export type Playlist = {id:string; name:string; tracks:Track[]; cursor:string; position:number; lastPlayed?:string}
export type Rule = 'tactical' | 'technical'
export type Options = {
  popup:boolean; seconds:number; enabled:boolean; tactical:string; technical:string; hudOnly:boolean
  volume:number; muted:boolean; delay:number; fadeIn:number; fadeOut:number
  mode:'loop'|'shuffle'|'repeat'|'once'; entry:'resume'|'next'|'restart'; sink:string
}
export type Library = { lists:Playlist[]; options:Options; selected:string }
export const storageKey = 'mew.music.v1'
export function defaults():Library {
  const tracks = ['Afterglow','Undertow','Orbit'].map((name,i)=>({
    id:name, name, artist:'Mew Wave', url:'./music/'+name+'.ogg', duration:[68.571,80,61.44][i], start:0,end:0,gain:100
  }))
  return {lists:[{id:'wave',name:'Mew Wave',tracks,cursor:'Afterglow',position:0}],selected:'wave',
    options:{popup:true,seconds:7,enabled:false,tactical:'wave',technical:'wave',hudOnly:false,volume:32,muted:false,
      delay:0,fadeIn:1.2,fadeOut:1,mode:'loop',entry:'resume',sink:''}}
}
export function readLibrary(raw:string|null) {
  const initial=defaults()
  if(!raw)return initial
  const data:Library=JSON.parse(raw)
  if(!Array.isArray(data.lists)||!data.lists.length||data.lists.some(l=>!Array.isArray(l.tracks)))return initial
  data.options={...initial.options,...data.options}
  if(!data.lists.some(l=>l.id===data.selected))data.selected=data.lists[0].id
  return data
}
export function ruleFor(phase:string|null):Rule|null {
  return phase==='paused'?'technical':phase==='timeout_ct'||phase==='timeout_t'?'tactical':null
}
export function audioURL(path:string) {
  const file=path.replace(/\\/g,'/')
  if(!/^[a-zA-Z]:\//.test(file)||!/\.(mp3|flac|ogg|opus|wav|m4a|aac|webm)$/i.test(file))return ''
  return 'file:///'+file.slice(0,3)+file.slice(3).split('/').map(encodeURIComponent).join('/')
}
export const clock=(v:number)=>Number.isFinite(v)&&v>=0?Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0'):'–:––'
export const limit=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
export function clipBounds(cue:number, duration:number, remaining:number) {
  const from=limit(cue,0,Math.max(0,duration-.1))
  return {from,to:Math.min(duration,from+Math.max(0,remaining))}
}
export function entryPoint(list:Playlist,options:Options) {
  const previous=list.lastPlayed|| (list.position>0?list.cursor:'')
  if(previous&&options.entry==='next'){
    const next=stepTrack({...list,cursor:previous},options.mode,1)
    return {cursor:next?.id||list.cursor,position:0}
  }
  return {cursor:list.cursor,position:options.entry==='restart'?0:list.position}
}

export function stepTrack(list:Playlist, mode:Options['mode'], delta:number, automatic=false, excluded=new Set<string>()) {
  const items=list.tracks.filter(t=>!excluded.has(t.id))
  const i=items.findIndex(t=>t.id===list.cursor)
  if(i<0)return items[0]
  if(automatic&&mode==='repeat')return items[i]
  if(automatic&&mode==='once'&&i===items.length-1)return undefined
  const step=mode==='shuffle'&&items.length>1?1+Math.floor(Math.random()*(items.length-1)):delta
  return items[(i+step+items.length)%items.length]
}
