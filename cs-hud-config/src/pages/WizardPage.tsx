import { useEffect, useState } from 'react'
import { api } from '../api/client'

type Page = 'wizard' | 'teams' | 'players' | 'matches'

type WizardProps = {
  onNav: (page: Page) => void
  connected: boolean
  desktopAvailable: boolean
  hudRunning: boolean
  hudBusy: boolean
  onToggleHUD: () => void
  onReloadHUD: () => void
}

export default function WizardPage({
  onNav,
  connected,
  desktopAvailable,
  hudRunning,
  hudBusy,
  onToggleHUD,
  onReloadHUD,
}: WizardProps) {
  const [counts, setCounts] = useState({ players: 0, teams: 0, matches: 0 })

  useEffect(() => {
    Promise.all([
      api.getPlayers().catch(() => []),
      api.getTeams().catch(() => []),
      api.getMatches().catch(() => []),
    ]).then(([players, teams, matches]) => setCounts({
      players: players.length,
      teams: teams.length,
      matches: matches.length,
    }))
  }, [])

  const hudLabel = !desktopAvailable
    ? '仅桌面端可用'
    : hudBusy
      ? '机械切换中'
      : hudRunning
        ? '关闭透明 HUD'
        : '启动透明 HUD'

  return (
    <div className="page-frame overview-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Central observation bureau / archive station 07</p>
          <h1 className="page-title">监控资料总览</h1>
        </div>
        <div className="page-meta">
          <div>{new Date().toLocaleDateString('zh-CN')} // 时间轮值</div>
          <div>权限 OMEGA // 已核验</div>
        </div>
      </header>

      <div className="overview-grid">
        <section className="transmission-hero">
          <span className="hero-kicker">Mew HUD // CONTROL FILM 00-A</span>
          <h2 className="hero-title">所有对象<br /><span>正在被记录</span></h2>
          <p className="hero-copy">赛事影像、人员档案与组织记录已接入同一条转播链路。当前介质处于可写状态。</p>
          <div className="hero-actions">
            <button
              className={'mechanical-btn hud-toggle ' + (hudRunning ? 'is-running' : '')}
              onClick={onToggleHUD}
              disabled={!desktopAvailable || hudBusy}
            >
              <span className="material-symbols-rounded">{hudRunning ? 'stop_circle' : 'picture_in_picture_alt'}</span>
              {hudLabel}
            </button>
            <button
              className="mechanical-btn hud-reload icon-only"
              onClick={onReloadHUD}
              disabled={!desktopAvailable || !hudRunning || hudBusy}
              title="重载透明 HUD"
              aria-label="重载透明 HUD"
            >
              <span className="material-symbols-rounded">refresh</span>
            </button>
            <span className={'hud-state ' + (hudRunning ? 'is-running' : '')}>
              <i /> HUD {hudRunning ? 'LIVE' : 'STANDBY'}
            </span>
          </div>
        </section>

        <aside className="overview-side">
          <div className="signal-scope">
            <div className="scope-line"><span>GSI / SERVER SIGNAL</span><span>{connected ? 'LOCKED' : 'NO CARRIER'}</span></div>
            <div className="scope-wave" />
            <div className="scope-line"><span>3000 // WS CHANNEL</span><span>{connected ? 'STABLE' : 'INTERRUPTED'}</span></div>
          </div>
          <div className="archive-counts">
            <div className="count-tile"><span className="material-symbols-rounded">person_search</span><strong>{String(counts.players).padStart(2, '0')}</strong><span>人员记录</span></div>
            <div className="count-tile"><span className="material-symbols-rounded">shield_person</span><strong>{String(counts.teams).padStart(2, '0')}</strong><span>组织记录</span></div>
            <div className="count-tile"><span className="material-symbols-rounded">cell_tower</span><strong>{String(counts.matches).padStart(2, '0')}</strong><span>赛事卷宗</span></div>
            <div className="count-tile"><span className="material-symbols-rounded">settings_input_antenna</span><strong>{connected ? 'ON' : 'OFF'}</strong><span>传输链路</span></div>
          </div>
        </aside>

        <section className="directive-strip">
          <button className="directive" onClick={() => onNav('players')}>
            <span className="material-symbols-rounded">person_add</span>
            <span><strong>选手档案</strong><small>身份、照片与 MD3 构图</small></span>
          </button>
          <button className="directive" onClick={() => onNav('teams')}>
            <span className="material-symbols-rounded">shield</span>
            <span><strong>队伍档案</strong><small>组织标志与转播标识</small></span>
          </button>
          <button className="directive" onClick={() => onNav('matches')}>
            <span className="material-symbols-rounded">podcasts</span>
            <span><strong>赛事传输</strong><small>对阵编排与活动频道</small></span>
          </button>
        </section>
      </div>
    </div>
  )
}