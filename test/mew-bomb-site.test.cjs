const test=require('node:test')
const assert=require('node:assert/strict')
const {resolvePlantSite}=require('../hud/js/mew-match')
function check(name,position,phase='planted',site=null,players=[],last='?'){
 return resolvePlantSite({map:{name},bomb:{position,site},players},phase,last)
}
test('scoreboard identifies both sites in world coordinates',()=>{
 const pairs={
  de_anubis:[[1289.88,1836.78,-191.97],[-1106,795,0]],
  de_mirage:[[-310,-2140],[-2070,60]],
  de_inferno:[[2050,420],[230,2630]],
  de_dust2:[[1210,2470],[-1460,2500]],
  de_ancient:[[-1300,930],[850,153]],
  de_train:[[510,-60],[-160,-1280]],
  de_overpass:[[-2270,670],[-1170,170]],
  de_vertigo:[[-470,-580],[-2280,710]],
  de_cache:[[-415,1900],[-155,-1350]],
  de_nuke:[[660,-720,-416],[660,-720,-768]]
 }
 for(const [map,pair] of Object.entries(pairs))pair.forEach(([x,y,z],i)=>{
  for(const phase of ['planting','planted','defusing'])assert.equal(check(map,{x,y,z},phase),'AB'[i],map+' '+phase)
 })
})
test('planting, missing data, explicit site and workshop paths',()=>{
 const pos={x:1289.88,y:1836.78,z:-191.97}
 const players=[{team:'T',isPlanting:true,position:pos}]
 assert.equal(check('workshop\\42\\DE_ANUBIS.vpk',null,'planting',null,players),'A')
 assert.equal(check('de_anubis',pos,'planted','Bombsite_B'),'B')
 assert.equal(check('de_anubis',null,'defusing',null,players,'B'),'B')
 assert.equal(check('de_nuke',{x:650,y:-720}),'?')
 assert.equal(check('unknown',pos),'?')
 assert.equal(check('de_anubis',{x:0,y:0}),'?')
})
