import { tr } from '../../i18n'
import {useEffect,useRef,useState} from 'react'
import {MdIcon} from '../primitives'
import {builtin,groups,isAsset,labels,normalizeType,standard,type Role,type Typography,type Typeface} from '../settings/type'
import './layout-type.css'

type FileInfo={id:string;name:string}
const family=(id:string)=>'WaveUI_'+id.replace(/\./g,'_')
// The console enforces its UI family with !important. Override only the sample glyphs.
const sampleFace=(id:string)=>(node:HTMLElement|null)=>{
  if(node)node.style.setProperty('font-family',id==='original'?'var(--font-ui)':family(id)+',var(--font-ui)','important')
}
const used=(value:Typography)=>[...new Set(Object.values(value).map(v=>v.face).filter(isAsset))]
const enc=(bytes:Uint8Array)=>{
  let str=''
  for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(str)
}
async function install(name:string,bytes:Uint8Array){
  if(!window.umaAPI?.addHudFont)throw Error(tr('请在桌面端导入字体'))
  if(bytes.length>24*1024*1024)throw Error(tr('单个字体不能超过 24 MB'))
  await new FontFace('WaveVerify',bytes as Uint8Array<ArrayBuffer>).load()
  return window.umaAPI.addHudFont(name,bytes)
}
export function useFontShelf(value:Typography,base:Typography,open:boolean){
  const [files,list]=useState<FileInfo[]>([])
  const [urls,update]=useState<Record<string,string>>({})
  const loaded=useRef(new Map<string,{url:string;face:FontFace}>())
  const [error,warn]=useState('')
  useEffect(()=>{
    let live=true
    window.umaAPI?.listHudFonts?.().then(v=>{if(live)list(v)}).catch(()=>warn(tr('字体库读取失败')))
    return ()=>{
      live=false
      for(const {url,face} of loaded.current.values()){document.fonts.delete(face);if(url.startsWith('blob:'))URL.revokeObjectURL(url)}
      loaded.current.clear()
    }
  },[])
  const ids=[...new Set([...used(value),...used(base)])].sort().join(',')
  useEffect(()=>{
    let live=true
    const load=async(id:string,path?:string)=>{
      if(loaded.current.has(id))return
      try{
        const url=path?'./layout-hud/'+path:URL.createObjectURL(new Blob([new Uint8Array(await window.umaAPI!.readHudFont(id))]))
        const face=new FontFace(family(id),'url('+JSON.stringify(url)+')')
        try{await face.load()}catch(err){if(!path)URL.revokeObjectURL(url);throw err}
        if(!live){if(!path)URL.revokeObjectURL(url);return}
        loaded.current.set(id,{url,face})
        document.fonts.add(face)
        if(!path)update(prev=>({...prev,[id]:url}))
      }catch{if(live)warn(tr('部分字体不可用，已回退原字体'))}
    }
    warn('')
    if(open)builtin.forEach(f=>void load(f.id,f.path))
    ids.split(',').filter(Boolean).forEach(id=>void load(id))
    return ()=>{live=false}
  },[ids,open,files])
  return {files,urls,error,add:(file:FileInfo)=>list(prev=>[file,...prev.filter(f=>f.id!==file.id)])}
}
type Props={
  shelf:ReturnType<typeof useFontShelf>;value:Typography;role:Role|null;choose:(r:Role|null)=>void
  change:(v:Typography,group?:string)=>void;notice:(text:string,error?:boolean)=>void
}
export function LayoutType({shelf,value,role,choose,change,notice}:Props){
  const [picker,pick]=useState(false)
  const [proof,editProof]=useState('')
  const [query,search]=useState('')
  const [pending,wait]=useState(false)
  const group=useRef(0)
  const upload=useRef<HTMLInputElement>(null)
  const scheme=useRef<HTMLInputElement>(null)
  const key=role||'all'
  const entry=value[key]||value.all||standard
  const files=[...shelf.files,...builtin]
  const title=(id:string)=>id==='original'?tr('原版字体'):files.find(f=>f.id===id)?.name||tr('字体缺失')
  const set=(part:Partial<Typeface>,group='')=>change({...value,[key]:{...entry,...part}},group&&'type:'+key+group)
  const reset=()=>{
    const next={...value}
    delete next[key]
    change(next)
  }
  useEffect(()=>{pick(false);search('');editProof('')},[role])
  const run=async(fn:()=>Promise<void>)=>{
    wait(true)
    try{await fn()}catch(err){notice(err instanceof Error&&/[一-龥]/.test(err.message)?err.message:tr('文件无法读取，请检查格式'),true)}
    finally{wait(false)}
  }
  const exportType=async()=>{
    const assets=[]
    let total=0
    for(const id of used(value)){
      const bytes=await window.umaAPI!.readHudFont(id)
      total+=bytes.byteLength
      if(total>95*1024*1024)throw Error(tr('方案超过容量上限，请减少大体积字体'))
      assets.push({id,name:title(id),data:enc(bytes)})
    }
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'mew-type-1',value,assets})],{type:'application/json'}))
    a.download='Mew Wave.mewtype'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  const importType=async(f:File)=>{
    if(f.size>128*1024*1024)throw Error(tr('方案文件过大'))
    const data=JSON.parse(await f.text())
    if(data?.format!=='mew-type-1'||!Array.isArray(data.assets)||!data.value)throw Error(tr('无法识别字体方案'))
    const next=normalizeType(data.value)
    if(!Object.keys(next).length||Object.keys(next).length!==Object.keys(data.value).length)throw Error(tr('字体方案内容不完整'))
    for(const id of used(next)){
      const asset=data.assets.find((a:FileInfo)=>a.id===id)
      if(!asset||typeof asset.name!=='string')throw Error(tr('方案缺少字体文件'))
      const file=await install(asset.name,Uint8Array.from(atob(asset.data),s=>s.charCodeAt(0)))
      if(file.id!==id)throw Error(tr('字体文件不完整'))
      shelf.add(file)
    }
    change(next);notice(tr('已载入字体方案'))
  }
  const row=(id:Role)=>{
    const face=value[id]?.face||value.all?.face||'original'
    return <button key={id} className="lt-row" onClick={()=>choose(id)} data-tip={title(face)}>
      <span>{tr(labels[id][0])}{value[id]&&<i/>}</span>
      <b ref={sampleFace(face)}>{tr(labels[id][1])}</b><MdIcon>chevron_right</MdIcon>
    </button>
  }
  const slider=(prop:'size'|'x'|'y',name:string,min:number,max:number)=><label className="lt-range" key={prop}>
    <span>{name}</span><input type="range" min={min} max={max} value={entry[prop]} aria-label={name}
      style={{backgroundSize:(entry[prop]-min)/(max-min)*100+'% 100%'}}
      onPointerDown={()=>group.current++}
      onChange={e=>set({[prop]:Number(e.target.value)},prop+group.current)}/>
    <button data-tip={tr("还原")} onClick={()=>set({[prop]:standard[prop]})}>{entry[prop]}{prop==='size'?'%':''}</button>
  </label>
  return <section className="lt-panel" key={role||'home'} aria-busy={pending}>
    {shelf.error&&<small role="alert">{shelf.error}</small>}
    {!role?<div className="lt-overview">
      <div className="lt-global">{row('all')}</div>
      {groups.map(([group,ids])=><div key={group}><h4>{tr(group)}</h4>{ids.map(row)}</div>)}
      <div className="lt-actions">
        <button disabled={pending} onClick={()=>scheme.current?.click()}><MdIcon>file_open</MdIcon>{tr("导入方案")}</button>
        <button disabled={pending||!Object.keys(value).length} data-tip={tr("包含已使用的字体文件，仅分享可分发的字体")} onClick={()=>void run(exportType)}><MdIcon>ios_share</MdIcon>{tr("导出方案")}</button>
        <input hidden ref={scheme} type="file" accept=".mewtype" onChange={e=>{
          const f=e.target.files?.[0];e.target.value='';if(f)void run(()=>importType(f))
        }}/>
      </div>
    </div>:<>
      <header><button aria-label={tr("返回")} onClick={()=>picker?pick(false):choose(null)}><MdIcon>arrow_back</MdIcon></button>
        <strong>{tr(labels[role][0])}</strong>
        <button disabled={!value[role]} data-tip={role==='all'?tr('恢复全局默认'):tr('跟随全局')} onClick={reset}><MdIcon>restart_alt</MdIcon></button>
      </header>
      <div className="lt-proof">
        <input ref={sampleFace(entry.face)} aria-label={tr("试字")} data-tip={tr("点击试字，清空后恢复示例")} value={proof} placeholder={tr(labels[role][1])} maxLength={40}
          onChange={e=>editProof(e.target.value)} onFocus={e=>e.target.select()}
          style={{transform:'translate('+entry.x+'px,'+entry.y+'px) scale('+entry.size/100+')',fontSize:Math.min(13,126/Math.max(1,(proof||tr(labels[role][1])).length))+'cqw'}}/>
      </div>
      {picker?<div className="lt-list">
        <div className="lt-search"><MdIcon>search</MdIcon><input autoFocus aria-label={tr("搜索字体")} placeholder={tr("搜索字体")} value={query} onChange={e=>search(e.target.value)}/></div>
        {role!=='all'&&!query&&<button aria-pressed={!value[role]} onClick={()=>{reset();pick(false)}}>{tr("跟随全局")}<MdIcon>link</MdIcon></button>}
        {[{id:'original',name:tr('原版字体')},...files].filter(f=>f.name.toLowerCase().includes(query.trim().toLowerCase())).map(f=>
          <button key={f.id} aria-pressed={entry.face===f.id&&(role==='all'||!!value[role])} onClick={()=>{
            if(f.id==='original'&&role==='all')reset()
            else set(f.id==='original'?standard:{face:f.id})
            pick(false)
          }}><span ref={sampleFace(f.id)}>{f.name}</span>{entry.face===f.id&&<MdIcon>check</MdIcon>}</button>)}
      </div>:<>
        <button className="lt-current" onClick={()=>{search('');pick(true)}}><span>{title(entry.face)}</span><MdIcon>unfold_more</MdIcon></button>
        <div className="lt-adjust">
          <button className="lt-auto" aria-pressed={entry.auto} onClick={()=>set({auto:!entry.auto})}><MdIcon>fit_screen</MdIcon>{tr("自动适配")}<MdIcon>{entry.auto?'toggle_on':'toggle_off'}</MdIcon></button>
          {slider('size',tr('大小'),65,135)}{slider('x',tr('水平'),-12,12)}{slider('y',tr('垂直'),-12,12)}
        </div>
        {role!=='all'&&<button className="lt-inherit" aria-pressed={!value[role]} onClick={reset}><MdIcon>{value[role]?'link_off':'link'}</MdIcon>{tr("跟随全局")}</button>}
      </>}
      <button className="lt-add" style={picker?{gridRow:3}:undefined} disabled={pending} data-tip="TTF · OTF · WOFF · WOFF2" onClick={()=>upload.current?.click()}><MdIcon>add</MdIcon>{pending?tr('导入中'):tr('导入字体')}</button>
      <input ref={upload} hidden type="file" accept=".ttf,.otf,.woff,.woff2" onChange={e=>{
        const f=e.target.files?.[0];e.target.value=''
        if(f)void run(async()=>{
          if(f.size>24*1024*1024)throw Error(tr('单个字体不能超过 24 MB'))
          const font=await install(f.name,new Uint8Array(await f.arrayBuffer()))
          shelf.add(font);set({face:font.id});pick(false)
        })
      }}/>
    </>}
  </section>
}
