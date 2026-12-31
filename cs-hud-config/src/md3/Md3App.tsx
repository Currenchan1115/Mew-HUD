import { tr } from '../i18n'
import { restore as restoreTips, selectedTips } from './tips'
import { toast } from './waveDesk'
import {useDesk} from './waveDesk'
import {DeskTools} from './DeskTools'
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Md3OverviewPage from './pages/Md3OverviewPage'
import ArchivePage from './pages/Md3PlayersPage'
import Md3MatchesPage from './pages/Md3MatchesPage'
import Md3AIAnalysisPage from './pages/Md3AIAnalysisPage'
import Md3SettingsPage from './pages/Md3SettingsPage'
import Md3ComponentLayoutPage from './pages/Md3ComponentLayoutPage'
import WindowTitleBar from './WindowTitleBar'
import MusicPage, { MusicMini } from './music/MusicPage'
import { music } from './music/player'
import WaveMark from './WaveMark'
import { MdIcon, MdIconButton } from './primitives'
import { api } from '../api/client'
import type { DashboardPage, Md3AppProps } from './types'

const NAV = [
  { key: 'wizard', get label(){return tr('总览')}, icon: 'space_dashboard' },
  { key: 'archive', get label(){return tr('档案')}, icon: 'folder_shared' },
  { key: 'matches', get label(){return tr('赛事')}, icon: 'swords' },
  { key: 'ai-analysis', label: 'Tips', icon: 'lightbulb' },
  { key: 'music', get label(){return tr('音乐')}, icon: 'music_note' },
  { key: 'settings', get label(){return tr('设置')}, icon: 'settings' },
] satisfies { key: DashboardPage; label: string; icon: string }[]

const TITLES: Record<DashboardPage, { title: string; supporting: string }> = {
  wizard: { get title(){return tr('控制中心')}, supporting: '' },
  archive: { get title(){return tr('档案')}, supporting: '' },
  matches: { get title(){return tr('赛事')}, supporting: '' },
  'ai-analysis': { title: 'Tips', supporting: '' },
  music: { get title(){return tr('暂停音乐')}, supporting: '' },
  settings: { get title(){return tr('设置')}, supporting: '' },
  'component-layout': { get title(){return tr('组件布局')}, supporting: '' },
}

function LiveTime() {
  const [value, setValue] = useState(new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setValue(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  return <time>{value.toLocaleTimeString(document.documentElement.lang, { hour12: false, hour: '2-digit', minute: '2-digit' })}</time>
}

export default function Md3App(props: Md3AppProps) {

  const compact=useDesk('density')==='1'
  const [lightness,setLight]=useState(.5)
  useEffect(()=>{
    if(!props.appearance.dataUrl||!props.appearance.liquidGlass)return
    const img=new Image()
    img.onload=()=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=20
      const ctx=canvas.getContext('2d')
      if(!ctx)return
      ctx.drawImage(img,0,0,20,20)
      try{
        const p=ctx.getImageData(0,0,20,20).data
        let lum=0
        for(let i=0;i<p.length;i+=4)lum+=p[i]*.213+p[i+1]*.715+p[i+2]*.072
        setLight(lum/(400*255))
      }catch{setLight(.5)}
    }
    img.src=props.appearance.dataUrl
    return ()=>{img.onload=null}
  },[props.appearance.dataUrl,props.appearance.liquidGlass])
  const title = TITLES[props.page]
  useEffect(() => {
    // Global shortcuts must work before the Tips editor is opened.
    const bridge = window.umaAPI
    if (!bridge) return
    const off = bridge.onTipsQuickSendStatus?.(status => {
      toast(status.state === 'sent' ? tr('已发送 ')+status.count+tr(' 条 Tips') : status.error || tr('Tips 发送失败'))
    })
    void bridge.setTipsQuickSendPayload?.(selectedTips(restoreTips().rows))
      .catch(() => toast(tr('Tips 快捷键未同步')))
    return off
  }, [])
  useEffect(() => music.connect(), [])
  useEffect(() => music.setHud(props.hudRunning), [props.hudRunning])
  const hasVisibleWallpaper = Boolean(props.appearance.dataUrl) && props.appearance.opacity > 0
  const { liquidGlass, glassStrength, opacity } = props.appearance
  const glassStyle = liquidGlass ? {
    '--glass-blur': (6 + glassStrength * 0.32) + 'px',
    '--glass-tint': (34 + glassStrength * 0.28 + (hasVisibleWallpaper ? opacity * (14+24*(props.colorMode==='dark'?lightness:1-lightness)) : 0)) + '%',
    '--glass-veil': (hasVisibleWallpaper ? Math.max(0, opacity - 0.26) * 78 : 0) + '%',
  } as CSSProperties : undefined
  const {dataUrl,blur}=props.appearance
  const wallpaperStyle=useMemo(()=>({
    backgroundImage:dataUrl ? `url(${dataUrl})` : undefined,
    opacity:dataUrl ? opacity : 0,
    filter:blur ? `blur(${blur}px)` : undefined,
  }),[dataUrl,opacity,blur])
  const previousPage = useRef(props.page)
  const destination = (page: DashboardPage) => page === 'component-layout' ? 'settings' : page
  const current = destination(props.page)
  const previousPageIndex = NAV.findIndex((item) => item.key === destination(previousPage.current))
  const currentPageIndex = NAV.findIndex((item) => item.key === current)
  const pageDirection = currentPageIndex < previousPageIndex ? 'backward' : 'forward'

  useEffect(() => {
    void api.prefetchDashboardData()
  }, [])
  useEffect(() => {
    previousPage.current = props.page
  }, [props.page])

  useLayoutEffect(()=>{
    const root=document.querySelector('.md3e-main')
    if(!root)return
    const prefix='mew.scroll.'+props.page+'.'
    const name=(el:HTMLElement)=>prefix+el.classList[0]+'.'+(el.firstElementChild?.id||'')
    const remember=(e:Event)=>{
      const el=e.target
      if(el instanceof HTMLElement&&el.classList.length&&!el.closest('dialog')&&el.scrollHeight>el.clientHeight+1)
        sessionStorage.setItem(name(el),String(el.scrollTop))
    }
    root.addEventListener('scroll',remember,true)
    const timer=window.setTimeout(()=>{
      if(props.target)return
      const positions=new Map<string,number>()
      for(let i=0;i<sessionStorage.length;i++){
        const key=sessionStorage.key(i)
        if(!key?.startsWith(prefix))continue
        const top=Number(sessionStorage.getItem(key))
        if(top>0)positions.set(key,top)
      }
      if(!positions.size)return
      const pending:Array<[HTMLElement,number]>=[]
      root.querySelectorAll<HTMLElement>('div[class],nav[class],article[class],section[class],aside[class],ul[class]').forEach(el=>{
        const top=positions.get(name(el))
        if(top&&!el.closest('dialog')&&el.scrollHeight>el.clientHeight)pending.push([el,top])
      })
      for(const [el,top] of pending)el.scrollTop=top
    },150)
    return ()=>{root.removeEventListener('scroll',remember,true);clearTimeout(timer)}
  },[props.page,props.navRevision])
  const toggleColorMode = () => {
    const next = props.colorMode === 'dark' ? 'light' : 'dark'
    props.onColorModeChange(next)
    void window.umaAPI?.saveConfig({ appearance: { colorMode: next } })
  }

  return (
    <div className="m3-app md3e-app" data-compact={compact} data-wallpaper={hasVisibleWallpaper ? 'visible' : 'none'}
      data-glass={liquidGlass || undefined} style={glassStyle}>
      {liquidGlass && !hasVisibleWallpaper && (
        <svg className="glass-tide" viewBox="0 0 1440 920" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 410C415 560 650 50 1065 122Q1300 164 1440 0V920H0Z" fill="var(--md-sys-color-primary)" />
          <path d="M0 350C518 100 587 834 1440 360V920H0Z" fill="var(--md-sys-color-tertiary)" />
          <path d="M0 785C529 927 892 348 1440 679V920H0Z" fill="var(--md-sys-color-secondary-container)" />
        </svg>
      )}
      <div
        className="m3-wallpaper"
        aria-hidden="true"
        style={wallpaperStyle}
      />

      <nav className="md3e-nav-rail" aria-label={tr("主导航")}>
        <button
          className="md3e-rail-brand"
          type="button"
          aria-label={tr("返回总览")}
          data-tip={'Mew HUD '+__MEW_VERSION__+' wave'}
          onClick={() => props.setPage('wizard')}
        >
          <WaveMark />
        </button>
        <div className="md3e-rail-destinations">
          {NAV.map((item) => (
            <button
              key={item.key}
              type="button"
              className={current === item.key ? 'is-active' : ''}
              aria-label={item.label}
              data-tip={compact?item.label:undefined}
              aria-current={current === item.key ? 'page' : undefined}
              onClick={() => {
                props.setPage(item.key)
              }}
            >
              <span className="md3e-rail-indicator">
                <MdIcon>{item.icon}</MdIcon>
                  <MdIcon filled>{item.icon}</MdIcon>
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="md3e-rail-utilities">
          <MdIconButton
            label={props.colorMode === 'dark' ? tr('切换到浅色模式') : tr('切换到深色模式')}
            icon={props.colorMode === 'dark' ? 'light_mode' : 'dark_mode'}
            onClick={toggleColorMode}
          />
        </div>
      </nav>

      <div className="md3e-app-frame">
        <header className="md3e-top-app-bar">
          <div className="md3e-top-app-title" key={`top-title-${props.page}`}>
            <strong>{title.title}</strong>
            {props.page !== 'music' && <MusicMini open={() => props.setPage('music')} />}
            {title.supporting && <span>{title.supporting}</span>}
          </div>
          <DeskTools app={props} pages={NAV} clock={<LiveTime/>}/>
          <WindowTitleBar theme="md3-monet" />
        </header>

        <main
          data-page-direction={pageDirection}
          className={`m3-main md3e-main m3-${props.page === 'archive' ? 'players' : props.page}-main ${props.page === 'wizard' ? 'm3-overview-main' : ''} ${props.page === 'matches' ? 'm3-matches-main' : ''} ${props.page === 'ai-analysis' ? 'm3-ai-analysis-main' : ''} ${props.page === 'settings' ? 'm3-settings-main' : ''}`}
        >
          <div className="m3-page-transition" data-direction={pageDirection} key={props.page+props.navRevision}>
            {props.page === 'wizard' && (
              <Md3OverviewPage
                {...props}
                onOpenTeam={(id) => {
                  props.jump({page:'archive',team:id})
                }}
              />
            )}
            {props.page === 'archive' && <ArchivePage initialTeamId={props.target?.team} initialPlayerId={props.target?.player} />}
            {props.page === 'matches' && <Md3MatchesPage initialMatch={props.target?.match} />}
            {props.page === 'ai-analysis' && <Md3AIAnalysisPage />}
            {props.page === 'music' && <MusicPage />}
            {props.page === 'settings' && <Md3SettingsPage {...props} />}
            {props.page === 'component-layout' && <Md3ComponentLayoutPage setPage={props.setPage} />}
          </div>
        </main>
      </div>
    </div>
  )
}
