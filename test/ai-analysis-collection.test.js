'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AIAnalysisCollector } = require('../ai-analysis');

function state(phase, kills = 0, score = 0) {
  return {
    _updateCount: 10,
    map: { name: 'de_mirage', phase, currentRound: score, roundsPerHalf: 12 },
    round: { phase: phase === 'live' ? 'freezetime' : phase },
    teams: { CT: { name: 'A', score }, T: { name: 'B', score: 0 } },
    players: [{
      steamid: '1', name: 'Player', team: 'CT', kills, deaths: 0, assists: 0,
      mvps: 0, score: kills * 2, money: 800, equipmentValue: 0,
      roundTotalDamage: kills * 20, roundKillHeadshots: 0,
    }],
    roundHistory: [],
    matchPhase: { isOvertime: false },
  };
}

test('ignores warmup data and begins collection only when the map becomes live', () => {
  const collector = new AIAnalysisCollector();
  collector.observe(state('warmup', 9));
  const waiting = collector.snapshot(state('warmup', 9));
  assert.equal(waiting.collection.status, 'waiting');
  assert.equal(waiting.players.length, 0);

  collector.observe(state('live', 1));
  const collecting = collector.snapshot(state('live', 1));
  assert.equal(collecting.collection.status, 'collecting');
  assert.equal(collecting.players[0].kills, 1);
});

test('returning to warmup clears the previous match accumulation', () => {
  const collector = new AIAnalysisCollector();
  collector.observe(state('live', 4, 3));
  collector.observe(state('warmup', 12));
  const waiting = collector.snapshot(state('warmup', 12));
  assert.equal(waiting.collection.status, 'waiting');
  assert.equal(waiting.players.length, 0);
});
