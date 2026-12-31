import { tr } from '../../i18n'
import {useEffect,useState} from 'react'
import {api,type Team} from '../../api/client'
import {hlaeSource,resolveTeamSwatches} from '../hlaeMatchCommand'
import {SegmentedChoice} from '../primitives'
import type {SettingsModel,TeamPaletteStyle} from '../settings/model'
import './team-palette.css'

const modes = [
  ['mew','Mew','使用战队档案代表色'],
  ['cmf-2026','CMF 2026','从队标提取主色，辅色用于底板和波峰'],
  ['tonal-spot','柔和','同色系浅亮高光，降低底板彩度'],
  ['vibrant','鲜艳','高彩度血条与深色底板'],
  ['expressive','表现力','队标主色搭配对比色底板'],
  ['fruit-salad','混搭','邻近色底板，血条保留队标色相'],
] as const
type Pair=Awaited<ReturnType<typeof resolveTeamSwatches>>
type Swatches=Partial<Record<TeamPaletteStyle,Pair>>
type Props={hud:SettingsModel['hud'];onChange:(style:TeamPaletteStyle)=>void}

function Samples({pair}:{pair?:Pair}){
  return <span className="mt-samples" aria-hidden="true">{(['ct','t'] as const).map(side=>{
    const ink=pair?.[side].broadcast
    return <svg viewBox="0 0 60 30" preserveAspectRatio="none" key={side}>
      <rect width="60" height="30" fill={ink?.dark||'var(--plate)'}/>
      {ink&&<>
        <path d="M0 26C20 27 26 5 60 4V30H0Z" fill={ink.panel}/>
        <path d="M7 30C30 27 31 11 60 10V30Z" fill={ink.water}/>
        <path d="M30 30Q44 17 60 18V30Z" fill={ink.crest}/>
      </>}
    </svg>
  })}</span>
}

export function TeamPaletteChoices({hud,onChange}:Props){
  const [samples,show]=useState<Swatches>({})
  const [clubs,choose]=useState<(Team|undefined)[]>([])
  const enabled=hud.teamColorMode==='team'
  useEffect(()=>{
    if(!enabled)return
    let active=true
    async function preview(){
      const [match,teams]=await Promise.all([
        api.getActiveMatch().catch(()=>api.peekActiveMatch()),
        api.getTeams().catch(()=>api.peekTeams()||[])
      ])
      if(!active)return
      const a=teams.find(v=>v.id&&v.id===match?.teamA)
      const b=teams.find(v=>v.id&&v.id===match?.teamB)
      choose([a,b])
      // Use the same team ordering and the same cached logo seeds for all six samples.
      const source=hlaeSource({...hud,teamPaletteStyle:'cmf-2026'},a,b)
      const pairs=await Promise.all(modes.map(async ([style])=>
        [style,await resolveTeamSwatches({...source,style})] as const))
      if(active)show(Object.fromEntries(pairs))
    }
    void preview().catch(()=>{if(active)show({})})
    return ()=>{active=false}
  },[enabled])
  const selected=hud.teamPaletteStyle
  const pair=samples[selected]
  const single=selected==='cmf-2026'&&clubs.every(c=>c?.logo)&&pair&&!pair.ct.secondarySource&&!pair.t.secondarySource
  return <div className="md3e-setting-block mt-palette">
    <span>{tr("战队调色盘")}
      <small>{clubs.some(Boolean)?clubs.map((c,i)=>c?.gameName||c?.name||(i?'T':'CT')).join('　/　'):tr('阵营示例')}</small>
    </span>
    <SegmentedChoice compact tone="secondary" label={tr("战队调色盘")} value={selected} onChange={onChange}
      options={modes.map(([value,label])=>({value,label:tr(label),preview:<Samples pair={samples[value]}/>}))}/>
    <small className="mt-caption">{single?tr('未提取到辅色，使用同色系明暗层次'):tr(modes.find(([key])=>key===selected)?.[2]||'')}</small>
  </div>
}
