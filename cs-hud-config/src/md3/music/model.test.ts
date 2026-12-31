import { describe,expect,it } from 'vitest'
import { clipBounds, audioURL, defaults, entryPoint, readLibrary, ruleFor, stepTrack } from './model'

describe('pause music',()=>{
  it('limits a cue to the actual pause time left and never runs past the track',()=>{
    expect(clipBounds(43,120,30-4)).toEqual({from:43,to:69})
    expect(clipBounds(43,52,30)).toEqual({from:43,to:52})
    expect(clipBounds(43,52,-1)).toEqual({from:43,to:43})
  })
  it('only follows real pauses',()=>{
    expect(['live','freezetime','warmup',null].map(ruleFor)).toEqual([null,null,null,null])
    expect(['paused','timeout_t','timeout_ct'].map(ruleFor)).toEqual(['technical','tactical','tactical'])
  })
  it('restores progress per playlist',()=>{
    const db=defaults()
    db.lists[0].position=18.6
    const list=readLibrary(JSON.stringify(db)).lists[0]
    expect(entryPoint(list,db.options)).toEqual({cursor:'Afterglow',position:18.6})
    expect(entryPoint(list,{...db.options,entry:'restart'}).position).toBe(0)
  })
  it('switches to another track even after repeat-one or resetting to zero',()=>{
    const {lists:[list],options}=defaults()
    list.lastPlayed=list.cursor
    for(const mode of ['repeat','loop','once','shuffle'] as const)
      expect(entryPoint(list,{...options,mode,entry:'next'}).cursor).not.toBe(list.cursor)
    list.tracks.splice(1)
    expect(entryPoint(list,{...options,entry:'next'}).cursor).toBe(list.cursor)
  })
  it('picks the first available track and respects the end of a playlist',()=>{
    const {lists:[list]}=defaults()
    expect(stepTrack(list,'repeat',1,true)?.id).toBe(list.cursor)
    expect(stepTrack(list,'loop',1,true,new Set(['Afterglow','Undertow']))?.id).toBe('Orbit')
    list.cursor='Orbit'
    expect(stepTrack(list,'once',1,true)).toBeUndefined()
    expect(stepTrack(list,'loop',1,true)?.id).toBe('Afterglow')
    expect(stepTrack(list,'loop',1,true,new Set(list.tracks.map(t=>t.id)))).toBeUndefined()
  })
  it('encodes local audio paths and rejects non-audio input',()=>{
    expect(audioURL('D:/音乐/A #1.mp3')).toBe('file:///D:/%E9%9F%B3%E4%B9%90/A%20%231.mp3')
    expect(audioURL('http://example.com/foo.mp3')).toBe('')
    expect(audioURL('D:/file.exe')).toBe('')
  })
})
