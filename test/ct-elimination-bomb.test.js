const test = require('node:test');
const assert = require('node:assert/strict');
const StateManager = require('../state-manager');

function livePlayer(steamid, team, hp) {
  return { steamid, team, hp, isAlive: hp > 0 };
}

test('CT elimination ends a planted-bomb cycle and restores the round timer', () => {
  const manager = new StateManager();
  manager.update({
    round: { phase: 'live', winner: null, timer: { seconds: 90, phase: 'live' } },
    bomb: { state: 'planted', position: null, carrier: null },
    players: [
      livePlayer('ct-1', 'CT', 100),
      livePlayer('ct-2', 'CT', 100),
      livePlayer('t-1', 'T', 100),
    ],
  });

  const result = manager.update({
    round: { phase: 'live', winner: null, timer: { seconds: 7, phase: 'over' } },
    bomb: { state: 'planted', position: null, carrier: null },
    players: [
      livePlayer('ct-1', 'CT', 0),
      livePlayer('ct-2', 'CT', 0),
      livePlayer('t-1', 'T', 100),
    ],
  });

  assert.equal(result.state.round.phase, 'over');
  assert.equal(result.state.round.winner, 'T');
  assert.equal(result.state.round.winReason, 'ct_elimination');
  assert.equal(result.state.bomb.timer, 0);
  assert.equal(result.state.round.timer.seconds, 7);
  assert.equal(result.state.round.timer.phase, 'over');
  manager.destroy();
});

test('an incomplete CT roster is not treated as an elimination', () => {
  const manager = new StateManager();
  manager.update({
    round: { phase: 'live', winner: null },
    bomb: { state: 'planted' },
    players: [
      livePlayer('ct-1', 'CT', 100),
      livePlayer('ct-2', 'CT', 100),
      livePlayer('t-1', 'T', 100),
    ],
  });

  const result = manager.update({
    round: { phase: 'live', winner: null },
    bomb: { state: 'planted' },
    players: [
      livePlayer('ct-1', 'CT', 0),
      livePlayer('t-1', 'T', 100),
    ],
  });

  assert.equal(result.state.round.phase, 'live');
  assert.equal(result.state.round.winner, null);
  manager.destroy();
});
