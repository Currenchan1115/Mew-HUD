import { UpdateSettings } from '../updates/Updates'
import { tr, getLanguage, setLanguage, languages, languageNames, type Language } from '../../i18n'
import AboutPage from './AboutPage'
import { previewScheme } from '../../theme/engines/monetStyles'
import { sourceHex } from '../../theme/monet'
import { DEFAULT_SOURCE } from '../../theme/extract'
import type { MonetStyle } from '../../theme/types'
import {useAirLock,useDeskHistory,toast} from '../waveDesk'
import {TeamPaletteChoices} from './TeamPaletteChoices'
import { ColorWell } from '../DesktopControls'
import { LayoutThumbnail } from './LayoutArt'
import { changeOrientation } from '../settings/layout'
import { Reveal, reduceMotion } from '../Motion'
import { useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import type { Md3AppProps } from '../types'
import {
  MdButton,
  MdIcon,
  MdIconButton,
  MdSlider,
  MdSwitch,
  SegmentedChoice,
  SettingRow,
  SnackbarProvider,
  TextField,
  useSnackbar,
} from '../primitives'
import {
  SETTINGS_DEFAULTS,
  shortcutDuplicate,
  teamColorPatch,
  validateObs,
  type SettingsModel,
  type TeamColorMode,
} from '../settings/model'
import { getSettingsSnapshot, loadSettingsSnapshot, setSettingsSnapshot } from '../settings/cache'
import { SettingsSaveQueue, type SettingsSection } from '../settings/saveQueue'

const layouts = [
  { id: 'horizontal', get title(){return tr('经典横版')} },
  { id: 'wave', get title(){return tr('波浪')} },
  { id: 'vertical', get title(){return tr('竖版')} },
] as const


function LayoutGlyph({ kind }: { kind: typeof layouts[number]['id'] }) {
  return <svg className={'pd-glyph '+kind} viewBox="0 0 256 134" aria-hidden="true">
    {kind==='horizontal' && <g transform="translate(78 10)">
      <rect y="19" width="100" height="95" rx="13" fill="var(--base)"/>
      <path fill="var(--bright)" d="M0 56 Q0 45 12 45 H54 Q60 45 62 39 L66 29 Q69 19 77 19 H87 Q100 19 100 32 V78 Q100 90 88 90 H12 Q0 90 0 78Z"/>
      <path d="M7 66V54Q7 37 29 37T51 54V66Z" fill="var(--face)"/>
      <circle cx="29" cy="21" r="16" fill="var(--face)"/>
      <g fill="var(--inked)"><rect x="73" y="29" width="19" height="8" rx="4"/><rect x="57" y="56" width="35" height="7" rx="3.5"/></g>
      <g fill="var(--base)"><rect x="7" y="72" width="52" height="12" rx="5"/><rect x="62" y="72" width="31" height="12" rx="5"/></g>
      <g fill="var(--bright)"><rect x="9" y="99" width="37" height="6" rx="3"/>{[67,78,89].map(cx=><circle key={cx} cx={cx} cy="102" r="3.5"/>)}</g>
    </g>}
    {kind==='wave' && <g transform="translate(78 10)">
      <rect y="10" width="100" height="104" rx="13" fill="var(--base)"/>
      <path fill="var(--mid)" d="M0 47 Q22 30 50 44T100 40V84H0Z"/>
      <path fill="var(--bright)" d="M0 39 Q19 33 43 48T100 46V86Q100 93 92 93H8Q0 93 0 86Z"/>
      <path fill="var(--face)" d="M26 62V52Q26 36 50 36T74 52V62Z"/>
      <circle fill="var(--face)" cx="50" cy="19" r="16"/>
      <g fill="var(--inked)"><rect x="75" y="19" width="17" height="8" rx="4"/><rect x="27" y="67" width="46" height="7" rx="3.5"/><circle cx="13" cy="23" r="5"/>
      <rect x="8" y="81" width="31" height="5" rx="2.5"/>{[65,77,89].map(cx=><circle key={cx} cx={cx} cy="83" r="3.5"/>)}</g>
      <g fill="var(--bright)"><rect x="8" y="100" width="41" height="6" rx="3"/><rect x="64" y="100" width="28" height="6" rx="3"/></g>
    </g>}
    {kind==='vertical' && <g transform="translate(26 36)">
      <rect width="204" height="62" rx="13" fill="var(--base)"/>
      <rect x="5" y="5" width="148" height="18" rx="8" fill="var(--bright)"/>
      <g fill="var(--inked)"><rect x="12" y="11" width="55" height="6" rx="3"/><rect x="169" y="10" width="24" height="8" rx="4"/></g>
      <path fill="var(--face)" d="M78 62V53Q78 36 102 36T126 53V62Z"/>
      <circle fill="var(--face)" cx="102" cy="21" r="13"/>
      <g fill="var(--bright)">{[15,32,49].map(cx=><circle key={cx} cx={cx} cy="35" r="4"/>)}
        <rect x="11" y="47" width="35" height="6" rx="3"/><rect x="147" y="32" width="46" height="6" rx="3"/>
        {[164,177,190].map(cx=><circle key={cx} cx={cx} cy="51" r="3.5"/>)}</g>
    </g>}
  </svg>
}

const styleLabels: Record<MonetStyle, string> = {
  'cmf-2026': 'CMF 2026', get 'tonal-spot'(){return tr('柔和')}, get vibrant(){return tr('鲜艳')}, get expressive(){return tr('表现力')}, get 'fruit-salad'(){return tr('混搭')},
}

const SECTIONS = [
  { id: 'hud-output', label: 'HUD 显示', icon: 'picture_in_picture_alt',
    items: ['侧卡布局|横版 竖版 波浪 轻量 纹理', '组件布局|组件位置 缩放 自定义 组件比例 侧卡比例 中卡比例 顶部计分板比例 Tips 比例 雷达比例 小地图', 'HUD 明暗模式|暗色 浅色 深色 light dark', 'HUD 不透明度', '显示雷达地图', '显示顶部计分板', '显示击杀信息', '雷达玩家标记|头像 编号', '准备阶段放大出生点|雷达 小地图 身位 分屏 冻结时间 开局 缩放', '简单中卡模式', '自动收起地图栏和道具栏', '自动收起队名','GSI 配置文件|安装 CS2'] },
  { id: 'teams-sides', label: '战队与换边', icon: 'swap_horiz',
    items: ['HUD 战队配色|调色盘 代表色 CT T 自定义 颜色', '固定战队左右位置', '手动交换战队名'] },
  { id: 'obs-cameras', label: 'OBS 镜头', icon: 'videocam',
    items: ['跟随观察选手切换 OBS|摄像机','OBS WebSocket 主机|IP 地址','OBS WebSocket 端口','OBS 场景名称','OBS WebSocket 密码'] },
  { id: 'shortcuts', label: '快捷键', icon: 'keyboard',
    items: ['HUD 开关','显示战绩板','交换战队名','发送已选 Tips','收起地图栏'] },
  { id: 'appearance', label: '主题与背景', icon: 'palette',
    items: ['选择背景|壁纸','毛玻璃模式|磨砂强度 玻璃 透明 glass','跟随背景取色','动态配色风格|莫奈 CMF 柔和 鲜艳 混搭 表现力 Tonal Spot Vibrant Expressive Fruit Salad','界面明暗|深色 浅色 夜间','背景可见度|透明度','背景模糊强度'] },
  { id: 'application', label: '应用行为', icon: 'apps',
    items: ['语言|Language English Français Русский 日本語 简体中文','应用更新|检查更新 静默更新 自动更新 版本 更新方式 update automatic silent download','关闭主窗口时|退出 托盘','启动时自动打开 HUD','HUD 运行状态|重载'] },
  { id: 'about', label: '关于', icon: 'info',
    items: ['Mew HUD|关于 版本 wave','哔哩哔哩|作者 S4tsukiCurren B站 bilibili','GitHub|仓库 源码 开源','版本记录|更新 日志 release','赞助|夸克网盘 转存 支持','或者请作者喝杯咖啡？|赞赏码 微信 咖啡'] },
] as const
const sectionKey = 'mew.settings.section'
export const catalog = SECTIONS.flatMap(section=>section.items.map(label=>({
  section, label:label.split('|')[0],
  get keywords(){return [section.label,label,tr(section.label),tr(label.split('|')[0])].join(' ').toLowerCase().replace(/\s/g,'')}
})))

type SaveState = 'ready' | 'saving' | 'error'
type ShortcutField = 'hudToggleShortcut' | 'statsBoardShortcut' | 'teamSwapShortcut' | 'tipsQuickSendShortcut' | 'mapBarShortcut'
type ShortcutEnabledField = 'shortcutEnabled' | 'statsBoardShortcutEnabled' | 'teamSwapShortcutEnabled' | 'tipsQuickSendShortcutEnabled' | 'mapBarShortcutEnabled'
type SettingsSectionId = typeof SECTIONS[number]['id']

function SettingsSection({ id, title, children }: PropsWithChildren<{id: string; title: string}>) {
  return <section className="pd-sheet" id={id} aria-labelledby={id+'-title'}>
    <h2 id={id+'-title'}>{title}</h2>
    <div className="pd-body">{children}</div>
  </section>
}

function shortcutFromKeyboard(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Tab') return null
  event.preventDefault()
  if (event.key === 'Backspace' || event.key === 'Delete' || event.key === 'Escape') return ''
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('CommandOrControl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key.replace(/^Arrow/, '')
  parts.push(key === ' ' ? 'Space' : key)
  return parts.join('+')
}

function SettingsContent(props: Md3AppProps) {
  const { push } = useSnackbar()
  const queue = useMemo(() => window.umaAPI ? new SettingsSaveQueue(window.umaAPI.saveConfig) : null, [])
  const [model, setModel] = useState<SettingsModel>(() => getSettingsSnapshot() || ({
      ...SETTINGS_DEFAULTS,
      appearance: {
        dynamicColor: props.dynamicColor,
        colorMode: props.colorMode,
        colorEngine: props.monetStyle,
        backgroundOpacity: props.appearance.opacity,
        backgroundBlur: props.appearance.blur,
        liquidGlass: props.appearance.liquidGlass,
        glassStrength: props.appearance.glassStrength,
      },
    }))

  const protectedAir=useAirLock()
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() =>
    SECTIONS.find(s=>s.id===(props.target?.setting||localStorage.getItem(sectionKey)))?.id || 'hud-output')
  useEffect(()=>{
    const node=sheet.current
    if(!node||!protectedAir||!['hud-output','teams-sides','obs-cameras'].includes(activeSection))return
    const controls=Array.from(node.querySelectorAll<HTMLElement>('.pd-body > :not(.pd-layout-launch)'))
    const active=controls.filter(el=>!el.inert)
    active.forEach(el=>{el.inert=true;el.setAttribute('data-locked','')})
    return ()=>active.forEach(el=>{el.inert=false;el.removeAttribute('data-locked')})
  },[protectedAir,activeSection])
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState<{label:string}|null>(props.target?.label?{label:props.target.label}:null)
  useEffect(()=>{
    localStorage.setItem(sectionKey,activeSection)
    const frame=requestAnimationFrame(()=>{
      sheet.current?.parentElement?.querySelector('.pd-index button[aria-current]')?.scrollIntoView({block:'nearest'})
    })
    return ()=>cancelAnimationFrame(frame)
  },[activeSection])
  const filter = query.toLowerCase().replace(/\s/g,'')
  const results = catalog.filter(item=>item.keywords.includes(filter))
  useEffect(()=>{
    const hotkey = (e:KeyboardEvent)=>{
      if (e.ctrlKey && e.key.toLowerCase()==='f' && !(e.target as HTMLElement)?.closest('.md3e-shortcut-row')) {
        e.preventDefault()
        search.current?.select()
      }
    }
    window.addEventListener('keydown',hotkey)
    return ()=>window.removeEventListener('keydown',hotkey)
  },[])
  useEffect(()=>{
    if (!jump || !sheet.current) return
    const items = sheet.current.querySelectorAll<HTMLElement>('.md3e-setting-row,.md3e-setting-block,.md3e-slider-field,.md3e-field,.md3e-shortcut-row,.pd-layouts,.pd-art,.pd-layout-launch,.about-link,.about-sign,.about-version,.about-coffee')
    const target = Array.from(items).find(el=>!el.closest('[inert]') && (el.textContent?.includes(tr(jump.label)) || el.getAttribute('aria-label')===tr(jump.label)))
    target?.scrollIntoView({block:'center',behavior:reduceMotion()?'instant':'smooth'})
    if (!reduceMotion()) target?.animate([{outline:'3px solid transparent'},{outline:'3px solid var(--key)',offset:.3},{outline:'3px solid transparent'}],1100)
  },[jump])
  const [sectionDirection, setSectionDirection] = useState<'forward' | 'backward'>('forward')
  const [saveState, setSaveState] = useState<SaveState>('ready')
  const [showSaving, setShowSaving] = useState(false)
  useEffect(() => {
    if (saveState !== 'saving') { setShowSaving(false); return }
    const timer = window.setTimeout(() => setShowSaving(true), 150)
    return () => window.clearTimeout(timer)
  }, [saveState])
  const status = saveState === 'saving' && !showSaving ? 'ready' : saveState
  const [saveError, setSaveError] = useState('')
  const pendingSaves = useRef(0)
  const persistedApplication = useRef(model.application)

  const selectSection = (next: SettingsSectionId, label?:string) => {
    setQuery('')
    setJump(label?{label}:null)
    localStorage.setItem(sectionKey,next)
    if(next===activeSection&&!label) sheet.current?.scrollTo({top:0,behavior:reduceMotion()?'instant':'smooth'})
    if (next === activeSection) return
    const currentIndex = SECTIONS.findIndex(section => section.id === activeSection)
    const nextIndex = SECTIONS.findIndex(section => section.id === next)
    setSectionDirection(nextIndex > currentIndex ? 'forward' : 'backward')
    setActiveSection(next)
  }

  type Step={section:'hud';from:Record<string,unknown>;to:Record<string,unknown>}
  const trail=useRef({undo:[] as Step[],redo:[] as Step[]})
  const before=useRef(model.hud)
  const updateSection = <K extends keyof SettingsModel>(section: K, patch: Partial<SettingsModel[K]>) => {
    setModel(current => {
      const next = { ...current, [section]: { ...current[section], ...patch } }
      setSettingsSnapshot(next)
      return next
    })
  }

  const savePatch = async (
    section: SettingsSection,
    patch: Record<string, unknown>,
    options: { successText?: string; onError?: () => void } = {},
  ) => {
    if (!queue) {
      options.onError?.()
      push(tr('当前环境不支持桌面设置写入'), 'error')
      return false
    }
    const step:Step|null=section==='hud'&&!replaying.current?{section,from:Object.fromEntries(Object.keys(patch).map(k=>[k,before.current[k as keyof typeof before.current]])),to:patch}:null
    if(section==='hud')before.current={...before.current,...patch}
    pendingSaves.current += 1
    setSaveState('saving')
    setSaveError('')
    try {
      await queue.enqueue(section, patch)
      if(step&&JSON.stringify(step.from)!==JSON.stringify(step.to)){
        trail.current.undo.push(step);trail.current.undo=trail.current.undo.slice(-48);trail.current.redo=[]
      }
      if (options.successText) push(options.successText, 'success')
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : tr('设置保存失败')
      options.onError?.()
      setSaveError(message)
      setSaveState('error')
      push(message, 'error')
      return false
    } finally {
      pendingSaves.current -= 1
      if (pendingSaves.current === 0) setSaveState(current => current === 'error' ? 'error' : 'ready')
    }
  }

  const replaying=useRef(false)
  async function restore(redo:boolean){
    if(protectedAir||pendingSaves.current||replaying.current)return
    const {undo,redo:future}=trail.current,src=redo?future:undo,dst=redo?undo:future
    const step=src[src.length-1]
    if(!step)return
    replaying.current=true
    try{
      const patch=redo?step.to:step.from
      if(await savePatch(step.section,patch)){
        updateSection(step.section,patch);src.pop();dst.push(step)
        toast(redo?tr('已重做显示设置'):tr('已撤销显示设置'))
      }
    }finally{replaying.current=false}
  }
  useDeskHistory(()=>void restore(false),()=>void restore(true))
  const offerHudReload = () => {
    if (!props.hudRunning) return
    push(tr('重新加载 HUD 后应用新布局'), 'info', {
      label: tr('立即重新加载'),
      run: props.onReloadHUD,
    })
  }

  useEffect(() => {
    let active = true
    loadSettingsSnapshot().then(next => {
      if (!active || !next) return
      setModel(current => current === next ? current : next)
      before.current=next.hud
      persistedApplication.current = next.application
    }).catch(error => {
      if (!active) return
      const message = error instanceof Error ? error.message : tr('无法读取设置')
      setSaveState('error')
      setSaveError(message)
      push(message, 'error')
    })
    return () => { active = false }
  }, [push])

  useEffect(() => window.umaAPI?.onTeamNamesSwapped(({ swapped }) => {
    updateSection('hud', { manualTeamNameSwap: swapped, ...(swapped ? { fixedTeamPositions: false } : {}) })
  }), [])

  const chooseBackground = async () => {
    if (!window.umaAPI) return
    const previous = props.appearance
    const result = await window.umaAPI.chooseDashboardBackground()
    if (result.canceled) return
    if (result.error || !result.path || !result.dataUrl) {
      push(result.error || tr('无法读取所选背景图'), 'error')
      return
    }
    const next = { ...previous, path: result.path, dataUrl: result.dataUrl, sourceKey: result.cacheKey || result.path }
    props.onAppearanceChange(next)
    await savePatch('appearance', { dashboardBackground: result.path }, {
      successText: tr('背景图已更新'),
      onError: () => props.onAppearanceChange(previous),
    })
  }

  const removeBackground = async () => {
    const previous = props.appearance
    props.onAppearanceChange({ ...previous, path: '', dataUrl: '', sourceKey: '' })
    await savePatch('appearance', { dashboardBackground: '' }, {
      successText: tr('背景图已移除'),
      onError: () => props.onAppearanceChange(previous),
    })
  }

  const setAppearanceValue = <K extends keyof SettingsModel['appearance']>(key: K, value: SettingsModel['appearance'][K]) => {
    updateSection('appearance', { [key]: value })
    if (key === 'dynamicColor') props.onDynamicColorChange(value as boolean)
    if (key === 'colorMode') props.onColorModeChange(value as SettingsModel['appearance']['colorMode'])
    if (key === 'colorEngine') props.onMonetStyleChange(value as SettingsModel['appearance']['colorEngine'])
    void savePatch('appearance', { [key]: value })
  }

  const previewGlass = (patch: Partial<Pick<Md3AppProps['appearance'], 'liquidGlass' | 'glassStrength'>>) => {
    updateSection('appearance', patch)
    props.onAppearanceChange({ ...props.appearance, ...patch })
  }

  const setTeamColorMode = (mode: TeamColorMode) => {
    updateSection('hud', { teamColorMode: mode })
    void savePatch('hud', teamColorPatch(mode))
  }


  const saveShortcutPatch = async (patch: Partial<SettingsModel['application']>) => {
    const previous = persistedApplication.current
    const candidate = { ...model.application, ...patch }
    if (patch.mapBarShortcutEnabled === true && model.hud.autoCollapseMapBar) {
      updateSection('hud', { autoCollapseMapBar: false })
      void savePatch('hud', { autoCollapseMapBar: false })
    }
    updateSection('application', patch)
    if (shortcutDuplicate(candidate)) {
      updateSection('application', previous)
      push(tr('已启用的快捷键不能重复'), 'error')
      return
    }
    const ok = await savePatch('application', patch, { onError: () => updateSection('application', previous) })
    if (ok) persistedApplication.current = candidate
  }

  const setLaunchOnStartup = async (enabled: boolean) => {
    if (!queue || !window.umaAPI) return
    const previous = model.application.launchHudOnStartup
    updateSection('application', { launchHudOnStartup: enabled })
    pendingSaves.current += 1
    setSaveState('saving')
    try {
      const result = await queue.enqueueTask(() => window.umaAPI!.setLaunchHudOnStartup(enabled))
      if (!result.success) throw new Error(result.error || tr('启动项设置失败'))
      persistedApplication.current = { ...persistedApplication.current, launchHudOnStartup: enabled }
    } catch (error) {
      updateSection('application', { launchHudOnStartup: previous })
      const message = error instanceof Error ? error.message : tr('启动项设置失败')
      setSaveError(message)
      setSaveState('error')
      push(message, 'error')
    } finally {
      pendingSaves.current -= 1
      if (pendingSaves.current === 0) setSaveState(current => current === 'error' ? 'error' : 'ready')
    }
  }

  const installGsi = async () => {
    if (!window.umaAPI) return
    const result = await window.umaAPI.chooseAndInstallGSI()
    if (result.success) push(tr('GSI 配置已安装'), 'success')
    else if (!result.canceled) push(result.error || tr('GSI 配置安装失败'), 'error')
  }

  const commitObsField = (field: keyof SettingsModel['obs']) => {
    const value = model.obs[field]
    if (field === 'wsHost' && (!model.obs.wsHost.trim() || /[\s/]/.test(model.obs.wsHost))) {
      push(tr('请输入有效的 OBS 主机名或 IP 地址'), 'error')
      return
    }
    if (field === 'port' && (!Number.isInteger(model.obs.port) || model.obs.port < 1 || model.obs.port > 65535)) {
      push(tr('OBS 端口必须是 1 到 65535 的整数'), 'error')
      return
    }
    void savePatch('obs', { [field]: typeof value === 'string' ? value.trim() : value })
  }

  const toggleObsCameras = (enabled: boolean) => {
    if (enabled) {
      const error = validateObs(model.obs)
      if (error) {
        push(error, 'error')
        document.getElementById('md3e-obs-scene')?.focus()
        return
      }
    }
    const patch = { cameraConnectionMode: enabled, ...(enabled ? { simpleCenterCardMode: false } : {}) }
    updateSection('hud', patch)
    void savePatch('hud', patch)
  }

  const language=getLanguage()
  const [switching, setSwitching] = useState(false)
  async function changeLanguage(next: Language) {
    if (switching || next===language) return
    if (queue) {
      setSwitching(true)
      const ok = await savePatch('application',{language:next})
      setSwitching(false)
      if (!ok) return
    }
    persistedApplication.current = {...persistedApplication.current,language:next}
    updateSection('application',{language:next})
    setLanguage(next)
  }

  const themeSnapshot = props.appliedTheme
  const themeOptions = useMemo(() => {
    if (activeSection !== 'appearance') return []
    const sources = themeSnapshot?.previewSources ?? [DEFAULT_SOURCE]
    const contrast = themeSnapshot?.contrast ?? 'standard'
    return (Object.keys(styleLabels) as MonetStyle[]).map(style => {
      const [primary, container, accent] = previewScheme({style, sources, contrast}, model.appearance.colorMode).map(sourceHex)
      return {
        value: style, label: styleLabels[style],
        preview: <svg className="pd-palette" viewBox="0 0 52 32" aria-hidden="true">
          <rect width="52" height="32" rx="9" fill={container}/>
          <path d="M0 19C13 23 19 6 33 11S43 22 52 19V23Q52 32 43 32H9Q0 32 0 23Z" fill={accent}/>
          <path d="M0 14C14 9 23 32 52 14V23Q52 32 43 32H9Q0 32 0 23Z" fill={primary}/>
        </svg>,
      }
    })
  }, [language, activeSection, themeSnapshot?.previewSources, themeSnapshot?.contrast, model.appearance.colorMode])
  const shortcutRows: { enabled: ShortcutEnabledField; field: ShortcutField; title: string; description: string }[] = [
    { enabled: 'shortcutEnabled', field: 'hudToggleShortcut', title: tr('HUD 开关'), description: '' },
    { enabled: 'statsBoardShortcutEnabled', field: 'statsBoardShortcut', title: tr('显示战绩板'), description: '' },
    { enabled: 'teamSwapShortcutEnabled', field: 'teamSwapShortcut', title: tr('交换战队名'), description: tr('队标随队名一起交换') },
    { enabled: 'tipsQuickSendShortcutEnabled', field: 'tipsQuickSendShortcut', title: tr('发送已选 Tips'), description: tr('按播单顺序发送勾选的稿件，最多 6 条') },
    { enabled: 'mapBarShortcutEnabled', field: 'mapBarShortcut', title: tr('收起地图栏'), description: tr('收起后小地图上移') },
  ]


  const layout = model.hud.sideCardLayout==='vertical'?'vertical':model.hud.waveSideCards?'wave':'horizontal'
  const chooseLayout = (id:typeof layouts[number]['id'])=>{
    if (protectedAir||layout===id) return
    const sideCardLayout = id==='vertical'?'vertical':'horizontal'
    const patch = { ...changeOrientation(model.hud,sideCardLayout),sideCardLayout, waveSideCards:id==='wave' } as const
    updateSection('hud',patch)
    void savePatch('hud',patch).then(ok=>{ if(ok && sideCardLayout!==model.hud.sideCardLayout) offerHudReload() })
  }
  const descriptions = {
    'hud-output': layouts.find(l=>l.id===layout)!.title+(language==='zh-CN'?tr('侧卡'):''),
    'teams-sides': model.hud.fixedTeamPositions?tr('固定左右'):model.hud.manualTeamNameSwap?tr('手动交换'):tr('随阵营换边'),
    'obs-cameras': model.hud.cameraConnectionMode?model.obs.sceneName:tr('联动关闭'),
    shortcuts: shortcutRows.filter(r=>model.application[r.enabled]).length+' / '+shortcutRows.length+tr(' 已启用'),
    appearance: (model.appearance.colorMode==='light'?tr('浅色'):tr('深色'))+' · '+styleLabels[model.appearance.colorEngine],
    about: 'Mew HUD '+__MEW_VERSION__,
    application: model.application.closeAction==='tray'?tr('关闭时收至托盘'):tr('关闭时退出'),
  }
  return (
    <div className="pd-root" aria-busy={saveState==='saving'}>
      <aside className="pd-index" aria-label={tr("设置类别")}>
        <div className="pd-find">
          <MdIcon>search</MdIcon>
          <input ref={search} aria-label={tr("查找设置")} placeholder={tr("查找设置")} value={query}
            onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
              if(e.key==='Escape')setQuery('')
              if(e.key==='Enter' && filter && results[0])selectSection(results[0].section.id,results[0].label)
            }}/>
          {query?<MdIconButton icon="close" label={tr("清空")} onClick={()=>setQuery('')}/>:<kbd>Ctrl F</kbd>}
        </div>
        <nav>{filter?results.length?results.map(({section,label})=>
          <button type="button" key={section.id+label} onClick={()=>selectSection(section.id,label)}>
            <MdIcon>{section.icon}</MdIcon><span>{tr(label)}<small>{tr(section.label)}</small></span>
          </button>):<p>{tr("未找到设置")}</p>:SECTIONS.map(section=>
          <button type="button" key={section.id} aria-current={activeSection===section.id?'page':undefined} onClick={()=>selectSection(section.id)}>
            <MdIcon filled={activeSection===section.id}>{section.icon}</MdIcon>
            <span>{tr(section.label)}<small>{descriptions[section.id]}</small></span>
          </button>)}</nav>
        {(activeSection!=='about'||status!=='ready')&&<div className={'pd-save is-'+status} role="status">
          <MdIcon key={status}>{status==='error'?'error':status==='saving'?'sync':'check_circle'}</MdIcon>
          {status==='error'?saveError||tr('保存失败'):status==='saving'?tr('正在保存'):protectedAir&&['hud-output','teams-sides','obs-cameras'].includes(activeSection)?tr('播出已锁定'):tr('自动保存')}
        </div>}
      </aside>
      <div ref={sheet} data-airlock={protectedAir} key={activeSection} className="pd-scroll" data-direction={sectionDirection}>
        {activeSection === 'about' && <AboutPage/>}
        {activeSection === 'appearance' && <SettingsSection id="appearance" title={tr("主题与背景")}>

          <div className="pd-art" style={{backgroundImage:props.appearance.dataUrl?'url('+props.appearance.dataUrl+')':undefined}}>
            {!props.appearance.dataUrl&&<svg viewBox="0 0 900 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <rect width="900" height="190" fill="var(--accent)"/>
              <circle cx="650" cy="85" r="63" fill="var(--md-sys-color-tertiary)"/>
              <path d="M0 60Q100 0 280 85T600 113T900 40V190H0Z" fill="var(--key)"/>
              <path d="M0 105Q130 50 420 112T740 127T900 100V190H0Z" fill="var(--md-sys-color-tertiary-container)"/>
              <path d="M0 145Q290 22 525 146T900 115V190H0Z" fill="var(--on)"/>
            </svg>}
            <div data-tip={props.appearance.path||undefined}>
              <strong>{props.appearance.path?tr('自定义背景'):model.appearance.dynamicColor?tr('桌面取色'):tr('默认背景')}</strong>
            </div>
            <div><MdButton icon="image" onClick={() => void chooseBackground()}>{tr("选择背景")}</MdButton>{props.appearance.path && <MdIconButton label={tr("移除背景")} icon="delete" onClick={() => void removeBackground()} />}</div>
          </div>
          <SettingRow title={tr("毛玻璃模式")}>
            <span className="pd-glass-sample" aria-hidden="true"><i /></span>
            <MdSwitch checked={props.appearance.liquidGlass} label={tr("毛玻璃模式")} onChange={liquidGlass => {
              previewGlass({ liquidGlass })
              void savePatch('appearance', { liquidGlass })
            }} />
          </SettingRow>
          <Reveal open={props.appearance.liquidGlass}>
            <MdSlider label={tr("磨砂强度")} value={props.appearance.glassStrength} minimum={0} maximum={100} step={1}
              format={value => value + '%'} onChange={glassStrength => previewGlass({ glassStrength })}
              onCommit={glassStrength => void savePatch('appearance', { glassStrength })} />
          </Reveal>
          <SettingRow title={tr("跟随背景取色")} description={tr("未设背景时，使用桌面壁纸取色")}>
            <MdSwitch checked={model.appearance.dynamicColor} label={tr("跟随背景取色")} onChange={value => setAppearanceValue('dynamicColor', value)} />
          </SettingRow>
          <div className="md3e-setting-block">
            <span>{tr("动态配色风格")}</span>
            <SegmentedChoice tone="tertiary" label={tr("动态配色风格")} value={model.appearance.colorEngine}
              options={themeOptions} onChange={value => setAppearanceValue('colorEngine', value)} />
          </div>
          <div className="md3e-setting-block">
            <span>{tr("界面明暗")}</span><SegmentedChoice compact tone="primary" label={tr("界面明暗")} value={model.appearance.colorMode} options={[
              { value: 'light', label: tr('浅色'), icon: 'light_mode' },
              { value: 'dark', label: tr('深色'), icon: 'dark_mode' },
            ]} onChange={value => setAppearanceValue('colorMode', value)} />
          </div>
          {themeSnapshot && <div className="md3e-theme-sources" aria-label={tr("当前来源色")}>
            <span><i style={{ backgroundColor: themeSnapshot.source }} />{tr("主色")} <code>{themeSnapshot.source}</code></span>
            {themeSnapshot.tertiarySource && <span><i style={{ backgroundColor: themeSnapshot.tertiarySource }} />{tr("辅助色")} <code>{themeSnapshot.tertiarySource}</code></span>}
          </div>}
          <div className="md3e-slider-pair">
            <MdSlider label={tr("背景可见度")} value={model.appearance.backgroundOpacity} minimum={0} maximum={1} step={0.01} format={value => `${Math.round(value * 100)}%`} onChange={value => { updateSection('appearance', { backgroundOpacity: value }); props.onAppearanceChange({ ...props.appearance, opacity: value }) }} onCommit={value => void savePatch('appearance', { backgroundOpacity: value })} />
            <MdSlider label={tr("背景模糊强度")} value={model.appearance.backgroundBlur} minimum={0} maximum={32} step={1} format={value => `${value}px`} onChange={value => { updateSection('appearance', { backgroundBlur: value }); props.onAppearanceChange({ ...props.appearance, blur: value }) }} onCommit={value => void savePatch('appearance', { backgroundBlur: value })} />
          </div>
        </SettingsSection>}
        {activeSection === 'hud-output' && <SettingsSection id="hud-output" title={tr("侧卡布局")}>

          <div className="pd-layouts" data-hud-tone={model.hud.hudColorMode} role="group" aria-label={tr("侧卡布局")}>
            {layouts.map(l=><button key={l.id} type="button" aria-pressed={l.id===layout} onClick={()=>chooseLayout(l.id)}>
              <span><LayoutGlyph kind={l.id}/></span>
              <strong>{l.title}<MdIcon>{l.id===layout?'check_circle':'radio_button_unchecked'}</MdIcon></strong>
            </button>)}
          </div>
          <Reveal open={layout==='vertical'}>
            <SettingRow title={tr("轻量侧卡")}><MdSwitch checked={model.hud.sideCardGlass === 'dark'} label={tr("轻量侧卡")} onChange={value => {
              const sideCardGlass = value ? 'dark' : 'off'
              updateSection('hud', { sideCardGlass })
              void savePatch('hud', { sideCardGlass })
            }} /></SettingRow>
            <MdSlider label={tr("侧卡纹理")} value={model.hud.sideCardTexture} minimum={0} maximum={100} step={1} format={value => value + '%'} onChange={value => updateSection('hud', { sideCardTexture: value })} onCommit={value => void savePatch('hud', { sideCardTexture: value })} />
          </Reveal>

          <h3>{tr("画面布局")}</h3>
          <button type="button" aria-label={tr("组件布局")} className="pd-layout-launch" onClick={()=>props.setPage('component-layout')}>
            <LayoutThumbnail hud={model.hud}/>
            <span><strong>{tr("组件布局")}</strong><small>{tr("位置、缩放与字体")}</small></span>
            <MdIcon>arrow_forward</MdIcon>
          </button>
          <div className="md3e-setting-block"><span>{tr("HUD 明暗模式")}</span><SegmentedChoice compact tone="primary" label={tr("HUD 明暗模式")} value={model.hud.hudColorMode} options={[
            { value: 'dark', label: tr('暗色'), icon: 'dark_mode' },
            { value: 'light', label: tr('浅色'), icon: 'light_mode' },
          ]} onChange={value => { updateSection('hud', { hudColorMode: value }); void savePatch('hud', { hudColorMode: value }) }} /></div>
          <MdSlider label={tr("HUD 不透明度")} value={model.hud.overlayOpacity} minimum={0.2} maximum={1} step={0.01} format={value => `${Math.round(value * 100)}%`} onChange={value => updateSection('hud', { overlayOpacity: value })} onCommit={value => void savePatch('hud', { overlayOpacity: value })} />
          <h3>{tr("画面内容")}</h3>
          <div className="pd-toggles">
          <SettingRow title={tr("显示雷达地图")} icon="radar"><MdSwitch checked={model.features.radar} label={tr("显示雷达地图")} onChange={value => { updateSection('features', { radar: value }); void savePatch('features', { radar: value }) }} /></SettingRow>
          <SettingRow title={tr("显示顶部计分板")} icon="scoreboard"><MdSwitch checked={model.features.scoreboard} label={tr("显示顶部计分板")} onChange={value => { updateSection('features', { scoreboard: value }); void savePatch('features', { scoreboard: value }) }} /></SettingRow>
          <SettingRow title={tr("显示击杀信息")} icon="bolt"><MdSwitch checked={model.features.killFeed} label={tr("显示击杀信息")} onChange={value => { updateSection('features', { killFeed: value }); void savePatch('features', { killFeed: value }) }} /></SettingRow>

          </div>
          <div className="md3e-setting-block"><span>{tr("雷达玩家标记")}</span><SegmentedChoice compact label={tr("雷达玩家标记")} value={model.hud.radarPlayerMode} options={[
            { value: 'number', label: tr('数字编号'), icon: 'tag' }, { value: 'photo', label: tr('选手头像'), icon: 'person' },
          ]} onChange={value => { updateSection('hud', { radarPlayerMode: value }); void savePatch('hud', { radarPlayerMode: value }) }} /></div>
          <SettingRow title={tr("准备阶段放大出生点")} description={tr("小地图分屏显示双方出生身位，准备结束前恢复全图")}><MdSwitch checked={model.hud.radarSpawnZoom} label={tr("准备阶段放大出生点")} onChange={value => { updateSection('hud', { radarSpawnZoom: value }); void savePatch('hud', { radarSpawnZoom: value }) }} /></SettingRow>
          <SettingRow title={tr("简单中卡模式")} description={tr("保留选手照片，使用 OBS 中卡布局")}><MdSwitch checked={model.hud.simpleCenterCardMode} label={tr("简单中卡模式")} onChange={value => { const patch = { simpleCenterCardMode: value, ...(value ? { cameraConnectionMode: false } : {}) }; updateSection('hud', patch); void savePatch('hud', patch) }} /></SettingRow>
          <SettingRow title={tr("自动收起地图栏和道具栏")} description={tr("准备阶段完整显示，开局后依次收起地图栏和道具栏")}><MdSwitch checked={model.hud.autoCollapseMapBar} label={tr("自动收起地图栏和道具栏")} onChange={value => { const patch = { autoCollapseMapBar: value }; updateSection('hud', patch); if (value) { updateSection('application', { mapBarShortcutEnabled: false }); void savePatch('application', { mapBarShortcutEnabled: false }) }; void savePatch('hud', patch) }} /></SettingRow>
          <SettingRow title={tr("自动收起队名")} description={tr("开局后收起长队名，为顶部计分板留出空间")}><MdSwitch checked={model.hud.autoCollapseTeamNames} label={tr("自动收起队名")} onChange={value => { updateSection('hud', { autoCollapseTeamNames: value }); void savePatch('hud', { autoCollapseTeamNames: value }) }} /></SettingRow>

          <h3>{tr("对局数据")}</h3>
          {model.hud.dataMode === 'gsi' && <SettingRow title={tr("GSI 配置文件")} description={tr("安装到 CS2 的 cfg 目录")} icon="install_desktop"><MdButton variant="outlined" icon="download" onClick={() => void installGsi()}>{tr("安装到 CS2")}</MdButton></SettingRow>}
        </SettingsSection>}

        {activeSection === 'teams-sides' && <SettingsSection id="teams-sides" title={tr("战队与换边")}>
          <div className="md3e-setting-block"><span>{tr("HUD 战队配色")}</span><SegmentedChoice tone="tertiary" label={tr("HUD 战队配色")} value={model.hud.teamColorMode} options={[
            { value: 'default', label: tr('默认阵营色'), icon: 'shield', description: tr('CT 蓝，T 红') },
            { value: 'team', label: tr('战队代表色'), icon: 'groups', description: tr('从战队档案或队标取色') },
            { value: 'custom', label: tr('自定义'), icon: 'colorize', description: tr('分别设置两队颜色') },
          ]} onChange={setTeamColorMode} /></div>
          <Reveal open={model.hud.teamColorMode==='team'}>
            <TeamPaletteChoices hud={model.hud} onChange={teamPaletteStyle=>{
              const patch={teamPaletteStyle}
              updateSection('hud',patch)
              void savePatch('hud',patch)
            }}/>
          </Reveal>
          <Reveal open={model.hud.teamColorMode==='custom'}><div className="md3e-color-fields">
            <ColorWell label={tr("CT 颜色")} value={model.hud.customCtThemeColor} onChange={color => {
              updateSection('hud', { customCtThemeColor: color })
              void savePatch('hud', { customCtThemeColor: color })
            }} />
            <ColorWell label={tr("T 颜色")} value={model.hud.customTThemeColor} onChange={color => {
              updateSection('hud', { customTThemeColor: color })
              void savePatch('hud', { customTThemeColor: color })
            }} />
          </div></Reveal>
          <SettingRow title={tr("固定战队左右位置")} description={tr("换边时队伍不动，阵营色和雷包进度随之切换")}><MdSwitch checked={model.hud.fixedTeamPositions} label={tr("固定战队左右位置")} onChange={value => { const patch = { fixedTeamPositions: value, ...(value ? { manualTeamNameSwap: false } : {}) }; updateSection('hud', patch); void savePatch('hud', patch) }} /></SettingRow>
          <SettingRow title={tr("手动交换战队名")} description={tr("未绑定战队时，用快捷键交换队名和队标")}><MdSwitch checked={model.hud.manualTeamNameSwap} label={tr("手动交换战队名")} onChange={value => { const patch = { manualTeamNameSwap: value, ...(value ? { fixedTeamPositions: false } : {}) }; updateSection('hud', patch); void savePatch('hud', patch) }} /></SettingRow>
        </SettingsSection>}

        {activeSection === 'obs-cameras' && <SettingsSection id="obs-cameras" title={tr("OBS 选手摄像机")}>
          <SettingRow title={tr("跟随观察选手切换 OBS")} description={tr("切换观战视角时，显示对应选手的摄像头")}><MdSwitch checked={model.hud.cameraConnectionMode} label={tr("跟随观察选手切换 OBS")} onChange={toggleObsCameras} /></SettingRow>
          <div className="md3e-field-grid">
            <TextField label={tr("OBS WebSocket 主机")} leadingIcon="dns" value={model.obs.wsHost} placeholder="127.0.0.1" onChange={event => updateSection('obs', { wsHost: event.target.value })} onBlur={() => commitObsField('wsHost')} />
            <TextField label={tr("OBS WebSocket 端口")} leadingIcon="lan" type="number" min={1} max={65535} value={model.obs.port} onChange={event => updateSection('obs', { port: Number(event.target.value) })} onBlur={() => commitObsField('port')} />
            <TextField id="md3e-obs-scene" label={tr("OBS 场景名称")} leadingIcon="movie" value={model.obs.sceneName} error={model.hud.cameraConnectionMode && !model.obs.sceneName.trim() ? tr('启用摄像机联动时必填') : undefined} onChange={event => updateSection('obs', { sceneName: event.target.value })} onBlur={() => commitObsField('sceneName')} />
            <TextField label={tr("OBS WebSocket 密码")} leadingIcon="key" type="password" value={model.obs.password} autoComplete="off" onChange={event => updateSection('obs', { password: event.target.value })} onBlur={() => commitObsField('password')} />
          </div>

          <div className="md3e-capability-note"><MdIcon>info</MdIcon>{tr("启动 HUD 后自动连接 OBS。镜头联动和简单中卡只能开启一项。")}</div>
        </SettingsSection>}

        {activeSection === 'shortcuts' && <SettingsSection id="shortcuts" title={tr("全局快捷键")}>
          {shortcutRows.map(row => <div className="md3e-shortcut-row" key={row.field}>
            <MdSwitch checked={model.application[row.enabled]} label={tr("启用{0}快捷键",row.title)} onChange={value => void saveShortcutPatch({ [row.enabled]: value })} />
            <span><strong>{row.title}</strong>{row.description&&<small>{row.description}</small>}</span>
            <TextField aria-label={tr("{0}快捷键",row.title)} label={tr("按下组合键")} disabled={!model.application[row.enabled]} readOnly value={model.application[row.field].replace(/CommandOrControl|Control/,'Ctrl').replace(/\+/g,' + ')} onKeyDown={event => { const shortcut = shortcutFromKeyboard(event); if (shortcut !== null) updateSection('application', { [row.field]: shortcut }) }} onBlur={() => void saveShortcutPatch({ [row.field]: model.application[row.field].trim() })} />
          </div>)}
        </SettingsSection>}

        {activeSection === 'application' && <SettingsSection id="application" title={tr("应用行为")}>
          <div className="md3e-setting-block">
            <span>{tr('语言')}</span>
            <div className="pd-language" role="group" aria-label={tr('语言')}>
              {languages.map(code=><button type="button" key={code} lang={code} disabled={switching}
                aria-pressed={code===language} onClick={()=>void changeLanguage(code)}>
                {code===language&&<MdIcon>check</MdIcon>}{languageNames[code]}
              </button>)}
            </div>
          </div>
          <UpdateSettings/>
          <div className="md3e-setting-block"><span>{tr("关闭主窗口时")}</span><SegmentedChoice compact tone="secondary" label={tr("关闭主窗口时")} value={model.application.closeAction} options={[
            { value: 'tray', label: tr('最小化到托盘'), icon: 'dock_to_bottom' },
            { value: 'quit', label: tr('退出应用'), icon: 'logout' },
          ]} onChange={value => { updateSection('application', { closeAction: value }); persistedApplication.current = { ...persistedApplication.current, closeAction: value }; void savePatch('application', { closeAction: value }) }} /></div>
          <SettingRow title={tr("启动时自动打开 HUD")}><MdSwitch checked={model.application.launchHudOnStartup} label={tr("启动时自动打开 HUD")} onChange={value => void setLaunchOnStartup(value)} /></SettingRow>
          <SettingRow title={tr("HUD 运行状态")} description={props.hudReason || props.hudLabel} icon={props.hudRunning ? 'sensors' : 'sensors_off'}>
            <div className="md3e-inline-actions"><MdButton variant={props.hudRunning ? 'outlined' : 'filled'} icon={props.hudRunning ? 'stop_circle' : 'play_arrow'} disabled={!props.desktopAvailable || props.hudBusy} onClick={props.onToggleHUD}>{props.hudBusy ? tr('处理中') : props.hudPending ? tr('取消启动') : props.hudRunning ? tr('关闭 HUD') : tr('启动 HUD')}</MdButton>{props.hudRunning && <MdIconButton label={tr("重新加载 HUD")} icon="refresh" disabled={props.hudBusy} onClick={props.onReloadHUD} />}</div>
          </SettingRow>
        </SettingsSection>}
      </div>
    </div>
  )
}

export default function Md3SettingsPage(props: Md3AppProps) {
  return <SnackbarProvider><SettingsContent {...props} /></SnackbarProvider>
}
