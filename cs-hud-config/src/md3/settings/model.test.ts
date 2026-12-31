import { describe, expect, it } from 'vitest'
import {
  SETTINGS_DEFAULTS,
  normalizeSettings,
  runtimeModePatch,
  shortcutDuplicate,
  teamColorPatch,
  validateObs,
} from './model'

describe('settings model', () => {
  it('keeps HUD brightness independent from dashboard and team colours', () => {
    expect(normalizeSettings({ appearance: { colorMode: 'light' } }).hud.hudColorMode).toBe('dark')
    const next = normalizeSettings({ hud: { hudColorMode: 'light', customTeamColorTheme: true } })
    expect(next.appearance.colorMode).toBe('dark')
    expect(next.hud).toMatchObject({ hudColorMode: 'light', teamColorMode: 'custom' })
    expect(normalizeSettings({ hud: { hudColorMode: 'unknown' } }).hud.hudColorMode).toBe('dark')
  })

  it('keeps glass opt-in and clamps its strength independently of the wallpaper', () => {
    expect(normalizeSettings({}).appearance).toMatchObject({ liquidGlass: false, glassStrength: 55 })
    expect(normalizeSettings({ appearance: { liquidGlass: true, glassStrength: 109, backgroundBlur: 4 } }).appearance)
      .toMatchObject({ liquidGlass: true, glassStrength: 100, backgroundBlur: 4 })
    expect(normalizeSettings({ appearance: { glassStrength: -1 } }).appearance.glassStrength).toBe(0)
  })

  it('normalizes invalid values without dropping valid configuration', () => {
    const model = normalizeSettings({
      appearance: { colorMode: 'light', contrastLevel: 'high', colorEngine: 'expressive-2025', backgroundOpacity: 9 },
      hud: { overlayScale: 'nope', radarScale: 0, customTeamColorTheme: true, teamColorTheme: true, hudStyle: 'solo-gemini', dataMode: 'vscript' },
      obs: { port: 70000 },
      playground: { soloHudEnabled: true, killSoundOnlyEnabled: true },
    })
    expect(model.appearance).toMatchObject({ colorMode: 'light', colorEngine: 'expressive', backgroundOpacity: 1 })
    expect('contrastLevel' in model.appearance).toBe(false)
    expect(model.hud.overlayScale).toBe(SETTINGS_DEFAULTS.hud.overlayScale)
    expect(model.hud.componentScale).toEqual(SETTINGS_DEFAULTS.hud.componentScale)
    expect(model.hud.radarScale).toBe(0.6)
    expect(model.hud.teamColorMode).toBe('custom')
    expect(model.hud.dataMode).toBe('vscript')
    expect(model.audio.runtimeMode).toBe('solo')
    expect(model.obs.port).toBe(65535)
  })

  it('normalizes the four independent HUD component scales', () => {
    const model = normalizeSettings({ hud: { componentScale: { sideCards: 0.2, centerCard: 1.15, scoreboard: 2, tips: 'bad' } } })
    expect(model.hud.componentScale).toEqual({ sideCards: 0.6, centerCard: 1.15, scoreboard: 1.4, tips: 1 })
  })

  it('accepts CMF and all four Monet styles', () => {
    for (const colorEngine of ['cmf-2026', 'tonal-spot', 'vibrant', 'expressive', 'fruit-salad'] as const) {
      expect(normalizeSettings({ appearance: { colorEngine } }).appearance.colorEngine).toBe(colorEngine)
    }
  })

  it('preserves valid weapon sound overrides and drops invalid themes', () => {
    const model = normalizeSettings({ playground: { weaponKillSounds: { weapon_ak47: 'champions-2023', awp: 'synth', broken: '../secret' } } })
    expect(model.audio.weaponKillSounds).toEqual({ weapon_ak47: 'champions-2023', awp: 'synth' })
  })

  it('defaults manual team-name swapping off and migrates the legacy mirror flag', () => {
    expect(normalizeSettings({}).hud.manualTeamNameSwap).toBe(false)
    expect(normalizeSettings({ hud: { fixedTeamPositionsMirrored: true } }).hud.manualTeamNameSwap).toBe(true)
    expect(normalizeSettings({ hud: { manualTeamNameSwap: false, fixedTeamPositionsMirrored: true } }).hud.manualTeamNameSwap).toBe(false)
  })

  it('keeps the round-victim avatar toggle independent from other HUD features', () => {
    expect(normalizeSettings({}).features.roundVictimAvatars).toBe(false)
    expect(normalizeSettings({ features: { roundVictimAvatars: false } }).features.roundVictimAvatars).toBe(false)
  })

  it('creates mutually exclusive team color and runtime patches', () => {
    expect(teamColorPatch('default')).toEqual({ teamColorTheme: false, customTeamColorTheme: false })
    expect(teamColorPatch('team')).toEqual({ teamColorTheme: true, customTeamColorTheme: false })
    expect(teamColorPatch('custom')).toEqual({ teamColorTheme: false, customTeamColorTheme: true })
    expect(runtimeModePatch('off')).toEqual({ soloHudEnabled: false, killSoundOnlyEnabled: false, live2dOnlyEnabled: false })
    expect(runtimeModePatch('audio-only')).toEqual({ soloHudEnabled: false, killSoundOnlyEnabled: true, live2dOnlyEnabled: false })
    expect(runtimeModePatch('solo')).toEqual({ soloHudEnabled: true, killSoundOnlyEnabled: false, live2dOnlyEnabled: false })
    expect(runtimeModePatch('live2d-only')).toEqual({ soloHudEnabled: false, killSoundOnlyEnabled: false, live2dOnlyEnabled: true })
  })

  it('only rejects duplicate shortcuts that are enabled', () => {
    const application = { ...SETTINGS_DEFAULTS.application, hudToggleShortcut: 'Ctrl+H', statsBoardShortcut: 'ctrl+h' }
    expect(shortcutDuplicate(application)).toBe(true)
    expect(shortcutDuplicate({ ...application, statsBoardShortcutEnabled: false })).toBe(false)
    expect(shortcutDuplicate({
      ...SETTINGS_DEFAULTS.application,
      tipsQuickSendShortcut: SETTINGS_DEFAULTS.application.teamSwapShortcut,
    })).toBe(true)
    expect(shortcutDuplicate({
      ...SETTINGS_DEFAULTS.application,
      tipsQuickSendShortcutEnabled: false,
      tipsQuickSendShortcut: SETTINGS_DEFAULTS.application.teamSwapShortcut,
    })).toBe(false)
  })

  it('validates the OBS activation contract', () => {
    expect(validateObs({ wsHost: '', port: 4455, password: '', sceneName: 'Game' })).toContain('主机名')
    expect(validateObs({ wsHost: '127.0.0.1', port: 0, password: '', sceneName: 'Game' })).toContain('端口')
    expect(validateObs({ wsHost: '127.0.0.1', port: 4455, password: '', sceneName: '' })).toContain('场景名称')
    expect(validateObs({ wsHost: '127.0.0.1', port: 4455, password: '', sceneName: 'Game' })).toBe('')
  })
})
