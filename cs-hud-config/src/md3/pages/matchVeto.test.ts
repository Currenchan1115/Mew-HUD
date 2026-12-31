import {describe,expect,it} from 'vitest'
import {createMaps,seriesFromVeto,validateVeto,vetoFromSeries,type VetoStep} from './matchVeto'
const picks:VetoStep[]=[
  {action:'ban',team:'teamA',mapName:'de_dust2'},
  {action:'pick',team:'teamA',mapName:'de_ancient'},
  {action:'pick',team:'teamB',mapName:'de_mirage'},
  {action:'decider',team:'',mapName:'de_anubis'},
]
describe('series veto',()=>{
  it('validates names, team assignment, duplicates and decider placement',()=>{
    expect(validateVeto(picks,3)).toBe('')
    expect(validateVeto(picks,5)).toBeTruthy()
    expect(validateVeto(picks,1)).toBeTruthy()
    expect(validateVeto([{...picks[0],mapName:'Mirage'},...picks],3)).toBeTruthy()
    expect(validateVeto([{...picks[1],team:''}],3)).toBeTruthy()
    expect(validateVeto([...picks,picks[0]],3)).toBeTruthy()
    expect(validateVeto([{...picks[0],mapName:'  '}],3)).toBeTruthy()
  })
  it('retains scores and current map identity while reordering',()=>{
    const maps=createMaps('BO3')
    maps[1]={...maps[1], mapName:'de_ancient', scoreA:13, scoreB:9}
    maps[0]={...maps[0], mapName:'de_mirage', scoreA:11, scoreB:13}
    const result=seriesFromVeto(picks,maps,0)!
    expect(result.currentMapIndex).toBe(1)
    expect(result.maps.map(m=>[m.id,m.scoreA,m.scoreB])).toEqual([['map-2',13,9],['map-1',11,13],['map-3',0,0]])
    expect(vetoFromSeries(result.maps)).toEqual(picks.slice(1))
    expect(maps[0].pickedBy).toBe('')
  })
  it('does not assign the old score to a replacement map or accept incomplete picks',()=>{
    const maps=createMaps('BO3')
    maps[0]={...maps[0], mapName:'de_nuke',scoreA:13,scoreB:11}
    expect(seriesFromVeto(picks,maps,0)?.maps[0].scoreA).toBe(0)
    expect(seriesFromVeto(picks.slice(0,-1),maps,0)).toBeNull()
    expect(seriesFromVeto([picks[3]],createMaps('BO1'),0)?.maps[0].pickedBy).toBe('decider')
  })
  it('keeps sort IDs unique after a shortened series expands again',()=>{
    const maps=createMaps('BO5')
    const ids=createMaps('BO5',maps.slice(2)).map(m=>m.id)
    expect(new Set(ids).size).toBe(5)
  })
})
