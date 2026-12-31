import {afterEach, describe, expect, it} from 'vitest'
import {getLanguage, languages, setLanguage, subscribeLanguage, tr} from './index'
import {normalizeSettings} from '../md3/settings/model'

const tables=import.meta.glob<Record<string,string[]>>('./*.json',{eager:true,import:'default'})
afterEach(()=>setLanguage('zh-CN'))
describe('Console language',()=>{
  it('keeps legacy settings in Chinese and only accepts supported languages',()=>{
    expect(normalizeSettings({}).application.language).toBe('zh-CN')
    expect(normalizeSettings({application:{language:'bad'}}).application.language).toBe('zh-CN')
    for (const language of languages) expect(normalizeSettings({application:{language}}).application.language).toBe(language)
  })
  it('has one entry per phrase, four translations and matching placeholders',()=>{
    const keys=new Set<string>()
    const slots=(s:string)=>s.match(/\{\d+\}/g)?.sort()||[]
    for(const table of Object.values(tables)){
      for(const [key,values] of Object.entries(table)){
        expect(keys.has(key),key).toBe(false)
        keys.add(key)
        expect(values.length,key).toBe(languages.length-1)
        for (const v of values) {
          expect(v.trim().length,key).toBeGreaterThan(0)
          expect(slots(v),key).toEqual(slots(key))
        }
      }
    }
    expect(keys.size).toBeGreaterThan(1100)
  })
  it('switches live and preserves data in interpolated strings',()=>{
    const changes:string[]=[]
    const dispose=subscribeLanguage(()=>changes.push(getLanguage()))
    for(const lang of languages){
      setLanguage(lang)
      if(lang!=='zh-CN')expect(tr('设置')).not.toBe('设置')
      expect(tr('第{0}张地图 {1}',2,'战队$&')).toContain('战队$&')
      expect(tr('custom_x')).toBe('custom_x')
    }
    dispose()
    expect(changes).toEqual(languages.slice(1))
  })
})
