import { tr } from '../../i18n'
import { ColorWell } from '../DesktopControls'
import { pointerSort, commitSort, moveVisible } from '../pointerSort'
import { useRef, useState } from 'react'
import { api, type Team } from '../../api/client'
import { exportSelectedRecords, readImportedRecords } from '../batch'
import { Icon, IconButton } from '../components'
import { ArchiveDialog } from './Md3TeamsPage'
import { Crest } from './TeamPicker'

type Props = {
  teams: Team[]
  counts: Map<string, number>
  onClose: () => void
  onUpdate: () => void
  onOpen: (t: Team) => void
}
export default function TeamLibrary({ teams, counts, onClose, onUpdate, onOpen }: Props) {
  const [text, search] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [color, pick] = useState('#7c8df5')
  const [ask, setAsk] = useState<'delete' | 'color' | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<Team[] | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const visible = (preview || teams).filter((t) =>
    (t.name + ' ' + (t.gameName || '')).toLowerCase().includes(text.trim().toLowerCase()),
  )
  const ids = visible.map((t) => t.id!)
  const all = ids.length > 0 && ids.every((id) => selected.includes(id))
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await job()
      onUpdate()
      setSelected([])
      setAsk('')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('操作失败'))
    } finally {
      setBusy(false)
    }
  }
  const reorder = (from: string, to: string) => {
    if (!from || !to || from === to || busy) return
    const next = moveVisible(teams, visible, from, to)
    setPreview(next)
    setBusy(true)
    setError('')
    api
      .reorderTeams(next.map((t) => t.id!))
      .then(onUpdate)
      .catch(() => setError(tr('排序失败')))
      .finally(() => {
        setPreview(null)
        setBusy(false)
      })
  }
  return (
    <ArchiveDialog title={tr("管理队伍")} busy={busy} onClose={onClose}>
      <label className="ar-search">
        <Icon>search</Icon>
        <input value={text} placeholder={tr("搜索队伍")} onChange={(e) => search(e.target.value)} disabled={!!ask} />
      </label>
      <div ref={list} className="ar-picker-list ar-library">
        {(ask ? teams.filter((t) => selected.includes(t.id!)) : visible).map((t) => (
          <div key={t.id} data-sort-id={ask ? undefined : t.id}>
            <button
              type="button"
              disabled={busy || !!ask}
              data-tip={t.name}
              aria-pressed={selected.includes(t.id!)}
              onClick={() =>
                setSelected((prev) => (prev.includes(t.id!) ? prev.filter((id) => id !== t.id) : [...prev, t.id!]))
              }
            >
              <Icon>{selected.includes(t.id!) ? 'check_box' : 'check_box_outline_blank'}</Icon>
              <Crest team={t} />
              <strong>{t.name}</strong>
              <span>{counts.get(t.id!) || 0}</span>
              <i style={{ background: t.primaryColor }} />
            </button>
            {!ask && (
              <>
                <IconButton label={tr('打开 ') + t.name} disabled={busy} onClick={() => onOpen(t)}>
                  <Icon>arrow_forward</Icon>
                </IconButton>
                <IconButton
                  label={tr("拖动排序，方向键移动")}
                  disabled={busy}
                  onPointerDown={(e) => pointerSort(e, list.current, reorder)}
                  onKeyDown={(e) => {
                    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
                      e.preventDefault()
                      commitSort(list.current!, () =>
                        reorder(t.id!, ids[ids.indexOf(t.id!) + (e.key === 'ArrowUp' ? -1 : 1)]),
                      )
                    }
                  }}
                >
                  <Icon>drag_indicator</Icon>
                </IconButton>
              </>
            )}
          </div>
        ))}
        {!visible.length && <div className="ar-none">{tr("无匹配队伍")}</div>}
      </div>
      {error && <span role="alert">{error}</span>}
      {ask ? (
        <footer>
          <button disabled={busy} onClick={() => setAsk('')}>
            {tr("取消")}
          </button>
          {ask === 'color' ? (
            <>
              <ColorWell compact label={tr("批量代表色")} value={color} onChange={pick} />
              <button
                disabled={busy}
                className="ar-primary"
                onClick={() => void run(() => api.batchUpdateTeams(selected, { primaryColor: color }))}
              >
                {tr("应用至")} {selected.length} {tr("队")}
              </button>
            </>
          ) : (
            <>
              <span>{tr("删除队标，保留选手")}</span>
              <button
                disabled={busy}
                className="ar-danger"
                onClick={() =>
                  void run(async () => {
                    await api.batchDeleteTeams(selected)
                    await api.getPlayers()
                  })
                }
              >
                {tr("删除")} {selected.length} {tr("队")}
              </button>
            </>
          )}
        </footer>
      ) : (
        <footer>
          <button
            disabled={busy}
            onClick={() =>
              setSelected(all ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])])
            }
          >
            <Icon>select_all</Icon>
            {all ? tr('取消全选') : tr('全选')} · {selected.length}
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void run(async () => api.importTeams(await readImportedRecords<Team>(f, 'teams')))
            }}
          />
          <IconButton label={tr("导入队伍")} disabled={busy} onClick={() => file.current?.click()}>
            <Icon>upload_file</Icon>
          </IconButton>
          <IconButton
            label={tr("导出队伍")}
            disabled={!selected.length || busy}
            onClick={() =>
              exportSelectedRecords(
                'mew-hud-teams.json',
                teams.filter((t) => selected.includes(t.id!)),
              )
            }
          >
            <Icon>download</Icon>
          </IconButton>
          <IconButton label={tr("批量代表色")} disabled={!selected.length || busy} onClick={() => setAsk('color')}>
            <Icon>palette</Icon>
          </IconButton>
          <IconButton label={tr("删除所选队伍")} disabled={!selected.length || busy} onClick={() => setAsk('delete')}>
            <Icon>delete</Icon>
          </IconButton>
        </footer>
      )}
    </ArchiveDialog>
  )
}
