import type { Dispatch, SetStateAction } from 'react'
import type { AppliedThemeSnapshot, ColorMode, MonetStyle } from '../theme/monet'

export type DashboardPage = 'wizard' | 'archive' | 'matches' | 'ai-analysis' | 'music' | 'settings' | 'component-layout'

export type AppearancePreview = {
  path: string
  dataUrl: string
  sourceKey: string
  opacity: number
  blur: number
  liquidGlass: boolean
  glassStrength: number
}

export type DeskTarget={page:DashboardPage;team?:string;player?:string;match?:string;setting?:string;label?:string}
export type Md3AppProps = {
  jump:(target:DeskTarget)=>void
  target:DeskTarget|null
  navRevision:number
  hudBounds?:{width:number;height:number}|null
  audioOnly?:boolean

  page: DashboardPage
  setPage: Dispatch<SetStateAction<DashboardPage>>
  connected: boolean
  desktopAvailable: boolean
  hudRunning: boolean
  hudBusy: boolean
  hudLabel: string
  hudPending: boolean
  hudReason?: string
  appearance: AppearancePreview
  dynamicColor: boolean
  colorMode: ColorMode
  monetStyle: MonetStyle
  appliedTheme: AppliedThemeSnapshot | null
  onAppearanceChange: (appearance: AppearancePreview) => void
  onDynamicColorChange: (enabled: boolean) => void
  onColorModeChange: (mode: ColorMode) => void
  onMonetStyleChange: (style: MonetStyle) => void
  onToggleHUD: () => void
  onReloadHUD: () => void
}

export type HudControls = Pick<
  Md3AppProps,
  'desktopAvailable' | 'hudRunning' | 'hudBusy' | 'hudLabel' | 'hudPending' | 'hudReason' | 'onToggleHUD' | 'onReloadHUD'
>
