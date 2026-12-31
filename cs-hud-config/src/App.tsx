import { tr } from './i18n'
import { getLanguage, setLanguage, subscribeLanguage } from './i18n'
import {locked,readDesk,toast} from './md3/waveDesk'
import type { DeskTarget } from './md3/types'
import { ConfirmDialog } from './md3/pages/Md3TeamsPage'
import { useSyncExternalStore, useEffect, useRef, useState } from 'react'
import type { HUDStatus } from './electron'
import { flushSync } from 'react-dom'
import { api } from './api/client'
import Md3App from './md3/Md3App'
import { setSettingsSnapshot } from './md3/settings/cache'
import { normalizeSettings, SETTINGS_DEFAULTS } from './md3/settings/model'
import type { AppearancePreview, DashboardPage } from './md3/types'
import {
  applyDashboardTheme,
  detectAutomaticContrastLevel,
  normalizeMonetStyle,
  type AppliedThemeSnapshot,
  type ColorMode,
  type ContrastLevel,
  type MonetStyle,
} from './theme/monet'

const NAV: DashboardPage[] = ['wizard', 'archive', 'matches', 'ai-analysis', 'settings', 'music']
const DEFAULT_APPEARANCE: AppearancePreview = {
  path: '',
  dataUrl: '',
  sourceKey: '',
  opacity: 0.38,
  blur: 0,
  liquidGlass: SETTINGS_DEFAULTS.appearance.liquidGlass,
  glassStrength: SETTINGS_DEFAULTS.appearance.glassStrength,
}

export default function App() {
  useSyncExternalStore(subscribeLanguage,getLanguage)
  const [page, commitPage] = useState<DashboardPage>(()=>{
    const last=readDesk('page') as DashboardPage
    return NAV.includes(last)||last==='component-layout'?last:'wizard'
  })
  useEffect(()=>{localStorage.setItem('mew.desk.page',page)},[page])
  const [target,aim]=useState<DeskTarget|null>(null)
  const [navRevision,advance]=useState(0)
  const [verify,confirm]=useState<'stop'|'reload'|null>(null)
  const navigate=(next:React.SetStateAction<DashboardPage>,intent:DeskTarget|null=null)=>{
    if (document.querySelector('dialog[open]')) return
    const proceed=()=>{
      aim(intent)
      if(intent)advance(n=>n+1)
      commitPage(next)
    }
    for(const section of ['layout','archive','matches']){
      if(!intent && next===(section==='layout'?'component-layout':section))continue
      if(!window.dispatchEvent(new CustomEvent(section+'-before-leave',{cancelable:true,detail:proceed})))return
    }
    proceed()
  }
  const setPage=(next:React.SetStateAction<DashboardPage>)=>navigate(next)
  const [connected, setConnected] = useState(false)
  const [hud, updateHud] = useState<HUDStatus>({running:false})
  const receiveHud = (next: HUDStatus) => updateHud(old =>
    (next.revision ?? 0) < (old.revision ?? 0) ? old : next)
  const hudRunning = hud.running
  const pending = hud.phase === 'opening' || hud.phase === 'recovering'
  const hudLabel = hud.phase === 'opening' ? tr('正在连接') : hud.phase === 'recovering' ? tr('正在恢复')
    : hud.phase === 'failed' ? tr('启动失败') : hud.audioOnly ? tr('仅音频') : hud.waiting && hudRunning ? tr('等待选手数据') : hudRunning ? tr('HUD 已开启') : tr('HUD 已关闭')
  const [hudBusy, setHudBusy] = useState(false)
  const [appearance, setAppearance] = useState<AppearancePreview>(DEFAULT_APPEARANCE)
  const [desktopBackground, setDesktopBackground] = useState('')
  const [desktopBackgroundKey, setDesktopBackgroundKey] = useState('')
  const [dynamicColor, setDynamicColor] = useState(true)
  const [colorMode, setColorMode] = useState<ColorMode>('dark')
  const [contrastLevel, setContrastLevel] = useState<ContrastLevel>(detectAutomaticContrastLevel)
  const [monetStyle, setMonetStyle] = useState<MonetStyle>('cmf-2026')
  const [appliedTheme, setAppliedTheme] = useState<AppliedThemeSnapshot | null>(null)
  const [bootstrapLoaded, setBootstrapLoaded] = useState(!window.umaAPI)
  const themeTransitionRef = useRef<{ finished: Promise<void>; skipTransition: () => void } | null>(null)
  const dashboardReadySent = useRef(false)
  const desktopAvailable = Boolean(window.umaAPI)

  useEffect(() => {
    const check = () =>
      api
        .getStatus()
        .then((result) => setConnected(Boolean(result)))
        .catch(() => setConnected(false))
    check()
    const statusTimer = window.setInterval(check, 5000)
    return () => window.clearInterval(statusTimer)
  }, [])

  useEffect(() => {
    if (!window.umaAPI) return
    const unsubscribe = window.umaAPI.onHUDStatus(receiveHud)
    window.umaAPI.getHUDStatus().then(receiveHud).catch(console.warn)
    return unsubscribe
  }, [])

  useEffect(() => {
    if (!window.umaAPI) return
    Promise.all([
      window.umaAPI.getConfig(),
      window.umaAPI.getDashboardBackground(),
      window.umaAPI.getDesktopBackground(),
    ])
      .then(([config, background, desktop]) => {
        const settings = normalizeSettings(config.full)
        setLanguage(settings.application.language)
        setSettingsSnapshot(settings)
        const look = config.full.appearance || {}
        setAppearance({
          path: background.path || look.dashboardBackground || '',
          dataUrl: background.dataUrl || '',
          sourceKey: background.cacheKey || '',
          opacity: settings.appearance.backgroundOpacity,
          blur: settings.appearance.backgroundBlur,
          liquidGlass: settings.appearance.liquidGlass,
          glassStrength: settings.appearance.glassStrength,
        })
        setDesktopBackground(desktop.dataUrl || '')
        setDesktopBackgroundKey(desktop.cacheKey || '')
        setDynamicColor(look.dynamicColor !== false)
        setColorMode(look.colorMode === 'light' ? 'light' : 'dark')
        setMonetStyle(normalizeMonetStyle(look.colorEngine))
      })
      .catch(() => {})
      .finally(() => setBootstrapLoaded(true))
  }, [])

  useEffect(() => {
    const forcedColors = window.matchMedia('(forced-colors: active)')
    const prefersMoreContrast = window.matchMedia('(prefers-contrast: more)')
    const update = () => setContrastLevel(detectAutomaticContrastLevel())
    forcedColors.addEventListener('change', update)
    prefersMoreContrast.addEventListener('change', update)
    update()
    return () => {
      forcedColors.removeEventListener('change', update)
      prefersMoreContrast.removeEventListener('change', update)
    }
  }, [])

  useEffect(() => {
    if (!bootstrapLoaded) return
    let cancelled = false
    void applyDashboardTheme(
      'md3-monet',
      dynamicColor,
      appearance.dataUrl || desktopBackground,
      colorMode,
      appearance.sourceKey || desktopBackgroundKey,
      contrastLevel,
      monetStyle,
    ).then(async (snapshot) => {
      if (cancelled || !snapshot) return
      setAppliedTheme(snapshot)
      if (dashboardReadySent.current || !window.umaAPI) return

      await document.fonts?.ready
      await Promise.all(
        Array.from(document.images).map((image) => {
          if (image.complete) return Promise.resolve()
          return new Promise<void>((resolve) => {
            image.addEventListener('load', () => resolve(), { once: true })
            image.addEventListener('error', () => resolve(), { once: true })
          })
        }),
      )
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
      })
      await document.fonts?.ready
      if (cancelled || dashboardReadySent.current) return
      dashboardReadySent.current = true
      window.umaAPI.dashboardReady()
    })
    return () => {
      cancelled = true
    }
  }, [
    appearance.dataUrl,
    appearance.sourceKey,
    bootstrapLoaded,
    colorMode,
    contrastLevel,
    desktopBackground,
    desktopBackgroundKey,
    dynamicColor,
    monetStyle,
  ])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || !/^[1-7]$/.test(event.key)) return
      const destination = NAV[Number(event.key) - 1]
      if (destination) setPage(destination)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const changeColorMode = (nextMode: ColorMode) => {
    if (nextMode === colorMode) return
    const applyMode = () => {
      document.documentElement.dataset.colorMode = nextMode
      flushSync(() => setColorMode(nextMode))
    }
    const transitionDocument = document as Document & {
      startViewTransition?: (callback: () => void) => {
        finished: Promise<void>
        skipTransition: () => void
      }
    }

    if (!transitionDocument.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      applyMode()
      return
    }
    themeTransitionRef.current?.skipTransition()
    const transition = transitionDocument.startViewTransition(applyMode)
    themeTransitionRef.current = transition
    void transition.finished.finally(() => {
      if (themeTransitionRef.current === transition) themeTransitionRef.current = null
    })
  }

  const toggleHUD = async () => {
    if(locked()&&(hudRunning||pending)){toast(tr('请先解除播出锁'));return}
    if (!window.umaAPI || hudBusy) return
    setHudBusy(true)
    try {
      const result = hudRunning || pending ? await window.umaAPI.closeHUD() : await window.umaAPI.launchHUD()
      if (!result.success) console.error('[Mew HUD] HUD toggle failed:', result.error)
    } catch (error) {
      console.error('[Mew HUD] HUD toggle failed:', error)
    } finally {
      try {
        const status = await window.umaAPI.getHUDStatus()
        receiveHud(status)
      } catch {
        // The status event remains the fallback when the explicit check fails.
      }
      setHudBusy(false)
    }
  }

  const reloadHUD = async () => {
    if(locked()){toast(tr('请先解除播出锁'));return}
    if (!window.umaAPI || !hudRunning || hudBusy) return
    setHudBusy(true)
    try {
      await window.umaAPI.reloadHUD()
    } finally {
      setHudBusy(false)
    }
  }

  return (
    <div className="dashboard-window">
      <div className="dashboard-window-content">
        <Md3App
          page={page}
          jump={intent=>navigate(intent.page,intent)}
          navRevision={navRevision}
          target={target}
          hudBounds={hud.bounds}
          audioOnly={hud.audioOnly}
          setPage={setPage}
          connected={connected}
          desktopAvailable={desktopAvailable}
          hudLabel={hudLabel}
          hudPending={pending}
          hudReason={hud.reason}
          hudRunning={hudRunning}
          hudBusy={hudBusy}
          appearance={appearance}
          dynamicColor={dynamicColor}
          colorMode={colorMode}
          monetStyle={monetStyle}
          appliedTheme={appliedTheme}
          onAppearanceChange={setAppearance}
          onDynamicColorChange={setDynamicColor}
          onColorModeChange={changeColorMode}
          onMonetStyleChange={setMonetStyle}
          onToggleHUD={()=>locked()&&(hudRunning||pending)?toast(tr('请先解除播出锁')):hudRunning?confirm('stop'):void toggleHUD()}
          onReloadHUD={()=>locked()?toast(tr('请先解除播出锁')):confirm('reload')}
        />
        <ConfirmDialog open={!!verify} title={verify==='stop'?tr('关闭 HUD 覆盖层？'):tr('重新载入 HUD？')}
          description={verify==='stop'?tr('本机覆盖层将停止显示，管理台继续运行。'):tr('本机画面会短暂中断。')}
          confirmLabel={verify==='stop'?tr('关闭 HUD'):tr('重新载入')} onCancel={()=>confirm(null)}
          onConfirm={()=>{confirm(null);if(hudRunning)void (verify==='stop'?toggleHUD():reloadHUD())}}/>
      </div>
    </div>
  )
}
