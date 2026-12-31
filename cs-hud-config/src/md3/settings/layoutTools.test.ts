import { describe, expect, it } from 'vitest'
import { normalizeSettings } from './model'
import { bounds, readLayout } from './layout'
import { arrange, extent, shiftGroup, spacing } from './layoutTools'

describe('layout selection geometry',()=>{
  const hud=normalizeSettings({hud:{overlayScale:1}}).hud
  const source=readLayout(hud)
  it('preserves the distance between layers when one reaches a clamp',()=>{
    const next=shiftGroup(source,['music','radar'],hud,4000,-4000)
    expect(next.music.x).toBe(next.radar.x)
    expect(next.music.y).toBe(next.radar.y)
    expect(next.music.x).toBeGreaterThan(0)
    expect(next.scoreboard).toBe(source.scoreboard)
    expect(source.music.x).toBe(0)
  })
  it('aligns an item by its edge, independent of the rendered origin',()=>{
    const next=arrange(source,['scoreboard','radar'],hud,0)
    const a=bounds('scoreboard',next.scoreboard,hud),b=bounds('radar',next.radar,hud)
    expect(Math.abs(a.x-b.x)).toBeLessThanOrEqual(.5)
    expect(next.radar.y).toBe(source.radar.y)
  })
  it('distributes unequal widths by gap using the outer edges',()=>{
    const next=arrange(source,['music','radar','scoreboard'],hud,6)
    const l=bounds('radar',next.radar,hud),m=bounds('scoreboard',next.scoreboard,hud),r=bounds('music',next.music,hud)
    expect(Math.abs(m.x-l.x-l.w-(r.x-m.x-m.w))).toBeLessThanOrEqual(1)
    expect(next.radar.x).toBe(source.radar.x)
    expect(next.music.x).toBe(source.music.x)
    expect(extent([l,m,r]).w).toBeCloseTo(r.x+r.w-l.x)
  })
  it('measures nearest visible neighbors and excludes diagonal layers',()=>{
    const lines=spacing({x:10,y:40,w:40,h:30},[{x:60,y:0,w:5,h:5},{x:75,y:50,w:5,h:5}])
    expect(lines.filter(d=>d.axis==='x').map(d=>d.length)).toEqual([10,25])
  })
})
