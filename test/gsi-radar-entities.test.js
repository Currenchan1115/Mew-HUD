const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGSI } = require('../gsi-parser');
const StateManager = require('../state-manager');

test('empty GSI grenade set clears every entity category', () => {
  assert.deepEqual(parseGSI({ grenades: {} }).grenades, {
    smokes: [],
    infernos: [],
    flashbangs: [],
    projectiles: []
  });
});

test('parses smoke and moving projectiles without an owner record', () => {
  const grenades = parseGSI({
    grenades: {
      smoke1: { type: 'smoke', effecttime: '12', position: '1,2,3' },
      frag1: { type: 'frag', position: '4,5,6', velocity: '8,0,0' }
    }
  }).grenades;
  assert.equal(grenades.smokes.length, 1);
  assert.equal(grenades.smokes[0].team, '');
  assert.equal(grenades.projectiles.length, 1);
  assert.equal(grenades.projectiles[0].team, '');
});

test('filters malformed positions and malformed inferno flames', () => {
  const grenades = parseGSI({
    grenades: {
      smoke1: { type: 'smoke', effecttime: '12', position: 'Infinity,2,3' },
      fire1: { type: 'inferno', flames: { a: '1,2,3', b: 'invalid' } }
    }
  }).grenades;
  assert.equal(grenades.smokes.length, 0);
  assert.deepEqual(grenades.infernos[0].flamesPosition, [{ x: 1, y: 2, z: 3 }]);
});

test('preserves grenade owner team for deployed effects', () => {
  const grenades = parseGSI({
    allplayers: { '7': { team: 'T' } },
    grenades: {
      smoke1: { type: 'smoke', owner: '7', effecttime: '12', position: '1,2,3' },
      fire1: { type: 'inferno', owner: '7', flames: { a: '4,5,6' } },
      flash1: { type: 'flashbang', owner: '7', lifetime: '1.5', position: '7,8,9' }
    }
  }).grenades;
  assert.equal(grenades.smokes[0].team, 'T');
  assert.equal(grenades.infernos[0].team, 'T');
  assert.equal(grenades.flashbangs[0].team, 'T');
});

test('preserves authoritative planting state when player activity is absent', () => {
  const parsed = parseGSI({
    bomb: { state: 'planting', player: '7', position: '10,20,30' },
    allplayers: {
      '7': {
        name: 'Planter',
        team: 'T',
        state: { health: 100 },
        position: '10,20,30',
        weapons: {
          weapon_0: { name: 'weapon_c4', type: 'C4', state: 'active' }
        }
      }
    }
  });
  assert.equal(parsed.players[0].isPlanting, false);
  assert.equal(parsed.bomb.state, 'planting');
});

test('preserves authoritative dropped state over stale C4 inventory', () => {
  const parsed = parseGSI({
    bomb: { state: 'dropped', position: '40,50,60' },
    allplayers: {
      '7': {
        name: 'Former carrier',
        team: 'T',
        state: { health: 100 },
        position: '10,20,30',
        weapons: {
          weapon_0: { name: 'weapon_c4', type: 'C4', state: 'holstered' }
        }
      }
    }
  });
  assert.equal(parsed.bomb.state, 'dropped');
  assert.deepEqual(parsed.bomb.position, { x: 40, y: 50, z: 60 });
});

test('recognizes string planting activity from allplayers GSI', () => {
  const parsed = parseGSI({
    allplayers: {
      '7': {
        name: 'Planter',
        team: 'T',
        activity: 'planting',
        state: { health: 100 },
        position: '10,20,30',
        weapons: {
          weapon_0: { name: 'weapon_c4', type: 'C4', state: 'active' }
        }
      }
    }
  });
  assert.equal(parsed.players[0].isPlanting, true);
  assert.equal(parsed.bomb.state, 'planting');
  assert.equal(parsed.bomb.carrier, '7');
});

test('state manager clears stale grenades and exposes radar data', () => {
  const manager = new StateManager();
  manager.update({ grenades: { smokes: [{ id: 's1' }], infernos: [], flashbangs: [], projectiles: [] } });
  manager.update({ grenades: { smokes: [], infernos: [], flashbangs: [], projectiles: [] } });
  const clientState = manager.getClientState();
  assert.deepEqual(clientState.players, []);
  assert.deepEqual(clientState.grenades, { smokes: [], infernos: [], flashbangs: [], projectiles: [] });
  manager.destroy();
});

test('observed-player fallback packets do not collapse a full roster', () => {
  const manager = new StateManager();
  const full = parseGSI({
    map: { name: 'de_mirage' },
    player: { steamid: '7' },
    allplayers: {
      '7': { name: 'Alpha', team: 'CT', state: { health: 100 }, position: '1,2,3' },
      '8': { name: 'Bravo', team: 'T', state: { health: 100 }, position: '4,5,6' },
    },
  });
  manager.update(full);

  const partial = parseGSI({
    map: { name: 'de_mirage' },
    player: { steamid: '8', name: 'Bravo', team: 'T', state: { health: 72 } },
  });
  assert.equal(partial._playersSnapshot, 'partial');
  manager.update(partial);

  const players = manager.getClientState().players;
  assert.equal(players.length, 2);
  assert.equal(players.find(player => player.steamid === '7').isObserved, false);
  assert.equal(players.find(player => player.steamid === '8').isObserved, true);
  assert.equal(players.find(player => player.steamid === '8').hp, 72);
  manager.destroy();
});

test('a later full allplayers snapshot still replaces the preserved roster', () => {
  const manager = new StateManager();
  manager.update(parseGSI({
    map: { name: 'de_mirage' },
    allplayers: {
      '7': { name: 'Alpha', team: 'CT', state: { health: 100 } },
      '8': { name: 'Bravo', team: 'T', state: { health: 100 } },
    },
  }));
  const replacement = parseGSI({
    map: { name: 'de_mirage' },
    allplayers: {
      '9': { name: 'Charlie', team: 'CT', state: { health: 100 } },
    },
  });
  assert.equal(replacement._playersSnapshot, 'full');
  manager.update(replacement);
  assert.deepEqual(manager.getClientState().players.map(player => player.steamid), ['9']);
  manager.destroy();
});

test('defusing packet keeps the planted C4 coordinates', () => {
  const manager = new StateManager();
  const planted = { x: 100, y: 200, z: 10 };
  const merged = manager._mergeState(
    { ...manager.getFullState(), bomb: { state: 'planted', position: planted, carrier: null } },
    { bomb: { state: 'defusing', position: null, carrier: '7' } }
  );
  assert.deepEqual(merged.bomb.position, planted);
  manager.destroy();
});

test('planted C4 radar position stays fixed until the bomb cycle ends', () => {
  const manager = new StateManager();
  const planted = { x: 100, y: 200, z: 10 };

  manager.update({ bomb: { state: 'planted', position: planted, carrier: '7' } });
  manager.update({ bomb: { state: 'planted', position: { x: 900, y: 800, z: 20 }, carrier: '7' } });
  assert.deepEqual(manager.getClientState().bomb.position, planted);

  manager.update({ bomb: { state: 'defusing', position: { x: 850, y: 750, z: 20 }, carrier: '8' } });
  assert.deepEqual(manager.getClientState().bomb.position, planted);

  manager.update({ bomb: { state: 'dropped', position: { x: 300, y: 400, z: 5 }, carrier: null } });
  assert.deepEqual(manager.getClientState().bomb.position, { x: 300, y: 400, z: 5 });

  manager.update({ bomb: { state: 'planted', position: { x: 500, y: 600, z: 15 }, carrier: '9' } });
  assert.deepEqual(manager.getClientState().bomb.position, { x: 500, y: 600, z: 15 });
  manager.destroy();
});

test('generic firebomb uses the actual inventory, not the thrower team, until landing', t => {
  const manager=new StateManager();
  t.after(()=>manager.destroy());
  const carrier=(team,weapon)=>({team,state:{health:100},weapons:weapon?
    {weapon_0:{name:'weapon_'+weapon,state:'active',type:'Grenade'}}:{}});
  const update=(ct,terror,grenades,round=5)=>manager.update(parseGSI({
    map:{name:'de_mirage',round},round:{phase:'live'},
    allplayers:{'1':carrier('CT',ct),'2':carrier('T',terror)},grenades
  })).state.grenades.projectiles;
  const fire=owner=>({owner,type:'firebomb',position:'50,50,0',velocity:'20,30,0'});
  const grenades={a:fire('1'),b:fire('2')};
  update('molotov','incgrenade',{});
  update(null,null,{});
  const thrown=update(null,null,grenades);
  assert.deepEqual(thrown.map(p=>[p.type,p.team]),[['molotov','CT'],['incgrenade','T']]);
  assert.deepEqual(update('incgrenade','molotov',grenades),thrown);
  assert.deepEqual(update(null,null,grenades,6).map(p=>p.type),['firebomb','firebomb']);
  assert.equal(update(null,null,{a:{...fire('1'),type:'molotov'}})[0].type,'molotov');
});

test('partial GSI can identify a dropped inventory slot on the release packet', t => {
  const manager=new StateManager();
  t.after(()=>manager.destroy());
  const {state}=manager.update(parseGSI({
    previously:{allplayers:{'7':{weapons:{weapon_3:{name:'weapon_molotov'}}}}},
    allplayers:{'7':{team:'CT',weapons:{}}},
    grenades:{f:{owner:'7',type:'firebomb',position:'1,2,3',velocity:'10,0,0'}}
  }));
  assert.equal(state.grenades.projectiles[0].type,'molotov');
});

test('a generic bounce keeps the reported incendiary weapon in enhanced mode',t=>{
  const manager=new StateManager();
  t.after(()=>manager.destroy());
  manager.setDataMode('vscript');
  const event=(type,grenadeType)=>manager.applyEnhancedEvent({type,data:{
    id:'1',grenadeType,thrower:'7',team:'CT',position:{x:1,y:2,z:0}
  }}).state.grenades.projectiles[0];
  assert.equal(event('grenade_spawn','weapon_molotov').type,'molotov');
  assert.equal(event('grenade_bounce','firebomb').type,'molotov');
});
