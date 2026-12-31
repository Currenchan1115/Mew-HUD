import { useCallback, useEffect, useState } from 'react'
import { api, type Match, type Team } from '../api/client'

type Format = 'BO1' | 'BO3' | 'BO5'
type StoredMatch = Match & { id: string }

export default function MatchesPage() {
  const [matches, setMatches] = useState<StoredMatch[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [activeMatchId, setActiveMatchId] = useState('')
  const [activatingId, setActivatingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [teamA, setTeamA] = useState('')
  const [teamB, setTeamB] = useState('')
  const [format, setFormat] = useState<Format>('BO3')
  const [startTime, setStartTime] = useState('')
  const [eventName, setEventName] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

  const load = useCallback(async () => {
    try {
      const [nextMatches, nextTeams, activeMatch] = await Promise.all([
        api.getMatches(),
        api.getTeams(),
        api.getActiveMatch(),
      ])
      setMatches(nextMatches)
      setTeams(nextTeams)
      setActiveMatchId(activeMatch?.id || '')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const flash = (text: string, error = false) => {
    setNotice({ text, error })
    window.setTimeout(() => setNotice(null), 2800)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!teamA || !teamB) return flash('必须指定双方队伍', true)
    if (teamA === teamB) return flash('对阵双方不能相同', true)
    setSaving(true)
    try {
      await api.addMatch({ teamA, teamB, format, startTime: startTime || undefined, eventName: eventName.trim() || undefined })
      setTeamA('')
      setTeamB('')
      setFormat('BO3')
      setStartTime('')
      setEventName('')
      await load()
      flash('赛事卷宗已进入传输队列')
    } catch {
      flash('赛事卷宗写入失败', true)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (match: StoredMatch) => {
    if (!confirm('销毁这份赛事卷宗？')) return
    try {
      await api.deleteMatch(match.id)
      await load()
      flash('赛事卷宗已销毁')
    } catch {
      flash('卷宗销毁失败', true)
    }
  }

  const activate = async (match: StoredMatch) => {
    if (match.id === activeMatchId || activatingId) return
    setActivatingId(match.id)
    try {
      const active = await api.activateMatch(match)
      setActiveMatchId(active.id || match.id)
      await load()
      flash('比赛已应用到 HUD')
    } catch {
      flash('应用到 HUD 失败', true)
    } finally {
      setActivatingId('')
    }
  }

  const team = (id?: string) => teams.find(item => item.id === id)
  const name = (id?: string) => team(id)?.name || id || '未指定'
  const logo = (id?: string) => team(id)?.logo ? `http://localhost:3000/team-logos/${team(id)?.logo}` : ''

  if (loading) return <div className="loading-state">正在接收赛事传真...</div>

  return (
    <div className="page-frame matches-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Event transmission bureau / channel 03</p>
          <h1 className="page-title">赛事传输队列</h1>
        </div>
        <div className="page-meta">
          <div>卷宗总数 {String(matches.length).padStart(3, '0')}</div>
          <div>最近写入记录将成为当前 HUD 对阵</div>
        </div>
      </header>

      <div className="match-console">
        <section className="match-stack">
          {matches.map((match, index) => (
            <article className={'match-strip ' + (match.id === activeMatchId ? 'is-active' : '')} key={match.id}>
              <div className="match-team right">
                <div>
                  <strong>{name(match.teamA)}</strong>
                  <div className="field-help">{team(match.teamA)?.gameName || 'UNIT A'}</div>
                </div>
                <div className="match-team-logo">{logo(match.teamA) ? <img src={logo(match.teamA)} alt="" /> : <span className="material-symbols-rounded">shield</span>}</div>
              </div>
              <div className="match-vs">VS</div>
              <div className="match-team">
                <div className="match-team-logo">{logo(match.teamB) ? <img src={logo(match.teamB)} alt="" /> : <span className="material-symbols-rounded">shield</span>}</div>
                <div>
                  <strong>{name(match.teamB)}</strong>
                  <div className="field-help">{team(match.teamB)?.gameName || 'UNIT B'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="match-format">{match.format || 'BO3'}</span>
                {match.id === activeMatchId ? (
                  <span className="match-live-state">
                    <span className="material-symbols-rounded">sensors</span>
                    当前 HUD
                  </span>
                ) : (
                  <button
                    className="mechanical-btn match-activate-btn"
                    type="button"
                    onClick={() => activate(match)}
                    disabled={Boolean(activatingId)}
                    title="应用到 HUD"
                  >
                    <span className="material-symbols-rounded">{activatingId === match.id ? 'progress_activity' : 'cast'}</span>
                    {activatingId === match.id ? '应用中' : '应用到 HUD'}
                  </button>
                )}
                <button className="mechanical-btn icon-only danger" onClick={() => remove(match)} title="销毁卷宗" aria-label="销毁卷宗">
                  <span className="material-symbols-rounded">delete</span>
                </button>
              </div>
              <div style={{ position: 'absolute', left: 14, top: 6, color: '#74766f', fontSize: 7 }}>
                TX-{String(index + 1).padStart(3, '0')} // {match.eventName || 'UNNAMED EVENT'} // {match.startTime ? new Date(match.startTime).toLocaleString('zh-CN') : 'IMMEDIATE'}
              </div>
            </article>
          ))}
          {!matches.length && <div className="empty-state"><div><span className="material-symbols-rounded">signal_disconnected</span>传输队列为空</div></div>}
        </section>

        <form className="transmission-panel" onSubmit={submit}>
          <div className="sheet-header">
            <h2>建立传输卷宗</h2>
            <span>LIVE FEED</span>
          </div>
          <div className="sheet-fields">
            <div>
              <label className="field-label" htmlFor="teamA">目标组织 A</label>
              <select id="teamA" value={teamA} onChange={event => setTeamA(event.target.value)}>
                <option value="">选择队伍</option>
                {teams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="teamB">目标组织 B</label>
              <select id="teamB" value={teamB} onChange={event => setTeamB(event.target.value)}>
                <option value="">选择队伍</option>
                {teams.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">赛事格式</label>
              <div className="segment-control">
                {(['BO1', 'BO3', 'BO5'] as Format[]).map(item => (
                  <button key={item} type="button" className={format === item ? 'is-active' : ''} onClick={() => setFormat(item)}>{item}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="eventName">活动名称</label>
              <input id="eventName" value={eventName} onChange={event => setEventName(event.target.value)} placeholder="赛事 / 阶段" />
            </div>
            <div>
              <label className="field-label" htmlFor="startTime">传输时间</label>
              <input id="startTime" type="datetime-local" value={startTime} onChange={event => setStartTime(event.target.value)} />
            </div>
          </div>
          <div className="sheet-actions">
            <button className="mechanical-btn primary" type="submit" disabled={saving || teams.length < 2}>
              <span className="material-symbols-rounded">{saving ? 'progress_activity' : 'send'}</span>
              {saving ? '传输中' : '写入并启用'}
            </button>
          </div>
        </form>
      </div>

      {notice && <div className={`toast-strip ${notice.error ? 'error' : ''}`}>{notice.text}</div>}
    </div>
  )
}
