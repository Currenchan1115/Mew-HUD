// Only UI literals pass through tr(). Match data and HUD payloads stay in their original language.
export const languages = ['zh-CN','en','ja','ru','fr'] as const
export type Language = typeof languages[number]
export const languageNames: Record<Language,string> = {
  'zh-CN':'简体中文', en:'English', ja:'日本語', ru:'Русский', fr:'Français'
}
export function languageOf(input: unknown): Language {
  return languages.find(code=>code===input) ?? 'zh-CN'
}

const dictionaries = import.meta.glob<Record<string,string[]>>('./*.json', {eager:true,import:'default'})
const phrases = new Map(Object.values(dictionaries).flatMap(table=>Object.entries(table)))
const key = 'mew.console.language'
const listeners = new Set<()=>void>()
export function subscribeLanguage(fn:()=>void) {
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}

function cached(): Language {
  try { return languageOf(localStorage.getItem(key)) } catch { return 'zh-CN' }
}
let current = cached()
if (typeof document !== 'undefined') document.documentElement.lang = current
export const getLanguage = ()=>current
export function setLanguage(next: Language) {
  if (next === current) return
  current = next
  if (typeof document !== 'undefined') document.documentElement.lang = current
  try { localStorage.setItem(key,current) } catch { /* The desktop config remains authoritative. */ }
  listeners.forEach(fn=>fn())
}

export function tr(message:string, ...values:unknown[]):string {
  const translated = current==='zh-CN' ? undefined : phrases.get(message.trim())?.[languages.indexOf(current)-1]
  const text = translated ? message.replace(message.trim(),()=>translated) : message
  return values.length ? text.replace(/\{(\d+)\}/g,(_,i)=>String(values[Number(i)])) : text
}
