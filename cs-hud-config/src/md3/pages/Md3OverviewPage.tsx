import { tr } from '../../i18n'
import {Pins} from '../DeskTools'
import {useAirLock} from '../waveDesk'
import {music} from '../music/player'
import {LiveDesk} from './LiveDesk'
import { Presence } from '../Motion'
import LineupDesk from './LineupDesk'
import {ArchiveDialog} from './Md3TeamsPage'
import {liveSeats,matchSeats} from '../lineup'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import QuickSetup from './QuickSetup'
import { api } from '../../api/client'
import type { LivePlayer, LiveState, Match, MatchMap, Player, Team } from '../../api/client'
const backgrounds = import.meta.glob<string>("../../assets/map-backgrounds/*", { eager:true, query:"?url", import:"default" })
const defaultBackground = new URL("../../assets/wave.svg", import.meta.url).href
const ancientBackgroundUrl = backgrounds['../../assets/map-backgrounds/ancient.png'] || defaultBackground
const anubisBackgroundUrl = backgrounds['../../assets/map-backgrounds/anubis.png'] || defaultBackground
const cacheBackgroundUrl = backgrounds['../../assets/map-backgrounds/cache.jpg'] || defaultBackground
const dust2BackgroundUrl = backgrounds['../../assets/map-backgrounds/dust2.jpg'] || defaultBackground
const infernoBackgroundUrl = backgrounds['../../assets/map-backgrounds/inferno.jpg'] || defaultBackground
const mirageBackgroundUrl = backgrounds['../../assets/map-backgrounds/mirage.png'] || defaultBackground
const nukeBackgroundUrl = backgrounds['../../assets/map-backgrounds/nuke.jpg'] || defaultBackground
const overpassBackgroundUrl = backgrounds['../../assets/map-backgrounds/overpass.webp'] || defaultBackground
const trainBackgroundUrl = backgrounds['../../assets/map-backgrounds/train.png'] || defaultBackground
const vertigoBackgroundUrl = backgrounds['../../assets/map-backgrounds/vertigo.jpg'] || defaultBackground
import { createTeamLogoHeaderColor, extractTeamLogoColors } from '../../theme/teamLogoColor'
import { Icon } from '../components'
import { getSettingsSnapshot, loadSettingsSnapshot, subscribeSettingsSnapshot } from '../settings/cache'
import type { Md3AppProps } from '../types'
import { SETTINGS_DEFAULTS } from '../settings/model'
import { createHlaeMatchCommand, createHlaeVisualCommands, hlaeSource, matchTeamASide, resolveHlaeColors, type HlaeColors } from '../hlaeMatchCommand'

const HLAE_VISUAL_ROWS: Array<{ key: keyof HlaeColors; label: string; icon: string }> = [
  { key: 'death', get label(){return tr('击杀信息')}, icon: 'target' },
  { key: 'glow', get label(){return tr('X 光颜色')}, icon: 'visibility' },
  { key: 'trails', get label(){return tr('投掷物轨迹')}, icon: 'timeline' },
  { key: 'smokes', get label(){return tr('烟雾颜色')}, icon: 'cloud' },
  { key: 'teamid', get label(){return tr('头顶队伍 ID')}, icon: 'badge' },
]

const MEME_SOURCE = 'https://sb6657.cn/memes/AllBarrage'
const MEME_RANDOM_API = 'https://hguofichp.cn:10086/machine/getRandOne'
const MAP_BACKGROUNDS: Record<string, string> = {
  de_mirage: mirageBackgroundUrl,
  de_dust2: dust2BackgroundUrl,
  de_ancient: ancientBackgroundUrl,
  de_anubis: anubisBackgroundUrl,
  de_inferno: infernoBackgroundUrl,
  de_nuke: nukeBackgroundUrl,
  de_overpass: overpassBackgroundUrl,
  de_vertigo: vertigoBackgroundUrl,
  de_train: trainBackgroundUrl,
  de_cache: cacheBackgroundUrl,
}

const mapLabel = (value?: string) => String(value || 'de_mirage').replace(/^de_/, '').replace(/_/g, ' ').toUpperCase()
const EMPTY_LIVE_PLAYERS: LivePlayer[] = []
const teamLogoUrl = (team?: Team) => {
  const logo = team?.logo || ''
  return logo ? (logo.startsWith('http') || logo.startsWith('data:') || logo.startsWith('/') ? logo : `http://localhost:3000/team-logos/${logo}`) : ''
}

export default function Md3OverviewPage(props: Md3AppProps & { onOpenTeam: (teamId: string) => void }) {
  const [setupOpen, setSetupOpen] = useState(false)
  const [setupMessage, setSetupMessage] = useState('')
  const [activeMatch, setActiveMatch] = useState<Match>(()=>api.peekActiveMatch()||{})
  const [overviewTeams, setOverviewTeams] = useState<Team[]>(()=>api.peekTeams()||[])
  const [overviewPlayers, setOverviewPlayers] = useState<Player[]>(()=>api.peekPlayers()||[])
  const air=useAirLock()
  const [tip,setTip]=useState('')
  const [onAir,switchView]=useState(()=>localStorage.getItem('mew.desk.mode')==='live')
  useEffect(()=>{
    if(!onAir||!props.connected)return
    let alive=true,timer:number
    async function poll(){
      const q=await api.tipsStatus().catch(()=>null)
      if(!alive)return
      setTip(q?.cue?' · '+Math.ceil(q.remaining/1000)+'s':q?.pending?' · '+q.pending+tr(' 条'):'')
      timer=window.setTimeout(poll,1000)
    }
    void poll()
    return ()=>{alive=false;clearTimeout(timer)}
  },[onAir,props.connected])
  const modes=<div className="dc-mode" role="group" aria-label={tr("工作视图")}>
    {[tr('赛前'),tr('赛中')].map((label,i)=><button key={label} aria-pressed={onAir===!!i} onClick={()=>{
      localStorage.setItem('mew.desk.mode',i?'live':'setup');switchView(!!i)
    }}>{label}</button>)}
  </div>
  const [overviewLiveState, setOverviewLiveState] = useState<LiveState>({})
  const [sideCardLayout, setSideCardLayout] = useState<'horizontal' | 'vertical'>(() => getSettingsSnapshot()?.hud.sideCardLayout ?? 'horizontal')
  const [hudColorSettings, setHudColorSettings] = useState(() => getSettingsSnapshot()?.hud ?? SETTINGS_DEFAULTS.hud)
  const [palette, setPalette] = useState<{key:string, colors:HlaeColors} | null>(null)
  const [extra,show] = useState<'quote'|'colors'|null>(null)
  const [barrage, setBarrage] = useState('')
  const [memeLoading, setMemeLoading] = useState(false)
  const [memeCopied, setMemeCopied] = useState(false)
  const memeRequest = useRef<AbortController | null>(null)
  const memeCopyReset = useRef<number | null>(null)
  const hideBarrage = useCallback(() => {
    memeRequest.current?.abort()
    setBarrage('')
    setMemeLoading(false)
    show(current => current === 'quote' ? null : current)
  }, [])
  const loadRandomMeme = useCallback(async () => {
    memeRequest.current?.abort()
    const controller = new AbortController()
    memeRequest.current = controller
    setMemeCopied(false)
    setMemeLoading(true)
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
      const response = await fetch(MEME_RANDOM_API, { signal, cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      const result = await response.json() as { code?: number; data?: { barrage?: unknown } }
      if (controller.signal.aborted) return
      const text = result?.code === 200 && typeof result.data?.barrage === 'string' ? result.data.barrage.trim() : ''
      if (!text) return hideBarrage()
      setBarrage(text)
      setMemeLoading(false)
    } catch {
      if (!controller.signal.aborted) hideBarrage()
    }
  }, [hideBarrage])

  useEffect(() => {
    let active = true
    const applySettings = (settings: NonNullable<ReturnType<typeof getSettingsSnapshot>>) => {
      if (active) {
        setSideCardLayout(settings?.hud.sideCardLayout === 'vertical' ? 'vertical' : 'horizontal')
        setHudColorSettings(settings.hud)
      }
    }
    void loadSettingsSnapshot().then(settings => { if (settings) applySettings(settings) })
    const unsubscribe = subscribeSettingsSnapshot(applySettings)
    return () => { active = false; unsubscribe() }
  }, [])

  useEffect(() => {
    const refresh = () => { void loadRandomMeme() }
    if (navigator.onLine) refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('offline', hideBarrage)
    return () => {
      memeRequest.current?.abort()
      if (memeCopyReset.current !== null) window.clearTimeout(memeCopyReset.current)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', hideBarrage)
    }
  }, [loadRandomMeme, hideBarrage])

  useEffect(() => {
    let active = true
    let timer: number
    const loadArchive = async () => {
      try {
        const [players, teams] = await Promise.all([api.refreshPlayers(), api.getTeams()])
        if (!active) return
        setOverviewTeams(teams)
        setOverviewPlayers(players)
      } catch {
        if (active) timer = window.setTimeout(loadArchive, 2000)
      }
    }
    void loadArchive()
    return () => { active = false; window.clearTimeout(timer) }
  }, [])

  useEffect(() => {
    let active = true
    let timer: number
    const refresh = async () => {
      try {
        const { activeMatch, ...state } = await api.overviewSnapshot()
        if (!active) return
        if(!activeMatch||typeof activeMatch!=='object')return
        setActiveMatch(activeMatch)
        setOverviewLiveState(state)
      } catch {
        // Keep the last complete snapshot while the local service restarts.
      } finally {
        if (active) timer = window.setTimeout(refresh, 1000)
      }
    }
    void refresh()
    return () => { active = false; window.clearTimeout(timer) }
  }, [])

  // Share the same per-match overrides between the lineup, live desk and HLAE.
  const matchId = activeMatch.id || ''
  const [session,setSession] = useState<{matchId:string; rows:Player[]}>({matchId:'',rows:[]})
  const sessionVersion = useRef(0)
  const applySession = useCallback((rows:Player[])=>{
    sessionVersion.current++
    setSession({matchId,rows})
  },[matchId])
  useEffect(()=>{
    if(overviewLiveState.sessionRevision===undefined)return
    const request=++sessionVersion.current
    let active=true
    api.sessionPlayers(matchId).then(rows=>{
      if(active&&request===sessionVersion.current&&Array.isArray(rows))setSession({matchId,rows})
    }).catch(()=>{})
    return ()=>{active=false}
  },[matchId,overviewLiveState.sessionRevision])
  const local = session.matchId===matchId ? session.rows : []
  const effectivePlayers = [...overviewPlayers,...local.filter(p=>!p.steamId.startsWith('slot-'))]
  const liveTeamA = overviewTeams.find(team => team.id === activeMatch.teamA)
  const liveTeamB = overviewTeams.find(team => team.id === activeMatch.teamB)
  const livePlayers = overviewLiveState.players || EMPTY_LIVE_PLAYERS
  const links=matchSeats(liveSeats(livePlayers),overviewPlayers)
  const teamASide=matchTeamASide(effectivePlayers,livePlayers,activeMatch,hudColorSettings.manualTeamNameSwap)
  const liveCtTeam = teamASide === 'CT' ? liveTeamA : liveTeamB
  const liveTTeam = teamASide === 'T' ? liveTeamA : liveTeamB
  const [teamHeaderColors, setTeamHeaderColors] = useState(() => ({
    a: createTeamLogoHeaderColor(liveTeamA?.primaryColor),
    b: createTeamLogoHeaderColor(liveTeamB?.primaryColor),
  }))
  useEffect(() => {
    let active = true
    const resolveHeaderColor = async (team?: Team) => {
      const logo = teamLogoUrl(team)
      if (!logo) return createTeamLogoHeaderColor(team?.primaryColor)
      try {
        return createTeamLogoHeaderColor(team?.primaryColor, await extractTeamLogoColors(logo, 4))
      } catch {
        return createTeamLogoHeaderColor(team?.primaryColor)
      }
    }
    void Promise.all([resolveHeaderColor(liveTeamA), resolveHeaderColor(liveTeamB)]).then(([a, b]) => {
      if (active) setTeamHeaderColors({ a, b })
    })
    return () => { active = false }
  }, [liveTeamA?.id, liveTeamA?.logo, liveTeamA?.primaryColor, liveTeamB?.id, liveTeamB?.logo, liveTeamB?.primaryColor])
  // A one-second GSI poll must not repeatedly quantize the logo or publish
  // a stale result if the user changes the palette while loading.
  const paletteKey = JSON.stringify(hlaeSource(hudColorSettings,liveCtTeam,liveTTeam,teamASide === 'T' && !!liveCtTeam))
  useEffect(() => {
    let current = true
    void resolveHlaeColors(JSON.parse(paletteKey)).then(colors => {
      if (current) setPalette({key:paletteKey, colors})
    })
    return () => { current = false }
  }, [paletteKey])
  const colors = palette?.key === paletteKey ? palette.colors : null
  const {command} = colors
    ? createHlaeMatchCommand(overviewPlayers, livePlayers, activeMatch, colors.death, local)
    : {command:''}
  const hlaeFullCommand = colors ? [command, createHlaeVisualCommands(colors)].join('; ') : ''

  const liveMapAt = activeMatch.maps?.findIndex(m=>m.mapName===overviewLiveState.map?.name) ?? -1
  const liveMapIndex = liveMapAt>=0?liveMapAt:Math.max(0,Number(activeMatch.currentMapIndex)||0)
  const activeMaps = activeMatch.maps || []
  const liveMap = overviewLiveState.map?.name || activeMaps[liveMapIndex]?.mapName || 'de_mirage'
  const liveEventIcon = activeMatch.eventIcon ? (activeMatch.eventIcon.startsWith('http') || activeMatch.eventIcon.startsWith('data:') || activeMatch.eventIcon.startsWith('/') ? activeMatch.eventIcon : `http://localhost:3000/event-icons/${activeMatch.eventIcon}`) : ''
  const matchMaps: MatchMap[] = activeMaps.length ? activeMaps : [{ id: 'live-map', mapName: liveMap, scoreA: 0, scoreB: 0, pickedBy: '' }]
  const liveBackground = MAP_BACKGROUNDS[liveMap] || MAP_BACKGROUNDS.de_mirage
  const openLiveMatch = () => {
    props.jump({page:'matches',match:activeMatch.id})
  }
  const [port,setPort]=useState(3000)
  useEffect(()=>{
    let active=true
    window.umaAPI?.localServerPort?.().then(n=>{if(active&&n)setPort(n)}).catch(()=>{})
    return ()=>{active=false}
  },[props.connected, setupOpen])
  const hudBrowserSourceUrl = "http://localhost:"+port+"/10card-md3.html"+(sideCardLayout==='vertical'?'?sideCardLayout=vertical':'')

  const openQuoteSource = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!window.umaAPI?.openExternal) return
    event.preventDefault()
    void window.umaAPI.openExternal(MEME_SOURCE)
  }
  const copyCurrentMeme = async () => {
    if (!barrage) return
    try {
      await navigator.clipboard.writeText(barrage)
      setMemeCopied(true)
      if (memeCopyReset.current !== null) window.clearTimeout(memeCopyReset.current)
      memeCopyReset.current = window.setTimeout(() => setMemeCopied(false), 1600)
    } catch {
      setMemeCopied(false)
    }
  }

  const [copied,setCopied]=useState('')
  const copyQuick=async(value:string,id:string)=>{
    try{await navigator.clipboard.writeText(value);setCopied(id)}
    catch{setSetupOpen(true);setSetupMessage(tr('复制失败，请手动选择文本'))}
    window.setTimeout(()=>setCopied(''),1600)
  }
  const teamsBySide={CT:liveCtTeam,T:liveTTeam}
  const stageLabel=[activeMatch.eventName,activeMatch.eventStage].filter(Boolean).join(' · ')
  const sideHero = (side:'CT'|'T')=>{
    const team=teamsBySide[side], logo=teamLogoUrl(team)
    const tone=side===teamASide?teamHeaderColors.a:teamHeaderColors.b
    const score=links.length?Number(overviewLiveState.teams?.[side]?.score)||0:'–'
    return <button className={'ld-club ld-'+side} onClick={()=>team?.id?props.onOpenTeam(team.id):openLiveMatch()}
        style={{'--club':team?tone:side==='CT'?'#274b80':'#763b48'} as CSSProperties}>
      <svg className="ld-cut" viewBox="0 0 480 180" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0H476C419 52 500 114 407 180H0Z" fill="currentColor" opacity=".5"/>
        <path d="M0 0H453C401 58 479 114 383 180H0Z" fill="currentColor" opacity=".76"/>
        <path d="M0 0H430C372 68 448 119 352 180H0Z" fill="var(--back)"/>
      </svg>
      {logo&&<img className="ld-ghost" alt="" src={logo}/>}
      <span className="ld-logo">{logo?<img alt="" src={logo}/>:<Icon>add_moderator</Icon>}</span>
      <span className="ld-team-copy" data-empty={!team}><strong data-tip={team?.name}>{team?.gameName||team?.name||tr('选择战队')}</strong></span>
      {score!=='–'&&<b key={score}>{score}</b>}
    </button>
  }
  return (
    <div className="ld-console" data-live={onAir}>
      <section className="ld-hero" style={{'--map-art':'url("'+liveBackground+'")'} as CSSProperties}>
        {sideHero('CT')}
        <button className="ld-map" onClick={openLiveMatch} data-tip={tr("编辑当前赛事")}>
          {(stageLabel||activeMatch.format||liveEventIcon)&&<small>{liveEventIcon&&<img src={liveEventIcon} alt=""/>}{stageLabel||activeMatch.format}</small>}
          <strong>{activeMatch.maps?.length||overviewLiveState.map?.name?mapLabel(liveMap):tr('选择赛事')}<Icon>expand_more</Icon></strong>
          {!!activeMatch.maps?.length&&<span className="ld-rounds">{matchMaps.map((map,i)=>
            <span key={map.id||i} data-current={i===liveMapIndex} data-tip={mapLabel(map.mapName)+(i<liveMapIndex?' '+map.scoreA+' : '+map.scoreB:'')}>
              {i<liveMapIndex?map.scoreA+' : '+map.scoreB:mapLabel(map.mapName).slice(0,3)}
            </span>)}</span>}
        </button>
        {sideHero('T')}
      </section>
      {onAir?<><div className="ld-toolbar">{modes}
        {overviewLiveState.timeout?.active&&<b className="wd-break">{overviewLiveState.timeout.team?overviewLiveState.timeout.team+tr(' 战术暂停'):tr('技术暂停')}</b>}
        <div className="ld-actions">
        <button onClick={()=>props.setPage('ai-analysis')}><Icon>lightbulb</Icon>Tips{tip}</button>
        <button onClick={()=>props.setPage('music')}><Icon>music_note</Icon>{music.active&&music.track?<span className="wd-song">{music.track.name}</span>:tr('音乐')}</button>
      </div></div><LiveDesk app={props} state={overviewLiveState} background={liveBackground}/></>:
      <LineupDesk mode={modes} key={activeMatch.id||''} matchId={activeMatch.id||''} local={local} apply={applySession} players={overviewPlayers} teams={overviewTeams} clubs={teamsBySide} links={links} change={setOverviewPlayers}/>}
      <footer className="ld-dock">
        <Pins app={props}/>
        {barrage && <button data-tip={barrage} className="ld-quote" onClick={()=>show('quote')}><Icon>format_quote</Icon><span>{barrage}</span></button>}
        <div className="ld-halves"><button disabled={!colors} data-tip={tr("复制 HLAE 赛事命令")} onClick={()=>void copyQuick(hlaeFullCommand,'hlae')}><i style={{background:'linear-gradient(110deg,'+colors?.glow.ct+' 49%,'+colors?.glow.t+' 51%)'}}/>HLAE<Icon key={String(copied==='hlae')}>{copied==='hlae'?'check':'content_copy'}</Icon></button><button aria-label={tr("查看 HLAE 配色")} data-tip={tr("HLAE 配色")} onClick={()=>show('colors')}><Icon>expand_less</Icon></button></div>
        <button onClick={()=>void copyQuick(hudBrowserSourceUrl,'obs')} data-tip={tr("复制 OBS 浏览器源地址")}>OBS<Icon key={String(copied==='obs')}>{copied==='obs'?'check':'content_copy'}</Icon></button>
        <button data-tip={tr("快速配置")} onClick={()=>{setSetupMessage('');setSetupOpen(true)}}><Icon>tune</Icon><span>{tr("快速配置")}</span></button>
        <button disabled={air||!props.desktopAvailable||!props.hudRunning||props.hudBusy} onClick={props.onReloadHUD} data-tip={tr("重新载入 HUD")} aria-label={tr("重新载入 HUD")}><Icon>refresh</Icon></button>
        <button className="ld-accent" disabled={air&&(props.hudRunning||props.hudPending)||!props.desktopAvailable||props.hudBusy} data-tip={props.hudPending?tr('取消启动'):props.hudRunning?tr('关闭 HUD 会清空本次运行数据'):tr('打开 HUD 覆盖层')} onClick={props.onToggleHUD}><Icon>{props.hudRunning||props.hudPending?'stop_circle':'play_arrow'}</Icon>{props.hudPending?tr('取消启动'):props.hudRunning?tr('关闭 HUD'):tr('启动 HUD')}</button>
      </footer>
      <Presence>{extra==='quote' && barrage && <ArchiveDialog title={tr("玩机器弹幕")} onClose={()=>show(null)}>
        <div className="ld-saying" key={barrage}><strong>{barrage}</strong><a href={MEME_SOURCE} target="_blank" rel="noreferrer" onClick={openQuoteSource}>sb6657.cn<Icon>open_in_new</Icon></a></div>
        <footer><button onClick={copyCurrentMeme}>{memeCopied?tr('已复制'):tr('复制')}</button><button className="ar-primary" disabled={memeLoading} onClick={loadRandomMeme}><Icon>shuffle</Icon>{tr("换一句")}</button></footer>
      </ArchiveDialog>}</Presence>
      <Presence>{extra==='colors'&&<ArchiveDialog title={tr("HLAE 画面配色")} onClose={()=>show(null)}>
        <div className="ld-colors" aria-busy={!colors}>{HLAE_VISUAL_ROWS.map(({key,label,icon})=>
          <span key={key}><Icon>{icon}</Icon>{label}{(['ct','t'] as const).map(side=>
            <b key={side}><i style={{background:colors?.[key][side]}}/>{side.toUpperCase()} {colors?.[key][side] ?? '…'}</b>
          )}</span>
        )}</div>
        <footer><button disabled={!colors} onClick={()=>void copyQuick(hlaeFullCommand,'hlae')}><Icon key={String(copied==='hlae')}>{copied==='hlae'?'check':'content_copy'}</Icon>{tr("复制赛事指令")}</button></footer>
      </ArchiveDialog>}</Presence>

      <Presence>{setupOpen && <QuickSetup desktop={props.desktopAvailable} close={()=>setSetupOpen(false)}
        url={hudBrowserSourceUrl} command={hlaeFullCommand}
        teamColorMode={hudColorSettings.teamColorMode} colors={colors?.glow} initialMessage={setupMessage}/>}</Presence>
    </div>
  )
}
