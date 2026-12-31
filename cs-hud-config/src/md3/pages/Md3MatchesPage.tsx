import { tr } from '../../i18n'
import { locked, useAirLock, useDeskHistory } from '../waveDesk'
import { createMaps, mapKey, seriesFromVeto, validateVeto, vetoFromSeries, type VetoStep } from './matchVeto'
import { Presence, rearrange, reduceMotion } from '../Motion'
import ArchivePicker from './ArchivePicker'
import {reviewSeats,reviewedEdits,matchSeats,liveSeats,inferSides} from '../lineup'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { api, type Match, type MatchMap, type Team, type Player, type LivePlayer } from '../../api/client'
import { Icon, IconButton, PageNotice } from '../components'
import { ArchiveDialog, ConfirmDialog, PlayerDisc } from './Md3TeamsPage'
import { extractTeamLogoColors } from '../../theme/teamLogoColor'
import { pointerSort, reordered } from '../pointerSort'
import { mapScenes } from '../mapScenes'
type Format = 'BO1' | 'BO3' | 'BO5'
type StoredMatch = Match & { id: string }
type Draft = Omit<Match, 'id'> & { id?: string; maps: MatchMap[] }


const MAP_OPTIONS = [
  'de_ancient',
  'de_anubis',
  'de_dust2',
  'de_inferno',
  'de_mirage',
  'de_nuke',
  'de_overpass',
  'de_train',
  'de_vertigo',
  'de_cache',
]
function mapCount(format: Format) {
  return Number(format.replace('BO', '')) || 1
}
function emptyDraft(): Draft {
  return {
    teamA: '',
    teamB: '',
    format: 'BO3',
    startTime: '',
    eventName: '',
    eventStage: '',
    eventDay: '',
    eventIcon: '',
    eventAds: [],
    currentMapIndex: 0,
    maps: createMaps('BO3'),
    veto: [],
  }
}
function draftFromMatch(match: StoredMatch): Draft {
  const format = (match.format === 'BO1' || match.format === 'BO5' ? match.format : 'BO3') as Format
  return {
    id: match.id,
    teamA: match.teamA || '',
    teamB: match.teamB || '',
    format,
    startTime: match.startTime || '',
    eventName: match.eventName || '',
    eventStage: match.eventStage || '',
    eventDay: match.eventDay || '',
    eventIcon: match.eventIcon || '',
    eventAds: Array.isArray(match.eventAds) ? match.eventAds : match.eventAd ? [match.eventAd] : [],
    currentMapIndex: Math.max(0, Math.min(mapCount(format) - 1, Number(match.currentMapIndex) || 0)),
    maps: createMaps(format, match.maps),
    veto: match.veto || [],
  }
}
function seriesScore(match: Match) {
  return (match.maps || []).reduce(
    (score, map, index) => {
      if (index >= Number(match.currentMapIndex || 0)) return score
      if (map.scoreA > map.scoreB) score.a += 1
      if (map.scoreB > map.scoreA) score.b += 1
      return score
    },
    { a: 0, b: 0 },
  )
}
function playerLabel(player: Player) {
  return player.displayName || player.demoName || player.steamId || tr('未命名选手')
}
type Side = 'teamA' | 'teamB'
type Panel = Side | 'event' | 'quick' | 'veto' | 'copy' | number | null
const src = (file: string | undefined, path: string) =>
  !file
    ? ''
    : /^(https?:|data:|\/)/i.test(file)
      ? file
      : 'http://localhost:3000/' + path + '/' + encodeURIComponent(file)
const logo = (team?: Team) => src(team?.logo, 'team-logos')
const photo = (name: string) => src(name, 'player-photos')
const label = (v: string) => {
  const k = mapKey(v)
  return k === 'dust2' ? 'Dust II' : k ? k[0].toUpperCase() + k.slice(1) : tr('选择地图')
}
const switchSide = (v: MatchMap['pickedBy']): MatchMap['pickedBy'] =>
  v === 'teamA' ? 'teamB' : v === 'teamB' ? 'teamA' : v
const artStyle = (name: string) => {
  const [light, deep] = mapScenes[mapKey(name)] || ['#c4cbdc', '#344053']
  return { '--light': light, '--shadow': deep } as CSSProperties
}
function Scene({ name }: { name: string }) {
  const svg = mapScenes[mapKey(name)]?.[2]
  return (
    <span className="mx-scene" style={artStyle(name)}>
      {svg ? (
        <img draggable={false} alt="" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)} />
      ) : (
        <Icon>{name ? 'map' : 'add'}</Icon>
      )}
    </span>
  )
}
function Badge({ team }: { team?: Team }) {
  return (
    <span className="mx-badge">
      {logo(team) ? <img decoding="async" draggable={false} src={logo(team)} alt="" /> : <Icon>{team ? 'shield' : 'add'}</Icon>}
    </span>
  )
}
const readImage = (file: File) =>
  new Promise<string>((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) return reject(Error(tr('不支持的图片格式')))
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error(tr('图片读取失败')))
    reader.readAsDataURL(file)
  })
function Brand({ draft, apply, close }: { draft: Draft; apply: (d: Draft) => void; close: () => void }) {
  const [model, set] = useState(draft)
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const [colors, palette] = useState<string[]>([])
  const icon = src(model.eventIcon, 'event-icons')
  const ads = model.eventAds || []
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    palette([])
    if (icon)
      extractTeamLogoColors(icon, 4)
        .then((c) => {
          if (live) palette(c)
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [icon])
  const load = async (files: File[], isIcon: boolean) => {
    if (!files.length || busy) return
    working(true)
    fail('')
    try {
      if (!isIcon && files.some((f) => f.type === 'image/svg+xml')) throw Error(tr('广告支持 PNG、JPEG 和 WebP'))
      const data = await Promise.all(files.map(readImage))
      set((p) => (isIcon ? { ...p, eventIcon: data[0] } : { ...p, eventAds: [...(p.eventAds || []), ...data] }))
    } catch (e) {
      fail(e instanceof Error ? e.message : tr('图片读取失败'))
    } finally {
      working(false)
    }
  }
  return (
    <ArchiveDialog title={tr("赛事信息")} busy={busy} onClose={close}>
      <div className="mx-brand">
        <div className="mx-identity" style={{ '--brand': colors[0] || '#66769c' } as CSSProperties}>
          <label
            data-tip={tr("更换赛事图标")}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void load([...e.dataTransfer.files].slice(0, 1), true)
            }}
          >
            {icon ? <img src={icon} alt={tr("赛事图标")} /> : <Icon>add_photo_alternate</Icon>}
            <input
              type="file" title=""
              aria-label={tr("赛事图标")}
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                void load(Array.from(e.target.files || []), true)
                e.target.value = ''
              }}
            />
          </label>
          <div>
            <strong>{model.eventName || tr('赛事名称')}</strong>
            <span>{[model.eventStage, model.eventDay].filter(Boolean).join(' · ')}</span>
            <div>
              {colors.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </div>
          </div>
          {icon && (
            <IconButton label={tr("移除图标")} onClick={() => set({ ...model, eventIcon: '' })}>
              <Icon>close</Icon>
            </IconButton>
          )}
        </div>
        <div className="mx-fields">
          {(['eventName', 'eventStage', 'eventDay'] as const).map((k, i) => (
            <label key={k}>
              {[tr('赛事名称'), tr('阶段'), tr('赛事日')][i]}
              <input
                aria-label={[tr('赛事名称'), tr('阶段'), tr('赛事日')][i]}
                value={model[k] || ''}
                onChange={(e) => set({ ...model, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="mx-adtitle">
          <strong>{tr("轮播广告 ·")} {ads.length}</strong>
          {ads.length > 0 && <button onClick={() => set({ ...model, eventAds: [] })}>{tr("清空")}</button>}
        </div>
        <div
          className="mx-ads"
          ref={strip}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void load([...e.dataTransfer.files], false)
          }}
        >
          {ads.map((ad, i) => (
            <div
              key={i}
              data-sort-id={String(i)}
              onPointerDown={(e) =>
                pointerSort(e, strip.current, (a, b) => set({ ...model, eventAds: reordered(ads, +a, +b) }), true)
              }
            >
              <img src={src(ad, 'event-ads')} draggable={false} alt={tr('广告 ') + (i + 1)} />
              <button
                aria-label={tr('移除广告 ') + (i + 1)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => set({ ...model, eventAds: ads.filter((_, j) => i !== j) })}
              >
                <Icon>close</Icon>
              </button>
            </div>
          ))}
          <label data-tip={tr("添加广告")}>
            <Icon>add</Icon>
            <input
              type="file" title=""
              aria-label={tr("添加广告")}
              multiple
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                void load(Array.from(e.target.files || []), false)
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
      {error && <span role="alert">{error}</span>}
      <footer>
        <button disabled={busy} onClick={close}>
          {tr("取消")}
        </button>
        <button className="ar-primary" disabled={busy} onClick={() => apply(model)}>
          <Icon>check</Icon>{tr("完成")}
        </button>
      </footer>
    </ArchiveDialog>
  )
}
function BindPlayers({ players, teams, draft, close, done }: { players: Player[]; teams: Team[]; draft: Draft; close: () => void; done: () => void }) {
  const [live, setLive] = useState<LivePlayer[]>([])
  const [matchId, setMatchId] = useState('')
  const [links, assign] = useState<Record<string, string>>({})
  const [session, setSession] = useState<Player[]>([])
  const [field, open] = useState('')
  const [error, fail] = useState('')
  const [loading, wait] = useState(true)
  const [busy, working] = useState(false)
  const refresh = async () => {
    wait(true)
    fail('')
    try {
      const state = await api.overviewSnapshot()
      setMatchId(state.activeMatch?.id||'')
      const rows = liveSeats(state.players || [])
      setLive(rows.map(r=>({steamid:r.steam, name:r.name, team:r.side})))
      const local=await api.sessionPlayers(state.activeMatch?.id||'')
      const temp=Array.isArray(local)?local:[]
      setSession(temp)
      assign(Object.fromEntries(reviewSeats(matchSeats(rows,players),temp).map(r=>[r.steam,r.target])))
    } catch {
      fail(tr('无法读取当前对局'))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  const commit = async () => {
    if (loading || busy || !changes.length) return
    working(true)
    fail('')
    try {
      await api.linkRoster(matchId,true,changes)
      done()
    } catch (error) {
      fail(error instanceof Error ? error.message : tr('保存失败'))
    } finally {
      working(false)
    }
  }
  const suggested = matchSeats(liveSeats(live),players)
  const sideA = inferSides(suggested,players,draft.teamA,draft.teamB)
  const seats = suggested.map(r=>({...r, target:links[r.steam]||'', team:r.side===sideA?draft.teamA:draft.teamB}))
  const selected = seats.findIndex(s=>s.steam===field)
  const changes = reviewedEdits(seats,players,session)
  return (
    <ArchiveDialog title={field ? tr('选择档案') : tr('匹配对局玩家')} busy={busy} onClose={close}>
      {selected>=0 ? (
        <ArchivePicker players={players} teams={teams} seats={seats.map(r=>({...r,target:session.find(p=>p.id===r.target)?.sessionBaseId||r.target}))} index={selected}
          back={()=>open('')}
          choose={id=>{assign({...links,[field]:id});fail('')}}/>
      ) : (
        <>
          <div className="ar-picker-list mx-bind">
            {live.map((row) => {
              const p = [...players,...session].find((p) => p.id === links[row.steamid!])
              return (
                <button key={row.steamid} disabled={busy||loading} data-tip={p?tr('更换匹配档案'):tr('选择档案')} onClick={() => open(row.steamid!)}>
                  <strong>
                    {row.name}
                    <small>
                      {row.team} · {row.steamid}
                    </small>
                  </strong>
                  <Icon>{p?'swap_horiz':'arrow_forward'}</Icon>
                  {p ? <PlayerDisc p={p} photo={photo} /> : <Icon>person_search</Icon>}
                  <b>{p ? playerLabel(p) : tr('选择档案')}</b>
                </button>
              )
            })}
            {!live.length && <div className="ar-none">{loading ? tr('正在读取对局') : tr('等待选手进入对局')}</div>}
          </div>
          {error && <span role="alert">{error}</span>}
          <footer>
            <button disabled={loading || busy} onClick={() => void refresh()}>
              <Icon>refresh</Icon>{tr("刷新")}
            </button>
            <button
              className="ar-primary"
              onClick={() => void commit()}
              disabled={!changes.length || busy || loading}
            >
              {tr("更新 SteamID ·")} {changes.length}
            </button>
          </footer>
        </>
      )}
    </ArchiveDialog>
  )
}

const stepText = {get ban(){return tr('禁用')}, get pick(){return tr('选择')}, get decider(){return tr('决胜')}}
function VetoEditor({draft, teams, close, apply}: {
  draft: Draft; teams:Team[]; close:()=>void; apply:(d:Draft)=>void
}) {
  const [steps, record] = useState<VetoStep[]>(draft.veto || [])
  const [side, choose] = useState<Side>('teamA')
  const [action, select] = useState<VetoStep['action']>('ban')
  const [edit, focus] = useState(-1)
  const [custom, type] = useState('')
  const [past, stack] = useState<VetoStep[][]>([])
  const row = useRef<HTMLDivElement>(null)
  const squad = (side:Side) => teams.find(t=>t.id === draft[side])
  const shown = [...new Set([...MAP_OPTIONS, ...draft.maps.map(m=>m.mapName), ...steps.map(s=>s.mapName)].filter(Boolean))]
  const remaining = draft.maps.length - steps.filter(s=>s.action !== 'ban').length
  const problem = validateVeto(steps, draft.maps.length)
  const projected = seriesFromVeto(steps, draft.maps, draft.currentMapIndex || 0)
  const replaced = draft.maps.filter(m=>(m.scoreA || m.scoreB) && !projected?.maps.some(s=>mapKey(m.mapName)===mapKey(s.mapName)))
  const typed = mapKey(custom)
  const choices = shown.filter(m=>mapKey(m).includes(typed))
  if (typed && !choices.some(m=>mapKey(m)===typed)) choices.push(custom.trim().slice(0,64))
  const highlight = (i:number) => {
    focus(i)
    const step = steps[i]
    if (!step) return
    if (step.team) choose(step.team)
    select(step.action)
    type('')
  }
  const change = (next:VetoStep[]) => {
    stack([...past.slice(-39),steps])
    record(next)
    focus(-1)
    type('')
  }
  function add(mapName:string) {
    const step:VetoStep = {mapName,action,team:action==='decider'?'':side}
    if (edit>=0) {
      change(steps.map((s,i)=>i===edit?step:s))
      return
    }
    const next=[...steps,step]
    change(next)
    choose(side==='teamA'?'teamB':'teamA')
    const n=next.filter(s=>s.action!=='ban').length
    if (n>=draft.maps.length) select('ban')
    else if (n===draft.maps.length-1 && next.length>=6) select('decider')
    else if (n===draft.maps.length-1) select('ban')
    else if (next.length>=2) select('pick')
    requestAnimationFrame(()=>row.current?.scrollTo(0,row.current.scrollHeight))
  }
  const move = (i:number, to:number) => {
    if (i<0 || to<0 || to>=steps.length) return
    change(reordered(steps, i, to))
  }
  const taken = (v:string)=>steps.some((s,i)=>i!==edit&&mapKey(s.mapName)===mapKey(v))
  const limit = edit<0&&(steps.length===32||steps.some(s=>s.action==='decider')||(!remaining&&action!=='ban'))
  const summary = problem || (projected
    ? replaced.length ? tr('将移除比分 · ')+replaced.map(m=>label(m.mapName)).join('、') : tr('保留同名地图比分')
    : tr('已选 ')+(draft.maps.length-remaining)+' / '+draft.maps.length)
  return <ArchiveDialog title={tr('地图 BP · ')+draft.format} onClose={close}>
    <div className="mx-veto">
      <section>
        <div className="mx-veto-tools">
          <button data-tip={tr("撤销上一步")} aria-label={tr("撤销上一步")} disabled={!past.length} onClick={()=>{
            record(past[past.length-1]);stack(past.slice(0,-1));focus(-1)
          }}><Icon>undo</Icon></button>
          <button disabled={!vetoFromSeries(draft.maps).length} onClick={()=>change(vetoFromSeries(draft.maps))} data-tip={tr("用赛程中的选图重建记录")}>{tr("读取赛程")}</button>
          <button data-tip={tr("清空记录")} aria-label={tr("清空记录")} disabled={!steps.length} onClick={()=>change([])}><Icon>delete_sweep</Icon></button>
        </div>
        <div className="mx-veto-list" ref={row}>
          {!steps.length&&<div className="mx-veto-empty"><Icon>format_list_numbered</Icon>{tr("点选右侧地图记录禁选")}</div>}
          {steps.map((s,i)=><div key={mapKey(s.mapName)} data-sort-id={s.mapName} data-kind={s.action} data-edit={edit===i}>
            <button onClick={()=>highlight(edit===i?-1:i)} data-tip={tr("选择后可更改地图、队伍或动作")}
              aria-label={tr('编辑第 {0} 步 {1}',i+1,label(s.mapName))} onPointerDown={e=>{
                if (row.current) pointerSort(e,row.current,(a,b)=>move(steps.findIndex(x=>x.mapName===a),steps.findIndex(x=>x.mapName===b)),false)
              }} onKeyDown={e=>{
                if(e.altKey&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();move(i,i+(e.key==='ArrowDown'?1:-1))}
              }}>
              <small>{i+1}</small>
              {s.team?<Badge team={squad(s.team)}/>:<Icon>balance</Icon>}
              <em>{stepText[s.action]}</em>
              <strong>{label(s.mapName)}</strong>
            </button>
            <button aria-label={tr('删除第 {0} 步',i+1)} onClick={()=>change(steps.filter((_,j)=>i!==j))}><Icon>close</Icon></button>
          </div>)}
        </div>
      </section>
      <section>
        <div className="mx-veto-row">
          {(['teamA','teamB'] as const).map(k=><button key={k} aria-pressed={action!=='decider'&&side===k}
            onClick={()=>{choose(k);if(action==='decider')select('pick')}}>
            <Badge team={squad(k)}/><strong>{squad(k)?.name || (k==='teamA'?tr('左队'):tr('右队'))}</strong>
          </button>)}
        </div>
        <div className="mx-veto-row">
          {(['ban','pick','decider'] as const).map(k=><button key={k} aria-pressed={action===k}
            onClick={()=>select(k)}>{stepText[k]}</button>)}
        </div>
        <label className="ar-search">
          <Icon>{edit>=0?'edit':'search'}</Icon>
          <input value={custom} maxLength={64} placeholder={edit>=0?tr('重选第 {0} 步 · 点地图确认',edit+1):tr('搜索或输入自定义地图')} onChange={e=>type(e.target.value)}
            onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&choices.length===1&&!taken(choices[0])&&!limit)add(choices[0])}}/>
          {edit>=0&&<button aria-label={tr("结束编辑")} onClick={()=>highlight(-1)}><Icon>close</Icon></button>}
        </label>
        <div className="mx-options">
          {choices.map(m=><button key={m} disabled={taken(m)||limit} aria-pressed={m===steps[edit]?.mapName}
            onClick={()=>add(m)}><Scene name={m}/><strong>{label(m)}</strong></button>)}
        </div>
      </section>
    </div>
    <footer className="mx-veto-foot">
      <span role="status" data-warn={!!problem||!!(projected&&replaced.length)}>{summary}</span>
      <button disabled={!!problem} data-tip={tr("只记 BP，不改地图顺序")} onClick={()=>apply({...draft,veto:steps})}>{tr("仅记录")}</button>
      <button className="ar-primary" disabled={!projected} onClick={()=>projected&&apply({...draft,...projected,veto:steps})}>{tr("填入赛程")}</button>
    </footer>
  </ArchiveDialog>
}

export default function Md3MatchesPage({initialMatch}:{initialMatch?:string}={}) {
  const [focusId]=useState(()=>initialMatch || sessionStorage.getItem('mewhud.match.focus') || sessionStorage.getItem('mew.match.view'))
  const chooseMatch=(items:StoredMatch[],activeId?:string)=>
    items.find(m=>m.id===focusId) || items.find(m=>m.id===activeId) || items[0]
  const [matches, list] = useState<StoredMatch[]>(()=>api.peekMatches() as StoredMatch[] || [])
  const [teams, clubs] = useState<Team[]>(()=>api.peekTeams() || [])
  const [players, people] = useState<Player[]>(()=>api.peekPlayers() || [])
  const [switching, setSwitching] = useState(false)
  const [active, signal] = useState(()=>api.peekActiveMatch()?.id || '')
  const [ready]=useState(()=>!!(api.peekMatches() && api.peekTeams() && api.peekPlayers() && api.peekActiveMatch()))
  const [draft, write] = useState<Draft>(()=>{
    const selected=ready && chooseMatch(matches,active)
    return selected ? draftFromMatch(selected) : emptyDraft()
  })
  const airLock = useAirLock()
  type Frame = { draft:Draft; pool:MatchMap[] }
  const history = useRef<{undo: Frame[]; redo:Frame[]}>({undo:[],redo:[]})
  const [loading, wait] = useState(!ready)
  const [busy, working] = useState(false)
  const [panel, show] = useState<Panel>(null)
  const [query, search] = useState('')
  const [term, filter] = useState('')
  const [notice, toast] = useState<{ text: string; error: boolean } | null>(null)
  const [deleting, remove] = useState(false)
  const [leave, ask] = useState<{ run: () => void } | null>(null)
  const [revision, revise] = useState(0)
  const timer = useRef(0)
  const maps = useRef<MatchMap[]>(draft.maps)
  const form = useRef<HTMLFormElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const selected = matches.find((m) => m.id === draft.id)
  const baseline = selected ? draftFromMatch(selected) : emptyDraft()
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)
  const current = draft.currentMapIndex || 0,
    score = seriesScore(draft)
  const isActive = !!draft.id && draft.id === active
  useEffect(()=>{
    if (airLock) {
      setSwitching(false)
      remove(false)
      show(p=>p==='quick'?null:p)
    }
  },[airLock])
  const isProtected = airLock && isActive
  const onAir = matches.find(m => m.id === active)
  const before = () => ({draft, pool:maps.current})
  const set = (value:Draft | ((d:Draft)=>Draft), pool?:MatchMap[]) => {
    const next = typeof value === 'function' ? value(draft) : value
    if (busy || JSON.stringify(next) === JSON.stringify(draft)) return
    const h = history.current
    h.undo = [...h.undo.slice(-39), before()]
    h.redo = []
    maps.current = pool || next.maps.concat(maps.current.slice(next.maps.length))
    write(next)
  }
  const restore = (redo:boolean) => {
    if (busy || panel!==null || switching || deleting || leave) return
    const h = history.current
    const frame = (redo ? h.redo : h.undo).pop()
    if (!frame) return
    ;(redo ? h.undo : h.redo).push(before())
    maps.current = frame.pool
    rearrange(rail.current,()=>write(frame.draft))
  }
  useDeskHistory(history.current.undo.length ? ()=>restore(false) : null, history.current.redo.length ? ()=>restore(true) : null)
  const team = (id?: string) => teams.find((t) => t.id === id)
  const name = (id?: string) => team(id)?.name || (id ? tr('未知队伍') : tr('选择队伍'))
  const flash = (text: string, error = false) => {
    clearTimeout(timer.current)
    toast({ text, error })
    timer.current = window.setTimeout(() => toast(null), 2600)
  }
  const open = (target?: StoredMatch, copy?: 'scores' | 'fresh') => {
    const model = target ? draftFromMatch(target) : emptyDraft()
    if (copy) {
      delete model.id
      if (copy === 'fresh') {
        model.currentMapIndex = 0
        model.maps = model.maps.map((m) => ({ ...m, scoreA: 0, scoreB: 0 }))
      }
    }
    history.current = {undo:[],redo:[]}
    maps.current = model.maps
    write(model)
    revise((v) => v + 1)
    show(null)
    editor.current?.scrollTo(0, 0)
  }
  useEffect(()=>{
    if(draft.id)sessionStorage.setItem('mew.match.view',draft.id)
  },[draft.id])
  const guard = (run: () => void) => {
    if (busy) return
    if (dirty) ask({ run })
    else run()
  }
  useEffect(() => {
    let live = true
    if(ready){
      sessionStorage.removeItem('mewhud.match.focus')
      return ()=>clearTimeout(timer.current)
    }
    Promise.all([api.getMatches(), api.getTeams(), api.getPlayers(), api.getActiveMatch()])
      .then(([records, t, p, a]) => {
        if (!live) return
        const items = records as StoredMatch[]
        sessionStorage.removeItem('mewhud.match.focus')
        list(items)
        clubs(t)
        people(p)
        signal(a?.id || '')
        open(chooseMatch(items,a?.id))
      })
      .catch(() => {
        if (live) flash(tr('赛事读取失败'), true)
      })
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    const before = (e: Event) => {
      if (!dirty && !busy) return
      e.preventDefault()
      guard((e as CustomEvent<() => void>).detail)
    }
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!busy && !panel && panel !== 0 && !deleting && !leave && !switching && dirty && !document.querySelector('dialog[open]')) form.current?.requestSubmit()
      }
    }
    window.addEventListener('matches-before-leave', before)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('matches-before-leave', before)
      window.removeEventListener('keydown', keys)
    }
  })
  const setFormat = (format: Format) => {
    if (format === draft.format) return
    const full = draft.maps.concat(maps.current.slice(draft.maps.length))
    rearrange(rail.current, () => set({
      ...draft,
      format,
      maps: createMaps(format, full),
      currentMapIndex: Math.min(current, mapCount(format) - 1),
    }))
  }
  const moveMap=(from:number,to:number)=>{
    if(from<0||to<0||from===to||to>=draft.maps.length||busy)return
    const next=reordered(draft.maps,from,to)
    const nextCurrent=next.findIndex(m=>m.id===draft.maps[current].id)
    set({...draft,maps:next,currentMapIndex:nextCurrent})
  }
  const patch = (i: number, p: Partial<MatchMap>) =>
    set((d) => ({ ...d, maps: d.maps.map((m, j) => (i === j ? { ...m, ...p } : m)) }))
  const swap = () => {
    const flip = (m: MatchMap) => ({ ...m, pickedBy: switchSide(m.pickedBy), scoreA: m.scoreB, scoreB: m.scoreA })
    set({ ...draft, teamA: draft.teamB, teamB: draft.teamA, maps: draft.maps.map(flip),
      veto: draft.veto?.map(s=>({...s,team:s.team==='teamA'?'teamB':s.team==='teamB'?'teamA':''})),
    },maps.current.map(flip))
  }
  const activate = async (record: StoredMatch) => {
    if (busy || locked()) return
    working(true)
    try {
      const next = await api.activateMatch({ ...record, mapPool: record.maps?.map((m) => m.mapName) } as Match)
      signal(next.id || record.id)
      flash(tr('已应用到 HUD'))
    } catch {
      flash(tr('应用失败'), true)
    } finally {
      working(false)
    }
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (isActive && locked()) return flash(tr('请先解锁播出再同步'),true)
    if (!draft.teamA || !draft.teamB || draft.teamA === draft.teamB) return flash(tr('请选择两支不同的队伍'), true)
    working(true)
    try {
      const eventIcon = draft.eventIcon?.startsWith('data:')
        ? (await api.uploadEventIcon(draft.eventIcon)).filename
        : draft.eventIcon || ''
      const eventAds = await Promise.all(
        (draft.eventAds || []).map(async (f) =>
          f.startsWith('data:') ? (await api.uploadEventAd(f)).filename : f,
        ),
      )
      const payload = {
        ...draft,
        eventIcon,
        eventAds,
        eventAd: eventAds[0] || '',
        mapPool: draft.maps.map((m) => m.mapName),
      }
      if (isActive && locked()) return flash(tr('请先解锁播出再同步'),true)
      const saved = (
        draft.id ? await api.updateMatch(draft.id, payload) : await api.addMatch(payload,false)
      ) as StoredMatch
      if (!draft.id) {
        filter('')
      }
      list(api.peekMatches() as StoredMatch[])
      open(saved)
      flash(!draft.id ? tr('赛事已建，未切换 HUD') : isActive ? tr('已同步到 HUD') : tr('赛事已保存'))
    } catch {
      flash(tr('保存失败，请检查服务状态'), true)
    } finally {
      working(false)
    }
  }
  const erase = async () => {
    if (!draft.id || busy || locked()) return
    working(true)
    try {
      await api.deleteMatch(draft.id)
      const next = api.peekMatches() as StoredMatch[]
      list(next)
      remove(false)
      open(next[0])
      if (isActive) {
        signal(next[0]?.id || '')
        await api.refreshActiveMatch()
      }
      flash(tr('已删除赛事'))
    } catch {
      flash(tr('请核对赛事和当前 HUD 状态'), true)
    } finally {
      working(false)
    }
  }
  const choose = (p: Panel) => {
    search('')
    show(p)
  }
  const setMap = (index: number, value: string) => {
    const trimmed = value.trim(),
      key = mapKey(trimmed)
    const name = MAP_OPTIONS.includes('de_' + key) ? 'de_' + key : trimmed
    if (key !== mapKey(draft.maps[index].mapName)) {
      const existing = draft.maps.findIndex((m,j)=>j!==index && key && mapKey(m.mapName)===key)
      if (existing >= 0) {
        const next = draft.maps.slice()
        ;[next[index], next[existing]] = [next[existing], next[index]]
        set({...draft,maps:next,currentMapIndex:next.indexOf(draft.maps[current])})
      } else patch(index,{mapName:name,scoreA:0,scoreB:0})
    }
    show(null)
  }
  const header = (side: Side, points: number) => {
    const id = draft[side],
      t = team(id)
    const members = id ? players.filter((p) => p.teamId === id) : []
    return (
      <button
        type="button"
        className="mx-team"
        data-side={side}
        aria-label={(side === 'teamA' ? tr('左队 ') : tr('右队 ')) + name(id)}
        onClick={() => choose(side)}
        style={{ '--tint': t?.primaryColor || (side === 'teamA' ? '#608ed6' : '#d26466') } as CSSProperties}
      >
        {logo(t) && <img className="mx-watermark" src={logo(t)} alt="" />}
        <div className="mx-team-copy" key={id}>
          <Badge team={t} />
          <strong data-tip={name(id)}>{name(id)}</strong>
          <div className="mx-roster">
            {members.slice(0, 5).map((p) => (
              <span data-tip={playerLabel(p)} key={p.id}>
                <PlayerDisc p={p} photo={photo} />
              </span>
            ))}
            {members.length > 5 && <small>+{members.length - 5}</small>}
          </div>
        </div>
        <div className="mx-points">
          <b key={points}>{points}</b>
          <span>
            {Array.from({ length: (draft.maps.length + 1) / 2 }, (_, i) => (
              <i data-won={i < points} key={i} />
            ))}
          </span>
        </div>
      </button>
    )
  }
  const veto = draft.veto || []
  const proposed = seriesFromVeto(veto,draft.maps,current)
  const outOfSync = veto.length > 0 && (!!validateVeto(veto,draft.maps.length) ||
    !!proposed && proposed.maps.some((m,i)=>mapKey(m.mapName)!==mapKey(draft.maps[i].mapName)||m.pickedBy!==draft.maps[i].pickedBy))
  const filtered = matches.filter((m) =>
    [
      m.eventName,
      m.eventStage,
      name(m.teamA),
      name(m.teamB),
      m.format,
      ...(m.maps || []).map((v) => v.mapName),
    ].some((k) => k?.toLowerCase().includes(term.trim().toLowerCase())),
  )
  if (loading) return <div className="m3-page-loading">{tr("正在载入赛事")}</div>
  return (
    <div className="mx-desk">
      <aside className="mx-library" aria-label={tr("赛事列表")}>
        <div className="mx-find">
          <label>
            <Icon>search</Icon>
            <input
              value={term}
              onChange={(e) => filter(e.target.value)}
              placeholder={tr("赛事、队伍或地图")}
              aria-label={tr("搜索赛事")}
            />
            {term && (
              <button onClick={() => filter('')}>
                <Icon>close</Icon>
              </button>
            )}
          </label>
          <button data-tip={tr("新建赛事")} aria-label={tr("新建赛事")} onClick={() => guard(() => open())}>
            <Icon>add</Icon>
          </button>
        </div>
        <div className="mx-list">
          {filtered.map((m) => {
            const s = seriesScore(m),
              idx = m.currentMapIndex || 0
            return (
              <button
                key={m.id}
                aria-pressed={draft.id === m.id}
                className="mx-fixture"
                onClick={() => {
                  if (draft.id !== m.id) guard(() => open(m))
                }}
              >
                <div className="mx-mini">
                  {active === m.id && (
                    <span data-tip={tr("当前 HUD 赛事")}>
                      <Icon>sensors</Icon>HUD
                    </span>
                  )}
                  <strong>{m.eventName || m.eventStage || label(m.maps?.[idx]?.mapName || '')}</strong>
                  <small>{m.format}</small>
                </div>
                {(['teamA', 'teamB'] as const).map((side) => (
                  <div className="mx-mini-row" key={side}>
                    <Badge team={team(m[side])} />
                    <strong>{name(m[side])}</strong>
                    <b>{side === 'teamA' ? s.a : s.b}</b>
                  </div>
                ))}
                <div className="mx-track">
                  {m.maps?.map((map, i) => (
                    <i
                      key={i}
                      data-state={i === idx ? 'current' : i < idx ? 'past' : 'next'}
                      data-tip={label(map.mapName)}
                    />
                  ))}
                </div>
              </button>
            )
          })}
          {!filtered.length && <div className="mx-empty">{term ? tr('没有匹配的赛事') : tr('暂无赛事')}</div>}
        </div>
      </aside>
      <form className="mx-content" onSubmit={save} ref={form}>
        <div className="mx-scroll" ref={editor}>
          <section className="mx-hero" key={revision}>
            <header>
              <button type="button" className="mx-event" aria-label={tr("编辑赛事信息")} onClick={() => choose('event')}>
                {draft.eventIcon ? (
                  <img src={src(draft.eventIcon, 'event-icons')} alt="" />
                ) : (
                  <Icon>emoji_events</Icon>
                )}
                <strong>{draft.eventName || tr('赛事信息')}</strong>
                {(draft.eventStage || draft.eventDay) && (
                  <small>{[draft.eventStage, draft.eventDay].filter(Boolean).join(' · ')}</small>
                )}
                <Icon>edit</Icon>
              </button>
              <button type="button" className="mx-bp-open" aria-label={tr("地图 BP")}
                data-tip={outOfSync?tr('BP BP 与赛程不符'):tr('编辑地图禁选')} data-alert={outOfSync}
                onClick={()=>choose('veto')}>
                <Icon>{outOfSync?'difference':'format_list_numbered'}</Icon>BP
                {veto.length>0&&<em>{veto.length}</em>}
              </button>
              <div className="mx-format">
                {(['BO1', 'BO3', 'BO5'] as Format[]).map((k) => (
                  <button type="button" aria-pressed={draft.format === k} key={k} onClick={() => setFormat(k)}>
                    {k}
                  </button>
                ))}
              </div>
            </header>
            <div className="mx-face">
              {header('teamA', score.a)}
              {header('teamB', score.b)}
              <button
                type="button"
                className="mx-swap"
                onClick={event => {
                  swap()
                  if (!reduceMotion()) event.currentTarget.firstElementChild?.animate(
                    [{ rotate: '0deg' }, { rotate: '180deg' }],
                    { duration: 260, easing: 'cubic-bezier(.22,.7,.25,1)' }
                  )
                }}
                data-tip={tr("交换左右，比分和 BP 跟随队伍")}
                aria-label={tr("互换双方")}
              >
                <Icon>swap_horiz</Icon>
              </button>
            </div>
          </section>
          <div className="mx-maps" ref={rail} data-format={draft.format}>
            {draft.maps.map((m, i) => {
              const past = i < current,
                now = i === current
              return (
                <article
                  key={m.id}
                  data-sort-id={m.id}
                  data-state={now ? 'current' : past ? 'past' : 'future'}
                  style={artStyle(m.mapName)}
                >
                  <div className="mx-cardtop">
                    <button
                      type="button"
                      className="mx-art"
                      aria-label={tr('第{0}张地图 {1}',i+1,label(m.mapName))}
                      data-tip={draft.maps.length>1?tr('拖动排序 · Alt ← / →'):undefined}
                      onKeyDown={e=>{
                        if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return
                        e.preventDefault()
                        rearrange(rail.current,()=>moveMap(i,i+(e.key==='ArrowLeft'?-1:1)))
                      }}
                      onClick={() => choose(i)}
                      onPointerDown={(e) => {
                        const row = rail.current
                        if (!row || draft.maps.length === 1) return
                        const vertical = getComputedStyle(row).display === 'grid'
                        pointerSort(
                          e,
                          vertical ? editor.current : row,
                          (a,b)=>moveMap(draft.maps.findIndex(x=>x.id===a),draft.maps.findIndex(x=>x.id===b)),
                          !vertical,
                        )
                      }}
                    >
                      <Scene key={m.mapName} name={m.mapName} />
                      <b>{String(i + 1).padStart(2, '0')}</b>
                      <strong>
                        {label(m.mapName)}
                        <Icon>expand_more</Icon>
                      </strong>
                    </button>
                  </div>
                  <div className="mx-cardbody">
                    <div className="mx-picks" role="group" aria-label={tr("选图方")}>
                      {(['teamA', 'decider', 'teamB'] as const).map((k) => {
                        const title = k === 'decider' ? tr('决胜图') : name(draft[k]) + tr(' 选图')
                        return (
                          <button
                            type="button"
                            key={k}
                            data-tip={title}
                            aria-label={tr('第{0}张地图 {1}',i+1,title)}
                            aria-pressed={m.pickedBy === k}
                            onClick={() => patch(i, { pickedBy: m.pickedBy === k ? '' : k })}
                          >
                            {k === 'decider' ? (
                              <svg width="23" height="23" viewBox="0 0 48 48" aria-hidden="true">
                                <path
                                  fill="currentColor"
                                  fillRule="evenodd"
                                  d="M24 1Q26 1 28 3L45 20Q49 24 45 28L28 45Q24 49 20 45L3 28Q-1 24 3 20L20 3Q22 1 24 1M24 12Q22 20 12 24Q22 27 24 36Q27 27 36 24Q27 20 24 12"
                                />
                              </svg>
                            ) : (
                              <Badge team={team(draft[k])} />
                            )}
                          </button>
                        )
                      })}
                    </div>
                    <div className="mx-result">
                      {past ? (
                        (['scoreA', 'scoreB'] as const).map((key, j) => (
                          <label key={key} data-win={m[key] > m[j ? 'scoreA' : 'scoreB']}>
                            <input
                              type="number"
                              aria-label={tr(j?'第{0}图 右队得分':'第{0}图 左队得分',i+1)}
                              value={m[key]}
                              onFocus={(e) => e.target.select()}
                              min={0}
                              max={99}
                              onChange={(e) =>
                                patch(i, { [key]: Math.min(99, Math.max(0, Math.floor(+e.target.value))) })
                              }
                            />
                          </label>
                        ))
                      ) : (
                        <span>
                          <strong>
                            {m.pickedBy === 'decider'
                              ? tr('决胜图')
                              : m.pickedBy
                                ? name(draft[m.pickedBy]) + tr(' 选图')
                                : tr('选图方')}
                          </strong>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="mx-current"
                      aria-label={tr('设为当前地图 ') + (i + 1)}
                      aria-pressed={now}
                      onClick={() => set({ ...draft, currentMapIndex: i })}
                    >
                      <Icon>
                        {now ? 'radio_button_checked' : past ? 'check_circle' : 'radio_button_unchecked'}
                      </Icon>
                      <span key={now ? "current" : past ? "past" : "future"}>{now ? tr('当前地图') : past ? tr('已结束') : tr('待开始')}</span>
                      <b>{tr("设为当前")}</b>
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
        <footer className="mx-actions">
          <div className="mx-edits">
            <IconButton label={tr("撤销 · Ctrl Z")} disabled={busy||!history.current.undo.length} type="button" onClick={()=>restore(false)}>
              <Icon>undo</Icon>
            </IconButton>
            <IconButton label={tr("重做 · Ctrl Shift Z")} disabled={busy||!history.current.redo.length} type="button" onClick={()=>restore(true)}>
              <Icon>redo</Icon>
            </IconButton>
          </div>
          {draft.id && (
            <>
              <IconButton label={tr("删除赛事")} disabled={busy||airLock} type="button" onClick={() => remove(true)}>
                <Icon>delete</Icon>
              </IconButton>
              <IconButton
                label={tr("复制为新赛事")}
                disabled={busy}
                type="button"
                onClick={() => guard(() => choose('copy'))}
              >
                <Icon>content_copy</Icon>
              </IconButton>
            </>
          )}
          <IconButton
            label={tr("还原赛事")}
            disabled={!dirty || busy}
            type="button"
            onClick={() => guard(() => open(selected))}
          >
            <Icon>restore</Icon>
          </IconButton>
          {(!isActive||dirty)&&!isProtected&&<span className="mx-mode" data-active={isActive} role="status">
            <Icon>{isActive?'sensors':'edit'}</Icon>
            {isActive?tr('待同步'):!draft.id?tr('草稿'):tr('未在 HUD 使用')}
          </span>}
          <button
            className="mx-bind-button"
            type="button"
            data-tip={tr("匹配对局玩家")}
            aria-label={tr("匹配对局玩家")}
            disabled={busy||airLock}
            onClick={() => choose('quick')}
          >
            <Icon>group</Icon>
            <span>{tr("匹配选手")}</span>
          </button>
          {draft.id && !isActive && !dirty ? (
            <button
              className="mx-submit"
              type="button"
              disabled={busy || airLock}
              onClick={() => selected && (active ? setSwitching(true) : void activate(selected))}
            >
              <Icon>{airLock?'lock':'cast'}</Icon>{airLock?tr('播出锁定'):tr('应用到 HUD')}
            </button>
          ) : (
            <button className="mx-submit" type="submit" disabled={busy || !dirty || isProtected}>
              <Icon>{isProtected?'lock':!dirty && isActive ? 'sensors' : 'save'}</Icon>
              {busy
                ? tr('处理中')
                : isProtected ? tr('播出锁定') : !draft.id
                  ? tr('创建赛事')
                  : isActive
                    ? dirty
                      ? tr('保存并同步')
                      : tr('HUD 使用中')
                    : tr('保存赛事')}
            </button>
          )}
        </footer>
      </form>
      <Presence>{panel === 'copy' && selected && (
        <ArchiveDialog title={tr("复制为新赛事")} onClose={()=>show(null)}>
          <div className="mx-copy">
            <button onClick={()=>open(selected,'fresh')}>
              <Icon>restart_alt</Icon><strong>{tr("重新开赛")}</strong><small>{tr("保留阵容、地图和 BP，清空比分")}</small>
            </button>
            <button onClick={()=>open(selected,'scores')}>
              <Icon>scoreboard</Icon><strong>{tr("继承比分")}</strong><small>{tr("同时保留各图比分和当前地图")}</small>
            </button>
          </div>
        </ArchiveDialog>
      )}</Presence>
      <Presence>{panel === 'veto' && (
        <VetoEditor draft={draft} teams={teams} close={()=>show(null)} apply={next=>{
          set(next, next.maps)
          show(null)
        }}/>
      )}</Presence>
      <Presence>{panel === 'event' && (
        <Brand
          draft={draft}
          apply={(d) => {
            set(d)
            show(null)
          }}
          close={() => show(null)}
        />
      )}</Presence>
      <Presence>{panel === 'quick' && (
        <BindPlayers
          teams={teams} draft={draft} players={players}
          close={() => show(null)}
          done={() => {
            people(api.peekPlayers() || players)
            show(null)
          }}
        />
      )}</Presence>
      <Presence>{(panel === 'teamA' || panel === 'teamB') && (
        <ArchiveDialog title={panel === 'teamA' ? tr('选择左队') : tr('选择右队')} onClose={() => show(null)}>
          <label className="ar-search">
            <Icon>search</Icon>
            <input autoFocus value={query} placeholder={tr("搜索队伍")} onChange={(e) => search(e.target.value)} />
          </label>
          <div className="ar-picker-list mx-clubs">
            {teams
              .filter((t) =>
                [t.name, t.gameName].some((n) => n?.toLowerCase().includes(query.trim().toLowerCase())),
              )
              .map((t) => (
                <button
                  disabled={draft[panel === 'teamA' ? 'teamB' : 'teamA'] === t.id}
                  key={t.id}
                  aria-pressed={draft[panel] === t.id}
                  onClick={() => {
                    set({ ...draft, [panel]: t.id })
                    show(null)
                  }}
                >
                  <Badge team={t} />
                  <strong>{t.name}</strong>
                  <small>{players.filter((p) => p.teamId === t.id).length}</small>
                </button>
              ))}
          </div>
        </ArchiveDialog>
      )}</Presence>
      <Presence>{typeof panel === 'number' && (
        <ArchiveDialog title={tr('地图 ') + (panel + 1)} onClose={() => show(null)}>
          <label className="ar-search">
            <Icon>search</Icon>
            <input
              value={query}
              autoFocus
              placeholder={tr("搜索或输入自定义地图名")}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim() && !e.nativeEvent.isComposing) setMap(panel, query)
              }}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="mx-options">
            {MAP_OPTIONS.filter((k) => mapKey(k).includes(mapKey(query))).map((k) => (
              <button key={k} aria-pressed={draft.maps[panel].mapName === k} onClick={() => setMap(panel, k)}>
                <Scene name={k} />
                <strong>{label(k)}</strong>
              </button>
            ))}
          </div>
          <footer>
            <button onClick={() => setMap(panel, '')}>{tr("清除地图")}</button>
            {query.trim() && (
              <button className="ar-primary" onClick={() => setMap(panel, query)}>
                {tr("使用输入名称")}
              </button>
            )}
          </footer>
        </ArchiveDialog>
      )}</Presence>
      <ConfirmDialog
        open={!!leave}
        title={tr("放弃未保存的修改？")}
        description={draft.eventName || name(draft.teamA) + ' · ' + name(draft.teamB)}
        confirmLabel={tr("放弃修改")}
        onCancel={() => ask(null)}
        onConfirm={() => {
          leave?.run()
          ask(null)
        }}
      />
      <ConfirmDialog
        open={switching&&!airLock}
        title={tr("切换 HUD 赛事？")}
        description={<>
          {onAir && <>{name(onAir.teamA)} / {name(onAir.teamB)} → </>}
          <strong>{name(draft.teamA)} / {name(draft.teamB)}</strong>
          <br/>{draft.format} · {label(draft.maps[current].mapName)}
          <br/>{tr("HUD 将更新队伍、地图和比分，并清空本场临时阵容。")}
        </>}
        confirmLabel={tr("切换赛事")}
        busy={busy}
        onCancel={() => setSwitching(false)}
        onConfirm={() => {
          setSwitching(false)
          if (selected && !busy && !dirty) void activate(selected)
        }}
      />
      <ConfirmDialog
        open={deleting&&!airLock}
        title={tr("删除赛事？")}
        description={
          (draft.eventName || name(draft.teamA) + ' · ' + name(draft.teamB)) +
          (isActive ? tr(' 将从 HUD 移除，清空本场临时阵容。')+(matches.length>1?tr('自动切换到剩余的第一场赛事。'):'') : '')
        }
        busy={busy}
        onCancel={() => remove(false)}
        onConfirm={() => void erase()}
      />
      <PageNotice notice={notice} />
    </div>
  )
}
