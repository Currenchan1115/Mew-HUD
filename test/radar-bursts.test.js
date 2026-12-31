const test = require('node:test');
const assert = require('node:assert/strict');
const {parseGSI} = require('../gsi-parser');
const StateManager = require('../state-manager');
const {createBurstTracker, projectileGlyph} = require('../hud/js/md3-radar');

test('flash marker is pinned to the first detonation, never the moving fuse sample', () => {
  const tracker = createBurstTracker();
  const packet = (position,velocity) => parseGSI({grenades:{
    7:{type:'flashbang',position,velocity,lifetime:'1.51'}
  }}).grenades;
  const late = packet('100,220,0','400,0,0');
  assert.equal(late.projectiles.length,1);
  assert.deepEqual(tracker.update(late),[]);
  const event = tracker.update(packet('146,220,0','0,0,0'));
  assert.equal(event.length,1);
  assert.deepEqual(event[0].position,{x:146,y:220,z:0});
  assert.deepEqual(tracker.update(packet('153,220,0','0,0,0')),[]);
  assert.deepEqual(tracker.update({projectiles:[]}),[]);
});

test('simultaneous HE bursts inherit teams, use explicit impact or last raw sample and play once', () => {
  const tracker = createBurstTracker();
  const flight = parseGSI({allplayers:{1:{team:'CT'},2:{team:'T'}},grenades:{
    32:{type:'frag',owner:'1',velocity:'90,1,0',position:'1,2,3'},
    33:{type:'frag',owner:'2',velocity:'20,2,0',position:'5,6,7'}
  }}).grenades;
  tracker.update(flight);
  const landed = parseGSI({grenades:{32:{type:'frag',lifetime:1.6,position:'2,3,4',velocity:'0,0,0'}}}).grenades;
  assert.deepEqual(tracker.update(landed),[
    {kind:'hegrenade',team:'CT',position:{x:2,y:3,z:4}},
    {kind:'hegrenade',team:'T',position:{x:5,y:6,z:7}}
  ]);
  assert.deepEqual(tracker.update(landed),[]);
  tracker.update(flight);
  tracker.reset();
  assert.deepEqual(tracker.update({projectiles:[]}),[]);
});

test('VScript uses actual detonation coordinates and preserves thrower team', () => {
  const manager = new StateManager();
  manager.setDataMode('vscript');
  const event = (type,data) => manager.applyEnhancedEvent({type,data}).state.grenades;
  const tracker = createBurstTracker();
  tracker.update(event('grenade_spawn',{id:'h1',grenadeType:'weapon_hegrenade',team:'T',position:{x:1,y:1,z:1}}));
  const position = {x:194,y:321,z:64};
  const impact = event('grenade_detonated',{id:'h1',position});
  assert.deepEqual(tracker.update(impact),[{kind:'hegrenade',team:'T',position}]);
  assert.deepEqual(tracker.update(impact),[]);
});

test('projectile icons follow the side-card names', () => {
  assert.equal(projectileGlyph('weapon_frag'),'hegrenade');
  assert.equal(projectileGlyph('weapon_molotov_projectile','CT'),'molotov');
  assert.equal(projectileGlyph('incendiary','T'),'incgrenade');
  assert.equal(projectileGlyph('firebomb','CT'),'incgrenade');
  assert.equal(projectileGlyph('firebomb','T'),'molotov');
  assert.equal(projectileGlyph('smoke'),'smokegrenade');
});
