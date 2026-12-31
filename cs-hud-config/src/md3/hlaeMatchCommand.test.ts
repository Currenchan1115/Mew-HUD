import { describe, expect, it } from 'vitest'
import { createHlaeMatchCommand, createHlaeVisualCommands, hlaeSource, matchTeamASide, resolveHlaeColors } from './hlaeMatchCommand'
import { SETTINGS_DEFAULTS } from './settings/model'

describe('createHlaeMatchCommand', () => {
  const match = { teamA: 'team-a', teamB: 'team-b' }
  const colors = { ct: '#112233', t: '#445566' }

  it('uses the current GSI XUID for a name-only profile', () => {
    const result = createHlaeMatchCommand([
      { id: 'alice', teamId: 'team-a', steamId: '', demoName: 'Alice', displayName: 'ALICE' },
    ], [
      { steamid: '76561198000000999', name: 'Alice', team: 'CT' },
    ], match, colors)

    expect(result.command).toContain('mirv_replace_name byXuid add x76561198000000999 "ALICE"')
    expect(result.command).not.toContain('x76561198000000001')
    expect(result.playerCount).toBe(1)
  })

  it('ignores a conflicting SteamID even if the player has the same nickname', () => {
    const old = {id:'old',teamId:'team-a',steamId:'76561198000000001',demoName:'NiKo',displayName:'Niko'}
    const live = [{steamid:'76561198000000999',name:'NiKo',team:'T'}]
    expect(createHlaeMatchCommand([old],live,match,colors).playerCount).toBe(0)
    expect(matchTeamASide([old],live,match,false)).toBe('CT')
  })

  it('uses the effective session name once, then the exact archive after a reset', () => {
    const steamId = '76561198000000999'
    const player = {id:'a',teamId:'team-b',steamId,displayName:'Tae'}
    const live = [{steamid:steamId,name:'NiKo',team:'T'}]
    const temp = [{steamId,displayName:'TEMP'}, {steamId:'slot-T-2',displayName:'Standby'}]
    const result = createHlaeMatchCommand([player],live,match,colors,temp)
    expect(result.playerCount).toBe(1)
    expect(result.command).toContain('x'+steamId+' "TEMP"')
    expect(result.command).not.toContain('Tae')
    expect(createHlaeMatchCommand([player],live,match,colors).command).toContain('x'+steamId+' "Tae"')
    expect(createHlaeMatchCommand([],live,{},colors,temp).playerCount).toBe(1)
  })

  it('does not fall back to a stale roster when GSI reports a different live roster', () => {
    const result = createHlaeMatchCommand([
      { id: 'alice', teamId: 'team-a', steamId: '76561198000000001', demoName: 'Alice', displayName: 'ALICE' },
    ], [
      { steamid: '76561198000000999', name: 'New player', team: 'CT' },
    ], match, colors)

    expect(result.playerCount).toBe(0)
    expect(result.command).not.toContain('mirv_replace_name byXuid add')
  })

  it('uses the in-match profile when another team has a duplicate SteamID', () => {
    const result = createHlaeMatchCommand([
      { id: 'other-team', teamId: 'other-team', steamId: '76561198000000001', demoName: 'Elsewhere', displayName: 'ELSEWHERE' },
      { id: 'alice', teamId: 'team-a', steamId: '76561198000000001', demoName: 'Alice', displayName: 'ALICE' },
    ], [
      { steamid: '76561198000000001', name: 'Alice', team: 'CT' },
    ], match, colors)

    expect(result.command).toContain('mirv_replace_name byXuid add x76561198000000001 "ALICE"')
    expect(result.command).not.toContain('ELSEWHERE')
    expect(result.playerCount).toBe(1)
  })
})

describe('broadcast colors in HLAE', () => {
  const a = {name:'A',primaryColor:'#ec8a18'}, b = {name:'B',primaryColor:'#09c9e4'}
  const hud = SETTINGS_DEFAULTS.hud
  it('uses the original fixed colors without sampling logos',async()=>{
    const fixed=await resolveHlaeColors(hlaeSource(hud,a,b))
    expect(fixed.death).toEqual({ct:'#7c8df5',t:'#e36c81'})
    expect(fixed.glow).toEqual({ct:'#287bf9',t:'#ed6062'})
  })
  it('keeps faction colors fixed and moves team colors at halftime', async () => {
    for (const teamColorMode of ['default','team','custom'] as const) {
      const settings = {...hud,teamColorMode,customCtThemeColor:'#ffaa00'}
      const first = await resolveHlaeColors(hlaeSource(settings,a,b))
      const next = await resolveHlaeColors(hlaeSource(settings,b,a,true))
      expect(first.glow.ct).toBe(teamColorMode === 'team' ? next.glow.t : next.glow.ct)
      expect(first.death.ct).toBe(teamColorMode === 'team' ? next.death.t : next.death.ct)
      expect(first.smokes.ct).not.toBe(first.glow.ct)
      const commands = createHlaeVisualCommands(first).split('; ')
      expect(commands).toHaveLength(8)
      for (const cmd of commands) {
        expect(cmd.split(' ')).toHaveLength(cmd.includes('smokes') ? 6 : 7)
        if (!cmd.includes('smokes')) expect(cmd.endsWith(' 255')).toBe(true)
      }
    }
  })
  it('prefers match bindings to manual swaps', () => {
    const match = {teamA:'a',teamB:'b'}
    const players = [{teamId:'a',steamId:'76561198000000001',displayName:'A'}]
    expect(matchTeamASide(players,[],match,true)).toBe('T')
    expect(matchTeamASide(players,[{team:'CT',steamid:players[0].steamId,name:'A'}],match,true)).toBe('CT')
    expect(matchTeamASide(players,[{team:'T',steamid:players[0].steamId,name:'A'}],match,false)).toBe('T')
  })
})
