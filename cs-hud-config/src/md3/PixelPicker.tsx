import {useLayoutEffect,useRef} from 'react'
import {tr} from '../i18n'

type Start={x:number,y:number}
type Props={start:Start,finish:(hex?:string,error?:string)=>void}
const clamp=(n:number,limit:number)=>Math.max(0,Math.min(limit-1,Math.floor(n)))
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))

// Keep the sampled image and the enlarged pixels in the same coordinate space,
// including on displays with fractional scaling. Never resample the magnifier.
export function PixelPicker({start,finish}:Props){
  const overlay=useRef<HTMLDivElement>(null)
  const done=useRef(finish)
  done.current=finish
  useLayoutEffect(()=>{
    const el=overlay.current!, palette=el.closest<HTMLElement>('.mw-palette')!
    const background=el.querySelector('canvas')!
    const lens=el.querySelector<HTMLElement>('.mw-loupe')!
    const marker=el.querySelector<HTMLElement>('.mw-aim')!
    const hex=lens.querySelector('output')!
    const ctx=background.getContext('2d',{willReadFrequently:true})!
    const zoom=lens.querySelector('canvas')!.getContext('2d')!
    const controller=new AbortController()
    const signal=controller.signal
    let x=0,y=0,sx=1,sy=1,ready=false,ended=false,selected='',raf=0
    let pointer=start
    function end(value?:string,error?:string){
      if(ended||signal.aborted)return
      ended=true
      done.current(value,error)
    }
    function paint(){
      if(!ready||ended)return
      const [r,g,b]=ctx.getImageData(x,y,1,1).data
      selected='#'+[r,g,b].map(c=>c.toString(16).padStart(2,'0')).join('')
      hex.textContent=selected.toUpperCase()
      lens.style.setProperty('--sample',selected)
      zoom.clearRect(0,0,11,11)
      zoom.drawImage(background,x-5,y-5,11,11,0,0,11,11)
      const u=(x+.5)/sx,v=(y+.5)/sy
      marker.style.transform='translate('+u+'px,'+v+'px)'
      const left=u+160>innerWidth?u-152:u+24
      const top=Math.max(8,Math.min(innerHeight-182,v-64))
      lens.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)'
    }
    function aim(p:Start){
      pointer=p
      if(!ready)return
      x=clamp(p.x*sx,background.width)
      y=clamp(p.y*sy,background.height)
      if(!raf)raf=requestAnimationFrame(()=>{raf=0;paint()})
    }
    palette.dataset.picking=''
    el.setAttribute('popover','manual')
    el.showPopover()
    el.focus({preventScroll:true})
    el.addEventListener('pointermove',e=>aim({x:e.clientX,y:e.clientY}),{signal})
    el.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation()
      if(!ready||e.button!==0)return
      if(pointer.x!==e.clientX||pointer.y!==e.clientY)aim({x:e.clientX,y:e.clientY})
      paint();end(selected)
    },{signal})
    el.addEventListener('contextmenu',e=>{e.preventDefault();end()},{signal})
    el.addEventListener('wheel',e=>e.preventDefault(),{passive:false,signal})
    const cancel=()=>end()
    window.addEventListener('resize',cancel,{signal})
    window.addEventListener('blur',cancel,{signal})
    window.addEventListener('keydown',e=>{
      e.stopImmediatePropagation()
      e.preventDefault()
      if(e.key==='Escape'){end();return}
      if(!ready)return
      if(e.key==='Enter'||e.key===' '){if(!e.repeat){paint();end(selected)}return}
      const step=e.shiftKey?10:1
      if(!e.key.startsWith('Arrow'))return
      x=clamp(x+step*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')),background.width)
      y=clamp(y+step*(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')),background.height)
      paint()
    },{capture:true,signal})
    async function begin(){
      try{
        // Allow both the palette and the editor handles to disappear before capture.
        await frame();await frame()
        if(signal.aborted)return
        const capture=window.umaAPI?.colorFrame
        if(!capture){
          if(/Electron\//.test(navigator.userAgent))return end(undefined,tr('重启 Mew HUD 后即可使用吸管'))
          const native=(window as Window & {EyeDropper?:new()=>{open:(o:{signal:AbortSignal})=>Promise<{sRGBHex:string}>}}).EyeDropper
          if(!native)throw Error()
          const result=await new native().open({signal})
          end(result.sRGBHex)
          return
        }
        const bytes=await capture()
        if(signal.aborted)return
        if(!bytes?.length)throw Error()
        const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}))
        try{
          if(signal.aborted)return
          background.width=image.width; background.height=image.height
          sx=image.width/innerWidth;sy=image.height/innerHeight
          ctx.drawImage(image,0,0)
        }finally{image.close()}
        ready=true
        aim(pointer);paint()
        el.dataset.ready=''
      }catch(error){
        end(undefined,error instanceof DOMException&&error.name==='AbortError'?undefined:tr('取色失败，请重试'))
      }
    }
    void begin()
    return ()=>{
      controller.abort()
      cancelAnimationFrame(raf)
      if(el.matches(':popover-open'))el.hidePopover()
      delete palette.dataset.picking
      background.width=background.height=0
    }
  },[start])
  return <div className="mw-sampling" ref={overlay} tabIndex={-1} role="group" aria-label={tr('吸管取色')}>
    <canvas/>
    <div className="mw-aim"/>
    <div className="mw-loupe">
      <div><canvas width={11} height={11}/></div>
      <output/>
      <small>↑↓←→ · 1 px　Esc</small>
    </div>
  </div>
}
