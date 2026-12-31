import { tr } from '../../i18n'
import { useRef, useState, useEffect, type CSSProperties } from 'react'
import { Icon, IconButton } from '../components'
import { PlayerDisc, ConfirmDialog } from './Md3TeamsPage'
import TeamPicker, { Crest } from './TeamPicker'
import type { Team, Player } from '../../api/client'
type Props = {
  players: Player[]
  teams: Team[]
  counts: Map<string, number>
  photo: (name: string) => string
  selected: Set<string>
  select: React.Dispatch<React.SetStateAction<Set<string>>>
  busy: boolean
  close: () => void
  init: string
  target: string
  setTarget: (id: string) => void
  frame: () => void
  apply: () => Promise<void>
  remove: () => void
  exportFile: () => void
  importFile: (file?: File) => void
}
export default function BatchDesk({
  players,
  teams,
  counts,
  photo,
  selected,
  select,
  busy,
  close,
  init,
  target,
  setTarget,
  apply, frame,
  remove,
  exportFile,
  importFile,
}: Props) {
  const [query, setQuery] = useState('')
  const [only, showOnly] = useState(false)
  const [review, ask] = useState(false)
  const root = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null),
    file = useRef<HTMLInputElement>(null)
  const anchor = useRef(''),
    drag = useRef<{ on: boolean; last: string } | null>(null)
  const byId = new Map(teams.map((t) => [t.id!, t]))
  const groups = new Map<string, Player[]>([...teams.map((t) => [t.id!, []] as [string, Player[]]), ['', []]])
  const q = query.trim().toLowerCase()
  for (const p of players) {
    const team = byId.get(p.teamId || '')
    if (
      !p.id ||
      (only && !selected.has(p.id)) ||
      (q &&
        ![p.displayName, p.demoName, p.steamId, team?.name, team?.gameName, p.teamRole].some((v) =>
          v?.toLowerCase().includes(q),
        ))
    )
      continue
    groups.get(team?.id || '')!.push(p)
  }
  const visible = [...groups].filter(([, m]) => m.length)
  const ids = visible.flatMap(([, m]) => m.map((p) => p.id!))
  const check = (set: string[]) => set.length > 0 && set.every((id) => selected.has(id))
  const change = (set: string[], on?: boolean) => {
    select((prev) => {
      const next = new Set(prev),
        add = on ?? !set.every((id) => prev.has(id))
      for (const id of set)
        if (add) next.add(id)
        else next.delete(id)
      return next
    })
  }
  const goto = (id: string, behavior: ScrollBehavior = 'smooth') =>
    root.current
      ?.querySelector('[data-squad="' + CSS.escape(id) + '"]')
      ?.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : behavior,
      })
  useEffect(() => {
    goto(init, 'instant')
  }, [])
  useEffect(() => {
    if (!selected.size) showOnly(false)
    const stop = () => {
      drag.current = null
    }
    const key = (e: KeyboardEvent) => {
      if (busy || document.querySelector('dialog[open],.pt-menu')) return
      if (e.key === 'Escape') {
        if (query) setQuery('')
        else if (only) showOnly(false)
        else close()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && e.target !== search.current) {
        e.preventDefault()
        change(ids)
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
    }
  })
  const pick = (id: string, shift: boolean) => {
    const a = ids.indexOf(anchor.current),
      b = ids.indexOf(id)
    if (shift && a >= 0) change(ids.slice(Math.min(a, b), Math.max(a, b) + 1), selected.has(anchor.current))
    else {
      change([id])
      anchor.current = id
    }
  }
  const name = (id: string) => byId.get(id)?.name || tr('未分配')
  return (
    <>
      <aside className="ps-list bd-list" aria-label={tr("批量选择")}>
        <div className="ps-find">
          <label>
            <Icon>search</Icon>
            <input
              ref={search}
              aria-label={tr("搜索选手或队伍")}
              value={query}
              placeholder={tr("选手或队伍")}
              onChange={(e) => {
                setQuery(e.target.value)
                root.current?.scrollTo(0, 0)
              }}
            />
            {query && (
              <IconButton label={tr("清除搜索")} onClick={() => setQuery('')}>
                <Icon>close</Icon>
              </IconButton>
            )}
          </label>
          <IconButton label={tr("退出批量处理")} onClick={close} disabled={busy}>
            <Icon>close</Icon>
          </IconButton>
        </div>
        <button className="bd-all" onClick={() => change(ids)} disabled={busy || !ids.length}>
          <Icon>{check(ids) ? 'deselect' : 'select_all'}</Icon>
          {check(ids) ? tr('取消当前') : tr('全选当前')}
          <b>{ids.length}</b>
        </button>
        <div className="bd-clubs">
          {visible.map(([id, m]) => {
            const keys = m.map((p) => p.id!),
              n = keys.filter((k) => selected.has(k)).length
            return (
              <div key={id} data-full={n === m.length} data-some={n > 0}>
                <button type="button" onClick={() => goto(id)} data-tip={name(id)}>
                  <Crest team={byId.get(id)} />
                  <strong>{name(id)}</strong>
                  <small>
                    {n}/{m.length}
                  </small>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  role="checkbox"
                  aria-checked={n === m.length ? true : n ? 'mixed' : false}
                  aria-label={tr('选择 ') + name(id)}
                  onClick={() => change(keys)}
                >
                  <Icon>{n === m.length ? 'check_circle' : n ? 'do_not_disturb_on' : 'circle'}</Icon>
                </button>
              </div>
            )
          })}
        </div>
      </aside>
      <section className="bd-desk">
        <header>
          <strong>
            {tr("已选")} <b>{selected.size}</b>
          </strong>
          <button
            disabled={!selected.size || busy}
            aria-pressed={only}
            onClick={() => {
              showOnly(!only)
              setQuery('')
              root.current?.scrollTo(0, 0)
            }}
          >
            <Icon>filter_alt</Icon>{tr("只看已选")}
          </button>
          <IconButton
            label={tr("反选当前")}
            disabled={busy || !ids.length}
            onClick={() =>
              select((prev) => {
                const result = new Set(prev)
                for (const k of ids)
                  if (prev.has(k)) result.delete(k)
                  else result.add(k)
                return result
              })
            }
          >
            <Icon>flip</Icon>
          </IconButton>
          <IconButton label={tr("导入档案")} disabled={busy} onClick={() => file.current?.click()}>
            <Icon>upload_file</Icon>
          </IconButton>
          <IconButton label={tr("清空选择")} disabled={busy || !selected.size} onClick={() => select(new Set())}>
            <Icon>remove_done</Icon>
          </IconButton>
        </header>
        <div className="bd-sheets" ref={root}>
          {visible.map(([id, m]) => (
            <section
              key={id}
              data-squad={id}
              style={{ '--club': byId.get(id)?.primaryColor || 'var(--key)' } as CSSProperties}
            >
              <button className="bd-title" onClick={() => change(m.map((p) => p.id!))} disabled={busy}>
                <Crest team={byId.get(id)} />
                <strong>{name(id)}</strong>
                <Icon>{check(m.map((p) => p.id!)) ? 'check_circle' : 'add_circle'}</Icon>
              </button>
              <div className="bd-grid">
                {m.map((p) => {
                  const id = p.id!,
                    on = selected.has(id)
                  return (
                    <button
                      type="button"
                      className="bd-player"
                      key={id}
                      aria-pressed={on}
                      disabled={busy}
                      data-tip={(p.displayName || p.steamId) + ' · ' + p.steamId}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || e.pointerType !== 'mouse') return
                        e.preventDefault()
                        pick(id, e.shiftKey)
                        drag.current = e.shiftKey || only ? null : { on: !on, last: id }
                      }}
                      onPointerEnter={(e) => {
                        const d = drag.current
                        if (d && e.buttons === 1 && d.last !== id) {
                          const a = m.findIndex((v) => v.id === d.last),
                            b = m.findIndex((v) => v.id === id)
                          const buttons = e.currentTarget.parentElement!.children
                          const sameLine =
                            a >= 0 && (buttons[a] as HTMLElement).offsetTop === e.currentTarget.offsetTop
                          change(
                            sameLine ? m.slice(Math.min(a, b), Math.max(a, b) + 1).map((v) => v.id!) : [id],
                            d.on,
                          )
                          d.last = id
                        }
                      }}
                      onClick={(e) => {
                        if (!e.detail || (e.nativeEvent as PointerEvent).pointerType !== 'mouse')
                          pick(id, e.shiftKey)
                      }}
                    >
                      <PlayerDisc p={p} photo={photo} />
                      <strong>{p.displayName || p.steamId}</strong>
                      <small>{p.teamRole}</small>
                      <i>
                        <Icon>check</Icon>
                      </i>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
          {!visible.length && <div className="ar-none">{tr("无匹配选手")}</div>}
        </div>
          <input
            type="file"
            ref={file}
            hidden
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              importFile(f)
            }}
          />
        {!!selected.size && <footer className="ac-float">
          <IconButton label={tr("连续构图")} disabled={busy} onClick={frame}>
            <Icon>crop</Icon>
          </IconButton>
          <IconButton label={tr("导出所选")} disabled={busy || !selected.size} onClick={exportFile}>
            <Icon>download</Icon>
          </IconButton>
          <IconButton label={tr("删除所选")} disabled={busy || !selected.size} onClick={remove}>
            <Icon>delete</Icon>
          </IconButton>
          <TeamPicker
            batch
            teams={teams}
            label={tr("分配队伍")}
            counts={counts}
            value={target}
            onChange={setTarget}
            disabled={busy}
          />
          <button type="button" className="bd-apply" disabled={!selected.size || busy} onClick={() => ask(true)}>
            <Icon>drive_file_move</Icon>
            {target ? tr('转入') : tr('移出')}
          </button>
        </footer>}
        <ConfirmDialog
          open={review}
          title={target ? tr('转入 ') + name(target) + '？' : tr('移出当前队伍？')}
          description={
            selected.size +
            tr(' 位选手 · ') +
            players
              .filter((p) => selected.has(p.id!))
              .map((p) => p.displayName || p.steamId)
              .join('、')
          }
          confirmLabel={tr("确认")}
          busy={busy}
          onCancel={() => ask(false)}
          onConfirm={() => {
            ask(false)
            void apply()
          }}
        />
      </section>
    </>
  )
}
