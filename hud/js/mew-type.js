// Shared by the broadcast page, offline editor, and embedded vertical cards.
(() => {
  'use strict';
  const base = new URL('../',document.currentScript.src);
  const files = {
    fredoka:'assets/mew-match/fredoka.woff2', quick:'assets/fonts/Quicksand-Variable.ttf',
    comfort:'fonts/Comfortaa-Variable.ttf', barlow:'fonts/BarlowCondensed-Black.ttf',
    league:'fonts/LeagueGothic-Variable.ttf', bebas:'fonts/BebasNeue-Regular.ttf',
    archivo:'fonts/ArchivoBlack-Regular.ttf', han:'assets/mew-match/lxgw975-sc-700.woff2'
  };
  const roles = {
    name:'.card__name,.cc__name,.camera-cc__name,main.card .name',
    health:'.card__hp,.card__dmg-float,.card__round-dmg span,.cc__hp-val,.camera-cc__hp,.health [data-number=hp]',
    slot:'.card__number,.radar-player__label,.group3-rail-marker',
    money:'.card__money span,.money[data-number]',
    stats:'.card__kd-val,.card__round-kills,.combat-stat [data-number],.flash-count,.cc__ammo,.cc__mag,.camera-cc__ammo strong,.camera-cc__ammo span',
    team:'.sb__ct-name,.sb__t-name', score:'.sb__ct-score,.sb__t-score',
    timer:'.sb__min,.sb__sec', board:'.sb__round,.sb__timeout-label,.sb__alive-value,.card__round-dmg,.camera-cc__hp-label',
    feed:'.kf__name,.kf__count,.kf__assist-plus',
    radar:'.radar-site-label,.md3-radar__map-card-name,.radar-entity__timer',
    tips:'.md3-ai-insight strong,.md3-ai-insight p,.event-package__name,.event-package__day,.event-package__stage',
    music:'', table:''
  };
  const scopes = {
    '.md3-radar__surface':{radar:'.pick .name,.past,.stock b,.stock span,.list strong,.list .name,.big'},
    '#md3StatsBoard':{table:'.labels span,.who .name,.avatar b,.player>span,.row>span,.adr,.entry b,.cash,.title,.round,.moneyline,.bonus,.entryLabel'},
    'mew-music':{music:'.info strong,.info small'}
  };
  const fallback='MewFredoka,MewHan,"Microsoft YaHei",sans-serif';
  const clamp=(n,min,max,def)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):def;
  const card=location.pathname.endsWith('/group3/index.html');
  const rail=location.pathname.endsWith('/vertical-sidecards.html');
  const keys=card?['name','health','money','stats']:rail?['slot']:Object.keys(roles);
  const measure=document.createElement('canvas').getContext('2d');
  const styles=new WeakMap(), cache=new Map();
  let rev=0,signature='',active={},observer;
  function source(id,urls){
    if(Object.hasOwn(files,id))return new URL(files[id],base).href;
    if(!/^[a-f0-9]{64}\.(ttf|otf|woff2?)$/.test(id))return '';
    if(urls?.[id]?.startsWith('blob:'))return urls[id];
    if(base.protocol==='file:'||location.pathname.includes('/layout-hud/'))return '';
    return new URL('hud-fonts/'+id,base).href;
  }
  async function load(url){
    if(!cache.has(url)){
      if(cache.size>=18){
        const first=cache.keys().next().value;
        cache.get(first).then(f=>document.fonts.delete(f),()=>{});
        cache.delete(first);
      }
      const face=new FontFace('MewProbe'+rev+'_'+cache.size,'url('+JSON.stringify(url)+')');
      cache.set(url,face.load().then(f=>{document.fonts.add(f);return f}).catch(e=>{cache.delete(url);throw e}));
    }
    return cache.get(url);
  }
  // Normalize visible cap height, then constrain fixed digit slots by their widest glyph.
  async function prepare(key,entry,urls,version,pool){
    const x=clamp(entry.x,-12,12,0),y=clamp(entry.y,-12,12,0);
    const scale=clamp(entry.size,65,135,100)/100;
    if(entry.face==='original')return {x,y,scale};
    const id=entry.face||'fredoka', url=source(id,urls);
    const stamp=JSON.stringify([url,scale,entry.auto,key==='health'&&document.body?.classList.contains('wave-cards')]);
    if(active[key]?.stamp===stamp)return {...active[key],x,y};
    if(!url)return;
    const raw=await load(url);
    const digits=['health','slot','money','stats','timer','score'].includes(key);
    const sample=digits?'0123456789':'MEWAg';
    measure.font='700 100px '+(key==='health'&&document.body?.classList.contains('wave-cards')?'"Mew HUD Numerals",':'')+fallback;
    const ref=measure.measureText(sample);
    const height=m=>m.actualBoundingBoxAscent+m.actualBoundingBoxDescent;
    const maxDigit=()=>Math.max(...Array.from(sample,ch=>measure.measureText(ch).width));
    const max=digits?maxDigit():0;
    measure.font='700 100px '+raw.family+','+fallback;
    const ink=measure.measureText(sample);
    const heightRatio=height(ref)/Math.max(1,height(ink));
    const fit=Math.min(heightRatio,(digits?1:1.07)*ref.width/Math.max(1,ink.width),digits?max/Math.max(1,maxDigit()):Infinity);
    const ratio=clamp(entry.auto===false?1:fit,.45,1.55,1)*clamp(entry.size,65,135,100)/100;
    const family='Wave_'+version+'_'+key;
    const descriptors={sizeAdjust:(ratio*100)+'%'};
    if(entry.auto!==false){
      const offset=(ink.actualBoundingBoxAscent-ink.actualBoundingBoxDescent)/2;
      descriptors.ascentOverride=(50/ratio+offset)+'%';
      descriptors.descentOverride=Math.max(0,50/ratio-offset)+'%';
      descriptors.lineGapOverride='0%';
    }
    // Roles sharing metrics need only one decoded face (especially large CJK fonts).
    const poolKey=JSON.stringify([url,descriptors]);
    if(!pool.has(poolKey)) {
      const face=new FontFace(family,'url('+JSON.stringify(url)+')',descriptors);
      pool.set(poolKey,face.load());
    }
    const face=await pool.get(poolKey);
    return {face,stamp,family:face.family+','+fallback,x,y,auto:entry.auto!==false};
  }
  function paint(root,map){
    if(!root)return;
    let style=styles.get(root);
    const rules=[];
    for(const [role,selector] of Object.entries(map)){
      const p=active[role];
      if(!p||!selector)continue;
      rules.push(selector+'{'+(p.family?'font-family:'+p.family+'!important;':p.scale!==1?'scale:'+p.scale+'!important;':'')+
        (p.x||p.y?'translate:'+p.x+'px '+p.y+'px!important;':'')+'}');
    }
    if(!rules.length){style?.remove();return}
    if(!style){style=document.createElement('style');styles.set(root,style)}
    style.textContent=rules.join('\n');
    if(!style.isConnected)(root.head||root).append(style);
  }
  function shadow(node){
    for(const [selector,map] of Object.entries(scopes)){
      if(node.matches?.(selector))paint(node.shadowRoot,map);
      node.querySelectorAll(selector).forEach(host=>paint(host.shadowRoot,map));
    }
  }
  async function apply(config={},urls={}){
    const stamp=JSON.stringify([config,urls,document.body?.classList.contains('wave-cards')]);
    if(signature===stamp)return;
    signature=stamp;
    const version=++rev;
    if(!Object.keys(config||{}).length&&!Object.keys(active).length)return;
    const next={}, pool=new Map();
    await Promise.all(keys.map(async key=>{
      const entry=config?.[key]||config?.all;
      if(!entry)return;
      if(entry.face==='original'&&entry.size===100&&!entry.x&&!entry.y&&entry.auto!==false)return;
      try{
        const p=await prepare(key,entry,urls,version,pool);
        if(p)next[key]=p;
      }catch{ console.warn('[HUD] Font unavailable:',key); }
    }));
    if(version!==rev)return;
    const keep=new Set(Object.values(next).map(p=>p.face).filter(Boolean));
    for(const face of keep)if(!document.fonts.has(face))document.fonts.add(face);
    for(const old of Object.values(active))if(old.face&&!keep.has(old.face))document.fonts.delete(old.face);
    active=next;
    paint(document,roles);
    shadow(document);
    observer?.disconnect();
    if(next.table||next.radar||next.music){
      observer=new MutationObserver(records=>{
        for(const record of records)for(const n of record.addedNodes)
          if(n.nodeType===1&&n.tagName!=='STYLE'&&(n.shadowRoot||n.childElementCount))shadow(n);
      });
      observer.observe(document.body,{childList:true,subtree:true});
    }
    function refit(root){root?.querySelectorAll('[data-fit]').forEach(n=>n._refitHud?.())}
    refit(document);
    refit(document.getElementById('md3StatsBoard')?.shadowRoot);
    window.dispatchEvent(new Event('mew-type-change'));
  }
  window.MewType={
    apply, family:key=>active[key]?.family,
    draw(c,role,value,x,y,width){
      const p=active[role];
      if(!p||!(width>0))return false;
      const text=String(value), reference=c.measureText(text);
      c.save();
      if(p.family)c.font=c.font.replace(/px .+$/,'px '+p.family);
      const ink=c.measureText(text);
      const dx=p.x*1.915,dy=p.y*1.915;
      const center=m=>(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
      const correction=p.auto?center(ink)-center(reference):0;
      const scale=Math.min(p.scale||1,width/Math.max(ink.width,1));
      c.translate(x+dx,y+dy+correction);
      c.scale(scale,scale);
      c.fillText(text,0,0,width/scale);
      c.restore();
      return true;
    }
  };
})();
