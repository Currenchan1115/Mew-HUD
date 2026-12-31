import { tr } from '../../i18n'
import {useEffect, useState} from 'react'
import {api} from '../../api/client'
import {Icon} from '../components'
import {ArchiveDialog} from './Md3TeamsPage'
import {Reveal} from '../Motion'
import type {TeamColorMode} from '../settings/model'

type Props={desktop:boolean;close:()=>void;url:string;command:string;teamColorMode:TeamColorMode;colors?:{ct:string;t:string};initialMessage:string}
type PathInfo=Awaited<ReturnType<typeof api.cs2Path>>
type Signal={gsiAgeMs?:number|null;gsiHz?:number;match?:{map?:string}}
const groups=['完整','改名','配色'] as const

export default function QuickSetup({desktop,close,url,command,teamColorMode,colors,initialMessage}:Props){
  const [info,setInfo]=useState<PathInfo>()
  const [signal,setSignal]=useState<Signal|null>()
  const [refresh,check]=useState(0)
  const [busy,work]=useState<'manual'|'auto'|null>(null)
  const [message,tell]=useState(initialMessage)
  const [manage,configure]=useState(false)
  const [expanded,expand]=useState(!!initialMessage)
  const [group,select]=useState<typeof groups[number]>('完整')
  const [copied,mark]=useState('')
  useEffect(()=>{
    let active=true,timer:number
    async function poll(){
      const next=await api.getStatus()
      if(active){setSignal(next);timer=window.setTimeout(poll,1800)}
    }
    void poll()
    api.cs2Path().then(data=>{if(active)setInfo(data)}).catch(()=>{
      if(active)tell(tr('无法检测游戏目录，请检查本地服务'))
    })
    return ()=>{active=false;window.clearTimeout(timer)}
  },[refresh])
  useEffect(()=>{
    if(!copied)return
    const id=window.setTimeout(()=>mark(''),1700)
    return ()=>window.clearTimeout(id)
  },[copied])
  const install=async(manual:boolean)=>{
    if(busy)return
    work(manual?'manual':'auto');tell('')
    try{
      const result=manual?await window.umaAPI?.chooseAndInstallGSI?.():await api.installGsi()
      if(result&&'canceled' in result&&result.canceled)return
      if(!result?.success)throw Error(result?.error?tr(result.error):tr('安装失败，请选择 CS2.exe'))
      setInfo({found:true,alreadyInstalled:true})
      tell(tr('GSI 已安装，重启 CS2 后生效'))
    }catch(e){tell(e instanceof Error?e.message:tr('安装失败'))}
    finally{work(null)}
  }
  const lines=command.split('; ').filter(Boolean)
  const selected=group==='完整'?command:lines.filter(line=>group==='改名'?line.startsWith('mirv_replace_name '):/^mirv_(colors |deathmsg colors )/.test(line)).join('; ')
  const copy=async(text:string)=>{
    try{await navigator.clipboard.writeText(text);mark(text);tell('')}
    catch{if(text!==url)expand(true);tell(tr('复制失败，请选中文本手动复制'))}
  }
  const live=signal?.gsiAgeMs!=null&&signal.gsiAgeMs<3500
  const label=live?tr('正在接收数据'):signal===null?tr('服务未连接'):info?.alreadyInstalled?tr('已安装，等待对局'):info?.found?tr('已找到 CS2'):info?tr('未找到 CS2'):message?tr('检测失败'):tr('检测中')
  const state=live?[signal?.match?.map?.replace(/^de_/,''),signal?.gsiHz!=null?Number(Number(signal.gsiHz).toFixed(1))+' Hz':''].filter(Boolean).join(' · '):''
  const applied=info?.alreadyInstalled||live
  const action=(manual:boolean)=>busy===(manual?'manual':'auto')?tr('安装中'):manual?tr('选择 CS2.exe'):applied?tr('重新安装'):tr('自动安装')
  return <ArchiveDialog title={tr("快速配置")} onClose={close} busy={!!busy}>
    <div className="qs-shell">
      <section className="qs-signal" data-live={live}>
        <div className="qs-source">
          <div className="qs-wire" aria-hidden="true">
            <b>CS<span>2</span></b>
            <svg viewBox="0 0 74 34"><path d="M1 17H15C23 17 21 5 28 5S32 29 40 29S46 17 56 17H73"/></svg>
            <img src="./app-icon.png" alt=""/>
          </div>
          <div className="qs-info"><strong>{tr("游戏数据")} <em>GSI</em></strong>
            <small role="status"><i/>{label}{state&&<span>{state}</span>}</small>
          </div>
          <button className="qs-manage" aria-expanded={!applied||manage} onClick={()=>configure(!manage)} hidden={!applied}>{tr("配置文件")}<Icon>expand_more</Icon></button>
          <button aria-label={tr("重新检测")}  data-tip={tr("重新检测")} disabled={!!busy} onClick={()=>{tell('');setInfo(undefined);check(n=>n+1)}}><Icon>refresh</Icon></button>
        </div>
        <Reveal open={!applied||manage}>
        {info?.paths?.[0]&&<code className="qs-path">{info.paths[0]}</code>}
        <div className="qs-install">
          <button disabled={!!busy} onClick={()=>void install(false)}><Icon>{applied?'restart_alt':'download'}</Icon>{action(false)}</button>
          <button disabled={!!busy||!desktop} onClick={()=>void install(true)}><Icon>folder_open</Icon>{action(true)}</button>
        </div></Reveal>
      </section>
      {message&&<div className="qs-msg" role="status"><Icon>info</Icon>{message}</div>}
      <section className="qs-tools">
        <div className="qs-row">
          <span className="qs-terminal" aria-hidden="true"><Icon>terminal</Icon></span>
          <div className="qs-info">
            <strong>HLAE <em>{tr("赛事指令")}</em>
              <span className="qs-swatches" aria-hidden="true"><i style={{background:colors?.ct}}/><i style={{background:colors?.t}}/></span>
            </strong>
            {teamColorMode!=='default'&&<small>{tr("换边后需重新复制")}</small>}
          </div>
          <div className="qs-split">
            <button aria-label={tr("复制完整 HLAE 赛事命令")} className="qs-copy-hlae" disabled={!command} onClick={()=>void copy(command)}>
              <Icon>{copied===command&&command?'check':'content_copy'}</Icon>{copied===command&&command?tr('已复制'):tr('复制指令')}
            </button>
            <button className="qs-command-toggle" aria-label={tr("查看或分项复制指令")} data-tip={tr("分项复制")} aria-expanded={expanded} onClick={()=>expand(!expanded)}><Icon>expand_more</Icon></button>
          </div>
        </div>
        <Reveal open={expanded}><div className="qs-code">
          <div>{groups.map(g=><button key={g} aria-pressed={group===g} onClick={()=>select(g)}>{tr(g)}</button>)}
            <button disabled={!selected} onClick={()=>void copy(selected)}><Icon>{copied&&copied===selected?'check':'content_copy'}</Icon>{tr('复制')} {tr(group)}</button>
          </div>
          <pre tabIndex={0}>{selected||(command?tr('没有可改名的选手'):tr('生成中…'))}</pre>
        </div></Reveal>
      </section>
      <section className="qs-row qs-obs">
        <span className="qs-screen" aria-hidden="true"><i/></span>
        <div className="qs-info"><strong>OBS <em>{tr("浏览器源")}</em></strong>
          <small>{tr("1920 × 1080 · 透明背景")}</small>
        </div>
        <button className="qs-copy-obs" aria-label={tr("复制 HUD 地址")} onClick={()=>void copy(url)}><Icon>{copied===url?'check':'content_copy'}</Icon>{copied===url?tr('已复制'):tr('复制地址')}</button>
        <code tabIndex={0} onClick={e=>window.getSelection()?.selectAllChildren(e.currentTarget)}>{url}</code>
      </section>
    </div>
  </ArchiveDialog>
}
