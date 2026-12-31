// Mew HUD radar adaptation, 2026. Includes work derived from Boltobserv (GPL-3.0).
// See THIRD_PARTY.md for provenance and changes.
(function(){
"use strict";
const styles="*{box-sizing:border-box}#hud{--map-floor:#39445e;--map-light:#d6e3ff;--rail-tint:color-mix(in srgb,var(--map-floor) 84%,#191921);--well:color-mix(in srgb,var(--map-floor) 43%,#11131e);width:100%;position:relative;font:700 1em RadarFred,MewHan,sans-serif;container-type:inline-size;isolation:isolate}\n#map{position:relative;display:block;width:100%;height:auto;filter:drop-shadow(0 .38cqw .64cqw #0c122191)}\n#rail{position:relative;display:flex;padding:1.16cqw;gap:1.1cqw;background:var(--rail-tint);border-radius:5.5cqw 5.5cqw 0 0;align-items:stretch}\n.radar{position:relative;isolation:isolate}\n.radar:before{content:\"\";position:absolute;inset:-1px 0 0;background:linear-gradient(180deg,var(--rail-tint) 0%,color-mix(in srgb,var(--rail-tint) 98%,transparent) .9%,color-mix(in srgb,var(--map-floor) 90%,transparent) 2.6%,color-mix(in srgb,color-mix(in srgb,var(--map-floor) 75%,var(--map-light)) 72%,transparent) 5.7%,color-mix(in srgb,color-mix(in srgb,var(--map-floor) 27%,var(--map-light)) 49%,transparent) 10%,color-mix(in srgb,var(--map-light) 34%,transparent) 16%,color-mix(in srgb,var(--map-light) 23%,transparent) 38%,color-mix(in srgb,var(--map-light) 11%,transparent) 64%,transparent 100%);pointer-events:none;mask-image:linear-gradient(180deg,#000 0%,transparent 48%),linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}\n.pick{height:14.5cqw;position:relative;overflow:hidden;min-width:0;flex:1;--corners:2.2cqw;border-radius:0;clip-path:inset(0 round var(--corners));mask-image:linear-gradient(#000,#000);background:var(--well);transition:flex-grow .56s cubic-bezier(.24,.84,.21,1),background .24s;isolation:isolate;display:block;padding:0}\n.pick:first-child{--corners:4.45cqw 2.2cqw 2.2cqw 4.45cqw}\n.pick:last-child{--corners:2.2cqw 4.45cqw 4.45cqw 2.2cqw}\n.pick:only-child{--corners:4.45cqw}\n.pick[aria-pressed=true]{flex-grow:3.05}\n.five .pick[aria-pressed=true]{flex-grow:4.35}\n.pick:hover{background:var(--map-floor)}\n.pick:focus-visible{outline:none}.pick:focus-visible:after{content:\"\";position:absolute;inset:0;border-radius:var(--corners);box-shadow:inset 0 0 0 3px #8cb6ff}\n.art{position:absolute;inset:-1px -2px -1px 5%;overflow:visible;background:var(--sky);z-index:-2;opacity:0;transition:opacity .18s}\n.art svg{position:absolute;height:100%;width:auto;right:0;bottom:-1px;transform:translateX(13%);transition:transform .72s cubic-bezier(.15,.82,.28,1)}\n.art:after{content:\"\";position:absolute;inset:0;background:linear-gradient(90deg,var(--sky) 52%,transparent 74%)}\n.pick[aria-pressed=true] .art{opacity:1;transition-delay:.08s}\n.pick[aria-pressed=true] .art svg{transform:translateX(0)}\n.emblem{position:absolute;left:50%;top:34%;width:8.7cqw;height:7.5cqw;transform:translate(-50%,-50%);transition:all .48s cubic-bezier(.24,.84,.21,1);display:grid;place-items:center}\n.emblem img,.emblem svg{width:100%;height:100%;object-fit:contain;display:block;position:absolute;filter:drop-shadow(0 1px 1px #11182a55)}\n.emblem img.fal{width:90%;height:95%}\n.pick[aria-pressed=true] .emblem{left:7.7cqw;top:50%;width:10.2cqw;height:9.6cqw}\n.wave{position:absolute;left:-2px;top:-2px;height:calc(100% + 4px);width:17.8cqw;z-index:-1;transform:translateX(-102%);transition:transform .32s cubic-bezier(.24,.78,.2,1)}\n.pick[aria-pressed=true] .wave{transform:none;transition-duration:.52s}\n.name{position:absolute;left:50%;bottom:8%;font-size:3.64cqw;line-height:1.12;letter-spacing:.01em;transform:translateX(-50%);color:#e2e7fa;transition:opacity .17s}\n.big{position:absolute;left:18.2cqw;top:50%;transform:translate(-10%, -50%);opacity:0;font-size:6.26cqw;color:var(--ink);letter-spacing:-.025em;transition:opacity .12s,transform .25s;line-height:1;white-space:nowrap}\n.pick[aria-pressed=true] .big{opacity:1;transform:translate(0,-50%);transition:opacity .23s .16s,transform .42s .12s cubic-bezier(.18,.8,.25,1)}\n.pick[aria-pressed=true] .name{opacity:0;transition-delay:0s}\n.pick:not([aria-pressed=true]) .name{transition-delay:.13s}\n.five .name{font-size:3.75cqw}.five .big{font-size:5.34cqw;left:15.6cqw}.five .wave{width:15.4cqw}.five .pick[aria-pressed=true] .emblem{left:6.7cqw;width:9.1cqw;height:8.7cqw}\n.five .art svg{height:calc(96% + 2px)}\n.five .art:after{background:linear-gradient(90deg,var(--sky) 54%,transparent 74%)}\n.pick:not(:only-child) .big{paint-order:stroke fill;-webkit-text-stroke:.65cqw var(--sky)}\n\n\n\n.emblem .nav,.row img.nav,#legend img.nav{filter:drop-shadow(0 0 1px #fff6b291)}\n\n.pick:not([aria-pressed=true]) .name{color:color-mix(in srgb,var(--sky) 65%,#eef1ff)}\n.pick[aria-pressed=true] .emblem{transition:left .2s cubic-bezier(.16,.8,.2,1),top .36s cubic-bezier(.2,.8,.2,1),width .32s,height .32s}\n.pick:not([aria-pressed=true]) .emblem{transition:left .32s .08s cubic-bezier(.3,.7,.2,1),top .3s,width .32s,height .32s}\n.pick[aria-pressed=true] .wave{transition-duration:.29s}\n.pick:not([aria-pressed=true]) .wave{transition-duration:.22s}\n.pick:not([aria-pressed=true]) .art{transition:opacity .13s}\n\n.pick:only-child .art:after{background:linear-gradient(90deg,var(--sky) 45%,transparent 76%)}\n.pick:only-child .big{font-size:8cqw;left:22cqw}\n/* Score strip and radar move together, keeping the scene still. */\n#hud{overflow:hidden;--rail-h:16.82cqw;--score-h:7.6cqw;--move:.38s cubic-bezier(.24,.8,.23,1)}\n#panel{transition:transform .44s cubic-bezier(.19,.84,.23,1)}\n#rail{z-index:2}\n#carriage{position:relative;transform:translateY(calc(-1 * var(--score-h)));transition:transform var(--move)}\n#hud.details #carriage{transform:translateY(0)}\n#more{height:var(--score-h);position:relative;background:var(--rail-tint);z-index:1;transition:opacity .25s}\n#more:before{content:\"\";position:absolute;inset:-1px 0 auto;height:2px;background:inherit}\n.list{display:flex;gap:1.1cqw;padding:0 1.16cqw 1.16cqw;height:100%}\n.radar:before{transition:opacity .32s ease-out}\n.radar:after{content:\"\";position:absolute;inset:0;z-index:-1;pointer-events:none;background:color-mix(in srgb,var(--map-light) 21%,transparent);border-radius:0 0 5.5cqw 5.5cqw;opacity:0;transition:opacity .31s ease-out,border-radius .21s ease-out}\n#rail,#more{visibility:visible;opacity:1;transition:opacity .13s ease-out,visibility 0s}\n#hud.tucked #rail,#hud.tucked #more{visibility:hidden;opacity:0;transition:opacity .114s .24s ease-in,visibility 0s .36s}\n#hud.tucked #panel{transform:translateY(calc(-1 * var(--rail-h)));transition:transform .407s cubic-bezier(.38,.03,.17,1)}\n#hud.tucked.details #panel{transform:translateY(calc(-1 * (var(--rail-h) + var(--score-h))))}\n#hud.tucked .radar:before{opacity:0;transition:opacity .28s .095s ease-in-out}\n#hud.tucked .radar:after{opacity:1;border-radius:5.5cqw;transition:opacity .3s .04s ease-out,border-radius .18s .26s ease-out}\n#hud.tucked #map{filter:drop-shadow(0 .36cqw .76cqw #080f20cb)}\n#map{transition:filter .34s}\n#fold{background:#384667;color:#dbe5ff}\n#fold:hover{background:#47587c}\n#open,#fold{flex:1.32}\n#hint{line-height:1.7}\n.actions button{white-space:nowrap}\n.actions #scene{flex:1.18}\n.actions #side{flex:.8}\n#hud:has(#rail:not(.five)) .row .past{font-size:4.05cqw;gap:1cqw}\n@media(prefers-reduced-motion:reduce){*::before,*::after{transition:none!important}}\n\n.pick[aria-label^=\"ancient\"] .art svg{height:calc(91% + 2px)}\n.pick[aria-label^=\"ancient\"] .art:after{background:linear-gradient(90deg,var(--sky) 61%,transparent 79%)}\n.pick[aria-label^=\"inferno\"] .art:after{background:linear-gradient(90deg,var(--sky) 61%,transparent 76%)}\n.pick[aria-label^=\"anubis\"] .art svg{height:calc(94% + 2px)}\n.pick[aria-label^=\"nuke\"] .art:after{background:linear-gradient(90deg,var(--sky) 47%,transparent 64%)}\n.paint{position:absolute;inset:0;opacity:.999;z-index:-1;pointer-events:none}\n.pick[data-map=overpass]:not(:only-child) .big{font-size:5.46cqw}\n.five .pick[data-map=overpass] .big{font-size:4.6cqw}\n.pick[data-map=overpass] .name{font-size:3.17cqw}\n.five .pick[data-map=overpass] .name{font-size:3.75cqw}\n.pick[data-map=overpass] .art:after,.pick[data-map=vertigo] .art:after{background:linear-gradient(90deg,var(--sky) 56%,transparent 75%)}\n.pick[data-map=vertigo] .art svg{height:calc(90% + 2px)}\n.pick[data-map=vertigo]:not(:only-child) .big{font-size:5.88cqw}\n.five .pick[data-map=vertigo] .big{font-size:5cqw}\n.pick[data-map=overpass] .art:after{background:linear-gradient(90deg,var(--sky) 64%,transparent 80%)}\n.pick[data-map=vertigo] .art:after{background:linear-gradient(90deg,var(--sky) 64%,transparent 78%)}\n.pick[data-map=overpass] .art svg{height:calc(92% + 2px)}\n.pick[data-map=cache] .art svg{height:calc(94% + 2px)}\n.pick[data-map=cache] .art:after,.pick[data-map=train] .art:after{background:linear-gradient(90deg,var(--sky) 46%,transparent 66%)}\n.pick[data-map=dust2] .art:after{background:linear-gradient(90deg,var(--sky) 50%,transparent 64%)}\n.pick[data-map=dust2] .art svg{height:calc(96% + 2px)}\n.pick[data-map=cache] .art:after{background:linear-gradient(90deg,var(--sky) 58%,transparent 74%)}\n.pick .emblem{mask-image:linear-gradient(to right,#000 0%,#000 57%,#000c 71%,transparent 95%);mask-repeat:no-repeat;mask-size:190% 100%;mask-position:left center}\n.pick[aria-pressed=true] .emblem{left:6.15cqw;width:16.1cqw;height:16.1cqw;top:58%;mask-position:calc(100% + 2px) center;transition:left .25s cubic-bezier(.2,.85,.2,1),top .31s,width .48s cubic-bezier(.18,.83,.22,1),height .48s cubic-bezier(.18,.83,.22,1),mask-position .28s}\n.five .pick[aria-pressed=true] .emblem{left:5.3cqw;width:14.5cqw;height:14.5cqw}\n.pick:only-child .wave{width:21cqw}\n.pick:only-child[aria-pressed=true] .emblem{left:7.4cqw;width:18.5cqw;height:18.5cqw}\n.pick:not([aria-pressed=true]) .emblem{transition:left .32s .06s cubic-bezier(.3,.7,.2,1),top .28s,width .29s,height .29s,mask-position .23s}\n.pick[aria-pressed=true] .emblem svg{width:95%;height:95%}\n.pick[aria-pressed=true] .emblem img{width:100%;height:100%;filter:none}\n\n#hud{height:auto;aspect-ratio:520/568;pointer-events:none}\n.row small{font-size:inherit}\n.emblem{color:#b5bfd6;font:700 5cqw RadarFred,MewHan}\n.row{font-family:RadarFred,MewHan}\n@media(prefers-reduced-motion:reduce){*{transition:none!important}}\n.list{display:block;position:relative}\n.stock{height:100%;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));border-radius:1.65cqw;overflow:hidden;--ct:var(--mew-ct-soft,#b2d3ff);--t:var(--mew-t-soft,#ffbcb0);--ct-base:var(--mew-ct-base,#213554);--t-base:var(--mew-t-base,#512a36);--l:var(--ct);--r:var(--t);--lb:var(--ct-base);--rb:var(--t-base);background:linear-gradient(90deg,var(--lb) 50%,var(--rb) 50%);font:700 4.12cqw/1 RadarFred,sans-serif}\n.stock[data-left=T]{--l:var(--t);--r:var(--ct);--lb:var(--t-base);--rb:var(--ct-base)}\n.stock i{display:flex;align-items:center;justify-content:center;gap:.76cqw;position:relative;color:var(--l);font-style:normal;min-width:0}\n.stock i:nth-child(n+5){color:var(--r);flex-direction:row-reverse}\n.stock i+i:before{content:\"\";position:absolute;left:-.14cqw;top:21%;height:58%;width:.28cqw;background:currentColor;opacity:.24;border-radius:1cqw}\n.stock i:nth-child(5):before{width:.63cqw;left:-.315cqw;top:0;height:100%;opacity:1;background:var(--rail-tint);border-radius:0}\n.stock svg{width:4.32cqw;height:4.32cqw;fill:currentColor}\n.stock i[data-kind=\"1\"] svg{width:4.67cqw;height:4.67cqw}\n.stock b{min-width:2.63cqw;text-align:center;color:inherit;font-weight:700}\n.stock i.zero{opacity:.56}\n.stock i.double{gap:.38cqw;font-size:3.82cqw}\n.stock i[data-kind=\"2\"] svg{width:3.94cqw;height:3.94cqw}\n#rail .past{position:absolute;inset:0 0 32%;display:flex;align-items:center;justify-content:center;gap:.7cqw;font-size:4.8cqw;line-height:1;color:#e4eafe;opacity:0;transform:translateY(1.3cqw);transition:opacity .16s ease, transform .25s ease}\n#rail .past b,#rail .past small{font-size:inherit;font-weight:700}\n#rail .past small{color:#a8b3cd}\n#rail .past em{color:#a8b3cd;font-style:normal;font-size:.78em}\n#rail.five .past{font-size:3.58cqw;gap:.26cqw}\n.details #rail .played .past{opacity:1;transform:none}\n.details #rail .played .emblem{opacity:.54;top:49%;left:50%;height:13.8cqw;width:96%;mask-image:linear-gradient(to bottom,#000 12%,#000d 45%,#0007 76%,#0002 100%);mask-size:100% 100%;mask-position:center}\n.details #rail .played .emblem img{filter:none}\n.details #rail .played :is(.past,.name){text-shadow:0 .24cqw .65cqw #121627,0 .06cqw .24cqw #121627bb}\n.details #rail .played .past small{color:#b3bfd5}\n#rail .played .emblem{transition:opacity .22s,top .3s,width .32s,height .32s}\n@media(prefers-reduced-motion:reduce){.stock *,#rail .past{transition:none!important}}\n";
const crops={"de_dust2": [111, 43, 1952, 2014], "de_overpass": [323, 28, 1872, 2048], "de_train": [230, 251, 1933, 1851], "de_vertigo": [512, 42, 1611, 2048], "de_cache": [59, 323, 1941, 1725], "de_mirage": [220, 320, 1876, 1748], "de_ancient": [131, 25, 1863, 2027], "de_anubis": [291, 51, 1777, 1981], "de_nuke": [78, 60, 1963, 1997], "de_inferno": [126, 107, 1957, 1910]};
// The 2048px source crop is centred and uniformly fitted to a 520 x 441
// scene. Share the painted extents with the camera, excluding transparent gutters.
const geometry = Object.fromEntries(Object.entries(crops).map(([name, [x,y,r,b]]) => {
 const scale = Math.min(464/(r-x), 386/(b-y));
 return [name, {scale, cx:(x+r)/2, cy:(y+b)/2, width:(r-x)*scale/5.2, height:(b-y)*scale/4.41}];
}));
// Reflected light in the viewport follows the active map, independent of team colours.
// Floor, reflected light. The raster artwork carries the separate cover and outline tones.
const mapTones={
 dust2:['#5e4d32','#fff0cd'],
 mirage:['#6a4b41','#ffe4cd'],
 inferno:['#603947','#ffdad1'],
 anubis:['#514263','#f2e3ff'],
 ancient:['#284f46','#d4f6df'],
 cache:['#424f38','#eaf5d4'],
 overpass:['#214f53','#d7f6f0'],
 train:['#3f4954','#e0edf3'],
 nuke:['#2f4770','#d5e7ff'],
 vertigo:['#474867','#e5e5ff']
};
const dec='<svg viewBox="0 0 48 48"><path fill="#d7d4fa" fill-rule="evenodd" d="M24 1Q26 1 28 3L45 20Q49 24 45 28L28 45Q24 49 20 45L3 28Q-1 24 3 20L20 3Q22 1 24 1M24 12Q22 20 12 24Q22 27 24 36Q27 27 36 24Q27 20 24 12"/></svg>';
const titles={
 dust2:['D2','#ffda99','#743d25'],
 overpass:['OVP','#a6e6e4','#174b55'],
 train:['TRN','#bcdbe4','#263c53'],
 vertigo:['VTG','#d6d8ff','#403663'],
 cache:['CAC','#d6e8ae','#2b503a'],
 ancient:['ANC','#a5e6c5','#124c41','#539988','#286358'],
 mirage:['MIR','#ffccaf','#652f38','#e39279','#a6575b'],
 anubis:['ANU','#e4d2ff','#443066','#ad8cd3','#725192'],
 inferno:['INF','#ffbcb6','#662f42','#d67d79','#95506a'],
 nuke:['NUK','#b2d6ff','#20437b','#7ba7dc','#41679c']
};
// The leading edge of each skyline drops below the lettering.
const scenes={
dust2:`
 <circle cx="67" cy="27" r="22" fill="#fff2be"/>
 <path fill="#e8a85d" d="M0 76L26 54H42V38H44V23H53V29H65V19H83V29H132V76Z"/>
 <path fill="#fff2c7" d="M34 53V35H42V26H47V16H72V39L86 46V76Z"/>
 <path fill="#7094a1" d="M48 16Q48 10 57 6L60 2L63 6Q71 9 71 16Z"/>
 <path fill="#aa693e" d="M45 16H74V20H45ZM55 33V25Q58 20 61 25V33ZM89 14L132 5V76H62V24Z"/>
 <path fill="#f3bd77" d="M64 18L132 11V76H64Z"/>
 <path fill="#fff0b9" d="M66 79V42Q66 25 94 17Q122 25 122 42V79Z"/>
 <path fill="#4a3030" d="M70 79V42Q70 29 94 22Q118 29 118 42V79Z"/>
 <path fill="#96d8e1" d="M78 76V40Q80 32 94 28Q110 32 111 41V76Z"/>
 <path fill="#ffe6a2" d="M88 77V56L96 53V49L106 47V76Z"/>
 <path fill="#5f3931" d="M70 44L84 31L90 34V77H70ZM98 34L103 31L118 44V77H98Z"/>
 <path fill="#965639" d="M73 44L85 36V76H73ZM103 36L115 44V76H103Z"/>
 <path fill="#3e2c2d" d="M70 44L87 41V46L70 49ZM101 41L118 44V49L101 46ZM70 64L87 61V66L70 69ZM101 61L118 64V69L101 66Z"/>
 <g fill="none" stroke="#ffce7e" stroke-width="3"><circle cx="82" cy="54" r="3.8"/><circle cx="106" cy="54" r="3.8"/></g>
 <path fill="#bf7144" d="M21 76V54L42 41L71 39V76ZM117 67L132 62V76H117Z"/>
 <g transform="translate(44 34) rotate(-7 16 19) scale(.95)">
  <rect width="30" height="49" rx="2" fill="#ffebbb"/>
  <path fill="#c13928" fill-rule="evenodd" d="M5 4H15Q29 4 23 15Q31 27 15 27H5ZM11 9V13H16Q20 11 16 9ZM11 18V22H17Q22 20 17 18ZM3 31H18V28L27 33L18 38V35H3Z"/>
 </g>
 <path fill="#8d5137" d="M73 13Q94 22 133 3L134 0Q98 20 73 11Z"/>`,
cache:`
 <circle cx="76" cy="27" r="22" fill="#fff4ba"/>
 <g transform="translate(67 31)" fill="none" stroke="#76906a">
  <circle r="21" stroke-width="3"/><path d="M-21 0H21M0 -21V21M-15 -15L15 15M-15 15L15 -15" stroke-width="2"/>
  <path d="M-8 29L0 0L8 29" stroke-width="3"/>
 </g>
 <path fill="#ae4d3b" d="M80 38L83 4H94L97 40Z"/>
 <path fill="#fff0cf" d="M82 10H94L95 16H82ZM81 21H95L96 27H81Z"/>
 <path fill="#577e65" d="M27 76V61L45 48V55L67 41V57H95V76Z"/>
 <path fill="#234e49" d="M37 76L65 52V39L103 19L138 32V76Z"/>
 <path fill="#59927b" d="M71 41L103 25L133 37V76H71Z"/>
 <path fill="#add19e" d="M71 41L103 25L133 37V54H71Z"/>
 <path fill="#294948" d="M70 54H136V76H70Z"/>
 <path fill="#88b3a1" d="M74 58H82V66H74ZM86 58H94V66H86ZM98 58H106V66H98ZM110 58H118V66H110Z"/>
 <path fill="#fff0bf" d="M96 16L102 30L118 31L106 42L109 57L96 49L82 57L86 41L74 31L90 30Z"/>
 <path fill="#c43832" d="M96 22L101 33L112 34L103 41L106 52L96 46L86 52L89 41L80 34L92 33Z"/>
 <path fill="#285339" d="M112 20Q108 14 119 12Q118 3 132 0V76H116L122 57L118 42Q111 49 115 28Q105 28 112 20Z"/>
 <path fill="#669743" d="M119 22Q115 10 133 6V55Q126 52 125 40Q118 41 119 22ZM81 76Q89 65 103 73Q105 62 118 66Q119 58 132 58V76Z"/>
 <path fill="#873e31" d="M30 78V59H80V78Z"/>
 <path fill="#d65a3e" d="M32 61H76V76H32Z"/>
 <path stroke="#a53d31" stroke-width="3" d="M47 63V76M55 63V76M63 63V76M71 63V76"/>`,

overpass:`
 <circle cx="92" cy="27" r="22" fill="#ebffd2"/>
 <path fill="#66b4a9" d="M38 76V61H52V47H67V38H76V44H95V32H102V26H117V37H132V76Z"/>
 <path fill="#396078" d="M87 4H90V21H87ZM85 20H92L94 48H83Z"/>
 <circle cx="88.5" cy="20" r="7" fill="#396078"/>
 <path fill="#f57969" d="M87 7H90V11H87ZM81 19H96V22H81Z"/>
 <path fill="#387c72" d="M104 34Q98 24 109 23C106 12 120 7 124 18Q132 12 136 20V42H106Z"/>
 <path stroke="#33506a" stroke-width="2.8" fill="none" d="M70 44V37L136 23M109 39V29M124 36V26M83 45V34"/>
 <path fill="#27475a" d="M50 76L66 46L134 31V76Z"/>
 <path fill="#558290" d="M37 76L76 52L132 39V76Z"/>
 <path fill="#27475a" d="M71 76C68 63 77 49 92 48C104 39 122 51 122 68V77Z"/>
 <path fill="#ea6583" d="M76 76Q72 64 82 55Q72 38 85 38Q97 37 97 50Q99 32 112 35Q126 38 114 54Q123 63 120 76Z"/>
 <g fill="#ffebcf"><ellipse cx="87" cy="47" rx="6.5" ry="7.5"/><ellipse cx="107" cy="45" rx="7.4" ry="8.4"/></g>
 <g fill="#1b3045"><circle cx="89" cy="49" r="3.4"/><circle cx="105" cy="47" r="4"/><path d="M79 77Q80 56 98 56Q116 56 117 77Z"/></g>
 <path fill="#ffe9d3" d="M84 62L89 59L90 66ZM93 57L101 56L97 64ZM104 58L111 62L105 67ZM82 77L86 69L90 77ZM105 77L110 70L114 77Z"/>
 <path fill="#2c545f" d="M52 76L64 69H75V76ZM119 76L125 63L132 68V76Z"/>`,
train:`
 <path fill="#ecf6f8" d="M21 19Q20 11 31 10Q36 -1 52 7Q66 -2 76 9Q86 8 92 21L76 25L62 19Z"/>
 <path fill="#658899" d="M18 76L42 52V38L60 28L78 40L95 32V21H103V30L117 29L135 38V76Z"/>
 <path fill="#385466" d="M25 76L41 61V50L63 40L84 48L117 31L133 40V76Z"/>
 <path fill="none" stroke="#2e475b" stroke-width="3.6" d="M86 24L77 13L94 5L111 14L103 23ZM54 54V16H58M53 19L132 5M53 28L66 18"/>
 <path fill="#21384f" d="M22 76L86 56L132 59V76Z"/>
 <path fill="#edfff4" d="M43 76L79 57H84L60 76ZM110 61H115L132 76H121Z"/>
 <path fill="#963748" d="M45 62L78 24L90 41L76 64L45 68Z"/>
 <path fill="#ffc379" d="M46 60L79 42V46L46 63Z"/>
 <path fill="#ed6b50" d="M71 59V33Q71 19 94 19Q117 19 117 33V59L111 66H77Z"/>
 <path fill="#26394f" d="M69 33Q69 18 94 18Q119 18 119 33H114L109 29H79L74 33ZM77 45V36L80 33H92V45ZM96 45V33H108L111 36V45ZM73 59H115V68H73Z"/>
 <circle cx="94" cy="25" r="4" fill="#ffedac"/>
 <path fill="#ffe0a2" d="M71 47L94 53L117 47V52L94 58L71 52Z"/>
 <path fill="#d8edf5" d="M80 33H87L80 41H77V36ZM103 33H108L98 45H96V42Z"/>
 <path fill="#12263e" d="M88 57H100V65H88Z"/>
 <g fill="#ffcf7f"><circle cx="79" cy="60" r="3"/><circle cx="109" cy="60" r="3"/></g>`,
vertigo:`
 <circle cx="76" cy="26" r="22" fill="#fff0ce"/>
 <path fill="#9599d4" d="M6 76L40 55H55V45H66V33H76V45H92V37H100V49H111V22H122V34H132V76Z"/>
 <path fill="#606ba9" d="M16 76L57 59H71V52H80V66H98V46H108V61H121V42H132V76Z"/>
 <path fill="none" stroke="#774831" stroke-width="2.8" d="M60 23L104 4L132 17M101 65V10H109V65M102 30L109 38L102 46L109 54L102 62"/>
 <path fill="#ffac3b" d="M99 67V10L105 2L111 10V67H107V14H103V67Z"/>
 <path fill="#985036" d="M65 19L132 12V22L65 27Z"/>
 <path fill="#ffb43e" d="M65 17L132 10V18L65 25Z"/>
 <path fill="#503f66" d="M115 23H132V31H115ZM89 23H104V37H89ZM74 26H83V30H74Z"/>
 <path fill="#fff0bc" d="M92 26H100V32H92Z"/>
 <path fill="none" stroke="#564370" stroke-width="2.7" d="M78 29V40L67 48M78 40L89 48"/>
 <path fill="#443b68" d="M55 47H99V55H55Z"/>
 <path fill="#ffb03b" d="M55 47H99V50H55ZM46 76L59 66H88V60H118V52H132V76Z"/>
 <path fill="#493a60" d="M34 76L55 69H90V64H122V58H132V76ZM96 60L103 60L99 67H92ZM111 60L118 60L114 67H107Z"/>`,

mirage:`
 <circle cx="79" cy="29" r="23" fill="#fff0b9"/>
 <path fill="#ec9a75" d="M0 76L24 65H43V54H51V47H60V39C60 33 66 32 70 26C73 32 80 32 80 39V49H105V36H132V76Z"/>
 <path fill="#b95348" d="M67 59V49H77V22H74V17H78V12H81L85 3L89 12H92V17H96V22H93V50H104V44H132V76H33L43 64H56V59Z"/>
 <path fill="#833947" d="M85 22H93V51L85 55Z M74 17H96V21H74Z"/>
 <path fill="#ffdc9e" d="M81 37V29Q84 23 87 29V37ZM61 76V65Q69 52 77 65V76Z"/>
 <path fill="#773341" d="M99 74Q101 48 114 27L117 28Q108 49 110 74Z"/>
 <path fill="#673042" d="M115 24C100 17 97 28 95 36L104 30L106 26L106 29L111 28Q101 34 105 45L116 29Q125 33 128 47Q134 34 122 27Q130 26 141 34Q137 17 121 22Q126 14 138 12Q121 5 117 19Q110 3 96 10L104 15L109 14L107 17Z"/>
 <path fill="#763344" d="M75 76V68H87V60H98V54H104V58H114V54H120V58H128V54H134V76Z"/>`,
ancient:`
 <circle cx="84" cy="28" r="23" fill="#e8f6b1"/>
 <path fill="#64b699" d="M2 76Q27 56 45 59Q45 49 56 50C51 41 64 37 69 40L92 48L119 30H132V76Z"/>
 <path fill="#337d69" d="M31 76V68H42V58H53V48H64V38H74V28H81V14H106V28H113V38H121V48H132V76Z"/>
 <path fill="#19584d" d="M98 14H106V28H113V38H121V48H132V76H109L98 28ZM78 12H109V18H78ZM85 22H94V30H85Z"/>
 <path fill="#74b790" d="M72 29H107V33H72ZM62 39H114V43H62ZM51 49H121V53H51ZM40 59H126V63H40Z"/>
 <path fill="#d2f0ad" d="M83 31H96L105 76H55Z"/>
 <path fill="#38836a" d="M86 35H93L96 76H65Z"/>
 <path stroke="#b2db98" stroke-width="3" d="M80 43H94M76 51H97M72 59H98M67 67H100"/>
 <path fill="#104f43" d="M23 76Q26 66 47 69L40 58Q53 59 57 70L63 65L62 76ZM132 76H93Q90 65 107 66Q95 60 96 51Q109 52 114 61Q112 43 130 37L123 58L132 52ZM110 0Q113 12 121 14L118 4Q130 29 132 29V0Z"/>
 <path fill="none" stroke="#165d49" stroke-width="3" d="M128 5Q114 44 130 37"/>`,
nuke:`
 <path fill="#ebf5ff" d="M22 18Q22 12 31 12Q36 1 51 6Q59 -2 73 7Q85 5 84 18ZM69 28Q69 21 81 21Q89 9 102 17Q111 18 111 28Z"/>
 <path fill="#598dc9" d="M30 76Q54 46 47 20H75Q68 46 91 76ZM74 76Q91 53 86 30H109Q103 51 120 76Z"/>
 <path fill="#3867aa" d="M63 20H75Q68 46 91 76H70Q57 48 63 20M44 19H78V24H44ZM83 29H112V34H83Z"/>
 <path fill="#2e578d" d="M109 72L113 6H124L128 72Z"/>
 <path fill="#eaf2ff" d="M112 12H125V18H112ZM111 24H126V30H111Z"/>
 <path fill="#244979" d="M0 76L27 65H39V54H56V61H77V53H123V45H132V76Z"/>
 <rect fill="#3063a5" x="66" y="32" width="45" height="55" rx="9"/>
 <path fill="#204072" d="M99 32Q111 32 111 43V76H99ZM63 40H114V44H63Z"/>
 <g fill="#e6f6ff" transform="translate(87 58)">
  <circle r="3.4"/>
  <path id="blade" d="M-14 0A14 14 0 0 1-7 -12.12L-3 -5.2A6 6 0 0 0-6 0Z"/>
  <use href="#blade" transform="rotate(120)"/><use href="#blade" transform="rotate(240)"/>
 </g>`,
inferno:`
 <circle cx="105" cy="29" r="22" fill="#ffe2ad"/>
 <path fill="#d86e64" d="M13 76L43 57L63 62V46L84 36L106 45L127 31L140 37V76Z"/>
 <path fill="#b55454" d="M74 66V23H95V66Z"/>
 <path fill="#853954" d="M69 23L84 3L100 23ZM90 25H95V62H90ZM72 42H97V46H72Z"/>
 <path fill="#ffdeb5" d="M80 38V31Q84 24 88 31V38Z"/>
 <path fill="#80344d" d="M48 76Q50 62 56 62L71 63V76ZM111 61Q108 43 117 25Q125 40 121 53L132 39V76Z"/>
 <path fill="#9d4054" d="M19 76L52 65L68 69L99 60L134 65V76Z"/>
 <g transform="translate(-1 -4)">
  <path fill="#b52e45" d="M93 42C85 34 92 30 96 34C96 25 104 27 103 34C112 29 113 39 104 44ZM91 49C83 57 96 61 97 50Z"/>
  <path fill="#fff0d2" d="M91 47Q92 37 100 39Q107 40 107 49L112 52Q122 52 126 43Q134 60 120 65Q119 72 110 74L111 82H96L97 73Q82 68 91 47Z"/>
  <path fill="#f39b60" d="M92 44L82 49L92 51Z"/>
  <circle fill="#632942" cx="98" cy="46" r="2.4"/>
  <path fill="#f8bb87" d="M99 57Q111 62 118 56Q113 72 102 66Q96 63 99 57Z"/>
 </g>`,
anubis:`
 <circle cx="88" cy="29" r="24" fill="#fff0c9"/>
 <path fill="#b497d7" d="M5 76L66 26L107 76Z"/>
 <path fill="#8862b0" d="M66 26L73 76H106ZM34 76L85 42L125 76Z"/>
 <path fill="#a07bc8" d="M112 76L115 20L120 11L125 20L128 76Z"/>
 <path fill="#6e4b95" d="M120 11L125 20L128 76H120Z"/>
 <path fill="#453067" d="M70 76L82 55L78 48L63 46L59 40L76 35L82 25L80 6Q89 10 91 24L103 3Q109 20 100 32L104 47L122 76Z"/>
 <path fill="#9773bd" d="M93 27L102 12Q102 21 97 28ZM97 34L101 52L115 75H100L92 42Z"/>
 <path fill="#ffdfac" d="M78 36L89 32Q85 40 78 36ZM81 55L100 47L102 52L79 61ZM76 65L105 55L108 60L73 71Z"/>
 <path fill="#573a80" d="M0 76L35 68H61L66 72H85L97 76H132V78Z"/>`
};
function art(k){
 return '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 132 76">'+scenes[k]+'</svg>'
}

const wave='<svg class="wave" viewBox="0 0 90 76" preserveAspectRatio="none"><path fill="#191e30" opacity=".22" d="M0 0H82C63 30 104 44 73 76H0Z"/><path fill="var(--well)" d="M0 0H73C58 29 96 48 64 76H0Z"/></svg>';

const clockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12L16 14.5"/></svg>';
const effectSVG={
 smoke:`<svg viewBox="0 0 40 40" preserveAspectRatio="none" aria-hidden="true">
 <path fill="currentColor" fill-opacity=".86" d="M11 5Q19-3 28 4Q38 5 38 16Q43 24 35 31Q32 39 22 38Q13 42 7 34Q-2 30 2 20Q0 9 11 5Z"/>
 <path class="smoke-wind" fill="none" stroke="#222c46" stroke-width="3.2" stroke-linecap="round" d="M9 20H21a4.1 4.1 0 1 0-3.9-5.4M14 26h12q4.4 0 4.4-4.4"/>
 <g class="smoke-pie" opacity="0">
   <circle cx="20" cy="20" r="13.5" fill="#1b253d"/>
   <circle class="smoke-remaining" cx="20" cy="20" r="5" transform="rotate(-90 20 20)" fill="none" stroke="currentColor" stroke-width="10" pathLength="100" stroke-dasharray="100 100"/>
 </g>
 </svg>`,
 flame:`<img src="group3/assets/portrait-fire.gif" alt="" draggable="false">`
};

// Paired counts follow the physical scoreboard sides. Only carried utility counts.
const inventoryGlyphs=[
 '<path d="M6 20A5.5 5.5 0 0 1 5 9.1a7.2 7.2 0 0 1 13.8.9A5 5 0 0 1 18 20Z"/><path d="M5 14h6a2.1 2.1 0 1 0-2-2.8M10 17h5.5a2 2 0 0 0 2-2" fill="none" stroke="#343649" stroke-width="1.85" stroke-linecap="round"/>',
 '<path fill-rule="evenodd" d="M.4 12Q4.6 3.7 12 3.7T23.6 12Q19.4 20.3 12 20.3T.4 12ZM12 5.8C11 10 9.9 11 5.8 12C9.9 13 11 14 12 18.2C13 14 14.1 13 18.2 12C14.1 11 13 10 12 5.8Z"/>',
 '<path fill-rule="evenodd" d="M11 .8C17 4 18 8 17 11.2c1.5-.7 2.5-2.8 2.7-3.4 1.7 2.6 2.8 5.7 1.6 9.1C18.5 25 6 25 2.9 17.1 1.7 14 2.7 10.4 5 8c.1 2 1.3 3.3 2.1 3.6C6.8 6.1 12 5.3 11 .8ZM12 12c.5 3-3.8 4-3 7.1.7 3.2 5.7 3.2 6.3-.2.3-2.4-1.5-5.4-3.3-6.9Z"/>',
 '<path d="M7 1H15Q16 1 16.8 2L21 6.3L22 13C22.2 15 20.1 15.2 19.6 13.6L18.6 7.9L15.1 4.3H14V7a8.2 8.2 0 1 1-6 0V4.3H7Q5.8 4.3 5.8 3V2.2Q5.8 1 7 1Z"/>'
];
function countStock(players){
 const stock={CT:null,T:null};
 for(const p of players||[]){
  if(!p||!['CT','T'].includes(p.team))continue;
  const alive=p.isAlive!==false&&p.hp!==0;
  if(alive&&!Array.isArray(p.grenades))continue;
  const totals=stock[p.team]??=[0,0,0,0];
  if(!alive)continue;
  for(const item of p.grenades){
   const kind=item?.type||item?.name;
   const k=kind==='smokegrenade'?0:kind==='flashbang'?1:['molotov','incgrenade','firebomb'].includes(kind)?2:kind==='hegrenade'?3:-1;
   if(k>=0)totals[k]+=Math.min(k===1?2:1,Math.max(1,Math.floor(Number(item.count)||1)));
  }
 }
 return stock;
}
function renderStock(list,stock,left){
 let strip=list.querySelector('.stock');
 if(!strip){
  strip=document.createElement('div');strip.className='stock';
  strip.innerHTML=[0,1,2,3,3,2,1,0].map(k=>'<i data-kind="'+k+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+inventoryGlyphs[k]+'</svg><b></b></i>').join('');
  list.replaceChildren(strip);
 }
 const order=left==='T'?['T','CT']:['CT','T'];
 strip.dataset.left=left;
 for(let j=0;j<8;j++){
  const cell=strip.children[j],num=cell.lastElementChild;
  const n=stock[order[j<4?0:1]]?.[j<4?j:7-j]??'–';
  if(num.textContent===String(n))continue;
  num.textContent=String(n);
  cell.classList.toggle('zero',n===0||n==='–');
  cell.classList.toggle('double',n>=10);
 }
 strip.setAttribute('aria-label',['烟','闪','火','雷'].map((name,j)=>name+' '+order.map(s=>s+' '+(stock[s]?.[j]??'–')).join(' / ')).join('，'));
}
function mapResult(card,values){
 const key=values?values.join('–'):'';
 if((card.dataset.result||'')===key)return;
 card.dataset.result=key;
 card.classList.toggle('played',!!values);
 card.querySelector('.past')?.remove();
 if(!values)return;
 const score=document.createElement('span');score.className='past';
 values.forEach((v,j)=>{
  if(j){const sep=document.createElement('em');sep.textContent='–';score.append(sep)}
  const num=document.createElement(v>=values[1-j]?'b':'small');
  num.textContent=String(v);score.append(num);
 });
 card.append(score);
}
function mount(host){
 const surface=host.querySelector('.md3-radar__surface');
 if(surface.shadowRoot)return surface._mew;
 const root=surface.attachShadow({mode:'open'});
 const view=surface.querySelector('.md3-radar__viewport');
 view.slot='viewport';
 const stockOnlyStyles=`
 :host-context(body.hud-light) #hud{
   --rail-tint:color-mix(in oklab,var(--map-light) 64%,#fff);
   --well:color-mix(in oklab,var(--map-light) 48%,#fff)
 }
 :host-context(body.hud-light) .radar:before{
   background:linear-gradient(var(--rail-tint),color-mix(in srgb,var(--map-light) 45%,transparent) 12%,transparent 93%)
 }
 :host-context(body.hud-light) .pick:not([aria-pressed=true]) .name{
   color:color-mix(in oklab,var(--ink) 60%,#16182a)
 }
 :host-context(body.hud-light) .emblem,
 :host-context(body.hud-light) #hud #rail .pick .past {color:#1e2234}
 :host-context(body.hud-light) #hud #rail .pick .past :is(em,small){color:#505165}
 :host-context(body.hud-light) .details #rail .played .emblem{opacity:.2}
 :host-context(body.hud-light) .details #rail .played :is(.past,.name){text-shadow:none}
 :host-context(body.hud-light) .stock{
   --ct:var(--day-ct-ink);--t:var(--day-t-ink);--ct-base:var(--day-blue);--t-base:var(--day-coral)
 }
 #hud.stock-only #panel{transform:translateY(calc(-1 * var(--rail-h)));transition:transform .407s cubic-bezier(.38,.03,.17,1)}
 #hud.stock-only #rail{opacity:0;visibility:hidden;transition:opacity .12s .22s ease-in,visibility 0s .36s}
 #hud.stock-only #more{border-radius:3.3cqw 3.3cqw 0 0;overflow:hidden}
 #hud.stock-only .list{padding:0 0 .84cqw}
 #hud.stock-only .stock{border-radius:3.3cqw 3.3cqw 1.65cqw 1.65cqw}
 @media(prefers-reduced-motion:reduce){#hud.stock-only #panel,#hud.stock-only #rail{transition:none}}
 `;
 root.innerHTML='<style>'+styles+stockOnlyStyles+'</style><div id="hud"><div id="panel"><div id="rail"></div><div id="carriage"><div id="more"><div class="list"></div></div><div class="radar"><slot name="viewport"></slot></div></div></div></div>';
 const rail=root.getElementById('rail'),list=root.querySelector('.list'),hud=root.getElementById('hud');
 let details=false,last='',structure='';
 function full(){details=true;hud.classList.add('details')}
 function collapse(hidden){hud.classList.remove('stock-only');hud.classList.toggle('tucked',hidden)}
 function stockOnly(){full();hud.classList.remove('tucked');hud.classList.add('stock-only')}
 function schedule(){
  details=hud.classList.contains('stock-only')||host.classList.contains('is-map-bar-collapsed')||!details;
  hud.classList.toggle('details',details);
  window.md3Radar.setMapBarCollapsed(false);
 }
 const clean=name=>String(name||'').split('/').pop().toLowerCase().replace(/^de_/,'').replace(/[^a-z0-9_]/g,'').slice(0,24);
 function update(m,state,liveMap){
  const live=clean(liveMap),team=m.teamLogos||{},sides=m.sideTeamIds||{};
  const source=m.maps?.length?m.maps:(m.mapPool||[]).map(mapName=>({mapName}));
  const maps=source.slice(0,5).map(x=>({...x,key:clean(x?.mapName)}));
  if(!maps.length)maps.push({key:live});
  let idx=live?maps.findIndex(x=>x.key===live):-1;
  if(idx<0){
   idx=Math.max(0,Math.min(maps.length-1,Number(m.currentMapIndex)||0));
   if(live&&live!==maps[idx].key)maps[idx]={key:live}
  }
  const a=m.teamA||sides.CT,b=m.teamB||sides.T;
  const left=m.displayLeft&&m.displayLeft===sides.T?'T':'CT';
  const stock=countStock(state.players);
  const layout=JSON.stringify([maps.map(x=>[x.key,x.pickedBy]),a,b,team[a],team[b]]);
  const signature=JSON.stringify([layout,idx,left,stock,maps.map(x=>[x.scoreA,x.scoreB])]);
  if(signature===last)return;
  last=signature;
  const current=maps[idx]?.key;
  if(hud.dataset.tone!==current){
   hud.dataset.tone=current;
   const [floor,light]=Object.hasOwn(mapTones,current)?mapTones[current]:['#39445e','#d6e3ff'];
   hud.style.setProperty('--map-floor',floor);
   hud.style.setProperty('--map-light',light);
  }
  function mark(parent,id){
   const src=id&&team[id];
   if(src){
    const img=document.createElement('img');img.src=src;img.alt='';
    img.onerror=()=>{img.replaceWith(document.createTextNode(id===a?'A':'B'))};
    parent.append(img)
   }else if(id)parent.append(id===a?'A':'B');
   else parent.insertAdjacentHTML('beforeend',dec)
  }
  if(structure!==layout){
   structure=layout;rail.replaceChildren();
   rail.className=maps.length>3?'five':'';
   maps.forEach(({key:k,pickedBy},i)=>{
    const name=k.toUpperCase()||'TBD',spec=Object.hasOwn(titles,k)?titles[k]:[name.slice(0,3),'#b3c6ee','#1a3354'];
    const card=document.createElement('div');card.className='pick';card.dataset.map=k;card.setAttribute('aria-label',k);
    card.style.setProperty('--sky',spec[1]);card.style.setProperty('--ink',spec[2]);
    card.innerHTML='<span class="paint"><span class="art">'+(Object.hasOwn(scenes,k)?art(k):'')+'</span>'+wave+'</span><span class="emblem"></span><span class="name"></span><span class="big"></span>';
    const emblem=card.querySelector('.emblem');
    const pick=String(pickedBy||'').toLowerCase();
    if(pick==='teama'||pick==='teamb')mark(emblem,pick==='teama'?a:b);
    else if(pick==='decider'||(k&&i===maps.length-1))mark(emblem,null);
    else emblem.textContent='?';
    card.querySelector('.name').textContent=maps.length>3||name.length>8?spec[0]:name;
    card.querySelector('.big').textContent=name.length>8?spec[0]:name;
    rail.append(card);
   })
  }
  maps.forEach((map,i)=>{
   const card=rail.children[i];
   card.setAttribute('aria-pressed',i===idx);
   const values=[Number(map.scoreA)||0,Number(map.scoreB)||0];
   // Scores in the match editor are always recorded A/B. Keep the picker first.
   if(String(map.pickedBy||'').toLowerCase()==='teamb')values.reverse();
   mapResult(card,i<idx&&values.some(Boolean)?values:null);
  });
  renderStock(list,stock,left);
 }
 function project(value,axis,name){
  const box=geometry[name];
  if(!box||!Number.isFinite(value))return value;
  return axis==='x'?50+(value*20.48-box.cx)*box.scale/5.2:50+(value*20.48-2048+box.cy)*box.scale/4.41;
 }
 const instance={schedule,full,stockOnly,update,collapse,project,has:name=>Object.hasOwn(geometry,name),effectSVG};
 surface._mew=instance;
 window.addEventListener('keydown',e=>{
  if(!e.repeat&&e.ctrlKey&&!e.altKey&&!e.shiftKey&&e.code==='Digit7'&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){e.preventDefault();window.md3Radar.toggleSchedule()}
 });
 return instance
}
if (typeof window !== "undefined") window.MewRadarUI={mount,geometry};
if (typeof module === "object" && module.exports) module.exports={geometry};
})();
