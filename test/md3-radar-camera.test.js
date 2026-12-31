const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRadarCamera, spawnFraming } = require('../hud/js/md3-radar.js');

function scene(ct, t, bomb) {
  const team = (side, positions) => positions.map(([x,y], i) =>
    ({ team: side, steamid: side + i, hp: 100, position: { x, y } }));
  return { map: { phase: 'live', round: 2 }, round: { phase: 'live' },
    players: [...team('CT', ct), ...team('T', t)], bomb };
}
function run(camera, state, seconds = 3, hz = 60) {
  camera.update(state, p => p, 0);
  let view;
  for (let i = 0; i < seconds * hz; i++) view = camera.step(1 / hz);
  return { ...view, zoom: 50 / view.r };
}
const duel = () => scene([[17,21]], [[28,20]]);
const wide = () => scene([[9,20],[52,88]], [[90,61],[72,8]]);
const goal = { state: 'planted', position: {x: 19, y: 25} };

test('wide default, grouped push, close duel and retake', () => {
  const scale = state => run(createRadarCamera(), state).zoom;
  assert.equal(scale(wide()), 1);
  const push = scale(scene([[26,30],[24,44],[28,56],[32,52],[16,40]],
    [[45,27],[39,31],[48,36],[53,53],[42,50]]));
  assert.ok(Math.abs(push - 1.72) < .01);
  assert.ok(Math.abs(scale(duel()) - 3.2) < 0.01);
  assert.ok(Math.abs(scale(scene([[25,25]], [], goal)) - 3.8) < 0.01);
  const defuse = {...goal, state:'defusing'};
  assert.ok(Math.abs(scale(scene([[25,25]], [], defuse)) - 3.8) < 0.01);
  assert.ok(scale(scene([[25,25]], [[65,40]], defuse)) < 2);
});
test('tapping or cancelling a defuse never changes framing, even after moving closer', () => {
  const c = createRadarCamera(), baseline = createRadarCamera();
  const approach = scene([[39,25]], [[25,30]], goal);
  const start = run(c,approach,4.5);
  assert.deepEqual(run(baseline,approach,4.5), start);
  const tap = { ...goal, state: 'defusing' };
  assert.deepEqual(run(c,{...approach,bomb:tap}), start);
  for (let i=0;i<200;i++) {
    const near = scene([[21,25]], [[25,30]], goal);
    baseline.update(near,p=>p,i*20);
    c.update({...near,bomb:i%25<12 ? tap : goal},p=>p,i*20);
    assert.deepEqual(c.step(.02),baseline.step(.02));
  }
  assert.ok(c.step(.02).r < start.r);
  const shot = bomb => run(createRadarCamera(),scene([[32,25]],[[25,30]],bomb));
  assert.deepEqual(shot(goal),shot(tap));
});
test('ten players can trigger a small off-centre zoom without following movement', () => {
  const c = createRadarCamera();
  const s = scene([[25,23],[35,44],[38,60],[52,66],[57,54]],
    [[73,46],[61,38],[67,31],[48,32],[51,25]]);
  const v = run(c,s);
  assert.equal(v.zoom,1.32);
  assert.equal(v.x,49);
  assert.equal(v.y,44.5);
  for(const player of s.players) { player.position.x+=4; player.position.y+=3; }
  s.players[8].isObserved = true;
  assert.deepEqual(run(c,s),v);
  s.players[8].position.x=85;
  const shifted = run(c,s);
  assert.ok(shifted.x > v.x && shifted.zoom > 1);
  s.players[8].position.x=80;
  assert.deepEqual(run(c,s),shifted);
  s.players[2].position.y=6;
  assert.equal(run(c,s).zoom,1);
});
test('a site shot stays locked when the duel moves inside its safe area', () => {
  const c = createRadarCamera(), s = scene([[23,29]],[[29,20]],goal);
  c.update(s, p=>p, 0, 'de_mirage');
  for(let i=0;i<180;i++) c.step(1/60);
  const v = {...c.step(1/60)};
  assert.ok(Math.abs(v.x-101/5.2)<0.01 && Math.abs(v.y-102/4.41)<0.01);
  for(let i=1;i<=80;i++) {
    s.players[0].position.x-=0.13;
    s.players[1].isObserved = i>40;
    c.update(s,p=>p,i*50,'de_mirage');
    assert.deepEqual(c.step(0.05),v);
  }
});
test('far flank and dropped C4 stay inside the frame', () => {
  for (const state of [scene([[25,25]], [[32,23],[78,60]], goal),
      scene([[23,22]], [[25,23]], { state:'dropped',position:{x:77,y:70}})]) {
    const {x,y,r} = run(createRadarCamera(),state);
    for (const p of [...state.players, state.bomb]) {
      assert.ok(Math.abs(p.position.x - x) <= 0.81*r);
      assert.ok(Math.abs(p.position.y - y) <= 0.81*r);
    }
  }
});
test('Dust II B retake reframes a sustained regroup without a boundary breach', () => {
  const c = createRadarCamera();
  const bomb = {state:'planted',position:{x:23.5,y:17.4}};
  const wideB = scene([[59,25],[66,17]],[[19,26]],bomb);
  const closeB = scene([[29.4,16.6],[30.4,15.6]],[[19.4,21.7]],bomb);
  function shot(s,frames) {
    c.update(s,p=>p,0,'de_dust2');
    for(let i=0;i<frames;i++) c.step(1/60);
    return {...c.step(1/60)};
  }
  const initial = shot(wideB,240);
  assert.ok(50/initial.r < 1.8);
  assert.deepEqual(shot(closeB,22),initial);
  assert.deepEqual(shot(wideB,80),initial);
  const close = shot(closeB,240);
  assert.ok(50/close.r >= 3.4);
  closeB.players[1].position.x+=2;
  assert.deepEqual(shot(closeB,180),close);
  bomb.state='defusing';
  assert.deepEqual(shot(closeB,180),close);
});
test('hold a kill, widen promptly, ignore small jitters', () => {
  const c = createRadarCamera();
  const start = run(c,scene([[17,21]], [[28,20],[56,45]]),4.5);
  assert.equal(run(c,duel(),0.25).zoom,start.zoom);
  const tight = run(c,duel());
  assert.ok(tight.zoom > start.zoom);
  assert.equal(run(c,scene([[17.1,21]],[[28,20.1]])).zoom,tight.zoom);
  assert.ok(run(c,wide(),0.5).zoom < 1.06);
});
test('freeze, pause, missing packet and round ending', () => {
  const c = createRadarCamera();
  const a = run(c,duel());
  assert.deepEqual(run(c,{ ...wide(), timeout:{active:true} }), a);
  assert.deepEqual(run(c,{},0.2), a);
  assert.deepEqual(run(c,{ ...duel(), round:{phase:'over'} },0.6), a);
  assert.equal(run(c,{ ...duel(),round:{phase:'freezetime'} }).zoom,1);
  assert.equal(run(c,{ ...duel(),map:{phase:'warmup'} }).zoom,1);
  run(c,duel());
  c.reset();
  assert.deepEqual(c.step(0.016),{x:50,y:50,r:50});
});
test('consistent spring across frame rates and no camera breathing on small movements', () => {
  const a = run(createRadarCamera(),duel(),1,30);
  const b = run(createRadarCamera(),duel(),1,120);
  assert.ok(a.zoom > 1);
  assert.ok(Math.abs(a.zoom-b.zoom) < 0.001);
  const c = createRadarCamera();
  const initial = run(c,duel());
  for(let i=1;i<120;i++) {
    const state=duel();
    state.players[i%2].isObserved=true;
    state.players[0].position.x+=Math.sin(i)*0.08;
    c.update(state,p=>p,i*40);
    const v = c.step(0.04);
    assert.ok(Math.abs(initial.x-v.x)<0.5);
    assert.ok(Math.abs(initial.r-v.r)<0.1);
  }
});



function mapShot(name, state, camera = createRadarCamera()) {
  camera.update(state, p => p, 0, name);
  const v = camera.step(5);
  return { ...v, zoom: 50 / v.r };
}

test('framing uses the painted footprint and keeps the short axis stable', () => {
  const squad = scene([[39,23],[42,28],[48,20],[56,26],[59,34]],
    [[44,39],[40,43],[55,39],[61,43],[48,47]]);
  const tall = mapShot('de_vertigo', squad);
  const regular = mapShot('de_mirage', squad);
  assert.ok(tall.zoom > regular.zoom && regular.zoom > 1);
  assert.equal(tall.x, 50);
  assert.ok(tall.y < regular.y && regular.y < 50);
  const wide = mapShot('de_cache', scene([[22,44],[32,43],[35,46],[29,29],[40,34]],
    [[49,43],[54,46],[58,40],[68,53],[50,57]]));
  assert.ok(wide.zoom > 1 && wide.x < 50);
  assert.equal(wide.y, 50);
  squad.players[0].position.x = 30;
  // A player near the edge of a narrow floor still has unused screen space.
  const alongWall = mapShot('de_vertigo', squad);
  assert.ok(alongWall.zoom > 1 && alongWall.zoom <= tall.zoom);
  assert.ok(Math.abs(alongWall.x - 30) <= alongWall.r * .77);
  assert.ok(mapShot('de_mirage', squad).zoom > 1);
});

test('split-floor rotations and a dropped bomb can widen a locked shot', () => {
  for (const name of ['de_vertigo', 'de_nuke']) {
    const camera = createRadarCamera();
    const close = scene([[41,25]], [[50,27]]);
    const shot = mapShot(name, close, camera);
    assert.ok(shot.zoom > 2);
    close.players[0].position.x += 1;
    assert.deepEqual(mapShot(name, close, camera), shot);
    close.bomb = { state:'dropped', position:{x:51,y:85} };
    const open = mapShot(name, close, camera);
    assert.ok(open.zoom < shot.zoom);
    for (const {position} of [...close.players,close.bomb]) {
      assert.ok(Math.abs(position.y-open.y) < open.r * 0.8);
    }
  }
});

test('equal screen margins protect both axes on each calibrated map', () => {
  const {geometry} = require('../hud/js/mew-radar.js');
  assert.equal(Object.keys(geometry).length, 10);
  for (const [name, box] of Object.entries(geometry)) {
    for (const dx of [-.45,0,.45]) for (const dy of [-.45,0,.45]) {
      const x = 50 + box.width * dx, y = 50 + box.height * dy;
      const s = scene([[x,y]], [[x+(dx>0?-6:6),y+(dy>0?-7:7)]]);
      const v = mapShot(name, s);
      assert.ok(v.zoom > 1);
      for (const {position} of s.players) {
        const marginX = (1-Math.abs(position.x-v.x)/v.r)*260;
        const marginY = (1-Math.abs(position.y-v.y)/v.r)*220.5;
        assert.ok(Math.min(marginX,marginY) >= 59.79, name);
      }
    }
  }
});

function freeze(ct, t, seconds = 12) {
  const state = scene(ct, t);
  state.round = { phase: 'freezetime', timer: { phase: 'freezetime', seconds } };
  return state;
}
const framing = state => spawnFraming(state, p => p, 388, 329);

test('spawn split keeps the actual world order, both formations fit at one scale', () => {
  assert.equal(framing(freeze([[45,10]], [[45,90]])).zoom, 4.5);
  const horizontal = framing(freeze([[45,10],[55,17]], [[52,86],[45,93]]));
  assert.equal(horizontal.vertical, false);
  assert.deepEqual(horizontal.panes.map(b => b.team), [0,1]);
  assert.ok(horizontal.zoom > 3 && horizontal.zoom <= 4.5);
  const vertical = framing(freeze([[80,35],[88,46]], [[12,50],[18,57]]));
  assert.equal(vertical.vertical, true);
  assert.deepEqual(vertical.panes.map(b => b.team), [1,0]);
  assert.ok(vertical.zoom > 3);
  for (const f of [vertical, horizontal]) for (const b of f.panes) {
    assert.ok(b.w * 3.88 * f.zoom <= (f.vertical ? 194 : 388) - 60);
    assert.ok(b.h * 3.29 * f.zoom <= (f.vertical ? 329 : 164.5) - 60);
  }
});

test('spawn split closes on the game sample at four seconds, even if integer seconds were rounded', () => {
  const s = freeze([[15,40]], [[90,50]], 4);
  assert.equal(framing(s), null);
  s._radarSampleAt = 10000;
  s.round.timer.phaseEndsAt = 14300;
  assert.ok(framing(s));
  s._radarSampleAt = 10299;
  assert.ok(framing(s));
  s._radarSampleAt = 10300;
  assert.equal(framing(s), null);
  s.round.timer.seconds = 5;
  assert.ok(framing(s));
  s.timeout = {active:true};
  assert.equal(framing(s), null);
});

test('no spawn close-up during warmup, play, timeouts or invalid formations', () => {
  const s = freeze([[10,30]], [[92,65]]);
  assert.equal(framing({...s, map:{phase:'warmup'}}), null);
  assert.equal(framing({...s, phase:{phase:'timeout_ct'}}), null);
  assert.equal(framing({...s, round:{phase:'live',timer:{seconds:110}}}), null);
  assert.equal(framing(freeze([[12,15]], [])), null);
  assert.equal(framing(freeze([[12,15]], [[12,18]])), null);
  assert.equal(framing(freeze([[10,12],[80,90]], [[32,50]])), null);
  s.players[0].position = null;
  assert.equal(framing(s), null);
});

// Projected positions on the same artwork as the in-game camera.
test('each map keeps distinct approach and close-quarters framing', () => {
  const cases = [
    // Map, sightline centre / ceiling, nearby site or enclosed room / ceiling.
    ['de_dust2',    398,202,2.4,  139.5,72.5,3.8],
    ['de_mirage',   246,186,2.54, 101,102,3.8],
    ['de_inferno',  240,202,2.8,  250.5,101,3.8],
    ['de_ancient',  238,189,2.8,  371,182,3.45],
    ['de_anubis',   292,268,2.54, 372,111,3.45],
    ['de_overpass', 148,211,2.4,  325,149,3.45],
    ['de_train',    323,167,2.4,  276,357,3],
    ['de_cache',    231,223,2.4,  185,375,3.45],
    ['de_nuke',     302,181,2.4,  279,324,3.8],
    ['de_vertigo',  254,114,2.8,  311,171,3.45],
  ];
  for (const [map,ax,ay,limit,bx,by,close] of cases) {
    const duelAt = (x,y,bomb) => scene([[x/5.2-3,y/4.41]],[[x/5.2+3,y/4.41]],bomb);
    const objective = {state:'planted',position:{x:bx/5.2,y:by/4.41}};
    const long = mapShot(map,duelAt(ax,ay));
    const retake = mapShot(map,duelAt(bx,by,objective));
    assert.ok(Math.abs(long.zoom-limit)<.01, map+' long '+long.zoom);
    assert.ok(Math.abs(retake.zoom-close)<.01, map+' site '+retake.zoom);
    assert.deepEqual(mapShot(map,duelAt(bx,by,{...objective,state:'defusing'})),retake);
  }
});

test('sustained five-on-five contact can tighten, but a rotating lurker or loose bomb opens the shot', () => {
  for (const map of ['de_mirage','de_overpass','de_ancient','de_inferno']) {
    const camera = createRadarCamera();
    const s = scene([[44,35],[48,36],[40,39],[55,38],[56,36]],
                    [[53,52],[41,55],[54,59],[60,61],[46,58]]);
    camera.update(s,p=>p,0,map);
    assert.equal(camera.step(.45).r,50);
    const shot = mapShot(map,s,camera);
    assert.ok(shot.zoom >= 1.49);
    s.players[5].position.x += 2;
    s.players[7].isObserved = true;
    assert.deepEqual(mapShot(map,s,camera),shot);
    s.players[8].position.y = 90;
    const wide = mapShot(map,s,camera);
    assert.ok(wide.zoom < shot.zoom);
    s.bomb={state:'dropped',position:{x:47,y:11}};
    assert.equal(mapShot(map,s,camera).zoom,1);
  }
});

test('reserve both decks on floor changes and hold the new shot while players move inside it', () => {
  for (const [name,limit] of [['de_nuke',1.18],['de_vertigo',1.12]]) {
    const camera=createRadarCamera();
    const s=scene([[51,40]],[[53,44]]);
    assert.ok(mapShot(name,s,camera).zoom > 2);
    s.players[1].position={x:51,y:63};
    const both=mapShot(name,s,camera);
    assert.ok(Math.abs(both.zoom-limit)<.01);
    for(let i=0;i<20;i++){
      s.players[1].position.y+=.4;
      assert.deepEqual(mapShot(name,s,camera),both);
    }
    s.players[0].position={x:55,y:68};
    assert.ok(mapShot(name,s,camera).zoom > 2);
  }
});

// Approximate avatar centres from the Anubis screenshot at 1.08x (437 px wide).
test('Anubis can leave a locked wide shot while the eastern player hugs the wall', () => {
  const pos = (x,y) => [50+(x-230.5)/(.908*5.2), 50+(y-215)/(.908*4.41)];
  const bomb = {state:'dropped',position:{x:pos(305,291)[0],y:pos(305,291)[1]}};
  const s = scene([pos(171,204),pos(155,241),pos(167,220),pos(260,226),pos(275,253)],
    [pos(350,202),pos(327,230),pos(289,266),pos(166,291),pos(201,302)],bomb);
  const c = createRadarCamera();
  const first = s.players[0].position;
  s.players[0].position = {x:41,y:pos(185,83)[1]};
  assert.equal(mapShot('de_anubis',s,c).zoom,1.08);
  s.players[0].position = first;
  c.update(s,p=>p,1000,'de_anubis');
  assert.equal(50/c.step(.25).r,1.08);
  const close=mapShot('de_anubis',s,c);
  assert.equal(close.zoom,1.5);
  assert.ok(close.y > 55);
  for (const {position:p} of [...s.players,bomb]) {
    assert.ok(Math.abs(p.x-close.x)<=close.r*.77);
    assert.ok(Math.abs(p.y-close.y)<=close.r*.73);
  }
  for(const x of [349,351,355,358]){
    s.players[5].position.x=pos(x,202)[0];
    assert.equal(mapShot('de_anubis',s).zoom,1.5);
  }
});

test('same outer positions produce the same lens with two through ten players', () => {
  const {geometry} = require('../hud/js/mew-radar.js');
  for(const map of Object.keys(geometry)){
    for(const [a,b] of [[[36,26],[63,43]], [[41,20],[55,36]], [[33,31],[66,67]]]){
      const left=[a], right=[b];
      const first=mapShot(map,scene(left,right));
      for(let i=0;i<8;i++){
        const f=(i+1)/9;
        (i%2 ? right : left).push([a[0]+(b[0]-a[0])*f, a[1]+(b[1]-a[1])*f]);
        assert.equal(mapShot(map,scene(left,right)).zoom,first.zoom,map+' '+(i+3));
      }
    }
  }
});
