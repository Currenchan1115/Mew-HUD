export {}

export type HUDStatus = {
  issues?:{message:string;at:number}[]
  fps?:number|null
  locked?:boolean
  revision?: number
  phase?: 'opening' | 'recovering' | 'failed' | 'running' | 'closed'
  reason?: string
  audioOnly?: boolean
  waiting?: boolean
  running: boolean
  bounds?: { x: number; y: number; width: number; height: number } | null
}

type ConfigResult = {
  full: {
    hud?: {
      overlayScale?: number
      overlayOpacity?: number
      radarScale?: number
      radarPlayerMode?: 'number' | 'photo'
      hudColorMode?: 'dark' | 'light'
      teamColorTheme?: boolean
      customTeamColorTheme?: boolean
      customCtThemeColor?: string
      customTThemeColor?: string
      teamPaletteStyle?: 'mew' | 'cmf-2026' | 'tonal-spot' | 'vibrant' | 'expressive' | 'fruit-salad'
      fixedTeamPositions?: boolean
      manualTeamNameSwap?: boolean
      fixedTeamPositionsMirrored?: boolean
      autoCollapseTeamNames?: boolean
      radarSpawnZoom?: boolean
      autoCollapseMapBar?: boolean
      typography?: import("./md3/settings/type").Typography
      componentLayout?: Record<string, { x: number; y: number; scale: number }>
      cameraConnectionMode?: boolean
      simpleCenterCardMode?: boolean
      dataMode?: 'gsi' | 'vscript'
      hudStyle?: 'md3' | 'classic' | 'solo-gemini'
    }
    obs?: {
      wsHost?: string
      port?: number
      password?: string
      sceneName?: string
    }
    features?: {
      radar?: boolean
      scoreboard?: boolean
      killFeed?: boolean
    }
    playground?: {
      soloHudEnabled?: boolean
      killSoundOnlyEnabled?: boolean
      observerKillSoundEnabled?: boolean
      killSoundTheme?: string
      killSoundVolume?: number
      weaponKillSounds?: Record<string, string>
    }
    appearance?: {
      dashboardBackground?: string
      backgroundOpacity?: number
      backgroundBlur?: number
      liquidGlass?: boolean
      glassStrength?: number
      dashboardTheme?: 'md3-monet' | 'archive'
      dynamicColor?: boolean
      colorMode?: 'light' | 'dark'
      colorEngine?: 'cmf-2026' | 'tonal-spot' | 'vibrant' | 'expressive' | 'fruit-salad'
    }
    hlae?: {
      deathNoticeColors?: {
        enabled?: boolean
        ct?: string
        t?: string
      }
      visualColors?: {
        xray?: { ct?: string; t?: string }
        trails?: { ct?: string; t?: string }
        smokes?: { ct?: string; t?: string }
        teamid?: { ct?: string; t?: string }
      }
    }
    application?: {
      shortcutEnabled?: boolean
      hudToggleShortcut?: string
      statsBoardShortcutEnabled?: boolean
      statsBoardShortcut?: string
      teamSwapShortcutEnabled?: boolean
      teamSwapShortcut?: string
      tipsQuickSendShortcutEnabled?: boolean
      tipsQuickSendShortcut?: string
      mapBarShortcutEnabled?: boolean
      mapBarShortcut?: string
      closeAction?: 'tray' | 'quit'
      launchHudOnStartup?: boolean
    }
  }
}

type BackgroundResult = {
  canceled?: boolean
  error?: string
  path?: string
  name?: string
  dataUrl?: string
  cacheKey?: string
}

type SaveResult = {
  success: boolean
  error?: string
  shortcut?: {
    registered: boolean
    accelerator: string
        statsBoard?: {
          registered: boolean
          accelerator: string
        }
        teamSwap?: {
          registered: boolean
          accelerator: string
        }
        tipsQuickSend?: {
          registered: boolean
          accelerator: string
        }
  } | null
}

type GSIInstallResult = {
  success?: boolean
  canceled?: boolean
  error?: string
  path?: string
}

export type UpdateMode = 'silent' | 'ask' | 'manual'
export type UpdateAction = 'check' | 'retry' | 'download' | 'cancel' | 'later' | 'ignore' | 'install' | 'unschedule' | `mode:${UpdateMode}`
export type UpdateStatus = {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'not-available' | 'dismissed' | 'error'
  revision?: number
  mode?: UpdateMode
  packaged?: boolean
  automatic?: boolean
  mute?: boolean
  deferred?: boolean
  installOnQuit?: boolean
  checkedAt?: number
  ignoredVersion?: string
  version?: string
  percent?: number
  total?: number
  transferred?: number
  bytesPerSecond?: number
  releaseName?: string
  releaseNotes?: string
  stage?: 'check' | 'download' | 'install'
  code?: 'network' | 'space' | 'feed' | 'other'
  message?: string
}

type TeamIntroExportProgress = {
  state: 'preparing' | 'encoding' | 'complete' | 'error' | 'canceled'
  percent: number
  frame?: number
  totalFrames?: number
  path?: string
  error?: string
}

export type MusicPhase = { phase:string; endsAt:number|null; duration:number } | null

declare global {
  interface Window {
    umaAPI?: {
      showMusicCard?: (card: {title:string; artist:string; cover:string; seconds:number} | null) => void
      musicFilePath?: (file: File) => string
      getMusicPhase?: () => Promise<MusicPhase>
      onMusicPhase?: (callback: (phase: MusicPhase) => void) => () => void
      musicAwake?: (awake: boolean) => void
      listHudFonts: () => Promise<{id:string;name:string}[]>
      readHudFont: (id:string) => Promise<Uint8Array>
      addHudFont: (name:string,bytes:Uint8Array) => Promise<{id:string;name:string}>
      getConfig: () => Promise<ConfigResult>
      saveConfig: (updates: Record<string, unknown>) => Promise<SaveResult>
      setLaunchHudOnStartup: (enabled: boolean) => Promise<SaveResult>
      chooseDashboardBackground: () => Promise<BackgroundResult>
      saveDashboardBackground: (image: string, name: string) => Promise<BackgroundResult>
      getDashboardBackground: () => Promise<BackgroundResult>
      getDesktopBackground: () => Promise<BackgroundResult>
      chooseAndInstallGSI: () => Promise<GSIInstallResult>
      localServerPort?: () => Promise<number | null>
      getServerStatus: () => Promise<unknown>
      colorFrame?: () => Promise<Uint8Array | null>
      dashboardReady: () => void
      minimizeWindow: () => void
      toggleMaximizeWindow: () => void
      closeWindow: () => void
      openExternal: (url: string) => Promise<{ success: boolean; error?: string }>
      setTipsQuickSendPayload: (insights: import('./api/client').TipCopy[]) => Promise<{ count: number }>
      onTipsQuickSendStatus: (callback: (status: { state: 'sent' | 'error'; count?: number; error?: string }) => void) => () => void
      isWindowMaximized: () => Promise<boolean>
      onWindowMaximizedChanged: (callback: (maximized: boolean) => void) => () => void
      onTeamNamesSwapped: (callback: (status: { swapped: boolean }) => void) => () => void
      getUpdateStatus: () => Promise<UpdateStatus>
      updateAction: (action: UpdateAction) => Promise<{ success: boolean; error?: string }>
      onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
      exportTeamIntro: (options: { teamId: string; teamName: string; fps: 30 | 60; quality: 'compact' | 'balanced' | 'high' }) => Promise<{ success?: boolean; canceled?: boolean; path?: string; error?: string }>
      cancelTeamIntroExport: () => Promise<{ success: boolean }>
      onTeamIntroExportProgress: (callback: (status: TeamIntroExportProgress) => void) => () => void
      launchHUD: () => Promise<{ success: boolean; error?: string }>
      closeHUD: () => Promise<{ success: boolean; error?: string }>
      reloadHUD: () => Promise<{ success: boolean; error?: string }>
      deskPreview?: () => Promise<string | null>
      deskLock?: (value:boolean)=>Promise<boolean>
      deskCue?: (id:number) => Promise<boolean>
      getHUDStatus: () => Promise<HUDStatus>
      onServerStatus: (callback: (status: unknown) => void) => () => void
      onHUDStatus: (callback: (status: HUDStatus) => void) => () => void
      onServerLog: (callback: (log: unknown) => void) => () => void
    }
  }
}
