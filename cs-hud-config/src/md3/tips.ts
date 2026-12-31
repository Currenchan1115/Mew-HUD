import {tr} from '../i18n'
import type {AIAnalysisSnapshot,TipCopy,TipKind} from '../api/client'
export type Draft=TipCopy & {enabled:boolean}
export type Desk={rows:Draft[];selected:string;library:TipCopy[]}
export const styles:Record<TipKind,[string,string,string]>={
  news:['播报','campaign','比赛播报'],stats:['数据','bar_chart','数据看点'],
  player:['选手','my_location','选手焦点'],tactic:['战术','route','战术观察']
}
export const storageKey='mew.tips.studio.1'
export const id=()=>crypto.randomUUID()
export function draft(kind:TipKind='news',title='',body=''):Draft{
  return {id:id(),kind,title,body,seconds:8,enabled:false}
}
export function copyOf({id,kind,title,body,seconds}:TipCopy):TipCopy {
  return {id,kind,title:title.trim()||'Tips',body:body.trim().replace(/\s+/g,' '),seconds}
}
export function selectedTips(rows:Draft[]){
  return rows.filter(r=>r.enabled&&r.body.trim()).slice(0,6).map(copyOf)
}
export function sameCopy(a:TipCopy,b:TipCopy){
  const x=copyOf(a),y=copyOf(b)
  return x.seconds===y.seconds&&x.body===y.body
}
export function restore():Desk{
  try{
    const value=JSON.parse(localStorage.getItem(storageKey)||'null') as Desk
    const valid=(r:TipCopy)=>typeof r.id==='string'&&Object.prototype.hasOwnProperty.call(styles,r.kind)&&[5,8,12].includes(r.seconds)&&
      typeof r.title==='string'&&r.title.length<=10&&typeof r.body==='string'&&r.body.length<=48
    if(value.rows.length&&value.rows.every(valid)&&value.library.every(valid))return value
  }catch{}
  const first=draft()
  return {rows:[first],selected:first.id,library:[]}
}
export const presets=[
  draft('news','Mirage 的旧名','Mirage 的前身叫 cpl_strike，最初是为 CPL 赛事制作的地图。'),
  draft('tactic','手雷破烟','手雷在烟雾中爆炸时，烟雾会短暂散开。'),
  draft('stats','拆弹器','拆包需要 10 秒，带拆弹器只需 5 秒。'),
  draft('news','CS 初代','1999 年，初代 CS 以《半衰期》模组的形式发布。')
]
// Labels belong to the console. Keep source text out of translation when a
// draft is copied, stored, previewed in the HUD, or sent to the broadcast.
const descriptions=new WeakMap<TipCopy,()=>string>()
export function sourceLabel(item:TipCopy) {
  const describe=descriptions.get(item)
  if(describe)return {title:tr(item.title),body:describe()}
  if(presets.some(p=>p===item))return {title:tr(item.title),body:tr(item.body)}
  return item
}
export function suggestions(s:AIAnalysisSnapshot|null) {
  if(!s||!s.match.roundsPlayed||s.collection?.status==='waiting')return []
  const rows:Draft[]=[]
  const add=(kind:TipKind,title:string,body:string,describe:()=>string)=>{
    const item=draft(kind,title,body)
    descriptions.set(item,describe)
    rows.push(item)
  }
  const player=(key:'kills'|'mvps'|'assists',title:string,unit:string)=>{
    if(s.players.length!==10||s.players.some(p=>p[key]==null||!Number.isFinite(Number(p[key]))))return
    const best=Math.max(...s.players.map(p=>Number(p[key])))
    const leaders=s.players.filter(p=>Number(p[key])===best)
    if(best<=0||leaders.length>2||leaders.some(p=>!p.name))return
    const names=leaders.map(p=>p.name).join(' 和 ')
    const tied=leaders.length===2
    const body=names+(tied?' 各有 ':' ')+best+unit+(tied?'，并列全场第一。':'，全场最多。')
    if(body.length<=48)add(key==='kills'?'player':'stats',title,body,()=>{
      const a=leaders[0].name,b=leaders[1]?.name
      if(key==='kills')return tied?tr('{0} 和 {1} 各有 {2} 次击杀，并列全场第一。',a,b,best):tr('{0} {1} 次击杀，全场最多。',a,best)
      if(key==='mvps')return tied?tr('{0} 和 {1} 各有 {2} 次回合 MVP，并列全场第一。',a,b,best):tr('{0} {1} 次回合 MVP，全场最多。',a,best)
      return tied?tr('{0} 和 {1} 各有 {2} 次助攻，并列全场第一。',a,b,best):tr('{0} {1} 次助攻，全场最多。',a,best)
    })
  }
  if(s.players.length===10){
    const leader=[...s.players].sort((a,b)=>Number(b.kills)-Number(a.kills))[0]
    const team=s.players.filter(p=>p.side===leader.side)
    const total=team.reduce((sum,p)=>sum+Number(p.kills),0)
    const share=Math.round(100*Number(leader.kills)/total)
    const body=leader.name+' 拿到全队 '+total+' 次击杀中的 '+leader.kills+' 次，占 '+share+'%。'
    if(leader.name&&team.length===5&&team.every(p=>p.kills!=null)&&total>=12&&share>=35&&body.length<=48)
      add('player','击杀占比',body,()=>tr('{0} 拿到全队 {1} 次击杀中的 {2} 次，占 {3}%。',leader.name,total,leader.kills,share))
    const support=[...s.players].sort((a,b)=>Number(b.assists)-Number(a.assists))[0]
    const assists=support.name+' 有 '+support.assists+' 次助攻，比击杀多 '+(Number(support.assists)-Number(support.kills))+' 次。'
    if(support.name&&support.kills!=null&&Number(support.assists)>=5&&Number(support.assists)>Number(support.kills)&&assists.length<=48)
      add('stats','助攻与击杀',assists,()=>tr('{0} 有 {1} 次助攻，比击杀多 {2} 次。',support.name,support.assists,Number(support.assists)-Number(support.kills)))
  }
  player('kills','击杀',' 次击杀')
  player('mvps','回合 MVP',' 次回合 MVP')
  player('assists','助攻',' 次助攻')
  const {CT,T}=s.teams
  if(CT?.name&&T?.name&&Number.isFinite(CT.score)&&Number.isFinite(T.score)&&CT.score+T.score>0){
    const line=CT.name+' '+CT.score+' : '+T.score+' '+T.name
    if(line.length<=48)add('stats','当前比分',line,()=>line)
  }
  return rows
}
