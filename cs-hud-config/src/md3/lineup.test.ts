import {expect,it} from 'vitest'
import {matchSeats,rosterEdits,parseList,reviewSeats,reviewedEdits} from './lineup'

const steam='76561197960265731'
const players=[{id:'a',steamId:'STEAM_1:1:1',displayName:'A'},
  {id:'b',steamId:'',displayName:'B'}]
const seats=parseList(steam,'CT').seats
it('only transfers an exact account when the chosen archive changes',()=>{
  const [row]=matchSeats(seats,players)
  expect(rosterEdits([row],players)).toEqual([])
  expect(rosterEdits([{...row,target:'b'}],players)).toEqual([
    {id:'b',owners:['a'],steam,previous:'',side:'CT'}])
})
it('leaves unresolved duplicates alone and repairs them when an owner is chosen',()=>{
  const list=[...players,{id:'c',steamId:'[U:1:3]',displayName:'C'}]
  const [row]=matchSeats(seats,list)
  expect(rosterEdits([row],list)).toEqual([])
  expect(rosterEdits([{...row,target:'a'}],list)).toEqual([
    {id:'a',owners:['a','c'],steam,previous:'STEAM_1:1:1',side:'CT'}])
  expect(rosterEdits([{...row,target:'session-'+steam}],list)).toEqual([])
})

it('does not restore another account just because a demo reuses its name',()=>{
  const row={...seats[0],name:'A'}
  const list=[{...players[0],steamId:'76561198000000666',demoName:'A'}]
  expect(matchSeats([row],list)[0].target).toBe('')
  const direct=rosterEdits([{...row,exact:false,target:'a'}],list,true)
  expect(direct[0]).toMatchObject({steam,previous:list[0].steamId,replaceSession:true})
  expect(rosterEdits(matchSeats([row],players),players,true)).toHaveLength(1)
})

it('keeps temporary edits until this exact seat is manually reassigned',()=>{
  const session=[{steamId:steam,id:'session-'+steam,displayName:'Temp'}]
  const [seat]=reviewSeats(matchSeats(seats,players),session)
  expect(reviewedEdits([seat],players,session)).toEqual([])
  expect(reviewedEdits([{...seat,target:'b'}],players,session)[0]).toMatchObject({
    id:'b',steam,owners:['a'],replaceSession:true
  })
  expect(reviewedEdits([{...seat,target:'a'}],players,session)[0]).toMatchObject({
    id:'a',steam,replaceSession:true
  })
})
