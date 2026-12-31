import { tr } from '../i18n'
async function localBase() {
  const port = globalThis.window?.umaAPI?.localServerPort
  if (!port) return 'http://localhost:3000'
  const bound = await port()
  if (!bound) throw new Error(tr('本地服务尚未连接'))
  return 'http://127.0.0.1:' + bound
}

interface Team {
  id?: string; name: string; gameName?: string; logo?: string; primaryColor?: string; iglPlayerId?: string
}
interface Player {
  sessionBaseId?: string
  sessionKind?: 'custom'|'layout'|'prepared'
  id?: string; steamId: string; demoName?: string; displayName: string; teamRole?: string
  teamId?: string; photo?: string; photoCenter?: string
  photoOffX?: number; photoOffY?: number; photoZoom?: number
  radarFaceOffX?: number; radarFaceOffY?: number; radarFaceIW?: number; radarFaceIH?: number
  radarOffX?: number; radarOffY?: number; radarIW?: number; radarIH?: number
  verticalAvatar?: boolean
  verticalFaceOffX?: number; verticalFaceOffY?: number; verticalFaceIW?: number; verticalFaceIH?: number
  waveAvatar?: boolean
  waveFaceOffX?: number; waveFaceOffY?: number; waveFaceIW?: number; waveFaceIH?: number
  waveOffX?: number; waveOffY?: number; waveIW?: number; waveIH?: number
  sideOffX?: number; sideOffY?: number; sideIW?: number; sideIH?: number
  verticalOffX?: number; verticalOffY?: number; verticalIW?: number; verticalIH?: number
  centerOffX?: number; centerOffY?: number; centerIW?: number; centerIH?: number
  obsSource?: string
}
interface MatchMap {
  id: string; mapName: string; pickedBy: 'teamA' | 'teamB' | 'decider' | ''
  scoreA: number; scoreB: number
}
interface Match {
  veto?: {mapName:string; action:'ban'|'pick'|'decider'; team:'teamA'|'teamB'|''}[]
  id?: string; teamA?: string; teamB?: string; format?: string
  startTime?: string; eventName?: string; eventStage?: string; eventDay?: string; eventIcon?: string; eventAd?: string; eventAds?: string[]
  maps?: MatchMap[]; currentMapIndex?: number
}
interface TeamIntroProject {
  teamId: string
  eventLabel?: string
  playerOrder: string[]
  assets: Record<string, string[]>
  document?: IntroDocument
  timing?: {
    bpm: number
    offsetMs: number
  }
  updatedAt?: string
}
interface IntroKeyframe {
  time: number
  value: number | string
  easing?: 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out'
}
interface IntroLayer {
  id: string
  name: string
  type: 'text' | 'rect' | 'image'
  visible: boolean
  locked: boolean
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  fill: string
  text?: string
  fontSize?: number
  fontFamily?: string
  fontWeight?: number
  image?: string
  fit?: 'contain' | 'cover'
  keyframes?: Record<string, IntroKeyframe[]>
}
interface IntroScene {
  id: string
  name: string
  start: number
  duration: number
  background: string
  layers: IntroLayer[]
}
interface IntroDocument {
  version: number
  width: 1920
  height: 1080
  fps: 30 | 60
  duration: number
  scenes: IntroScene[]
}
type StoredMatch = Match & { id: string }
interface LivePlayer {
  steamid?: string; name?: string; team?: string; observerSlot?: number; isAlive?: boolean
}
interface LiveState {
  timeout?:{active?:boolean;team?:string;phase?:string}
  _timestamp?: number
  sessionRevision?: number
  _updateCount?: number; map?: { name?: string; phase?: string }
  teams?: { CT?: { score?: number }; T?: { score?: number } }
  players?: LivePlayer[]
}
export type TipKind = 'news'|'stats'|'player'|'tactic'
export type TipCopy = {id:string;title:string;body:string;kind:TipKind;seconds:number}
export type TipStatus = {cue:number;remaining:number;outputs:number;pending:number;insights:TipCopy[]}
interface AIAnalysisSnapshot {
  schemaVersion: number
  generatedAt: string
  source: string
  collection?: { status: 'waiting' | 'collecting' | 'complete'; startedAt: string | null }
  dataCompleteness: number
  match: { event: string; map: string; phase: string; segment: string; currentRound: number; roundsPlayed: number }
  teams: Record<'CT' | 'T', { name: string; score: number }>
  players: Array<Record<string, string | number | null>>
  recentRounds: Array<{ round: number; winner: 'CT' | 'T'; reason: string; score: string }>
  limitations: string[]
}

async function req(url: string, opts?: RequestInit) {
  const r = await fetch(await localBase() + url, { headers: { 'Content-Type': 'application/json' }, ...opts })
  if (!r.ok) {
    const text = await r.text()
    let detail = text
    try {
      const {error} = JSON.parse(text)
      if (typeof error === 'string') detail = error
    } catch { /* Some service failures return plain text. */ }
    throw new Error(tr(detail))
  }
  return r.json()
}

type Cache<T> = { value?: T; pending?: Promise<T> }

const playersCache: Cache<Player[]> = {}
const teamsCache: Cache<Team[]> = {}
const matchesCache: Cache<StoredMatch[]> = {}
const activeMatchCache: Cache<Match> = {}

function cached<T>(store: Cache<T>, url: string): Promise<T> {
  if (store.value !== undefined) return Promise.resolve(store.value)
  if (store.pending) return store.pending
  const pending: Promise<T> = req(url, {signal:AbortSignal.timeout(8000)}).then((value:T) => {
    if (pending !== store.pending) return cached(store, url)
    store.value = value
    return value
  }).finally(() => {
    if (pending === store.pending) store.pending = undefined
  })
  store.pending = pending
  return pending
}

function replaceById<T extends { id?: string }>(items: T[] | undefined, value: T) {
  if (!items) return undefined
  const index = items.findIndex(item => item.id === value.id)
  if (index < 0) return [...items, value]
  const next = [...items]
  next[index] = value
  return next
}

export const api = {
  sessionPlayers: (matchId:string):Promise<Player[]> => req('/api/session-players?matchId='+encodeURIComponent(matchId)),
  sessionEdit: (steam:string,data: {matchId:string;name:string;teamId?:string;baseId?:string;rebind?:boolean;patch:Partial<Player>;image?:string}):Promise<Player[]> =>
    req('/api/session-players/'+encodeURIComponent(steam),{method:'PUT',body:JSON.stringify(data)}),
  sessionReset: (steam:string,matchId:string):Promise<Player[]> =>
    req('/api/session-players/'+encodeURIComponent(steam),{method:'DELETE',body:JSON.stringify({matchId})}),
  getLive2DModels: (): Promise<Array<{ id: string; label: string; motions: string[]; expressions: string[] }>> => req('/api/live2d/models'),
  // Teams
  getTeams: (): Promise<Team[]> => cached(teamsCache, '/api/teams'),
  peekTeams: () => teamsCache.value,
  addTeam: async (data: Team): Promise<Team> => {
    const saved = await req('/api/teams', { method: 'POST', body: JSON.stringify(data) })
    teamsCache.pending = undefined
    teamsCache.value = replaceById(teamsCache.value, saved)
    return saved
  },
  reorderTeams: async (ids: string[]): Promise<Team[]> => {
    const saved = await req('/api/teams/reorder', { method: 'PUT', body: JSON.stringify({ ids }) })
    teamsCache.pending = undefined
    teamsCache.value = saved
    return saved
  },
  updateTeam: async (id: string, data: Partial<Team>): Promise<Team> => {
    const saved = await req('/api/teams/' + id, { method: 'PUT', body: JSON.stringify(data) })
    teamsCache.pending = undefined
    teamsCache.value = replaceById(teamsCache.value, saved)
    return saved
  },
  batchUpdateTeams: async (ids: string[], updates: Pick<Team, 'primaryColor'>): Promise<Team[]> => {
    const saved = await req('/api/teams/batch', { method: 'POST', body: JSON.stringify({ ids, updates }) })
    teamsCache.pending = undefined
    teamsCache.value = saved
    return saved
  },
  batchDeleteTeams: async (ids: string[]): Promise<Team[]> => {
    const saved = await req('/api/teams/batch', { method: 'POST', body: JSON.stringify({ action: 'delete', ids }) })
    teamsCache.pending = undefined
    teamsCache.value = saved
    playersCache.pending = undefined
    playersCache.value = undefined
    return saved
  },
  importTeams: async (records: Team[]): Promise<Team[]> => {
    const saved = await req('/api/teams/batch', { method: 'POST', body: JSON.stringify({ action: 'import', records }) })
    teamsCache.pending = undefined
    teamsCache.value = saved
    return saved
  },
  deleteTeam: async (id: string) => {
    const result = await req('/api/teams/' + id, { method: 'DELETE' })
    playersCache.pending = undefined
    playersCache.value = undefined
    teamsCache.pending = undefined
    if (teamsCache.value) teamsCache.value = teamsCache.value.filter(team => team.id !== id)
    return result
  },
  uploadTeamLogo: (base64: string): Promise<{ filename: string }> =>
    req('/api/team-logo', { method: 'POST', body: JSON.stringify({ image: base64 }) }),
  uploadEventIcon: (base64: string): Promise<{ filename: string }> =>
    req('/api/event-icon', { method: 'POST', body: JSON.stringify({ image: base64 }) }),
  uploadEventAd: (base64: string): Promise<{ filename: string }> =>
    req('/api/event-ad', { method: 'POST', body: JSON.stringify({ image: base64 }) }),
  // Players
  getPlayers: (): Promise<Player[]> => cached(playersCache, '/api/players'),
  peekPlayers: () => playersCache.value,
  refreshPlayers: async (): Promise<Player[]> => {
    const list = await req('/api/players')
    playersCache.pending = undefined
    playersCache.value = list
    return list
  },
  addPlayer: async (data: Player): Promise<Player> => {
    const saved = await req('/api/players', { method: 'POST', body: JSON.stringify(data) })
    playersCache.pending = undefined
    playersCache.value = replaceById(playersCache.value, saved)
    return saved
  },
  reorderPlayers: async (ids: string[]): Promise<Player[]> => {
    const saved = await req('/api/players/reorder', { method: 'PUT', body: JSON.stringify({ ids }) })
    playersCache.pending = undefined
    playersCache.value = saved
    return saved
  },
  updatePlayer: async (id: string, data: Player): Promise<Player> => {
    const saved = await req('/api/players/' + id, { method: 'PUT', body: JSON.stringify(data) })
    playersCache.pending = undefined
    playersCache.value = replaceById(playersCache.value, saved)
    return saved
  },
  linkRoster: async (matchId:string,live:boolean,links:{id:string;steam:string;previous:string;side:string;owners:string[];replaceSession?:boolean}[]):Promise<Player[]> => {
    const r=await fetch(await localBase()+'/api/players/link-roster',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({matchId,live,links})})
    const data=await r.json().catch(()=>null)
    if(!r.ok||!Array.isArray(data))throw new Error(r.status===409&&typeof data?.error==='string'?tr(data.error):tr('保存失败，请检查本地服务和档案'))
    playersCache.pending = undefined
    playersCache.value =data
    return data
  },
  batchUpdatePlayers: async (ids: string[], updates: Pick<Player, 'teamId'>): Promise<Player[]> => {
    const saved = await req('/api/players/batch', { method: 'POST', body: JSON.stringify({ ids, updates }) })
    playersCache.pending = undefined
    playersCache.value = saved
    return saved
  },
  batchDeletePlayers: async (ids: string[]): Promise<Player[]> => {
    const saved = await req('/api/players/batch', { method: 'POST', body: JSON.stringify({ action: 'delete', ids }) })
    playersCache.pending = undefined
    playersCache.value = saved
    return saved
  },
  importPlayers: async (records: Player[]): Promise<Player[]> => {
    const saved = await req('/api/players/batch', { method: 'POST', body: JSON.stringify({ action: 'import', records }) })
    playersCache.pending = undefined
    playersCache.value = saved
    return saved
  },
  deletePlayer: async (id: string) => {
    const result = await req('/api/players/' + id, { method: 'DELETE' })
    playersCache.pending = undefined
    if (playersCache.value) playersCache.value = playersCache.value.filter(player => player.id !== id)
    return result
  },
  uploadPhoto: async (base64: string, playerId: string): Promise<{ filename: string; url: string }> =>
    req('/api/players/upload', { method: 'POST', body: JSON.stringify({ image: base64, playerId }) }),
  // Team intro projects
  getTeamIntros: (): Promise<TeamIntroProject[]> => req('/api/team-intros').catch(() => []),
  updateTeamIntro: (teamId: string, data: TeamIntroProject): Promise<TeamIntroProject> =>
    req('/api/team-intros/' + encodeURIComponent(teamId), { method: 'PUT', body: JSON.stringify(data) }),
  uploadTeamIntroPhoto: (base64: string, teamId: string, playerId: string, slot: number): Promise<{ filename: string; url: string }> =>
    req('/api/team-intros/upload', { method: 'POST', body: JSON.stringify({ image: base64, teamId, playerId, slot }) }),
  deleteTeamIntroPhoto: (filename: string): Promise<{ success: boolean }> =>
    req('/api/team-intros/assets/' + encodeURIComponent(filename), { method: 'DELETE' }),
  // Matches
  getActiveMatch: (): Promise<Match> => cached(activeMatchCache, '/api/match'),
  refreshActiveMatch: async (): Promise<Match> => {
    const match = await req('/api/match')
    activeMatchCache.pending = undefined
    activeMatchCache.value = match
    return match
  },
  peekActiveMatch: () => activeMatchCache.value,
  getMatches: (): Promise<StoredMatch[]> => cached(matchesCache, '/api/matches'),
  peekMatches: () => matchesCache.value,
  addMatch: async (data: Match,activate=true): Promise<StoredMatch> => {
    const saved = await req(activate?'/api/matches':'/api/matches?activate=0', { method: 'POST', body: JSON.stringify(data) })
    matchesCache.pending = undefined
    matchesCache.value = replaceById(matchesCache.value, saved)
    if(activate){activeMatchCache.pending = undefined;activeMatchCache.value = saved}
    return saved
  },
  activateMatch: async (data: Match): Promise<Match> => {
    const saved = await req('/api/matches/' + encodeURIComponent(data.id || '') + '/activate', {method:'POST'})
    activeMatchCache.pending = undefined
    activeMatchCache.value = saved
    return saved
  },
  updateMatch: async (id: string, data: Match): Promise<StoredMatch> => {
    const saved = await req('/api/matches/' + id, { method: 'PUT', body: JSON.stringify(data) })
    matchesCache.pending = undefined
    matchesCache.value = replaceById(matchesCache.value, saved)
    if (activeMatchCache.value?.id === id) activeMatchCache.value = saved
    return saved
  },
  deleteMatch: async (id: string) => {
    const result = await req('/api/matches/' + id, { method: 'DELETE' })
    if (matchesCache.value) matchesCache.value = matchesCache.value.filter(match => match.id !== id)
    return result
  },
  overviewSnapshot: (): Promise<LiveState & {activeMatch: Match}> =>
    req('/api/live-state?includeMatch=1',{signal:AbortSignal.timeout(6000)}),
  getLiveState: (): Promise<LiveState> => req('/api/live-state'),
  getAIAnalysisData: (): Promise<AIAnalysisSnapshot> => req('/api/ai-analysis/data'),
  tipsStatus: ():Promise<TipStatus> => req('/api/ai-analysis/status'),
  controlTips: (action:'next'|'stop',cue:number):Promise<TipStatus> =>
    req('/api/ai-analysis/control', {method:'POST',body:JSON.stringify({action,cue})}),
  publishAIInsights: (insights: TipCopy[]): Promise<TipStatus & { success: boolean; published: number }> =>
    req('/api/ai-analysis/publish', { method: 'POST', body: JSON.stringify({ insights }) }),
  // Status
  cs2Path: ():Promise<{found:boolean;alreadyInstalled:boolean;paths?:string[]}> => req('/api/cs2-path',{signal:AbortSignal.timeout(4500)}),
  installGsi: ():Promise<{success:boolean;error?:string;errorEn?:string}> => req('/api/install-cfg',{method:'POST',body:'{}'}),
  getStatus: () => req('/api/status',{signal:AbortSignal.timeout(3500)}).catch(() => null),
  prefetchDashboardData: () => Promise.allSettled([
    cached(playersCache, '/api/players'),
    cached(teamsCache, '/api/teams'),
    cached(matchesCache, '/api/matches'),
    cached(activeMatchCache, '/api/match'),
  ]),
}

export type { Team, Player, Match, MatchMap, LivePlayer, LiveState, AIAnalysisSnapshot, TeamIntroProject, IntroDocument, IntroScene, IntroLayer, IntroKeyframe }
