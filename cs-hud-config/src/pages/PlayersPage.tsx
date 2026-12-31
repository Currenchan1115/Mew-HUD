import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Player, type Team } from '../api/client'
import PhotoEditor from '../components/PhotoEditor'

const EMPTY_PLAYER: Player = {
  steamId: '',
  displayName: '',
  demoName: '',
  teamId: '',
  photo: '',
}

const DEFAULT_UPLOADED_PHOTO_TRANSFORM = {
  // z4KR calibration: defaults for newly uploaded portraits only.
  sideOffX: -50,
  sideOffY: 45,
  sideIW: 182,
  sideIH: 250,
  verticalOffX: 78,
  verticalOffY: -3,
  verticalIW: 157,
  verticalIH: 212,
  radarOffX: -18,
  radarOffY: -1,
  radarIW: 52,
  radarIH: 52,
}
export default function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Player>(EMPTY_PLAYER)
  const [isNew, setIsNew] = useState(false)
  const [query, setQuery] = useState('')
  const [photoBase64, setPhotoBase64] = useState('')
  const [photoRevision, setPhotoRevision] = useState(0)
  const [capturePulse, setCapturePulse] = useState(0)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

  const load = useCallback(async (preferredId?: string) => {
    try {
      const [nextPlayers, nextTeams] = await Promise.all([api.getPlayers(), api.getTeams()])
      setPlayers(nextPlayers)
      setTeams(nextTeams)
      const next = nextPlayers.find(player => player.id === preferredId) || nextPlayers[0]
      setSelectedId(next?.id || null)
      setDraft(next ? { ...next } : EMPTY_PLAYER)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const flash = (text: string, error = false) => {
    setNotice({ text, error })
    window.setTimeout(() => setNotice(null), 2800)
  }

  const selectPlayer = (player: Player) => {
    setSelectedId(player.id || null)
    setDraft({ ...player })
    setIsNew(false)
    setPhotoBase64('')
  }

  const createPlayer = () => {
    setSelectedId(null)
    setDraft({ ...EMPTY_PLAYER })
    setIsNew(true)
    setPhotoBase64('')
  }

  const filtered = useMemo(() => {
    const key = query.trim().toLowerCase()
    if (!key) return players
    return players.filter(player =>
      [player.displayName, player.demoName, player.steamId].some(value => value?.toLowerCase().includes(key))
    )
  }, [players, query])

  const handlePhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      setPhotoBase64(dataUrl)
      // A replacement portrait preserves a saved player's manual card and radar calibration.
      // The m0NESY preset is only used for a new archive entry.
      setDraft(current => current.id
        ? current
        : { ...current, ...DEFAULT_UPLOADED_PHOTO_TRANSFORM })
      setCapturePulse(value => value + 1)
    }
    reader.readAsDataURL(file)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft.steamId.trim()) return flash('SteamID 不能为空', true)
    setSaving(true)
    try {
      let photo = draft.photo || ''
      if (photoBase64) {
        const uploaded = await api.uploadPhoto(photoBase64, draft.id || draft.steamId)
        photo = uploaded.filename
      }
      const payload = {
        ...draft,
        steamId: draft.steamId.trim(),
        displayName: draft.displayName.trim() || draft.steamId.trim(),
        demoName: draft.demoName?.trim() || '',
        photo,
        photoCenter: photoBase64 ? photo : (draft.photoCenter || ''),
      }
      const saved = draft.id
        ? await api.updatePlayer(draft.id, payload)
        : await api.addPlayer(payload)
      setIsNew(false)
      setPhotoBase64('')
      setPhotoRevision(Date.now())
      await load(saved.id)
      flash('选手档案已写入')
    } catch {
      flash('档案写入失败', true)
    } finally {
      setSaving(false)
    }
  }

  const saveTransform = async (transform: { x: number; y: number; width: number; height: number }) => {
    const next = {
      ...draft,
      sideOffX: transform.x,
      sideOffY: transform.y,
      sideIW: transform.width,
      sideIH: transform.height,
    }
    setDraft(next)
    if (!draft.id) return flash('构图参数已暂存，请保存档案')
    try {
      await api.updatePlayer(draft.id, next)
      await load(draft.id)
      flash('MD3 构图参数已写入')
    } catch {
      flash('构图参数写入失败', true)
    }
  }

  const saveRadarTransform = async (transform: { x: number; y: number; size: number }) => {
    const next = { ...draft, radarOffX: transform.x, radarOffY: transform.y, radarIW: transform.size, radarIH: transform.size }
    setDraft(next)
    if (!draft.id) return flash('雷达头像参数已暂存，请先写入档案')
    try {
      await api.updatePlayer(draft.id, next)
      await load(draft.id)
      flash('雷达玩家头像构图已写入')
    } catch {
      flash('雷达头像参数写入失败', true)
    }
  }

  const remove = async () => {
    if (!draft.id || !confirm(`销毁选手档案「${draft.displayName || draft.steamId}」？`)) return
    try {
      await api.deletePlayer(draft.id)
      setIsNew(false)
      await load()
      flash('选手档案已销毁')
    } catch {
      flash('档案销毁失败', true)
    }
  }

  const photoUrl = photoBase64 || (draft.photo ? `http://localhost:3000/player-photos/${draft.photo}?v=${photoRevision}` : '')
  const teamName = (teamId?: string) => teams.find(team => team.id === teamId)?.name || '未归档'

  if (loading) return <div className="loading-state">正在装载微缩胶片索引...</div>

  return (
    <div className="page-frame personnel-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Classified personnel archive / channel 01</p>
          <h1 className="page-title">选手绝密档案</h1>
        </div>
        <div className="page-meta">
          <div>记录总数 {String(players.length).padStart(3, '0')}</div>
          <div>介质状态 // 可写</div>
        </div>
      </header>

      <section className="dossier-workbench evidence-desk">
        <aside className="record-index">
          <div className="index-toolbar">
            <div className="index-search">
              <span className="material-symbols-rounded">search</span>
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="检索姓名 / SteamID" aria-label="检索选手" />
            </div>
            <button className="mechanical-btn icon-only" onClick={createPlayer} title="新增选手" aria-label="新增选手">
              <span className="material-symbols-rounded">add</span>
            </button>
          </div>
          <div className="index-heading"><span>人员索引</span><span>{filtered.length} 卷</span></div>
          <div className="record-list">
            {isNew && (
              <button className="record-row is-active" onClick={createPlayer}>
                <span className="record-thumb" style={{ display: 'grid', placeItems: 'center' }}>
                  <span className="material-symbols-rounded">person_add</span>
                </span>
                <span className="record-copy"><strong>新建档案</strong><small>等待身份编码</small></span>
                <span className="record-mark material-symbols-rounded">chevron_right</span>
              </button>
            )}
            {filtered.map(player => (
              <button
                key={player.id}
                className={`record-row ${!isNew && selectedId === player.id ? 'is-active' : ''}`}
                onClick={() => selectPlayer(player)}
              >
                {player.photo
                  ? <img className="record-thumb" src={`http://localhost:3000/player-photos/${player.photo}?v=${photoRevision}`} alt="" />
                  : <span className="record-thumb" style={{ display: 'grid', placeItems: 'center' }}><span className="material-symbols-rounded">person</span></span>}
                <span className="record-copy">
                  <strong>{player.displayName || player.demoName || '未命名'}</strong>
                  <small>{teamName(player.teamId)} // {player.steamId}</small>
                </span>
                <span className="record-mark material-symbols-rounded">chevron_right</span>
              </button>
            ))}
            {!filtered.length && !isNew && <div className="empty-state"><div><span className="material-symbols-rounded">scan_delete</span>索引中无匹配记录</div></div>}
          </div>
        </aside>

        <article
          key={isNew ? 'new-player' : draft.id || 'empty-player'}
          className="dossier-detail dossier-switch"
        >
          <div className="dossier-stampbar">
            <span>PERSONNEL FILE // {draft.id || 'UNASSIGNED'}</span>
            <span className="classification">绝密 // 仅限内部</span>
            <span>胶片 {players.findIndex(player => player.id === draft.id) + 1 || 0}/{players.length}</span>
          </div>

          {!draft.id && !isNew && !players.length ? (
            <div className="empty-state">
              <div><span className="material-symbols-rounded">folder_off</span><button className="mechanical-btn" onClick={createPlayer}>建立首份选手档案</button></div>
            </div>
          ) : (
            <div className="dossier-body evidence-surface">
              <div className="identity-grid">
                <div className="projection-frame capture-booth">
                  {photoUrl
                    ? <img src={photoUrl} alt={draft.displayName || '选手照片'} />
                    : <div className="projection-placeholder"><span className="material-symbols-rounded">no_photography</span></div>}
                  <i key={capturePulse} className="capture-flash" aria-hidden="true" />
                  <div className="height-ruler" aria-hidden="true"><span>190</span><span>175</span><span>160</span><span>145</span></div>
                  <div className="target-reticle" aria-hidden="true" />
                  <div className="subject-slate">
                    <strong>{draft.displayName || 'UNKNOWN SUBJECT'}</strong>
                    <span>{draft.steamId || 'ID PENDING'} // STATION 07</span>
                  </div>
                  <label className="capture-trigger" title="重新拍摄档案照片">
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhoto} />
                    <span className="material-symbols-rounded">photo_camera</span>
                    <span>重新曝光</span>
                  </label>
                  <div className="frame-code">
                    <span>SUBJECT // {draft.displayName || 'UNKNOWN'}</span>
                    <span>FRAME 16MM-A</span>
                  </div>
                </div>

                <div className="loose-evidence steam-verification" aria-hidden="true">
                  <span>STEAM AUTH // VERIFIED</span>
                  <strong>{draft.steamId || 'IDENTITY PENDING'}</strong>
                  <i>HASH 07-{draft.id?.slice(-4).toUpperCase() || '0000'}</i>
                </div>

                <form className="data-sheet" onSubmit={save}>
                  <div className="sheet-header">
                    <h2>{isNew ? '建立人员记录' : draft.displayName || '未命名对象'}</h2>
                    <span>ID {draft.id || 'PENDING'}</span>
                  </div>
                  <div className="sheet-fields">
                    <div className="field-wide">
                      <label className="field-label" htmlFor="steamId">SteamID // 身份编码</label>
                      <input id="steamId" value={draft.steamId} onChange={event => setDraft({ ...draft, steamId: event.target.value })} placeholder="7656119..." />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="displayName">名称 ID // 转播显示</label>
                      <input id="displayName" value={draft.displayName} onChange={event => setDraft({ ...draft, displayName: event.target.value })} placeholder="显示名称" />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="demoName">Demo 名称 // 匹配键</label>
                      <input id="demoName" value={draft.demoName || ''} onChange={event => setDraft({ ...draft, demoName: event.target.value })} placeholder="录像内名称" />
                    </div>
                    <div className="field-wide">
                      <label className="field-label" htmlFor="teamId">所属队伍档案</label>
                      <select id="teamId" value={draft.teamId || ''} onChange={event => setDraft({ ...draft, teamId: event.target.value })}>
                        <option value="">未归档</option>
                        {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
                      </select>
                    </div>
                    <div className="field-wide">
                      <label className="field-label">当前人物底片</label>
                      <input value={photoBase64 ? '新曝光底片 // 等待写入' : draft.photo || '未装载'} readOnly />
                    </div>
                  </div>
                  <div className="sheet-actions">
                    {draft.id && <button type="button" className="mechanical-btn danger" onClick={remove}><span className="material-symbols-rounded">delete</span>销毁</button>}
                    <button type="submit" className="mechanical-btn primary" disabled={saving}><span className="material-symbols-rounded">{saving ? 'progress_activity' : 'save'}</span>{saving ? '写入中' : '写入档案'}</button>
                  </div>
                </form>

                <div className="loose-evidence field-note" aria-hidden="true">
                  <span>FIELD NOTE 12-C</span>
                  <strong>{draft.displayName || 'UNKNOWN'} // 身份关联已确认</strong>
                  <i>复核人 ██████</i>
                </div>
              </div>
              <div className="routing-slip" aria-hidden="true">
                <span>CHAIN OF CUSTODY // 07-B</span>
                <strong>{draft.id || 'UNASSIGNED'}</strong>
                <i>INTAKE ████ / REVIEW ██████ / RELEASE DENIED</i>
              </div>

              <section className="calibration-deck">
                <div className="deck-title">
                  <strong>底片转译 // MD3 卡片构图校准</strong>
                  <span>PROJECTOR B // SIDE CARD // {draft.sideIW ?? 204} x {draft.sideIH ?? 276}</span>
                </div>
                <div className="deck-content">
                  <PhotoEditor
                    key={`${draft.id || 'new'}-${capturePulse}`}
                    playerName={draft.displayName || draft.steamId || 'SUBJECT'}
                    photoUrl={photoUrl}
                    isT={false}
                    initialTransform={draft.sideOffX != null ? {
                      x: draft.sideOffX,
                      y: draft.sideOffY ?? 0,
                      width: draft.sideIW ?? 204,
                      height: draft.sideIH ?? 276,
                    } : undefined}
                    onSave={saveTransform}
                  />
                  <div className="radar-portrait-calibration">
                    <div className="radar-portrait-title"><strong>雷达玩家小图标 // 人物头像位置</strong><span>同步当前定妆照</span></div>
                    <div className="radar-portrait-workbench">
                      <div className="radar-portrait-stage">
                        <div className="radar-portrait-marker">
                          <i className="radar-portrait-direction" />
                          <div className="radar-portrait-core">
                            {photoUrl ? <img src={photoUrl} alt="" style={{ left: draft.radarOffX ?? -17, top: draft.radarOffY ?? 0, width: (draft.radarIW ?? 52) * 2, height: (draft.radarIH ?? 52) * 2 }} /> : <span className="material-symbols-rounded">person</span>}
                          </div>
                        </div>
                      </div>
                      <div className="radar-portrait-fields">
                        <label><span>X 偏移 <output>{draft.radarOffX ?? -17}px</output></span><input type="range" min="-60" max="20" step="1" value={draft.radarOffX ?? -17} onChange={event => setDraft({ ...draft, radarOffX: Number(event.target.value) })} /></label>
                        <label><span>Y 偏移 <output>{draft.radarOffY ?? 0}px</output></span><input type="range" min="-60" max="20" step="1" value={draft.radarOffY ?? 0} onChange={event => setDraft({ ...draft, radarOffY: Number(event.target.value) })} /></label>
                        <label><span>头像尺寸 <output>{draft.radarIW ?? 52}px</output></span><input type="range" min="20" max="120" step="1" value={draft.radarIW ?? 52} onChange={event => setDraft({ ...draft, radarIW: Number(event.target.value), radarIH: Number(event.target.value) })} /></label>
                        <button type="button" className="mechanical-btn primary" onClick={() => saveRadarTransform({ x: draft.radarOffX ?? -17, y: draft.radarOffY ?? 0, size: draft.radarIW ?? 52 })}><span className="material-symbols-rounded">center_focus_strong</span>写入雷达头像</button>
                      </div>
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
