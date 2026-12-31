import { tr } from '../../i18n'
import { useState } from 'react'
import { MdIcon } from '../primitives'
import { ArchiveDialog } from './Md3TeamsPage'
import { LayoutThumbnail } from './LayoutArt'
import { layoutPatch, type Hud } from '../settings/layout'
import { normalizeSettings, type ComponentLayout } from '../settings/model'
import type { Typography } from '../settings/type'
import { Presence } from '../Motion'

type Layout = ComponentLayout & {typography?:Typography}
type Preset={name:string; data:Layout}
export function LayoutShelf({hud,data,load,close}:{hud:Hud;data:Layout;load:(d:Layout)=>void;close:()=>void}){
  const id='mew.layout.plans.'+hud.sideCardLayout
  const [name,type]=useState('')
  const [error,warn]=useState('')
  const [deleting,remove]=useState('')
  const [plans,update]=useState<Preset[]>(()=>{
    try{
      const list=JSON.parse(localStorage.getItem(id)||'[]')
      return list.filter((p:Preset)=>p?.name&&typeof p.name==='string'&&p.data?.scoreboard).map((p:Preset)=>{
        const current=normalizeSettings({hud:{componentLayout:p.data,typography:p.data.typography}}).hud
        return {name:p.name,data:{...current.componentLayout,typography:current.typography}}
      })
    }catch{return []}
  })
  function write(list:Preset[]){
    try{localStorage.setItem(id,JSON.stringify(list));update(list);type('');remove('');warn('')}
    catch{warn(tr('未能写入本地方案，请检查存储空间'))}
  }
  return <ArchiveDialog title={tr("布局方案")} onClose={close}>
    <form className="lp-save" onSubmit={e=>{
      e.preventDefault()
      if(!name.trim())return
      if(plans.some(p=>p.name===name.trim())){warn(tr('此名称已使用'));return}
      write([{name:name.trim(),data},...plans])
    }}>
      <input value={name} onChange={e=>{type(e.target.value);warn('')}} maxLength={36} aria-label={tr("方案名称")} placeholder={tr("为当前布局和字体命名")}/>
      <button type="submit" disabled={!name.trim()}><MdIcon>add</MdIcon>{tr("存为方案")}</button>
    </form>
    {error&&<strong role="alert">{error}</strong>}
    {plans.length>0&&<div className="lp-list">
      {plans.map(p=><div key={p.name}>
        <button onClick={()=>{load(p.data);close()}} data-tip={tr("载入编辑器")}>
          <LayoutThumbnail hud={{...hud,...layoutPatch(p.data,hud)}}/><strong>{p.name}</strong>
        </button>
        {deleting===p.name?<><button onClick={()=>remove('')}>{tr("取消")}</button>
          <button className="lp-delete" onClick={()=>write(plans.filter(t=>t!==p))}>{tr("确认删除")}</button></>:
          <button aria-label={tr('删除 ')+p.name} onClick={()=>remove(p.name)}><MdIcon>delete</MdIcon></button>}
      </div>)}
    </div>}
    <small>{hud.sideCardLayout==='vertical'?tr('竖版'):tr('横版')}{tr("侧卡 · 载入后保存布局才会更新 HUD")}</small>
  </ArchiveDialog>
}
export function ClipChooser<T>({open,close,rows,paste,title}:{open:boolean;close:()=>void;rows:{id:string;label:string;data:T}[];paste:(item:T)=>void;title:string}){
  return <Presence>{open&&<ArchiveDialog title={tr('粘贴到')+title} onClose={close}>
    <div className="lp-list">
      {rows.map((r,i)=><div key={r.id}>
        <button onClick={()=>{paste(r.data);close()}}><MdIcon>content_paste</MdIcon><strong>{r.label}</strong>{!i&&<small>{tr("最近复制")}</small>}</button>
      </div>)}
    </div>
  </ArchiveDialog>}</Presence>
}
