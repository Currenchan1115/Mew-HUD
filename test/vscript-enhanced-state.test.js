const test = require('node:test');
const assert = require('node:assert/strict');
const StateManager = require('../state-manager');

test('VScript events override inferred bomb, grenade, equipment and stat data', () => {
  const manager = new StateManager();
  manager.setDataMode('vscript');
  manager.update({
    map: { name: 'de_mirage', currentRound: 1 },
    round: { phase: 'live', winner: null, timer: { seconds: 90, phase: 'live' } },
    players: [{ steamid: '1', name: 'Alpha', team: 'T', hp: 100, isAlive: true, weapons: {} }],
  });

  const now = Date.now();
  let result = manager.applyEnhancedEvent({ type: 'bomb_planted', data: { planter: '1', site: 'A', position: { x: 10, y: 20, z: 0 }, plantTime: now, explodeTime: now + 30000 } });
  assert.equal(result.state.bomb.state, 'planted');
  assert.equal(result.state.bomb.site, 'A');
  assert.ok(result.state.bomb.timer <= 30 && result.state.bomb.timer > 29);

  result = manager.applyEnhancedEvent({ type: 'weapon_pickup', data: { steamid: '1', weapon: 'weapon_c4' } });
  assert.equal(result.state.players[0].hasC4, true);

  result = manager.applyEnhancedEvent({ type: 'grenade_spawn', data: { id: 'g1', grenadeType: 'smokegrenade', thrower: '1', team: 'T', position: { x: 30, y: 40, z: 0 } } });
  assert.equal(result.state.grenades.projectiles.length, 1);
  result = manager.applyEnhancedEvent({ type: 'grenade_detonated', data: { id: 'g1', grenadeType: 'smokegrenade', team: 'T', position: { x: 35, y: 45, z: 0 } } });
  assert.equal(result.state.grenades.smokes.length, 1);

  manager.applyEnhancedEvent({ type: 'player_damage', data: { attacker: '1', damage: 84 } });
  manager.applyEnhancedEvent({ type: 'player_kill', data: { attacker: '1' } });
  result = manager.applyEnhancedEvent({ type: 'round_end', data: { winner: 'T', reason: 'bomb_exploded' } });
  assert.deepEqual(result.state.enhanced.playerStats['1'], { damage: 84, firstKills: 1 });
  assert.equal(result.state.enhanced.rounds, 1);
  assert.equal(result.state.round.winReason, 'bomb_exploded');

  result = manager.applyEnhancedEvent({ type: 'bomb_exploded', data: {} });
  assert.equal(result.state.bomb.state, 'exploded');
});

test('ordinary GSI mode ignores enhanced events', () => {
  const manager = new StateManager();
  const result = manager.applyEnhancedEvent({ type: 'bomb_planted', data: { site: 'B' } });
  assert.equal(result.ignored, true);
  assert.equal(manager.getClientState().enhanced.connected, false);
});
