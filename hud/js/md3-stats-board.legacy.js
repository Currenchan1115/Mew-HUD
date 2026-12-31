// Mew HUD · live match statistics
(() => {
'use strict';
const style=`
:host{position:absolute;display:block;bottom:var(--stats-bottom,0px);left:50%;translate:-50% 0;
  width:calc(var(--stats-width,1920px) / var(--stats-density,1));scale:var(--stats-density,1);height:440px;pointer-events:none;z-index:80;
  font:700 20px/1 var(--font-stack);--ease:cubic-bezier(.19,.84,.23,1);user-select:none;transform-origin:bottom center}
*{box-sizing:border-box}
[hidden]{display:none!important}
.board{position:absolute;bottom:0;width:100%;left:0;padding:9px;border-radius:37px 37px 0 0;background:linear-gradient(104deg,var(--board-ct,#101d38f5) 0%,var(--board-ct-in,#141b32f5) 34%,#211c2ef7 50%,var(--board-t-in,#321d2af5) 66%,var(--board-t,#381c27f5));box-shadow:0 14px 50px #15111d50,0 2px 8px #12152638;transform:translateY(165%);visibility:hidden;transition:transform .27s cubic-bezier(.44,0,.52,1),visibility 0s .3s}
:host(.open) .board{visibility:visible;transform:none;transition:transform .445s var(--ease) .105s,visibility 0s}
.ct{--pale:var(--mew-ct-soft,#a9cbff);--glow:var(--mew-ct-on,#d0e6ff);--ink:var(--mew-ct-dark,#112c57);--medium:var(--mew-ct-rim,#4075cf);--midtone:var(--mew-ct-crest,#84b2ff);--accent:var(--mew-ct-soft,#9dc7ff);--body:var(--mew-ct-paper,#e3edff);--secondary:var(--mew-ct-on,#b8cdef);--tint:var(--mew-ct-tint,125,171,252);--shade:var(--mew-ct-shade,#274275)}
.t{--pale:var(--mew-t-soft,#ffb6ac);--glow:var(--mew-t-on,#ffe0d4);--ink:var(--mew-t-dark,#591e29);--medium:var(--mew-t-rim,#c4585a);--midtone:var(--mew-t-crest,#fa958c);--accent:var(--mew-t-soft,#ffb4aa);--body:var(--mew-t-paper,#ffebe6);--secondary:var(--mew-t-on,#f3c1bf);--tint:var(--mew-t-tint,255,150,144);--shade:var(--mew-t-shade,#75333c);}
.right{direction:rtl}
header{display:flex;position:relative;height:110px;align-items:stretch;justify-content:space-between}
.wing{position:relative;width:464px;color:var(--body);display:flex;align-items:center;gap:17px;padding-inline-start:21px;z-index:1}
.livery{position:absolute;inset:0;z-index:-1}
.right .livery{transform:scaleX(-1)}
.livery{clip-path:path("M31 0H441C462 0 468 10 461 31L442 87Q434 110 411 110H18Q0 110 0 92V31Q0 0 31 0");width:464px;height:110px}
.crest{width:83px;height:76px;object-fit:contain}
.right .crest{height:79px;width:82px}
.title{font-size:35px;letter-spacing:-.6px}
.team{display:flex;flex-direction:column;gap:10px}
.moneyline{display:flex;align-items:center;gap:16px;font-size:21px}
.moneyline>span{display:flex;align-items:center;gap:7px}
.moneyline svg{width:24px;height:24px;fill:currentColor}
.moneyline b{direction:ltr}

.bonus{display:grid;grid-template-columns:repeat(4,10px);height:17px;gap:2px}
.bonus i{background:currentColor;opacity:.26;border-radius:2px}
.bonus i.on{opacity:1}
.bonus i{height:12px}
.bonus{align-items:center}
.bonus i:first-child{border-start-start-radius:7px;border-end-start-radius:7px}
.bonus i:last-child{border-start-end-radius:7px;border-end-end-radius:7px}
.plot{position:absolute;left:50%;transform:translateX(-50%);width:754px;height:110px;top:0}
.plot{--upper:var(--mew-ct-light,#a2bfff);--lower:var(--mew-t-light,#ff998d)}
:host(.reversed) .plot{--upper:var(--mew-t-light,#a2bfff);--lower:var(--mew-ct-light,#ff998d)}
.plot svg{display:block;width:100%;height:100%;overflow:visible}
.plot .node{position:absolute;width:36px;height:36px;display:grid;place-items:center;border-radius:50%;background:var(--shade);transform:translate(-50%,-50%);color:var(--body);box-shadow:0 0 0 2.5px var(--ring)}
.plot .node i{width:19px;height:19px}
.plot .node i[data-type=defuse]{width:20px;height:20px}
.plot .node i[data-type=blast]{width:21px;height:21px}
.round{position:absolute;transform:translateX(-50%);bottom:0;line-height:17px;font-size:15.5px;color:#c9c2d9}
:host(.open) .node{animation:pop .29s cubic-bezier(.24,1.48,.36,1) calc(.245s + var(--i)*.013s) backwards}
@keyframes pop{from{scale:.5;opacity:0}}
.tables{display:flex;gap:12px;position:relative}
.tables:after{content:'';position:absolute;left:calc(50% - 1px);top:12px;bottom:7px;width:2px;border-radius:2px;background:#f3e8ff20}
.side{flex:1 1 0;min-width:0;color:var(--body)}
.row,.labels{display:grid;grid-template-columns:26fr repeat(3,5.3fr) 10.5fr 10fr 11.6fr 26fr;align-items:center;text-align:center}
.labels{height:36px;color:var(--accent);font-size:17px}
.labels span,.row>span,.row>div:not(.who,.load){direction:ltr}
.labels span:first-child{font-size:15px;text-align:start;padding-left:77px}
.right .labels span:first-child{text-align:right;padding:0 77px 0 0}
.row{height:52px;font-size:22px;border-radius:12px;background:linear-gradient(to right,rgba(var(--tint),.183),rgba(var(--tint),.085))}
.right .row{background:linear-gradient(to left,rgba(var(--tint),.183),rgba(var(--tint),.085))}
.row+.row{margin-top:4px}
.row:last-child{border-end-start-radius:29px;border-end-end-radius:24px}
.row:nth-child(2){border-start-start-radius:24px;border-start-end-radius:18px;background:linear-gradient(to right,rgba(var(--tint),.32),rgba(var(--tint),.17))}
.right .row:nth-child(2){background:linear-gradient(to left,rgba(var(--tint),.32),rgba(var(--tint),.17))}
:host(.open) .row{animation:rowIn .38s var(--ease) calc(.14s + var(--i)*.03s) backwards}
@keyframes rowIn{from{transform:translateY(18px);opacity:0}}
.who{display:flex;align-items:center;gap:8px;padding-inline-start:4px;min-width:0}
.avatar{height:56px;width:68px;position:relative;flex:none;overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent)}
.avatar>div{position:absolute;width:46px;height:46px;top:3px;left:11px}
.avatar img{position:absolute}
.avatar>div.face{overflow:hidden;border-radius:15px;transform:none;top:5px}
.avatar>div.face img{object-fit:cover;object-position:center}
.avatar>div{transform:scale(.84);transform-origin:50% 16%}

.row{overflow:hidden;grid-template-rows:52px}
.name{direction:ltr;display:block;white-space:nowrap;font-size:23px;letter-spacing:.05px}
.k{color:var(--accent);font-size:25px}
.row .assist{color:var(--secondary)}
.adr{position:relative;padding-bottom:5px;display:flex;justify-content:center;font-size:21px}
.adr:before,.adr:after{position:absolute;content:'';left:calc(50% - 29px);bottom:-3px;width:58px;height:4px;border-radius:4px;background:rgba(var(--tint),.23)}
.adr:after{width:calc(58px * var(--damage));transform-origin:left;background:var(--accent)}
:host(.open) .adr:after{animation:fill .57s var(--ease) .21s backwards}
@keyframes fill{from{transform:scaleX(0)}}
.entry,.entryLabel{display:flex;align-items:center;justify-content:center;gap:0}
.entry b{width:26px;font-size:20px}
.entry i,.entryLabel i{width:2px;background:var(--secondary);opacity:.44;border-radius:2px;height:14px;transform:rotate(16deg)}
.entryLabel{gap:6px}
.entryLabel i{height:11px}
.cash{font-size:20px;color:var(--body)}
.load{display:flex;align-items:center;justify-content:center;gap:9px;color:var(--body)}
.kit{display:flex;align-items:center;gap:4px}
i.icon{display:inline-block;background:currentColor;mask:var(--src) center/contain no-repeat;flex-shrink:0;width:18px;height:19px}
.kit i:nth-child(5),.kit i:nth-child(6){color:var(--accent)}
i.primary{width:66px;height:23px}
.right .primary{transform:scaleX(-1)}
.load i[data-type="awp"]{width:71px;margin-inline:-2.5px}
i.empty{opacity:0}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

:host(.reversed) .board{background:linear-gradient(256deg,var(--board-ct,#101d38f5) 0%,var(--board-ct-in,#141b32f5) 34%,#211c2ef7 50%,var(--board-t-in,#321d2af5) 66%,var(--board-t,#381c27f5))}
.wing{flex:none}
.team{flex:none;max-width:248px}
.title,.name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.1}
.title{direction:ltr;max-width:244px;line-height:36px}
.right .title{text-align:right}
.name{min-width:0;max-width:100%}
.fallback{display:grid;place-items:center;font-size:34px}
.avatar b{display:grid;place-items:center;height:100%;color:var(--accent);font-size:24px}
.dead .avatar{opacity:.65;filter:grayscale(1)}
.blank>*{visibility:hidden}
.blank{opacity:.42}
.adr:after{transition:width .25s var(--ease)}
:host-context(body.hud-light) .board{
 --start:var(--day-blue);--end:var(--day-coral);
 background:linear-gradient(106deg,var(--start),#f9f8ff 50%,var(--end));
 box-shadow:none
}
:host-context(body.hud-light):host(.reversed) .board{--start:var(--day-coral);--end:var(--day-blue)}
:host-context(body.hud-light) .ct{--body:var(--day-ct-ink);--seed:var(--day-ct);--sheet:var(--day-blue)}
:host-context(body.hud-light) .t{--body:var(--day-t-ink);--seed:var(--day-t);--sheet:var(--day-coral)}
:host-context(body.hud-light) :is(.ct,.t){
 --accent:color-mix(in oklab,var(--seed) 35%,var(--body));--secondary:color-mix(in oklab,var(--body) 85%,#73758a);
 --shade:color-mix(in oklab,var(--sheet) 56%,#fff);--midtone:var(--sheet);--medium:color-mix(in oklab,var(--seed) 50%,var(--sheet));--pale:var(--seed)
}
:host-context(body.hud-light) .side .row{background:#ffffff87}
:host-context(body.hud-light) .side .row:nth-child(2){background:#fffc}
:host-context(body.hud-light) .tables:after{background:#2c2c441e}
:host-context(body.hud-light) .round{color:#515064}
:host-context(body.hud-light) .plot{--upper:var(--day-ct);--lower:var(--day-t)}
:host-context(body.hud-light):host(.reversed) .plot{--lower:var(--day-ct);--upper:var(--day-t)}
:host-context(body.hud-light) .plot .node{box-shadow:0 0 0 2px var(--accent);background:var(--sheet)}
:host-context(body.hud-light) .plot path[stroke-dasharray]{stroke:#544973}
:host-context(body.hud-light) .crest{filter:drop-shadow(0 1px 1px #1c1c3744)}
`;
const markers={"time": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMTIgMWExMSAxMSAwIDEgMCAwIDIyYTExIDExIDAgMSAwIDAtMjIgTTEwLjYgNS42YTEuNCAxLjQgMCAwIDEgMi44IDB2NS43bDQuMiAyLjZhMS40IDEuNCAwIDAgMS0xLjUgMi40bC00Ljg1LTNhMS40IDEuNCAwIDAgMS0uNjUtMS4yWiIvPjwvc3ZnPg==", "blast": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMTIgMEwxNC44IDYuMSAyMS43IDIuNyAxOS4xIDEwIDI0IDEyLjYgMTguMSAxNS40IDIwLjIgMjIuNiAxMyAxOS4zIDguMSAyNCA3LjMgMTcuOSAuMyAxOC45IDQuNiAxMi43IDAgNi4yIDguNCA4WiBNMTIgOC42TDE0IDExIDE3LjMgMTEuOSAxNC40IDE0IDEzLjcgMTcuNCAxMS42IDE0LjggOCAxNC4xIDEwLjYgMTIuMVoiLz48L3N2Zz4="};
const headerMarkup=`<svg class="livery" viewBox="0 0 464 110" aria-hidden="true"><g><path fill="var(--shade)" d="M0 0H536V110H0Z"/>
 <path fill="var(--midtone)" d="M342 110C404 91 362 35 427 -12L490 -17V110Z"/>
 <path fill="var(--medium)" d="M353 115C428 71 379 32 473 -15L492 -8V116Z"/>
 <path fill="var(--pale)" d="M374 115C449 68 391 50 478 5L477 115Z"/></g></svg>
 <img class="crest" alt="" hidden><span class="crest fallback"></span><div class="team"><div class="title"></div>
 <div class="moneyline"><span title="当前装备总值"><svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M8 3Q6 3 6 5V7H4Q1 7 1 10V18Q1 21 4 21H20Q23 21 23 18V10Q23 7 20 7H18V5Q18 3 16 3ZM9 6H15V7H9ZM3 12V14H10V15Q10 16 12 16T14 15V14H21V12H14Q14 11 12 11T10 12Z"/></svg><b></b></span>
 <span title="连败补偿"><span class="bonus"><i></i><i></i><i></i><i></i></span><b></b></span></div></div>`;
const asNum=(v,d=0)=>v!=null && Number.isFinite(+v)?+v:d;
const cap=(v,m)=>Math.min(Math.max(v,0),m);
const money=n=>'$'+Math.max(0,Math.round(n)).toLocaleString('en-US');
const sideOf=v=>String(v||'').toUpperCase();
const rank=(a,b)=>asNum(b.kills)-asNum(a.kills)||asNum(a.deaths)-asNum(b.deaths)||asNum(a.observerSlot,99)-asNum(b.observerSlot,99);
const pick=(el,q)=>el.querySelector(q);
const setText=(el,value)=>{value=String(value);if(el.textContent!==value)el.textContent=value};
const sideAt=(n)=>n<12?0:n<24?1:(1+Math.floor((n-24+3)/6))%2;
const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el};
  function photoUrl(record) {
    if (!record || !record.photo) return '';
    var base = location.protocol === 'file:' ? 'http://localhost:3000' : location.origin;
    return base + '/player-photos/' + encodeURIComponent(record.photo);
  }

  function teamLogoUrl(team) {
    var logo = team && team.logo ? String(team.logo) : '';
    if (!logo) return '';
    if (/^(https?:|data:|\/)/.test(logo)) return logo;
    var base = location.protocol === 'file:' ? 'http://localhost:3000' : location.origin;
    return base + '/team-logos/' + encodeURIComponent(logo);
  }

  function toSteamID64(value) {
    var source = String(value || '').trim();
    if (/^\d{17}$/.test(source)) return source;
    var match = source.match(/^\[U:(\d+):(\d+)\]$/i);
    if (match) return String(BigInt('76561197960265728') + BigInt(match[2]));
    match = source.match(/^STEAM_(\d+):(\d+):(\d+)$/i);
    if (match) return String(BigInt('76561197960265728') + BigInt(match[3]) * BigInt(2) + BigInt(match[2]));
    return source;
  }


// Use current team colours for every result, even after a swap.
// OT packets may contain segment-relative history normalised by gsi-parser.
function matchRounds(state,left){
 const teams=state.teams||{}, scores=['CT','T'].map(s=>asNum(teams[s]?.score));
 const total=scores[0]+scores[1];
 const inOT=total>24 && Math.min(...scores)>=12;
 const start=inOT?24+6*Math.floor((total-25)/6):0;
 const raw=state.map?.roundWins||[], recent=state.roundHistory||[];
 const history=new Map();
 for(const list of [recent,raw]){
  if(!Array.isArray(list))continue;
  list.forEach((v,i)=>{
   let num=asNum(v?.round,start+i+1);
   if(inOT && num<=6 && list.length<=6)num+=start;
   const winner=sideOf(v?.winner);
   if(num<=start || num>total || !['CT','T'].includes(winner))return;
   history.set(num,{...v,winner});
  });
 }
 const records=[...history.entries()].sort(([a],[b])=>a-b);
 const now=Math.max(0,total-(state.round?.phase==='over'?1:0));
 let parity=sideAt(now);
 if(records.length===total-start && scores[0]!==scores[1]){
  const ct=records.filter(([n,v])=>((v.winner==='T'?1:0)^sideAt(n-1))===0).length+start/2;
  if(ct===scores[0])parity=0;
  if(ct===scores[1])parity=1;
 }
 const rows=records.map(([n,v])=>{
  const winner=((v.winner==='T'?1:0)^sideAt(n-1)^parity)?'T':'CT';
  const mode=/defus/i.test(v.reason)?'defuse':/time/i.test(v.reason)?'time':/explod|bomb/i.test(v.reason)?'blast':'kill';
  return {n,winner,mode};
 });
 let gap=left==='CT'?scores[0]-scores[1]:scores[1]-scores[0];
 // Anchor a partial timeline to the actual score. Do not invent missing wins.
 for(let j=rows.length-1;j>=0;j--){
  const row=rows[j];row.gap=gap;gap+=row.winner===left?-1:1;
 }
 const half=total<12?0:total<24?12:24+Math.floor((total-24)/3)*3;
 const losses={CT:0,T:0};
 for(const side of ['CT','T']){
  for(const r of rows)if(r.n>half)losses[side]=cap(losses[side]+(r.winner===side?-1:1),4);
  losses[side]=cap(asNum(teams[side]?.lossStreak,losses[side]),4);
 }
 return {rows,losses,total,start};
}

function drawPlot(el,info){
 const {rows,total,start}=info;
 const key=JSON.stringify([rows,total,start]);
 if(el.dataset.key===key)return;
 el.dataset.key=key;
 if(!rows.length){
  el.innerHTML='<svg viewBox="0 0 754 110"><path d="M28 55H726" stroke="#dacde9" stroke-opacity=".26" stroke-width="3" stroke-dasharray="4 13" stroke-linecap="round"/></svg>';
  return;
 }
 const w=754, count=rows.length, step=Math.min(76,680/Math.max(1,count-1));
 const size=Math.min(36,step-5);
 const scale=Math.min(10.4,31/Math.max(1,...rows.map(r=>Math.abs(r.gap))));
 const y0=48;
 const first=(w-(count-1)*step)/2;
 let x=first-step*.64,y=y0,curve='M'+x+' '+y;
 const nodes=[],stops=[];
 rows.forEach(({n,winner,mode,gap},j)=>{
  const px=first+step*j,py=y0-gap*scale,mid=(px+x)/2;
  if(j===0 && n!==start+1 || j && n!==rows[j-1].n+1)curve+=' M'+px+' '+py;
  else curve+=' C'+mid+' '+y+' '+mid+' '+py+' '+px+' '+py;
  x=px;y=py;
  const tone=winner==='CT'?'var(--mew-ct-soft,#a9cbff)':'var(--mew-t-soft,#ffb6ac)';
  stops.push('<stop offset="'+((j+.64)/(count-.36))+'" stop-color="'+tone+'"/>');
  const src=markers[mode]||mewIcons.url(mode==='defuse'?'defuser':'death');
  nodes.push('<div class="node '+winner.toLowerCase()+'" style="left:'+x+'px;top:'+y+'px;--i:'+j+';--ring:#201e30;width:'+size+'px;height:'+size+'px"><i class="icon" data-type="'+mode+'" style="--src:url('+src+');transform:scale('+size/36+')"></i></div><span class="round" style="left:'+x+'px">'+n+'</span>');
 });
 const full=count===total-start;
 const area=full?'<path d="'+curve+'V'+y0+'Z" fill="url(#area)"/>':'';
 el.innerHTML='<svg viewBox="0 0 754 110"><defs><linearGradient id="ribbon">'+stops.join('')+'</linearGradient>'+
  '<linearGradient id="area" gradientUnits="userSpaceOnUse" x1="0" y1="16" x2="0" y2="80"><stop stop-color="var(--upper,#a2bfff)" stop-opacity=".36"/><stop offset=".5" stop-color="#988cac" stop-opacity=".04"/><stop offset="1" stop-color="var(--lower,#ff998d)" stop-opacity=".38"/></linearGradient></defs>'+
  '<path d="M8 48H746" stroke="#e0ddff" stroke-opacity=".33" stroke-width="2" stroke-dasharray="4 7" stroke-linecap="round"/>'+area+
  '<path d="'+curve+'" fill="none" stroke="url(#ribbon)" stroke-width="6" stroke-linecap="round"/></svg>'+nodes.join('');
}

function setPhoto(img,src,fallback){
 if(img.dataset.key===src)return;
 img.dataset.key=src;
 img.hidden=true;
 fallback.hidden=false;
 img.onload=()=>{if(img.dataset.key===src && img.naturalWidth){img.hidden=false;fallback.hidden=true}};
 img.onerror=()=>{img.hidden=true;fallback.hidden=false};
 if(src)img.src=src;else img.removeAttribute('src');
}
function setIcon(el,name){
 name=mewIcons.key(name);
 if(el.dataset.type===name)return;
 el.dataset.type=name;
 if(name)el.style.setProperty('--src','url("'+mewIcons.url(name)+'")');
 else el.style.removeProperty('--src');
 el.classList.toggle('empty',!name);
}
function equipment(player){
 const list=[];
 if(player.isAlive===false || player.hp===0)return Array(7).fill('');
 for(const v of player.grenades||[]){
  if(!v)continue;
  for(let i=0;i<asNum(v.count,1)&&list.length<4;i++)list.push(v.type||v.name);
 }
 while(list.length<4)list.push('');
 return [player.weapons?.primary||player.weapons?.secondary||'',...list,
  player.armor>0?(player.hasHelmet?'armor_helmet':'armor'):'',
  player.hasDefuser?'defuser':player.hasC4?'c4':''];
}

function createRow(side,j){
 const el=make('div','row');
 el.style.setProperty('--i',j);
 const fields=['k','d','assist'];if(side)fields.reverse();
 el.innerHTML='<div class="who"><div class="avatar"><div><img alt="" hidden></div><b></b></div><span class="name"></span></div>'+
 fields.map(v=>'<span class="'+v+'"></span>').join('')+
 '<span class="adr"></span><span class="entry"><b></b><i></i><b></b></span><span class="cash"></span>'+
 '<div class="load"><i class="icon primary"></i><div class="kit">'+('<i class="icon"></i>'.repeat(6))+'</div></div>';
 return {el,name:pick(el,'.name'),img:pick(el,'img'),missing:pick(el,'.avatar b'),adr:pick(el,'.adr'),
  cash:pick(el,'.cash'),nums:['.k','.d','.assist','.entry b:first-child','.entry b:last-child'].map(q=>pick(el,q)),items:[...el.querySelectorAll('.icon')]};
}

function createTeam(root,index){
 const wing=make('div','wing'),table=make('section','side');
 wing.innerHTML=headerMarkup;
 table.innerHTML='<div class="labels"><span></span><span>'+(index?'A':'K')+'</span><span>D</span><span>'+(index?'K':'A')+'</span><span>ADR</span><span class="entryLabel">FK<i></i>FD</span><span>CASH</span><span></span></div>';
 const rows=Array.from({length:5},(_,j)=>createRow(index,j));
 for(const row of rows)table.append(row.el);
 pick(root,'header').append(wing);
 pick(root,'.tables').append(table);
 return {wing,table,rows,title:pick(wing,'.title'),logo:pick(wing,'img'),missing:pick(wing,'.fallback'),
  gear:pick(wing,'b'),bonus:pick(wing,'.moneyline span:last-child b'),bars:[...wing.querySelectorAll('.bonus i')]};
}

class Board {
 constructor(){
  this.state={};this.context={playerRecords:[],teams:[],match:{}};
  this.recordsBySteam=new Map();this.recordsByName=new Map();
  this.stats=new Map();this.isOpen=false;this.sessionKey=null;this.round=-1;this.score=0;
  this.root=make('section','mew-stats');this.root.id='md3StatsBoard';
  this.root.setAttribute('aria-hidden','true');
  const shadow=this.root.attachShadow({mode:'open'});
  shadow.innerHTML='<style>'+style+'</style><div class="board"><header><div class="plot"></div></header><div class="tables"></div></div>';
  this.plot=pick(shadow,'.plot');this.teams=[createTeam(shadow,0),createTeam(shadow,1)];
  document.body.append(this.root);
 }
 setContext(ctx){
  this.context=ctx;
  if(this.records && this.records===ctx.playerRecords)return;
  this.records=ctx.playerRecords;
  this.recordsBySteam.clear();this.recordsByName.clear();
  for(const record of ctx.playerRecords||[]){
   if(record.steamId)this.recordsBySteam.set(toSteamID64(record.steamId),record);
   if(!record.steamId && record.demoName)this.recordsByName.set(String(record.demoName).toLowerCase(),record);
  }
 }
 findRecord(p){
  return this.recordsBySteam.get(toSteamID64(p.steamid))||this.recordsByName.get(String(p.name||'').toLowerCase());
 }
 // Always sample, even while closed. Ignore reset packets and ambiguous multi-kill deltas.
 track(){
  const {players=[],teams,map,round}=this.state,m=this.context.match||{};
  const session=[m.id,m.currentMapIndex,map?.name,map?.phase==='warmup'].join('|');
  const total=asNum(teams?.CT?.score)+asNum(teams?.T?.score);
  const current=asNum(map?.currentRound,total);
  // A round-end packet can already carry the next index but the old damage.
  const num=round?.phase==='over' && current===total && total>0 ? total-1 : current;
  if(this.sessionKey!==session || total<this.score || num<this.round){
   this.stats.clear();this.round=null;this.sessionKey=session;
  }
  this.score=total;
  if(!players.length)return;
  const fresh=num!==this.round;
  if(fresh){
   this.opening=players.some(p=>p?.roundKills>0);
   this.round=num;
   this.candidates={killers:[],victims:[]};
  }
  let killers=[],victims=[];
  for(const p of players){
   if(!p?.steamid || !['CT','T'].includes(sideOf(p.team)))continue;
   const id=String(p.steamid),k=asNum(p.kills),d=asNum(p.deaths);
   let s=this.stats.get(id);
   if(!s){s={k,d,fk:0,fd:0,damage:0,roundDamage:0,n:0,round:-1};this.stats.set(id,s)}
   if(s.round!==num){
    s.damage+=s.roundDamage;s.roundDamage=0;s.round=num;s.n++;s.k=k;s.d=d;
   }
   s.roundDamage=Math.max(s.roundDamage,asNum(p.roundTotalDamage));
   if(!this.opening){
    if(k>s.k)killers.push({s,p,count:k-s.k});
    if(d>s.d)victims.push({s,p,count:d-s.d});
   }
   s.k=Math.max(k,s.k);s.d=Math.max(d,s.d);
  }
  if(!this.opening && (killers.length||victims.length)){
   // Player snapshots can arrive on different ticks. Pair only a single opposing trade.
   const pending=this.candidates;
   pending.killers.push(...killers);pending.victims.push(...victims);
   if(!pending.killers.length || !pending.victims.length)return;
   killers=pending.killers;victims=pending.victims;
   this.opening=true;
   if(killers.length===1 && victims.length===1 && killers[0].count===1 && victims[0].count===1 && killers[0].p.team!==victims[0].p.team){
    killers[0].s.fk++;victims[0].s.fd++;
   }
  }
 }
 update(state,ctx){
  this.state=state||{};
  if(ctx)this.context=ctx;
  this.track();
  if(this.isOpen)this.render();
 }
 fillRow(r,p){
  r.el.classList.toggle('blank',!p);
  if(!p)return;
  const profile=this.findRecord(p),name=String(profile?.displayName||p.name||'—');
  const id=String(p.steamid),s=this.stats.get(id);
  const enhanced=this.context.dataMode==='vscript'?this.state.enhanced:null,extra=enhanced?.playerStats?.[id];
  const adr=extra?.damage!=null&&enhanced.rounds>0?extra.damage/enhanced.rounds:s?(s.damage+s.roundDamage)/s.n:null;
  const nums=[p.kills,p.deaths,p.assists,extra?.firstKills??s?.fk,extra?.firstDeaths??s?.fd];
  const url=photoUrl(profile),photo=url?url+'?v='+asNum(this.context.photoRevision):'';
  const face=profile?.waveAvatar===true||profile?.verticalAvatar===true;
  const crop=face
    ? [asNum(profile.radarFaceOffX),asNum(profile.radarFaceOffY),asNum(profile.radarFaceIW,20)||20,asNum(profile.radarFaceIH,20)||20]
    : [asNum(profile?.radarOffX,-17),asNum(profile?.radarOffY),asNum(profile?.radarIW,52)||52,asNum(profile?.radarIH,52)||52];
  const load=equipment(p),stamp=JSON.stringify([id,name,photo,face,crop,nums,adr,p.money,load,p.isAlive,p.observerSlot]);
  if(stamp===r.stamp)return;r.stamp=stamp;
  fitHudName(r.name,name,23,130,12);
  setText(r.missing,p.observerSlot!=null&&p.observerSlot<11?String(p.observerSlot%10):'–');
  setPhoto(r.img,photo,r.missing);
  r.img.parentElement.classList.toggle('face',face);
  ['left','top','width','height'].forEach((k,i)=>r.img.style[k]=crop[i]*5+'%');
  nums.forEach((v,i)=>setText(r.nums[i],v??'–'));
  setText(r.adr,adr==null?'–':adr.toFixed(1));
  r.adr.style.setProperty('--damage',cap(adr/125,1));
  setText(r.cash,p.money==null?'–':money(p.money));
  r.items.forEach((el,i)=>setIcon(el,load[i]));
  r.el.classList.toggle('dead',p.isAlive===false);
 }
 render(){
  this.setContext(this.context);
  const layout=this.context.teamLayout||{},left=layout.leftSide==='T'?'T':'CT';
  const info=matchRounds(this.state,left);
  this.root.classList.toggle('reversed',left==='T');
  drawPlot(this.plot,info);
  for(const [index,ui] of this.teams.entries()){
   const side=index?(left==='T'?'CT':'T'):left;
   const team=layout[index?'right':'left']||this.context.sideTeams?.[side];
   const players=(this.state.players||[]).filter(p=>sideOf(p?.team)===side).sort(rank).slice(0,5);
   const name=String(team?.name||this.state.teams?.[side]?.name||side);
   const tier=info.losses[side];
   const gear=players.reduce((sum,p)=>sum+asNum(p.equipmentValue),0);
   const tone=side.toLowerCase()+(index?' right':'');
   if(ui.wing.dataset.side!==side){
    ui.wing.className='wing '+tone;ui.table.className='side '+tone;ui.wing.dataset.side=side;
   }
   fitHudName(ui.title,name,35,244,15);
   setText(ui.missing,side);setPhoto(ui.logo,teamLogoUrl(team),ui.missing);
   setText(ui.gear,players.length?money(gear):'–');
   setText(ui.bonus,money(1400+tier*500));
   ui.bars.forEach((bar,j)=>bar.classList.toggle('on',j<tier));
   ui.rows.forEach((r,j)=>this.fillRow(r,players[j]));
  }
 }
 toggle(force){
  const open=typeof force==='boolean'?force:!this.isOpen;
  if(open===this.isOpen)return open;
  clearTimeout(this.restore);
  if(open)this.render();
  this.isOpen=open;
  this.root.setAttribute('aria-hidden',String(!open));
  this.root.classList.toggle('open',open);
  if(open)document.body.classList.add('stats-hud-away');
  else this.restore=setTimeout(()=>document.body.classList.remove('stats-hud-away'),210);
  window.dispatchEvent(new CustomEvent('uma:stats-board-toggle',{detail:{open}}));
  document.getElementById('verticalSideCards')?.contentWindow?.postMessage({type:'mew-stats-board-toggle',open},'*');
  return open;
 }
}
const board=new Board();
window.md3StatsBoard=board;
window.toggleStatsBoard=force=>board.toggle(force);
})();
