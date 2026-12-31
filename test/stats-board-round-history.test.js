const test = require('node:test');
const assert = require('node:assert/strict');
const StateManager = require('../state-manager');
const { parseGSI } = require('../gsi-parser');

function packet({
  ct = 0,
  t = 0,
  round = ct + t,
  phase = 'live',
  winner = null,
  reason = null,
  roundWins = null,
} = {}) {
  return {
    map: {
      name: 'de_mirage',
      phase: 'live',
      currentRound: round,
      roundsPerHalf: 24,
      ...(roundWins ? { roundWins } : {}),
    },
    teams: { CT: { score: ct }, T: { score: t } },
    round: {
      phase,
      winner,
      winReason: reason,
      timer: { seconds: 60, phase: 'live' },
    },
    matchPhase: {
      isOvertime: ct >= 12 && t >= 12,
      otNumber: ct >= 12 && t >= 12 ? 1 : 0,
      ctMatchPoint: ct === 12 && t < 12,
      tMatchPoint: t === 12 && ct < 12,
    },
    players: [],
  };
}

test('records each round once with its winner and end reason', () => {
  const manager = new StateManager();
  manager.update(packet());
  manager.update(packet({ ct: 1, round: 1, phase: 'over', winner: 'CT', reason: 'elimination' }));
  manager.update(packet({ ct: 1, round: 1, phase: 'over', winner: 'CT', reason: 'elimination' }));
  manager.update(packet({ ct: 1, round: 2 }));
  manager.update(packet({ ct: 1, t: 1, round: 2, phase: 'over', winner: 'T', reason: 'bomb_exploded' }));

  assert.deepEqual(manager.getClientState().roundHistory, [
    { winner: 'CT', reason: 'elimination', round: 1, ctScore: 1, tScore: 0 },
    { winner: 'T', reason: 'bomb_exploded', round: 2, ctScore: 1, tScore: 1 },
  ]);
  manager.destroy();
});

test('starts a fresh timeline when overtime begins', () => {
  const manager = new StateManager();
  manager.update(packet({ ct: 12, t: 11, round: 23 }));
  manager.update(packet({
    ct: 12,
    t: 12,
    round: 24,
    phase: 'over',
    winner: 'T',
    reason: 'bomb_exploded',
  }));

  assert.deepEqual(manager.getClientState().roundHistory, []);
  manager.destroy();
});

test('uses GSI round_wins reasons, including timeout rounds', () => {
  const manager = new StateManager();
  manager.update(packet({
    roundWins: [
      { round: 1, winner: 'CT', reason: 'elimination' },
      { round: 2, winner: 'T', reason: 'time' },
    ],
  }));

  assert.deepEqual(manager.getClientState().roundHistory, [
    { winner: 'CT', reason: 'elimination', round: 1, ctScore: 1, tScore: 0 },
    { winner: 'T', reason: 'time', round: 2, ctScore: 1, tScore: 1 },
  ]);
  manager.destroy();
});

test('clears cached round_wins when the same map restarts at zero to zero', () => {
  const manager = new StateManager();
  manager.update(packet({
    ct: 1,
    t: 1,
    round: 2,
    roundWins: [
      { round: 1, winner: 'CT', reason: 'elimination' },
      { round: 2, winner: 'T', reason: 'time' },
    ],
  }));
  assert.equal(manager.getClientState().roundHistory.length, 2);

  manager.update(packet({ ct: 0, t: 0, round: 0 }));
  assert.deepEqual(manager.getClientState().roundHistory, []);
  manager.destroy();
});

test('normalizes OT-relative GSI round_wins before building the timeline', () => {
  const manager = new StateManager();
  manager.update(parseGSI({
    map: {
      name: 'de_mirage', phase: 'live', round: 25,
      team_ct: { score: 13 }, team_t: { score: 12 },
      round_wins: { 1: 'ct_win_time' },
    },
    round: { phase: 'over', win_team: 'CT' },
  }));

  assert.deepEqual(manager.getClientState().roundHistory, [
    { winner: 'CT', reason: 'time', round: 25, ctScore: 1, tScore: 0 },
  ]);
  manager.destroy();
});

test('keeps a 15:14 OT1 flow consistent when GSI uses OT-relative keys', () => {
  const manager = new StateManager();
  manager.update(parseGSI({
    map: {
      name: 'de_mirage', phase: 'live', round: 29,
      team_ct: { score: 15 }, team_t: { score: 14 },
      round_wins: {
        1: 'ct_win_elimination', 2: 't_win_bomb', 3: 'ct_win_defuse',
        4: 't_win_elimination', 5: 'ct_win_time',
      },
    },
    round: { phase: 'over', win_team: 'CT' },
  }));

  const history = manager.getClientState().roundHistory;
  assert.deepEqual(history.map(entry => entry.round), [25, 26, 27, 28, 29]);
  assert.deepEqual(history.map(entry => entry.winner), ['CT', 'T', 'CT', 'T', 'CT']);
  assert.equal(history.filter(entry => entry.winner === 'CT').length, 3);
  assert.equal(history.filter(entry => entry.winner === 'T').length, 2);
  manager.destroy();
});

test('maps the first OT2-relative key to global round 31', () => {
  const manager = new StateManager();
  manager.update(parseGSI({
    map: {
      name: 'de_mirage', phase: 'live', round: 31,
      team_ct: { score: 16 }, team_t: { score: 15 },
      round_wins: { 1: 't_win_bomb' },
    },
    round: { phase: 'over', win_team: 'T' },
  }));

  assert.deepEqual(manager.getClientState().roundHistory, [
    { winner: 'T', reason: 'bomb_exploded', round: 31, ctScore: 0, tScore: 1 },
  ]);
  manager.destroy();
});
