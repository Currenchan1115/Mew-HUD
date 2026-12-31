// Same title card on the broadcast and in the console preview.
;(() => {
  if (customElements.get('mew-music')) return
  class MusicCard extends HTMLElement {
    constructor() {
      super()
      this.attachShadow({mode:'open'}).innerHTML=`
        <style>
        :host{display:block;width:352px;height:84px;color:#f4f1fc;pointer-events:none;
          font:700 23px/1.12 var(--font-stack,var(--font-ui,sans-serif));--tint:#ffad99}
        .base{height:100%;position:relative;display:flex;align-items:center;gap:12px;padding:0 7px 0 19px;
          overflow:hidden;isolation:isolate;border-radius:28px 42px 42px 28px;background:#171924f5}
        .art{position:absolute;inset:-54px;z-index:-2;background-size:cover;background-position:center;filter:blur(25px);opacity:.31}
        .base:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(95deg,#141624ce,#17182458 60%,transparent)}
        .info{flex:1;min-width:0;overflow:hidden;display:grid;gap:5px}
        .info div{white-space:nowrap;overflow:hidden}
        strong{display:block;width:max-content;font-weight:700}
        small{font-size:16px;color:var(--tint);text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
        :host-context(.hud-light){color:#251d35}
        :host-context(.hud-light) .base{background:#fbf8ff}
        :host-context(.hud-light) .base:before{background:linear-gradient(97deg,#fffcfff2,#fffbff73 66%,transparent)}
        :host-context(.hud-light) small{color:color-mix(in oklab,var(--tint) 29%,#241528)}
        :host-context(.hud-light) i{background:color-mix(in oklab,var(--tint) 45%,#291739)}
        .record{position:relative;display:grid;place-items:center;flex:none;width:70px;height:70px;border-radius:50%;
           background:repeating-radial-gradient(#151522 0 2px,#262631 2px 3px);box-shadow:inset 0 0 0 1px #fff2}
        .record:before{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 23deg,transparent 16%,#ddd5 24%,transparent 35% 66%,#ddd4 75%,transparent 85%)}
        .record img{position:relative;width:39px;height:39px;border-radius:50%;animation:rotate 9s linear infinite}
        .record:after{content:"";width:6px;height:6px;background:#14161c;position:absolute;border-radius:50%}
        .cover{position:relative;width:70px;height:70px;border-radius:21px;object-fit:cover;margin-right:-44px;z-index:1}
        .sleeve{display:grid;place-items:center;background:linear-gradient(145deg,#fd826b,#ef456f 54%,#365dfa);overflow:hidden}
        .sleeve svg{width:100%;height:100%}
        .cover[hidden],.record img[hidden]{display:none}
        .record:has(img[hidden]){background:radial-gradient(circle,#ff957f 0 18%,transparent 19%),repeating-radial-gradient(#151522 0 2px,#262631 2px 3px)}
        .info{grid-template-columns:minmax(0,1fr)}
        .eq{display:flex;align-items:center;gap:3px;height:32px}
        i{display:block;width:4px;height:24px;background:var(--tint);border-radius:5px;animation:beat .53s ease-in-out infinite alternate}
        i:nth-child(2){height:33px;animation-delay:-.27s} i:nth-child(3){animation-delay:-.45s;height:19px}
        @keyframes beat{to{transform:scaleY(.28)}} @keyframes rotate{to{transform:rotate(1turn)}}
        @keyframes open{from{clip-path:inset(0 0 0 100% round 42px)}to{clip-path:inset(0 0 0 0 round 28px 42px 42px 28px)}}
        @keyframes text{from{opacity:0;transform:translateX(26px)}}
        @keyframes land{from{transform:translateX(46px) rotate(10deg);opacity:0}}
        :host([live]) .base{animation:open .53s cubic-bezier(.18,.78,.18,1) both}
        :host([live]) .info,:host([live]) .eq{animation:text .39s .16s ease-out backwards}
        :host([live]) .cover{animation:land .48s .06s cubic-bezier(.19,.83,.2,1) backwards}
        @media(prefers-reduced-motion:reduce){*{animation:none!important}}
        </style>
        <div class="base"><div class="art"></div><div class="eq"><i></i><i></i><i></i></div>
          <div class="info"><div><strong></strong></div><small></small></div>
          <div class="cover sleeve" aria-hidden="true"><svg viewBox="0 0 70 70"><path d="M0 18Q14 9 34 24T70 20V70H0Z" fill="#ffad9e" opacity=".4"/><path d="M0 32Q12 20 34 38T70 30V70H0Z" fill="#4389fc"/><path d="M0 51Q18 39 36 53T70 48V70H0Z" fill="#304edf"/><g fill="#fff" transform="rotate(-9 35 35)"><path d="M31 22v22h4V29l13-2v13h4V19Z"/><ellipse cx="28" cy="45" rx="7" ry="5"/><ellipse cx="45" cy="41" rx="7" ry="5"/></g></svg></div><img class="cover" alt="" hidden><div class="record"><img alt=""></div></div>`
    }
    draw(data) {
      const q=s=>this.shadowRoot.querySelector(s)
      const title=q('strong')
      title.textContent=data.title
      q('small').textContent=data.artist||''
      q('small').hidden=!data.artist
      const cover=/^data:image\/(jpeg|png|webp);base64,/.test(data.cover)?data.cover:''
      const art=q('img.cover'), label=q('.record img'), placeholder=q('.sleeve')
      const revision=this.revision=(this.revision||0)+1
      const reveal=ready=>{
        if(this.revision!==revision)return
        art.hidden=label.hidden=!ready
        placeholder.hidden=ready
        q('.art').style.backgroundImage=ready?'url("'+cover+'")':'linear-gradient(105deg,#374c9c,#ef5665)'
        if(!ready)this.style.removeProperty('--tint')
      }
      reveal(false)
      art.onload=()=>{
        if(!cover||art.getAttribute('src')!==cover||!art.naturalWidth)return
        label.src=cover
        reveal(true)
        const c=document.createElement('canvas').getContext('2d')
        if(!c)return
        c.drawImage(art,0,0,1,1)
        const rgb=[...c.getImageData(0,0,1,1).data].slice(0,3)
        this.style.setProperty('--tint','rgb('+rgb.map(v=>Math.round(143+v*.44)).join(',')+')')
      }
      art.onerror=()=>reveal(false)
      if(cover)art.src=cover
      else {art.removeAttribute('src');label.removeAttribute('src')}
      const fit=()=>{
        if(!this.isConnected||this.revision!==revision)return
        title.getAnimations().forEach(a=>a.cancel())
        title.style.fontSize='23px'
        const w=title.parentNode.clientWidth
        if(title.scrollWidth>w)title.style.fontSize=Math.max(18,Math.floor(23*w/title.scrollWidth))+'px'
        const offset=title.scrollWidth-w
        if(offset>1&&w>0&&!matchMedia("(prefers-reduced-motion:reduce)").matches)title.animate([{transform:'translateX(0)'},{transform:'translateX(-'+offset+'px)'}],
          {delay:900,duration:Math.min(Math.max(1150,offset*27),Math.max(1000,(Number(data.seconds)||7)*1000-1500)),fill:'forwards'})
      }
      requestAnimationFrame(fit)
      document.fonts.ready.then(fit)
    }
  }
  customElements.define('mew-music', MusicCard)
  let active,timer,observer,position,preview=false
  function place(...args){
    if(args.length)position=args[0]
    const host=document.getElementById('mew-music-host')
    if(!host||!active)return
    // Avoid moving a manually placed card. For the default corner only,
    // offset when another visible overlay really intersects its bounds.
    const bounds=host.getBoundingClientRect()
    const fit=bounds.width/352/(Number(position?.scale)||1)
    const event=document.getElementById('event-package'),feed=document.getElementById('killfeed')
    let shift=0
    if(!preview&&!position?.x&&!position?.y&&fit>0){
      for(const el of [event?.classList.contains('is-visible')&&event,feed?.childElementCount&&feed]){
        if(!el)continue
        const box=el.getBoundingClientRect()
        if(box.right>bounds.left&&box.left<bounds.right&&box.bottom>bounds.top+shift&&box.top<bounds.bottom+shift){
          shift=box.bottom-bounds.top+8*fit
        }
      }
    }
    active.style.top=shift?shift/(bounds.width/352)+'px':'0'
  }
  function close(){
    clearTimeout(timer)
    observer?.disconnect()
    if(!active)return
    const el=active
    active=null
    el.animate([{opacity:1,translate:'0 0'},{opacity:0,translate:'28px 0'}],
      {duration:240,easing:'ease-in',fill:'forwards'}).finished.then(()=>el.remove(),()=>el.remove())
  }
  window.MewMusicCard={place,show(data,sample=false){
    if(!data?.title){close();return}
    document.querySelectorAll('#mew-music-host > mew-music').forEach(e=>e.remove())
    active?.remove()
    active=null
    close()
    preview=sample
    const el=active=document.createElement('mew-music')
    const host=document.getElementById('mew-music-host')
    if(!sample)el.setAttribute('live','')
    el.style.cssText=host?'position:absolute;right:0;top:0;transition:top .26s ease':
      'position:fixed;top:10px;right:20px;z-index:36;transform-origin:right top'
    ;(host||document.body).append(el)
    el.draw(data)
    place()
    if(sample)return
    observer=new MutationObserver(()=>place())
    const feed=document.getElementById('killfeed'),event=document.getElementById('event-package')
    if(feed)observer.observe(feed,{childList:true})
    if(event)observer.observe(event,{attributes:true,attributeFilter:['class']})
    timer=setTimeout(close,Math.max(3,Math.min(30,Number(data.seconds)||7))*1000)
  }}
})()
