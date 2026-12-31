import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { tr } from './i18n'
import './styles/global.css'
import './styles/editorial.css'
import './styles/light-archive.css'
import './styles/md3-monet.css'
import './styles/md3-tokens.css'
import './styles/md3-app.css'
import './styles/md3-refinement.css'
import './styles/md3-art-direction.css'
import './styles/md3e-settings.css'
import './styles/md3e-shell.css'
import './styles/md3-ai-analysis.css'
import './styles/md3e-profiles.css'
import './styles/archive.css'
import './styles/match-desk.css'
import './styles/console-round.css'
import './styles/lineup.css'
import './styles/preferences.css'
import './styles/archive-picker.css'
import './styles/console-motion.css'
import './styles/md3e-component-layout.css'
import './styles/desktop-controls.css'
import './styles/console-glass.css'
import './styles/music.css'
import './styles/wave-system.css'
import './styles/quick-setup.css'
import './styles/desk-density.css'
import './styles/compact-records.css'
import './styles/compact-controls.css'
import './styles/compact-media.css'
import './styles/languages.css'
import { installScrollbars } from './md3/scrollbars'

import { installHints } from './md3/hints'

const disposeHints = installHints()
if (import.meta.hot) import.meta.hot.dispose(disposeHints)
const disposeScrollbars = installScrollbars()
if (import.meta.hot) import.meta.hot.dispose(disposeScrollbars)

class AppErrorBoundary extends React.Component<React.PropsWithChildren, { message: string }> {
  state = { message: '' }

  static getDerivedStateFromError(error: Error) {
    return { message: error.message || tr('未知错误') }
  }

  componentDidCatch(error: Error) {
    console.error('[Mew HUD] render failure', error)
  }

  render() {
    if (this.state.message) {
      return (
        <div className="fatal-signal">
          <span>{tr('管理台渲染中断')}</span>
          <strong>{this.state.message}</strong>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
)
