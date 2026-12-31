import { describe, expect, it } from 'vitest'
import { SETTINGS_DEFAULTS, normalizeSettings } from './model'
import { bounds, changeOrientation, layoutPatch, magnet, patchLayout, readLayout, same, setOpacity } from './layout'

describe('broadcast layout', () => {
  const start=normalizeSettings({hud:{overlayScale:1.25,radarScale:.9,
    componentScale:{scoreboard:.85,centerCard:.79,sideCards:.92},
    componentLayout:{leftPlayers:{x:12,y:-33,scale:.9}}
  }}).hud
  it('keeps global opacity separate and preserves zero through reload',()=>{
    const data=readLayout(start)
    const next=setOpacity(data,['music','radar'],0)
    expect(same(data,next)).toBe(false)
    expect(same(data,setOpacity(next,['music','radar'],1))).toBe(true)
    const saved=normalizeSettings({hud:{...start,overlayOpacity:.6,...layoutPatch(next,start)}}).hud
    expect(saved.overlayOpacity).toBe(.6)
    expect(saved.componentLayout.radar.opacity).toBe(0)
    expect(saved.componentLayout.music.opacity).toBe(0)
    expect(saved.componentLayout.scoreboard.opacity).toBeUndefined()
    expect(readLayout(saved)).toEqual(next)
  })
  it('never mirrors opacity with dimensions or placement',()=>{
    const layout=setOpacity(readLayout(start),['rightPlayers'],.38)
    const next=patchLayout(layout,'leftPlayers',{opacity:.76,x:22,scale:1.2},start,true)
    expect(next.rightPlayers).toMatchObject({opacity:.38,x:-22,scale:1.2})
    expect(next.leftPlayers.opacity).toBe(.76)
    expect(normalizeSettings({hud:{componentLayout:{tips:{opacity:-5},radar:{opacity:3}}}}).hud.componentLayout.tips.opacity).toBe(0)
  })
  it('preserves previous scales through repeated saves',()=>{
    const data=readLayout(start)
    expect(data.radar.scale).toBe(.9)
    expect(data.scoreboard.scale).toBe(.85)
    expect(data.obsCenterCard.scale).toBe(.79)
    expect(data.leftPlayers.scale).toBeCloseTo(.828)
    expect(readLayout({...start,...layoutPatch(data,start)})).toEqual(data)
  })
  it('anchors the music card independently of scoreboard scaling',()=>{
    const layout=readLayout(start)
    expect(layout.music).toEqual({x:0,y:0,scale:1})
    const moved=patchLayout(layout,'music',{scale:.8,x:-250,y:20},start,true)
    expect(bounds('music',moved.music,start)).toEqual({x:1298,y:30,w:352,h:84})
    expect(readLayout({...start,...layoutPatch(moved,start)})).toEqual(moved)
  })
  it('uses 60% as the native vertical scale and keeps the rows independent',()=>{
    const vertical={...start,...changeOrientation(start,'vertical'),sideCardLayout:'vertical' as const}
    const layout=readLayout(vertical)
    expect(layout.leftPlayers).toEqual({x:0,y:0,scale:1})
    expect(bounds('leftPlayers',layout.leftPlayers,vertical).w).toBeCloseTo(362*.6*1.25)
    const edit=patchLayout(layout,'leftPlayers',{scale:1.2,x:55,y:-50,gap:14},vertical,true)
    expect(edit.rightPlayers.gap).toBe(14)
    expect(bounds('leftPlayers',edit.leftPlayers,vertical).h).toBeCloseTo((490+4*14)*.6*1.25*1.2)
    const separate=patchLayout(edit,'leftPlayers',{gap:0},vertical,false)
    expect(separate.leftPlayers.gap).toBe(0)
    expect(separate.rightPlayers.gap).toBe(14)
    expect(edit.rightPlayers.x).toBe(-55)
    const saved={...vertical,...layoutPatch(edit,vertical)}
    expect(saved.componentScale.sideCards).toBe(.6)
    const back=normalizeSettings({hud:{...saved,...changeOrientation(saved,'horizontal'),sideCardLayout:'horizontal'}}).hud
    expect(readLayout(back)).toEqual(readLayout(start))
    const again=normalizeSettings({hud:{...back,...changeOrientation(back,'vertical'),sideCardLayout:'vertical'}}).hud
    expect(readLayout(again)).toEqual(edit)
  })
  it('reads an existing vertical 60% as 100%',()=>{
    const legacy=normalizeSettings({hud:{sideCardLayout:'vertical',componentScale:{sideCards:.6}}}).hud
    expect(readLayout(legacy).leftPlayers.scale).toBe(1)
  })
  it('snaps to the canvas and honors the active safety frame',()=>{
    expect(magnet({x:89,y:51,w:200,h:200},[],true,10).x.line).toBe(96)
    expect(magnet({x:89,y:51,w:200,h:200},[],false,10).x.line).toBeUndefined()
    const box=bounds('scoreboard',SETTINGS_DEFAULTS.hud.componentLayout.scoreboard,start)
    expect(box.x+box.w/2).toBe(960)
  })
})
