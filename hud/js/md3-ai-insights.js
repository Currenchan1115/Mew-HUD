(function (global) {
  'use strict';
  const host = () => document.getElementById('md3-ai-insight-host');
  const words = typeof Intl.Segmenter==='function' ? new Intl.Segmenter('zh-CN',{granularity:'word'}) : null;
  let timer, live, previous = 0;
  const badge = '<svg viewBox="0 0 42 42" aria-hidden="true">'+
    '<path fill="currentColor" d="M16 3Q21-1 26 3Q33 1 35 9Q43 12 40 21Q43 29 35 33Q32 41 26 39Q21 43 16 39Q8 41 7 33Q-1 29 2 21Q-1 13 7 9Q9 1 16 3Z"/>'+
    '<g stroke="#29233e" stroke-width="2.3" stroke-linecap="round" fill="none">'+
    '<path d="M18 30h6m-5 3h4M17 26c0-3-4-4-4-9a8 8 0 1 1 16 0c0 5-4 6-4 9z"/>'+
    '<path d="m18 18 3 3 3-3m-3 3v4"/></g></svg>';
  function fit(node) {
    const body=node.querySelector('p');
    const text=node.querySelector('span');
    for(let size=23;size>=12;size-=.5){
      text.style.fontSize=size+'px';
      if(text.offsetHeight<=body.clientHeight && text.scrollWidth<=body.clientWidth)break;
    }
  }
  function fill(node,item) {
    const text = String(item.body||'').trim().replace(/\s+/g,' ').slice(0,48);
    const span = node.querySelector('span');
    span.replaceChildren();
    // Leave numbers inside player IDs (m0NESY, s1mple) untouched.
    const parts=text.split(/((?<![a-zA-Z0-9_])\$?\d+(?:[.:\-]\d+)?%?(?![a-zA-Z0-9_]))/g);
    parts.forEach((part,i)=>{
      if(i%2) {
        const b=document.createElement('b');
        b.textContent=part;span.append(b);
      } else if (words && /[\u3400-\u9fff]/.test(part)) {
        for(const {segment} of words.segment(part)){
          if(!/^[\u3400-\u9fff]{2,4}$/.test(segment)){span.append(segment);continue}
          const word=document.createElement('em');
          word.textContent=segment;span.append(word);
        }
      } else span.append(part);
    });
    fit(node);
    if(document.fonts?.status==='loading')document.fonts.ready.then(()=>{if(node.isConnected)fit(node)});
  }
  function show(item,remaining,still) {
    const node=document.createElement('article');
    node.className='md3-ai-insight';
    node.innerHTML='<header>'+badge+'<strong>Tips</strong></header><p><span></span></p><i></i>';
    const duration=(item.seconds||8)*1000;
    node.style.setProperty('--length',duration+'ms');
    node.style.setProperty('--offset',(remaining-duration)+'ms');
    node.classList.toggle('is-still',!!still);
    host().append(node);
    fill(node,item);
    live=node;
    if (!still) timer=setTimeout(leave,Math.max(0,remaining-210));
  }
  function leave(){
    clearTimeout(timer);
    if(!live)return;
    const out=live;
    live=null;
    out.classList.add('is-leaving');
    setTimeout(()=>out.remove(),215);
  }
  function sync(data){
    if(!host())return;
    if(!data || data.cue===undefined) {
      const items=(data?.insights||[]).slice(0,6);
      function advance(){
        leave();
        if(!items.length)return;
        const item=items.shift();
        const ms=(item.seconds||8)*1000;
        show(item,ms);
        clearTimeout(timer);timer=setTimeout(advance,ms);
      }
      advance();return;
    }
    if (live && data.cue===previous) return;
    previous=data.cue;
    leave();
    if(data.insights?.length && data.remaining>225) show(data.insights[0],data.remaining);
  }
  function preview(item,animate=false){
    clearTimeout(timer);
    if (!animate && live?.classList.contains('is-still')) {
      fill(live,item);
      return;
    }
    host().replaceChildren();
    show(item,(item.seconds||8)*1000,!animate);
  }
  global.MD3AIInsights={sync,preview};
})(window);
