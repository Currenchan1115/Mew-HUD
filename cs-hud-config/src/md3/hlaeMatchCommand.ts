import type { LivePlayer, Match, Player, Team } from '../api/client'
import type { SettingsModel, TeamColorMode, TeamPaletteStyle } from './settings/model'
import { canon } from './lineup'
import '../../../hud/js/hct-team-theme-source.js'

export type HlaeColorPair = { ct: string; t: string }

type Source = {
  mode: TeamColorMode
  style: TeamPaletteStyle
  ct?: string
  t?: string
  ctLogo?: string
  tLogo?: string
  ctIsTeamB: boolean
}
type Role = 'light' | 'glow' | 'crest' | 'smoke' | 'soft'
type Palette = { broadcast: Record<Role|'dark'|'panel'|'water'|'base', string>; secondarySource?: string | null }
type Theme = { resolvePair: (input: Source) => Promise<{ct: Palette, t: Palette}> }
const theme = (globalThis as typeof globalThis & {UmaHctTeamTheme:Theme}).UmaHctTeamTheme

// Match the HUD's binding vote, independent of fixed screen positions.
export function matchTeamASide(players: Player[], live: LivePlayer[], match: Match, manual: boolean) {
  let votes = 0, bound = false
  if (match.teamA && match.teamB && live.length) {
    const ids = new Map(players.filter(p => p.steamId).map(p => [canon(p.steamId), p.teamId]))
    const names = new Map(players.filter(p => !canon(p.steamId) && p.demoName).map(p => [p.demoName!.toLowerCase(), p.teamId]))
    for (const row of live) {
      const id = canon(row.steamid)
      const team = ids.has(id) ? ids.get(id) : names.get(row.name?.toLowerCase() || '')
      if (team !== match.teamA && team !== match.teamB) continue
      bound = true
      if (row.team === 'CT' || row.team === 'T') votes += (team === match.teamA ? 1 : -1) * (row.team === 'CT' ? 1 : -1)
    }
  }
  return (bound ? votes < 0 : manual) ? 'T' : 'CT'
}

function logoUrl(logo?: string) {
  if (!logo || /^(https?:|data:)/i.test(logo)) return logo
  return 'http://localhost:3000' + (logo.startsWith('/') ? logo : '/team-logos/' + encodeURIComponent(logo))
}

export function hlaeSource(hud: SettingsModel['hud'], ct?: Team, t?: Team, swapped = false): Source {
  const mode = hud.teamColorMode
  const style = mode === 'team' ? hud.teamPaletteStyle : 'mew'
  const seed = (team?: Team & {color?:string}) => team?.primaryColor || team?.color
  return {
    mode, style, ctIsTeamB: mode === 'team' && swapped,
    ct: mode === 'custom' ? hud.customCtThemeColor : mode === 'team' ? seed(ct) : undefined,
    t: mode === 'custom' ? hud.customTThemeColor : mode === 'team' ? seed(t) : undefined,
    ctLogo: style === 'mew' ? undefined : logoUrl(ct?.logo),
    tLogo: style === 'mew' ? undefined : logoUrl(t?.logo),
  }
}

export async function resolveTeamSwatches(source: Source) {
  // A portable installation may listen on a different port. Keep external URLs untouched.
  const getPort=globalThis.window?.umaAPI?.localServerPort
  const port=getPort && (source.ctLogo || source.tLogo) ? await getPort().catch(()=>null) : null
  const local=(url?:string)=>port?url?.replace(/^http:\/\/localhost:3000\//,'http://127.0.0.1:'+port+'/'):url
  return theme.resolvePair({...source,ctLogo:local(source.ctLogo),tLogo:local(source.tLogo)})
}

export async function resolveHlaeColors(source: Source) {
  if(source.mode==='default')return {
    death:{ct:'#7c8df5',t:'#e36c81'},glow:{ct:'#287bf9',t:'#ed6062'},
    trails:{ct:'#61a9ff',t:'#ff998c'},smokes:{ct:'#94c4ff',t:'#ffa69e'},teamid:{ct:'#95caff',t:'#ffb6a7'}
  }
  const {ct,t} = await resolveTeamSwatches(source)
  const pair = (key: Role) => ({ct:ct.broadcast[key], t:t.broadcast[key]})
  return { death: pair('light'), glow: pair('glow'), trails: pair('crest'), smokes: pair('smoke'), teamid: pair('soft') }
}
export type HlaeColors = Awaited<ReturnType<typeof resolveHlaeColors>>

const hlaeConsoleName = (value: string) => String(value || '')
  .replace(/[\r\n;]/g, ' ')
  .replace(/\\/g, '\\\\')
  .replace(/"/g, '\\"')
  .trim()

const hexToRgb = (value: string) => {
  const hex = /^#?([0-9a-f]{6})$/i.exec(value || '')?.[1] || '7c8df5'
  return [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16)).join(' ')
}
const hexToRgba = (value: string) => hexToRgb(value) + ' 255'

export function createHlaeVisualCommands(colors: HlaeColors) {
  const roles = ['glow','trails','smokes','teamid'] as const
  return roles.flatMap(role => (['ct','t'] as const).map(side => {
    const format = role === 'smokes' ? hexToRgb : hexToRgba
    return `mirv_colors ${role} ${side} ${format(colors[role][side])}`
  })).join('; ')
}

export const createHlaeMatchCommand = (players: Player[], livePlayers: LivePlayer[], match: Match, colors: HlaeColorPair, session: Player[] = []) => {
  const matchTeamIds = new Set([match.teamA, match.teamB].filter(Boolean))
  const matchPlayers = players.filter(player => player.teamId && matchTeamIds.has(player.teamId))
  const rosterPlayers = matchPlayers.filter(player => /^\d{10,20}$/.test(player.steamId || ''))
  const overrides = new Map(session.map(p=>[canon(p.steamId),p]))
  const liveBoundPlayers = livePlayers.flatMap(livePlayer => {
    const liveSteamId = canon(livePlayer.steamid)
    if (!/^\d{10,20}$/.test(liveSteamId)) return []
    const liveName = String(livePlayer.name || '').trim().toLocaleLowerCase()
    const player = overrides.get(liveSteamId)
      || matchPlayers.find(item => canon(item.steamId) === liveSteamId)
      || players.find(item => canon(item.steamId) === liveSteamId)
      || matchPlayers.find(item => {
      if (!liveName || canon(item.steamId)) return false
      return [item.demoName, item.displayName].some(name => String(name || '').trim().toLocaleLowerCase() === liveName)
    })
    return player ? [{ player, steamId: liveSteamId }] : []
  })
  // Once GSI reports a roster, it is the source of truth. Do not resurrect
  // bench/stale XUIDs merely because none of the current players is mapped yet.
  const sourcePlayers = livePlayers.length
    ? liveBoundPlayers
    : rosterPlayers.map(player => ({ player: overrides.get(canon(player.steamId)) || player, steamId: player.steamId }))
  const mappedPlayers = sourcePlayers.filter((item, index, all) => all.findIndex(candidate => candidate.steamId === item.steamId) === index)

  const commands = [
    ...(matchTeamIds.size ? ['cl_draw_only_deathnotices 1'] : []),
    `mirv_deathmsg colors ct ${hexToRgba(colors.ct)}`,
    `mirv_deathmsg colors t ${hexToRgba(colors.t)}`,
    ...mappedPlayers.map(({ player, steamId }) => `mirv_replace_name byXuid add x${steamId} "${hlaeConsoleName(player.displayName || player.demoName || steamId)}"`),
  ]
  return { command: commands.join('; '), playerCount: mappedPlayers.length }
}
