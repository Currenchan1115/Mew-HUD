// Overlay controls live outside the list, so they never become sortable rows,
// change the scroll extent, or interfere with sticky headers and grid tracks.
const regions = [
  'dialog[open]', 'textarea', '[role="listbox"]', 'main.md3e-main',
  '.ps-records','.ps-work','.pt-options','.m3-batch-toolbar','.ar-line','.ar-picker-list',
  '.bd-clubs','.bd-sheets','.ar-dialog[role="alertdialog"] p','.ap-list','.ap-rail',
  '.ld-rows','.ld-modal','.ld-review','.mx-list','.mx-scroll','.mx-maps','.mx-options',
  '.mx-brand','.mx-ads','.tp-rows','.tp-sources','.le-sidebar','.pd-index nav','.pd-scroll',
  '.m3-record-list','.m3-detail-pane','.m3-support-pane','.m3-quick-dialog','.m3-quick-table',
  '.m3-select-menu','.m3-match-list','.m3-match-editor','.m3-settings-content','.m3-settings-summary',
  '.m3-setup-steps','.m3-quick-picker-options','.m3-search-select-options','.m3-form-stack','.m3-dialog-body',
  '.md3e-weapon-grid','.md3e-sound-search-results','.md3e-live2d-event-list',
  '.m3-tabs','.m3-vertical-card-preview-stage','.m3-intro-roster-list','.motion-scenes',
  '.motion-sidebar-right','.motion-layers','.motion-asset-box','.motion-timeline-track',
  '.m3-motion-editor','[data-scroll-region]',
].join(',')
const clamp = (n:number, max:number) => Math.max(0, Math.min(max,n))

function bar(target:HTMLElement, horizontal:boolean, layer:HTMLElement) {
  const rail = document.createElement('mew-scroll')
  const thumb = document.createElement('i')
  rail.dataset.axis = horizontal ? 'x' : 'y'
  rail.setAttribute('aria-hidden','true')
  rail.append(thumb)
  if(layer!==document.body)rail.style.position='absolute'
  layer.append(rail)
  const pos = horizontal ? 'scrollLeft' : 'scrollTop'
  const axis = horizontal ? 'clientX' : 'clientY'
  const start = horizontal ? 'left' : 'top'
  const size = horizontal ? 'width' : 'height'
  let drag: number | null = null, offset = 0, travel = 0, max = 0
  let timer = 0
  function move(value=target[pos]) {
    const px = max ? clamp(value,max)*travel/max : 0
    thumb.style.transform = horizontal ? 'translateX('+px+'px)' : 'translateY('+px+'px)'
  }
  function update(x:number,y:number,viewport:number,extent:number,both:boolean,value:number) {
    max=extent-viewport
    const span = Math.max(1,viewport - (both ? 20 : 10))
    const length = Math.min(span*.82,Math.max(32,span*viewport/extent))
    travel = span-length
    rail.style.left = x+'px'
    rail.style.top = y+'px'
    rail.style[size] = span+'px'
    thumb.style[size] = length+'px'
    move(value)
  }
  function scrub(e:PointerEvent) {
    if (drag!==e.pointerId || !travel) return
    const distance = e[axis]-rail.getBoundingClientRect()[start]-offset
    target[pos] = clamp(distance,travel)*max/travel
    move()
  }
  rail.onpointerdown = e => {
    if (e.button!==0 || drag!==null) return
    e.preventDefault()
    e.stopPropagation()
    const rect = thumb.getBoundingClientRect()
    drag=e.pointerId
    offset = e.target===thumb ? e[axis]-rect[start] : rect[size]/2
    rail.setPointerCapture(drag)
    rail.dataset.drag=''
    target.dataset.scrubbing=''
    scrub(e)
  }
  function release() {
    if(drag===null)return
    drag=null
    delete rail.dataset.drag
    delete target.dataset.scrubbing
  }
  rail.onpointermove=scrub
  rail.onlostpointercapture=release
  rail.onpointercancel=release
  rail.addEventListener('wheel',e=>{
    if(e.ctrlKey)return
    const d = horizontal ? e.deltaX||e.deltaY : e.deltaY
    if(!d)return
    e.preventDefault()
    target[pos]+=d*(e.deltaMode===1?18:e.deltaMode===2?travel:1)
  },{passive:false})
  function scroll(){
    move()
    rail.dataset.moving=''
    clearTimeout(timer)
    timer=window.setTimeout(()=>delete rail.dataset.moving,660)
  }
  target.addEventListener('scroll',scroll,{passive:true})
  return {rail, update, remove(){
    release()
    clearTimeout(timer)
    target.removeEventListener('scroll',scroll)
    rail.remove()
  }}
}

export function installScrollbars(){
  type Bar = ReturnType<typeof bar>
  const bars = new Map<HTMLElement,Map<boolean,Bar>>()
  const watched = new Set<Element>()
  let frame=0, refresh=true
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(draw)}
  const resize = new ResizeObserver(schedule)
  function sync(){
    const next = new Set<Element>()
    for(const el of document.querySelectorAll<HTMLElement>(regions)){
      if(!bars.has(el))bars.set(el,new Map())
      next.add(el)
      for(const child of el.children)if(child.localName!=='mew-scroll')next.add(child)
    }
    for(const [el,items] of bars)if(!next.has(el)||!el.matches(regions)){
      items.forEach(b=>b.remove())
      bars.delete(el)
    }
    for(const el of watched)if(!next.has(el)){resize.unobserve(el);watched.delete(el)}
    for(const el of next)if(!watched.has(el)){resize.observe(el);watched.add(el)}
    refresh=false
  }
  function draw(){
    frame=0
    if(refresh)sync()
    const menu=document.querySelector('.pt-menu:not(.pt-leaving),.mw-popup:popover-open')
    const dialogs=document.querySelectorAll('dialog[open], [aria-modal="true"]')
    const modal=dialogs[dialogs.length-1]
    // Read every viewport before positioning any rail. A geometry read after
    // each insertion otherwise forces layout repeatedly during navigation.
    const writes: Array<()=>void>=[]
    const popups: Array<()=>()=>void>=[]
    for(const [el,items] of bars){
      const css=getComputedStyle(el)
      const box=el.getBoundingClientRect()
      const layer=el.closest<HTMLElement>('.mw-popup,.pt-menu,dialog')||document.body
      const show=box.width>1 && box.height>1 && css.visibility==='visible' &&
        !el.closest('[inert],[aria-hidden="true"],[data-leaving="true"]') &&
        (!modal||modal.contains(el)||!!menu?.contains(el)) && (!menu||menu.contains(el))
      const x=show && /auto|scroll/.test(css.overflowX) && el.scrollWidth>el.clientWidth+1
      const y=show && /auto|scroll/.test(css.overflowY) && el.scrollHeight>el.clientHeight+1
      for(const horizontal of [false,true]){
        let current=items.get(horizontal)
        if(!(horizontal?x:y)){
          if(current)writes.push(()=>{ current?.remove(); items.delete(horizontal) })
          continue
        }
        const viewport=horizontal?el.clientWidth:el.clientHeight
        const extent=horizontal?el.scrollWidth:el.scrollHeight
        const value=horizontal?el.scrollLeft:el.scrollTop
        const left=box.left+el.clientLeft+(horizontal?5:el.clientWidth-12)
        const top=box.top+el.clientTop+(horizontal?el.clientHeight-12:5)
        const parent=layer===document.body?null:layer.getBoundingClientRect()
        const px=parent?left-parent.left-layer.clientLeft+layer.scrollLeft:left
        const py=parent?top-parent.top-layer.clientTop+layer.scrollTop:top
        // Nested scroll areas may be partly behind the edge of another scroller.
        let l=0,t=0,r=innerWidth,b=innerHeight
        for(let p=el===layer ? null : el.parentElement;p&&p!==document.body;p=p.parentElement){
          const parentStyle=getComputedStyle(p)
          if(p===layer)break
          if(parentStyle.overflow==='visible')continue
          const bounds=p.getBoundingClientRect()
          if(parentStyle.overflowX!=='visible'){l=Math.max(l,bounds.left);r=Math.min(r,bounds.right)}
          if(parentStyle.overflowY!=='visible'){t=Math.max(t,bounds.top);b=Math.min(b,bounds.bottom)}
        }
        const clip=(a:{left:number;top:number;right:number;bottom:number})=>
          'inset('+[t-a.top,a.right-r,a.bottom-b,l-a.left].map(v=>Math.max(0,v)+'px').join(' ')+')'
        writes.push(()=>{
          if(!current){
            current=bar(el,horizontal,layer)
            items.set(horizontal,current)
          }
          current.update(px,py,viewport,extent,x&&y,value)
          const rail=current.rail
          if(parent){
            // Transformed popovers need actual screen coordinates after positioning.
            popups.push(()=>{
              const path=clip(rail.getBoundingClientRect())
              return ()=>{rail.style.clipPath=path}
            })
          }else{
            const span=Math.max(1,viewport-(x&&y?20:10))
            rail.style.clipPath=clip({left,top,right:left+(horizontal?span:12),bottom:top+(horizontal?12:span)})
          }
        })
      }
    }
    writes.forEach(write=>write())
    popups.map(read=>read()).forEach(write=>write())
  }
  const mutations=new MutationObserver(records=>{
    for(const record of records){
      if(record.target instanceof Element && record.target.closest('mew-scroll,.mw-hint'))continue
      if(record.type==='childList' && [...record.addedNodes,...record.removedNodes].every(n=>n instanceof Element && n.matches('mew-scroll,.mw-hint')))continue
      if(record.type!=='attributes'||record.attributeName==='open'||record.attributeName==='class')refresh=true
      schedule()
      if(refresh)break
    }
  })
  mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','class','inert','aria-hidden']})
  const events=['resize','input','animationend','transitionend','toggle','scroll','load']
  for(const event of events)window.addEventListener(event,schedule,true)
  schedule()
  return ()=>{
    for(const event of events)window.removeEventListener(event,schedule,true)
    mutations.disconnect()
    resize.disconnect()
    cancelAnimationFrame(frame)
    for(const items of bars.values())items.forEach(b=>b.remove())
  }
}
