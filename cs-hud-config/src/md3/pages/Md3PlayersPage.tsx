import { tr } from '../../i18n'
import {flushSync} from 'react-dom'
import { canon } from '../lineup'
import { Presence, Reveal } from '../Motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ArchiveTeam, { ConfirmDialog } from './Md3TeamsPage'
import { PlayerScreen, FramingShelf, useDraftHistory } from './archiveTools'
import BatchDesk from './BatchDesk'
import TeamLibrary from './TeamLibrary'
import { pointerSort, commitSort, moveVisible } from '../pointerSort'
import { api, type Player, type Team } from '../../api/client'
import { EmptyState, Icon, IconButton, PageNotice } from '../components'
import PlayerStudio, { type Format, formats, readBox, patchBox, initialFormat, layoutOf, radarStyle } from './PlayerStudio'
import { extractTeamLogoColors, createTeamLogoHeaderColor } from '../../theme/teamLogoColor'
import TeamPicker, { Crest } from './TeamPicker'
import { exportSelectedRecords, readImportedRecords } from '../batch'

const archiveKey = 'mew.archive.view.v1'
type SavedView = { team?: string; player?: string; ordered?: boolean; folded?:string[]; scope?:Scope; frame?:boolean }
function savedView(): SavedView {
  try { return JSON.parse(localStorage.getItem(archiveKey) || '{}') || {} } catch { return {} }
}

type Scope='all'|'star'|'recent'|'match'
const scopeTabs = [['all','groups','全部战队'],['star','star','收藏战队'],['recent','history','最近使用'],['match','swords','本场战队']] as const
const savedTeams=(name:string) => {
  try{
    const data=JSON.parse(localStorage.getItem('mew.archive.'+name)||'[]')
    return Array.isArray(data)?data.filter((id): id is string=>typeof id==='string') as string[]:[]
  }catch{return [] as string[]}
}

const EMPTY_PLAYER: Player = {
  steamId: '',
  displayName: '',
  demoName: '',
  teamRole: '',
  teamId: '',
  photo: '',
  waveAvatar: false,
  verticalAvatar: false,
  sideOffX: -50,
  sideOffY: 45,
  sideIW: 182,
  sideIH: 250,
  verticalOffX: 78,
  verticalOffY: -3,
  verticalIW: 157,
  verticalIH: 212,
  radarOffX: -17,
  radarOffY: 0,
  radarIW: 52,
  radarIH: 52,
  obsSource: '',
}

function normalize(player?: Player): Player {
  const merged = { ...EMPTY_PLAYER, ...player }
  return { ...merged, ...patchBox('wave', readBox(player || merged, 'wave')) }
}

type Target = Player | 'new' | 'batch' | 'library' | { club: string; filter?: boolean } | { leave: () => void }
const blankTeam: Team = { name: '', gameName: '', primaryColor: '#777970' }
// Keep the rows through the closing transition. Never mount a hidden roster
// on navigation, and release it once collapsed, including reduced motion.
function RosterRows({closed,children}:{closed:boolean;children:()=>React.ReactNode}) {
  const [retained,retain]=useState(!closed)
  useEffect(()=>{
    if(!closed){if(!retained)retain(true);return}
    if(!retained)return
    const timer=window.setTimeout(()=>retain(false),matchMedia('(prefers-reduced-motion: reduce)').matches?0:320)
    return ()=>clearTimeout(timer)
  },[closed,retained])
  return <div>{(!closed||retained)&&children()}</div>
}

export default function ArchivePage({ initialTeamId,initialPlayerId }: { initialTeamId?: string | null;initialPlayerId?:string }) {
  const [remembered] = useState(savedView)
  function restoreDirectory(list: Team[], roster: Player[]) {
    const target = list.find((t) => t.id === initialTeamId)
    const player = roster.find((p) => p.id === (initialPlayerId||remembered.player))
    const lastTeam = list.find((t) => t.id === remembered.team)
    const id = initialPlayerId&&player ? null : target?.id || lastTeam?.id || (player ? null : list[0]?.id || null)
    const open = id ?? player?.teamId ?? ''
    const collapsed = Array.isArray(remembered.folded)
      ?new Set(remembered.folded)
      :new Set([...list.flatMap((t) => t.id && t.id !== open ? [t.id] : []), ...(open ? [''] : [])])
    if(initialTeamId||initialPlayerId)collapsed.delete(open)
    return {id,collapsed,selected:player || roster[0]}
  }
  // Build the directory in its remembered state, before the first paint.
  const cachedPlayers = api.peekPlayers()
  const cachedTeams = api.peekTeams()
  const [initial] = useState(() => cachedPlayers && cachedTeams ? restoreDirectory(cachedTeams,cachedPlayers) : null)
  const [restored, setRestored] = useState(!!initial)
  const [clubId, setClubId] = useState<string | null>(initial ? initial.id : initialTeamId || null)
  const [clubDirty, setClubDirty] = useState(false)
  const [clubBusy, setClubBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [library, setLibrary] = useState(false)
  const [adding, setAdding] = useState(false)
  const addMenu = useRef<HTMLDivElement>(null)
  const [players, setPlayers] = useState<Player[]>(() => cachedPlayers || [])
  const [teams, setTeams] = useState<Team[]>(() => cachedTeams || [])
  const [selectedId, setSelectedId] = useState<string | null>(initial?.selected?.id || null)
  const [draft, setDraft] = useState<Player>(() => normalize(initial?.selected))
  const [isNew, setIsNew] = useState(false)
  const [query, setQuery] = useState('')
  const [photoBase64, setPhotoBase64] = useState('')
  const [isPhotoDragging, setIsPhotoDragging] = useState(false)
  const [photoDropFeedback, setPhotoDropFeedback] = useState<'idle' | 'success' | 'error'>('idle')
  const photoDragDepth = useRef(0)
  const photoFeedbackTimer = useRef<number | null>(null)
  const [loading, setLoading] = useState(() => !cachedPlayers || !cachedTeams)
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [syncTargetIds, setSyncTargetIds] = useState<string[]>([])
  const [syncing, setSyncing] = useState(false)

  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [ordering, setOrdering] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [batchSelectedIds, setBatchSelectedIds] = useState<Set<string>>(() => new Set())
  const [batchTeamId, setBatchTeamId] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false)

  const [scope,scopeTo]=useState<Scope>(()=>initialPlayerId||initialTeamId||remembered.ordered
    ?'all':scopeTabs.find(([k])=>k===remembered.scope)?.[0]||'all')
  const [stars,favorite]=useState<string[]>(()=>savedTeams('star'))
  const [recent,remember]=useState<string[]>(()=>savedTeams('recent'))
  const [drawer,openDrawer]=useState<'preview'|'clips'|null>(null)
  const [queue,setQueue]=useState<string[]>([])
  const [dragTeam,hoverTeam]=useState<string|null>(null)
  const dragging=useRef<Player|null>(null)
  const advance=useRef(false)
  const [historyEpoch,beginHistory]=useState(0)
  const [match,showMatch]=useState(()=>api.peekActiveMatch())
  useEffect(()=>{void api.getActiveMatch().then(showMatch).catch(()=>{})},[])
  useEffect(()=>{
    try{
      localStorage.setItem('mew.archive.star',JSON.stringify(stars))
      localStorage.setItem('mew.archive.recent',JSON.stringify(recent))
    }catch{}
  },[stars,recent])
  const playerListRef = useRef<HTMLDivElement | null>(null)
  const load = useCallback(async (preferredId?: string) => {
    try {
      const [nextPlayers, nextTeams] = await Promise.all([api.getPlayers(), api.getTeams()])
      setPlayers(nextPlayers)
      setTeams(nextTeams)
      const next = nextPlayers.find((player) => player.id === preferredId) || nextPlayers[0]
      setSelectedId(next?.id || null)
      setDraft(normalize(next))
    } catch {
      flash(tr('选手资料加载失败'), true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (initial) return
    let active = true
    void load(initialPlayerId||remembered.player).then(() => {
      if (!active) return
      const list = api.peekTeams() || []
      const roster = api.peekPlayers() || []
      const {id,collapsed}=restoreDirectory(list, roster)
      setClubId(id)
      setFolded(collapsed)
      setRestored(true)
    })
    return () => { active = false }
  }, [load])
  useEffect(() => {
    if (!adding) return
    const outside = (e: Event) => {
      if (!addMenu.current?.contains(e.target as Node)) setAdding(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdding(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [adding])
  useEffect(
    () => () => {
      if (photoFeedbackTimer.current !== null) window.clearTimeout(photoFeedbackTimer.current)
    },
    [],
  )

  const flash = (text: string, error = false) => {
    setNotice({ text, error })
    window.setTimeout(() => setNotice(null), 2600)
  }

  const selectPlayer = (player: Player) => {
    photoRequest.current++
    setPhotoDropFeedback('idle')
    setSelectedId(player.id || null)
    setDraft(normalize(player))
    setIsNew(false)
    setPhotoBase64('')
    setSyncTargetIds([])
  }

  const createPlayer = () => {
    setSelectedId(null)
    setDraft(normalize())
    photoRequest.current++
    setPhotoDropFeedback('idle')
    setIsNew(true)
    setPhotoBase64('')
    setSyncTargetIds([])
  }

  const hasSelection = Boolean(draft.id || isNew || players.length)
  const [kind, setKind] = useState<Format>(()=>{
    const saved=localStorage.getItem('mew.archive.studio')
    return saved && Object.prototype.hasOwnProperty.call(formats,saved)?saved as Format:initialFormat()
  })
  const [teamFilter, setTeamFilter] = useState('*')
  const [copyMode, setCopyMode] = useState(false)
  const [compactView, setCompactView] = useState<'edit' | 'frame'>(remembered.frame&&!initialPlayerId?'frame':'edit')
  const [epoch, setEpoch] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const photoRequest = useRef(0)
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  const photoPath = (file: string) =>
    'http://localhost:3000/player-photos/' +
    encodeURIComponent(file) +
    (revisions[file] ? '?v=' + revisions[file] : '')
  const selected = players.find((p) => p.id === selectedId)
  const busy = ordering || saving || syncing || batchBusy || deleting || clubBusy
  const dirty =
    clubId !== null ? clubDirty : !!photoBase64 || JSON.stringify(draft) !== JSON.stringify(normalize(selected))
  const logo = (name: string) => 'http://localhost:3000/team-logos/' + encodeURIComponent(name)
  const team = teams.find((t) => t.id === draft.teamId)
  const lastClub=clubId||selected?.teamId
  useEffect(()=>{
    if(!lastClub||!restored)return
    remember(ids=>ids[0]===lastClub?ids:[lastClub,...ids.filter(k=>k!==lastClub)].slice(0,15))
  },[lastClub,restored])
  useDraftHistory(clubId===null&&!batchMode&&(draft.id||isNew)?(draft.id||'new')+':'+historyEpoch:null,
    {draft,photoBase64},snapshot=>{
      ++photoRequest.current
      setDraft(snapshot.draft)
      setPhotoBase64(snapshot.photoBase64)
      setEpoch(n=>n+1)
    },busy||library||!!drawer||deleteOpen)
  const [ordered, setOrdered] = useState(remembered.ordered === true)
  const [folded, setFolded] = useState<Set<string>>(() => initial?.collapsed ?? new Set())
  useEffect(() => {
    if (!restored || !clubId && !selectedId) return
    const view: SavedView = clubId ? { team: clubId, ordered } : { player: selectedId!, ordered }
    try { localStorage.setItem(archiveKey, JSON.stringify({...view,folded:[...folded],scope,frame:compactView==='frame'})) } catch { /* Storage is optional. */ }
  }, [restored, clubId, selectedId, ordered,folded,scope,compactView])
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])
  const teamKey = (p: Player) => (p.teamId && byId.has(p.teamId) ? p.teamId : '')
  const counts = useMemo(() => {
    const map = new Map<string, number>([['*', players.length]])
    for (const p of players) {
      const k = teamKey(p)
      map.set(k, (map.get(k) || 0) + 1)
    }
    return map
  }, [players, byId])
  const setFilter = (id: string) => {
    scopeTo('all')
    setTeamFilter(id)
    setQuery('')
    setOrdered(false)
    setFolded((current) => {
      const next = new Set(current)
      next.delete(id)
      return next
    })
    if (playerListRef.current) playerListRef.current.scrollTop = 0
    if (id === '*')
      requestAnimationFrame(() =>
        playerListRef.current?.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' }),
      )
  }
  const fold = (id: string) =>
    setFolded((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const input = (
    k: 'steamId' | 'displayName' | 'teamRole' | 'obsSource' | 'demoName',
    label: string,
    icon: string,
    placeholder: string,
  ) => (
    <label className="ps-field">
      <Icon>{icon}</Icon>
      <span>{label}</span>
      <input
        autoComplete="off"
        value={draft[k] || ''}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
      />
    </label>
  )
  const [pending, setPending] = useState<Target | null>(null)
  const currentClub = clubId ? byId.get(clubId) : undefined
  useEffect(() => {
    const beforeLeave = (event: Event) => {
      if (!busy && !dirty) return
      event.preventDefault()
      if (!busy) setPending({ leave: (event as CustomEvent<() => void>).detail })
    }
    window.addEventListener('archive-before-leave', beforeLeave)
    return () => window.removeEventListener('archive-before-leave', beforeLeave)
  }, [busy, dirty])
  const refresh = (target: string | null) => {
    const roster = api.peekPlayers() || [],
      clubs = api.peekTeams() || []
    setPlayers(roster)
    setTeams(clubs)
    const next = clubs.find((t) => t.id === target) || clubs[0]
    const p = roster.find((p) => p.id === selectedId) || roster[0]
    if (p) selectPlayer(p)
    else {
      setSelectedId(null)
      setDraft(normalize())
      setIsNew(false)
    }
    if (teamFilter && teamFilter !== '*' && !clubs.some((t) => t.id === teamFilter)) setFilter('*')
    setClubId(target === null && clubId === null ? null : next?.id || null)
    setRevision((n) => n + 1)
    setClubDirty(false)
  }
  const revealClub = (id: string) => {
    setFolded((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    if (ordered || (teamFilter !== '*' && teamFilter !== id)) setFilter('*')
  }
  const go = (next: Target) => {
    if (busy) return
    if (typeof next === 'object' && 'leave' in next) {
      next.leave()
      return
    }
    setAdding(false)

    if(typeof next!=='object'||'club' in next||!next.id||!queue.includes(next.id))setQueue([])
    const focusTeam = clubId || selected?.teamId
    if (clubId !== null && clubDirty) setRevision((n) => n + 1)
    setClubDirty(false)
    setCopyMode(false)
    setBatchMode(false)
    setBatchSelectedIds(new Set())
    if (selected) selectPlayer(selected)
    else {
      setIsNew(false)
      setPhotoBase64('')
      setDraft(normalize())
    }
    if (next === 'library') {
      setLibrary(true)
      return
    }
    if (next === 'batch') {
      setBatchTeamId('')
      setBatchMode(true)
      return
    }
    if (typeof next === 'object' && 'club' in next) {
      setClubId(next.club)
      setOrdered(false)
      if (next.filter) setFilter(next.club)
      else if (next.club) revealClub(next.club)
      return
    }
    setClubId(null)
    if (next === 'new') {
      setCompactView('edit')
      createPlayer()
      const id = teamFilter !== '*' ? teamFilter : focusTeam
      if (id) setDraft((d) => ({ ...d, teamId: id }))
    } else {
      selectPlayer(next)
      if ((clubId !== null||queue.length>0) && !ordered) {
        setQuery('')
        revealClub(teamKey(next))
      }
    }
  }
  const choose = (next: Target) => {
    setAdding(false)
    if (busy) return
    if (
      typeof next === 'object' &&
      !('leave' in next) &&
      ('club' in next ? !!next.club && next.club === clubId : clubId === null && next.id === selectedId)
    )
      return
    if (dirty) setPending(next)
    else go(next)
  }
  const clearLeaders = async (ids: string[], destination?: string) => {
    for (const t of teams) {
      if (t.id && t.id !== destination && t.iglPlayerId && ids.includes(t.iglPlayerId))
        await api.updateTeam(t.id, { iglPlayerId: '' })
    }
    setTeams(api.peekTeams() || teams)
  }
  const toggleTarget = (id?: string) => {
    if (id && id !== draft.id) setSyncTargetIds((a) => (a.includes(id) ? a.filter((n) => n !== id) : [...a, id]))
  }
  const chooseTeammates = () => {
    setFilter(draft.teamId || '')
    setSyncTargetIds(
      players.flatMap((p) => (p.id && p.id !== draft.id && p.teamId === draft.teamId ? [p.id] : [])),
    )
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || pending || batchDeleteOpen || deleteOpen) return
      if (batchMode || library || document.querySelector('dialog[open]')) return
      if (e.key.toLowerCase() === 's' && clubId === null) {
        e.preventDefault()
        if (!busy) {
          ;(document.activeElement as HTMLElement)?.blur()
          requestAnimationFrame(() => {
            if (formRef.current?.querySelector('.ps-save button[type=submit]:enabled'))
              formRef.current.requestSubmit()
          })
        }
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    const paste = (e: ClipboardEvent) => {
      if (clubId !== null || library || document.querySelector('dialog[open]')) return
      const file = e.clipboardData?.files[0]
      if (
        file?.type.startsWith('image/') &&
        !busy &&
        hasSelection &&
        !pending &&
        !batchMode &&
        !batchDeleteOpen &&
        !deleteOpen
      ) {
        e.preventDefault()
        loadPhotoFile(file)
      }
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('paste', paste)
    }
  })
  useEffect(() => {
    if (loading || !restored) return
    const frame = requestAnimationFrame(() => {
      const row = playerListRef.current?.querySelector(
        clubId !== null ? '[data-current=true] .ar-head' : '.is-selected',
      )
      if (row && clubId !== null && playerListRef.current) {
        const list = playerListRef.current,
          r = row.getBoundingClientRect(),
          box = list.getBoundingClientRect()
        if (r.top < box.top || r.bottom > box.bottom - 60) {
          const context = box.height >= 540 ? 2 : box.height >= 424 ? 1 : 0
          let anchor = row.parentElement
          for (
            let i = 0;
            i < context &&
            anchor?.previousElementSibling?.clientHeight &&
            anchor.previousElementSibling.clientHeight < 80;
            i++
          ) {
            anchor = anchor.previousElementSibling as HTMLElement
          }
          list.scrollTop += (anchor || row).getBoundingClientRect().top - box.top
        }
      } else row?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, selectedId, clubId, revision, batchMode, restored])
  const scopes=useMemo(()=>scope==='all'?null:scope==='star'?stars:scope==='recent'?recent:[match?.teamA,match?.teamB].filter(Boolean),
    [scope,stars,recent,match])
  const filtered = useMemo(() => {
    const key = query.trim().toLowerCase()
    return players.filter(
      (p) =>
        (!scopes||scopes.includes(teamKey(p))) &&
        (teamFilter === '*' || teamKey(p) === teamFilter) &&
        (!key ||
          [
            p.displayName,
            p.demoName,
            p.steamId,
            p.teamRole,
            byId.get(p.teamId)?.name,
            byId.get(p.teamId)?.gameName,
          ].some((v) => v?.toLowerCase().includes(key))),
    )
  }, [players, query, teams, teamFilter,scopes])

  const sameTeam = queue.length?queue.flatMap(id=>players.find(p=>p.id===id)||[]):filtered.filter(p=>teamKey(p)===teamKey(draft))
  const at=sameTeam.findIndex(p=>p.id===selectedId)
  const stepPlayer=(dir:number)=>{
    const target=sameTeam[at+dir]
    if(at<0||!target||busy||batchMode||copyMode)return
    choose(target)
  }
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(clubId!==null||!event.altKey||event.ctrlKey||event.repeat||document.querySelector('dialog[open]'))return
      if(!['ArrowLeft','ArrowRight'].includes(event.key)||event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement)return
      event.preventDefault()
      stepPlayer(event.key==='ArrowLeft'?-1:1)
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const showPhotoDropFeedback = (state: 'success' | 'error') => {
    if (photoFeedbackTimer.current !== null) window.clearTimeout(photoFeedbackTimer.current)
    setPhotoDropFeedback(state)
    photoFeedbackTimer.current = window.setTimeout(
      () => {
        setPhotoDropFeedback('idle')
        photoFeedbackTimer.current = null
      },
      state === 'success' ? 920 : 1180,
    )
  }

  const loadPhotoFile = (file?: File) => {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showPhotoDropFeedback('error')
      return flash(tr('请拖入 PNG、JPEG 或 WebP 图片'), true)
    }
    const seq = ++photoRequest.current
    const reader = new FileReader()
    reader.onload = async () => {
      const image = new Image()
      image.src = String(reader.result)
      try {
        await image.decode()
      } catch {
        if (seq === photoRequest.current) flash(tr('照片无法解码'), true)
        return
      }
      if (seq !== photoRequest.current) return
      setPhotoBase64(String(reader.result || ''))
      setDraft((current) => ({
        ...current,
        ...patchBox('waveFace', [0, 0, 98, 94]),
        ...patchBox('verticalFace', [0, 0, 84, 90]),
        ...patchBox('radarFace', [0, 0, 20, 20]),
      }))
      showPhotoDropFeedback('success')
    }
    reader.onerror = () => {
      showPhotoDropFeedback('error')
      flash(tr('图片读取失败，请重新选择'), true)
    }
    reader.readAsDataURL(file)
  }

  const updatePhotoDropOrigin = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    const bounds = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--drop-x', `${((event.clientX - bounds.left) / bounds.width) * 100}%`)
    event.currentTarget.style.setProperty('--drop-y', `${((event.clientY - bounds.top) / bounds.height) * 100}%`)
  }

  const handlePhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    loadPhotoFile(event.target.files?.[0])
    event.target.value = ''
  }

  const handlePhotoDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    photoDragDepth.current = 0
    setIsPhotoDragging(false)
    loadPhotoFile(event.dataTransfer.files?.[0])
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const jump=advance.current
    advance.current=false
    if (busy) return
    const account=canon(draft.steamId)
    if (account && players.some((p) => p.id !== draft.id && canon(p.steamId) === account))
      return flash(tr('SteamID 已被其他档案使用'), true)
    if (!account && !draft.id) return flash(tr('SteamID 不能为空'), true)
    setSaving(true)
    try {
      let photo = draft.photo || ''
      if (photoBase64) {
        const uploaded = await api.uploadPhoto(
          photoBase64,
          (draft.id || draft.steamId).replace(/[^a-zA-Z0-9_-]/g, '_'),
        )
        photo = uploaded.filename
      }
      const payload = {
        ...draft,
        steamId: draft.steamId.trim(),
        displayName: draft.displayName.trim() || draft.steamId.trim(),
        demoName: draft.demoName?.trim() || '',
        teamRole: draft.teamRole?.trim() || '',
        photo,
        photoCenter: photoBase64 ? photo : draft.photoCenter || '',
      }
      const saved = draft.id
        ? await api.updatePlayer(draft.id, payload)
        : await api
            .addPlayer(payload)
            .then(async (created) => (created.id ? api.updatePlayer(created.id, payload) : created))
      setIsNew(false)
      setPhotoBase64('')
      if (saved.id && saved.teamId !== selected?.teamId) await clearLeaders([saved.id], saved.teamId)
      if (isNew || (teamFilter !== '*' && saved.teamId !== teamFilter)) setFilter('*')
      if (saved.teamId || saved.teamId === '')
        setFolded((current) => {
          const next = new Set(current)
          next.delete(saved.teamId!)
          return next
        })
      if (photoBase64) setRevisions((r) => ({ ...r, [photo]: Date.now() }))
      const next=jump?sameTeam[at+1]:undefined
      if(next)revealClub(teamKey(next))
      await load(next?.id||saved.id)
      beginHistory(n=>n+1)
      flash(tr('选手资料已保存'))
    } catch {
      flash(tr('保存失败，请检查服务状态'), true)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!draft.id) return
    setDeleting(true)
    try {
      await api.deletePlayer(draft.id)
      await clearLeaders([draft.id])
      setPhotoBase64('')
      setCopyMode(false)
      setSyncTargetIds([])
      photoRequest.current++
      setDeleteOpen(false)
      setQueue([])
      setIsNew(false)
      await load()
      flash(tr('选手资料已删除'))
    } catch {
      flash(tr('删除失败'), true)
    } finally {
      setDeleting(false)
    }
  }

  const syncConfig = async (kind: Format) => {
    const targets = players.filter(
      (player) => player.id && syncTargetIds.includes(player.id) && player.id !== draft.id,
    )
    if (!draft.id || !targets.length) return flash(tr('请先选择要同步的其他选手'), true)
    setSyncing(true)
    try {
      const layout = layoutOf(draft, kind)
      const patch = patchBox(layout, readBox(draft, layout))
      const updated = await Promise.all(
        targets.map((target) =>
          api.updatePlayer(target.id!, {
            ...target,
            ...(kind === 'side' ? patchBox('wave', readBox(target, 'wave')) : {}),
            ...patch,
          }),
        ),
      )
      setCopyMode(false)
      setPlayers((current) => current.map((player) => updated.find((next) => next.id === player.id) || player))
      setSyncTargetIds([])
      flash(tr("已同步到 {0} 名选手",updated.length))
    } catch {
      flash(tr('同步失败，请检查服务状态'), true)
    } finally {
      setSyncing(false)
    }
  }

  const finishPlayerDrag = async (from: string, to: string) => {
    if (!from || !to || from === to || busy || clubDirty) return
    const next = moveVisible(players, filtered, from, to)
    setPlayers(next)
    setOrdering(true)
    try {
      await api.reorderPlayers(next.map((p) => p.id!))
    } catch {
      setPlayers(players)
      flash(tr('排序保存失败'), true)
    } finally {
      setOrdering(false)
    }
  }
  const toggleBatchMode = () => {
    setCopyMode(false)
    setBatchMode((current) => !current)
    setBatchSelectedIds(new Set())
  }

  const applyBatchTeam = async () => {
    const ids = [...batchSelectedIds]
    if (!ids.length) return flash(tr('请先选择选手'), true)
    setBatchBusy(true)
    try {
      const updated = await api.batchUpdatePlayers(ids, { teamId: batchTeamId })
      await clearLeaders(ids, batchTeamId)
      setPlayers(updated)
      if (teamFilter !== '*' && !updated.some((p) => teamKey(p) === teamFilter)) setFilter('*')
      if (draft.id && batchSelectedIds.has(draft.id)) {
        setDraft((current) => ({ ...current, teamId: batchTeamId }))
      }
      setBatchSelectedIds(new Set())
      flash(tr("已更新 {0} 位选手的所属队伍",ids.length))
    } catch {
      flash(tr('批量更新失败，请检查服务状态'), true)
    } finally {
      setBatchBusy(false)
    }
  }

  const exportBatchPlayers = () => {
    const selected = players.filter((player) => player.id && batchSelectedIds.has(player.id))
    if (!selected.length) return flash(tr('请先选择选手'), true)
    exportSelectedRecords(`mew-hud-players-${new Date().toISOString().slice(0, 10)}.json`, selected)
    flash(tr("已导出 {0} 份选手档案",selected.length))
  }

  const importBatchPlayers = async (file?: File) => {
    if (!file) return
    setBatchBusy(true)
    try {
      const records = await readImportedRecords<Player>(file, 'players')
      const updated = await api.importPlayers(records)
      // Keep batch imports compatible with already running versions of the local service.
      const imported = new Map(records.map((row) => [String(row.steamId).trim(), row]))
      for (const [i, row] of updated.entries()) {
        const source = imported.get(row.steamId)
        if (!row.id || !source) continue
        const patch: Partial<Player> = {}
        if (typeof source.waveAvatar === 'boolean' && row.waveAvatar !== source.waveAvatar)
          patch.waveAvatar = source.waveAvatar
        if (typeof source.verticalAvatar === 'boolean' && row.verticalAvatar !== source.verticalAvatar)
          patch.verticalAvatar = source.verticalAvatar
        for (const key of ['wave', 'waveFace', 'verticalFace', 'radarFace'] as const) {
          if (source[`${key}IW`] && source[`${key}IH`] &&
              readBox(source, key).some((n, j) => n !== readBox(row, key)[j]))
            Object.assign(patch, patchBox(key, readBox(source, key)))
        }
        if (Object.keys(patch).length) updated[i] = await api.updatePlayer(row.id, { ...row, ...patch })
      }
      if (teamFilter !== '*' && !updated.some((p) => teamKey(p) === teamFilter)) setFilter('*')
      const row = updated.find((p) => p.id === selectedId) || updated[0]
      if (row) selectPlayer(row)
      setPlayers(updated)
      setBatchSelectedIds(new Set())
      flash(tr("已导入 {0} 份选手档案",records.length))
    } catch (error) {
      flash(error instanceof Error ? error.message : tr('选手档案导入失败'), true)
    } finally {
      setBatchBusy(false)
    }
  }

  const deleteBatchPlayers = async () => {
    const ids = [...batchSelectedIds]
    if (!ids.length) return
    setBatchBusy(true)
    try {
      const remaining = await api.batchDeletePlayers(ids)
      await clearLeaders(ids)
      if (teamFilter !== '*' && !remaining.some((p) => teamKey(p) === teamFilter)) setFilter('*')
      setPlayers(remaining)
      setBatchSelectedIds(new Set())
      setBatchDeleteOpen(false)
      if (draft.id && ids.includes(draft.id)) {
        const next = remaining[0]
        setSelectedId(next?.id || null)
        setDraft(normalize(next))
      }
      flash(tr("已删除 {0} 份选手档案",ids.length))
    } catch {
      flash(tr('批量删除失败，请检查服务状态'), true)
    } finally {
      setBatchBusy(false)
    }
  }

  const photoUrl = photoBase64 || (draft.photo ? photoPath(draft.photo) : '')
  const teamName = (teamId?: string) => byId.get(teamId)?.name || tr('未分配')
  const crestUrl = clubId===null && team?.logo ? logo(team.logo) : ''
  const [cover, updateCover] = useState({ url: '', color: '', previous: '' })
  const coverColors = useRef(new Map<string, string>())
  useEffect(() => {
    const setCover = (next: {url:string; color:string}) => updateCover(old =>
      old.url === next.url && old.color === next.color ? old : {...next, previous:old.url})
    if (!crestUrl) {
      setCover({url:'', color:''})
      return
    }
    const cached = coverColors.current.get(crestUrl)
    if (cached) {
      setCover({url:crestUrl, color:cached})
      return
    }
    // Keep the current backdrop until its replacement is ready.
    let active = true
    extractTeamLogoColors(crestUrl, 5).then((colors) => {
      if (!active) return
      const color = createTeamLogoHeaderColor(colors[0], colors)
      coverColors.current.set(crestUrl, color)
      setCover({ url: crestUrl, color })
    }).catch(() => {
      if (active) setCover({ url: '', color: createTeamLogoHeaderColor(team?.primaryColor) })
    })
    return () => { active = false }
  }, [crestUrl, team?.primaryColor])
  const grouped = !ordered
  const groups = useMemo(() => {
    const result = new Map<string, Player[]>()
    filtered.forEach((p) => {
      const key = grouped ? teamKey(p) : teamFilter
      if (!result.has(key)) result.set(key, [])
      result.get(key)!.push(p)
    })
    if (grouped && !batchMode && !copyMode)
      for (const t of teams) {
        if (!t.id || (scopes&&!scopes.includes(t.id)) || result.has(t.id) || (teamFilter !== '*' && teamFilter !== t.id)) continue
        const q = query.trim().toLowerCase()
        if (!q || [t.name, t.gameName].some((n) => n?.toLowerCase().includes(q))) result.set(t.id, [])
      }
    if (grouped) {
      const ranks = new Map((scopes||teams.map(t=>t.id)).map((k,i)=>[k,i]))
      return [...result].sort(([a], [b]) => (ranks.get(a) ?? teams.length) - (ranks.get(b) ?? teams.length))
    }
    return [...result]
  }, [filtered, grouped, teamFilter, byId, teams, query, batchMode, copyMode,scopes])
  const pickFromKeyboard = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && e.target === searchRef.current && !copyMode && !batchMode && query.trim()) {
      const q = query.trim().toLowerCase()
      const team = teams.find(
        (t) =>
          t.id && groups.some(([k]) => k === t.id) && [t.name, t.gameName].some((v) => v?.toLowerCase() === q),
      )
      if (team?.id) {
        e.preventDefault()
        choose({ club: team.id })
        return
      }
    }
    const rows = Array.from(
      playerListRef.current?.querySelectorAll<HTMLButtonElement>(
        '.ar-fold:not([aria-hidden=true]) [data-record-id]:enabled',
      ) || [],
    )
    if (!rows.length) return
    const index = rows.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Enter' && index < 0) {
      e.preventDefault()
      rows[0].click()
      return
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const i =
        index < 0
          ? e.key === 'ArrowUp'
            ? rows.length - 1
            : 0
          : Math.max(0, Math.min(rows.length - 1, index + (e.key === 'ArrowUp' ? -1 : 1)))
      rows[i].focus()
    }
  }

  if (loading || !restored)
    return (
      <div className="m3-page-loading">
        <span className="m3-progress" />
        {tr("正在载入档案")}
      </div>
    )

  return (
    <div className="ps-root ar-root">
      {batchMode ? (
        <BatchDesk
          players={players}
          teams={teams}
          counts={counts}
          photo={photoPath}
          selected={batchSelectedIds}
          select={setBatchSelectedIds}
          busy={batchBusy}
          close={toggleBatchMode}
          init={clubId || selected?.teamId || ''}
          target={batchTeamId}
          setTarget={setBatchTeamId}
          frame={()=>{
            const list=players.filter(p=>p.id&&batchSelectedIds.has(p.id))
            if(!list.length)return
            go(list[0]);setQueue(list.map(p=>p.id!));setCompactView('frame')
            setFilter('*');revealClub(teamKey(list[0]))
          }}
          apply={applyBatchTeam}
          remove={() => setBatchDeleteOpen(true)}
          exportFile={exportBatchPlayers}
          importFile={(f) => void importBatchPlayers(f)}
        />
      ) : (
        <>
          <aside className="ps-list" aria-label={tr("档案目录")}>
            <div className="ps-find">
              <label>
                <Icon>search</Icon>
                <input
                  ref={searchRef}
                  value={query}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setQuery('')
                    else pickFromKeyboard(e)
                  }}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    playerListRef.current?.scrollTo(0, 0)
                  }}
                  placeholder={tr("选手或队伍")}
                  aria-label={tr("搜索选手或队伍")}
                  data-tip={tr("选手、战队或 SteamID · Ctrl F")}
                />
                {query && (
                  <IconButton label={tr("清除搜索")} onClick={() => setQuery('')}>
                    <Icon>close</Icon>
                  </IconButton>
                )}
              </label>
              <div className="ar-create" ref={addMenu}>
                <IconButton
                  label={tr("新建档案")}
                  disabled={busy}
                  aria-expanded={adding}
                  onClick={() => setAdding((v) => !v)}
                >
                  <Icon>add</Icon>
                </IconButton>
                <div
                  className="ar-create-menu"
                  aria-hidden={!adding}
                  ref={(el) => {
                    if (el) el.inert = !adding
                  }}
                >
                  <button type="button" onClick={() => choose('new')}>
                    <Icon>person_add</Icon>{tr("新增选手")}
                  </button>
                  <button type="button" onClick={() => choose({ club: '' })}>
                    <Icon>add_moderator</Icon>{tr("新增队伍")}
                  </button>
                  <button type="button" onClick={() => choose('library')}>
                    <Icon>folder_managed</Icon>{tr("管理队伍")}
                  </button>
                </div>
              </div>
            </div>
            <div className="ps-filters">
              <TeamPicker
                filter
                label={tr("筛选队伍")}
                teams={teams}
                counts={counts}
                value={teamFilter}
                onChange={(id) => {
                  if (id && id !== '*' && !copyMode && !batchMode && id !== clubId)
                    choose({ club: id, filter: true })
                  else setFilter(id)
                }}
              />
              {grouped && !query && !copyMode && !batchMode && (
                <IconButton
                  label={groups.some(([id, m]) => m.length && !folded.has(id)) ? tr('全部收起') : tr('全部展开')}
                  onClick={() => {
                    const all = groups.some(([id, m]) => m.length && !folded.has(id))
                    setFolded(all ? new Set(groups.map(([id]) => id)) : new Set())
                  }}
                >
                  <Icon>
                    {groups.some(([id, m]) => m.length && !folded.has(id)) ? 'unfold_less' : 'unfold_more'}
                  </Icon>
                </IconButton>
              )}
              {teamFilter !== '*' ? (
                <IconButton label={tr("显示全部档案")} onClick={() => setFilter('*')}>
                  <Icon>close</Icon>
                </IconButton>
              ) : (
                <IconButton
                  label={ordered ? tr('按队伍分组') : tr('手动排序')}
                  aria-pressed={ordered}
                  disabled={busy || batchMode || copyMode || (clubDirty && !ordered)}
                  onClick={() => {
                    scopeTo('all')
                    setOrdered(!ordered)
                    if (!ordered && clubId)
                      setFolded(new Set(teams.flatMap((t) => (t.id && t.id !== clubId ? [t.id] : []))))
                    requestAnimationFrame(() => {
                      const list = playerListRef.current
                      if (!list) return
                      const id = clubId ? filtered.find((p) => p.teamId === clubId)?.id : selectedId
                      const node = ordered
                        ? list.querySelector('[data-current=true] .ar-head,.is-selected')
                        : id
                          ? list.querySelector('[data-record-id="' + CSS.escape(id) + '"]')
                          : null
                      list.scrollTop = 0
                      node?.scrollIntoView({ block: 'nearest' })
                    })
                  }}
                >
                  <Icon>{ordered ? 'view_agenda' : 'swap_vert'}</Icon>
                </IconButton>
              )}
              <IconButton
                label={tr("批量处理")}
                disabled={busy || copyMode}
                aria-pressed={batchMode}
                onClick={() => choose('batch')}
              >
                <Icon>checklist</Icon>
              </IconButton>
            </div>
            {!copyMode&&!ordered&&<div className="ac-tabs" aria-label={tr("战队范围")}>
              {scopeTabs.map(([k,icon,title])=><button type="button" key={k} aria-label={tr(title)} data-tip={tr(title)} aria-pressed={scope===k}
                onClick={()=>{
                  setFilter('*')
                  scopeTo(k)
                  if(k==='match')void api.getActiveMatch().then(showMatch).catch(()=>{})
                }}><Icon>{icon}</Icon></button>)}
            </div>}
            {!!queue.length&&!copyMode&&<div className="ac-queue">
              <span>{at+1} / {sameTeam.length}</span>
              <IconButton label={tr("上一位")} disabled={busy||at<=0} onClick={()=>stepPlayer(-1)}><Icon>chevron_left</Icon></IconButton>
              <IconButton label={tr("下一位")} disabled={busy||at<0||at+1>=sameTeam.length} onClick={()=>stepPlayer(1)}><Icon>chevron_right</Icon></IconButton>
              <IconButton label={tr("退出连续构图")} onClick={()=>setQueue([])}><Icon>close</Icon></IconButton>
              <button type="button" disabled={busy||at<0||(!dirty&&at+1>=sameTeam.length)}
                onClick={()=>{
                  if(!dirty)return stepPlayer(1)
                  advance.current=true;formRef.current?.requestSubmit()
                }}>
                <Icon>{dirty?'save':'skip_next'}</Icon>{dirty?at+1<sameTeam.length?tr('保存并下一位'):tr('保存'):tr('下一位')}
              </button>
            </div>}
            <Reveal open={copyMode}>
              <div className="ps-copy">
                <strong>{layoutOf(draft, kind) === 'waveFace' ? tr('波浪头像') : layoutOf(draft, kind) === 'verticalFace' ? tr('竖版头像') : tr(formats[kind][0])}{tr("构图")}</strong>
                {draft.teamId && (
                  <button type="button" onClick={chooseTeammates}>
                    {tr("同队")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setSyncTargetIds(filtered.flatMap((p) => (p.id && p.id !== draft.id ? [p.id] : [])))
                  }
                >
                  {tr("全选当前")}
                </button>
                <IconButton
                  label={tr("退出同步")}
                  onClick={() => {
                    setCopyMode(false)
                    setSyncTargetIds([])
                  }}
                >
                  <Icon>close</Icon>
                </IconButton>
                <button
                  type="button"
                  className="m3-filled-button"
                  disabled={!syncTargetIds.length || busy}
                  onClick={() => void syncConfig(kind)}
                >
                  <Icon>sync</Icon>{tr("应用到")} {syncTargetIds.length} {tr("人")}
                </button>
              </div>
            </Reveal>
            <div
              className="m3-record-list ps-records"
              ref={playerListRef}
              onKeyDown={(e) => {
                if ((e.target as HTMLElement).hasAttribute('data-record-id')) pickFromKeyboard(e)
              }}
            >
              {isNew && (
                <button className="m3-record-item is-selected" onClick={() => choose('new')}>
                  <span className="m3-record-avatar placeholder">
                    <Icon>person_add</Icon>
                  </span>
                  <span>
                    <strong>{tr("新建选手")}</strong>
                    <small>{tr("尚未保存")}</small>
                  </span>
                  <Icon>chevron_right</Icon>
                </button>
              )}
              {groups.map(([key, members]) => {
                const collapsed = grouped && folded.has(key) && !query.trim()
                const active = clubId !== null ? clubId === key : members.some((p) => p.id === selectedId)
                return (
                  <section
                    key={key}
                    aria-label={grouped ? teamName(key) : undefined}
                    className={'pt-group' + (grouped ? '' : ' flat')}
                    data-active={active}
                    data-current={!!key && key === clubId}
                    data-transfer={dragTeam===key}
                    onDragOver={e=>{
                      if(!dragging.current||!grouped||key===teamKey(dragging.current))return
                      e.preventDefault();e.dataTransfer.dropEffect='move';hoverTeam(key)
                    }}
                    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))hoverTeam(null)}}
                    onDrop={e=>{
                      const p=dragging.current
                      dragging.current=null;hoverTeam(null)
                      if(!p||!grouped||teamKey(p)===key)return
                      e.preventDefault()
                      if(busy||dirty||copyMode)return
                      flushSync(()=>go(p))
                      setCompactView('edit')
                      setDraft({...normalize(p),teamId:key})
                      flash(tr('转入')+teamName(key)+tr(' · 保存后生效'))
                    }}
                    data-closed={collapsed || !members.length}
                  >
                    {grouped && (
                      <div className="ar-head">
                        <button
                          type="button"
                          className="ar-head-main"
                          disabled={busy}
                          data-tip={key ? tr('打开 ') + teamName(key) : tr('未分配')}
                          onClick={() => {
                            if (!key || batchMode || copyMode) {
                              fold(key)
                              return
                            }
                            if (clubId === key) fold(key)
                            else choose({ club: key })
                          }}
                        >
                          <Crest team={byId.get(key)} />
                          <strong>{teamName(key)}</strong>
                          <small>{members.length}</small>
                        </button>
                        {key&&!copyMode&&<button type="button" className="ac-star" aria-label={(stars.includes(key)?tr('取消收藏 '):tr('收藏 '))+teamName(key)}
                          aria-pressed={stars.includes(key)} data-tip={stars.includes(key)?tr('取消收藏'):tr('收藏战队')}
                          onClick={()=>favorite(v=>v.includes(key)?v.filter(id=>id!==key):[key,...v])}>
                          <Icon>star</Icon></button>}
                        {members.length > 0 && !query.trim() && (
                          <button
                            type="button"
                            className="ar-chevron"
                            aria-expanded={!collapsed}
                            aria-label={(collapsed ? tr('展开 ') : tr('收起 ')) + teamName(key)}
                            onClick={() => fold(key)}
                          >
                            <Icon>expand_more</Icon>
                          </button>
                        )}
                      </div>
                    )}
                    <div
                      className="ar-fold"
                      aria-hidden={collapsed}
                      ref={(el) => {
                        if (el) el.inert = collapsed
                      }}
                    >
                      <RosterRows closed={collapsed}>
                        {()=>members.map((player, idx) => (
                          <button
                            key={player.id}
                            data-record-id={player.id}
                            draggable={grouped&&!copyMode&&!busy&&!dirty}
                            data-tip={grouped&&!copyMode&&!busy&&!dirty?tr('拖到目标战队，保存后生效'):undefined}
                            onDragStart={e=>{
                              if(!grouped||copyMode||busy||dirty)return e.preventDefault()
                              e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-mew-player',player.id||'')
                              dragging.current=player
                            }}
                            onDragEnd={()=>{dragging.current=null;hoverTeam(null)}}
                            className={`m3-record-item ${clubId === null && !isNew && selectedId === player.id && !batchMode ? 'is-selected' : ''} ${copyMode && syncTargetIds.includes(player.id || '') ? 'is-batch-selected' : ''} `}
                            data-sort-id={ordered && !batchMode && !copyMode ? player.id : undefined}
                            onPointerDown={(e) => {
                              if (ordered && !batchMode && !copyMode && !clubDirty && !busy)
                                pointerSort(e, playerListRef.current, finishPlayerDrag)
                            }}
                            onKeyDown={(e) => {
                              if (ordered && e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                                e.stopPropagation()
                                e.preventDefault()
                                const to = members[idx + (e.key === 'ArrowUp' ? -1 : 1)]
                                if (to)
                                  commitSort(
                                    playerListRef.current!,
                                    () => void finishPlayerDrag(player.id!, to.id!),
                                  )
                                e.currentTarget.scrollIntoView({ block: 'nearest' })
                              }
                            }}
                            disabled={(busy && !ordering) || (copyMode && selectedId === player.id)}
                            aria-pressed={
                              copyMode
                                ? syncTargetIds.includes(player.id || '')
                                : clubId === null && selectedId === player.id
                            }
                            onClick={() => (copyMode ? toggleTarget(player.id) : choose(player))}
                          >
                            {ordered && <span className="st-pos">{idx + 1}</span>}
                            {player.photo ? (
                              <span className="m3-record-avatar ps-crop">
                                <img
                                  loading="lazy" decoding="async"
                                  draggable={false}
                                  src={photoPath(player.photo)}
                                  alt=""
                                  style={radarStyle(player)}
                                />
                              </span>
                            ) : (
                              <span className="m3-record-avatar placeholder">
                                <Icon>person</Icon>
                              </span>
                            )}
                            <span className="pt-copy">
                              <strong>{player.displayName || player.steamId}</strong>
                              {ordered ? (
                                <small>
                                  {teamName(player.teamId)}
                                  {player.teamRole ? ' · ' + player.teamRole : ''}
                                </small>
                              ) : player.teamRole ? (
                                <small data-tip={player.teamRole}>{player.teamRole}</small>
                              ) : null}
                            </span>
                            {copyMode && (
                              <span className="m3-batch-check" aria-hidden="true">
                                <Icon>{copyMode && syncTargetIds.includes(player.id || '') ? 'check' : ''}</Icon>
                              </span>
                            )}
                            {ordered && !copyMode && !batchMode && (
                              <span className="st-handle" data-tip={tr("拖动整行 · Alt + ↑ / ↓")}>
                                <Icon>drag_indicator</Icon>
                              </span>
                            )}
                          </button>
                        ))}
                      </RosterRows>
                    </div>
                  </section>
                )
              })}
              {!groups.length && !isNew && <EmptyState icon="person_off" title={query||scope==='all'?tr('没有匹配的选手'):scope==='match'?tr('本场未选战队'):scope==='star'?tr('点星标收藏战队'):tr('暂无记录')} />}
            </div>
          </aside>

          <section
            className="ps-work"
            ref={(node) => {
              if (node) node.inert = busy || batchMode
            }}
          >
            {clubId !== null ? (
              <ArchiveTeam
                key={(clubId || 'new-team') + revision}
                team={currentClub || blankTeam}
                teams={teams}
                players={players}
                photo={photoPath}
                onPick={choose}
                onDone={(id) => {
                  setQuery('')
                  setFilter('*')
                  if (id) revealClub(id)
                  refresh(id)
                }}
                onDirty={setClubDirty}
                onBusy={setClubBusy}
                flash={flash}
              />
            ) : !hasSelection ? (
              <EmptyState
                icon="group"
                title={tr("还没有选手资料")}
                action={
                  <button className="m3-filled-button" onClick={createPlayer}>
                    <Icon>add</Icon>{tr("添加第一位选手")}
                  </button>
                }
              />
            ) : (
              <form onSubmit={save} className="ps-form" data-view={compactView} ref={formRef}>
                <div className="ps-compact">
                  <button
                    type="button"
                    aria-pressed={compactView === 'edit'}
                    onClick={() => setCompactView('edit')}
                  >
                    <Icon>badge</Icon>{tr("资料")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={compactView === 'frame'}
                    onClick={() => setCompactView('frame')}
                  >
                    <Icon>crop</Icon>{tr("构图")}
                  </button>
                  <IconButton label={tr("保存档案")} type="submit" disabled={busy || !dirty}>
                    <Icon>{dirty ? 'save' : 'check'}</Icon>
                  </IconButton>
                </div>
                <section className="ps-profile">
                  <div
                    className={
                      'ps-cover' +
                      (isPhotoDragging ? ' drag' : '') +
                      (photoDropFeedback === 'success' ? ' dropped' : '')
                    }
                    style={cover.color ? {
                      backgroundColor: 'color-mix(in oklab, ' + cover.color + ' 62%, var(--plate))',
                    } : undefined}
                    onDragEnter={(event) => {
                      event.preventDefault()
                      photoDragDepth.current++
                      setIsPhotoDragging(true)
                    }}
                    onDragOver={updatePhotoDropOrigin}
                    onDragLeave={(event) => {
                      event.preventDefault()
                      photoDragDepth.current = Math.max(0, photoDragDepth.current - 1)
                      if (!photoDragDepth.current) setIsPhotoDragging(false)
                    }}
                    onDrop={handlePhotoDrop}
                  >
                    {cover.previous && cover.previous!==cover.url && <img key={cover.previous} className="ps-watermark leaving" src={cover.previous} alt=""
                      onTransitionEnd={()=>updateCover(old=>old.previous===cover.previous?{...old,previous:''}:old)}/>}
                    {cover.url && <img key={cover.url} className="ps-watermark" src={cover.url} alt="" />}
                    <button
                      type="button"
                      className="ps-upload" data-avatar={!!(draft.waveAvatar || draft.verticalAvatar)}
                      onClick={() => inputRef.current?.click()}
                      data-tip={photoUrl ? tr('更换照片') : tr('上传照片')}
                      aria-label={tr("选择选手照片")}
                    >
                      {photoUrl ? (
                        <img src={photoUrl} alt="" />
                      ) : (
                        <span>
                          <Icon>add_a_photo</Icon>{tr("上传照片")}
                        </span>
                      )}
                    </button>
                    <input
                      hidden
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      ref={inputRef}
                      onChange={handlePhoto}
                    />
                    {draft.id && (
                      <IconButton
                        type="button"
                        label={tr("删除选手")}
                        disabled={busy}
                        onClick={() => setDeleteOpen(true)}
                      >
                        <Icon>delete</Icon>
                      </IconButton>
                    )}
                    {!isNew&&!queue.length&&sameTeam.length>1&&!copyMode&&<div className="dc-step">
                      <button type="button" aria-label={tr("上一位选手")} data-tip={tr("上一位 · Alt ←")} disabled={busy||at<=0} onClick={()=>stepPlayer(-1)}><Icon>chevron_left</Icon></button>
                      <button type="button" aria-label={tr("下一位选手")} data-tip={tr("下一位 · Alt →")} disabled={busy||at<0||at>=sameTeam.length-1} onClick={()=>stepPlayer(1)}><Icon>chevron_right</Icon></button>
                    </div>}
                    <div className="ps-sign">
                      {team?.logo && <img src={logo(team.logo)} alt={team.name} />}
                      <strong data-tip={draft.displayName}>
                        {draft.displayName || draft.demoName || (isNew ? tr('新选手') : tr('未命名'))}
                      </strong>
                      <IconButton type="button" label={tr("更换照片")} onClick={() => inputRef.current?.click()}>
                        <Icon>{photoDropFeedback === 'success' ? 'check' : 'photo_camera'}</Icon>
                      </IconButton>
                    </div>
                    <Presence>{isPhotoDragging && (
                      <div className="ps-drop">
                        <Icon>add_photo_alternate</Icon>
                      </div>
                    )}</Presence>
                  </div>
                  <div className="ps-fields">
                    {input('displayName', tr('显示名称'), 'person', tr('选手名称'))}
                    {input('steamId', 'SteamID', 'fingerprint', '7656119…')}
                    <TeamPicker
                      label={tr("所属队伍")}
                      teams={teams}
                      counts={counts}
                      value={draft.teamId || ''}
                      onChange={(teamId) => setDraft((current) => ({ ...current, teamId }))}
                    />
                    {input('teamRole', tr('职责'), 'military_tech', 'IGL / AWPer')}
                    {input('demoName', tr('Demo 名称'), 'movie', tr('游戏内名称'))}
                    {input('obsSource', tr('OBS 摄像头'), 'videocam', tr('来源名称'))}
                  </div>
                  <div className="ps-save">
                    <IconButton
                      label={tr("放弃修改")}
                      type="button"
                      disabled={!dirty || busy}
                      onClick={() => {
                        setEpoch((n) => n + 1)
                        selected ? selectPlayer(selected) : createPlayer()
                      }}
                    >
                      <Icon>restore</Icon>
                    </IconButton>
                    <button className="m3-filled-button" type="submit" disabled={busy || !dirty} data-tip="Ctrl + S">
                      <Icon>{saving ? 'progress_activity' : dirty ? 'save' : 'check'}</Icon>
                      {saving ? tr('保存中') : dirty ? tr('保存') : tr('已保存')}
                    </button>
                  </div>
                </section>
                <PlayerStudio
                  archive={{players,teams}}
                  key={epoch}
                  player={draft}
                  photo={photoUrl}
                  kind={kind}
                  setKind={(v) => {
                    localStorage.setItem('mew.archive.studio',v)
                    setKind(v)
                    setSyncTargetIds([])
                  }}
                  change={(patch) => setDraft((d) => ({ ...d, ...patch }))}
                  quick={<>
                    <button type="button" className="ac-quick" data-tip={tr("构图剪贴板")} aria-label={tr("构图剪贴板")} onClick={()=>openDrawer('clips')}><Icon>content_paste</Icon></button>
                    <button type="button" className="ac-quick" data-tip={tr("HUD 全景预览")} aria-label={tr("HUD 全景预览")} onClick={()=>openDrawer('preview')}><Icon>fullscreen</Icon></button>
                  </>}
                  sync={
                    <button
                      type="button"
                      className="ps-sync"
                      disabled={!draft.id || busy}
                      onClick={() => {
                        setBatchMode(false)
                        setBatchSelectedIds(new Set())
                        setSyncTargetIds([])
                        setCopyMode(!copyMode)
                      }}
                      aria-pressed={copyMode}
                    >
                      <Icon>content_copy</Icon>{tr("同步")}
                    </button>
                  }
                />
              </form>
            )}
          </section>
        </>
      )}
      <ConfirmDialog
        open={!!pending}
        title={tr("放弃未保存的修改？")}
        description={clubId !== null ? currentClub?.name || tr('新队伍') : draft.displayName || tr('新选手')}
        confirmLabel={tr("放弃修改")}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) go(pending)
          setPending(null)
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={tr("删除选手档案？")}
        description={tr('“{0}”的档案和照片关联将永久删除。',draft.displayName || draft.steamId)}
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void remove()}
      />
      <ConfirmDialog
        open={batchDeleteOpen}
        title={tr("删除 {0} 份选手档案？",batchSelectedIds.size)}
        description={<>{tr("将删除所选档案和照片文件，无法撤销。")}</>}
        confirmLabel={tr("删除所选")}
        busy={batchBusy}
        onCancel={() => setBatchDeleteOpen(false)}
        onConfirm={() => void deleteBatchPlayers()}
      />
      <Presence>{library && (
        <TeamLibrary
          teams={teams}
          counts={counts}
          onClose={() => setLibrary(false)}
          onUpdate={() => refresh(clubId)}
          onOpen={(t) => {
            setLibrary(false)
            setFilter('*')
            go({ club: t.id! })
          }}
        />
      )}</Presence>
      <Presence>{drawer==='clips'&&<FramingShelf player={draft} kind={kind}
        apply={patch=>{setDraft(d=>({...d,...patch}));setEpoch(n=>n+1)}} close={()=>openDrawer(null)}/>}</Presence>
      <Presence>{drawer==='preview'&&<PlayerScreen player={draft} src={photoUrl} kind={kind} close={()=>openDrawer(null)}/>}</Presence>
      <PageNotice notice={notice} />
    </div>
  )
}
