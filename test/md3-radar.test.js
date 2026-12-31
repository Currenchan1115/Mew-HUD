const test = require('node:test');
const assert = require('node:assert/strict');
const radar = require('../hud/js/md3-radar.js');
const maps = require('../hud/radar_assets/maps.json');

test('smoke countdown follows GSI effect time only in the last three seconds', () => {
  for (const time of [undefined, NaN, 0, 16.99]) assert.equal(radar.smokeProgress({time}), null);
  assert.equal(radar.smokeProgress({time:17}), 1);
  assert.equal(radar.smokeProgress({time:18.5}), .5);
  assert.equal(radar.smokeProgress({time:20}), 0);
  assert.equal(radar.smokeProgress({time:20.1}), 0);
});

test('enhanced smoke expiry takes priority over elapsed time', () => {
  const smoke = {time:19, expiresAt:18000};
  assert.equal(radar.smokeProgress(smoke, 14999), null);
  assert.equal(radar.smokeProgress(smoke, 15000), 1);
  assert.equal(radar.smokeProgress(smoke, 17250), .25);
  assert.equal(radar.smokeProgress(smoke, 18001), 0);
});

test('tracks tap, burst, last bullet and repeated frames on the equipped gun', () => {
  const sample = radar.createShotTracker();
  const weapons = {active:'weapon_ak47', primary:'weapon_ak47', activeAmmo:{clip:5}};
  const player = {hp:100, weapons};
  assert.equal(sample(player, 3), null);
  weapons.activeAmmo.clip = 4;
  assert.equal(sample(player, 3), 1);
  assert.equal(sample(player, 3), 0);
  weapons.activeAmmo.clip = 1;
  assert.equal(sample(player, 3), 3);
  weapons.activeAmmo.clip = 0;
  assert.equal(sample(player, 3), 1);
  weapons.activeAmmo.clip = 30;
  assert.equal(sample(player, 3), null);
});

test('gunfire resets on switches, equipment, reloads, death, pause and new rounds', () => {
  const sample = radar.createShotTracker();
  function frame(active, clip, round=1, hp=100, isReloading=false) {
    return sample({hp, weapons:{active, primary:'ak47', secondary:'glock', activeAmmo:{clip}, isReloading}}, round);
  }
  frame('ak47', 30);
  assert.equal(frame('glock', 18), null);
  assert.equal(frame('glock', 17), 1);
  assert.equal(frame('smokegrenade', 1), null);
  assert.equal(frame('smokegrenade', 0), null);
  frame('ak47', 20);
  assert.equal(frame('ak47', 18, 1, 100, true), null);
  assert.equal(frame('ak47', 17), null);
  assert.equal(frame('ak47', 16, 1, 0), null);
  assert.equal(frame('ak47', 15), null);
  assert.equal(sample(null, 1), null);
  assert.equal(frame('ak47', 14), null);
  assert.equal(frame('ak47', 12, 2), null);
  assert.equal(frame('ak47', undefined, 2), null);
});

test('normalizes player Steam IDs for radar portraits', () => {
  assert.equal(radar.normalizeSteamId('STEAM_0:1:2'), '76561197960265733');
  assert.equal(radar.normalizeSteamId('[U:1:4]'), '76561197960265732');
  assert.equal(radar.normalizeSteamId('76561198000000000'), '76561198000000000');
});

test('normalizes map names', () => {
  assert.equal(radar.normalizeMapName('workshop/3070595401/de_mirage'), 'de_mirage');
  assert.equal(radar.normalizeMapName('DE_DUST2'), 'de_dust2');
});
test('matches the live GSI map before the manually selected map index', () => {
  assert.equal(radar.resolveMatchMapIndex({
    currentMapIndex: 0,
    maps: [{ mapName: 'de_mirage' }, { mapName: 'workshop/123/de_nuke' }]
  }, 'de_nuke'), 1);
  assert.equal(radar.resolveMatchMapIndex({
    currentMapIndex: 1,
    maps: [{ mapName: 'de_mirage' }, { mapName: 'de_nuke' }]
  }, ''), 1);
});

test('converts Mirage coordinates with Boltobserv math', () => {
  const meta = maps.de_mirage;
  assert.equal(radar.positionToPerc({ x: 0, y: 0, z: 0 }, 'x', meta).toFixed(4), '63.0291');
  assert.equal(radar.positionToPerc({ x: 0, y: 0, z: 0 }, 'y', meta).toFixed(4), '66.3362');
});

test('applies Nuke lower-floor split offset', () => {
  const meta = maps.de_nuke;
  const upper = { x: 0, y: 0, z: -100 };
  const lower = { x: 0, y: 0, z: -600 };
  assert.equal(radar.splitIndexForPosition(lower, meta), 0);
  assert.equal(radar.positionToPerc(lower, 'y', meta), radar.positionToPerc(upper, 'y', meta) - 46);
});

test('converts forward vectors to radar angles', () => {
  assert.equal(radar.forwardToAngle({ x: 1, y: 0 }), 90);
  assert.equal(radar.forwardToAngle({ x: 0, y: 1 }), 0);
  assert.equal(radar.forwardToAngle({ x: -1, y: 0 }), 270);
});

test('resolves bomb position and carrier fallback', () => {
  assert.deepEqual(
    radar.resolveBombPosition({ bomb: { position: { x: 1, y: 2, z: 3 } } }),
    { x: 1, y: 2, z: 3 }
  );
  assert.deepEqual(
    radar.resolveBombPosition({
      bomb: { carrier: '7' },
      players: [{ steamid: '7', position: { x: 4, y: 5, z: 6 } }]
    }),
    { x: 4, y: 5, z: 6 }
  );
  assert.equal(radar.resolveBombPosition({
    bomb: { state: 'defusing', carrier: '7', position: null },
    players: [{ steamid: '7', position: { x: 9, y: 9, z: 9 } }]
  }), null);
});


test('flattens inferno coverage into stable flame markers', () => {
  assert.deepEqual(radar.flattenInfernoFlames([{
    id: 'fire-1',
    flamesPosition: [{ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }]
  }]), [
    { id: 'fire-1:0', position: { x: 1, y: 2, z: 3 } },
    { id: 'fire-1:1', position: { x: 4, y: 5, z: 6 } }
  ]);
});

test('places one inferno marker at the coverage center', () => {
  assert.deepEqual(radar.resolveInfernoPosition({
    flamesPosition: [{ x: 0, y: 10, z: 2 }, { x: 20, y: 30, z: 6 }]
  }), { x: 10, y: 20, z: 4 });
  assert.equal(radar.resolveInfernoPosition({ flamesPosition: [] }), null);
});

test('smoke follows map crop and fire is one glyph at the centre of the burning cells', () => {
  const p = {x:40,y:100,z:0}, meta = maps.de_dust2;
  const project = (pos,axis,data) => radar.positionToPerc(pos,axis,data)*(axis==='x'?1.2:1.4);
  const smoke = radar.utilityFootprint({position:p},false,meta,project);
  const units = 100 / (1024*meta.resolution);
  assert.ok(Math.abs(smoke.width - 300*units*1.2)<1e-6);
  assert.ok(Math.abs(smoke.height - 300*units*1.4)<1e-6);
  assert.ok(Math.abs(smoke.left + smoke.width/2 - project(p,'x',meta))<1e-6);
  const fire = radar.utilityFootprint({flamesPosition:[p,{...p,x:240},null]},true,meta,project);
  assert.equal(fire.width,0);
  assert.equal(fire.height,0);
  assert.equal(fire.left,project({...p,x:140},'x',meta));
  assert.equal(fire.top,100-project(p,'y',meta));
  assert.equal(radar.utilityFootprint({flamesPosition:[]},true,meta),null);
});

test('hides bomb markers outside a live round', () => {
  assert.equal(radar.isBombVisible({ bomb: { state: 'planted' }, round: { phase: 'live' } }), true);
  assert.equal(radar.isBombVisible({ bomb: { state: 'planted' }, round: { phase: 'over' } }), false);
  assert.equal(radar.isBombVisible({ bomb: { state: 'dropped' }, phase: { phase: 'freezetime' } }), false);
});

test('labels all visible C4 states', () => {
  assert.equal(radar.bombMarkerText('dropped'), 'C4');
  assert.equal(radar.bombMarkerText('planting'), 'C4');
  assert.equal(radar.bombMarkerText('planted'), 'C4');
  assert.equal(radar.bombMarkerText('defusing'), 'C4');
});

test('drops a frag projectile after three stationary updates', () => {
  const history = new Map();
  const projectile = { id: 'frag-1', type: 'frag', position: { x: 1, y: 2, z: 3 } };
  assert.equal(radar.filterStationaryProjectiles([projectile], history).length, 1);
  assert.equal(radar.filterStationaryProjectiles([projectile], history).length, 1);
  assert.equal(radar.filterStationaryProjectiles([projectile], history).length, 1);
  assert.equal(radar.filterStationaryProjectiles([projectile], history).length, 0);
  assert.equal(radar.filterStationaryProjectiles([], history).length, 0);
  assert.equal(history.size, 0);
});
