import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Team } from '../api/client'

const EMPTY_TEAM: Team = {
  name: '',
  gameName: '',
  logo: '',
  primaryColor: '#777970',
}

export default function TeamsPage() {
  const [teams, setTeams] = useState<Team[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Team>(EMPTY_TEAM)
  const [isNew, setIsNew] = useState(false)
  const [query, setQuery] = useState('')
  const [logoBase64, setLogoBase64] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

  const load = useCallback(async (preferredId?: string) => {
    try {
      const nextTeams = await api.getTeams()
      setTeams(nextTeams)
      const next = nextTeams.find(team => team.id === preferredId) || nextTeams[0]
      setSelectedId(next?.id || null)
      setDraft(next ? { ...next } : EMPTY_TEAM)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const flash = (text: string, error = false) => {
    setNotice({ text, error })
    window.setTimeout(() => setNotice(null), 2800)
  }

  const selectTeam = (team: Team) => {
    setSelectedId(team.id || null)
    setDraft({ ...team })
    setIsNew(false)
    setLogoBase64('')
  }

  const createTeam = () => {
    setSelectedId(null)
    setDraft({ ...EMPTY_TEAM })
    setIsNew(true)
    setLogoBase64('')
  }

  const filtered = useMemo(() => {
    const key = query.trim().toLowerCase()
    if (!key) return teams
    return teams.filter(team => [team.name, team.gameName, team.id].some(value => value?.toLowerCase().includes(key)))
  }, [teams, query])

  const handleLogo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setLogoBase64(reader.result as string)
    reader.readAsDataURL(file)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft.name.trim()) return flash('队伍名称不能为空', true)
    setSaving(true)
    try {
      let logo = draft.logo || ''
      if (logoBase64) {
        const uploaded = await api.uploadTeamLogo(logoBase64)
        logo = uploaded.filename
      }
      const payload = {
        ...draft,
        name: draft.name.trim(),
        gameName: draft.gameName?.trim() || draft.name.trim(),
        primaryColor: draft.primaryColor || '#777970',
        logo,
      }
      const saved = draft.id
        ? await api.updateTeam(draft.id, payload)
        : await api.addTeam(payload)
      setIsNew(false)
      setLogoBase64('')
      await load(saved.id)
      flash('队伍档案已写入')
    } catch {
      flash('档案写入失败', true)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!draft.id || !confirm(`销毁队伍档案「${draft.name}」？`)) return
    try {
      await api.deleteTeam(draft.id)
      setIsNew(false)
      await load()
      flash('队伍档案已销毁')
    } catch {
      flash('档案销毁失败', true)
    }
  }

  const logoUrl = logoBase64 || (draft.logo ? `http://localhost:3000/team-logos/${draft.logo}` : '')

  if (loading) return <div className="loading-state">正在装载队伍胶片索引...</div>

  return (
    <div className="page-frame teams-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Classified organization archive / channel 02</p>
          <h1 className="page-title">队伍绝密档案</h1>
        </div>
        <div className="page-meta">
          <div>组织总数 {String(teams.length).padStart(3, '0')}</div>
          <div>审查状态 // 已解封</div>
        </div>
      </header>

      <section className="dossier-workbench">
        <aside className="record-index">
          <div className="index-toolbar">
            <div className="index-search">
              <span className="material-symbols-rounded">search</span>
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="检索队名 / 游戏 ID" aria-label="检索队伍" />
            </div>
            <button className="mechanical-btn icon-only" onClick={createTeam} title="新增队伍" aria-label="新增队伍">
              <span className="material-symbols-rounded">add</span>
            </button>
          </div>
          <div className="index-heading"><span>组织索引</span><span>{filtered.length} 卷</span></div>
          <div className="record-list">
            {isNew && (
              <button className="record-row is-active" onClick={createTeam}>
                <span className="record-thumb logo" style={{ display: 'grid', placeItems: 'center' }}><span className="material-symbols-rounded">add_business</span></span>
                <span className="record-copy"><strong>新建档案</strong><small>等待组织编码</small></span>
                <span className="record-mark material-symbols-rounded">chevron_right</span>
              </button>
            )}
            {filtered.map(team => (
              <button
                key={team.id}
                className={`record-row ${!isNew && selectedId === team.id ? 'is-active' : ''}`}
                onClick={() => selectTeam(team)}
              >
                {team.logo
                  ? <img className="record-thumb logo" src={`http://localhost:3000/team-logos/${team.logo}`} alt="" />
                  : <span className="record-thumb logo" style={{ display: 'grid', placeItems: 'center' }}><span className="material-symbols-rounded">shield</span></span>}
                <span className="record-copy">
                  <strong>{team.name || '未命名组织'}</strong>
                  <small>{team.gameName || 'NO TAG'} // {team.id}</small>
                </span>
                <span className="record-mark material-symbols-rounded">chevron_right</span>
              </button>
            ))}
            {!filtered.length && !isNew && <div className="empty-state"><div><span className="material-symbols-rounded">scan_delete</span>索引中无匹配记录</div></div>}
          </div>
        </aside>

        <article
          key={isNew ? 'new-team' : draft.id || 'empty-team'}
          className="dossier-detail dossier-switch"
        >
          <div className="dossier-stampbar">
            <span>ORGANIZATION FILE // {draft.id || 'UNASSIGNED'}</span>
            <span className="classification">机密 // 组织记录</span>
            <span>胶片 {teams.findIndex(team => team.id === draft.id) + 1 || 0}/{teams.length}</span>
          </div>

          {!draft.id && !isNew && !teams.length ? (
            <div className="empty-state">
              <div><span className="material-symbols-rounded">folder_off</span><button className="mechanical-btn" onClick={createTeam}>建立首份队伍档案</button></div>
            </div>
          ) : (
            <div className="dossier-body">
              <div className="identity-grid">
                <div className="projection-frame">
                  {logoUrl
                    ? <img className="logo-projection" src={logoUrl} alt={draft.name || '队伍标志'} />
                    : <div className="projection-placeholder"><span className="material-symbols-rounded">shield</span></div>}
                  <div className="target-reticle" aria-hidden="true" />
                  <div className="frame-code">
                    <span>UNIT // {draft.gameName || 'UNKNOWN'}</span>
                    <span>EMBLEM PLATE-A</span>
                  </div>
                </div>

                <form className="data-sheet" onSubmit={save}>
                  <div className="sheet-header">
                    <h2>{isNew ? '建立组织记录' : draft.name || '未命名组织'}</h2>
                    <span>ID {draft.id || 'PENDING'}</span>
                  </div>
                  <div className="sheet-fields">
                    <div>
                      <label className="field-label" htmlFor="teamName">队伍名称 // 正式记录</label>
                      <input id="teamName" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="队伍全称" />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="gameName">名称 ID // 游戏内标识</label>
                      <input id="gameName" value={draft.gameName || ''} onChange={event => setDraft({ ...draft, gameName: event.target.value })} placeholder="游戏内短名" />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="primaryColor">转播识别色</label>
                      <div className="color-control">
                        <div className="color-swatch" style={{ background: draft.primaryColor || '#777970' }}>
                          <input type="color" value={draft.primaryColor || '#777970'} onChange={event => setDraft({ ...draft, primaryColor: event.target.value })} aria-label="选择转播识别色" />
                        </div>
                        <input id="primaryColor" value={draft.primaryColor || ''} onChange={event => setDraft({ ...draft, primaryColor: event.target.value })} placeholder="#777970" />
                      </div>
                    </div>
                    <div>
                      <label className="field-label">当前标志介质</label>
                      <input value={draft.logo || '未装载'} readOnly />
                    </div>
                    <div className="field-wide">
                      <label className="field-label" htmlFor="teamLogo">队标底片</label>
                      <input id="teamLogo" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogo} />
                    </div>
                  </div>
                  <div className="sheet-actions">
                    {draft.id && <button type="button" className="mechanical-btn danger" onClick={remove}><span className="material-symbols-rounded">delete</span>销毁</button>}
                    <button type="submit" className="mechanical-btn primary" disabled={saving}><span className="material-symbols-rounded">{saving ? 'progress_activity' : 'save'}</span>{saving ? '写入中' : '写入档案'}</button>
                  </div>
                </form>
              </div>

              <section className="calibration-deck">
                <div className="deck-title">
                  <strong>队伍转播识别板</strong>
                  <span>EMBLEM PROJECTOR // LIVE COLOR SAMPLE</span>
                </div>
                <div className="deck-content">
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) minmax(180px, 1fr)', minHeight: 138, border: '1px solid #42443e' }}>
                    <div style={{ display: 'grid', placeItems: 'center', padding: 20, background: '#d2d6d3', color: '#0a0b09' }}>
                      {logoUrl ? <img src={logoUrl} alt="" style={{ maxWidth: 116, maxHeight: 90 }} /> : <span className="material-symbols-rounded" style={{ fontSize: 54 }}>shield</span>}
                    </div>
                    <div style={{ display: 'grid', alignContent: 'center', padding: 24, background: draft.primaryColor || '#777970', color: '#fff', textShadow: '0 1px 4px #000' }}>
                      <span style={{ fontSize: 9, opacity: .72 }}>BROADCAST UNIT</span>
                      <strong style={{ marginTop: 8, fontFamily: 'Roboto Condensed', fontSize: 28, lineHeight: 1 }}>{draft.gameName || draft.name || 'UNIT ID'}</strong>
                      <span style={{ marginTop: 9, fontSize: 9, opacity: .72 }}>{draft.name || 'CLASSIFIED ORGANIZATION'}</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </article>
      </section>

      {notice && <div className={`toast-strip ${notice.error ? 'error' : ''}`}>{notice.text}</div>}
    </div>
  )
}
