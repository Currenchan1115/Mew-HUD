import { tr } from '../../i18n'
import type { MatchMap } from '../../api/client'

export type VetoStep = {
  mapName: string
  action: 'ban' | 'pick' | 'decider'
  team: 'teamA' | 'teamB' | ''
}

export const mapKey = (value: string) => value.trim().replace(/^de_/i, '').toLowerCase()

export function validateVeto(steps: VetoStep[], slots: number) {
  if (steps.length > 32) return tr('最多记录 32 步')
  const names = new Set<string>()
  let count = 0
  for (const [i, step] of steps.entries()) {
    const key = mapKey(step.mapName)
    if (!key) return tr('请选择地图')
    if (names.has(key)) return tr('同一张地图不能重复禁选')
    names.add(key)
    if (step.action === 'decider') {
      if (i !== steps.length - 1) return tr('决胜图必须放在最后')
    } else if (!step.team) return tr('请选择队伍')
    if (step.action !== 'ban') count++
  }
  if (count > slots) return tr('选图数量已超过赛制')
  if (steps.some(s => s.action === 'decider') && count < slots) return tr('请先补齐双方选图')
  return ''
}

export function seriesFromVeto(steps: VetoStep[], maps: MatchMap[], current: number) {
  const picks = steps.filter(s => s.action !== 'ban')
  if (validateVeto(steps, maps.length) || picks.length !== maps.length) return null
  const byName = new Map(maps.map(m => [mapKey(m.mapName), m]))
  const reserved = new Set(picks.map(s => byName.get(mapKey(s.mapName))?.id))
  const unused = maps.filter(m => !reserved.has(m.id))
  const ordered = picks.map(s => {
    const old = byName.get(mapKey(s.mapName))
    const map = old || { id: unused.shift()!.id, mapName:s.mapName, scoreA:0, scoreB:0 }
    const pickedBy: MatchMap['pickedBy'] = s.action === 'decider' ? 'decider' : s.team
    return { ...map, pickedBy }
  })
  const selected = ordered.findIndex(m => mapKey(m.mapName) === mapKey(maps[current]?.mapName || ''))
  return {maps:ordered, currentMapIndex:Math.max(0, selected)}
}

export function vetoFromSeries(maps: MatchMap[]): VetoStep[] {
  return maps.flatMap<VetoStep>(m => {
    if (!m.pickedBy || !m.mapName) return []
    return m.pickedBy === 'decider'
      ? [{ mapName:m.mapName, action:'decider', team:'' }]
      : [{ mapName:m.mapName, action:'pick', team:m.pickedBy }]
  })
}

export function createMaps(format: string, existing: MatchMap[] = []): MatchMap[] {
  const seen = new Set<string>()
  return Array.from({ length: format === 'BO5' ? 5 : format === 'BO3' ? 3 : 1 }, (_, i) => {
    const current = existing[i]
    let id = current?.id || 'map-' + (i + 1)
    while (seen.has(id)) id += '-new'
    seen.add(id)
    return {
      id,
      mapName:current?.mapName || '',
      pickedBy:current?.pickedBy || '',
      scoreA:Number(current?.scoreA) || 0,
      scoreB:Number(current?.scoreB) || 0,
    }
  })
}
