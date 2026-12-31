export const groups = [
  ['计分板',['score','timer','team','board']],
  ['选手',['name','health','slot','money','stats']],
  ['转播',['feed','radar','table','tips','music']],
] as const
export const labels={
  all:['全局字体','Aa  01  中'],score:['比分','12 : 08'],timer:['计时','01:45'],team:['队名','Falcons'],
  board:['回合与面板','ROUND 12'],name:['选手 ID','m0NESY'],health:['血量与伤害','100  −26'],
  slot:['选手序号','1 2 3 4 5'],money:['经济','$16,000'],stats:['战绩与弹药','24 / 90'],
  feed:['击杀信息','ZywOo'],radar:['地图栏与标记','Mirage  A'],table:['战绩板','ADR  96.2'],
  tips:['Tips 与赛事','首杀  4 次'],music:['音乐浮窗','Afterglow']
} as const
export type Role=keyof typeof labels
export type Typeface={face:string;size:number;x:number;y:number;auto:boolean}
export type Typography=Partial<Record<Role,Typeface>>
export const builtin=[
  ['fredoka','Fredoka','assets/mew-match/fredoka.woff2'],['quick','Quicksand','assets/fonts/Quicksand-Variable.ttf'],
  ['barlow','Barlow Condensed','fonts/BarlowCondensed-Black.ttf'],['archivo','Archivo Black','fonts/ArchivoBlack-Regular.ttf'],
  ['league','League Gothic','fonts/LeagueGothic-Variable.ttf'],['bebas','Bebas Neue','fonts/BebasNeue-Regular.ttf'],
  ['comfort','Comfortaa','fonts/Comfortaa-Variable.ttf'],['han','霞鹜 975 SC','assets/mew-match/lxgw975-sc-700.woff2']
].map(([id,name,path])=>({id,name,path}))
export const standard:Typeface={face:'original',size:100,x:0,y:0,auto:true}
export const isAsset=(id:string)=>/^[a-f0-9]{64}\.(ttf|otf|woff2?)$/.test(id)
export function normalizeType(input:unknown):Typography{
  const result:Typography={}
  const n=(v:unknown,min:number,max:number,def:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):def
  for(const key of Object.keys(labels) as Role[]){
    const p=(input as Typography)?.[key]
    if(!p||typeof p.face!=='string'||!(p.face==='original'||isAsset(p.face)||builtin.some(b=>b.id===p.face)))continue
    result[key]={face:p.face,auto:p.auto!==false,size:n(p.size,65,135,100),x:n(p.x,-12,12,0),y:n(p.y,-12,12,0)}
  }
  return result
}
