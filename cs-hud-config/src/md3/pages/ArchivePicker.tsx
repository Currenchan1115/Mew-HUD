import { tr } from '../../i18n'
import { ChoiceMenu } from '../DesktopControls'
import { useEffect, useRef, useState } from 'react'
import type { Player, Team } from '../../api/client'
import { Icon } from '../components'
import { nameOf } from '../lineup'
import { PlayerDisc } from './Md3TeamsPage'
import { Crest } from './TeamPicker'

export type PickSeat = {
  steam: string
  side: string
  name: string
  target: string
  locked?: boolean
  team?: string
}

type Props = {
  players: Player[]
  teams: Team[]
  seats: PickSeat[]
  index: number
  choose: (id:string)=>void
  framing?: boolean
  back: ()=>void
}

const photo = (file:string)=>'http://localhost:3000/player-photos/'+encodeURIComponent(file)
const teamName = (t?:Team)=> t?.gameName || t?.name || tr('未分队')
const norm = (s?:string)=>(s||'').normalize('NFKC').toLowerCase().trim()

export default function ArchivePicker({players,teams,seats,index,choose,back,framing=false}:Props) {
  const [scope, filter]=useState('')
  const [query, search]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)

  const current=seats[index]
  const clubs=new Map(teams.map(t=>[t.id,t]))
  const taken=new Set(seats.filter((_,i)=>i!==index).map(s=>s.target).filter(Boolean))
  const available=players.filter(p=>p.id && !taken.has(p.id))
  const preferred=current.team || players.find(p=>p.id===current.target)?.teamId
  const clubList=teams.filter(t=>t.id && available.some(p=>p.teamId===t.id))
    .sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred))
  const term=norm(query)
  const rank=(p:Player)=>p.id===current.target?0:term&&[p.displayName,p.demoName,p.steamId].some(v=>norm(v)===term)?1:preferred&&p.teamId===preferred?2:3
  const options=available.filter(p=>{
    const t=clubs.get(p.teamId)
    return (!scope || (scope==='@none'?!t:scope===p.teamId)) &&
      (!term || [p.displayName,p.demoName,p.teamRole,p.steamId,t?.name,t?.gameName].some(v=>norm(v).includes(term)))
  }).sort((a,b)=>rank(a)-rank(b))
  useEffect(()=>{
    input.current?.focus()

  },[index])
  useEffect(()=>{if(list.current)list.current.scrollTop=0},[index,scope,query])
  function reset(){search('');filter('')}
  function assign(id:string){
    choose(id)
    back()
  }
  return <div className="ap-shell">
    <div className="ap-library">
      {!framing&&<div className={'ap-who ld-'+current.side}>
        <b>{current.side||'–'}</b><strong>{current.name||current.steam}</strong>
        {current.name&&!current.steam.startsWith('slot-')&&<small>{current.steam}</small>}
      </div>}
      <div className="ap-controls">
        <label><Icon>search</Icon><input aria-label={tr("搜索选手档案")} ref={input} value={query} placeholder={tr("选手、战队、SteamID")}
          onChange={e=>search(e.target.value)} onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return
            if(e.key==='Enter'&&options.length===1) assign(options[0].id!)
            if(e.key==='ArrowDown'){e.preventDefault();list.current?.querySelector('button')?.focus()}
          }}/>
          {query&&<button aria-label={tr("清空搜索")} onClick={()=>{search('');input.current?.focus()}}><Icon>close</Icon></button>}
        </label>
        <ChoiceMenu label={tr("筛选队伍")} value={scope} onChange={filter} options={[
          {value:'',label:tr('全部战队'),icon:<Crest all/>},
          ...clubList.map(t=>({value:t.id!,label:teamName(t),search:t.name,icon:<Crest team={t}/>})),
          {value:'@none',label:tr('未分队'),icon:<Crest/>}
        ]}/>
      </div>
      <div className="ap-list" ref={list} onKeyDown={e=>{
        if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
        e.preventDefault()
        const el=e.target as HTMLElement
        const next=e.key==='ArrowDown'?el.nextElementSibling:el.previousElementSibling||input.current
        if(next instanceof HTMLElement)next.focus()
      }}>
        {options.map(p=>{
          const team=clubs.get(p.teamId)
          return <button key={p.id} onClick={()=>assign(p.id!)} aria-pressed={current.target===p.id}>
            <PlayerDisc p={p} photo={photo}/>
            <span><strong>{nameOf(p)}{p.demoName&&p.demoName!==nameOf(p)&&<em>{p.demoName}</em>}</strong><small>{p.steamId}</small></span>
            <span className="ap-club" data-tip={teamName(team)}>{teamName(team)}</span>
            <Crest team={team}/>
            <Icon>{current.target===p.id?'check_circle':'arrow_forward'}</Icon>
          </button>
        })}
        {!options.length&&<div className="ar-none">{tr("没有可用档案")}{(scope||query)&&<button onClick={reset}>{tr("清除筛选")}</button>}</div>}
      </div>
    </div>
    <div className="ap-actions">
      <button onClick={back}>{tr("返回")}</button>
      {!framing&&current.target&&<button onClick={()=>assign('')}><Icon>link_off</Icon>{tr("取消关联")}</button>}
    </div>
  </div>
}
