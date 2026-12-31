// Mew HUD | match scoreboard. Keep display slots independent from CT/T.
(()=>{
'use strict';
// World-space plant centres in A,B order. Derived from the radar site
// stencils before cropping/zoom; Vertigo uses the two upper deck locations.
const plantCenters = {
 de_dust2:    [[1159,2409],[-1554,2650]],
 de_mirage:   [[-489,-2207],[-2086,235]],
 de_inferno:  [[2112,479],[358,2772]],
 de_ancient:  [[-1439,855],[760,82]],
 de_anubis:   [[1354,2116],[-1205,672]],
 de_train:    [[423,-110],[-10,-1338]],
 de_overpass: [[-2326,736],[-1106,45]],
 de_vertigo:  [[-600,-675],[-2134,550]],
 de_cache:    [[-306,1845],[-93,-1289]]
};
function siteFromRadar(name,p){
 const map=String(name||'').trim().split(/[\\/]/).pop().replace(/\.(vpk|bsp)$/i,'').toLowerCase();
 if(!p)return null;
 // Nuke's plants overlap in plan view. Use the same deck split as the radar.
 if(map==='de_nuke'){
  if(!Number.isFinite(p.z)||p.z===0)return null;
  return p.z < -482?'B':'A';
 }
 if(!Object.hasOwn(plantCenters,map)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||(!p.x&&!p.y))return null;
 const [a,b]=plantCenters[map];
 const distance=([x,y])=>Math.hypot(p.x-x,p.y-y);
 const da=distance(a),db=distance(b);
 if(Math.min(da,db)>800||da===db)return null;
 return da<db?'A':'B';
}
function resolvePlantSite(state,phase,previous){
 const b=state.bomb||{};
 const named=String(b.site??'').trim().toUpperCase().match(/^(?:BOMBSITE[_ -]?)?([AB])$/);
 if(named)return named[1];
 const name=state.map?.name;
 if(phase==='planting'){
  const planter=state.players?.find(p=>p.team==='T'&&p.isAlive!==false&&p.hp!==0&&
   (b.carrier!=null?String(p.steamid)===String(b.carrier):p.isPlanting===true));
  return siteFromRadar(name,planter?.position)||siteFromRadar(name,b.position)||previous;
 }
 return siteFromRadar(name,b.position)||previous;
}
if(typeof document==='undefined'&&typeof module==='object'){module.exports={resolvePlantSite};return}
const host=document.getElementById('topScoreboard');
if(!host||new URLSearchParams(location.search).get('board')==='legacy')return;
const canvas=document.createElement('canvas');
canvas.width=1080;canvas.height=414;canvas.id='mewMatchBoard';
canvas.style.cssText='position:absolute;top:-28px;left:-31px;width:564px;height:216.2px;transform-origin:49.815% 12.802%;pointer-events:none';
const topLayer=canvas.getContext('2d');
const sheet=document.createElement('style');
sheet.textContent='#topScoreboard.mew-live>:not(#mewMatchBoard){display:none!important}#topScoreboard.mew-live{background:transparent!important;overflow:visible!important}#topScoreboard.mew-live::after,#topScoreboard.mew-live::before{display:none!important}';
document.head.append(sheet);host.append(canvas);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),pad=v=>String(v).padStart(2,'0');
const sprites={},logos=['',''],sides=['CT','T'],isT=i=>sides[i]==='T';
const data={left:0,right:0,time:0,round:1,nameL:'CT',nameR:'T',clubL:'slot0',clubR:'slot1',logos:true,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,blue:0,red:0,series:1,tacL:3,tacR:3,moneyL:0,moneyR:0,lossL:0,lossR:0};
let namesOverride=null,namesRound=null;
let dirty=true,ready=false,manual=0,link=null,scene={id:0,side:0,site:'?',age:0,elapsed:0,running:true};
let timeline=[],reasons=[],roundText='ROUND 1',timerEnabled=true;
const paired=(a,b)=>a!==b&&((a===4||a===5)&&(b===4||b===5)||(a===8||a===9)&&(b===8||b===9));
const bombLeft=z=>clamp(z.id===5?z.startAt-z.elapsed:40-z.elapsed,0,40);
const baseURL=new URL('./',document.currentScript.src);
function sprite(key,src){
 const im=new Image();
 sprites[key]=im;
 im.onload=()=>{dirty=true};im.onerror=()=>{if(sprites[key]===im)delete sprites[key];dirty=true};im.src=src;
}
function setLogo(i,url){
 if(logos[i]===url)return;
 logos[i]=url;
 if(url)sprite('slot'+i,url);else delete sprites['slot'+i];
}
sprite('gear',new URL('../assets/mew-match/gear.png',baseURL));
for (const [key,name] of Object.entries({charge:'c4',pliers:'defuser',kill:'death'})) {
 if (window.mewIcons) sprite(key,window.mewIcons.url(name));
 else if(key!=='kill') sprite(key,new URL('../assets/mew-match/'+key+'.png',baseURL));
}
let hanRequested=false;
window.addEventListener?.('mew-type-change',()=>{dirty=true});
const font=new FontFace('MewFredoka','url('+JSON.stringify(new URL('../assets/mew-match/fredoka.woff2',baseURL).href)+')',{weight:'700'});
document.fonts.add(font);font.load().then(()=>dirty=true).catch(()=>console.warn('Mew HUD font unavailable'));


// Use actual shaped glyph widths. Size changes uniformly on both axes.
function fitName(name,x,y,limit,width,color,align='center'){
 if(width<2)return;
 C.save();
 C.textAlign=align;C.textBaseline='middle';C.fillStyle=color;
 const family='px MewFredoka,MewHan,"Microsoft YaHei",sans-serif';
 C.font='700 100'+family;
 const natural=C.measureText(name).width;
 const size=Math.min(limit,100*width/Math.max(natural,1));
 C.font='700 '+size+family;
 if(!window.MewType?.draw(C,'team',name,x,y-limit*.35,width))C.fillText(name,x,y-limit*.35,width);
 C.restore()
}

function box(c,x,y,w,h,r,fill){
 c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill()
}
function gradient(c,x1,y1,x2,y2,...stops){
 let g=c.createLinearGradient(x1,y1,x2,y2);stops.forEach(([p,col])=>g.addColorStop(p,col));return g
}
function word(c,value,x,y,sz,max,color='#e4e7ff',align='center',soft=.58,role='board'){
 c.save();c.font='700 '+sz+'px MewFredoka,MewHan,"Microsoft YaHei",sans-serif';c.textAlign=align;c.textBaseline='alphabetic';c.textRendering='geometricPrecision';
 c.fillStyle=color;c.filter='blur('+soft+'px)';if(!window.MewType?.draw(c,role,value,x,y,max))c.fillText(String(value),x,y,max);c.restore()
}
// The two side tiles and two score tiles share the same edges throughout a transition.
// The centre takes the remaining width, so its seams stay attached at every scale.
const C=topLayer, mix=(a,b,t)=>a+(b-a)*t,unit=v=>clamp(v,0,1);
const smooth=v=>{v=unit(v);return v*v*(3-2*v)};
const fade=(from,to,v)=>smooth((v-from)/(to-from));
const original=[
 {ink:'#9abfff',deep:'#152c59',sideBase:'#1c2b3d',score:'#1f5abb',on:'#d9e6ff',dark:'#112d58',label:'#315687',soft:'#b4ceff',light:'#a9caff',rim:'#5978a6'},
 {ink:'#ffb2a6',deep:'#592937',sideBase:'#45312f',score:'#a85752',on:'#ffe2dc',dark:'#571f25',label:'#8b4140',soft:'#ffbcb0',light:'#ffb0a4',rim:'#a46968'}
];
const styles=[
 [185,185,185,185,187,0],
 [273,124,124,273,164,0],
 [154,119,119,154,174,0],
 [130,136,136,130,138,0],
 [137,131,131,137,170,0],
 [137,131,131,137,170,0],
 [557.9,158,133,134,172,0],
 [578.9,141,141,122,190,0],
 [142,116,116,142,126,182],
 [142,116,116,142,126,204]
];
function area(a,fn){
 if(a<.003)return;
 C.save();C.globalAlpha*=unit(a);fn();C.restore()
}
function crop(x,y,w,h,r,fn){
 C.save();C.beginPath();C.roundRect(x,y,w,h,r);C.clip();fn();C.restore()
}
function tile(x,y,w,h,r,color){box(C,x,y,w,h,r,color)}
function ramp(x,y,w,colors){
 return gradient(C,x,y,x+w,y,...colors.map((v,i)=>[i/(colors.length-1),v]))
}
function txt(v,x,y,sz,w,col='#e6e5fc',align='center',role='board'){
 C.save();C.font='700 '+sz+'px MewFredoka,MewHan,"Microsoft YaHei",sans-serif';
 C.textAlign=align;C.textBaseline='alphabetic';C.textRendering='geometricPrecision';
 C.fillStyle=col;
 const text=String(v),tw=C.measureText(text).width;
 if(tw>w*1.18)C.font='700 '+Math.max(13,sz*w*1.18/tw)+'px MewFredoka,MewHan,"Microsoft YaHei",sans-serif';
 if(!window.MewType?.draw(C,role,text,x,y,w))C.fillText(text,x,y,w);C.restore()
}
const swatches=new Map();
function paintIcon(img,tone){
 const id=img.src.slice(-90)+tone;
 if(swatches.has(id))return swatches.get(id);
 let dst=document.createElement('canvas');const res=Math.max(1,160/Math.max(img.naturalWidth,img.naturalHeight));
 dst.width=Math.round(img.naturalWidth*res);dst.height=Math.round(img.naturalHeight*res);
 const brush=dst.getContext('2d');brush.drawImage(img,0,0,dst.width,dst.height);
 brush.globalCompositeOperation='source-in';brush.fillStyle=tone;brush.fillRect(0,0,dst.width,dst.height);
 if(swatches.size>=72)swatches.delete(swatches.keys().next().value);swatches.set(id,dst);return dst
}
function icon(key,x,y,sz,opacity=1,angle=0,tone='#e3e2fa'){
 const asset=sprites[key];
 if(!asset?.naturalWidth){
  if(key.startsWith('slot')&&opacity>.4)txt(sides[Number(key[4])],x,y+sz*.18,sz*.56,sz,tone);
  return
 }
 const img=key.startsWith('slot')?asset:paintIcon(asset,tone);
 let scale=sz/Math.max(img.width,img.height);
 area(opacity,()=>{C.translate(x,y);C.rotate(angle);C.scale(scale,scale);C.drawImage(img,-img.width*(0.5),-img.height/2)})
}
function teamName(i){return (i?data.nameR:data.nameL).trim()||club(i).toUpperCase()}
function club(i){return i?data.clubR:data.clubL}
function formatTime(t){return pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))}


function reserves(cx,y,i,n,requesting,a,elapsed){
 const palette=theme[i],pitch=36,active=requesting&&n<3&&elapsed<tacMax;
 const breathing=data.reduce?.52:.49+.46*Math.cos(scene.age*2*Math.PI/1.64);
 const pulse=breathing*(1-fade(tacMax-.55,tacMax,elapsed));
 for(let k=0;k<3;k++){
  const x=cx+(k-1)*pitch,using=active&&k===n;
  area(fade(.03*k,.78+.09*k,a),()=>{
   C.translate(x,y+12*(1-a));C.rotate(-.24);
   if(k<n){tile(-14,-11.5,28,23,7,palette.light);return}
   const hot=teamColors?theme[i].paper:isT(i)?'#ffdcc9':'#deedff';
   C.lineWidth=using?2.8:3.4;C.strokeStyle=using?palette.light:palette.rim;
   C.beginPath();C.roundRect(-12.5,-10,25,20,6);C.stroke();
   if(using){
    area(pulse,()=>tile(-13,-10.5,26,21,6,hot));
    area(.18+.64*pulse,()=>{
     C.lineWidth=1.7;C.strokeStyle=hot;
     C.beginPath();C.roundRect(-16,-13.5,32,27,8);C.stroke()
    })
   }
  })
 }
}

function ring(cx,cy,r,f,size,bg,fg,start=-Math.PI/2){
 const circle=(fraction,color)=>{
  if(fraction<.001)return;
  C.beginPath();C.arc(cx,cy,r,start,start+Math.PI*2*unit(fraction));
  C.lineCap='round';C.lineWidth=size;C.strokeStyle=color;C.stroke()
 };
 circle(1,bg);circle(f,fg)
}
function tactical(x,w,h,s,side,z){
 const y=62+h/2, c=theme[side],rem=Math.max(0,tacMax-z.elapsed);
 const inset=h*.5+5,rx=side?x+inset:x+w-inset,tx=x+w*.5+(side?1:-1)*inset*.79;
 const textWidth=w-inset*2-22,r=h*.403;

 // A single time dial sits opposite the requesting team.
 if(data.logos)icon(club(side),tx+(side?1:-1)*110,y+12,235,.07,-.21,c.dark);
 const f=fade(.24,.9,s);
 area(f,()=>{
  C.translate(rx,y);C.scale(.83+.17*f,.83+.17*f);
  tile(-r,-r,2*r,2*r,r,c.dark);
  ring(0,0,r-9,rem/tacMax,7,c.rim,rem<=5?'#ffc27e':c.light);
  txt(pad(Math.ceil(rem)),0,20,60,92,rem<=5?'#ffd59a':c.on,'center','timer')
 });
 txt('TIMEOUT',tx,y-16,33,textWidth,c.label);
 fitName(teamName(side),tx,y+42,56,textWidth,teamColors?c.paper:c.dark)
}


function technical(x,w,h,z){
 const cy=62+h/2,amber='#ffcf82';

 icon('gear',x+70,cy-3,73,.92,data.reduce?0:z.elapsed*.36,'#ffdfaa');
 txt('TECH PAUSE',x+w*.61,cy-10,38,w-145,amber);
 txt(formatTime(z.elapsed),x+w*.61,cy+38,49,w-120,undefined,'center','timer');
 crop(x,62+h-10,w,10,0,()=>{
  C.fillStyle=amber;
  for(let i=-1;i<20;i++){
   const xx=x+i*32+(data.reduce?0:z.elapsed*29%32);
   C.beginPath();C.moveTo(xx,62+h);C.lineTo(xx+10,52+h);C.lineTo(xx+28,52+h);C.lineTo(xx+18,62+h);C.fill()
  }
 })
}
// A fixed site badge links the plant, post-plant and defuse clocks.
function rosette(cx,cy,r,depth,angle,color){
 C.beginPath();
 for(let j=0;j<=180;j++){
  const theta=Math.PI*2*j/180,rad=r*(1+depth*Math.cos(10*(theta-angle)));
  C.lineTo(cx+Math.cos(theta)*rad,cy+Math.sin(theta)*rad)
 }
 C.closePath();C.fillStyle=color;C.fill()
}
// Read the live round clock from its packet, not from the plant or fuse animation.
function lateRoundTime(s) {
 const t=s.round?.timer;
 if(!timerEnabled || action!=='planting' || s.round.phase!=='live' || !t ||
    (t.phase && t.phase!=='live') || t.seconds==null || s.timeout?.active)return null;
 const sample=s._radarSampleAt || s._timestamp;
 let left=Number(t.seconds);
 if(t.phaseEndsAt && sample){
  const exact=(t.phaseEndsAt-sample)/1000;
  if(Math.abs(left-exact)<.6)left=Math.round(exact*100)/100;
 }
 return left>0 && left<5 ? left : null;
}
// The amber progress surface slides off the red clock. The site ring stays pinned.
function plantClock(x,w,y,h,dock,width,seconds,reveal,age){
 const beat=data.reduce?.45:Math.pow(.5+.5*Math.cos(age*2*Math.PI*1.65),1.5);
 const red=tone('#681d32','#bb293d',beat);
 const ink=tone('#ff938b','#ffe2dc',beat);
 const mid=dock>0?x+w-width/2:x+width/2;
 tile(x,62,w,h,0,red);
 area(fade(.18,.86,reveal),()=>{
  C.translate(mid+dock*16*(1-reveal),y);
  C.beginPath();C.arc(0,-37,14.5,0,Math.PI*2);
  C.moveTo(0,-45);C.lineTo(0,-37);C.lineTo(6,-33);
  C.lineWidth=4.6;C.lineCap='round';C.lineJoin='round';C.strokeStyle=ink;C.stroke();
  const [whole,tenth]=(clamp(Math.floor(seconds*10+.0001),1,49)/10).toFixed(1).split('.');
  txt(whole,-1,49,76,49,ink,'right','timer');
  txt('.'+tenth,0,49,56,49,ink,'left','timer');
 });
}

function fuse(x,w,h,z,id,duality){
 const y=62+h/2, u=duality;
 const remaining=bombLeft(z),plant=z.elapsed<0,critical=!plant&&remaining<=10;
 const amount=plant?unit(1+z.elapsed/3.2):remaining/40;
 const clock=40-remaining;
 const settle=data.reduce||plant?0:Math.exp(-clock*5);
 const pulse=(data.reduce||plant)?0:(.5+.5*Math.cos(2*Math.PI*clock*(critical?1.65:.85)))**3;
 const sec=t=>(Math.ceil(Math.max(0,t-1e-8)*10)/10).toFixed(1);
 const neutral=plant?'#443236':'#472332',light=plant?'#ffda9e':'#ffb4ac',label=plant?'#ffca78':'#ff988d';
 const accent=plant?'#613e09':'#702735';
 const dock=isT(0)?1:-1,cx=x+(dock===1?h*.51+5:w-h*.51-5),cy=y,r=h*.385;
 const late=plant && z===scene ? z.alertSeconds : null;
 const age=late==null?0:(performance.now()-z.alertAt)/1000;
 const reveal=late==null?0:data.reduce?1:fade(0,.17,age);
 const release=z===scene && !plant && z.releaseAt!=null ? z.releaseFrom*(1-fade(0,.19,(performance.now()-z.releaseAt)/1000)) : 0;
 const inset=reveal+release;
 const width=Math.min(122,(w-h)*.46),slide=width*inset;
 const tx=x+w*.5+dock*(h*.47-24*u-slide*.5);
 const clockW=w-h-19-slide;
 const confirm=plant||!z.running||data.reduce||u>.01?1:unit(z.elapsed/.48);
 if(reveal>0){
  plantClock(x,w,y,h,dock,width,late,reveal,age);
  const lip=32*reveal;
  tile(x+(dock>0?0:slide),62,w-slide,h,dock>0?[0,lip,lip,0]:[lip,0,0,lip],neutral);
 }else tile(x,62,w,h,0,confirm<1?'#443236':neutral);
 if(confirm<1){
  const reach=(w+32)*(1-Math.pow(1-confirm,3));
  C.beginPath();C.arc(cx,cy,reach,0,2*Math.PI);C.fillStyle=neutral;C.fill();
  C.lineWidth=17*(1-confirm);C.strokeStyle='#ff9c9044';C.stroke()
 }
 if(!plant){
  area(.07*pulse+.13*settle,()=>tile(x,62,w,h,0,'#ff8177'));
 }
 // The perimeter fills to a complete sweep, then unwinds from the same seam.
 const pop=1+.105*settle*Math.sin(clock*11)+.014*pulse;
 const grow=plant?unit((amount-.72)/.28):1;
 C.save(); C.translate(cx,cy);C.scale(pop,pop);
 // Integrate velocity over the same clock as the ring. Switching to defuse keeps phase.
 const progress=clock/40;
 const rotation=data.reduce?0:plant?amount*.28:
   .28+clock*(.0875+.12*progress+.32*progress**4);
 ring(0,0,r,amount,8,plant?'#73564a':'#763746',label);
 rosette(0,0,r*.78,.061*grow,rotation,light);
 txt(z.site,0,r*.325,r*.97,r*1.12,accent);
 C.restore();
 if(!plant&&settle>0){
  area(settle*.48,()=>ring(cx,cy,r*(1.06+.5*(1-settle)),1,3,'#ffb3a9','#ffb3a9'))
 }
 const tag=plant?'PLANTING':remaining<=0?'TIME UP':'PLANTED';
 area(1-fade(0,.35,u),()=>{
  const ty=y-36;
  icon('charge',tx-75,ty,26,1-inset,0,label);
  txt(tag,tx+20*(1-inset),ty+10,31-4*inset,140-14*inset,light)

 // Keep the whole seconds aligned even when the tenths digit changes.
 if(plant)txt(Math.floor(amount*100)+'%',tx,y+49,78-12*reveal,clockW,'#ffe8c6');
 else{
  const [whole,part]=sec(remaining).split('.');
  const sz=90,base=y+52;
  const fg=critical?'#ff9489':'#ffd9d4';
  const pivot=tx+sz*(whole.length===1?-.015:.26);
  const shift=1-Math.pow(1-unit(confirm*1.65),3);
  if(shift<1)area(1-shift,()=>txt('100%',tx,base-36*shift,78-12*release,clockW,'#ffe3c8'));
  area(shift,()=>{
   txt(whole,pivot,base+31*(1-shift),sz,Math.min(sz*1.19,clockW*.65),fg,'right','timer');
   txt('.'+part,pivot+sz*.01,base+31*(1-shift),sz*.69,sz*.61,light,'left','timer')
  })
 }
 });
 if(u>.001){
  const extent=w-(h*.51+5)*2,bw=extent*u,dx=dock>0?x+w-bw:x,mid=dock>0?x+w-extent/2:x+extent/2;
  tile(dx,62,bw,h,dock>0?[mix(52,28,u),0,0,mix(52,28,u)]:[0,mix(52,28,u),mix(52,28,u),0],teamColors?.CT.base||'#203c5d');
  crop(dx,62,bw,h,0,()=>{
   const passed=id===5?z.elapsed:link?.old.id===5?link.old.elapsed:0;
   const span=z.duration||link?.old.duration||10,kit=unit(passed/span),finished=kit>=1;
   area(fade(.37,.89,u),()=>{
    C.translate(dock*(extent-bw)*.5,0);
    const fit=Math.min(1,bw/195);
    C.translate(mid,y);C.scale(fit,fit);C.translate(-mid,-y);
    icon('pliers',mid-73,y-46,26,1,0,teamColors?.CT.light||'#8edbff');
    txt(finished?'CLEAR':remaining<=0?'TIME UP':'DEFUSE',mid+18,y-35,31,132,teamColors?.CT.soft||'#9cdbff');
    txt(sec(span-passed),mid,y+37,82,extent-35,teamColors?.CT.paper||'#d0eeff','center','timer');
    tile(mid-89,y+52,178,11,5.5,teamColors?.CT.rim||'#405f80');
    if(kit>0)tile(mid-89,y+52,Math.max(3,kit*178),11,5.5,teamColors?.CT.soft||'#94d9ff')
   })
  })
 }
}



// Each cell has a persistent position, corner radius and tonal surface.
const ROUND_INK='rgb(255 255 255)';
let teamColors=null;
const theme=original.slice();
let lightHUD=false;
function setLight(enabled){
 if(lightHUD===enabled)return;
 lightHUD=enabled;
 syncColors();
}
function syncColors(){
 for(const [i,side] of sides.entries()){
  const c=teamColors?.[side];
  const k=c?{...c,label:c.soft,ink:c.light,deep:c.dark,sideBase:c.pool}:original[+isT(i)];
  if(!lightHUD){theme[i]=k;continue}
  const seed=c?.water||(isT(i)?'#ff6465':'#337df5');
  const paper=isT(i)?'#fff9f5':'#f7fbff';
  theme[i]={...k, mist:tone(paper,seed,.14), wash:tone(paper,seed,.36),
   print:tone('#0e172b',seed,.31), mark:tone('#11172c',seed,.64)};
 }
 dirty=true;
}
function setColors(colors){
 teamColors=colors;
 syncColors();
}
// Use display order for shared surfaces, even when a team is locked to the left.
function blendSides(role,mid){
 const l=theme[0][role],r=theme[1][role];
 return [l,mid||tone(l,r,.5),r]
}
function tone(c,d,p){
 const A=parseInt(c.slice(1),16),B=parseInt(d.slice(1),16);
 return '#'+[16,8,0].map(n=>Math.round(mix(A>>n&255,B>>n&255,unit(p))).toString(16).padStart(2,'0')).join('')
}
function unfold(t){
 // Join two cubic segments at peak speed, with matching velocities.
 t=unit(t);
 if(t<.38){
  const p=t/.38;
  return p*(.209+p*(.6232-.2622*p))
 }
 const p=(1-t)/.62;
 return 1-p*p*(.1988+.2312*p)
}
function sweep(t){return 1-Math.pow(1-unit(t),3)}
function design(z){
 const [l,ls,rs,r,h,e]=styles[z.id];
 return z.side&&(z.id===6||z.id===7)?[r,rs,ls,l,h,e]:[l,ls,rs,r,h,e]
}
function geometry(){
 const goal=design(scene);if(!link)return goal;
 const p=link.amount;
 const win=scene.id===6||scene.id===7,hit=winImpact();
 const shift=scene.side?[-15,-14,19,10,6,0]:[10,19,-14,-15,6,0];
 return goal.map((v,i)=>{
  const q=win?unfold(p*1.44):i===5?unfold(p*1.14):i===4?unfold(p*1.06):unfold(p);
  let bump=0;
  if(scene.id===7){
   const a=finalAccent(0),b=finalAccent(1);
   bump=[-12*a,12*a,12*b,-12*b,7*(a+b),0][i]
  }
  return mix(link.shape[i],v,q)+shift[i]*hit+bump
 })
}
function look(z){
 const {id,side}=z;
 const hero=id===6||id===7,stats=id>=8,regs=id<=1;
 const result={};
 let colors;
 if(teamColors){
  const c=theme[side];
  if(id===2)colors=[c.shade,c.base,c.shade];
  else if(id===4)colors=['#3b3042','#4b2a37','#5b2933'];
  else if(id===5)colors=isT(0)?['#422638','#482938',teamColors.CT.base]:[teamColors.CT.base,'#482938','#422638'];
  else if(id===6)colors=[c.score,c.shade,c.base];
  else colors=blendSides(stats?'base':'dark');
 }else{
 colors=[
 ['#1f3453','#353446','#503238'],['#1f3453','#353446','#503238'],
 [theme[side].soft,theme[side].soft,theme[side].soft],
 ['#293445','#3d3741','#513438'],['#3b3042','#4b2a37','#5b2933'],
 ['#422638','#482938','#203c5d'],isT(side)?['#7f2c41','#a03747','#d26457']:['#3268cc','#2553af','#173774'],
 ['#233d68','#333446','#58303b'],['#1c3656','#363244','#542d35'],['#203859','#383243','#532e37']
 ][id];
 if(isT(0)&&[0,1,3,7,8,9].includes(id)||!isT(0)&&id===5)colors.reverse();
 }
 colors.forEach((v,i)=>result['mid'+i]=v);
 result.nameMask=+(id===1);result.series=+(regs||id===2||id===3);result.tech=+(id===3);result.split=+regs;result.chart=+stats;
 result.special=+(id===7);result.victory=+hero;result.topRadius=id===7?50:id===6?46:stats?42:43;
 result.midRadius=id===2?31:hero?30:stats?19:22;
 for(let i=0;i<2;i++){
  const active=i===side,k=theme[i];
  result['hero'+i]=+(id===6&&active);
  result['champ'+i]=+(id===7&&active);
  if(teamColors){
   result['badge'+i]=hero&&active?k.shade:stats?k.base:k.dark;
   result['logo'+i]=hero&&!active?k.light:k.on;
   result['points'+i]=(hero||id===2)&&!active?k.base:k.panel;
   result['num'+i]=hero&&!active?k.soft:k.paper;
  }else{
  result['badge'+i]=id===7&&active?(isT(i)?'#812b3c':'#193a7f'):id===6&&active?(isT(i)?'#ffbdb1':'#bcd6ff'):id===2&&active?k.deep:stats?(isT(i)?'#592f35':'#1b3b67'):k.sideBase;
  result['logo'+i]=id===7&&active?(isT(i)?'#601f30':'#142f68'):id===6&&active?(isT(i)?'#ffe0d9':'#e1edff'):hero&&!active?(isT(i)?'#d1a6a8':'#abc0e3'):k.on;
  result['points'+i]=id===7?(active?(isT(i)?'#ffbcb0':'#b9d5ff'):(isT(i)?'#85464d':'#2f5087')):id===6&&active?(isT(i)?'#cf4e46':'#2d6cdb'):hero||id===3||id===2&&!active?(isT(i)?'#703f46':'#2c466e'):k.score;
  result['num'+i]=id===7?(active?(isT(i)?'#601f30':'#122f68'):k.on):hero&&!active?(isT(i)?'#ecc6c1':'#c9d6f5'):k.on;
  }
  if(lightHUD){
   // Crests retain their own colours on a contrasting mount.
   if(!hero){
    result['badge'+i]=tone('#192337',k.mark,.48);
    result['logo'+i]='#fcfcff';
   }
   result['points'+i]=hero&&active?k.mist:k.wash;
   result['num'+i]=k.print;
  }
  result['radius'+i]=hero?28:stats?19:22;
  result['scoreRadius'+i]=result['radius'+i];
  result['lift'+i]=id===1?.065:id===2?.12:0;
  result['scale'+i]=id===7&&active?.687:id===1?.69:id===2?.56:stats?.66:id===6&&active?.69:.69
 }
 return result
}
function appearance(){
 const out=look(scene);if(!link)return out;
 const p=unfold(link.amount*(scene.id===6?1.92:1.42));
 for(const key in out){
  const v=out[key],prev=link.start[key];
  const tint=key.startsWith('mid')?(scene.id===6?0:link.old.id===6?1:unfold(link.amount*2.02)):p;
  out[key]=typeof v==='number'?mix(prev,v,unfold(link.amount*(scene.id===6?1.44:1))):tone(prev,v,tint)
 }
 return out
}
function sideRamp(x,w,strong=false){
 if(lightHUD)return ramp(x,0,w,blendSides('mist','#fffafe'));
 if(teamColors)return ramp(x,0,w,blendSides(strong?'base':'dark'));
 const palette=strong?['#203e69','#2f3c59','#403444','#56313b','#6c3338']:['#1b3451','#27334c','#343042','#4b2d38','#562e35'];
 return ramp(x,0,w,isT(0)?palette.reverse():palette)
}
function teamTile(x,w,h,i,L){
 const champion=L['champ'+i],q=L['hero'+i],cy=62+h/2;
 // The two outer corners share the frame centre. The bottom corners
 // become internal seams as the detail panel opens beneath the header.
 const outer=L.topRadius-9,inner=L['radius'+i],bottom=mix(outer,inner,L.chart);
 const rad=i?[inner,outer,bottom,inner]:[outer,inner,inner,bottom];
 const offset=78+18*champion;
 const cx=x+w/2+(i?1:-1)*Math.max(0,w/2-offset)*fade(140,252,w)*fade(0,.23,q+champion);
 const ly=cy-h*L['lift'+i],size=mix(Math.min(w,h)*L['scale'+i],185*.69,L.split);
 const isWinner=scene.id===6&&scene.side===i;
 const recoil=winEnvelope(scene.age,.68,1.1625,2.32);
 const bounce=data.reduce||!isWinner?0:Math.sin(Math.PI*unit((scene.age-.025)/.49))*1.52-.56*winImpact()+.83*recoil;
 tile(x,62,w,h,rad,L['badge'+i]);
 crop(x,62,w,h,rad,()=>{
  const promoted=scene.id===7&&scene.side===i&&link?.old.id===6&&link.old.side===i&&link.old.age>=.87;
  const art=()=>{if(data.logos)icon(club(i),cx,ly,size*(1+.085*bounce-.11*q+.12*crest),1,0,
   champion>.33?(teamColors?theme[i].paper:isT(i)?'#601f30':'#142f68'):champion>0?theme[i].on:L['logo'+i])};
  const crest=scene.id===7&&scene.side===i&&!data.reduce?winEnvelope(scene.age,.16,.51,1.48):0;
  if(promoted){
   const sweep=unfold(link.amount*1.65),prev=look(link.old);
   if(sweep<1){
    tile(x,62,w,h,0,prev['badge'+i]);winPanel(x,w,h,i,prev,1-fade(0,.158,link.amount));
    if(data.logos)icon(club(i),cx,cy,size*.89,1,0,prev['logo'+i])
   }
   C.save();C.beginPath();
   const edge=i?x+w:x,dir=i?-1:1,start=edge+dir*(-64+(w+128)*sweep);
   C.moveTo(edge,62);C.lineTo(start,62);
   C.bezierCurveTo(start+dir*60,62+h*.35,start+dir*60,62+h*.65,start,62+h);
   C.lineTo(edge,62+h);C.closePath();C.clip();
   matchPanel(x,w,h,i,1);
   if(data.logos)icon(club(i),cx,ly,size*(1-.11*q+.12*crest),1,0,teamColors?theme[i].paper:isT(i)?'#601f30':'#142f68');
   C.restore()
  }else{
   if(q>0)area(1-fade(.02,.42,champion),()=>winPanel(x,w,h,i,L));
   if(champion>0)matchPanel(x,w,h,i,champion);
   art();
   if(L.nameMask>.001){
    // Fade only the logo toward its own surface before drawing the name.
    const base=L['badge'+i];
    area(L.nameMask,()=>tile(x,62,w,h,0,gradient(C,0,62+h*.36,0,62+h*.745,
     [0,base+'00'],[.35,base+'3b'],[.76,base+'da'],[1,base])))
   }
  }
  const label=(z,opacity)=>{
   const named=z.id===1;
   if(z.id===2)reserves(cx,62+h-29,i,i?data.tacR:data.tacL,z.side===i,opacity,z.elapsed);
   if(named||(!data.logos&&z.id&&!((z.id===6||z.id===7)&&i===z.side)))area(opacity,()=>fitName(teamName(i),cx,(!data.logos?ly+12:cy+h*.39)+(1-opacity)*12,42,w-24,L['logo'+i]))
  };

  if(link&&link.old.id!==scene.id)label(link.old,1-fade(0,.33,link.amount));
  label(scene,!link||link.old.id===scene.id?1:fade(.12,.76,link.amount))
 })
}
function scored(z,i){
 if(z.id===7)return 'G';
 return i?data.right:data.left
}
function scoreTile(x,w,h,i,L){
 const r=Math.min(h*.5,w*.5,L['scoreRadius'+i]),cx=x+w/2;
 const dots=fade(.21,.97,L.series)*(link&&scene.id===7?1-fade(.03,.24,link.amount):!link||scene.id>1||link.old.id<=3?1:fade(.44,.85,link.amount));
 const sz=Math.min(112.13,h*(.72-.079*L.tech),w*.81);
 const cy=62+h/2+sz*.34-(24-5*L.tech)*dots;
 const n=scored(scene,i),prev=link?(link.old.id===7?'G':link.old.scores[i]):n;
 const winning=scene.id===6&&i===scene.side,hit=scene.id===7?finalAccent(i):winning?winImpact():0;
 const lag=scene.side===i?0:.145;
 const roll=!link||n===prev?1:scene.id===7?fade(.11+lag,.52+lag,link.amount):winning?fade(.145,.59,link.amount):fade(.12,.83,link.amount);
 tile(x,62,w,h,r,L['points'+i]);
 crop(x,62,w,h,r,()=>{

  strikeInk(cx,62+h/2,w,h,i);
  const contrastShift=!lightHUD&&!teamColors&&link&&((link.old.id===7&&link.old.side===i)!==(scene.id===7&&scene.side===i));
  const color=contrastShift?(L['champ'+i]>.32?(isT(i)?'#601f30':'#122f68'):theme[i].on):L['num'+i];
  const number=(q,yy,opacity,scale=1)=>area(opacity,()=>word(C,q,cx,yy,sz*scale,w-10,color,'center',.42,'score'));
  const dir=n==='G'?1:prev==='G'?-1:prev<n?1:-1;
  if(roll<1)number(prev,cy-dir*roll*h*.62,1-fade(.2,.8,roll));
  number(n,cy+dir*(1-roll)*h*.62+sz*.34*.20*hit,fade(.14,.73,roll),1+.07*Math.sin(roll*Math.PI)+.20*hit);

  area(dots,()=>{
   const count=data.series||2;
   const dMax=[0,32,30,27][count]*(1-.21*L.tech);
   const pitch=count===3?1.38:1.42;
   const d=Math.min(dMax,w*.76/(1+(count-1)*pitch));
   const rowY=62+h-31.5+7*L.tech+(1-dots)*30;
   for(let k=0;k<count;k++){
    const lit=i?k>=count-data.red:k<data.blue;
    const offset=(k-(count-1)/2)*d*pitch;
    tile(cx+offset-d/2,rowY-d/2,d,d,d/2,lightHUD?(lit?theme[i].mark:'#ffffffbd'):lit?(teamColors?theme[i].soft:isT(i)?'#ffc5bd':'#7fa3fc'):'#0009')
   }
  })
 })
}
function centre(x,w,h,L){
 const y=62,cx=x+w*.5,split=L.split;
 const col=ramp(x,y,w,[L.mid0,L.mid1,L.mid2]);
 const rr=Math.min(h/2,L.midRadius);
 if(split<.999){
  area(1-fade(.61,1,split),()=>tile(x,y,w,h,rr,col))
 }
 if(split>.001){
  const gap=9*split,bw=(w-gap)/2,hh=h-(h*.4+9)*split;
  const r=Math.min(22,hh/2),inner=16*split;
  area(scene.id<=1?fade(.06,.85,split):fade(.57,.98,split),()=>{
   tile(x,y,bw,hh,[r,inner,inner,r],tone(L.mid0,lightHUD?theme[0].wash:teamColors?theme[0].score:isT(0)?'#986e7c':'#7b82a6',split));
   tile(x+bw+gap,y,bw,hh,[inner,r,r,inner],tone(L.mid2,lightHUD?theme[1].wash:teamColors?theme[1].score:isT(1)?'#986e7c':'#7b82a6',split));
   const rh=h*.4,ry=y+h-rh;
   tile(x,ry,w,rh,[16,16,22,22],teamColors?ramp(x,0,w,blendSides('dark')):ramp(isT(0)?x+w:x,0,isT(0)?-w:w,['#2c3141','#32303e','#392e39']));
   const sz=Math.min(67.28*h/187,bw*.73);if(bw<11)return;
   const alpha=link&&scene.id>1?1-fade(0,scene.id===6?.38:.22,link.amount):fade(.24,.78,split);
   area(alpha,()=>{
    const ty=y+hh*.5+sz*.36;
    word(C,timerEnabled?pad(Math.floor(data.time/60)):'–',x+bw/2,ty,sz,bw-5,lightHUD?theme[0].print:teamColors?theme[0].paper:isT(0)?'#fff1f4':'#eff1ff','center',.68,'timer');
    word(C,timerEnabled?pad(data.time%60):'–',x+w-bw/2,ty,sz,bw-5,lightHUD?theme[1].print:teamColors?theme[1].paper:isT(1)?'#fff1f4':'#eff1ff','center',.68,'timer');
    roundLabel(cx,ry+rh*.5+15.8*h/187,44.85*h/187,w-18)
   })
  })
 }
}


// The emblem stays anchored while both scores meet.
// The score lands at 60% of the cue. Displace the four cells together
// so the seams remain aligned through the impact and recovery.
const victorySettle=2.62,victoryRead=3.0;
// Keep the original rise and stretch only the release after each crest.
function winEnvelope(t,from,peak,end){
 if(t<=from||t>=end)return 0;
 const s=t<peak?(t-from)/(peak-from):(end-t)/(end-peak);
 return Math.sin(s*Math.PI/2)**2
}
function winImpact(){
 if(!link||scene.id!==6||data.reduce)return 0;
 const p=link.amount;
 return fade(.39,.604,p)-1.145*fade(.604,.815,p)+.145*fade(.815,1,p)
}
function strikeInk(x,y,w,h,i){
 if(!link||scene.id!==6||scene.side!==i||data.reduce)return;
 const a=unit((link.amount-.455)/.50);
 if(a<=0||a>=1)return;
 const r=Math.hypot(w,h)*.57*sweep(a);
 const tint=teamColors?theme[i].on:isT(i)?'#ffc0a1':'#abe0ff';
 area(.235*fade(0,.155,a)*(1-fade(.18,.92,a)),()=>{
  C.fillStyle=tint;C.beginPath();C.arc(x,y,r,0,Math.PI*2);C.fill();
  C.lineWidth=11*(1-a);C.strokeStyle=theme[i].on;C.stroke()
 })
}
function winPanel(x,w,h,i,L,caption=1){
 const q=L['hero'+i],dir=i?-1:1,edge=i?x+w:x,cy=62+h*.5;
 const live=scene.id===6&&scene.side===i;
 const outgoing=link?.old.id===6&&link.old.side===i;
 const t=data.reduce?3:live?scene.age:outgoing?link.old.age:3;
 const p=live&&link?link.amount:unit(t/.885),hit=live?winImpact():0;

 const release=Math.sin(Math.PI*unit((p-.06)/.54))**2;
 const rush=unit((p-.16)/.52);
 if(rush>0&&rush<1)area(.48*Math.sin(Math.PI*rush),()=>{
  C.translate(edge,cy);C.scale(dir,1);
  C.fillStyle=teamColors?theme[i].paper:isT(i)?'#ffe1cc':'#e4f3ff';
  const front=105+530*rush;
  C.beginPath();C.moveTo(0,-h/2);C.lineTo(front-32,-h/2);
  C.bezierCurveTo(front+68,-h/4,front+23,h*.35,front-78,h/2);
  C.lineTo(0,h/2);C.fill()
 });
 const ink=teamColors?theme[i].paper:isT(i)?'#571d2b':'#0c2b5d',muted=teamColors?theme[i].on:isT(i)?'#923a40':'#315a97';
 const layers=teamColors?[theme[i].light,theme[i].water,theme[i].score]:isT(i)?['#ff9d8f','#f5736c','#962f42']:['#95bcff','#6596f4','#1d50b4'];
 if(data.logos)area(fade(.01,.72,q),()=>{
  C.translate(edge,cy);C.scale(dir,1);
  const radius=h*.5;
  for(let k=0;k<3;k++){
   const delay=(2-k)*.0918;
   const ripple=winEnvelope(t,.685+delay,1.0738+delay,victorySettle-.19*k);
   const px=168-k*15+(2-k)*release*11+(5-k*4)*hit-(16-3*k)*ripple;
   C.beginPath();C.moveTo(-1,-radius);C.lineTo(px+34,-radius);
   C.bezierCurveTo(px-17+40*ripple,-radius*.47,px+38-18*ripple,radius*.26,px-42+24*ripple,radius);
   C.lineTo(-1,radius);C.closePath();C.fillStyle=layers[k];C.fill()
  }
 });
 const v=fade(323,476,w),a=fade(.14,.69,q);
 if(v<=0||a<=0)return;
 const start=edge+dir*(data.logos?210:38),room=data.logos?317:478;
 const align=i?'right':'left';
 // The name leads at full size, then makes room for the result.
 const settle=unfold((t-.46)/.46);
 const reveal=unfold((t-.515)/.48);
 const dx=dir*(-22*(1-unfold(t/.385))+4*release+2*hit);
 area(v*a*caption,()=>{
  const span=Math.min(room,Math.max(100,w-(data.logos?231:70)));
  const nameY=cy+mix(23,-17,settle);
  fitName(teamName(i),start+dx,nameY,mix(66,36,settle),span,tone(ink,muted,settle),align);
  if(reveal>0){
   const lift=Math.sin(Math.PI*unit((t-.655)/.39))**2;
   crop(x,cy-2,w,h*.5+2,0,()=>{
    C.globalAlpha*=fade(0,.46,reveal);
    C.translate(start+dir*3*lift,cy+27+46*(1-reveal)-6*lift);
    C.scale(1+.026*lift,.81+.19*reveal+.052*lift);
    txt('ROUND WIN',0,22,Math.min(62,span*.202),span,ink,align)
   })
  }
 })
}

// Give each G its own landing, a beat apart, starting on the winner's side.
const finalSettle=3.24;
function finalAccent(i){
 if(scene.id!==7||data.reduce)return 0;
 const start=scene.side===i?.29:.435;
 return winEnvelope(scene.age,start,start+.235,start+.56)-.12*winEnvelope(scene.age,start+.56,start+.645,start+.8)
}
function matchPanel(x,w,h,i,amount){
 const live=scene.id===7&&scene.side===i;
 const prev=link?.old;
 const t=data.reduce?4:live?scene.age:prev?.id===7?prev.age:4;
 const dir=i?-1:1,edge=i?x+w:x,cy=62+h/2;
 const ink=teamColors?theme[i].paper:isT(i)?'#ffe4dc':'#deedff',secondary=teamColors?theme[i].soft:isT(i)?'#ffbbb0':'#aecfff';
 const shades=teamColors?[theme[i].score,theme[i].shade,theme[i].base]:isT(i)?['#9f3b46','#842938','#712334']:['#204fae','#183f92','#133477'];
 const layers=teamColors?[theme[i].soft,theme[i].crest,theme[i].score]:isT(i)?['#c75257','#fe887c','#ffbcb0']:['#3069d8','#6fa1ff','#bdd8ff'];
 const open=fade(.025,.78,amount);
 area(open,()=>{
  C.save();C.translate(edge,cy);C.scale(dir,1);
  tile(0,-h/2,w,h,0,ramp(0,0,w,shades));
  if(data.logos){
   const r=h*.5;
   // The three contours carry the old round banner's curve into a wider seal.
   for(let k=0;k<3;k++){
    const pulse=winEnvelope(t,.14+k*.13,.70+k*.14,finalSettle-.27*k);
    const press=winEnvelope(t,.08,.38,.74);
    const at=170-k*18+19*pulse-17*press;
    C.beginPath();C.moveTo(-1,-r);C.lineTo(at,-r);
    C.bezierCurveTo(at+65-48*pulse,-r*.58,at+59+20*pulse,r*.55,at-12,r);
    C.lineTo(-1,r);C.closePath();C.fillStyle=layers[k];C.fill()
   }
  }
  C.restore();
  if(data.logos){
   const drift=unfold((t-.18)/2.88);
   icon(club(i),edge+dir*(w-17+52*(1-drift)),cy+14,298+45*(1-drift),.074*fade(.18,.99,t),-.14*dir,secondary)
  }
 });
 const promote=live&&prev?.id===6&&prev.side===i;
 const unmask=promote?fade(i?.395:.325,.52,link.amount):1;
 const title=fade(310,522,w)*fade(.22,.70,amount)*unmask,align=i?'right':'left';
 const padding=data.logos?238:46,room=Math.max(50,w-padding-24);
 const anchor=edge+dir*padding;
 area(title,()=>{
  const line=promote?1:unfold((t-.32)/.58);
  const nameY=cy+mix(20,-21,line);
  fitName(teamName(i),anchor,nameY,mix(62,40,line),room,secondary,align);
  const enter=promote?unfold((t-.29)/.38):unfold((t-.34)/.57);
  const lift=winEnvelope(t,.54,.85,1.55);
  area(fade(.02,.55,enter),()=>{
   C.translate(anchor-dir*11*(1-enter),cy+29+45*(1-enter)-5*lift);
   C.scale(1+.025*lift,.84+.16*enter+.07*lift);
   txt('MATCH WIN',0,24,Math.min(67,room*.213),room,ink,align)
  })
 })
}

// The simulator tracks the next loss award. Each half starts on the second tier.
const lossTable=[1400,1900,2400,2900,3400];

function bonusMeter(i,px,y,w,z){
 const level=lossTier(i),tone=theme[i].ink,t=data.reduce||z.id!==8?1:z.age;
 const bound=Math.min(w*.268,128);
 txt('LOSS BONUS',px,y-23,21,bound,tone);
 txt(money(lossTable[level]),px,y+13,34,bound,theme[i].on);
 const step=Math.min(28,bound/4.3),bw=step-4;
 for(let j=0;j<4;j++){
  const nx=px+(j-1.5)*step-bw/2,lit=j<level;
  tile(nx,y+24,bw,11,5.5,'#dddeff2d');
  if(lit){
   const up=unfold((t-j*.06)/.36);
   area(up,()=>tile(nx,y+24+5.5*(1-up),bw,11*up,5.5,tone))
  }
 }
}
// Shared vector paths for the scoreboard, legend and round editor.

const resultIcons={
 time:['超时','M12 1a11 11 0 1 0 0 22a11 11 0 1 0 0-22 M10.6 5.6a1.4 1.4 0 0 1 2.8 0v5.7l4.2 2.6a1.4 1.4 0 0 1-1.5 2.4l-4.85-3a1.4 1.4 0 0 1-.65-1.2Z'],
 defuse:['拆除','M8 1Q3 4 4.5 9L8.5 13 3 20Q2 22 4.1 23Q5.5 23.7 6.6 22L12 15.3 17.4 22Q18.5 23.7 20 23Q22 22 21 20L15.5 13 19.5 9Q21 4 16 1L15 7 12 9.1 9 7Z M12 10.5a1.6 1.6 0 1 0 .01 3.2a1.6 1.6 0 1 0-.01-3.2'],
 kill:['歼灭','M12 1C5.4 1 1.5 5.5 1.5 11.2Q1.5 17 6 17.5L6.5 21Q6.6 22.5 8 22.5H9.4V19.5H11V22.5H13V19.5H14.6V22.5H16Q17.4 22.5 17.5 21L18 17.5Q22.5 17 22.5 11.2C22.5 5.5 18.6 1 12 1Z M4.4 10.2Q4.4 8.7 6 9L10.1 10.3Q11 10.6 10.3 12.6C9.2 15.9 4 15.7 4.4 10.2Z M19.6 10.2Q19.6 8.7 18 9L13.9 10.3Q13 10.6 13.7 12.6C14.8 15.9 20 15.7 19.6 10.2Z'],
 blast:['爆炸','M12 0L14.8 6.1 21.7 2.7 19.1 10 24 12.6 18.1 15.4 20.2 22.6 13 19.3 8.1 24 7.3 17.9 .3 18.9 4.6 12.7 0 6.2 8.4 8Z M12 8.6L14 11 17.3 11.9 14.4 14 13.7 17.4 11.6 14.8 8 14.1 10.6 12.1Z']
};
const glyphs=Object.fromEntries(Object.entries(resultIcons).map(([k,v])=>[k,new Path2D(v[1])]));

function resultMark(method,x,y,size,shade){
 const spriteKey=method==='defuse'?'pliers':method==='kill'?'kill':null;
 if(spriteKey && sprites[spriteKey]?.naturalWidth) return icon(spriteKey,x,y,size*.92,1,0,shade);
 C.save();C.translate(x-size/2,y-size/2);C.scale(size/24,size/24);
 C.fillStyle=shade;C.fill(glyphs[method],'evenodd');C.restore()
}
let buy=[0,0],buyMotion=null,historyLimit=24,chartStart=0;
function startBuy(reset=false){
 const to=[data.moneyL,data.moneyR];
 if(data.reduce){buy=to;buyMotion=null;return}
 if(reset)buy=[0,0];
 buyMotion={from:buy.slice(),to,t:0,span:reset?.94:.285,reset}
}
function advanceBuy(dt){
 const m=buyMotion;if(!m)return;
 m.t+=dt;const p=data.reduce?1:unit(m.t/m.span);
 const u=unfold(p);
 buy=m.from.map((v,i)=>mix(v,m.to[i],u));
 if(p>=1){buy=m.to;buyMotion=null}
}
function money(v){return '$'+Math.round(v).toLocaleString('en-US')}
function lowerCorners(h){
 const seam=Math.min(19,h*.5),rim=Math.min(33,h*.5);
 return [seam,seam,rim,rim]
}
function equipment(x,y,w,h,z){
 const mid=x+w/2;
 const onstage=z===scene;
 const vals=onstage?buy:[data.moneyL,data.moneyR];
 const [l,r]=vals.map(Math.round),total=l+r,share=total?l/total:.5;
 const display=unit((data.reduce||!onstage?3:z.age)/.89);
 const left=Math.round(100*share),lead=Math.abs(l-r);
 const railW=w-62,railY=y+79,railH=36;
 const railX=x+31,pass=unfold(display);
 const p=railX+railW*share,gap=l&&r?4:0;
 const amounts=[l,r];
 crop(x,y,w,h,lowerCorners(h),()=>{
  tile(x,y,w,h,0,sideRamp(x,w,true));
  for(let i=0;i<2;i++){
   const edge=i?x+w-32:x+32,dir=i?-1:1;
   if(data.logos)icon(club(i),edge+dir*90,y+80,212,.064,-dir*.22,theme[i].on);
   const c=lightHUD?theme[i].print:teamColors?theme[i].soft:isT(i)?'#ffc3b7':'#bad5ff';
   txt(money(amounts[i]),edge,y+59,54,282,c,i?'right':'left');
   const pct=total?(i?100-left:left):0;
   txt(pct+'%',edge,y+156,32,110,c,i?'right':'left');
  }
  txt('EQUIPMENT VALUE',mid,y+54,34,365,lightHUD?'#282438':'#ece6f2');
  tile(railX,railY,railW,railH,18,lightHUD?'#33314b26':'#0e142564');
  const bar=(i,width)=>{
   const len=Math.max(0,width*pass-gap);
   if(len<.1)return;
   const bx=i?railX+railW-len:railX;
   const r0=Math.min(railH*.5,len*.5);
   const radius=i?[5,r0,r0,5]:[r0,5,5,r0];
   const colors=lightHUD?[theme[i].mark,theme[i].water||theme[i].score]:teamColors?[theme[i].crest,theme[i].light,theme[i].soft]:isT(i)?['#ffc0a7','#ff9288','#e97978']:['#6799ff','#80b3ff','#acd8ff'];
   crop(bx,railY,len,railH,radius,()=>{
    tile(railX,railY,railW,railH,0,ramp(bx,railY,len,colors));
    if(display<1){
     const dx=bx+len*(i?1-display:display);
     tile(dx-70,railY,140,railH,0,ramp(dx-70,railY,140,['#fef2e600','#fcf0d885','#fef2e600']))
    }
   })
  };
  if(l)bar(0,railW*share);if(r)bar(1,railW*(1-share));
  for(let i=1;i<10;i++){
   const xx=railX+railW*i/10;
   if(Math.abs(xx-p)>9)tile(xx-1.1,railY+10,2.2,16,1.1,'#18173244')
  }
  const label=lead?((sides[l>r?0:1]+'  +')+money(lead)):'EVEN';
  const labelWidth=Math.min(280,Math.max(162,label.length*18+35));
  const dx=clamp(p,x+labelWidth/2+150,x+w-labelWidth/2-150);
  const leadInk=lightHUD?theme[l>r?0:1].print:teamColors?theme[l>r?0:1].soft:!isT(l>r?0:1)?'#b9dcff':'#ffb6a9';
  txt(label,dx,y+156,31,labelWidth,lead?leadInk:lightHUD?'#514d67':'#dbd6e9');
  if(total&&l&&r&&pass>.98){
   area(fade(.98,1,pass),()=>{C.fillStyle=lead?leadInk:'#d4cde1';C.beginPath();C.moveTo(p,railY+40);C.lineTo(p-6,railY+46);C.lineTo(p+6,railY+46);C.closePath();C.fill()})
  }
 })
}
// Keep the chart, run lengths and round markers on a single ordered result list.

function trend(x,y,w,h,z){
 const cx=x+w/2,seq=history(),n=seq.length,count=Math.min(historyLimit,n),skip=n-count;
 const view=seq.slice(skip),age=(z===scene&&!data.reduce)?Math.max(0,z.age-chartStart):10;
 const top=y+20,bottom=y+128,gh=bottom-top,left=x+163,right=x+w-163,gw=right-left;
 const graphColors=lightHUD?theme.map(c=>c.mark):teamColors?theme.map(c=>c.light):isT(0)?['#ff9e93','#9dcdff']:['#9dcdff','#ff9e93'];
 const stats=seq.reduce((m,k)=>{m.run[1-k]=0;m.run[k]++;m.best[k]=Math.max(m.best[k],m.run[k]);return m},{run:[0,0],best:[0,0]});
 const values=[data.left,data.right],start=values.map((v,i)=>v-view.filter(k=>k===i).length);
 const max=Math.max(...values,1);
 const at=k=>left+(k+.5)*gw/count;
 const ordinate=v=>bottom-(gh-9)*v/max;
 crop(x,y,w,h,lowerCorners(h),()=>{
  tile(x,y,w,h,0,sideRamp(x,w,true));
  if(!count){txt('NO ROUNDS YET',cx,y+101,39,w-100,lightHUD?'#393548':undefined);return}
  for(let side=0;side<2;side++){
   const pos=side?x+w-79:x+79,c=graphColors[side];
   const recent=view.slice(-5),last5=recent.filter(v=>v===side).length;
   const appear=unfold(age/.73);
   txt('LAST '+recent.length,pos,y+38,24,134,c);
   txt(Math.round(last5*appear)+' / '+recent.length,pos,y+79,39,128,lightHUD?theme[side].print:theme[side].on);
   tile(pos-46,y+93,92,2,1,c+'4d');
   txt('BEST RUN',pos,y+124,23,133,c);
   txt(Math.round(stats.best[side]*appear),pos,y+173,48,98,lightHUD?theme[side].print:theme[side].on)
  }
  for(let k=0;k<4;k++)tile(left,top+k*gh/3,gw,1.4,.7,lightHUD?'#31264623':'#e7e8ff23');
  const countAt=unit(age/1.19);
  const reveal=1-(1-countAt)**1.55;
  const step=gw/count,cutoff=left+gw*reveal;
  const pts=[[],[]],score=start.slice();
  for(let k=0;k<count;k++){
   score[view[k]]++;
   for(let i=0;i<2;i++)pts[i].push([at(k),ordinate(score[i])]);
   if((k+skip)%12===0&&k>0){
    C.save();C.strokeStyle=lightHUD?'#41334561':'#ebdbd961';C.setLineDash([4,5]);C.lineWidth=2;C.beginPath();
    C.moveTo(at(k)-step/2,top);C.lineTo(at(k)-step/2,bottom);C.stroke();C.restore()
   }
  }
  for(const i of [1,0]){
   let series=pts[i];const shade=graphColors[i];
   const path=new Path2D();path.moveTo(left,ordinate(start[i]));
   let prev=[left,ordinate(start[i])];
   for(const [px,py] of series){
    const width=(px-prev[0])*.45;
    path.bezierCurveTo(prev[0]+width,prev[1],px-width,py,px,py);
    prev=[px,py]
   }
   crop(left-4,y+4,Math.max(.1,cutoff-left+8),gh+24,3,()=>{
    const areaUnder=new Path2D(path);areaUnder.lineTo(at(count-1),bottom);areaUnder.lineTo(left,bottom);areaUnder.closePath();
    C.fillStyle=gradient(C,0,top,0,bottom,[0,shade+'46'],[1,shade+'06']);C.fill(areaUnder);
    C.lineJoin='round';C.lineCap='round';C.lineWidth=4.5;C.strokeStyle=shade;C.stroke(path)
   });
   series.forEach(([px,py],k)=>{
    if(view[k]!==i&&k!==count-1)return;
    const f=fade(k/count,Math.min(1,(k+.8)/count),reveal);
    if(f<=0)return;
    let rr=(k===count-1?7:4.4)*f;
    C.fillStyle=shade;C.beginPath();C.arc(px,py,rr,0,Math.PI*2);C.fill();
    if(k===count-1){C.lineWidth=2;C.strokeStyle='#222539';C.stroke()}
   })
  }
  const width=Math.min(56,step-4);
  view.forEach((i,k)=>{
   const f=fade(k/count*.8,.2+k/count*.8,reveal);
   area(f,()=>{
    const px=at(k),py=y+143+12*(1-f);
    tile(px-width/2,py,width,37,Math.min(width*.38,12),teamColors?theme[i].score:isT(i)?'#a4494b':'#2a5aaf');
    if(k===count-1){C.lineWidth=2;C.strokeStyle=theme[i].on;C.stroke()}
    resultMark(resultAt(skip+k,i),px,py+18.5,Math.min(29,width-3),theme[i].on)
   })
  })
 })
}
function statsHeader(x,w,h,id,z){
 const cx=x+w*.5,y=62+h*.5;
 txt(timerEnabled?formatTime(data.time):'–',cx,y+7,53,w*.41,'#eae6f9','center','timer');
 roundLabel(cx,y+42,28,w*.4,true);
 const flip=link?.pair&&link.old.id>=8;
 const u=flip?link.amount:1;
 const opacity=flip?1-fade(.01,.33,u)+fade(.31,.69,u):1;
 if(flip&&u<.32)id=link.old.id;
 area(opacity,()=>{
 C.translate(0,(1-opacity)*(u<.32?-8:8));
 for(let i=0;i<2;i++){
  const px=cx+(i?1:-1)*w*.33;

  const streak=history().slice().reverse().findIndex(k=>k!==i);
  const run=streak<0?history().length:streak;
  if(id===9){
   txt(sides[i],px,y-10,28,w*.26,theme[i].ink);
   txt(run?run+' IN A ROW':'—',px,y+28,26,w*.275,theme[i].on)
  }else{
   bonusMeter(i,px,y,w,z)
  }
 }
})
}

// The drawing coordinates stay fixed. Only increase the backing buffer
// when physical output (including the expanded chart) needs more pixels.
let resolutionDirty=true;
function refreshResolution(){resolutionDirty=true;dirty=true}
window.addEventListener('resize',refreshResolution);
window.addEventListener('pageshow',refreshResolution);
canvas.addEventListener('contextrestored',refreshResolution);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshResolution()});
function fitBuffer(){
 const zoom=Number(canvas.style.scale)||1;
 const width=canvas.getBoundingClientRect().width/zoom;
 if(!width)return;
 const pixels=width*(window.devicePixelRatio||1)*1.18;
 const factor=clamp(Math.ceil(pixels/1080*4)/4,1,2);
 const w=1080*factor,h=Math.round(414*factor);
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 C.setTransform(w/1080,0,0,h/414,0,0);
 resolutionDirty=false;
}
const plateOpacity=.68;
function score(){
 dirty=true;
 if(resolutionDirty)fitBuffer();
 C.clearRect(0,0,1080,415);
 const [wl,sl,sr,wr,h,ext]=geometry(),L=appearance();
 // Scale from the top seam to keep the existing component offset fixed.
 const zoom=1+.18*L.chart;
 if(canvas.style.scale!==String(zoom))canvas.style.scale=String(zoom);
 const leftX=33,far=1043,rX=far-wr,lS=leftX+wl+9,rS=rX-9-sr,x=lS+sl+9,w=rS-9-x;
 const z=scene,id=z.id,old=link?.old;
 const p=link?link.amount:1,blend=unfold(p);
 const outer=lightHUD?ramp(24,0,1028,blendSides('mist','#fffafc')):teamColors?ramp(24,0,1028,blendSides('shade')):gradient(C,isT(0)?1035:39,79,isT(0)?39:1035,-55,[0,'#315682'],[.1,'#345680'],[.28,'#405475'],[.5,'#545264'],[.72,'#694f53'],[.9,'#734e4a'],[1,'#754e49']);
 const bg=teamColors?ramp(24,0,1028,blendSides('score')):ramp(isT(0)?1052:24,0,isT(0)?-1028:1028,['#3568a0','#4a5982','#605372','#85535a','#9b5047']);
 // Composite every background on an oversize rectangle, then apply the
 // silhouette once. Repeated antialiasing leaves a rim on chart transitions.
 const outside=paint=>{C.fillStyle=paint;C.fillRect(22,51,1032,h+22+ext)};
 outside(outer);if(!lightHUD)area(L.chart,()=>outside(bg));
 area(L.special,()=>outside(teamColors?bg:ramp(isT(0)?1052:24,0,isT(0)?-1028:1028,['#386cb5','#445c8d','#594765','#874958','#a7524c'])));
 // Apply alpha once after blending plate gradients, before drawing any content.
 C.save();
 C.globalCompositeOperation='destination-in';
 C.globalAlpha=plateOpacity;
 C.fillStyle='#000';
 C.beginPath();C.roundRect(24,53,1028,h+18+ext,L.topRadius);C.fill();
 C.restore();
 teamTile(leftX,wl,h,0,L);teamTile(rX,wr,h,1,L);
 scoreTile(lS,sl,h,0,L);scoreTile(rS,sr,h,1,L);
 if(w>1)area(fade(3,128,w)*(1-fade(.42,.82,L.victory)),()=>centre(x,w,h,L));
 const direct=link&&link.pair;
 const common=link&&(direct||id===old.id&&z.side===old.side&&!link.replay);
 const entry=common?1:fade(.12,.47,p),exit=common?0:id===6||id===7?1-fade(.09,.445,p):1-fade(.0,.18,p);
 const core=(q,a,dy)=>{
  if(q.id<2||q.id===6||q.id===7||w<=8||a<.001)return;
  const radius=Math.min(h*.5,L.midRadius);
  crop(x,62,w,h,radius,()=>area(a*fade(48,177,w),()=>{
   const cy=62+h*.5;
   const scale=Math.min(1,w/Math.max(1,[0,0,378,363,394,394,0,0,315,325][q.id]));
   const scaleX=q.id===6?1:scale;
   const cw=w/scaleX;
   C.translate(x+w/2,cy+dy);
   C.scale(scaleX,Math.max(.5,Math.min(1,h/([4,5,2].includes(q.id)?153:100))));
   C.translate(-x-w/2,-cy);
   const dx=x+(w-cw)/2;
   if(q.id===2)tactical(dx,cw,h,1,q.side,q);
   if(q.id===3)technical(dx,cw,h,q);
   if(q.id===4||q.id===5){
    const u=q.id===5?(direct?blend:1):direct?1-blend:0;
    fuse(dx,cw,h,q,q.id,u)
   }

   if(q.id>=8)statsHeader(dx,cw,h,q.id,q)
  }))
 };
 const sameStats=direct&&id>=8;
 if(sameStats){
  core(z,1,0)
 }else{
  if(old)core(old,exit,-15*(1-exit));
  core(z,entry,13*(1-entry))
 }
 if(ext>9){
  const height=ext-9,cy=62+h+9,span=far-leftX;

  const tail=(q,weight)=>{
   if(!q||q.id<8||weight<=0)return;
   area(weight,()=>{
    if(q.id===8)equipment(leftX,cy,span,height,q);
    if(q.id===9)trend(leftX,cy,span,height,q)
   })
  };
  if(old&&old.id>=8&&id>=8){
   const swap=fade(.05,.7,p);
   if(old.id===id)tail(z,1);
   else{
    tile(leftX,cy,span,height,lowerCorners(height),sideRamp(leftX,span,true));
    tail(old,1-fade(.03,.57,swap));
    tail(z,fade(.36,.94,swap))
   }
  }else if(id>=8)tail(z,fade(0,.3,p));else tail(old,1-fade(.09,.48,p))
 }
}

// Keep the label motion independent of panel transitions and the round clock.
const countCue={amount:0,visible:false,slots:[],since:0,leftSide:''};
function advanceCount(dt){
 const a=countCue,now=performance.now();
 if(a.leftSide!==sides[0]){
  a.leftSide=sides[0];a.slots=[];a.amount=0;a.visible=false;dirty=true
 }
 const text=host.classList.contains('sb--alive-count')?aliveHost?.getAttribute('aria-label'):'';
 const pair=text&&text.match(/^(\d+)\s+vs\s+(\d+)$/i);
 if(pair){
  if(!a.visible)a.since=now;
  for(let i=0;i<2;i++){
   const value=pair[i+1],slot=a.slots[i];
   if(!slot||(!a.visible&&!a.amount))a.slots[i]={value,p:1};
   else if(slot.value!==value){
    const old=slot.p<.48?slot.old:slot.value;
    a.slots[i]={value,old,start:Math.max(now,a.since+210),p:0};
   }
  }
 }
 a.visible=!!pair;
 const target=Number(a.visible);
 if(a.amount!==target){
  a.amount=data.reduce?target:unit(a.amount+dt*(target?1/.31:-1/.35));
  dirty=true
 }
 for(const slot of a.slots){
  if(slot.p<1){
   slot.p=data.reduce?1:unit((now-slot.start)/295);
   dirty=true
  }
 }
}
function roundLabel(cx,baseline,sz,width,small=false){
 const a=countCue,p=smooth(a.amount);
 const printRound=()=>{
  if(small)txt(roundText,cx,baseline,sz,width,ROUND_INK);
  else word(C,roundText,cx,baseline,sz,width,ROUND_INK,'center',.48)
 };
 if(!p){printRound();return}
 crop(cx-width/2,baseline-1.08*sz,width,1.47*sz,0,()=>{
  area(1-fade(.02,.67,p),()=>{
   C.translate(0,-p*sz*.93);
   printRound()
  });
  area(fade(.28,.98,p),()=>{
   const mid=baseline-sz*.345;
   C.translate(cx,mid+sz*.98*(1-p));
   const gap=Math.min(sz*.94,width*.32);
   txt('vs',0,sz*.20,sz*.74,gap*.90,'#d3cfe3');
   a.slots.forEach(({value,old,p:phase},i)=>{
    const x=i?gap:-gap,color=teamColors?theme[i].light:isT(i)?'#ff998d':'#86bcff';
    const digit=(v,y,opacity)=>area(opacity,()=>txt(v,x,sz*(.39+y),sz*1.13,gap*.91,color));
    if(phase>=1){digit(value,0,1);return}
    const roll=smooth(phase);
    digit(old,roll*.98,1-fade(.05,.62,phase));
    digit(value,-(1-roll)*.98,fade(.27,.9,phase))
   })
  })
 })
}

function change(id,side=0){
 const old=scene;
 if(old.id===id&&old.side===side)return;
 const prior=link&&link.amount<.33?link.old:old;
 const start=appearance(),shape=geometry(),pair=paired(prior.id,id);
 const span=pair?(id>=8?.44:.34):[.39,.48,.54,.46,.415,.40,.885,1.02,.58,.63][id];
 link=data.reduce?null:{old:{...prior,scores:lastScores.slice()},shape,start,pair,clock:0,amount:0,span};
 scene={id,side,age:data.reduce?10:0,elapsed:0,running:true,site:'?'};
 if(id===8)startBuy(true);
 if(id===9)chartStart=0;
 dirty=true
}
const numeric=(v,alt=0)=>v!=null&&Number.isFinite(+v)?+v:alt;
let state={},config={},lastScores=[0,0],lastMap='',win=null;
let bombRound='',defuser=null,plantAt=0,fuseEnd=0,defEnd=0,defLength=10,action='',site='?',technicalAt=0,deadline=0;
let priorFrame=0,priorPhase='',priorMapPhase='',lastEvent='',tacMax=30,aliveHost=document.getElementById('sbAliveCount');
const nowMs=()=>Date.now();
const eventSeconds=(end,now)=>Math.max(0,(end-now)/1000);
function history(){return timeline}
function resultAt(k){return reasons[k]}
function lossTier(i){return i?data.lossR:data.lossL}
function readRounds(s){
 const total=data.left+data.right,mp=s.map||{};
 const raw=(mp.roundWins?.length?mp.roundWins:s.roundHistory)||[];
 const rounds=raw.filter(v=>['CT','T'].includes(v.winner)).slice().sort((a,b)=>a.round-b.round);
 // MR12 reverses sides at 12. Each overtime changes sides after three rounds.
 const polarity=n=>n<12?0:n<24?1:(1+Math.floor((n-24+3)/6))%2;
 const current=Math.max(0,total-(s.round?.phase==='over'?1:0));
 let same=polarity(current);
 const seq=rounds.map((row,j)=>sides.indexOf(row.winner)^polarity(Math.max(0,numeric(row.round,j+1)-1)));
 if(seq.length===total&&data.left!==data.right){
  const zeros=seq.filter(k=>k===0).length;
  if(zeros===data.left)same=0;
  else if(zeros===data.right)same=1;
 }
 timeline=seq.map(i=>i^same);
 reasons=rounds.map(v=>/defus/i.test(v.reason)?'defuse':/time/i.test(v.reason)?'time':/explod|bomb/i.test(v.reason)?'blast':'kill');
 const half=total<12?0:total<24?12:24+Math.floor((total-24)/3)*3;
 for(const [i,side] of sides.entries()){
  const direct=s.teams?.[side]?.lossStreak;
  let tier=0;
  rounds.forEach((v,j)=>{if(v.round>half)tier=clamp(tier+(timeline[j]===i?-1:1),0,4)});
  data[i?'lossR':'lossL']=clamp(numeric(direct,tier),0,4)
 }
}
function announce(winner,s){
 if(!['CT','T'].includes(winner)||config.features?.roundWinAlerts===false)return;
 const final=s?.map?.phase==='gameover';
 const key=[lastMap,s?.map?.currentRound,winner,final].join('|');
 if(key===lastEvent)return;
 lastEvent=key;manual=0;
 const side=sides.indexOf(winner);
 win={winner,team:layoutTeams[side]?.id,final,until:nowMs()+5620};
 dirty=true
}
let layoutTeams=[null,null],priorSnapshot='';
function ingest(s,c,m,layout){
 state=s||{};config=c||{};
 const now=nowMs(),mp=state.map||{},rd=state.round||{},tm=rd.timer||{},to=state.timeout||{},b=state.bomb||{},def=state.defuse||{};
 const mapKey=[m?.id,m?.currentMapIndex,mp.name].join('|');
 const phase=String(rd.phase||''),total=numeric(state.teams?.CT?.score)+numeric(state.teams?.T?.score);
 const key=mapKey+'|'+total;
 if(mapKey!==lastMap||mp.phase==='warmup'&&priorMapPhase!=='warmup'){
  win=null;manual=0;lastEvent='';action='';fuseEnd=defEnd=0;priorSnapshot='';lastMap=mapKey;
 }
 if(win?.final&&mp.phase!=='gameover')win=null;
 if(priorPhase==='gameover'&&mp.phase!=='gameover')lastEvent='';
 if(phase==='live'&&priorPhase!=='live'&&mp.phase!=='gameover'){win=null;lastEvent=''}
 priorMapPhase=mp.phase;
 priorPhase=mp.phase==='gameover'?'gameover':phase;
 const swapped=layout.leftSide!==sides[0];
 if(swapped){
  sides.reverse();syncColors();
  link=null;dirty=true
 }
 layoutTeams=[layout.left,layout.right];
 const oldMoney=[data.moneyL,data.moneyR];
 for(const [i,side] of sides.entries()){
  const team=layoutTeams[i],stats=state.teams?.[side]||{};
  const name=String(team?.name||stats.name||side).toUpperCase();
  const src=document.querySelector(i?'#sbTLogo img':'#sbCtLogo img')?.getAttribute('src')||'';
  setLogo(i,src);
  data[i?'nameR':'nameL']=name;
  data[i?'right':'left']=numeric(stats.score);
  const count=numeric(stats.timeoutsRemaining,3);
  data[i?'tacR':'tacL']=clamp(count,0,to.active&&to.team===side?2:3);
  const dots=document.getElementById(i?'sbTDots':'sbCtDots');
  data.series=clamp(numeric(dots?.dataset.count,1),1,3);
  data[i?'red':'blue']=numeric(dots?.dataset.wins);
  data[i?'moneyR':'moneyL']=(state.players||[]).reduce((v,p)=>v+(p.team===side?numeric(p.equipmentValue):0),0)
 }
 if(scene.id===8&&(oldMoney[0]!==data.moneyL||oldMoney[1]!==data.moneyR))startBuy(swapped);
 if(!hanRequested && /[^\x00-\x7f]/.test(data.nameL+data.nameR)){
  hanRequested=true;
  document.fonts.load('700 18px MewHan','汉').then(()=>dirty=true,()=>console.warn('Mew HUD Chinese font unavailable'));
 }
 readRounds(state);
 data.round=numeric(mp.currentRound,total)+1;
 roundText=state.matchPhase?.isOvertime?'OT'+state.matchPhase.otNumber+' TO '+state.matchPhase.targetScoreToWin:'ROUND '+data.round;
 if(mp.phase==='warmup')roundText='WARMUP';
 if(mp.phase==='intermission')roundText='HALF TIME';
 timerEnabled=config.features?.roundTimer!==false;
 if(config.features?.scoreboard===false)manual=0;
 // A replay pause or a static packet must also pause the normal display.
 if(tm.phase!=='bomb'&&tm.seconds!=null)data.time=Math.max(0,Math.round(numeric(tm.seconds)));
 const roundId=key+'|'+mp.currentRound;
 const playing=phase==='live'&&!rd.winner&&!['gameover','warmup','intermission'].includes(mp.phase);
 if(roundId!==bombRound||!playing){
  action='';fuseEnd=defEnd=plantAt=0;defuser=null;site='?';bombRound=roundId;
 }
 // Legacy GSI snapshots carry the previous round's defused/exploded flag
 // until the new plant completes. An explicit live planting event belongs
 // to this round. Keep the old flag as a guard against stale fuse packets.
 const activeFuse=b.state==='planted'||b.state==='defusing';
 const roundEnded=['exploded','defused'].includes(rd.bombState);
 const staleFuse=!fuseEnd&&b.timer===0&&!(tm.seconds>0&&tm.phase==='bomb');
 const planting=b.state==='planting'||((!b.state||b.state==='carried')&&
  (state.players||[]).some(p=>p.team==='T'&&p.isAlive!==false&&p.hp!==0&&p.isPlanting===true&&
    (b.carrier!=null?String(p.steamid)===String(b.carrier):p.hasC4===true)));
 let next='';
 if(playing){
  if(planting)next='planting';
  else if(activeFuse&&!roundEnded&&!staleFuse)next=b.state;
 }
 if(next==='planting'&&action!=='planting')plantAt=now;
 if(next==='planted'||next==='defusing'){
  // Create a monotonic deadline ONCE per plant. A repeated GSI snapshot can
  // retain the initial 40 even after Mew's internal interval has advanced.
  if(!fuseEnd){
   const duration=tm.phase==='bomb'&&tm.seconds>0?tm.seconds:numeric(b.timer,40);
   const limit=b.explodeTime||(tm.phase==='bomb'?tm.phaseEndsAt:null);
   const initial=limit?(limit-now)/1000:duration>0?duration:40;
   fuseEnd=performance.now()+clamp(initial,0,40)*1000;
  }
  if(next==='defusing'&&(action!==next||!defEnd||defuser!==b.carrier)){
   defuser=b.carrier;
   defLength=numeric(def.duration,0)||((state.players||[]).find(p=>String(p.steamid)===String(b.carrier))?.hasDefuser?5:10);
   defEnd=performance.now()+1000*clamp(numeric(def.remaining,defLength*(1-numeric(def.progress))),0,defLength);
  }
 }else{
  fuseEnd=0;defEnd=0;defuser=null
 }
 if(['planting','planted','defusing'].includes(next)){
  if(!['planting','planted','defusing'].includes(action))site='?';
  site=resolvePlantSite(state,next,site);
 }
 action=next;
 if(to.active){
  technicalAt=numeric(to.startedAt,technicalAt||now);
  deadline=numeric(to.phaseEndsAt,now+numeric(to.seconds)*1000);
  tacMax=Math.max(1,numeric(to.duration)||30,numeric(to.seconds))
 }else technicalAt=0;
 if(mp.phase==='gameover'&&data.left!==data.right){
  announce(sides[data.left>data.right?0:1],state)
 }else if(rd.winner&&phase==='over')announce(rd.winner,state);
 if(config.features?.roundWinAlerts===false)win=null;
 const sig=JSON.stringify([data,roundText,logos,timeline,reasons,config.features?.scoreboard,timerEnabled]);
 if(sig!==priorSnapshot){dirty=true;priorSnapshot=sig}
 resolve(now);
 lastScores=[data.left,data.right];
}
function resolve(now){
 const to=state.timeout||{},features=config.features||{};
 const team=win?.team?layoutTeams.findIndex(v=>v?.id===win.team):-1;
 if(win&&!win.final&&now>=win.until)win=null;
 const automatic=win?.final?7:to.active?(to.team?2:3):win?6:
  features.bombTimer!==false&&action==='defusing'?5:
  features.bombTimer!==false&&['planting','planted'].includes(action)?4:0;
 if(automatic)manual=0;
 // MR12 live clock starts at 1:55. Re-evaluate on the game's timer
 // value, including reconnects and replay seeks. A paused packet never ages.
 const namesKey=String(state.map?.name)+':'+String(state.map?.round)+':'+String(state.round?.phase);
 if(namesKey!==namesRound){namesOverride=null;namesRound=namesKey}
 const named=namesOverride??(config.hud?.autoCollapseTeamNames===false||state.round?.phase!=='live'||
  ['warmup','intermission'].includes(state.map?.phase)||numeric(state.round?.timer?.seconds)>105);
 host.classList.toggle('sb--team-names-collapsed',!named);
 // Team-name expansion is a passive fallback. Only match events can close a manual panel.
 const id=automatic||manual||(named?1:0);
 const who=id===2?sides.indexOf(to.team):id===6||id===7?(team>=0?team:sides.indexOf(win.winner)):0;
 change(id,Math.max(0,who));
 const z=scene;
 if(id===2)z.elapsed=clamp(tacMax-numeric(to.seconds,eventSeconds(deadline,now)),0,tacMax);
 if(id===3)z.elapsed=Math.max(0,(now-technicalAt)/1000);
 if(id===4||id===5){
  const tick=performance.now();z.site=site;
  z.alertSeconds=lateRoundTime(state);
  if(z.alertAt!=null && action==='planted' && !data.reduce){
   z.releaseAt=tick;
   z.releaseFrom=fade(0,.17,(tick-z.alertAt)/1000);
  }
  if(action!=='planted' || tick-z.releaseAt>=190)z.releaseAt=null;
  z.alertAt=z.alertSeconds==null?null:(z.alertAt??tick);
  if(id===4)z.elapsed=action==='planting'?Math.min(-.001,(now-plantAt)/1000-3.2):40-eventSeconds(fuseEnd,tick);
  else{z.duration=defLength;z.elapsed=clamp(defLength-eventSeconds(defEnd,tick),0,defLength);z.startAt=eventSeconds(fuseEnd,tick)+z.elapsed}
 }


}
function render(now){
 const dt=priorFrame?Math.max(0,(now-priorFrame)/1000):0;priorFrame=now;
 if(ready&&config.features?.scoreboard!==false){
  resolve(nowMs());scene.age+=dt;advanceCount(Math.min(.08,dt));
  if(link){
   link.clock+=dt;link.amount=unit(link.clock/link.span);
   if(link.amount>=1)link=null;dirty=true
  }
  if(scene.id===8&&buyMotion){advanceBuy(dt);dirty=true}
  if((scene.id>=2&&scene.id<=5)||(!data.reduce&&scene.age-dt<([0,0,0,0,0,0,2.65,3.28,1,1.23][scene.id])))dirty=true;
  if(dirty){
   try{
    score();dirty=false;
    if(!host.classList.contains('mew-live'))host.classList.add('mew-live');
    if(canvas.dataset.mode!==String(scene.id))canvas.dataset.mode=scene.id;
    if(canvas.dataset.leftSide!==sides[0])canvas.dataset.leftSide=sides[0];
   }catch(error){
    console.error('[Mew scoreboard draw]',error);
    ready=false;host.classList.remove('mew-live');canvas.hidden=true;window.mewMatch=null;
    return
   }
  }
 }
 requestAnimationFrame(render)
}
function toggle(id){
 if(id!==6&&id!==8&&id!==9||config.features?.scoreboard===false)return;
 resolve(nowMs());
 if(scene.id>=2&&scene.id<=7)return;
 if(id===6){
  namesOverride=scene.id!==1;manual=0;
 }else manual=manual===id?0:id;
 resolve(nowMs());dirty=true
}
window.mewMatch={
 refreshResolution,setColors,setLight,
 update(s,c,m,layout){try{ingest(s,c,m,layout);ready=true}catch(err){console.error('[Mew scoreboard]',err);host.classList.remove('mew-live');ready=false}},
 win(payload){if(payload?.winner)announce(payload.winner,payload.state||state)},toggle
};
addEventListener('keydown',e=>{
 if(e.repeat||!e.ctrlKey||e.altKey||e.shiftKey||!['Digit8','Digit9'].includes(e.code)||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
 e.preventDefault();toggle(Number(e.code.slice(-1)))
});
requestAnimationFrame(render)
})();
