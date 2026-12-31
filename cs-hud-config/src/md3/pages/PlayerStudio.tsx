import { tr } from '../../i18n'
import { Presence } from '../Motion'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Player, Team } from '../../api/client'
import ArchivePicker from './ArchivePicker'
import { ArchiveDialog } from './Md3TeamsPage'
import { Icon, IconButton } from '../components'
import { getSettingsSnapshot } from '../settings/cache'

export const formats = {
  wave: ['波浪', 'waves', 138, 230],
  side: ['经典', 'view_agenda', 138, 230],
  vertical: ['竖版', 'view_sidebar', 362, 98],
  radar: ['雷达', 'radar', 20, 20],
} as const
export type Format = keyof typeof formats
type Layout = Format | 'waveFace' | 'verticalFace' | 'radarFace'
export function layoutOf(p: Player, kind: Format): Layout {
  if (kind === 'radar' && (p.waveAvatar || p.verticalAvatar)) return 'radarFace'
  if (kind === 'wave' && p.waveAvatar) return 'waveFace'
  if (kind === 'vertical' && p.verticalAvatar) return 'verticalFace'
  return kind
}
type Box = [number, number, number, number]
const base: Record<Layout, Box> = {
  waveFace: [0, 0, 98, 94],
  verticalFace: [0, 0, 84, 90],
  side: [-50, 45, 182, 250],
  wave: [-3.9, 58, 147.42, 202.5],
  vertical: [78, -3, 157, 212],
  radar: [-17, 0, 52, 52],
  radarFace: [0, 0, 20, 20],
}
const round = (v: number) => Math.round(v * 100) / 100
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
function crop([x, y, w, h]: Box, [, , width, height]: Box): Box {
  w = clamp(w, width, 440)
  h = clamp(h, height, 660)
  return [clamp(x, width - w, 0), clamp(y, height - h, 0), w, h]
}
export function readBox(p: Player, k: Layout): Box {
  const fallback =
    k === 'wave'
      ? [
          69 + ((p.sideOffX ?? -45) - 40) * 0.81,
          58 + ((p.sideOffY ?? 45) - 45) * 0.81,
          (p.sideIW || 170) * 0.81,
          (p.sideIH || 230) * 0.81,
        ]
      : base[k]
  const box = (['OffX', 'OffY', 'IW', 'IH'] as const).map((suffix, i) => {
    const n = p[`${k}${suffix}`]
    return round(typeof n === 'number' && Number.isFinite(n) && (i < 2 || n > 0) ? n : fallback[i])
  }) as Box
  return k.endsWith('Face') ? crop(box, base[k]) : box
}
function discStyle([x, y, width, height]: Box, avatar: boolean): CSSProperties {
  return {
    left: x * 5 + '%',
    top: y * 5 + '%',
    width: width * 5 + '%',
    height: height * 5 + '%',
    objectFit: avatar ? 'cover' : 'fill',
    objectPosition: 'center',
  }
}
export function radarStyle(p: Player) {
  const layout = layoutOf(p, 'radar')
  return discStyle(readBox(p, layout), layout === 'radarFace')
}
export function patchBox(k: Layout, [x, y, w, h]: Box): Partial<Player> {
  return { [k + 'OffX']: x, [k + 'OffY']: y, [k + 'IW']: w, [k + 'IH']: h }
}
export function initialFormat(): Format {
  const hud = getSettingsSnapshot()?.hud
  return hud?.sideCardLayout === 'vertical' ? 'vertical' : hud?.waveSideCards === false ? 'side' : 'wave'
}
function Preview({
  kind,
  photo,
  name,
  team,
  right,
  avatar = false,
  hp,
  box,
}: {
  kind: Format
  photo: string
  name: string
  team: string
  right: boolean
  avatar?: boolean
  hp: number
  box: Box
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [x, y, width, height] = box
  const v = kind === 'vertical'
  useEffect(() => {
    if (!ready || kind === 'radar') return
    const player = {
      steamId: 'preview',
      name,
      team,
      photo,
      hp,
      armor: 100,
      hasHelmet: true,
      isAlive: hp > 0,
      isRight: right,
      waveAvatar: !v && avatar,
      verticalAvatar: v && avatar,
      faceLayout: !v && avatar ? patchBox('waveFace', box) : undefined,
      playerNumber: 2,
      kills: 12,
      deaths: 6,
      money: 4200,
      roundKills: 1,
      hasDefuser: team === 'CT',
      hasC4: team === 'T',
      showAvatars: true,
      showWeaponIcons: true,
      showGrenadeIcons: true,
      showCash: true,
      weapon: 'weapon_awp',
      weapons: {
        active: { name: 'weapon_awp' },
        primary: { name: 'weapon_awp' },
        slots: ['awp', 'smokegrenade', 'flashbang', 'hegrenade'].map((a, i) => ({
          name: 'weapon_' + a,
          state: i ? 'holstered' : 'active',
        })),
      },
      grenades: ['smokegrenade', 'flashbang', 'hegrenade'].map((type) => ({ type, count: 1 })),
      photoStyle: {
        [right ? 'right' : 'left']: x + 'px',
        top: y + 'px',
        width: width + 'px',
        height: height + 'px',
      },
    }
    frame.current?.contentWindow?.postMessage(
      { type: v ? 'mew-hud-player' : 'mew-profile', wave: kind === 'wave', box, player },
      'http://localhost:3000',
    )
  }, [ready, kind, name, team, photo, hp, right, avatar, x, y, width, height])
  if (kind === 'radar')
    return (
      <div className="ps-radar" data-side={team}>
        <svg viewBox="0 0 16 10" fill="currentColor" stroke="#11182bd9" strokeWidth="1.15">
          <path d="M6.61 1.32Q8 .08 9.39 1.32L15.04 7.1C15.88 8.08 15.13 9.44 13.88 8.96Q8 6.49 2.12 8.96C.87 9.44 .12 8.08 .96 7.1Z" />
        </svg>
        <div>
          {photo ? (
            <img
              alt=""
              src={photo}
              style={discStyle(box, avatar)}
            />
          ) : (
            '2'
          )}
        </div>
      </div>
    )
  return (
    <iframe
      ref={frame}
      tabIndex={-1}
      aria-label={tr(formats[kind][0]) + tr('侧卡预览')}
      data-ready={ready}
      onLoad={() => setReady(true)}
      width={v ? 410 : 276}
      height={v ? 170 : 460}
      src={'http://localhost:3000/' + (v ? 'group3/index.html?scale=2&padding=12' : 'mew-profile.html')}
    />
  )
}

type Props = {
  archive?: {players:Player[]; teams:Team[]}
  startSide?: string
  player: Player
  photo: string
  kind: Format
  setKind: (v: Format) => void
  change: (patch: Partial<Player>) => void
  quick?: ReactNode
  sync: ReactNode
}
export default function PlayerStudio({ player, photo, kind, setKind, change, sync, quick, startSide='CT', archive }: Props) {
  const [reading, setReading]=useState(false)
  const [team, setTeam] = useState(startSide)
  const [right, setRight] = useState(startSide==='T')
  const [hp, setHP] = useState(76)
  const [guide, setGuide] = useState(false)
  const [locked, setLocked] = useState(true)
  const [plain, setPlain] = useState(false)
  const [scale, setScale] = useState(1)
  const layout = layoutOf(player, kind)
  const avatar = layout !== kind
  const [, , minW, minH] = base[layout]
  type History = { back: Box[]; forward: Box[] }
  const [histories, setHistories] = useState<Partial<Record<Layout, History>>>({})
  const history = histories[layout] ?? { back: [], forward: [] }
  const setHistory = (value: History | ((h: History) => History)) =>
    setHistories((h) => ({
      ...h,
      [layout]: typeof value === 'function' ? value(h[layout] ?? { back: [], forward: [] }) : value,
    }))
  const [edit, setEdit] = useState<{ axis: number; text: string } | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const down = useRef<{ id: number; x: number; y: number; box: Box } | null>(null)
  const box = readBox(player, layout)
  const raster = kind === 'radar',
    vertical = kind === 'vertical'
  const min = avatar ? minW : raster ? 12 : 40,
    max = raster ? 160 : vertical && !avatar ? 350 : 440
  const [, , cw, ch] = formats[kind]
  useEffect(() => setHistories({}), [player.id, photo])
  useEffect(() => {
    sliding.current = null
    down.current = null
    setEdit(null)
    const el = area.current!
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.width > 0 && r.height > 0)
        setScale(
          Math.min(
            (r.width - 42) / cw,
            (r.height - (raster ? Math.min(136, r.height * 0.48) : r.height < 260 ? 52 : 85)) / ch,
            raster ? 10 : vertical ? 1.55 : 2.2,
          ),
        )
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [layout, player.id, photo])
  const constrain = (b: Box) => (avatar ? crop(b, base[layout]) : b).map(round) as Box
  const write = (b: Box) => change(patchBox(layout, constrain(b)))
  const record = (old: Box) => setHistory((prev) => ({ back: [...prev.back.slice(-49), old], forward: [] }))
  const commit = (b: Box) => {
    if (constrain(b).some((v, i) => v !== box[i])) {
      record(box)
      write(b)
    }
  }
  const step = (undo: boolean) => {
    const { back, forward } = history
    const from = undo ? back : forward
    if (!from.length) return
    write(from[from.length - 1])
    setHistory(
      undo
        ? { back: back.slice(0, -1), forward: [...forward, box] }
        : { back: [...back, box], forward: forward.slice(0, -1) },
    )
  }
  const resize = (b: Box, value: number, axis = 2, uniform = true): Box => {
    const low = avatar ? (axis === 2 ? minW : minH) : min
    const other = axis === 2 ? 3 : 2
    const minSize = uniform && avatar ? Math.max(low, b[axis] * base[layout][other] / b[other]) : low
    const cap = axis === 2 ? max : max * 1.5
    const maxSize = avatar && uniform ? Math.min(cap, b[axis] * (axis === 2 ? max * 1.5 : max) / b[other]) : cap
    const size = clamp(value, minSize, maxSize),
      ratio = size / b[axis]
    const w = axis === 2 ? size : uniform ? b[2] * ratio : b[2],
      h = axis === 3 ? size : uniform ? b[3] * ratio : b[3]
    return [b[0] + (b[2] - w) / 2, b[1] + (b[3] - h) * (raster || avatar ? 0.5 : 0.21), w, h]
  }
  const latest = useRef({ box, commit, resize })
  latest.current = { box, commit, resize }
  useEffect(() => {
    const el = area.current!
    const zoom = (e: WheelEvent) => {
      if (e.ctrlKey || !(e.target as Element).closest('.ps-scenery')) return
      e.preventDefault()
      const { box: b, commit: apply, resize: fit } = latest.current
      apply(fit(b, b[2] * Math.exp(-clamp(e.deltaY, -120, 120) * 0.001)))
    }
    el.addEventListener('wheel', zoom, { passive: false })
    return () => el.removeEventListener('wheel', zoom)
  }, [])
  const sliding = useRef<Box | null>(null)
  const finishSize = () => {
    if (sliding.current && sliding.current.some((v, i) => v !== latest.current.box[i])) record(sliding.current)
    sliding.current = null
  }
  useEffect(() => {
    window.addEventListener('pointerup', finishSize)
    return () => window.removeEventListener('pointerup', finishSize)
  }, [layout])
  const flip = vertical && !avatar && right ? -1 : 1
  const finishMove = () => {
    const start = down.current
    if (start && start.box.some((v, i) => v !== box[i])) record(start.box)
    down.current = null
  }
  return (
    <section className="ps-studio">
      <div className="ps-tabs" role="group" aria-label={tr("预览样式")}>
        {(Object.keys(formats) as Format[]).map((k) => (
          <button type="button" aria-pressed={kind === k} key={k} onClick={() => setKind(k)}>
            <Icon>{formats[k][1]}</Icon>
            {tr(formats[k][0])}
          </button>
        ))}
        {quick}
      </div>
      <div className={'ps-stage' + (plain ? ' plain' : '')} ref={area}>
        <div
          className="ps-scenery"
          tabIndex={0}
          role="group"
          aria-label={tr("拖动调整位置，滚轮缩放，方向键微调")}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, box }
          }}
          onPointerMove={(e) => {
            const d = down.current
            if (d && d.id === e.pointerId)
              write([
                d.box[0] + (flip * (e.clientX - d.x)) / scale,
                d.box[1] + (e.clientY - d.y) / scale,
                d.box[2],
                d.box[3],
              ])
          }}
          onLostPointerCapture={finishMove}
          onKeyDown={(e) => {
            if (e.ctrlKey && e.key === 'z') {
              e.preventDefault()
              step(!e.shiftKey)
              return
            }
            const delta = (
              { ArrowLeft: [-flip, 0], ArrowRight: [flip, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<
                string,
                number[]
              >
            )[e.key]
            if (delta) {
              e.preventDefault()
              const n = e.shiftKey ? 5 : raster ? 0.1 : 1
              commit([box[0] + delta[0] * n, box[1] + delta[1] * n, box[2], box[3]])
            }
          }}
        >
          <div
            className={'ps-frame ' + kind}
            style={{ width: cw, height: ch, transform: 'translate(-50%,-50%) scale(' + scale + ')' }}
          >
            <Preview
              key={kind}
              {...{ kind, photo, team, hp, right, box, avatar }}
              name={player.displayName || player.demoName || 'PLAYER'}
            />
            <Presence>{guide && <div className="ps-guides" />}</Presence>
          </div>
        </div>
        <div className="ps-over">
          <div className="ps-sides">
            {['CT', 'T'].map((s) => (
              <button type="button" key={s} aria-pressed={s === team} onClick={() => setTeam(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="ps-sides">
            {(kind === 'wave' || vertical) && (
              <button
                className="ps-mode"
                type="button"
                aria-pressed={avatar}
                aria-label={tr("头像模式")}
                data-tip={avatar ? tr('切换为定妆照') : tr('切换为头像')}
                onClick={() => change(vertical ? { verticalAvatar: !avatar } : { waveAvatar: !avatar })}
              >
                <Icon>{avatar ? 'account_box' : 'person'}</Icon>
                <span>{avatar ? tr('头像') : tr('定妆照')}</span>
              </button>
            )}
            {(vertical || layout === 'waveFace') && (
              <IconButton type="button" label={tr("切换左右位置")} aria-pressed={right} onClick={() => setRight(!right)}>
                <Icon>swap_horiz</Icon>
              </IconButton>
            )}
            <IconButton type="button" label={tr("构图辅助线")} aria-pressed={guide} onClick={() => setGuide(!guide)}>
              <Icon>grid_3x3</Icon>
            </IconButton>
            <IconButton type="button" label={tr("切换背景")} aria-pressed={plain} onClick={() => setPlain(!plain)}>
              <Icon>{plain ? 'landscape' : 'contrast'}</Icon>
            </IconButton>
          </div>
        </div>
        {!raster && (
          <label className="ps-life" data-side={team}>
            <Icon>favorite</Icon>
            <input
              type="range"
              aria-label={tr("预览血量")}
              style={{ '--pct': hp + '%' } as CSSProperties}
              min="0"
              max="100"
              value={hp}
              onChange={(e) => setHP(+e.target.value)}
            />
            <output>{hp}</output>
          </label>
        )}
      </div>
      <div className="ps-tools">
        <div className="ps-bar">
          <strong>{tr("构图")}</strong>
          <IconButton type="button" label={tr("撤销构图")} disabled={!history.back.length} onClick={() => step(true)}>
            <Icon>undo</Icon>
          </IconButton>
          <IconButton
            type="button"
            label={tr("重做构图")}
            disabled={!history.forward.length}
            onClick={() => step(false)}
          >
            <Icon>redo</Icon>
          </IconButton>
          <IconButton type="button" label={tr("恢复默认构图")} onClick={() => commit(base[layout])}>
            <Icon>restart_alt</Icon>
          </IconButton>
          {archive&&<button type="button" className="ps-sync ps-read" aria-label={tr("读取定位")} data-tip={tr("读取已有档案在当前版式的定位")} onClick={()=>setReading(true)}>
            <Icon>file_open</Icon><span>{tr("读取定位")}</span>
          </button>}
          {sync}
        </div>
        <div className="ps-size">
          <IconButton type="button" label={tr("缩小")} disabled={avatar && box[2] <= min} onClick={() => commit(resize(box, box[2] / 1.08))}>
            <Icon>remove</Icon>
          </IconButton>
          <input
            type="range"
            aria-label={tr("照片尺寸")}
            min={min}
            max={max}
            step=".1"
            value={box[2]}
            style={{ '--pct': clamp(((box[2] - min) * 100) / (max - min), 0, 100) + '%' } as CSSProperties}
            onPointerDown={() => (sliding.current = box)}
            onLostPointerCapture={finishSize}
            onBlur={finishSize}
            onChange={(e) => (sliding.current ? write : commit)(resize(sliding.current || box, +e.target.value))}
          />
          <IconButton type="button" label={tr("放大")} onClick={() => commit(resize(box, box[2] * 1.08))}>
            <Icon>add</Icon>
          </IconButton>
        </div>
        <div className="ps-values">
          {['X', 'Y', tr('宽'), tr('高')].map((text, i) => (
            <label key={text}>
              <span>{text}</span>
              <input
                type="number"
                step="any"
                aria-label={tr('构图') + text}
                value={edit?.axis === i ? edit.text : box[i]}
                onFocus={(e) => {
                  setEdit({ axis: i, text: e.target.value })
                  e.currentTarget.select()
                }}
                onChange={(e) => setEdit({ axis: i, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  }
                  if (e.key === 'Escape') {
                    setEdit(null)
                    e.preventDefault()
                  }
                }}
                onBlur={() => {
                  if (edit?.axis === i && edit.text.trim() && Number.isFinite(+edit.text)) {
                    const n = +edit.text
                    if (i >= 2) commit(resize(box, n, i, locked))
                    else {
                      const next: Box = [...box]
                      next[i] = n
                      commit(next)
                    }
                  }
                  setEdit(null)
                }}
              />
            </label>
          ))}
          <IconButton
            type="button"
            label={locked ? tr('解除宽高比锁定') : tr('锁定宽高比')}
            aria-pressed={locked}
            onClick={() => setLocked(!locked)}
          >
            <Icon>{locked ? 'link' : 'link_off'}</Icon>
          </IconButton>
        </div>
      </div>
      <Presence>{reading&&archive&&<ArchiveDialog title={tr('读取定位 · ')+tr(formats[kind][0])+(avatar?tr('头像'):'')} onClose={()=>setReading(false)}>
        <ArchivePicker framing players={archive.players} teams={archive.teams}
          seats={[{name:'',steam:'',side:team,team:player.teamId,target:''}]} index={0}
          choose={id=>{
            const source=archive.players.find(p=>p.id===id)
            if(source)commit(readBox(source,layout))
          }} back={()=>setReading(false)}/>
      </ArchiveDialog>}</Presence>
    </section>
  )
}
