import {describe,it,expect} from 'vitest'
import {normalizeType,standard,builtin,labels} from './type'
import {normalizeSettings} from './model'

describe('HUD typography',()=>{
  it('keeps old profiles unchanged and never accepts arbitrary font paths',()=>{
    expect(normalizeSettings({}).hud.typography).toEqual({})
    expect(normalizeType({slot:{face:'../test.ttf'},unknown:{face:'quick'},name:{face:'https://test'}})).toEqual({})
  })
  it('restores independent roles and explicit original overrides',()=>{
    const typography={all:{...standard,face:'archivo'},health:standard,name:{...standard,face:'a'.repeat(64)+'.woff2',size:115,x:1,y:-1}}
    expect(normalizeSettings({hud:{typography}}).hud.typography).toEqual(typography)
  })
  it('bounds portable presets and round trips all roles',()=>{
    expect(normalizeType({score:{face:'quick',size:200,x:-150,y:NaN}}).score).toEqual({...standard,face:'quick',size:135,x:-12})
    const data=Object.fromEntries(Object.keys(labels).map((role,i)=>[role,{...standard,face:builtin[i%builtin.length].id}]))
    expect(normalizeType(data)).toEqual(data)
  })
})
