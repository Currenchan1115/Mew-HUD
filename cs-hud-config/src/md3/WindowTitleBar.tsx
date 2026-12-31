import { tr } from '../i18n'
import { useEffect, useState } from 'react'

type WindowTitleBarProps = {
  theme: 'md3-monet' | 'archive'
}

export default function WindowTitleBar({ theme }: WindowTitleBarProps) {
  const [maximized, setMaximized] = useState(false)
  const desktopAvailable = Boolean(window.umaAPI)

  useEffect(() => {
    if (!window.umaAPI) return
    let active = true
    window.umaAPI.isWindowMaximized().then(value => {
      if (active) setMaximized(value)
    }).catch(() => {})
    const unsubscribe = window.umaAPI.onWindowMaximizedChanged(setMaximized)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return (
    <div className={`window-titlebar window-titlebar--${theme}`} aria-label={tr("应用窗口控制")}>
      {desktopAvailable && (
        <div className="window-titlebar-actions">
          <button type="button" onClick={() => window.umaAPI?.minimizeWindow()} aria-label={tr("最小化")} data-tip={tr("最小化")}>
            <span className="material-symbols-rounded">remove</span>
          </button>
          <button
            type="button"
            onClick={() => window.umaAPI?.toggleMaximizeWindow()}
            aria-label={maximized ? tr('还原窗口') : tr('最大化')}
            data-tip={maximized ? tr('还原窗口') : tr('最大化')}
          >
            <span className="material-symbols-rounded">{maximized ? 'filter_none' : 'crop_square'}</span>
          </button>
          <button className="window-titlebar-close" type="button" onClick={() => window.umaAPI?.closeWindow()} aria-label={tr("关闭")} data-tip={tr("关闭")}>
            <span className="material-symbols-rounded">close</span>
          </button>
        </div>
      )}
    </div>
  )
}
