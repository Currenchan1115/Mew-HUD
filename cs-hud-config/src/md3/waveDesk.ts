import { tr } from '../i18n'
import {useEffect,useRef,useSyncExternalStore} from 'react'

const wave='mew-desk-prefs'
function subscribe(f:()=>void){
  window.addEventListener(wave,f)
  window.addEventListener('storage',f)
  return ()=>{window.removeEventListener(wave,f);window.removeEventListener('storage',f)}
}
export const readDesk=(key:string)=>localStorage.getItem('mew.desk.'+key)||''
export function setDesk(key:string,value:string){
  localStorage.setItem('mew.desk.'+key,value)
  window.dispatchEvent(new Event(wave))
}
export function useDesk(key:string){return useSyncExternalStore(subscribe,()=>readDesk(key))}
export function useAirLock(){return useDesk('airLock')==='1'}
export function locked(){return readDesk('airLock')==='1'}
export function toast(label:string){window.dispatchEvent(new CustomEvent('wave-feedback',{detail:label}))}
type Clip<T>={id:string,label:string,data:T}
function list<T>(text:string):Clip<T>[]{
  try{const items=JSON.parse(text);return Array.isArray(items)?items:[]}catch{return []}
}
export function copyClip(kind:string,label:string,data:unknown){
  try{
    const key='clip.'+kind
    const clips=list<unknown>(readDesk(key)).filter(c=>JSON.stringify(c.data)!==JSON.stringify(data))
    setDesk(key,JSON.stringify([{id:Date.now().toString(36),label,data},...clips.slice(0,7)]))
    toast(tr('已复制 · ')+label)
  }catch{toast(tr('剪贴板空间不足'))}
}
export function useClips<T>(kind:string):Clip<T>[]{return list<T>(useDesk('clip.'+kind))}
export function useDeskHistory(undo:(()=>void)|null,redo:(()=>void)|null){
  const actions=useRef({undo,redo})
  actions.current={undo,redo}
  useEffect(()=>{
    const invoke=(e:Event)=>{
      if(e.defaultPrevented)return
      let cmd:'undo'|'redo'
      if(e instanceof KeyboardEvent){
        if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||!['z','y'].includes(e.key.toLowerCase()))return
        if((e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable=true]')||document.querySelector('dialog[open],[aria-modal=true]'))return
        cmd=(e.shiftKey||e.key.toLowerCase()==='y')?'redo':'undo'
      }else cmd=(e as CustomEvent<'undo'|'redo'>).detail
      const run=actions.current[cmd]
      if(run){e.preventDefault();run()}
    }
    window.addEventListener('keydown',invoke)
    window.addEventListener('wave-history',invoke)
    return ()=>{window.removeEventListener('keydown',invoke);window.removeEventListener('wave-history',invoke)}
  },[])
}
