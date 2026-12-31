import { tr } from '../../i18n'
import {useAirLock} from '../waveDesk'
import { Crest } from './TeamPicker'
import { ChoiceMenu } from '../DesktopControls'
import { Presence } from '../Motion'
import LineupSeat from './LineupSeat'
import ArchivePicker from './ArchivePicker'
import {useMemo, useState, useRef, type CSSProperties} from 'react'
import {api, type Player, type Team} from '../../api/client'
import {Icon} from '../components'
import {ArchiveDialog, PlayerDisc} from './Md3TeamsPage'
import {byOrder, canon, matchSeats, rosterEdits, reviewSeats, reviewedEdits, nameOf, parseList, type Link, type Seat, type Side} from '../lineup'

type Props = {
  mode?: React.ReactNode
  matchId:string; local:Player[]; apply:(list:Player[])=>void
  players:Player[]; teams:Team[]; clubs:Record<Side,Team | undefined>
  links:Link[]; change:(list:Player[])=>void
}
const sides:Side[]=['CT','T']
const photo = (file:string)=>'http://localhost:3000/player-photos/'+encodeURIComponent(file)

const clubName=(team?:Team)=>team?.gameName||team?.name||tr('未分队')
const caption=(r:Link)=>r.name||r.steam
// Keep both ends of the changed part, even when two accounts share a suffix.
function accountLabel(id:string, other?:string) {
  if(!id)return tr('未绑定')
  if(id.length<=10)return id
  const peer=canon(other)
  const start=peer&&peer!==id?Array.from(id).findIndex((c,i)=>c!==peer[i]):-1
  return start>=0&&start<id.length-9
    ? (start?'…':'')+id.slice(start,start+4)+'…'+id.slice(-4)
    : '…'+id.slice(-9)
}
function Portrait({player}:{player?:Player}){
  return player?<PlayerDisc p={player} photo={photo}/>:<span className="ar-disc"><Icon>person_add</Icon></span>
}

export default function LineupDesk({mode,matchId,local,apply,players,teams,clubs,links,change}:Props) {
  const [panel,open]=useState<'paste'|'review'|'pick'|null>(null)
  const [batch,stage]=useState<Link[]>([])
  const [tab,select]=useState<Side|'both'>('both')
  const [text,write]=useState('')
  const [index,focus]=useState(0)
  const [error,fail]=useState('')
  const [note,notify]=useState('')
  const [busy,wait]=useState(false)
  const [source,setSource]=useState<'paste'|'live'>('live')
  const [pair,setPair]=useState<Record<Side,string>>({CT:'',T:''})
  const [single,setSingle]=useState<Link|null>(null)
  const reviewedPlayers=useRef<Player[]>([])
  const reviewedSession=useRef<Player[]>([])
  const quickLink=async(id:string)=>{
    if(!single||busy||!id)return
    setSingle(null)
    wait(true)
    try{
      if(links.some(row=>row.steam===single.steam)){
        const edits=rosterEdits([{...single,target:id}],players,true)
        if(!edits.length)throw Error(tr('档案已更新，请重新选择'))
        change(await api.linkRoster(matchId,true,edits))
        apply(await api.sessionPlayers(matchId))
      }else{
        // No live identity yet. Keep the pre-game choice on its seat.
        apply(await api.sessionEdit(single.steam,{baseId:id,rebind:true,matchId,patch:{},teamId:clubs[single.side]?.id,name:single.name}))
      }
      notify('')
    }catch(e){
      change(await api.refreshPlayers().catch(()=>api.peekPlayers()||players))
      notify(e instanceof Error?e.message:tr('匹配失败，请检查 Mew HUD 服务'))
    }finally{wait(false)}
  }
  const roster = (side:Side) => clubs[side]?.id?players.filter(p=>p.teamId===clubs[side]?.id):[]
  const live = links.length>0
  const temporary = (steam:string)=>local.find(p=>p.steamId===steam && p.sessionKind!=='layout')
  const found = links.filter(r=>temporary(r.steam)||r.target&&r.exact).length
  const proposed = links.filter(r=>!temporary(r.steam)&&r.target&&!r.exact).length
  const parsed=useMemo(()=>parseList(text,tab),[text,tab])
  const record=(id:string)=>players.find(p=>p.id===id)
  const changes=reviewedEdits(batch,reviewedPlayers.current,reviewedSession.current)
  const current=batch[index]
  function init(){
    fail('');notify('')
    setPair({CT:clubs.CT?.id||'',T:clubs.T?.id||''})
  }
  function pick(i:number){focus(i);fail('');open('pick')}
  function review(rows:Link[],from:typeof source){
    reviewedPlayers.current=players
    reviewedSession.current=local
    setSource(from);stage(reviewSeats(rows,local));fail('');open('review')
  }
  function fromLive(){init();review(links,'live')}
  function close(){if(!busy){open(null);fail('')}}
  function assign(target:string){
    const original=reviewSeats(matchSeats([current],reviewedPlayers.current),reviewedSession.current)[0]
    stage(batch.map((row,i)=>i===index?{...row,target,exact:original.exact&&original.target===target}:row))
    fail('')
  }
  async function commit(){
    if(!changes.length||busy)return
    fail('');wait(true)
    try{
      const saved=await api.linkRoster(matchId,source==='live',changes)
      change(saved)
      if(local.length)apply(await api.sessionPlayers(matchId))
      notify('')
      write('');open(null)
    }catch(e){
      change(await api.refreshPlayers().catch(()=>api.peekPlayers()||players))
      fail(e instanceof Error?e.message:tr('保存失败'))
    }finally{wait(false)}
  }
  const [ownLock, protect] = useState(() => localStorage.getItem('mew.desk.rosterLock') === 'yes')
  const air=useAirLock()
  const protectedRoster=air||ownLock||busy
  const issue=(r:Link)=>{
    const id=temporary(r.steam)?.sessionBaseId||r.target
    if((!temporary(r.steam)&&r.exact&&!r.target)||(id&&links.some(x=>x!==r&&(temporary(x.steam)?.sessionBaseId||x.target)===id)))return tr('重复绑定')
    return !temporary(r.steam)&&(!r.exact||!r.target)?tr('待核对'):''
  }
  const conflicts=links.filter(l=>issue(l)===tr('重复绑定'))
  const [filter,highlight]=useState(false)
  const groups=sides.map(side=>{
    const rows=links.filter(r=>r.side===side)
    const team=roster(side)
    return {side,rows,team,count:live?rows.length:team.length}
  })
  const slots=groups.reduce((s,g)=>s+g.team.length,0)+local.filter(p=>p.steamId.startsWith('slot-')).length
  const paste=()=>{init();select('both');open('paste')}
  const fill=()=>{stage(byOrder(batch,players,pair));fail('')}
  const frameTitle=panel==='paste'?tr('粘贴名单'):panel==='pick'?tr('选择档案'):tr('核对阵容')
  return <>
    <div className="ld-toolbar">{mode}
      <div className="ld-status">
        <strong>{live?tr('对局匹配'):tr('本场阵容')}</strong>
        <span className="ld-count"><span key={live?found:slots}>{live?found:slots}</span><em> / {live?links.length:10}</em></span>
        <small role="status">{note||(live?proposed?proposed+tr(' 人同名，待确认'):'':tr('等待对局'))}</small>
      </div>
      <div className="ld-actions">
        <button className="wd-check" aria-label={tr("运行诊断")} data-tip={tr("运行诊断")} onClick={()=>window.dispatchEvent(new Event('wave-health'))}><Icon>monitor_heart</Icon></button>
        {live&&links.some(issue)&&<button className="wd-warnings" aria-pressed={filter} data-tip={conflicts.length?tr('标出重复绑定'):tr('标出待核对选手')} onClick={()=>highlight(v=>!v)}><Icon>{conflicts.length?'warning':'person_search'}</Icon>{conflicts.length||links.filter(issue).length}</button>}
        <button disabled={air} className="dc-roster-lock"  aria-label={protectedRoster?tr('解锁阵容'):tr('锁定阵容')} aria-pressed={protectedRoster}
          data-tip={protectedRoster?tr('解锁阵容'):tr('锁定阵容')} onClick={()=>{
            localStorage.setItem('mew.desk.rosterLock',protectedRoster?'no':'yes')
            protect(!protectedRoster)
          }}><Icon>{protectedRoster?'lock':'lock_open'}</Icon></button>
        <button disabled={protectedRoster} onClick={paste}><Icon>content_paste</Icon>{tr("粘贴名单")}</button>
        {live&&<button className="ld-accent" disabled={protectedRoster} onClick={fromLive}><Icon>join_inner</Icon>{tr("快速匹配")}</button>}
      </div>
    </div>
    <div className="ld-squads" data-filter={filter&&links.some(issue)} onDragOver={e=>{if(protectedRoster){e.preventDefault();e.dataTransfer.dropEffect='none'}}}
      onDrop={e=>{if(protectedRoster)e.preventDefault()}}>
    {groups.map(({side,team,rows,count})=><div className={'ld-side ld-'+side} key={side} style={{'--rows':Math.max(5,count)} as CSSProperties}>
      <header><b>{side}</b>{clubs[side]&&<strong>{clubName(clubs[side])}</strong>}
        <div className="ld-ticks">{Array.from({length:Math.max(5,count)},(_,i)=>{
          const custom=temporary(rows[i]?.steam||'slot-'+side+'-'+i)
          return <i key={i} data-filled={!!custom||(live?!!rows[i]?.exact:!!team[i])} data-guess={!custom&&live&&!!rows[i]?.target&&!rows[i]?.exact}/>
        })}</div>
      </header>
      <div className="ld-rows" {...(protectedRoster?{inert:''}:{})}>
      {Array.from({length:Math.max(count,5)},(_,i)=>{
        const row=rows[i]
        const player=live?record(row?.target):team[i]
        const status=row?.exact&&player?'bound':row&&player?'suggest':player?'ready':'empty'
        const slot=row?.slot
        const n=slot!==undefined && slot>=0&&slot<10?(slot+1)%10:side==='CT'?i+1:(i+6)%10
        const steam=row?.steam||canon(player?.steamId)||'slot-'+side+'-'+i
        const temp=local.find(p=>p.steamId===steam)
        return <LineupSeat archive={{players,teams}} key={steam} steam={steam} problem={row?issue(row):undefined} matchId={matchId} number={n} side={side}
          player={player} temp={temp} teamId={clubs[side]?.id} state={temp?'bound':status} game={row?.name||''}
          apply={apply} message={notify} match={()=>setSingle({side,steam,name:row?.name||temp?.displayName||player?.displayName||tr('选手 ')+n,exact:!!row?.exact,target:temp?.sessionBaseId||player?.id||''})}/>
      })}
      </div>
    </div>)}
    </div>
    <Presence>{single&&<ArchiveDialog title={tr("选择档案")} onClose={()=>setSingle(null)}>
      <ArchivePicker players={players} teams={teams}
        seats={[{...single,team:clubs[single.side]?.id},...links.filter(r=>r.steam!==single.steam),...local.filter(p=>p.steamId!==single.steam).map(p=>({side:'',steam:p.steamId,name:p.displayName,target:p.sessionBaseId||''}))]}
        index={0} choose={id=>void quickLink(id)} back={()=>setSingle(null)}/>
    </ArchiveDialog>}</Presence>
    <Presence>{panel&&<ArchiveDialog title={frameTitle} busy={busy} onClose={close}>
      {panel==='pick'&&current?<ArchivePicker players={players} teams={teams}
        seats={batch.map(r=>({...r,target:reviewedSession.current.find(p=>p.id===r.target)?.sessionBaseId||r.target,team:pair[r.side]}))} index={index}
        choose={assign} back={()=>open('review')}/>:<>
      <div className="ld-modal" key={panel} data-step={panel}>
      {panel==='paste'&&<>
        <div className="ld-modes">{(['both','CT','T'] as const).map(s=><button key={s} aria-pressed={tab===s} onClick={()=>select(s)}>{s==='both'?tr('双方'):s+' · '+clubName(clubs[s])}</button>)}</div>
        <textarea autoFocus value={text} onChange={e=>write(e.target.value)} aria-label={tr("名单")} placeholder={tr('每行一个 SteamID，前面可加昵称\n昵称  7656119…')}/>
        <div className="ld-hint">{tab==='both'?tr('前 5 行 CT，后 5 行 T。'):''}{tr("已识别")} {parsed.seats.length} {tr("人")}</div>
        {parsed.errors.length>0&&<div role="alert">{tr("第")} {parsed.errors.join('、')} {tr("行 ID 缺失、格式错误或重复")}</div>}
        {parsed.seats.length>(tab==='both'?10:5)&&<div role="alert">{tr("名单超出本场人数")}</div>}
      </>}
      {panel==='review'&&<>
        <div className="ld-assign-teams">{sides.filter(s=>batch.some(r=>r.side===s)).map(s=>
          <div key={s}>{s}
            <ChoiceMenu label={s+tr(' 填入队伍')} disabled={busy} value={pair[s]} options={[
              {value:'',label:tr('未分队'),icon:<Crest/>},
              ...teams.filter(t=>t.id).map(t=>({value:t.id!,label:t.gameName||t.name,search:t.name,icon:<Crest team={t}/>})),
            ]} onChange={value=>{
              setPair({...pair,[s]:value})
              stage(batch.map(r=>r.side===s&&!r.exact?{...r,target:''}:r))
            }}/>
          </div>)}</div>
        <div className="ld-modes">
          <button disabled={busy} data-tip={tr("保留已关联的选手，重新建议同名档案")} onClick={()=>stage(reviewSeats(matchSeats(batch,reviewedPlayers.current),reviewedSession.current))}><Icon>restart_alt</Icon>{tr("重新识别")}</button>
          <button disabled={busy||!batch.some(r=>!r.target&&!r.exact&&pair[r.side])} onClick={()=>fill()}><Icon>format_list_numbered</Icon>{tr("按队内顺序")}</button>
        </div>
        <div className="ld-review">{sides.filter(side=>batch.some(r=>r.side===side)).map(side=>
          <section key={side} className={'ld-lane ld-'+side} aria-label={side}>{batch.map((r,i)=>{
          if(r.side!==side)return null
          const temp=reviewedSession.current.find(v=>v.id===r.target)
          const p=record(r.target)||temp
          return <button className={'ld-'+r.side} key={r.steam} onClick={()=>pick(i)} disabled={busy} data-tip={r.exact&&r.target?tr('更换匹配档案'):tr('选择档案')} data-saved={r.exact&&!!r.target}>
            <span data-tip={caption(r)+' · '+r.steam}><strong>{caption(r)}</strong><small>{r.name?accountLabel(r.steam,p?.steamId):''}</small></span>
            <Icon>{r.exact&&r.target?'swap_horiz':'arrow_forward'}</Icon><Portrait player={p}/>
            <span><strong>{p?nameOf(p):r.exact?tr('档案重复'):tr('选择档案')}</strong>
            <small data-tip={p?.steamId}>{p?temp?tr('本场临时'):r.exact?tr('已关联'):p.steamId?tr('原 ')+accountLabel(canon(p.steamId),r.steam):tr('未绑定'):tr('暂不写入')}</small></span>
          </button>
        })}</section>)}</div>
        {!changes.length&&batch.some(r=>!r.target)&&<div className="ld-hint">{tr("选择右侧档案后确认写入")}</div>}
      </>}
      {error&&<div role="alert">{error}</div>}
      </div>
      <footer>
        <button disabled={busy} onClick={()=>{fail('');if(panel==='review'&&source!=='live')open(source);else close()}}>{panel==='review'&&source!=='live'?tr('返回'):tr('取消')}</button>
        {panel==='paste'&&<button className="ar-primary" disabled={!parsed.seats.length||!!parsed.errors.length||parsed.seats.length>(tab==='both'?10:5)} onClick={()=>review(matchSeats(parsed.seats,players),'paste')}>{tr("预览匹配")}<Icon>arrow_forward</Icon></button>}
        {panel==='review'&&<button className="ar-primary" disabled={busy||!changes.length} onClick={()=>void commit()}><Icon>check</Icon>{busy?tr('保存中'):tr('写入 SteamID · ')+changes.length}</button>}
      </footer></>}
    </ArchiveDialog>}</Presence>
  </>
}
