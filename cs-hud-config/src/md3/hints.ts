import { tr } from '../i18n'
// One hint for the console, including dialogs and author-defined popovers.
export function installHints(){
  let owner: HTMLElement|null=null
  let timer=0,validation=false
  const hint=document.createElement('span')
  hint.className='mw-hint'
  hint.id='mew-control-hint'
  hint.setAttribute('popover','manual')
  hint.setAttribute('role','tooltip')
  const observer=new MutationObserver(()=>{
    if(!owner?.isConnected || (!validation && owner.dataset.tip!==hint.textContent))hide()
  })
  function hide(){
    clearTimeout(timer)
    observer.disconnect()
    if(owner?.getAttribute('aria-describedby')===hint.id)owner.removeAttribute('aria-describedby')
    owner=null
    validation=false
    if(hint.isConnected){
      if(hint.matches(':popover-open'))hint.hidePopover()
      hint.remove()
    }
  }
  function show(el:HTMLElement,keyboard:boolean,message=el.dataset.tip){
    if(!el.isConnected||el.closest('[inert]')||!message)return hide()
    const a=el.getBoundingClientRect()
    hint.textContent=message
    if(!el.hasAttribute('aria-describedby')&&el.getAttribute('aria-label')!==el.dataset.tip)el.setAttribute('aria-describedby',hint.id)
    const layer=el.closest('.mw-popup,dialog')||document.body
    layer.append(hint)
    hint.showPopover()
    const w=hint.offsetWidth,h=hint.offsetHeight
    const x=Math.max(9,Math.min(innerWidth-w-9,a.left+(a.width-w)/2))
    const y=(a.bottom+h+16>innerHeight||keyboard&&a.top>h+18)?a.top-h-8:a.bottom+8
    hint.style.left=x+'px'
    hint.style.top=Math.max(9,Math.min(innerHeight-h-9,y))+'px'
    observer.observe(document.body,{subtree:true,childList:true,attributeFilter:['data-tip']})
  }
  function enter(e:Event){
    if(!(e.target instanceof Element))return
    const keyboard=e.type==='focusin'
    if(keyboard&&!e.target.matches(':focus-visible'))return
    if(e instanceof PointerEvent&&(e.pointerType==='touch'||e.buttons))return
    const el=e.target.closest<HTMLElement>('[data-tip]')
    if(el===owner)return
    hide()
    if(!el?.dataset.tip)return
    owner=el
    timer=window.setTimeout(()=>show(el,keyboard),keyboard?220:505)
  }
  function leave(e:Event){
    if(owner&&!(e instanceof MouseEvent&&e.relatedTarget instanceof Node&&owner.contains(e.relatedTarget)))hide()
  }
  function invalid(e:Event){
    if(!(e.target instanceof HTMLInputElement))return
    e.preventDefault()
    hide()
    const el=e.target
    el.focus()
    hide()
    validation=true
    owner=el
    show(el,true,el.validity.rangeOverflow?tr('最大值为 ')+el.max:el.validity.rangeUnderflow?tr('最小值为 ')+el.min:tr('请检查输入格式'))
  }
  const listeners:[string,(e:Event)=>void][]=[
    ['pointerover',enter],['focusin',enter],['pointerout',leave],['focusout',hide],
    ['input',hide],['pointerdown',hide],['keydown',hide],['scroll',hide],['invalid',invalid],
  ]
  for(const [event,fn] of listeners)document.addEventListener(event,fn,true)
  window.addEventListener('blur',hide)
  window.addEventListener('resize',hide)
  return ()=>{
    for(const [event,fn] of listeners)document.removeEventListener(event,fn,true)
    window.removeEventListener('blur',hide)
    window.removeEventListener('resize',hide)
    hide()
  }
}
