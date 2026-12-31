import { tr, languageOf, type Language } from '../../i18n'
import { normalizeType, type Typography } from './type'
import { normalizeMonetStyle, type ColorMode, type MonetStyle } from '../../theme/monet'

export type TeamColorMode = 'default' | 'team' | 'custom'
export type TeamPaletteStyle = 'mew' | 'cmf-2026' | 'tonal-spot' | 'vibrant' | 'expressive' | 'fruit-salad'
export type RuntimeMode = 'off' | 'audio-only' | 'solo' | 'live2d-only'
export type HudStyle = 'md3' | 'classic'
export type SideCardLayout = 'horizontal' | 'vertical'
export type DataMode = 'gsi' | 'vscript'
export type RadarPlayerMode = 'number' | 'photo'
export type CloseAction = 'tray' | 'quit'
export type Live2DMapping = {
  motion: string
  expression: string
  randomize: boolean
  holdMs: number
  cooldownMs: number
}
export type Live2DConfig = {
  enabled: boolean
  modelId: string
  scale: number
  mappings: Record<string, Live2DMapping>
}

export const LIVE2D_EVENT_OPTIONS = [
  { id: 'round-start', get label(){return tr('回合开始')}, get description(){return tr('新回合进入待机状态')} },
  { id: 'round-win', get label(){return tr('回合胜利')}, get description(){return tr('当前队伍赢下回合')} },
  { id: 'round-loss', get label(){return tr('回合失败')}, get description(){return tr('当前队伍输掉回合')} },
  { id: 'kill', get label(){return tr('完成击杀')}, get description(){return tr('观察选手获得击杀')} },
  { id: 'multi-kill', get label(){return tr('连续击杀')}, get description(){return tr('短时间内完成多次击杀')} },
  { id: 'damage-heavy', get label(){return tr('受到重伤')}, get description(){return tr('生命值大幅下降')} },
  { id: 'low-health', get label(){return tr('进入低血量')}, get description(){return tr('生命值低于 35')} },
  { id: 'death', get label(){return tr('被击杀')}, get description(){return tr('观察选手死亡')} },
  { id: 'bomb-plant', get label(){return tr('开始下包')}, get description(){return tr('炸弹安装动作开始')} },
  { id: 'bomb-planted', get label(){return tr('下包完成')}, get description(){return tr('炸弹已安装')} },
  { id: 'defuse-start', get label(){return tr('开始拆包')}, get description(){return tr('拆包动作开始')} },
  { id: 'defuse-abort', get label(){return tr('拆包中断')}, get description(){return tr('拆包动作被打断')} },
  { id: 'bomb-exploded', get label(){return tr('炸弹爆炸')}, get description(){return tr('炸弹倒计时结束')} },
  { id: 'clutch', get label(){return tr('残局状态')}, get description(){return tr('成为队伍最后存活者')} },
] as const

const LIVE2D_DEFAULT_MAPPINGS: Record<string, Live2DMapping> = {
  'round-start': { motion: 'idle01', expression: 'eve_default', randomize: false, holdMs: 1200, cooldownMs: 1200 },
  'round-win': { motion: 'gattsu01', expression: 'eve_smile02', randomize: false, holdMs: 3400, cooldownMs: 1800 },
  'round-loss': { motion: 'sad01', expression: 'cry01', randomize: false, holdMs: 3200, cooldownMs: 1800 },
  kill: { motion: 'smile01', expression: 'eve_smile02', randomize: true, holdMs: 1400, cooldownMs: 700 },
  'multi-kill': { motion: 'kime01', expression: 'eve_special01', randomize: true, holdMs: 2600, cooldownMs: 1200 },
  'damage-heavy': { motion: 'surprised01', expression: 'surprised01', randomize: false, holdMs: 1800, cooldownMs: 500 },
  'low-health': { motion: 'serious01', expression: 'eve_serious', randomize: false, holdMs: 2200, cooldownMs: 1200 },
  death: { motion: 'cry01', expression: 'cry01', randomize: false, holdMs: 3200, cooldownMs: 1200 },
  'bomb-plant': { motion: 'eeto01', expression: 'eve_serious', randomize: false, holdMs: 1800, cooldownMs: 1000 },
  'bomb-planted': { motion: 'serious01', expression: 'eve_serious', randomize: false, holdMs: 2400, cooldownMs: 1200 },
  'defuse-start': { motion: 'eeto01', expression: 'eve_serious', randomize: false, holdMs: 1800, cooldownMs: 1000 },
  'defuse-abort': { motion: 'surprised01', expression: 'surprised01', randomize: false, holdMs: 1800, cooldownMs: 800 },
  'bomb-exploded': { motion: 'surprised01', expression: 'surprised01', randomize: false, holdMs: 2400, cooldownMs: 1500 },
  clutch: { motion: 'serious02', expression: 'eve_serious', randomize: false, holdMs: 2600, cooldownMs: 1500 },
}

export type ComponentLayoutKey = 'radar' | 'scoreboard' | 'leftPlayers' | 'rightPlayers' | 'centerCard' | 'obsCenterCard' | 'killFeed' | 'tips' | 'music'
export type ComponentLayoutItem = { x: number; y: number; scale: number; gap?: number; opacity?: number }
export type ComponentLayout = Record<ComponentLayoutKey, ComponentLayoutItem>
export type HudComponentScale = { sideCards: number; centerCard: number; scoreboard: number; tips: number }

const COMPONENT_LAYOUT_DEFAULTS: ComponentLayout = {
  radar: { x: 0, y: 0, scale: 1 },
  scoreboard: { x: 0, y: 0, scale: 1 },
  leftPlayers: { x: 0, y: 0, scale: 1 },
  rightPlayers: { x: 0, y: 0, scale: 1 },
  centerCard: { x: 0, y: 0, scale: 1 },
  obsCenterCard: { x: 0, y: 0, scale: 1 },
  killFeed: { x: 0, y: 0, scale: 1 },
  tips: { x: 0, y: 0, scale: 1 },
  music: { x: 0, y: 0, scale: 1 },
}

const HUD_COMPONENT_SCALE_DEFAULTS: HudComponentScale = {
  sideCards: 1,
  centerCard: 1,
  scoreboard: 1,
  tips: 1,
}

export type SettingsModel = {
  appearance: {
    dynamicColor: boolean
    colorMode: ColorMode
    colorEngine: MonetStyle
    backgroundOpacity: number
    backgroundBlur: number
    liquidGlass: boolean
    glassStrength: number
  }
  hud: {
    overlayScale: number
    componentScale: HudComponentScale
    overlayOpacity: number
    radarScale: number
    radarPlayerMode: RadarPlayerMode
    hudColorMode: 'dark' | 'light'
    teamColorMode: TeamColorMode
    teamPaletteStyle: TeamPaletteStyle
    customCtThemeColor: string
    customTThemeColor: string
    fixedTeamPositions: boolean
    manualTeamNameSwap: boolean
    autoCollapseTeamNames: boolean
    radarSpawnZoom: boolean
    autoCollapseMapBar: boolean
    typography: Typography
    componentLayout: ComponentLayout
    inactiveSideLayout?: Pick<ComponentLayout,'leftPlayers'|'rightPlayers'>
    cameraConnectionMode: boolean
    simpleCenterCardMode: boolean
    dataMode: DataMode
    hudStyle: HudStyle
    sideCardLayout: SideCardLayout
    waveSideCards: boolean
    sideCardGlass: 'off' | 'dark'
    sideCardTexture: number
  }
  features: {
    radar: boolean
    scoreboard: boolean
    killFeed: boolean
    roundVictimAvatars: boolean
  }
  obs: {
    wsHost: string
    port: number
    password: string
    sceneName: string
  }
  audio: {
    runtimeMode: RuntimeMode
    observerKillSoundEnabled: boolean
    killSoundTheme: string
    killSoundVolume: number
    weaponKillSounds: Record<string, string>
    live2d: Live2DConfig
  }
  application: {
    shortcutEnabled: boolean
    hudToggleShortcut: string
    statsBoardShortcutEnabled: boolean
    statsBoardShortcut: string
    teamSwapShortcutEnabled: boolean
    teamSwapShortcut: string
    tipsQuickSendShortcutEnabled: boolean
    tipsQuickSendShortcut: string
    mapBarShortcutEnabled: boolean
    mapBarShortcut: string
    live2dInteractionLockShortcutEnabled: boolean
    live2dInteractionLockShortcut: string
    language: Language
    closeAction: CloseAction
    launchHudOnStartup: boolean
  }
}

export const SETTINGS_DEFAULTS: SettingsModel = {
  appearance: {
    dynamicColor: true,
    colorMode: 'dark',
    colorEngine: 'cmf-2026',
    backgroundOpacity: 0.38,
    backgroundBlur: 0,
    liquidGlass: false,
    glassStrength: 55,
  },
  hud: {
    overlayScale: 1,
    componentScale: HUD_COMPONENT_SCALE_DEFAULTS,
    overlayOpacity: 1,
    radarScale: 1,
    radarPlayerMode: 'number',
    hudColorMode: 'dark',
    teamColorMode: 'default',
    teamPaletteStyle: 'mew',
    customCtThemeColor: '#7c8df5',
    customTThemeColor: '#e36c81',
    fixedTeamPositions: false,
    manualTeamNameSwap: false,
    autoCollapseTeamNames: true,
    radarSpawnZoom: true,
    autoCollapseMapBar: true,
    typography: {},
    componentLayout: COMPONENT_LAYOUT_DEFAULTS,
    cameraConnectionMode: false,
    simpleCenterCardMode: false,
    dataMode: 'gsi',
    hudStyle: 'md3',
    sideCardLayout: 'horizontal',
    waveSideCards: true,
    sideCardGlass: 'off',
    sideCardTexture: 100,
  },
  features: { radar: true, scoreboard: true, killFeed: false, roundVictimAvatars: false },
  obs: { wsHost: '127.0.0.1', port: 4455, password: '', sceneName: '' },
  audio: {
    runtimeMode: 'off',
    observerKillSoundEnabled: false,
    killSoundTheme: 'imperium',
    killSoundVolume: 0.52,
    weaponKillSounds: {},
    live2d: { enabled: true, modelId: 'dream-festival-4-ur', scale: 1, mappings: LIVE2D_DEFAULT_MAPPINGS },
  },
  application: {
    shortcutEnabled: true,
    hudToggleShortcut: 'Control+Shift+H',
    statsBoardShortcutEnabled: true,
    statsBoardShortcut: 'CommandOrControl+Shift+D',
    teamSwapShortcutEnabled: true,
    teamSwapShortcut: 'CommandOrControl+Shift+S',
    tipsQuickSendShortcutEnabled: true,
    tipsQuickSendShortcut: 'CommandOrControl+Shift+T',
    mapBarShortcutEnabled: true,
    mapBarShortcut: 'CommandOrControl+Shift+M',
    live2dInteractionLockShortcutEnabled: true,
    live2dInteractionLockShortcut: 'CommandOrControl+Shift+L',
    language: 'zh-CN',
    closeAction: 'tray',
    launchHudOnStartup: false,
  },
}

type PlainObject = Record<string, unknown>

function record(value: unknown): PlainObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as PlainObject
    : {}
}

function bool(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback
}

function text(value: unknown, fallback: string) {
  return typeof value === 'string' ? value : fallback
}

export function clampNumber(value: unknown, minimum: number, maximum: number, fallback: number) {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(maximum, Math.max(minimum, parsed))
}

function hex(value: unknown, fallback: string) {
  const candidate = text(value, '').trim()
  return /^#[0-9a-f]{6}$/i.test(candidate) ? candidate.toLowerCase() : fallback
}

function normalizeWeaponKillSounds(value: unknown) {
  const source = record(value)
  const result: Record<string, string> = {}
  Object.entries(source).forEach(([weapon, theme]) => {
    if (!weapon || typeof theme !== 'string') return
    const normalized = theme.trim().toLowerCase()
    if (normalized === 'none' || normalized === 'synth' || /^[a-z0-9-]+$/.test(normalized)) result[weapon] = normalized
  })
  return result
}

function normalizeLive2D(value: unknown): Live2DConfig {
  const source = record(value)
  const mappings = { ...LIVE2D_DEFAULT_MAPPINGS } as Record<string, Live2DMapping>
  const input = record(source.mappings)
  Object.keys(LIVE2D_DEFAULT_MAPPINGS).forEach(id => {
    const item = record(input[id])
    const fallback = LIVE2D_DEFAULT_MAPPINGS[id]
      mappings[id] = {
        motion: text(item.motion, fallback.motion),
        expression: text(item.expression, fallback.expression),
        randomize: bool(item.randomize, fallback.randomize),
      holdMs: Math.round(clampNumber(item.holdMs, 0, 12000, fallback.holdMs)),
      cooldownMs: Math.round(clampNumber(item.cooldownMs, 0, 12000, fallback.cooldownMs)),
    }
  })
    return {
      enabled: bool(source.enabled, SETTINGS_DEFAULTS.audio.live2d.enabled),
      modelId: text(source.modelId, SETTINGS_DEFAULTS.audio.live2d.modelId),
      scale: clampNumber(source.scale, 0.55, 1.55, SETTINGS_DEFAULTS.audio.live2d.scale),
      mappings,
  }
}

export function normalizeSettings(source: unknown): SettingsModel {
  const root = record(source)
  const appearance = record(root.appearance)
  const hud = record(root.hud)
  const features = record(root.features)
  const obs = record(root.obs)
  const playground = record(root.playground)
  const application = record(root.application)

  const teamColorMode: TeamColorMode = hud.customTeamColorTheme === true
    ? 'custom'
    : hud.teamColorTheme === true ? 'team' : 'default'
  const teamPaletteStyle: TeamPaletteStyle = hud.teamPaletteStyle === 'cmf-2026' || hud.teamPaletteStyle === 'tonal-spot' || hud.teamPaletteStyle === 'vibrant' || hud.teamPaletteStyle === 'expressive' || hud.teamPaletteStyle === 'fruit-salad'
    ? hud.teamPaletteStyle
    : 'mew'
  const runtimeMode: RuntimeMode = playground.live2dOnlyEnabled === true
    ? 'live2d-only'
    : playground.soloHudEnabled === true || hud.hudStyle === 'solo-gemini'
    ? 'solo'
    : playground.killSoundOnlyEnabled === true ? 'audio-only' : 'off'

  return {
    appearance: {
      dynamicColor: bool(appearance.dynamicColor, SETTINGS_DEFAULTS.appearance.dynamicColor),
      colorMode: appearance.colorMode === 'light' ? 'light' : 'dark',
      colorEngine: normalizeMonetStyle(appearance.colorEngine),
      backgroundOpacity: clampNumber(appearance.backgroundOpacity, 0, 1, SETTINGS_DEFAULTS.appearance.backgroundOpacity),
      liquidGlass: bool(appearance.liquidGlass, SETTINGS_DEFAULTS.appearance.liquidGlass),
      glassStrength: clampNumber(appearance.glassStrength, 0, 100, SETTINGS_DEFAULTS.appearance.glassStrength),
      backgroundBlur: clampNumber(appearance.backgroundBlur, 0, 32, SETTINGS_DEFAULTS.appearance.backgroundBlur),
    },
    hud: {
      overlayScale: clampNumber(hud.overlayScale, 0.6, 1.4, SETTINGS_DEFAULTS.hud.overlayScale),
      componentScale: normalizeHudComponentScale(hud.componentScale),
      overlayOpacity: clampNumber(hud.overlayOpacity, 0.2, 1, SETTINGS_DEFAULTS.hud.overlayOpacity),
      radarScale: clampNumber(hud.radarScale, 0.6, 1.4, SETTINGS_DEFAULTS.hud.radarScale),
      radarPlayerMode: hud.radarPlayerMode === 'photo' ? 'photo' : 'number',
      hudColorMode: hud.hudColorMode === 'light' ? 'light' : 'dark',
      teamColorMode,
      teamPaletteStyle,
      customCtThemeColor: hex(hud.customCtThemeColor, SETTINGS_DEFAULTS.hud.customCtThemeColor),
      customTThemeColor: hex(hud.customTThemeColor, SETTINGS_DEFAULTS.hud.customTThemeColor),
      fixedTeamPositions: bool(hud.fixedTeamPositions, SETTINGS_DEFAULTS.hud.fixedTeamPositions),
      manualTeamNameSwap: bool(
        hud.manualTeamNameSwap,
        bool(hud.fixedTeamPositionsMirrored, SETTINGS_DEFAULTS.hud.manualTeamNameSwap),
      ),
      autoCollapseTeamNames: bool(hud.autoCollapseTeamNames, SETTINGS_DEFAULTS.hud.autoCollapseTeamNames),
      radarSpawnZoom: bool(hud.radarSpawnZoom, SETTINGS_DEFAULTS.hud.radarSpawnZoom),
      autoCollapseMapBar: bool(hud.autoCollapseMapBar, SETTINGS_DEFAULTS.hud.autoCollapseMapBar),
      typography: normalizeType(hud.typography),
      componentLayout: normalizeComponentLayout(hud.componentLayout),
      inactiveSideLayout: hud.inactiveSideLayout ? normalizeSideLayout(hud.inactiveSideLayout) : undefined,
      cameraConnectionMode: bool(hud.cameraConnectionMode, SETTINGS_DEFAULTS.hud.cameraConnectionMode),
      simpleCenterCardMode: bool(hud.simpleCenterCardMode, SETTINGS_DEFAULTS.hud.simpleCenterCardMode),
      dataMode: hud.dataMode === 'vscript' ? 'vscript' : 'gsi',
      hudStyle: hud.hudStyle === 'classic' ? 'classic' : 'md3',
      sideCardLayout: hud.sideCardLayout === 'vertical' ? 'vertical' : 'horizontal',
      waveSideCards: hud.waveSideCards !== false,
      sideCardGlass: hud.sideCardGlass === 'dark' ? 'dark' : 'off',
      sideCardTexture: clampNumber(hud.sideCardTexture, 0, 100, SETTINGS_DEFAULTS.hud.sideCardTexture),
    },
    features: {
      radar: bool(features.radar, SETTINGS_DEFAULTS.features.radar),
      scoreboard: bool(features.scoreboard, SETTINGS_DEFAULTS.features.scoreboard),
      killFeed: bool(features.killFeed, SETTINGS_DEFAULTS.features.killFeed),
      roundVictimAvatars: bool(features.roundVictimAvatars, SETTINGS_DEFAULTS.features.roundVictimAvatars),
    },
    obs: {
      wsHost: text(obs.wsHost, SETTINGS_DEFAULTS.obs.wsHost),
      port: Math.round(clampNumber(obs.port, 1, 65535, SETTINGS_DEFAULTS.obs.port)),
      password: text(obs.password, SETTINGS_DEFAULTS.obs.password),
      sceneName: text(obs.sceneName, SETTINGS_DEFAULTS.obs.sceneName),
    },
    audio: {
      runtimeMode,
      observerKillSoundEnabled: bool(playground.observerKillSoundEnabled, SETTINGS_DEFAULTS.audio.observerKillSoundEnabled),
      killSoundTheme: text(playground.killSoundTheme, SETTINGS_DEFAULTS.audio.killSoundTheme),
      killSoundVolume: clampNumber(playground.killSoundVolume, 0, 1, SETTINGS_DEFAULTS.audio.killSoundVolume),
      weaponKillSounds: normalizeWeaponKillSounds(playground.weaponKillSounds),
      live2d: normalizeLive2D(playground.live2d),
    },
    application: {
      shortcutEnabled: bool(application.shortcutEnabled, SETTINGS_DEFAULTS.application.shortcutEnabled),
      hudToggleShortcut: text(application.hudToggleShortcut, SETTINGS_DEFAULTS.application.hudToggleShortcut),
      statsBoardShortcutEnabled: bool(application.statsBoardShortcutEnabled, SETTINGS_DEFAULTS.application.statsBoardShortcutEnabled),
      statsBoardShortcut: text(application.statsBoardShortcut, SETTINGS_DEFAULTS.application.statsBoardShortcut),
      teamSwapShortcutEnabled: bool(application.teamSwapShortcutEnabled, SETTINGS_DEFAULTS.application.teamSwapShortcutEnabled),
      teamSwapShortcut: text(application.teamSwapShortcut, SETTINGS_DEFAULTS.application.teamSwapShortcut),
      tipsQuickSendShortcutEnabled: bool(application.tipsQuickSendShortcutEnabled, SETTINGS_DEFAULTS.application.tipsQuickSendShortcutEnabled),
      tipsQuickSendShortcut: text(application.tipsQuickSendShortcut, SETTINGS_DEFAULTS.application.tipsQuickSendShortcut),
      mapBarShortcutEnabled: bool(application.mapBarShortcutEnabled, SETTINGS_DEFAULTS.application.mapBarShortcutEnabled),
      mapBarShortcut: text(application.mapBarShortcut, SETTINGS_DEFAULTS.application.mapBarShortcut),
      live2dInteractionLockShortcutEnabled: bool(application.live2dInteractionLockShortcutEnabled, SETTINGS_DEFAULTS.application.live2dInteractionLockShortcutEnabled),
      live2dInteractionLockShortcut: text(application.live2dInteractionLockShortcut, SETTINGS_DEFAULTS.application.live2dInteractionLockShortcut),
      language: languageOf(application.language),
      closeAction: application.closeAction === 'quit' ? 'quit' : 'tray',
      launchHudOnStartup: bool(application.launchHudOnStartup, SETTINGS_DEFAULTS.application.launchHudOnStartup),
    },
  }
}

function normalizeHudComponentScale(value: unknown): HudComponentScale {
  const source = record(value)
  return {
    sideCards: clampNumber(source.sideCards, 0.6, 1.4, HUD_COMPONENT_SCALE_DEFAULTS.sideCards),
    centerCard: clampNumber(source.centerCard, 0.6, 1.4, HUD_COMPONENT_SCALE_DEFAULTS.centerCard),
    scoreboard: clampNumber(source.scoreboard, 0.6, 1.4, HUD_COMPONENT_SCALE_DEFAULTS.scoreboard),
    tips: clampNumber(source.tips, 0.6, 1.4, HUD_COMPONENT_SCALE_DEFAULTS.tips),
  }
}

function normalizeSideLayout(value: unknown) {
  const {leftPlayers,rightPlayers}=normalizeComponentLayout(value)
  return {leftPlayers,rightPlayers}
}

function normalizeComponentLayout(value: unknown): ComponentLayout {
  const source = record(value)
  const result = {} as ComponentLayout
  ;(Object.keys(COMPONENT_LAYOUT_DEFAULTS) as ComponentLayoutKey[]).forEach(key => {
    const item = record(source[key])
    result[key] = {
      x: clampNumber(item.x, -1920, 1920, COMPONENT_LAYOUT_DEFAULTS[key].x),
      y: clampNumber(item.y, -1080, 1080, COMPONENT_LAYOUT_DEFAULTS[key].y),
      scale: clampNumber(item.scale, 0.3, 2.52, COMPONENT_LAYOUT_DEFAULTS[key].scale),
      ...(Number.isFinite(item.opacity) ? {opacity:clampNumber(item.opacity,0,1,1)} : {}),
      ...((key==='leftPlayers'||key==='rightPlayers') && Number.isFinite(item.gap)
        ? {gap:Math.round(clampNumber(item.gap,0,48,8))} : {}),
    }
  })
  return result
}

export function teamColorPatch(mode: TeamColorMode) {
  return {
    teamColorTheme: mode === 'team',
    customTeamColorTheme: mode === 'custom',
  }
}

export function runtimeModePatch(mode: RuntimeMode) {
  return {
    soloHudEnabled: mode === 'solo',
    killSoundOnlyEnabled: mode === 'audio-only',
    live2dOnlyEnabled: mode === 'live2d-only',
  }
}

function activeShortcuts(model: SettingsModel['application']) {
  return [
    model.shortcutEnabled ? model.hudToggleShortcut : '',
    model.statsBoardShortcutEnabled ? model.statsBoardShortcut : '',
    model.teamSwapShortcutEnabled ? model.teamSwapShortcut : '',
    model.tipsQuickSendShortcutEnabled ? model.tipsQuickSendShortcut : '',
    model.mapBarShortcutEnabled ? model.mapBarShortcut : '',
    model.live2dInteractionLockShortcutEnabled ? model.live2dInteractionLockShortcut : '',
  ].filter(Boolean).map(normalizeShortcut)
}

function normalizeShortcut(value: string) {
  return value.toLowerCase().replace(/commandorcontrol|cmdorctrl|control/g,'ctrl')
    .split('+').map(part=>part.trim()).sort().join('+')
}

export function searchShortcut(model: SettingsModel['application']) {
  const keys = activeShortcuts(model)
  return ['Ctrl+K','Ctrl+Shift+K','Ctrl+Alt+K','Ctrl+Alt+Shift+K']
    .find(key=>!keys.includes(normalizeShortcut(key))) ?? ''
}

export function shortcutDuplicate(model: SettingsModel['application']) {
  const active = activeShortcuts(model)
  return new Set(active).size !== active.length
}

export function validateObs(obs: SettingsModel['obs']) {
  const host = obs.wsHost.trim()
  const sceneName = obs.sceneName.trim()
  if (!host || host.length > 255 || /[\s/]/.test(host)) return tr('请输入有效的 OBS 主机名或 IP 地址')
  if (!Number.isInteger(obs.port) || obs.port < 1 || obs.port > 65535) return tr('OBS 端口必须是 1 到 65535 的整数')
  if (!sceneName || sceneName.length > 128) return tr('启用 OBS 摄像机前必须填写有效场景名称')
  return ''
}
