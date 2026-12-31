import React, { useEffect, useState, type KeyboardEvent } from 'react'
import type { DashboardTheme } from '../theme/monet'

export type AppearancePreview = {
  path: string
  dataUrl: string
  sourceKey?: string
  opacity: number
  blur: number
}

type SettingsPageProps = {
  desktopAvailable: boolean
  hudRunning: boolean
  hudBusy: boolean
  appearance: AppearancePreview
  dashboardTheme: DashboardTheme
  dynamicColor: boolean
  onAppearanceChange: (appearance: AppearancePreview) => void
  onDashboardThemeChange: (theme: DashboardTheme) => void
  onDynamicColorChange: (enabled: boolean) => void
  onToggleHUD: () => void
  onReloadHUD: () => void
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function acceleratorFromEvent(event: KeyboardEvent<HTMLInputElement>) {
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Escape') return ''
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return null

  const modifiers: string[] = []
  if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')

  let key = event.key
  if (/^F([1-9]|1[0-2])$/.test(key)) return [...modifiers, key].join('+')
  if (key === ' ') key = 'Space'
  else if (key === 'ArrowUp') key = 'Up'
  else if (key === 'ArrowDown') key = 'Down'
  else if (key === 'ArrowLeft') key = 'Left'
  else if (key === 'ArrowRight') key = 'Right'
  else if (key.length === 1) key = key.toUpperCase()
  else return null

  if (modifiers.length === 0) return null
  return [...modifiers, key].join('+')
}

function readableShortcut(accelerator: string) {
  return accelerator
    .replace('CommandOrControl', 'CTRL')
    .replace(/\+/g, ' + ')
    .toUpperCase()
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={'relay-toggle ' + (checked ? 'is-on' : '')}
      onClick={onChange}
    >
      <span />
    </button>
  )
}

export default function SettingsPage({
  desktopAvailable,
  hudRunning,
  hudBusy,
  appearance,
  dashboardTheme,
  dynamicColor,
  onAppearanceChange,
  onDashboardThemeChange,
  onDynamicColorChange,
  onToggleHUD,
  onReloadHUD,
}: SettingsPageProps) {
  const [overlayScale, setOverlayScale] = useState(1)
  const [overlayOpacity, setOverlayOpacity] = useState(1)
  const [radarScale, setRadarScale] = useState(1)
  const [radarPlayerMode, setRadarPlayerMode] = useState<'number' | 'photo'>('number')
  const [radarEnabled, setRadarEnabled] = useState(true)
  const [scoreboardEnabled, setScoreboardEnabled] = useState(true)
  const [killFeedEnabled, setKillFeedEnabled] = useState(false)
  const [teamColorTheme, setTeamColorTheme] = useState(false)
  const [fixedTeamPositions, setFixedTeamPositions] = useState(false)
  const [dataMode, setDataMode] = useState<'gsi' | 'vscript'>('gsi')
  const [hudStyle, setHudStyle] = useState<'md3' | 'classic'>('md3')
  const [shortcutEnabled, setShortcutEnabled] = useState(true)
  const [shortcut, setShortcut] = useState('Control+Shift+H')
  const [statsBoardShortcutEnabled, setStatsBoardShortcutEnabled] = useState(true)
  const [statsBoardShortcut, setStatsBoardShortcut] = useState('CommandOrControl+Shift+D')
  const [launchOnStartup, setLaunchOnStartup] = useState(false)
  const [backgroundPath, setBackgroundPath] = useState(appearance.path)
  const [backgroundData, setBackgroundData] = useState(appearance.dataUrl)
  const [backgroundOpacity, setBackgroundOpacity] = useState(appearance.opacity)
  const [backgroundBlur, setBackgroundBlur] = useState(appearance.blur)
  const [recordingShortcut, setRecordingShortcut] = useState(false)
  const [recordingStatsBoardShortcut, setRecordingStatsBoardShortcut] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null)

  useEffect(() => {
    if (!window.umaAPI) return
    Promise.all([
      window.umaAPI.getConfig(),
      window.umaAPI.getDashboardBackground(),
    ]).then(([config, background]) => {
      const hud = config.full.hud || {}
      const features = config.full.features || {}
      const app = config.full.application || {}
      const look = config.full.appearance || {}
      onDashboardThemeChange('md3-monet')
      onDynamicColorChange(look.dynamicColor !== false)
      setOverlayScale(clamp(Number(hud.overlayScale ?? 1), 0.55, 1.35))
      setOverlayOpacity(clamp(Number(hud.overlayOpacity ?? 1), 0.35, 1))
      setRadarScale(clamp(Number(hud.radarScale ?? 1), 0.75, 1.4))
      setRadarPlayerMode(hud.radarPlayerMode === 'photo' ? 'photo' : 'number')
      setRadarEnabled(features.radar !== false)
      setScoreboardEnabled(features.scoreboard !== false)
      setKillFeedEnabled(features.killFeed === true)
      setTeamColorTheme(hud.teamColorTheme === true)
      setFixedTeamPositions(hud.fixedTeamPositions === true)
      setDataMode(hud.dataMode === 'vscript' ? 'vscript' : 'gsi')
      setHudStyle(hud.hudStyle === 'classic' ? 'classic' : 'md3')
      setShortcutEnabled(app.shortcutEnabled !== false)
      setShortcut(app.hudToggleShortcut || 'Control+Shift+H')
      setStatsBoardShortcutEnabled(app.statsBoardShortcutEnabled !== false)
      setStatsBoardShortcut(app.statsBoardShortcut || 'CommandOrControl+Shift+D')
      setLaunchOnStartup(Boolean(app.launchHudOnStartup))
      const nextAppearance = {
        path: background.path || look.dashboardBackground || '',
        dataUrl: background.dataUrl || '',
        opacity: clamp(Number(look.backgroundOpacity ?? 0.38), 0, 0.78),
        blur: clamp(Number(look.backgroundBlur ?? 0), 0, 8),
      }
      setBackgroundPath(nextAppearance.path)
      setBackgroundData(nextAppearance.dataUrl)
      setBackgroundOpacity(nextAppearance.opacity)
      setBackgroundBlur(nextAppearance.blur)
      onAppearanceChange(nextAppearance)
    }).catch(() => setToast({ text: '设置档案读取失败', error: true }))
  }, [])

  const previewAppearance = (next: Partial<AppearancePreview>) => {
    const value = {
      path: backgroundPath,
      dataUrl: backgroundData,
      sourceKey: appearance.sourceKey || '',
      opacity: backgroundOpacity,
      blur: backgroundBlur,
      ...next,
    }
    setBackgroundPath(value.path)
    setBackgroundData(value.dataUrl)
    setBackgroundOpacity(value.opacity)
    setBackgroundBlur(value.blur)
    onAppearanceChange(value)
  }

  const chooseBackground = async () => {
    if (!window.umaAPI) return
    const result = await window.umaAPI.chooseDashboardBackground()
    if (result.error) {
      setToast({ text: result.error, error: true })
      return
    }
    if (!result.canceled && result.path && result.dataUrl) {
      previewAppearance({ path: result.path, dataUrl: result.dataUrl, sourceKey: result.cacheKey || '' })
      setToast({ text: '背景底片已装入，保存后生效' })
    }
  }

  const clearBackground = () => {
    previewAppearance({ path: '', dataUrl: '', sourceKey: '' })
    setToast({ text: '背景底片已从预览台移除' })
  }

  const captureShortcut = (event: KeyboardEvent<HTMLInputElement>) => {
    const next = acceleratorFromEvent(event)
    if (next === '') {
      setRecordingShortcut(false)
      return
    }
    if (next) {
      setShortcut(next)
      setRecordingShortcut(false)
    }
  }

  const captureStatsBoardShortcut = (event: KeyboardEvent<HTMLInputElement>) => {
    const next = acceleratorFromEvent(event)
    if (next === '') {
      setRecordingStatsBoardShortcut(false)
      return
    }
    if (next) {
      setStatsBoardShortcut(next)
      setRecordingStatsBoardShortcut(false)
    }
  }

  const updateLaunchOnStartup = async () => {
    const next = !launchOnStartup
    setLaunchOnStartup(next)
    if (!window.umaAPI) return
    try {
      const result = await window.umaAPI.setLaunchHudOnStartup(next)
      if (!result.success) throw new Error(result.error || '启动设置保存失败')
      setToast({ text: next ? '应用启动时将自动打开 HUD' : '应用启动时不再自动打开 HUD' })
    } catch (error) {
      setLaunchOnStartup(!next)
      setToast({ text: error instanceof Error ? error.message : '启动设置保存失败', error: true })
    }
  }
  const save = async () => {
    if (!window.umaAPI || saving) return
    if (shortcutEnabled && !shortcut) {
      setToast({ text: '请先录入 HUD 全局快捷键', error: true })
      return
    }
    if (statsBoardShortcutEnabled && !statsBoardShortcut) {
      setToast({ text: '请先录入战绩板快捷键', error: true })
      return
    }

    setSaving(true)
    try {
      const result = await window.umaAPI.saveConfig({
        hud: { overlayScale, overlayOpacity, radarScale, radarPlayerMode, teamColorTheme, fixedTeamPositions, dataMode, hudStyle },
        features: { radar: radarEnabled, scoreboard: scoreboardEnabled, killFeed: killFeedEnabled },
        appearance: {
          dashboardBackground: backgroundPath,
          backgroundOpacity,
          backgroundBlur,
          dashboardTheme,
          dynamicColor,
        },
        application: {
          shortcutEnabled,
          hudToggleShortcut: shortcut,
          statsBoardShortcutEnabled,
          statsBoardShortcut,
        },
      })
      if (!result.success) {
        setToast({ text: result.error || '设置写入失败', error: true })
        return
      }
      if (hudRunning) await window.umaAPI.reloadHUD()
      setToast({ text: hudRunning ? '设置已写入，HUD 已重新校准' : '设置已写入档案' })
    } catch (error) {
      setToast({ text: error instanceof Error ? error.message : '设置写入失败', error: true })
    } finally {
      setSaving(false)
    }
  }

  const backgroundName = backgroundPath.split(/[\\/]/).pop() || '未装入背景底片'

  return (
    <div className="page-frame settings-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">System interlock / output calibration channel 04</p>
          <h1 className="page-title">系统设置</h1>
        </div>
        <div className="page-meta">
          <div>HUD 输出 // {hudRunning ? 'LIVE' : 'STANDBY'}</div>
          <div>快捷链路 // {shortcutEnabled ? readableShortcut(shortcut) : 'DISARMED'}</div>
        </div>
      </header>

      {!desktopAvailable && (
        <div className="settings-desktop-warning">
          <span className="material-symbols-rounded">desktop_windows</span>
          设置写入与全局快捷键仅在桌面应用中可用
        </div>
      )}

      <div className="settings-bench">
        <section className="settings-module theme-module">
          <header className="module-label">
            <span>THEME ENGINE // 00</span>
            <strong>MD3 动态主题</strong>
          </header>
          <div className="theme-choice-grid">
            <button type="button" className={'theme-choice ' + (dashboardTheme === 'md3-monet' ? 'is-selected' : '')} onClick={() => onDashboardThemeChange('md3-monet')}>
              <span className="theme-preview monet-preview"><i /><i /><i /></span>
              <span><strong>MD3 MONET</strong><small>Material You / 动态色彩</small></span>
            </button>
            <button type="button" className="theme-choice is-disabled" disabled aria-disabled="true" title="尚未完成，暂不可用">
              <span className="theme-preview archive-preview"><i /><i /><i /></span>
              <span><strong>ARCHIVE</strong><small>尚未完成，暂不可用</small></span>
            </button>
          </div>
          <div className="theme-source-row">
            {React.createElement('md-switch', { selected: dynamicColor, onClick: () => onDynamicColorChange(!dynamicColor), 'aria-label': 'Enable Monet dynamic color' })}

            <div><strong>跟随背景动态取色</strong><small>{backgroundData ? '当前来源：控制台背景底片' : '当前来源：Windows 桌面背景'}</small></div>
            <span className="theme-token-readout">M3 / TONAL</span>
          </div>
          <div className="theme-note">颜色只在本机生成，不会上传背景图片。</div>
        </section>
        <section className="settings-module background-module">
          <header className="module-label">
            <span>VISUAL BED // A</span>
            <strong>控制台背景底片</strong>
          </header>
          <div
            className={'background-viewfinder ' + (backgroundData ? 'has-image' : '')}
            style={{ backgroundImage: backgroundData ? 'url("' + backgroundData + '")' : undefined }}
          >
            <div className="viewfinder-grid" />
            <span className="viewfinder-corner tl" />
            <span className="viewfinder-corner tr" />
            <span className="viewfinder-corner bl" />
            <span className="viewfinder-corner br" />
            <div className="viewfinder-readout">
              <span>FRAME / 16:9</span>
              <strong>{backgroundData ? 'IMAGE LOCKED' : 'NO FILM'}</strong>
            </div>
          </div>
          <div className="background-file">
            <span className="material-symbols-rounded">image</span>
            <div><strong>{backgroundName}</strong><small>{backgroundPath || 'DASHBOARD BACKGROUND / EMPTY'}</small></div>
          </div>
          <div className="module-actions">
            <button className="mechanical-btn primary" onClick={chooseBackground} disabled={!desktopAvailable}>
              <span className="material-symbols-rounded">add_photo_alternate</span>装入图片
            </button>
            <button className="mechanical-btn icon-only" onClick={clearBackground} disabled={!backgroundData} title="清除背景图" aria-label="清除背景图">
              <span className="material-symbols-rounded">delete</span>
            </button>
          </div>
          <div className="settings-sliders">
            <label>
              <span>背景强度 <output>{Math.round(backgroundOpacity * 100)}%</output></span>
              <input
                type="range"
                min="0"
                max="0.78"
                step="0.01"
                value={backgroundOpacity}
                onChange={event => previewAppearance({ opacity: Number(event.target.value) })}
              />
            </label>
            <label>
              <span>镜头失焦 <output>{backgroundBlur.toFixed(0)} PX</output></span>
              <input
                type="range"
                min="0"
                max="8"
                step="1"
                value={backgroundBlur}
                onChange={event => previewAppearance({ blur: Number(event.target.value) })}
              />
            </label>
          </div>
        </section>

        <section className="settings-module hud-module">
          <header className="module-label">
            <span>OVERLAY OUTPUT // B</span>
            <strong>HUD 投影比例</strong>
          </header>
          <div className="hud-calibration-screen">
            <div className="hud-safe-frame">
              <span className="mock-score">00&nbsp;&nbsp; 01:35 &nbsp;&nbsp;00</span>
              <i className="mock-card left" style={{ transform: 'scale(' + overlayScale + ')' }} />
              <i className="mock-card right" style={{ transform: 'scale(' + overlayScale + ')' }} />
            </div>
            <strong className="scale-number">{Math.round(overlayScale * 100)}<small>%</small></strong>
            <span className="screen-axis">1920 × 1080 / FIT CENTER</span>
          </div>
          <div className="settings-sliders output-sliders">
            <label>
              <span>HUD 比例 <output>{overlayScale.toFixed(2)} X</output></span>
              <input type="range" min="0.55" max="1.35" step="0.05" value={overlayScale} onChange={event => setOverlayScale(Number(event.target.value))} />
            </label>
            <label>
              <span>HUD 透明度 <output>{Math.round(overlayOpacity * 100)}%</output></span>
              <input type="range" min="0.35" max="1" step="0.05" value={overlayOpacity} onChange={event => setOverlayOpacity(Number(event.target.value))} />
            </label>
          </div>
          <div className="hud-style-switch radar-settings-row">
            <span>雷达玩家标记</span>
            <div className="segment-control">
              <button type="button" className={radarPlayerMode === 'number' ? 'is-active' : ''} onClick={() => setRadarPlayerMode('number')}>数字</button>
              <button type="button" className={radarPlayerMode === 'photo' ? 'is-active' : ''} onClick={() => setRadarPlayerMode('photo')}>头像</button>
            </div>
          </div>
          <div className="settings-sliders radar-scale-slider">
            <label>
              <span>雷达比例 <output>{radarScale.toFixed(2)} X</output></span>
              <input type="range" min="0.75" max="1.4" step="0.05" value={radarScale} onChange={event => setRadarScale(Number(event.target.value))} />
            </label>
          </div>
          <div className="hud-style-switch radar-settings-row">
            <span>显示雷达地图</span>
            <Toggle checked={radarEnabled} onChange={() => setRadarEnabled(value => !value)} label="显示雷达地图" />
          </div>
          <div className="hud-style-switch">
            <span>显示顶部计分板</span>
            <Toggle checked={scoreboardEnabled} onChange={() => setScoreboardEnabled(value => !value)} label="显示顶部计分板" />
          </div>
          <div className="hud-style-switch">
            <span>显示击杀广播</span>
            <Toggle checked={killFeedEnabled} onChange={() => setKillFeedEnabled(value => !value)} label="显示击杀广播" />
          </div>
          <div className="hud-style-switch">
            <span>实验：队伍代表色 HUD</span>
            <Toggle checked={teamColorTheme} onChange={() => setTeamColorTheme(value => !value)} label="启用队伍代表色 HUD" />
          </div>
          <div className="hud-style-switch">
            <span>固定战队左右位置（实验性）</span>
            <Toggle checked={fixedTeamPositions} onChange={() => setFixedTeamPositions(value => !value)} label="固定战队左右位置" />
          </div>
          <div className="hud-style-switch">
            <span>数据来源</span>
            <div className="segment-control">
              <button className={dataMode === 'gsi' ? 'is-active' : ''} onClick={() => setDataMode('gsi')}>普通 GSI</button>
              <button className={dataMode === 'vscript' ? 'is-active' : ''} onClick={() => setDataMode('vscript')}>VScript 增强</button>
            </div>
          </div>
          <div className="hud-style-switch">
            <span>输出构型</span>
            <div className="segment-control">
              <button className={hudStyle === 'md3' ? 'is-active' : ''} onClick={() => setHudStyle('md3')}>MD3</button>
              <button className={hudStyle === 'classic' ? 'is-active' : ''} onClick={() => setHudStyle('classic')}>CLASSIC</button>
            </div>
          </div>
          <div className="module-actions hud-control-actions">
            <button className={'mechanical-btn ' + (hudRunning ? 'danger' : 'primary')} onClick={onToggleHUD} disabled={!desktopAvailable || hudBusy}>
              <span className="material-symbols-rounded">{hudRunning ? 'stop_circle' : 'picture_in_picture_alt'}</span>
              {hudRunning ? '关闭 HUD' : '开启 HUD'}
            </button>
            <button className="mechanical-btn icon-only" onClick={onReloadHUD} disabled={!desktopAvailable || !hudRunning || hudBusy} title="重载 HUD" aria-label="重载 HUD">
              <span className="material-symbols-rounded">refresh</span>
            </button>
            <span className={'hud-live-tag ' + (hudRunning ? 'is-running' : '')}><i />{hudRunning ? 'LIVE' : 'STANDBY'}</span>
          </div>
        </section>

        <section className="settings-module shortcut-module">
          <header className="module-label">
            <span>GLOBAL INTERLOCK // C</span>
            <strong>HUD 快捷链路</strong>
          </header>
          <div className="shortcut-routing">
            <div className="relay-line">
              <Toggle checked={shortcutEnabled} onChange={() => setShortcutEnabled(value => !value)} label="启用 HUD 全局快捷键" />
              <div><strong>全局开关</strong><small>在其他窗口或游戏前台时仍然响应</small></div>
            </div>
            <label className={'shortcut-recorder ' + (recordingShortcut ? 'is-recording' : '')}>
              <span>{recordingShortcut ? '正在监听按键' : '切换 HUD'}</span>
              <input
                type="text"
                readOnly
                value={recordingShortcut ? '按下组合键 / ESC 取消' : readableShortcut(shortcut)}
                onFocus={() => setRecordingShortcut(true)}
                onBlur={() => setRecordingShortcut(false)}
                onKeyDown={captureShortcut}
                disabled={!shortcutEnabled}
              />
              <i className="material-symbols-rounded">keyboard</i>
            </label>
            <div className="relay-line">
              <Toggle checked={statsBoardShortcutEnabled} onChange={() => setStatsBoardShortcutEnabled(value => !value)} label="启用战绩板全局快捷键" />
              <div><strong>战绩板切换</strong><small>在 HUD 与完整战绩板之间切换</small></div>
            </div>
            <label className={'shortcut-recorder ' + (recordingStatsBoardShortcut ? 'is-recording' : '')}>
              <span>{recordingStatsBoardShortcut ? '正在监听按键' : '切换战绩板'}</span>
              <input
                type="text"
                readOnly
                value={recordingStatsBoardShortcut ? '按下组合键 / ESC 取消' : readableShortcut(statsBoardShortcut)}
                onFocus={() => setRecordingStatsBoardShortcut(true)}
                onBlur={() => setRecordingStatsBoardShortcut(false)}
                onKeyDown={captureStatsBoardShortcut}
                disabled={!statsBoardShortcutEnabled}
              />
              <i className="material-symbols-rounded">leaderboard</i>
            </label>
            <div className="relay-line startup-relay">
              <Toggle checked={launchOnStartup} onChange={() => { void updateLaunchOnStartup() }} label="应用启动时开启 HUD" />
              <div><strong>启动联锁</strong><small>打开控制台后自动挂载透明覆盖层</small></div>
            </div>
          </div>
          <div className="shortcut-diagram" aria-hidden="true">
            <span>KEY</span><i /><span>MAIN</span><i /><span>HUD</span>
          </div>
        </section>

        <div className="settings-commandbar">
          <div className="command-status">
            <span className="material-symbols-rounded">settings_input_component</span>
            <div><strong>OUTPUT COMMIT</strong><small>保存会在 HUD 正在运行时自动重载一次</small></div>
          </div>
          {React.createElement(
            'md-filled-button',
            { className: 'md3-native-action save-settings', onClick: save, disabled: !desktopAvailable || saving },
            React.createElement('span', { slot: 'icon', className: 'material-symbols-rounded' }, saving ? 'sync' : 'save'),
            saving ? 'Writing' : 'Save and apply',
          )}
        </div>
      </div>

      {toast && (
        <div className={'toast-strip ' + (toast.error ? 'error' : '')} onAnimationEnd={() => window.setTimeout(() => setToast(null), 1800)}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
