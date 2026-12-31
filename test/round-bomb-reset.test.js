const {test}=require('node:test');
const assert=require('node:assert/strict');
const StateManager=require('../state-manager');
const {parseGSI}=require('../gsi-parser');

function setup(t){
 const m=new StateManager();
 t.after(()=>m.destroy());
 const frame=(round,phase,bomb,clock=90,extra={})=>m.update(parseGSI({
  map:{name:'de_mirage',phase:'live',round,team_ct:{score:round},team_t:{score:0}},
  round:{phase}, phase_countdowns:{phase,phase_ends_in:String(clock)},
  ...(bomb?{bomb:{state:bomb,site:'B',position:'10,20,30'}}:{}),...extra
 })).state;
 return {m,frame};
}

test('a timer label alone cannot start a plant or replace the live clock',t=>{
 const {frame}=setup(t);
 frame(2,'live','carried',73);
 const s=frame(2,'live','carried',31,{phase_countdowns:{phase:'bomb',phase_ends_in:'31'}});
 assert.equal(s.round.timer.seconds,73);
 assert.equal(s.bomb.state,'carried');
 assert.equal(s.bomb.timer,null);
});

test('an empty first live packet cannot inherit the last round or its defuse',t=>{
 const {frame}=setup(t);
 frame(2,'live','planted');
 frame(2,'live','defusing');
 frame(3,'over',null);
 const frozen=frame(3,'freezetime','planted',15);
 assert.equal(frozen.round.timer.seconds,15);
 const s=frame(3,'live',null,115);
 assert.equal(s.bomb.state,'carried');
 assert.equal(s.bomb.position,null);
 assert.equal(s.bomb.site,null);
 assert.equal(s.defuse.active,false);
 assert.equal(s.round.timer.seconds,115);
 assert.equal(frame(3,'live','planted').round.timer.phase,'bomb');
});

test('direct round jumps clear old entities while partial packets in the same round retain them',t=>{
 const {frame}=setup(t);
 const start=frame(2,'live','planted').round.timer.phaseEndsAt;
 assert.equal(frame(2,'live',null).round.timer.phaseEndsAt,start);
 assert.equal(frame(2,'live','defusing').round.timer.phaseEndsAt,start);
 assert.equal(frame(2,'live','planted').round.timer.phaseEndsAt,start);
 assert.equal(frame(3,'live',null).round.timer.phase,'live');
});

test('a terminal round event overrides a stale entity',t=>{
 const {frame}=setup(t);
 frame(2,'live','planted');
 const s=frame(2,'live','planted',0,{round:{phase:'live',bomb:'defused'}});
 assert.equal(s.bomb.state,'defused');
 assert.equal(s.bomb.timer,0);
});

test('false activity flags do not announce a plant',()=>{
 const s=parseGSI({allplayers:{'1':{team:'T',state:{health:100,planting:'0'},activity:{planting:'false'},weapons:{weapon_0:{name:'weapon_c4',state:'active'}}}}});
 assert.equal(s.bomb.state,'carried');
});
