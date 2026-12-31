import { tr } from '../../i18n'
import { Presence } from '../Motion'
import {useRef,useState} from 'react'
import {api,type Player,type Team} from '../../api/client'
import {Icon} from '../components'
import {ArchiveDialog,PlayerDisc} from './Md3TeamsPage'
import {nameOf,type Side} from '../lineup'
import PlayerStudio,{initialFormat,patchBox} from './PlayerStudio'

const photo=(file:string)=>'http://localhost:3000/player-photos/'+encodeURIComponent(file)

async function photoData(file:File){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error(tr('请拖入 PNG、JPEG 或 WebP'))
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,1440/Math.max(img.width,img.height))
  canvas.width=Math.max(1,Math.round(img.width*scale))
  canvas.height=Math.max(1,Math.round(img.height*scale))
  const ctx=canvas.getContext('2d')!
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  img.close()
  return canvas.toDataURL('image/webp',.94)
}

type Props={
  problem?:string
  archive:{players:Player[];teams:Team[]}
  steam:string; side:Side; matchId:string; number:number; game:string; teamId?:string
  player?:Player; temp?:Player; state:string; apply:(list:Player[])=>void
  match:()=>void; message:(text:string)=>void
}

export default function LineupSeat({problem,archive,steam,side,matchId,number,game,teamId,player,temp,state,apply,match,message}:Props){
  const p=temp||player
  const custom=!!temp&&(!temp.sessionKind||temp.sessionKind==='custom')
  const resetLabel=temp?.sessionKind==='layout'?tr('还原本场构图'):temp?.sessionKind==='prepared'?tr('撤销赛前选择'):tr('撤销本场临时修改')
  const display=p?nameOf(p):game
  const [editing,edit]=useState(false)
  const [drag,hover]=useState(false)
  const [kind,setKind]=useState(initialFormat)
  const [frame,setFrame]=useState<Partial<Player>|null>(null)
  const [saving,setSaving]=useState(false)
  const cancel=useRef(false)
  const counter=useRef(0)
  const pending=useRef(Promise.resolve())
  const direct=steam.startsWith('slot-')
  function save(patch:Partial<Player>,file?:File){
    const op=pending.current.then(async()=>{
      const image=file?await photoData(file):undefined
      apply(await api.sessionEdit(steam,{matchId,patch,image,baseId:player?.id,teamId,name:game||display||'Player '+number}))
      message('')
    })
    pending.current=op.catch(e=>message(e instanceof Error&&e.message.includes('PNG')?e.message:tr('临时编辑失败，请检查图片或重启 Mew HUD 服务')))
    return op
  }
  const drop=(e:React.DragEvent)=>{
    e.preventDefault()
    counter.current=0
    hover(false)
    const file=e.dataTransfer.files[0]
    if(file)void save({...patchBox('waveFace',[0,0,98,94]),...patchBox('verticalFace',[0,0,84,90]),...patchBox('radarFace',[0,0,20,20])},file)
  }
  const title=display||tr('选手 ')+number
  const reset=async()=>{
    await pending.current
    try{apply(await api.sessionReset(steam,matchId));message('')}catch{message(tr('恢复失败'))}
  }
  const frameSave=async()=>{
    setSaving(true)
    try{if(frame&&Object.keys(frame).length)await save(frame);setFrame(null)}
    catch{message(tr('构图保存失败，请检查 Mew HUD 服务'))}
    finally{setSaving(false)}
  }
  return <div className={'ld-seat is-'+state} data-vacant={!display&&!p} data-drag={drag} data-temp={custom} data-issue={problem||undefined}
    onDragEnter={e=>{e.preventDefault();counter.current++;hover(true)}}
    onDragLeave={()=>{if(--counter.current<=0)hover(false)}}
    onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}} onDrop={drop}>
    <button className="ld-hit" aria-label={title+tr(' · 调整 HUD 构图')} data-tip={problem?problem+tr(' · 调整 HUD 构图'):tr('调整 HUD 构图 · 可拖入图片')}
      onClick={()=>{setKind(initialFormat());setFrame({})}}/>
    <span className="ld-num">{number}</span>
    {p?<PlayerDisc p={p} photo={photo}/>:<span className="ar-disc"><Icon>add_photo_alternate</Icon></span>}
    <span className="ld-person">
      {editing?<input autoFocus aria-label={tr("选手 ID")} defaultValue={display} maxLength={80}
        onFocus={e=>e.currentTarget.select()} onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape'){cancel.current=true;e.currentTarget.blur()}
          if(e.key==='Enter')e.currentTarget.blur()
        }} onBlur={e=>{
          const next=e.target.value.trim()
          if(!cancel.current&&next&&next!==display)void save({displayName:next})
          cancel.current=false;edit(false)
        }}/>:<button className="ld-nick" aria-label={title+tr(' · 编辑 ID')} data-tip={display?tr('编辑选手 ID'):tr('填入选手 ID')} onClick={()=>edit(true)}>{display?<strong>{display}</strong>:<span className="ld-id-slot">ID<Icon>edit</Icon></span>}</button>}
      {p?.teamRole&&<small>{p.teamRole}</small>}
    </span>
    <span className="ld-account">{game&&game!==display&&<strong>{game}</strong>}<small>{direct?'':steam}</small></span>
    <button disabled={!temp} aria-hidden={!temp} className="ld-reset" data-tip={resetLabel} aria-label={resetLabel} onClick={()=>void reset()}><Icon>restore</Icon></button>
    <button className="ld-state" data-tip={state==='bound'?tr('更换匹配档案'):tr('匹配选手档案')} aria-label={title+tr(' · 匹配选手档案')} onClick={match}>
      <Icon key={state}>{state==='bound'?'check':state==='suggest'?'link':'person_search'}</Icon>
    </button>
    <Presence>{frame&&<ArchiveDialog title={title} busy={saving} onClose={()=>setFrame(null)}>
      <div className="ps-root ld-frame">
        <PlayerStudio archive={archive} player={{steamId:steam,displayName:display||'Player '+number,...p,...frame}}
          photo={p?.photo?photo(p.photo):''} kind={kind} setKind={setKind} startSide={side}
          change={patch=>setFrame(old=>({...old,...patch}))} sync={null}/>
      </div>
      <footer>
        <button className="ar-primary" disabled={saving} onClick={()=>void frameSave()}><Icon>check</Icon>{tr("应用到本场")}</button></footer>
    </ArchiveDialog>}</Presence>
  </div>
}
