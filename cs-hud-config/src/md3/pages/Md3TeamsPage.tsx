import { tr } from '../../i18n'
import { useDraftHistory } from './archiveTools'
import { ColorWell } from '../DesktopControls'
import { Presence, useLeaving, reduceMotion } from '../Motion'
import { useState, useRef, useMemo, useEffect, useLayoutEffect, type CSSProperties } from 'react'
import { api, type Player, type Team } from '../../api/client'
import { extractTeamLogoColors } from '../../theme/teamLogoColor'
import { Icon, IconButton } from '../components'
import { TonalPalette, argbFromHex, hexFromArgb } from '@material/material-color-utilities'
import { Crest } from './TeamPicker'
import { radarStyle } from './PlayerStudio'
import { pointerSort, commitSort, reordered } from '../pointerSort'
import { createPortal } from 'react-dom'

type Props = {
  team: Team
  teams: Team[]
  players: Player[]
  photo: (file: string) => string
  onPick: (p: Player) => void
  onDone: (teamId: string | null) => void
  onDirty: (b: boolean) => void
  onBusy: (b: boolean) => void
  flash: (s: string, error?: boolean) => void
}
const nameOf = (p: Player) => p.displayName || p.demoName || p.steamId
const logoPath = (file: string) => 'http://localhost:3000/team-logos/' + encodeURIComponent(file)
const hex = /^#[0-9a-f]{6}$/i
export function PlayerDisc({ p, photo }: { p: Player; photo: Props['photo'] }) {
  return (
    <span className="ar-disc">
      {p.photo ? (
        <img
          alt=""
          loading="lazy" decoding="async"
          src={photo(p.photo)}
          style={radarStyle(p)}
        />
      ) : (
        <Icon>person</Icon>
      )}
    </span>
  )
}

export function ArchiveDialog({
  title,
  onClose,
  children,
  busy = false,
  alert = false,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
  busy?: boolean
  alert?: boolean
}) {
  const leaving = useLeaving()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { if (ref.current) ref.current.inert = leaving }, [leaving])
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  // Measure steps only when moving between screens in the same dialog.
  const step = useRef<{ width: number; height: number }>()
  useLayoutEffect(() => {
    const el = ref.current!
    const from = step.current
    const to = { width: el.offsetWidth, height: el.offsetHeight }
    step.current = to
    if (!from || reduceMotion() || (from.width === to.width && from.height === to.height)) return
    const size = (s: typeof to) => ({ width: s.width + 'px', height: s.height + 'px', overflow: 'clip' })
    const animation = el.animate([size(from), size(to)], {
      duration: 210, easing: 'cubic-bezier(.25,.68,.2,1)',
    })
    return () => animation.cancel()
  }, [title])
  return createPortal(
    <dialog
      ref={ref}
      role={alert ? 'alertdialog' : 'dialog'}
      className="ar-dialog"
      data-leaving={leaving || undefined}
      aria-label={title}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        if (!busy && !leaving) onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !leaving) onClose()
      }}
    >
      <div>
        <header>
          <strong key={title}>{title}</strong>
          <IconButton type="button" label={tr("关闭")} disabled={busy} onClick={onClose}>
            <Icon>close</Icon>
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = tr('删除'),
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  description: React.ReactNode
  confirmLabel?: string
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Presence>{open && <ArchiveDialog title={title} alert busy={busy} onClose={onCancel}>
      <p>{description}</p>
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}>
          {tr("取消")}
        </button>
        <button type="button" className="ar-danger" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </footer>
    </ArchiveDialog>}</Presence>
  )
}

function RosterPicker({
  team,
  players,
  teams,
  photo,
  ids,
  onApply,
  onClose,
}: {
  team: Team
  players: Player[]
  teams: Team[]
  photo: Props['photo']
  ids: string[]
  onApply: (ids: string[]) => void
  onClose: () => void
}) {
  const [next, setNext] = useState(ids)
  const [query, search] = useState('')
  const [scope, filter] = useState<'roster' | 'free' | 'all'>(ids.length ? 'roster' : 'all')
  const [review, setReview] = useState(false)
  const clubs = new Map(teams.map((t) => [t.id, t]))
  const transfers = players.filter(
    (p) => p.id && next.includes(p.id) && p.teamId && p.teamId !== team.id && clubs.has(p.teamId),
  )
  const toggle = (p: Player) => {
    if (!p.id) return
    const id = p.id
    setNext((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]))
  }
  const items = review
    ? transfers
    : (scope === 'roster' ? next.map((id) => players.find((p) => p.id === id)!).filter(Boolean) : players).filter(
        (p) => {
          const club = clubs.get(p.teamId)
          return (
            p.id &&
            (scope === 'all' || (scope === 'roster' ? next.includes(p.id) : !club)) &&
            [p.displayName, p.demoName, p.steamId, p.teamRole, club?.name, club?.gameName].some((x) =>
              x?.toLowerCase().includes(query.trim().toLowerCase()),
            )
          )
        },
      )
  return (
    <ArchiveDialog
      title={review ? tr('确认转入 ') + (team.name || tr('新队伍')) : team.name || tr('调整阵容')}
      onClose={onClose}
    >
      {!review && (
        <>
          <label className="ar-search">
            <Icon>search</Icon>
            <input
              placeholder={tr("选手、队伍或 SteamID")}
              aria-label={tr("搜索阵容")}
              value={query}
              onChange={(e) => {
                search(e.target.value)
                if (e.target.value) filter('all')
              }}
            />
          </label>
          <div className="ar-segments">
            {(['roster', 'free', 'all'] as const).map((s, i) => (
              <button
                type="button"
                key={s}
                aria-pressed={scope === s}
                onClick={() => {
                  filter(s)
                  search('')
                }}
              >
                {[tr('已选 ') + next.length, tr('未分配'), tr('全部')][i]}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="ar-picker-list" data-review={review}>
        {items.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={review}
            aria-pressed={next.includes(p.id!)}
            onClick={() => toggle(p)}
          >
            <PlayerDisc p={p} photo={photo} />
            <strong>{nameOf(p)}</strong>
            <span>{clubs.get(p.teamId)?.name || tr('未分配')}</span>
            {p.teamId && clubs.has(p.teamId) && <Crest team={clubs.get(p.teamId)} />}
            <Icon>{review ? 'move_item' : next.includes(p.id!) ? 'check_circle' : 'add_circle'}</Icon>
          </button>
        ))}
        {!items.length && (
          <div className="ar-none">
            {scope === 'roster' ? (
              <button onClick={() => filter('all')}>
                <Icon>person_add</Icon>{tr("选择成员")}
              </button>
            ) : (
              tr('无匹配选手')
            )}
          </div>
        )}
      </div>
      <footer>
        {review ? <button onClick={() => setReview(false)}>{tr("返回")}</button> : <button onClick={onClose}>{tr("取消")}</button>}
        <button
          className="ar-primary"
          onClick={() => {
            if (!review && transfers.length) {
              setReview(true)
              return
            }
            onApply(next)
          }}
        >
          <Icon>check</Icon>
          {review ? tr('确认转入') : transfers.length ? tr('查看转队') : tr('完成')}
        </button>
      </footer>
    </ArchiveDialog>
  )
}

export default function ArchiveTeam({
  team,
  teams,
  players,
  photo,
  onPick,
  onDone,
  onDirty,
  onBusy,
  flash,
}: Props) {
  const original = useMemo(
    () => (team.id ? players.filter((p) => p.id && p.teamId === team.id).map((p) => p.id!) : []),
    [players, team.id],
  )
  const [draft, setDraft] = useState(team)
  const [ids, setIds] = useState(original)
  useEffect(() => {
    setIds(original)
    setDraft(team)
  }, [team, original])
  const [image, setImage] = useState('')
  const [palette, setPalette] = useState<string[]>([])
  const [backdrop, setBackdrop] = useState(0)
  const [drop, setDrop] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const seq = useRef(0)
  const rail = useRef<HTMLDivElement>(null)
  const pic = image || (draft.logo ? logoPath(draft.logo) : '')
  const color = hex.test(draft.primaryColor || '') ? draft.primaryColor! : '#777970'
  const swatches = useMemo(() => {
    if (!palette.length) return []
    const base = palette[0],
      tones = TonalPalette.fromInt(argbFromHex(base))
    return [...new Set([...palette, ...[30, 45, 69, 83, 93].map((t) => hexFromArgb(tones.tone(t)))])].slice(0, 5)
  }, [palette])
  const dirty = !!image || JSON.stringify(draft) !== JSON.stringify(team) || ids.join('|') !== original.join('|')
  const busy = saving || reading
  const [dense, density] = useState(() => localStorage.getItem('mew.archive.dense') === 'yes')
  useDraftHistory(team.id || 'new-team', {draft, ids, image}, (snapshot) => {
    ++seq.current
    setDraft(snapshot.draft); setIds(snapshot.ids); setImage(snapshot.image)
  }, busy || deleting || editing)
  const lookup = new Map(players.map((p) => [p.id, p]))
  const squad = ids.map((id) => lookup.get(id)).filter((p): p is Player => !!p)
  const reset = () => {
    setImage('')
    setDraft(team)
    setIds(original)
    seq.current++
  }
  useEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])
  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])
  useEffect(() => {
    let live = true
    setPalette([])
    if (pic)
      extractTeamLogoColors(pic, 5)
        .then((colors) => {
          if (live) setPalette(colors)
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [pic])
  const loadFile = async (file?: File) => {
    if (!file || busy) return
    if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type))
      return flash(tr('请使用 PNG、WebP 或 JPEG'), true)
    const request = ++seq.current
    setReading(true)
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const c = document.createElement('canvas'),
        ratio = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
      c.width = Math.max(1, Math.round(img.naturalWidth * ratio))
      c.height = Math.max(1, Math.round(img.naturalHeight * ratio))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      const src = c.toDataURL('image/png')
      if (request !== seq.current) return
      setImage(src)
      const colors = await extractTeamLogoColors(src)
      if (request === seq.current && colors[0]) setDraft((prev) => ({ ...prev, primaryColor: colors[0] }))
    } catch {
      flash(tr('队标读取失败'), true)
    } finally {
      URL.revokeObjectURL(url)
      setReading(false)
    }
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 's' &&
        !document.querySelector('dialog[open],[role=alertdialog]')
      ) {
        e.preventDefault()
        if (dirty && !busy) form.current?.requestSubmit()
      }
    }
    const paste = (e: ClipboardEvent) => {
      const f = e.clipboardData?.files[0]
      if (f?.type.startsWith('image/') && !document.querySelector('dialog[open],[role=alertdialog]')) {
        e.preventDefault()
        void loadFile(f)
      }
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('paste', paste)
    }
  })
  const [created, setCreated] = useState<string>()
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !dirty) return
    if (!draft.name.trim()) return flash(tr('请填写队名'), true)
    if (!hex.test(draft.primaryColor || '#777970')) return flash(tr('请输入 6 位色值，如 #3366FF'), true)
    setSaving(true)
    try {
      const logo = image ? (await api.uploadTeamLogo(image)).filename : draft.logo || ''
      const payload = {
        ...draft,
        logo,
        name: draft.name.trim(),
        gameName: draft.gameName?.trim() || draft.name.trim(),
        primaryColor: color,
        iglPlayerId: ids.includes(draft.iglPlayerId || '') ? draft.iglPlayerId : '',
      }
      const key = team.id || created
      const saved = key ? await api.updateTeam(key, payload) : await api.addTeam(payload)
      if (!saved.id) throw Error()
      if (!team.id) setCreated(saved.id)
      const removed = original.filter((id) => !ids.includes(id)),
        added = ids.filter((id) => !original.includes(id))
      if (removed.length) await api.batchUpdatePlayers(removed, { teamId: '' })
      if (added.length) {
        await api.batchUpdatePlayers(added, { teamId: saved.id })
        for (const other of teams)
          if (other.id && other.id !== saved.id && added.includes(other.iglPlayerId || ''))
            await api.updateTeam(other.id, { iglPlayerId: '' })
      }
      // Keep non-members in their original slots when reordering a single lineup.
      const order = players.map((p) => p.id!)
      let n = 0
      const sorted = order.map((id) => (ids.includes(id) ? ids[n++] : id))
      if (sorted.some((id, i) => id !== order[i])) await api.reorderPlayers(sorted)
      onDone(saved.id)
      flash(tr('队伍已保存'))
    } catch {
      flash(tr('部分资料可能已写入，请检查后重试'), true)
    } finally {
      setSaving(false)
    }
  }
  const remove = async () => {
    if (!team.id || busy) return
    setSaving(true)
    try {
      await api.batchDeleteTeams([team.id])
      await api.getPlayers()
      setDeleting(false)
      onDone(null)
      flash(tr('队伍已删除，成员已保留'))
    } catch {
      flash(tr('删除失败'), true)
    } finally {
      setSaving(false)
    }
  }
  const move = (from: string, to: string) => setIds(reordered(ids, ids.indexOf(from), ids.indexOf(to)))
  const [pos, setPos] = useState([false, false])
  const check = () => {
    const el = rail.current
    if(!el)return
    const left=el.scrollLeft>1, right=el.scrollLeft+el.clientWidth<el.scrollWidth-2
    setPos(old=>old[0]===left&&old[1]===right?old:[left,right])
  }
  useEffect(() => {
    const obs = new ResizeObserver(check)
    if (rail.current) obs.observe(rail.current)
    return () => obs.disconnect()
  }, [ids, dense])
  const nudge = (dir: number) => {
    const el = rail.current
    if (el)
      el.scrollBy({
        left: dir * el.clientWidth * 0.7,
        behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
      })
  }
  return (
    <form
      className="ar-team"
      onSubmit={save}
      ref={form}
      style={{ '--club': color, '--crest': pic ? 'url("' + pic + '")' : 'none' } as CSSProperties}
    >
      <section className="ar-lineup">
        <header>
          <div className="ar-title">
            {pic ? <img src={pic} alt="" /> : <Icon>shield</Icon>}
            <h2 data-tip={draft.name}>{draft.name || tr('新队伍')}</h2>
            <span>
              <Icon>group</Icon>
              {ids.length}
            </span>
          </div>
          <div className="ar-line-actions">
            <IconButton type="button" label={dense?tr('切换为卡片'):tr('切换为紧凑列表')} aria-pressed={dense}
              onClick={()=>{
                localStorage.setItem('mew.archive.dense', dense?'no':'yes')
                density(!dense); rail.current?.scrollTo(0,0)
              }}><Icon>{dense?'view_column':'view_list'}</Icon></IconButton>
            {!dense && pos.some(Boolean) && (
              <>
                <IconButton type="button" label={tr("上一组")} disabled={!pos[0]} onClick={() => nudge(-1)}>
                  <Icon>chevron_left</Icon>
                </IconButton>
                <IconButton type="button" label={tr("下一组")} disabled={!pos[1]} onClick={() => nudge(1)}>
                  <Icon>chevron_right</Icon>
                </IconButton>
              </>
            )}
            <button className="ar-action" type="button" onClick={() => setEditing(true)}>
              <Icon>group_add</Icon>{tr("阵容")}
            </button>
          </div>
        </header>
        <div className="ar-line" data-dense={dense} ref={rail} onScroll={check}>
          {pic && <img src={pic} alt="" className="ar-ghost" />}
          {squad.map((p, index) => {
            const id = p.id!,
              igl = id === draft.iglPlayerId
            return (
              <article
                key={id}
                className="ar-person"
                data-lead={igl}
                data-sort-id={id}
                style={{ '--i': Math.min(index, 6) } as CSSProperties}
              >
                <button
                  type="button"
                  className="ar-photo"
                  onPointerDown={(e) => pointerSort(e, rail.current, move, !dense)}
                  onClick={() => onPick(p)}
                  data-tip={nameOf(p) + tr(' · 拖动排序')}
                  aria-label={tr('打开 ') + nameOf(p)}
                >
                  {dense?<PlayerDisc p={p} photo={photo}/>:<div className="ar-bust">
                    {p.photo ? <img decoding="async" draggable={false} src={photo(p.photo)} alt="" /> : <Icon>person</Icon>}
                  </div>}
                  <div className="ar-caption">
                    <strong data-tip={nameOf(p)}>{nameOf(p)}</strong>
                    <small>{p.teamRole?.toUpperCase() === 'IGL' && igl ? '' : p.teamRole}</small>
                  </div>
                </button>
                <div className="ar-captain">
                  <button
                    type="button"
                    aria-pressed={igl}
                    data-tip={igl ? tr('取消 IGL') : tr('设为 IGL')}
                    aria-label={(igl ? tr('取消 IGL ') : tr('设为 IGL ')) + nameOf(p)}
                    onClick={() => setDraft((d) => ({ ...d, iglPlayerId: igl ? '' : id }))}
                  >
                    <Icon>campaign</Icon>
                    {igl && 'IGL'}
                  </button>
                  <button
                    type="button"
                    className="ar-grip"
                    data-tip={tr("拖动排序，方向键移动")}
                    aria-label={tr('调整顺序 ') + nameOf(p)}
                    onPointerDown={(e) => pointerSort(e, rail.current, move, !dense)}
                    onKeyDown={(e) => {
                      if ((dense?['ArrowUp','ArrowDown']:['ArrowRight','ArrowLeft']).includes(e.key)) {
                        e.preventDefault()
                        commitSort(rail.current!, () => move(id, ids[index + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)]))
                        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                      }
                    }}
                  >
                    <Icon>drag_indicator</Icon>
                  </button>
                </div>
              </article>
            )
          })}
          {!ids.length && (
            <button type="button" className="ar-add" onClick={() => setEditing(true)}>
              <Icon>person_add</Icon>{tr("添加成员")}
            </button>
          )}
        </div>
      </section>
      <div className="ar-brand">
        <section
          className={'ar-mark b' + backdrop + (drop ? ' drag' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrop(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDrop(false)
            void loadFile(e.dataTransfer.files[0])
          }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            ref={input}
            onChange={(e) => {
              void loadFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="ar-logo"
            data-tip={tr("替换队标 · 拖入或粘贴图片")}
            aria-label={tr("上传队标")}
            onClick={() => input.current?.click()}
          >
            {pic ? (
              <img src={pic} alt="" />
            ) : (
              <span>
                <Icon>add_photo_alternate</Icon>{tr("上传队标")}
              </span>
            )}
          </button>
          <div className="ar-mark-tools">
            <div>
              {[tr('深色背景'), tr('浅色背景'), tr('透明网格')].map((txt, i) => (
                <button
                  type="button"
                  data-tip={txt}
                  aria-label={txt}
                  key={txt}
                  aria-pressed={backdrop === i}
                  onClick={() => setBackdrop(i)}
                />
              ))}
            </div>
            <IconButton label={tr("更换队标")} type="button" onClick={() => input.current?.click()}>
              <Icon>add_photo_alternate</Icon>
            </IconButton>
          </div>
        </section>
        <section className="ar-edit">
          <div className="ar-inputs">
            <label>
              <Icon>shield</Icon>
              <span>{tr("队伍名称")}</span>
              <input
                aria-label={tr("队伍名称")}
                value={draft.name}
                placeholder={tr("队名")}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              <Icon>sports_esports</Icon>
              <span>{tr("游戏内队名")}</span>
              <input
                aria-label={tr("游戏内队名")}
                value={draft.gameName || ''}
                placeholder={draft.name || tr('同队名')}
                onChange={(e) => setDraft({ ...draft, gameName: e.target.value })}
              />
            </label>
          </div>
          <div className="ar-ink">
            <ColorWell compact label={tr("选择代表色")} value={color}
              onChange={primaryColor => setDraft({ ...draft, primaryColor })} />
            <label>
              <span>{tr("代表色")}</span>
              <input
                aria-label={tr("代表色色值")}
                value={draft.primaryColor ?? '#777970'}
                maxLength={7}
                onChange={(e) => setDraft({ ...draft, primaryColor: e.target.value })}
                onBlur={() => {
                  if (/^[0-9a-f]{6}$/i.test(draft.primaryColor || ''))
                    setDraft({ ...draft, primaryColor: '#' + draft.primaryColor })
                }}
              />
            </label>
            <div>
              {swatches.map((c) => (
                <button
                  type="button"
                  key={c}
                  data-tip={(palette.includes(c) ? tr('取自队标 ') : tr('同色调 ')) + c}
                  aria-label={tr('使用队标色 ') + c}
                  aria-pressed={color.toLowerCase() === c.toLowerCase()}
                  style={{ background: c }}
                  onClick={() => setDraft({ ...draft, primaryColor: c })}
                />
              ))}
            </div>
          </div>
          <footer>
            {team.id && (
              <IconButton type="button" label={tr("删除队伍")} onClick={() => setDeleting(true)} disabled={busy}>
                <Icon>delete</Icon>
              </IconButton>
            )}
            <IconButton type="button" label={tr("放弃修改")} onClick={reset} disabled={busy || !dirty}>
              <Icon>restore</Icon>
            </IconButton>
            <button type="submit" disabled={!dirty || busy} className="ar-primary" data-tip="Ctrl + S">
              <Icon>{dirty || !team.id ? 'save' : 'check'}</Icon>
              {saving ? tr('保存中') : !team.id ? tr('创建队伍') : dirty ? tr('保存') : tr('已保存')}
            </button>
          </footer>
        </section>
      </div>
      <Presence>{editing && (
        <RosterPicker
          team={draft}
          players={players}
          teams={teams}
          ids={ids}
          photo={photo}
          onClose={() => setEditing(false)}
          onApply={(next) => {
            setIds(next)
            setEditing(false)
            if (!next.includes(draft.iglPlayerId || '')) setDraft((d) => ({ ...d, iglPlayerId: '' }))
          }}
        />
      )}</Presence>
      <ConfirmDialog
        open={deleting}
        title={tr('删除 ') + team.name + '？'}
        description={tr("将删除队标，选手移至「未分配」。")}
        busy={saving}
        onCancel={() => setDeleting(false)}
        onConfirm={() => void remove()}
      />
    </form>
  )
}
