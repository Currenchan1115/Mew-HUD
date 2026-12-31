const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MD3KillFeed,
  normalizeWeaponIconName,
  activeWeaponName,
} = require('../hud/js/md3-killfeed');
const { RoundVictimHistory } = require('../hud/js/round-victim-history');

function player(overrides) {
  return {
    steamid: '1',
    name: 'Player',
    team: 'CT',
    kills: 0,
    deaths: 0,
    roundKills: 0,
    roundKillHeadshots: 0,
    weapons: { active: 'weapon_ak47', slots: [] },
    ...overrides,
  };
}

test('tracks defeated players by killer and resets between rounds', () => {
  const history = new RoundVictimHistory(5);
  const killer = player({ steamid: 'killer', name: 'Killer' });
  const first = player({ steamid: 'victim-1', name: 'Victim 1', team: 'T' });
  const second = player({ steamid: 'victim-2', name: 'Victim 2', team: 'T' });

  history.add({ killer, victim: first });
  history.add({ killer, victim: second });
  history.add({ killer, victim: first });

  assert.deepEqual(history.get(killer).map((item) => item.steamid), ['victim-1', 'victim-2']);
  history.reset();
  assert.deepEqual(history.get(killer), []);
});

test('normalizes GSI weapon names to HUD SVG filenames', () => {
  assert.equal(normalizeWeaponIconName('weapon_ak47'), 'ak47');
  assert.equal(normalizeWeaponIconName('weapon_m4a4'), 'm4a1');
  assert.equal(normalizeWeaponIconName('weapon_knife_default_t'), 'knife_t');
  assert.equal(normalizeWeaponIconName(''), 'world');
});

test('resolves active weapon from parsed slot data', () => {
  assert.equal(activeWeaponName(player({
    weapons: {
      active: null,
      slots: [
        { name: 'weapon_glock', state: 'holstered' },
        { name: 'weapon_awp', state: 'active' },
      ],
    },
  })), 'weapon_awp');
});

test('first player snapshot does not create phantom kill notices', () => {
  const feed = new MD3KillFeed();
  const events = feed.update([
    player({ steamid: 'ct', kills: 8 }),
    player({ steamid: 't', team: 'T', deaths: 8 }),
  ], null, { phase: 'live' });
  assert.deepEqual(events, []);
});

test('detects weapon, headshot, team colors, and fourth-kill emphasis', () => {
  const feed = new MD3KillFeed();
  feed.update([
    player({ steamid: 'ct', name: 'Killer', kills: 3, roundKills: 3, roundKillHeadshots: 1 }),
    player({ steamid: 't', name: 'Victim', team: 'T', deaths: 3 }),
  ], null, { phase: 'live' });

  const events = feed.update([
    player({
      steamid: 'ct',
      name: 'Killer',
      kills: 4,
      roundKills: 4,
      roundKillHeadshots: 2,
      weapons: { active: 'weapon_ak47', slots: [] },
    }),
    player({ steamid: 't', name: 'Victim', team: 'T', deaths: 4 }),
  ], null, { phase: 'live' });

  assert.equal(events.length, 1);
  assert.equal(events[0].killerName, 'Killer');
  assert.equal(events[0].victimName, 'Victim');
  assert.equal(events[0].killerTeam, 'ct');
  assert.equal(events[0].victimTeam, 't');
  assert.equal(events[0].weapon, 'ak47');
  assert.equal(events[0].headshot, true);
  assert.equal(events[0].roundKills, 4);
  assert.equal(events[0].multikill, true);
});

test('freezetime clears the cycle and primes cumulative match stats', () => {
  const feed = new MD3KillFeed();
  feed.update([
    player({ steamid: 'ct', kills: 4 }),
    player({ steamid: 't', team: 'T', deaths: 4 }),
  ], null, { phase: 'live' });

  const frozen = feed.update([
    player({ steamid: 'ct', kills: 4, roundKills: 0 }),
    player({ steamid: 't', team: 'T', deaths: 4 }),
  ], null, { phase: 'freezetime' });
  assert.deepEqual(frozen, []);

  const nextRound = feed.update([
    player({ steamid: 'ct', kills: 5, roundKills: 1 }),
    player({ steamid: 't', team: 'T', deaths: 5 }),
  ], null, { phase: 'live' });
  assert.equal(nextRound.length, 1);
  assert.equal(nextRound[0].multikill, false);
});


test('normalizes every externally supplied special-kill flag', () => {
  const feed = new MD3KillFeed();
  feed._render = () => {};
  const event = feed.addEvent({
    killerName: 'Killer',
    victimName: 'Victim',
    killerTeam: 'ct',
    victimTeam: 't',
    weapon: 'weapon_awp',
    headshot: true,
    throughWall: true,
    throughSmoke: true,
    blindKill: true,
    noScope: true,
    airborne: true,
    domination: true,
    revenge: true,
    suicide: true,
  });

  assert.equal(event.weapon, 'awp');
  assert.equal(event.headshot, true);
  assert.equal(event.penetrated, true);
  assert.equal(event.throughSmoke, true);
  assert.equal(event.attackerBlind, true);
  assert.equal(event.noScope, true);
  assert.equal(event.inAir, true);
  assert.equal(event.domination, true);
  assert.equal(event.revenge, true);
  assert.equal(event.suicide, true);
});

test('matches an assist increment even when the assister is on the other team', () => {
  const feed = new MD3KillFeed();
  feed.update([
    player({ steamid: 'killer', name: 'Killer', team: 'CT' }),
    player({ steamid: 'victim', name: 'Victim', team: 'T' }),
    player({ steamid: 'assist', name: 'Assist', team: 'T' }),
  ], null, { phase: 'live' });

  const event = feed.update([
    player({ steamid: 'killer', name: 'Killer', team: 'CT', kills: 1, roundKills: 1 }),
    player({ steamid: 'victim', name: 'Victim', team: 'T', deaths: 1 }),
    player({ steamid: 'assist', name: 'Assist', team: 'T', assists: 1 }),
  ], null, { phase: 'live' })[0];

  assert.equal(event.assisterName, 'Assist');
  assert.equal(event.assisterTeam, 't');
});

test('marks a kill when GSI reports the attacker as flashed around the kill snapshot', () => {
  const feed = new MD3KillFeed();
  feed.update([
    player({ steamid: 'killer', name: 'Killer', flashDuration: 180 }),
    player({ steamid: 'victim', name: 'Victim', team: 'T' }),
  ], null, { phase: 'live' });

  const event = feed.update([
    player({ steamid: 'killer', name: 'Killer', kills: 1, roundKills: 1, flashDuration: 80 }),
    player({ steamid: 'victim', name: 'Victim', team: 'T', deaths: 1 }),
  ], null, { phase: 'live' })[0];

  assert.equal(event.attackerBlind, true);
});

test('prefers a same-team assister when several assist counters change together', () => {
  const feed = new MD3KillFeed();
  feed.update([
    player({ steamid: 'killer', name: 'Killer', team: 'CT' }),
    player({ steamid: 'victim', name: 'Victim', team: 'T' }),
    player({ steamid: 'enemy-assist', name: 'Enemy Assist', team: 'T' }),
    player({ steamid: 'team-assist', name: 'Team Assist', team: 'CT' }),
  ], null, { phase: 'live' });

  const event = feed.update([
    player({ steamid: 'killer', name: 'Killer', team: 'CT', kills: 1, roundKills: 1 }),
    player({ steamid: 'victim', name: 'Victim', team: 'T', deaths: 1 }),
    player({ steamid: 'enemy-assist', name: 'Enemy Assist', team: 'T', assists: 1 }),
    player({ steamid: 'team-assist', name: 'Team Assist', team: 'CT', assists: 1 }),
  ], null, { phase: 'live' })[0];

  assert.equal(event.assisterName, 'Team Assist');
  assert.equal(event.assisterTeam, 'ct');
});

for (const first of ['kill','death']) {
  test('joins split GSI updates once, with ' + first + ' first', () => {
    const feed = new MD3KillFeed();
    const live = {phase:'live'};
    const attacker = player({steamid:'a'}), victim = player({steamid:'b',team:'T'});
    const helper = player({steamid:'c',name:'Helper'});
    const kill = {...attacker,kills:1,roundKills:1,roundKillHeadshots:1};
    const death = {...victim,deaths:1};
    const assist = {...helper,assists:1};
    feed.update([attacker,victim,helper],null,live);
    const split = first === 'kill' ? [kill,victim,assist] : [attacker,death,assist];
    assert.deepEqual(feed.update(split,null,live),[]);
    assert.deepEqual(feed.update(split,null,live),[]);
    const final = [kill,death,assist];
    const result = feed.update(final,null,live);
    assert.equal(result.length,1);
    assert.equal(result[0].assisterName,'Helper');
    assert.equal(result[0].headshot,true);
    assert.deepEqual(feed.update(final,null,live),[]);
  });
}

test('does not join a previous round or an expired counter to a new death', () => {
  const feed = new MD3KillFeed();
  const a = player({steamid:'a'}), b = player({steamid:'b',team:'T'});
  const live = {phase:'live'};
  feed.prime([a,b]);
  feed.update([{...a,kills:1},b],null,live);
  feed.unpaired[0].until = Date.now() - 1;
  assert.deepEqual(feed.update([{...a,kills:1},{...b,deaths:1}],null,live),[]);
  feed.update([a,b],null,{phase:'freezetime'});
  assert.deepEqual(feed.update([{...a,kills:1},b],null,live),[]);
});

test('demo jumps do not flood the feed and external events support uppercase sides', () => {
  const feed = new MD3KillFeed();
  const a = player({steamid:'a'}), b = player({steamid:'b',team:'T'});
  feed.prime([a,b]);
  assert.deepEqual(feed.update([{...a,kills:3},{...b,deaths:3}],null,{phase:'live'}),[]);
  const notice = feed.addEvent({killerTeam:'T',victimTeam:'CT',roundKills:4,assisterName:'Helper'});
  assert.equal(notice.killerTeam,'t');
  assert.equal(notice.assisterTeam,'t');
  assert.equal(notice.victimTeam,'ct');
  assert.equal(notice.multikill,true);
});
