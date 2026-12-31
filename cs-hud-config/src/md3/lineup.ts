import type { LivePlayer, Player } from '../api/client'

export type Side = 'CT' | 'T'
export type Seat = { steam: string; name: string; side: Side; slot?: number }
export type Link = Seat & { target: string; exact: boolean }
export const nameOf = (p: Player) => p.displayName || p.demoName || p.steamId
export const canon = (value?: string) => {
  const s = String(value || '').trim()
  const u = /^\[U:\d+:(\d+)\]$/i.exec(s)
  if (u) return String(76561197960265728n + BigInt(u[1]))
  const classic = /^STEAM_\d+:([01]):(\d+)$/i.exec(s)
  if (classic) return String(76561197960265728n + 2n * BigInt(classic[2]) + BigInt(classic[1]))
  return s
}
const normal = (s?:string) => (s||'').normalize('NFKC').trim().toLowerCase()
export function liveSeats(rows:LivePlayer[]): Seat[] {
  const seen = new Set<string>()
  return rows.flatMap((p):Seat[] => {
    const steam = canon(p.steamid)
    if (!steam || /^0+$/.test(steam) || seen.has(steam) || (p.team !== 'CT' && p.team !== 'T')) return []
    seen.add(steam)
    return [{side:p.team, name:String(p.name||'').trim(), steam, slot:p.observerSlot}]
  }).sort((a,b)=>(a.slot??100)-(b.slot??100))
}
export function parseList(value:string,side:Side|'both') {
  const lines = value.split(/\r?\n/)
  const seats:Seat[] = [], errors:number[] = []
  lines.forEach((line,index)=>{
    if(!line.trim())return
    const ids = [...line.matchAll(/\[U:\d+:\d+\]|STEAM_\d+:[01]:\d+|(?<!\d)\d{17}(?!\d)/gi)]
    const steam = canon(ids[0]?.[0])
    if(ids.length!==1 || !/^\d{17}$/.test(steam) || /^0+$/.test(steam) || seats.some(s=>s.steam===steam)) {
      errors.push(index+1)
      return
    }
    const name = (line.match(/"([^"]+)"/)?.[1] || line.replace(ids[0][0],'').replace(/^[\s,，;|"]+|[\s,，;|"]+$/g,'')).trim()
    seats.push({steam,name,side:side==='both'?(seats.length<5?'CT':'T'):side})
  })
  return {seats,errors}
}
export function matchSeats(seats:Seat[],players:Player[]):Link[] {
  const rows = seats.map(s=>{
    const found = players.filter(p=>canon(p.steamId)===s.steam)
    if(found.length) return {...s,exact:true,target:found.length===1?found[0].id||'':''}
    const names = players.filter(p=>s.name && !canon(p.steamId) &&
      [p.displayName,p.demoName].some(n=>normal(n)===normal(s.name)))
    return {...s,exact:false,target:names.length===1?names[0].id||'':''}
  })
  return rows.map(r=>!r.exact && rows.some(x=>x!==r && x.target===r.target) ? {...r,target:''} : r)
}
// A duplicate still needs a write when one of the current owners is chosen.
export function rosterEdits(rows:Link[], players:Player[], replaceSession=false) {
  return rows.flatMap(({steam,target:id,side})=>{
    const target=id && players.find(p=>p.id===id)
    if(!target)return []
    const owners=players.filter(p=>canon(p.steamId)===steam).map(p=>p.id!)
    if(!replaceSession&&owners.length===1&&owners[0]===id)return []
    return [{id,steam,side,previous:target.steamId||'',owners,...(replaceSession?{replaceSession:true}:{})}]
  })
}

export function byOrder(links:Link[],players:Player[],teams:Record<Side,string|undefined>):Link[] {
  const used = new Set(links.map(r=>r.target))
  return links.map(r=>{
    if(r.exact || r.target || !teams[r.side])return r
    const next = players.find(p=>p.id && !used.has(p.id) && p.teamId===teams[r.side])
    if(!next?.id) return r
    used.add(next.id)
    return {...r,target:next.id}
  })
}
export function inferSides(links:Link[], players:Player[], a?:string, b?:string):Side {
  let score = 0
  for(const row of links){
    const club = players.find(p=>p.id===row.target)?.teamId
    if(!club || (club!==a && club!==b))continue
    score+=(club===a?1:-1)*(row.side==='CT'?1:-1)*(row.exact?3:1)
  }
  return score<0?'T':'CT'
}


// Session rows remain display-only until a real archive is explicitly chosen.
export function reviewSeats(rows: Link[], session: Player[]): Link[] {
  return rows.map(r=>{
    const temp=session.find(p=>p.steamId===r.steam)
    return temp?.id ? {...r,target:temp.id,exact:true} : r
  })
}
export function reviewedEdits(rows: Link[], players: Player[], session: Player[]) {
  return rows.flatMap(r=>{
    const temp=session.find(p=>p.steamId===r.steam)
    if(temp && (r.target===temp.id||!r.target)) return []
    return rosterEdits([r],players,!!temp)
  })
}
