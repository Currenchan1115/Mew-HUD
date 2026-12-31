import { tr } from '../../i18n'
import { ChoiceMenu } from '../DesktopControls'
import { useEffect, useMemo, useState, type ChangeEvent, type CSSProperties } from 'react'
import { api, type Player, type Team, type TeamIntroProject } from '../../api/client'
import { Icon, PageNotice } from '../components'

const SERVER = 'http://localhost:3000'
const SHOT_LABELS = ['建立', '特写', '落版']
type UploadState = Record<string, boolean>

function playerName(player?: Player) {
  return player?.displayName || player?.demoName || player?.steamId || tr('待分配选手')
}

function playerKey(player?: Player) {
  return String(player?.id || player?.steamId || '')
}

function assetUrl(file: string) {
  return file ? `${SERVER}/team-intro-assets/${encodeURIComponent(file)}` : ''
}

function portraitUrl(player?: Player) {
  return player?.photo ? `${SERVER}/player-photos/${encodeURIComponent(player.photo)}` : ''
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error(tr('图片读取失败')))
    reader.readAsDataURL(file)
  })
}

function contrastText(color = '#7c8df5') {
  const match = color.match(/^#([\da-f]{6})$/i)
  if (!match) return '#17151c'
  const value = match[1]
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#17151c' : '#ffffff'
}

export default function Md3IntroPage() {
  const [teams, setTeams] = useState<Team[]>([])
  const [players, setPlayers] = useState<Player[]>([])
  const [projects, setProjects] = useState<TeamIntroProject[]>([])
  const [teamId, setTeamId] = useState('')
  const [eventLabel, setEventLabel] = useState('MEW HUD / TEAM INTRO')
  const [bpm, setBpm] = useState(150)
  const [offsetMs, setOffsetMs] = useState(0)
  const [assets, setAssets] = useState<Record<string, string[]>>({})
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [uploading, setUploading] = useState<UploadState>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [previewStep, setPreviewStep] = useState(0)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([api.getTeams(), api.getPlayers(), api.getTeamIntros()]).then(([nextTeams, nextPlayers, nextProjects]) => {
      if (!active) return
      setTeams(nextTeams)
      setPlayers(nextPlayers)
      setProjects(nextProjects)
      setTeamId(nextTeams[0]?.id || '')
    }).catch(() => setNotice({ text: tr('无法读取队伍和选手资料'), error: true })).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  const team = teams.find(item => item.id === teamId)
  const roster = useMemo(() => players.filter(item => item.teamId === teamId).slice(0, 5), [players, teamId])
  const project = projects.find(item => item.teamId === teamId)

  useEffect(() => {
    if (!teamId) return
    const nextAssets = project?.assets ? Object.fromEntries(Object.entries(project.assets).map(([id, files]) => [id, files.slice(0, 3)])) : {}
    setAssets(nextAssets)
    setPreviews({})
    setEventLabel(project?.eventLabel || 'MEW HUD / TEAM INTRO')
    setBpm(Number(project?.timing?.bpm) || 150)
    setOffsetMs(Number(project?.timing?.offsetMs) || 0)
    setPreviewStep(0)
  }, [teamId, project])

  const flash = (text: string, error = false) => {
    setNotice({ text, error })
    window.setTimeout(() => setNotice(null), 2600)
  }

  const updateAsset = (playerId: string, slot: number, filename: string) => {
    setAssets(current => {
      const files = [...(current[playerId] || [])]
      files[slot] = filename
      return { ...current, [playerId]: files.slice(0, 3) }
    })
  }

  const handleUpload = async (player: Player | undefined, slot: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    const id = playerKey(player)
    if (!file || !teamId || !id) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return flash(tr('请使用 PNG、JPEG 或 WebP 图片'), true)
    const uploadKey = `${id}:${slot}`
    setUploading(current => ({ ...current, [uploadKey]: true }))
    try {
      const base64 = await readFile(file)
      const result = await api.uploadTeamIntroPhoto(base64, teamId, id, slot)
      updateAsset(id, slot, result.filename)
      setPreviews(current => ({ ...current, [uploadKey]: base64 }))
      flash(tr("{0} 的第 {1} 个镜头已上传",playerName(player),slot + 1))
    } catch {
      flash(tr('图片上传失败，请检查 HUD 服务状态'), true)
    } finally {
      setUploading(current => ({ ...current, [uploadKey]: false }))
    }
  }

  const removeAsset = async (player: Player | undefined, slot: number) => {
    const id = playerKey(player)
    const filename = assets[id]?.[slot]
    if (!id || !filename) return
    try {
      await api.deleteTeamIntroPhoto(filename)
      updateAsset(id, slot, '')
      setPreviews(current => {
        const next = { ...current }
        delete next[`${id}:${slot}`]
        return next
      })
      flash(tr('镜头图片已移除'))
    } catch {
      flash(tr('移除图片失败'), true)
    }
  }

  const save = async () => {
    if (!teamId) return flash(tr('请先选择队伍'), true)
    setSaving(true)
    try {
      const saved = await api.updateTeamIntro(teamId, {
        ...(project || { teamId, playerOrder: roster.map(playerKey), assets }),
        teamId,
        eventLabel: eventLabel.trim().slice(0, 80),
        playerOrder: roster.map(playerKey),
        assets,
        timing: { bpm: Math.round(bpm), offsetMs: Math.round(offsetMs) },
      })
      setProjects(current => [...current.filter(item => item.teamId !== teamId), saved])
      flash(tr('入场项目已保存'))
    } catch {
      flash(tr('保存失败，请检查 HUD 服务状态'), true)
    } finally {
      setSaving(false)
    }
  }

  const accent = team?.primaryColor || '#7c8df5'
  const accentOn = contrastText(accent)
  const previewPlayerIndex = Math.min(4, Math.floor(previewStep / 3))
  const previewShot = previewStep % 3
  const previewPlayer = roster[previewPlayerIndex]
  const previewPlayerId = playerKey(previewPlayer)
  const previewFile = assets[previewPlayerId]?.[previewShot]
  const previewImage = previews[`${previewPlayerId}:${previewShot}`] || assetUrl(previewFile) || portraitUrl(previewPlayer)

  if (loading) return <section className="m3-intro-page m3-intro-loading"><span className="m3-progress" /><span>{tr("正在读取入场项目")}</span></section>

  return <section className="m3-intro-page" style={{ '--intro-accent': accent, '--intro-accent-on': accentOn, '--intro-beat': `${Math.max(220, 60000 / bpm)}ms` } as CSSProperties}>
    <div className="m3-intro-layout">
      <div className="m3-intro-editor-column">
        <section className="m3-intro-control-surface">
          <div className="m3-intro-section-heading"><div><span className="m3-label-large">PROJECT</span><h3>{tr("项目设置")}</h3></div><div className="m3-intro-section-actions"><span className="m3-intro-status"><span />{team ? tr('已连接队伍资料') : tr('等待选择队伍')}</span><button type="button" className="m3-filled-button" onClick={() => void save()} disabled={saving || !teamId}><Icon>{saving ? 'progress_activity' : 'save'}</Icon>{saving ? tr('保存中') : tr('保存项目')}</button></div></div>
          <div className="m3-intro-control-grid">
            <label className="m3-intro-field"><span>{tr("队伍")}</span><ChoiceMenu label={tr("队伍")} value={teamId} onChange={setTeamId} disabled={!teams.length} options={[{value:'',label:tr('选择队伍')},...teams.map(t=>({value:t.id!,label:t.gameName||t.name}))]} /></label>
            <label className="m3-intro-field"><span>{tr("赛事标识")}</span><input value={eventLabel} maxLength={80} onChange={event => setEventLabel(event.target.value)} placeholder={tr("例如：CS2 MAJOR / GRAND FINAL")} /></label>
          </div>
          <div className="m3-intro-timing-row">
            <label className="m3-intro-field m3-intro-bpm-field"><span><strong>BPM</strong><output>{bpm}</output></span><input type="range" min="60" max="220" step="1" value={bpm} onChange={event => setBpm(Number(event.target.value))} /></label>
            <label className="m3-intro-field m3-intro-offset-field"><span>{tr("起始偏移")} <output>{offsetMs} ms</output></span><input type="number" min="0" max="2000" step="10" value={offsetMs} onChange={event => setOffsetMs(Math.max(0, Math.min(2000, Number(event.target.value) || 0)))} /></label>
          </div>
        </section>

        <section className="m3-intro-roster-surface">
          <div className="m3-intro-section-heading"><div><span className="m3-label-large">ROSTER / 5 SLOTS</span><h3>{tr("选手镜头")}</h3></div><span className="m3-intro-count">{roster.length} / 5</span></div>
          <div className="m3-intro-roster-list">
            {Array.from({ length: 5 }, (_, index) => {
              const player = roster[index]
              const id = playerKey(player)
              return <article className={`m3-intro-player-row ${player ? '' : 'is-empty'}`} key={id || `empty-${index}`}>
                <div className="m3-intro-player-meta"><span className="m3-intro-player-index">{String(index + 1).padStart(2, '0')}</span><span className="m3-intro-player-avatar">{portraitUrl(player) && <img src={portraitUrl(player)} alt="" />}</span><div><strong>{playerName(player)}</strong><small>{player ? tr('3 个镜头 · PNG / JPEG / WebP') : tr('请先在选手档案中分配队伍')}</small></div></div>
                <div className="m3-intro-shot-grid">
                  {SHOT_LABELS.map((name, slot) => {
                    const label=tr(name)
                    const key = `${id}:${slot}`
                    const file = id ? assets[id]?.[slot] : ''
                    const image = previews[key] || assetUrl(file)
                    return <div className={`m3-intro-shot ${image ? 'has-image' : ''}`} key={label}>
                      {image ? <img src={image} alt="" /> : <span className="m3-intro-shot-empty"><Icon>add_photo_alternate</Icon></span>}
                      <span className="m3-intro-shot-label">{label}</span>
                      {player && <><input type="file" accept="image/png,image/jpeg,image/webp" id={`intro-file-${key}`} onChange={event => void handleUpload(player, slot, event)} /><label className="m3-intro-shot-action" htmlFor={`intro-file-${key}`} data-tip={image ? tr("更换{0}镜头",label) : tr("上传{0}镜头",label)}><Icon>{uploading[key] ? 'progress_activity' : image ? 'edit' : 'add'}</Icon></label>{image && <button type="button" className="m3-intro-shot-remove" onClick={() => void removeAsset(player, slot)} data-tip={tr("移除{0}镜头",label)}><Icon>close</Icon></button>}</>}
                    </div>
                  })}
                </div>
              </article>
            })}
          </div>
        </section>
      </div>

      <aside className="m3-intro-preview-surface">
        <div className="m3-intro-preview-heading"><div><span className="m3-label-large">STATIC PREVIEW</span><h3>{tr("画面预览")}</h3></div><span className="m3-intro-preview-state"><span />{tr("静态")}</span></div>
        <div className="m3-intro-stage">
          <div className="m3-intro-stage-glow" />
          <div className="m3-intro-stage-top"><span>{eventLabel || 'MEW HUD / TEAM INTRO'}</span><strong>{team?.gameName || team?.name || 'TEAM'}</strong></div>
          <div className="m3-intro-stage-player">{previewImage ? <img src={previewImage} alt="" /> : <Icon>person</Icon>}</div>
          <div className="m3-intro-stage-copy"><span>PLAYER {String(previewPlayerIndex + 1).padStart(2, '0')} · SHOT {String(previewShot + 1).padStart(2, '0')} / {tr(SHOT_LABELS[previewShot])}</span><strong>{playerName(previewPlayer)}</strong><small>{team?.gameName || team?.name || tr('选择队伍后开始')}</small></div>
          <div className="m3-intro-stage-progress"><span style={{ width: `${((previewStep + 1) / 15) * 100}%` }} /></div>
        </div>
        <div className="m3-intro-preview-controls"><button type="button" className="m3-icon-button" data-tip={tr("上一个镜头")} onClick={() => setPreviewStep(value => (value + 14) % 15)}><Icon>skip_previous</Icon></button><span className="m3-intro-preview-step">{previewPlayer ? tr("选手 {0} · 镜头 {1}",previewPlayerIndex + 1,previewShot + 1) : tr('等待选手资料')}</span><button type="button" className="m3-icon-button" data-tip={tr("下一个镜头")} onClick={() => setPreviewStep(value => (value + 1) % 15)}><Icon>skip_next</Icon></button></div>
      </aside>
    </div>
    <PageNotice notice={notice} />
  </section>
}
