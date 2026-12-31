// Mew HUD radar adaptation, 2026. Includes work derived from Boltobserv (GPL-3.0).
// See THIRD_PARTY.md for provenance and changes.
(function (root, factory) {
  var api = factory(root ? root.MewRadarUI?.geometry :
    typeof require === 'function' ? require('./mew-radar.js').geometry : null);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) {
    root.MD3Radar = api;
    root.md3Radar = api.createRadar(root.document);
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', root.md3Radar.init, { once: true });
    } else {
      root.md3Radar.init();
    }
  }
})(typeof window !== 'undefined' ? window : null, function (mapGeometry) {
  'use strict';

  function normalizeMapName(name) {
    var value = String(name || '').trim().replace(/\\/g, '/');
    if (!value) return '';
    var parts = value.split('/').filter(Boolean);
    return String(parts[parts.length - 1] || '').replace(/.vpk$/i, '').toLowerCase();
  }
  function resolveMatchMapIndex(match, liveMapName) {
    var rows = match && Array.isArray(match.maps) ? match.maps : [];
    var live = normalizeMapName(liveMapName);
    if (live && rows.length) {
      var matched = rows.findIndex(function (row) {
        return normalizeMapName(row && row.mapName) === live;
      });
      if (matched >= 0) return matched;
    }
    return Math.max(0, Math.min(rows.length ? rows.length - 1 : 0, Number(match && match.currentMapIndex) || 0));
  }

  function splitIndexForPosition(position, mapData) {
    if (!position || !mapData || !Array.isArray(mapData.splits)) return -1;
    var z = Number(position.z);
    if (!Number.isFinite(z)) return -1;
    for (var i = 0; i < mapData.splits.length; i++) {
      var bounds = mapData.splits[i] && mapData.splits[i].bounds;
      if (bounds && z > Number(bounds.bottom) && z < Number(bounds.top)) return i;
    }
    return -1;
  }

  function positionToPerc(position, axis, mapData) {
    if (!position || !mapData || (axis !== 'x' && axis !== 'y')) return null;
    var coordinate = Number(position[axis]);
    var offset = Number(mapData.offset && mapData.offset[axis]);
    var resolution = Number(mapData.resolution);
    if (!Number.isFinite(coordinate) || !Number.isFinite(offset) || !Number.isFinite(resolution) || resolution === 0) {
      return null;
    }
    var percentage = ((coordinate + offset) / resolution) / 1024 * 100;
    var splitIndex = splitIndexForPosition(position, mapData);
    if (splitIndex >= 0) percentage += Number(mapData.splits[splitIndex].offset[axis]) || 0;
    return percentage;
  }

  function forwardToAngle(forward) {
    if (!forward) return 0;
    var x = Number(forward.x);
    var y = Number(forward.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    var angle = Math.atan2(x,y)*180/Math.PI;
    return ((angle % 360) + 360) % 360;
  }

  function normalizeSteamId(value) {
    var id = String(value || '').trim();
    if (/^\d{17}$/.test(id)) return id;
    var account = id.match(/^\[U:(\d+):(\d+)\]$/i);
    if (account) return String(BigInt('76561197960265728') + BigInt(account[2]));
    var legacy = id.match(/^STEAM_(\d+):(\d+):(\d+)$/i);
    if (legacy) return String(BigInt('76561197960265728') + BigInt(legacy[3]) * BigInt(2) + BigInt(legacy[2]));
    return id;
  }

  function isPlayerAlive(player) {
    if (!player) return false;
    if (player.isAlive === false || player.alive === false) return false;
    var healthValues = [player.hp, player.health, player.state && player.state.health];
    for (var i = 0; i < healthValues.length; i++) {
      if (healthValues[i] !== undefined && healthValues[i] !== null &&
          Number.isFinite(Number(healthValues[i]))) {
        return Number(healthValues[i]) > 0;
      }
    }
    return true;
  }
  // Snapshot scalar values: consecutive HUD frames may share the player object.
  // null resets the visual, zero keeps a current pulse, positive counts new shots.
  function createShotTracker() {
    let gun, round, clip;
    return function sample(player, currentRound) {
      const w = player?.weapons;
      const name = w?.active;
      const ammo = w?.activeAmmo?.clip;
      if (!name || !Number.isInteger(ammo) || ammo < 0 || w.isReloading || player.isReloading ||
          !isPlayerAlive(player) || (name !== w.primary && name !== w.secondary)) {
        gun = null;
        return null;
      }
      const shots = round === currentRound && gun === name && clip >= ammo ? clip - ammo : null;
      gun = name;
      round = currentRound;
      clip = ammo;
      return shots;
    };
  }

  var BOMB_SITE_COORDS = {
    de_dust2: { A: [1400, -2000], B: [-1000, 2500] },
    de_mirage: { A: [-1000, -600], B: [1500, 2500] },
    de_inferno: { A: [2000, -600], B: [-1500, 1500] },
    de_nuke: { A: [-400, -1300], B: [400, 1300] },
    de_ancient: { A: [0, -1500], B: [1500, 0] },
    de_anubis: { A: [-1000, -500], B: [1000, 2000] },
    de_train: { A: [-400, -1200], B: [1000, 800] },
    de_overpass: { A: [-1200, -1200], B: [500, 1500] },
    de_vertigo: { A: [-800, -400], B: [1000, 200] },
    de_cache: { A: [200, -1500], B: [-1000, 1000] }
  };

  // Keep damage feedback local to the marker so it does not affect map layout.
  var playerHealthByKey = new Map();

  function isBombCarriedByPlayer(state) {
    var bomb = state && state.bomb;
    if (!bomb) return false;
    var stateName = String(bomb.state || '').toLowerCase();
    if (['planting', 'planted', 'defusing', 'defused', 'exploded'].indexOf(stateName) >= 0) return false;
    return (Array.isArray(state.players) ? state.players : []).some(function (player) {
      if (!isPlayerAlive(player) || !(player.team === 'T' || player.team === 'TERRORIST')) return false;
      return player.hasC4 === true || (stateName !== 'dropped' && bomb.carrier != null &&
        String(bomb.carrier) === String(player.steamid));
    });
  }
  function resolveBombPosition(state) {
    var bomb = state && state.bomb;
    if (!bomb) return null;
    var bombState = String(bomb.state || '').toLowerCase();
    var hasBombPosition = bomb.position &&
      Number.isFinite(Number(bomb.position.x)) &&
      Number.isFinite(Number(bomb.position.y));
    if (bombState === 'dropped') return hasBombPosition ? bomb.position : null;
    if (bombState === 'planted' || bombState === 'defusing') {
      return hasBombPosition ? bomb.position : null;
    }
    if (hasBombPosition) return bomb.position;
    var players = Array.isArray(state.players) ? state.players : [];
    var carrier = players.find(function (player) {
      return player && bomb.carrier != null && String(player.steamid) === String(bomb.carrier);
    });
    return carrier && carrier.position ? carrier.position : null;
  }
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function displayMapName(mapName) {
    return mapName.replace(/^de_/, '').replace(/_/g, ' ').toUpperCase() || 'TACTICAL MAP';
  }

  function flattenInfernoFlames(infernos) {
    var flames = [];
    (infernos || []).forEach(function (inferno, infernoIndex) {
      var positions = inferno && inferno.flamesPosition;
      if (!Array.isArray(positions)) return;
      positions.forEach(function (position, flameIndex) {
        if (!position) return;
        flames.push({
          id: String(inferno.id || 'inferno-' + infernoIndex) + ':' + flameIndex,
          position: position
        });
      });
    });
    return flames;
  }

  function resolveInfernoPosition(inferno) {
    if (!inferno) return null;
    if (inferno.position && Number.isFinite(Number(inferno.position.x)) && Number.isFinite(Number(inferno.position.y))) return inferno.position;
    var positions = Array.isArray(inferno.flamesPosition) ? inferno.flamesPosition.filter(function (position) {
      return position && Number.isFinite(Number(position.x)) && Number.isFinite(Number(position.y));
    }) : [];
    if (!positions.length) return null;
    var total = positions.reduce(function (sum, position) {
      sum.x += Number(position.x);
      sum.y += Number(position.y);
      sum.z += Number(position.z) || 0;
      return sum;
    }, { x: 0, y: 0, z: 0 });
    return { x: total.x / positions.length, y: total.y / positions.length, z: total.z / positions.length };
  }

  // GSI reports effecttime in elapsed game seconds. Enhanced events carry a deadline.
  function smokeProgress(entity, now = Date.now()) {
    const remaining = entity.expiresAt > 0 ? (entity.expiresAt - now) / 1000 : 20 - entity.time;
    if (!Number.isFinite(remaining) || remaining > 3) return null;
    return Math.max(0, remaining / 3);
  }

  // The smoke has a map-space footprint. Fire uses one anchored glyph
  // without a coverage layer, even if GSI supplies many individual cells.
  function utilityFootprint(entity, isFire, data, project = positionToPerc) {
    const ref = isFire ? resolveInfernoPosition(entity) : entity.position;
    if (!ref) return null;
    const x0 = project(ref, 'x', data), y0 = project(ref, 'y', data);
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) return null;
    if (isFire) return { left:x0, top:100-y0, width:0, height:0 };
    const dx = project({...ref, x:Number(ref.x)+150}, 'x', data) - x0;
    const dy = project({...ref, y:Number(ref.y)+150}, 'y', data) - y0;
    if (!(dx > 0 && dy > 0)) return null;
    return { left:x0-dx, top:100-y0-dy, width:2*dx, height:2*dy };
  }

  function isBombVisible(state) {
    var bombState = state && state.bomb && state.bomb.state;
    if (['dropped', 'planting', 'planted', 'defusing'].indexOf(bombState) === -1) return false;
    var phases = [
      state && state.round && state.round.phase,
      state && state.map && state.map.phase,
      state && state.phase && state.phase.phase
    ].map(function (phase) { return String(phase || '').toLowerCase(); });
    return !phases.some(function (phase) {
      return ['over', 'warmup', 'freezetime', 'gameover', 'intermission'].indexOf(phase) >= 0;
    });
  }

  function bombMarkerText(state) {
    return ['dropped', 'planting', 'planted', 'defusing'].indexOf(state) >= 0 ? 'C4' : '';
  }

  function projectileGlyph(type, team) {
    const name = String(type || '').toLowerCase().replace(/^weapon_/, '').replace(/_projectile$/, '');
    if (name === 'incendiary') return 'incgrenade';
    if (name === 'firebomb') return team === 'T' ? 'molotov' : 'incgrenade';
    if (name === 'frag') return 'hegrenade';
    if (name === 'smoke') return 'smokegrenade';
    return name;
  }

  // GSI can remove the entity without a final stationary packet. Prefer the
  // explicit event, otherwise use the last raw coordinate, never the eased icon.
  function createBurstTracker() {
    let flying = new Map();
    const emitted = new Set();
    function reset() {
      flying.clear();
      emitted.clear();
    }
    function update(grenades) {
      const active = new Map(), bursts = [];
      function emit(key, kind, entity) {
        if (!entity.position || emitted.has(key)) return;
        emitted.add(key);
        const team = entity.team || flying.get(key)?.team || '';
        bursts.push({kind, team, position:{...entity.position}});
      }
      for (const p of grenades.projectiles || []) {
        const type = projectileGlyph(p.type, p.team);
        if (!p.position || !['flashbang','hegrenade'].includes(type)) continue;
        const id = String(p.id ?? '');
        const raw = p.entityId ?? (p.kind === 'projectile' ? id :
          id.startsWith(p.type) ? id.slice(p.type.length) : id);
        const key = type + ':' + raw;
        if (!flying.has(key)) emitted.delete(key);
        active.set(key, {kind:type, team:p.team || flying.get(key)?.team, position:p.position, enhanced:p.kind === 'projectile'});
      }
      for (const f of grenades.flashbangs || []) emit('flashbang:'+f.id, 'flashbang', f);
      for (const h of grenades.explosions || []) emit('hegrenade:'+h.id, 'hegrenade', h);
      if (Array.isArray(grenades.projectiles)) {
        for (const [key,p] of flying) {
          if (!active.has(key) && !p.enhanced) emit(key, p.kind, p);
        }
        flying = active;
      }
      return bursts;
    }
    return {update,reset};
  }

  function filterStationaryProjectiles(projectiles, history) {
    var active = new Set();
    var visible = [];
    (projectiles || []).forEach(function (projectile, index) {
      if (!projectile || !projectile.position) return;
      var key = String(projectile.id || 'projectile-' + index);
      active.add(key);
      var previous = history.get(key);
      var position = projectile.position;
      var distance = previous ? Math.hypot(
        Number(position.x) - previous.x,
        Number(position.y) - previous.y,
        Number(position.z || 0) - previous.z
      ) : Infinity;
      var stationaryFrames = previous && distance < 1 ? previous.stationaryFrames + 1 : 0;
      history.set(key, {
        x: Number(position.x),
        y: Number(position.y),
        z: Number(position.z || 0),
        stationaryFrames: stationaryFrames
      });
      var type = String(projectile.type || '').toLowerCase();
      var isFrag = type === 'frag' || type === 'hegrenade';
      if (!isFrag || stationaryFrames < 3) visible.push(projectile);
    });
    history.forEach(function (_value, key) {
      if (!active.has(key)) history.delete(key);
    });
    return visible;
  }

  // Coordinates use the finished 520 x 441 art, not the square game texture.
  // Overview: tight, middle and loose opening shots.
  // Lead is seconds of runway reserved for a sustained rotation.
  // Each region is [centre X, centre Y, capture radius in art pixels, max zoom].
  // Sites apply to the objective. Lanes guide nearby fights without tracking a player.
  const cameraMaps = {
    de_dust2: {
      overview: [1.24, 1.14, 1.07], lead: .52,
      sites: [[381,94,71,3.2], [139.5,72.5,67,3.8]],
      lanes: [[398,202,68,2.4], [244,177,71,2.8], [134,176,53,3.2]] // Long, mid doors, tunnels
    },
    de_mirage: {
      overview: [1.18, 1.12, 1.065], lead: .46,
      sites: [[273,365,76,3.2], [101,102,72,3.8]],
      lanes: [[246,186,88,2.54], [165,115,41,3], [361,316,61,2.8]] // Window, short, palace
    },
    de_inferno: {
      overview: [1.22, 1.13, 1.065], lead: .39,
      sites: [[403.5,301,76,3.45], [250.5,101,64,3.8]],
      lanes: [[240,202,63,2.8], [306,283,67,3], [341,368,56,3.2]] // Banana, top mid, apartments
    },
    de_ancient: {
      overview: [1.28, 1.16, 1.075], lead: .44,
      sites: [[172,112,68,3.2], [371,182,68,3.45]],
      lanes: [[238,189,63,2.8], [195,163,36,3.2], [364,254,53,3]] // Mid, donut, cave/ramp
    },
    de_anubis: {
      overview: [1.32, 1.18, 1.08], lead: .47,
      sites: [[372,111,73,3.45], [177,221,68,3.2]],
      lanes: [[259,185,63,2.8], [292,268,67,2.54], [370,206,49,3]] // Bridge, canals, A main
    },
    de_overpass: {
      overview: [1.34, 1.18, 1.08], lead: .55,
      sites: [[235,98,63,3], [325,149,66,3.45]],
      lanes: [[148,211,84,2.4], [220,221,58,2.8], [358,213,56,3]] // Long, bathrooms, monster
    },
    de_train: {
      overview: [1.19, 1.11, 1.06], lead: .56,
      sites: [[320,232,88,2.8], [276,357,79,3]],
      lanes: [[323,167,73,2.4], [411,108,62,2.54], [193,269,56,3]] // Yard, ivy, connector
    },
    de_cache: {
      overview: [1.18, 1.11, 1.06], lead: .51,
      sites: [[166,96,79,3], [185,375,67,3.45]],
      lanes: [[231,223,88,2.4], [264,109,55,2.8], [277,333,59,3]] // Mid, A main, checkers
    },
    de_nuke: {
      overview: [1.26, 1.14, 1.07], lead: .43, seam: 230, across: 1.18,
      sites: [[284,111.5,55,3.45], [279,324,62,3.8]],
      lanes: [[302,181,70,2.4], [225,128,46,3.2], [289,262,36,3]] // Yard, lobby, lower ramp
    },
    de_vertigo: {
      overview: [1.4, 1.23, 1.09], lead: .37, seam: 250, across: 1.12,
      // No calibrated bombsite stencil. Use the actual C4 and the nearby routes.
      sites: [],
      lanes: [[311,171,66,3.45], [192,76,55,3.2], [254,114,52,2.8], [225,346,75,3]]
    }
  };

  function cameraRegion(profile, focus, objective) {
    if (!profile) return null;
    const px = focus.x * 5.2, py = focus.y * 4.41;
    let best = null, nearest = Infinity;
    function inspect([x, y, radius, ceiling]) {
      if (profile.seam && (y < profile.seam) !== (py < profile.seam)) return;
      const d = Math.hypot(x - px, y - py);
      if (d > radius || d >= nearest) return;
      nearest = d;
      best = { x:x/5.2, y:y/4.41, ceiling };
    }
    profile.sites.forEach(inspect);
    if (!objective || !profile.sites.length) profile.lanes.forEach(inspect);
    return best;
  }

  // Work in the projected map's 0..100 coordinates. Interpolating the half-size
  // together with the centre keeps a framing edge on a continuous path.
  function createRadarCamera() {
    const wide = { x: 50, y: 50, r: 50 };
    const view = { ...wide }, speed = { x: 0, y: 0, r: 0 };
    const tracks = new Map();
    let target = wide, round = null, hold = 0, release = null, paused = false;
    let previousCount = 0, objective = false, ending = false;
    let pending = null, shotAge = 0, mode = 'wide', rate = 6.1;
    function reset(snap = true) {
      tracks.clear();
      target = wide;
      pending = null;
      shotAge = 0;
      mode = 'wide';
      rate = 9;
      previousCount = hold = 0;
      objective = paused = ending = false;
      round = release = null;
      if (snap) {
        Object.assign(view, wide);
        speed.x = speed.y = speed.r = 0;
      }
    }

    function smooth(lo, hi, value) {
      const t = clamp((value - lo) / (hi - lo), 0, 1);
      return t * t * (3 - 2 * t);
    }
    function distance(a, b) {
      return Math.hypot(a.x - b.x, (a.y - b.y) * 441 / 520);
    }
    function track(key, point, now) {
      const prev = tracks.get(key);
      const dt = prev ? (now - prev.at) / 1000 : 0;
      if (prev && dt >= 0 && dt < 0.012) return prev;
      let vx = 0, vy = 0;
      // Ignore seeks, reconnects and jumps between floors. Only anticipate
      // sustained movement, never a turn of the observed player's camera.
      if (dt > 0 && dt < 0.6 && distance(point, prev) < 1.2 + dt * 13) {
        const mix = 1 - Math.exp(-dt * 5);
        vx = prev.vx + (clamp((point.x - prev.x) / dt, -9, 9) - prev.vx) * mix;
        vy = prev.vy + (clamp((point.y - prev.y) / dt, -10, 10) - prev.vy) * mix;
      }
      const sample = { x: point.x, y: point.y, at: now, vx, vy };
      tracks.set(key, sample);
      return sample;
    }
    function finish(confirmed) {
      if (release === null || (confirmed && !ending)) {
        ending = confirmed;
        release = confirmed ? 0.85 : 0.42;
        target = { ...view };
        pending = null;
        speed.x = speed.y = speed.r = 0;
      }
    }

    function takeShot(next, kind, urgent) {
      const travel = distance(view, next);
      rate = urgent ? 10.5 : next.r > view.r ? 8.8 :
        (objective ? 7.6 : 6.1) - 1.6 * smooth(4, 24, travel);
      target = next;
      mode = kind;
      shotAge = 0;
      pending = null;
    }

    // A rotating team can finish its retake approach entirely inside a
    // wide shot. Recompose once when a substantially tighter shot persists.
    function frame(next, kind, urgent, fit = 1) {
      if (urgent) return takeShot(next, kind, true);
      // Compare against the usable rectangle of the current shot. A loose
      // overview can tighten without anyone moving across its outer edge.
      const occupancy = (50 / target.r) / fit;
      const regroup = kind === mode && occupancy < .76 && next.r <= target.r * .875;
      if ((!regroup && kind === mode) || kind === 'wide') {
        pending = null;
        return;
      }
      const opening = next.r > target.r;
      const delay = regroup ? 0.62 : opening ? 0.23 : objective ? 0.32 : 0.52;
      if (!pending || pending.kind !== kind) {
        pending = { kind, remaining: Math.max(delay, (regroup ? 1.65 : objective ? 0.85 : 1.3) - shotAge) };
        if (mode === 'wide' || opening) pending.remaining = delay;
      }
      pending.next = next;
    }

    function update(state, project, now, artwork, width = 520, height = 441) {
      const map = state.map || {}, timer = state.round?.timer || {};
      const phases = [map.phase, state.round?.phase, timer.phase, state.phase?.phase];
      const key = map.currentRound ?? map.round ?? round;
      const bombState = String(state.bomb?.state || '').toLowerCase();
      if (phases.some(p => ['warmup','freezetime','intermission','gameover','prepare'].includes(p))) {
        reset(false);
        return;
      }
      paused = !!state.timeout?.active || phases.some(p => /^(paused|timeout|technical)/.test(p));
      if (paused) return;
      if (phases.includes('over') || bombState === 'defused' || bombState === 'exploded') {
        finish(true);
        return;
      }
      if (round !== null && key !== round) reset(false);
      round = key;
      const players = [], active = new Set();
      let ct = 0, t = 0;
      (Array.isArray(state.players) ? state.players : []).forEach((player, index) => {
        if (!isPlayerAlive(player)) return;
        const side = String(player.team || '').toUpperCase();
        const isT = side === 'T' || side === 'TERRORIST';
        if (!isT && !['CT','COUNTER-TERRORIST','COUNTER_TERRORIST'].includes(side)) return;
        const id = String(player.steamid || 'slot-' + index);
        const point = project(player.position, id);
        if (!point) return;
        const motion = track(id, point, now);
        active.add(id);
        if (isT) t++; else ct++;
        players.push({ ...point, isT, vx: motion.vx, vy: motion.vy,
          weight: 1 + (player.isObserved ? 0.36 : 0) + (player.hasC4 ? 0.6 : 0) });
      });
      for (const id of tracks.keys()) if (!active.has(id)) tracks.delete(id);
      const bomb = isBombVisible(state) && !isBombCarriedByPlayer(state)
        ? project(resolveBombPosition(state)) : null;
      const planted = bombState === 'planted' || bombState === 'defusing';
      const count = players.length;
      // A retake can continue after the last T dies.
      if (!ct || (!t && !(planted && bomb))) {
        finish(count > 0);
        return;
      }
      release = null;
      ending = false;
      if (previousCount > count) hold = 0.38;
      previousCount = count;
      objective = !!bomb && (planted || bombState === 'planting');

      // Weight the centre towards the line of contact without ever removing
      // silent lurkers, isolated defenders or a dropped bomb from the fit.
      for (const p of players) {
        // Once planted, the approach to the C4 is still a close engagement
        // even when no T remains. A last frag must not start a zoom-out.
        let nearest = planted && bomb && !p.isT ? distance(p, bomb) : 100;
        for (const q of players) if (q.isT !== p.isT) nearest = Math.min(nearest, distance(p, q));
        const near = 1 - smooth(7, 27, nearest);
        p.weight += near * 1.45;
      }
      const points = players.slice();
      if (bomb) points.push({ ...bomb, vx: 0, vy: 0, weight: objective ? 4 : 1.2 });
      let minX = 100, maxX = 0, minY = 100, maxY = 0, sumX = 0, sumY = 0, mass = 0;
      const box = mapGeometry?.[artwork];
      const profile = box && cameraMaps[artwork];
      // The lower deck is drawn below the upper one. A staircase or a C4
      // on the other deck needs a two-floor shot, even in a 1v1.
      const seam = profile?.seam ? profile.seam / 4.41 : 0;
      const lower = p => p.lower ?? (p.y >= seam);
      const across = !!seam && points.some(lower) && points.some(p => !lower(p));
      const lead = profile?.lead ?? .42;
      // Projected coordinates already include each map's own crop. Reserve
      // equal pixel margins on all sides in the actual (non-square) viewport.
      const aspect = width / height;
      const safeY = fraction => 1 - (1 - fraction) * aspect;
      let urgent = false;
      for (const p of points) {
        // Test the actual marker, not its forecast. Use velocity only to
        // leave room after a cut. Use a wider buffer after a boundary breach.
        if (target.r < 50 && (Math.abs(p.x-target.x) > target.r*0.83 ||
            Math.abs(p.y-target.y) > target.r*safeY(0.83)))
          urgent = true;
        const x = p.x + p.vx * lead, y = p.y + p.vy * lead;
        minX = Math.min(minX, p.x, x); maxX = Math.max(maxX, p.x, x);
        minY = Math.min(minY, p.y, y); maxY = Math.max(maxY, p.y, y);
        sumX += x * p.weight; sumY += y * p.weight; mass += p.weight;
      }

      const spanX = (maxX - minX) * width / 100;
      const spanY = (maxY - minY) * height / 100;
      const inset = width * (urgent ? .14 : .125);
      const fitX = (width - 2*inset) / Math.max(spanX, .01);
      const fitY = (height - 2*inset) / Math.max(spanY, .01);
      const maxZoom = Math.min(fitX, fitY);
      // Keep the short axis centred while the entire painted width/height fits.
      // If an outlying player or C4 needs more room, visibility takes priority.
      function aim(min, max, focus, axis, radius, padding, overview) {
        const half = box ? (axis === 'x' ? box.width : box.height) / 2 : 50;
        const overflow = Math.max(0, half - radius);
        // Long, edge-hugging fights shouldn't sit under the rounded edge.
        // Allow a little negative space on that side only when the whole
        // group is there, without panning an already visible short axis.
        const edge = profile && !overview
          ? smooth(.18, .64, (Math.abs((min+max)/2 - 50) - overflow) / radius)
            * smooth(0, 10, overflow) : 0;
        const gutter = box ? radius * (.12 + .25*edge) * (axis === 'y' ? aspect : 1)
          : overview ? 0 : Math.min(5.5, (50 - radius) * 0.45);
        // Avoid panning for a sliver of crop on the shorter axis.
        const travel = overview && box && overflow < 2 ? 0 : overflow + Math.min(gutter, 2 * overflow);
        const centre = clamp(focus, 50 - travel, 50 + travel);
        const safe = radius * (axis === 'y' ? safeY(padding) : padding);
        return clamp(centre, max - safe, min + safe);
      }
      if (across) {
        // Keep discrete steps; a slow walk down the other floor must not
        // change the zoom on every packet.
        const zoom = profile.across <= maxZoom ? profile.across : maxZoom >= 1.08 ? 1.08 : 1;
        if (zoom < 1.06) return frame(wide, 'wide', urgent || target.r < 50);
        const r = 50 / zoom;
        const pad = urgent ? .72 : .77;
        // Hold the seam near the middle until the last player or bomb changes floors.
        return frame({ x:aim(minX,maxX,50,'x',r,pad,true),
                       y:aim(minY,maxY,seam,'y',r,pad,true), r },
                     'floors', urgent || (mode !== 'floors' && target.r < r - .01), maxZoom);
      }
      // The playable outline guides composition, never eligibility. Anubis
      // can use the side gutters even when a player hugs the eastern wall.
      // Compare physical lengths, not percentages of two different axes.
      const artW = width * (box?.width ?? 100) / 100;
      const artH = height * (box?.height ?? 100) / 100;
      const shape = Math.min(artW, artH) / Math.max(artW, artH);
      const fill = .83 + .08 * (1 - smooth(.56, 1, shape));
      const focus = objective ? bomb : {x:(minX+maxX)/2, y:(minY+maxY)/2};
      const anchor = cameraRegion(profile, focus, objective);
      const ceiling = Math.min(maxZoom, anchor?.ceiling ?? (objective ? 3.8 : 3.2));
      const desired = Math.min(ceiling, maxZoom * fill + .04);
      // Discrete steps keep a moving boundary from turning into a zoom slider.
      const [tight, normal, slight] = profile?.overview ?? [1.18, 1.12, 1.065];
      let zoom = 1;
      for (const z of [slight,normal,tight,1.32,1.5,1.72,1.96,2.2,2.4,2.54,2.8,3,3.2,3.45,3.8])
        if (z <= desired && z > zoom) zoom = z;
      if (zoom === 1) return frame(wide, 'wide', urgent);
      const r = 50 / zoom;
      const overview = !objective && zoom <= 1.5;
      function focusAxis(min, max, mean, axis) {
        const mid = (min + max) / 2;
        // Long lanes get some breathing room down the route, but the
        // players and C4 always have the last word on the safe rectangle.
        const centre = overview ? mid : mid + .48 * (mean - mid);
        let stable = anchor && !overview ? (objective ? anchor[axis] : .55*anchor[axis] + .45*centre) : centre;
        if (objective && profile && !profile.sites.length) stable = focus[axis];
        if (seam && axis === 'y' && r < 23) {
          stable = maxY < seam ? Math.min(stable, seam-r) : Math.max(stable, seam+r);
        }
        return aim(min, max, stable, axis, r, urgent ? 0.72 : 0.77, overview);
      }
      const shot = { x: focusAxis(minX, maxX, sumX / mass, 'x'),
                     y: focusAxis(minY, maxY, sumY / mass, 'y'), r };
      const kind = objective ? (planted ? 'retake' : 'site') : 'action';
      frame(shot, kind, urgent, maxZoom);
    }

    function step(dt) {
      if (paused) return view;
      hold = Math.max(0, hold - dt);
      shotAge += dt;
      if (release !== null && (release -= dt) <= 0) {
        target = wide;
        mode = 'wide';
        rate = 5.2;
      }
      if (pending && (pending.remaining -= dt) <= 0 && (!hold || pending.next.r >= view.r)) {
        const remaining = Math.min(dt, -pending.remaining);
        if (dt > remaining) advance(dt - remaining);
        dt = remaining;
        takeShot(pending.next, pending.kind, false);
      }
      return advance(dt);
    }
    function advance(dt) {
      // Exact critically damped spring. Open up promptly for rotations, settle
      // slowly on a push, and use a longer pullback after the round.
      const decay = Math.exp(-rate * dt);
      for (const axis of ['x','y','r']) {
        const delta = view[axis] - target[axis];
        const v = speed[axis];
        const d = (v + rate * delta) * dt;
        view[axis] = target[axis] + (delta + d) * decay;
        speed[axis] = (v - rate * d) * decay;
        if (Math.abs(view[axis] - target[axis]) < 0.001 && Math.abs(speed[axis]) < 0.005) {
          view[axis] = target[axis];
          speed[axis] = 0;
        }
      }
      return view;
    }
    return { update, step, reset };
  }


  // Match the HUD clock's game sample, including the fractional part lost
  // when GSI's seconds are rounded. A paused demo must not run this down.
  function radarSeconds(state) {
    const timer = state.round?.timer || {};
    const sample = state._radarSampleAt || state._timestamp;
    const left = Number(timer.seconds);
    const exact = (timer.phaseEndsAt - sample) / 1000;
    return timer.phaseEndsAt && sample && Math.abs(left - exact) < 0.6 ? exact : left;
  }

  const SPAWN_RETURN_SECONDS = 4;
  const SPAWN_IN_DURATION = 1.34, SPAWN_OUT_DURATION = 1.48;

  // Integrate a cosine velocity ramp. Both velocity and acceleration reach
  // zero at the ends, with a short constant-speed section in the middle.
  function spawnProgress(t, ratio) {
    if (t <= 0 || t >= 1) return clamp(t, 0, 1);
    const ramp = .38;
    const edge = Math.min(t, 1 - t);
    const distance = edge < ramp
      ? (edge - ramp / Math.PI * Math.sin(Math.PI * edge / ramp)) / 2
      : edge - ramp / 2;
    const u = distance / (1 - ramp);
    const phase = t < .5 ? u : 1 - u;
    // Soften the perceived speed near 1x. Apply the same fraction to the
    // crop, translation and scale so neither team drifts on the way back.
    if (Math.abs(ratio - 1) < .001) return phase;
    const optical = (Math.pow(ratio, phase) - 1) / (ratio - 1);
    return .6 * phase + .4 * optical;
  }

  function spawnFraming(state, project, width, height) {
    const phases = [state.round?.phase, state.round?.timer?.phase, state.phase?.phase];
    if (state.timeout?.active || state.phase?.timeout?.active ||
        [state.map?.phase, ...phases].some(p => /^(paused|timeout|technical|over|gameover|warmup|intermission)/.test(p)) ||
        !phases.some(p => p === 'freezetime' || p === 'prepare') ||
        phases.includes('live') || !(radarSeconds(state) > SPAWN_RETURN_SECONDS) ||
        !Array.isArray(state.players)) return null;

    const groups = [[], []];
    for (const player of state.players) {
      if (!isPlayerAlive(player)) continue;
      const side = player.team;
      const team = side === 'T' || side === 'TERRORIST' ? 1 :
        ['CT','COUNTER-TERRORIST','COUNTER_TERRORIST'].includes(side) ? 0 : -1;
      if (team < 0) continue;
      const pos = player.position && project(player.position);
      if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
      groups[team].push(pos);
    }
    if (groups.some(group => !group.length)) return null;
    const boxes = groups.map((group, team) => {
      const xs = group.map(p => p.x), ys = group.map(p => p.y);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      return {team, x:(left+right)/2, y:(top+bottom)/2, w:right-left, h:bottom-top};
    });

    // Keep north up. Prefer a cut across the empty strip between the two
    // formations, favouring the axis that gives the players more space.
    let best = null;
    for (const vertical of [true, false]) {
      const axis = vertical ? 'x' : 'y', span = vertical ? 'w' : 'h';
      const [a,b] = boxes.slice().sort((a,b) => a[axis] - b[axis]);
      const near = a[axis] + a[span]/2, far = b[axis] - b[span]/2;
      const gap = (far - near) * (vertical ? width : height) / 100;
      if (gap < 54) continue;
      const roomX = width * (vertical ? .5 : 1) - 62;
      const roomY = height * (vertical ? 1 : .5) - 62;
      // Keep the first exits and cover in shot, even for very tight spawns.
      const fit = Math.min(roomX * 100 / (width * Math.max(a.w,b.w,.01)),
                           roomY * 100 / (height * Math.max(a.h,b.h,.01)));
      const zoom = Math.min(4.5, fit * .86);
      const score = zoom * Math.sqrt(gap);
      if (zoom >= 1.65 && (!best || score > best.score))
        best = {vertical, cut:(near+far)/2, panes:[a,b], zoom, score};
    }
    return best;
  }

  function createRadar(doc) {
    var elements = {};
    var maps = null;
    var mapsPromise = null;
    var requestedMap = '';
    var currentMap = '';
    var mapData = null;
    var lastState = null;
    var mapToken = 0;
    var playerMarkers = new Map();
    var bombSiteMarkers = new Map();
    var playerLastAlivePositions = new Map();
    var smokeMarkers = new Map();
    var infernoMarkers = new Map();
    const burstTracker = createBurstTracker();
    const bursts = new Set();
    let grenadeRound = null;
    var projectileMarkers = new Map();
    var projectileHistory = new Map();
    var radarConfig = { scale: 1, playerMode: 'number', followAction: true, spawnZoom: true, autoCollapseMapBar: true };
    var camera = createRadarCamera();
    var matchConfig = {};
    var playerRecords = new Map();
    var playerRecordsVersion = 0;
    var configReceived = false;
    var unboundNames = new Map();
    var playerMotionFrame = null;
    var lastMotionTime = 0;
    var mapBarCollapsed = false;
    var mew = null;
    function projected(position,axis,data){
      var percent=positionToPerc(position,axis,data);
      return mew ? mew.project(percent,axis,currentMap) : percent;
    }
    function toggleSchedule(){
      if(!mew)return;
      stopFallback();barHandled=true;
      mew.schedule();
    }
    var autoCollapseTimer = null;
    var previousRoundPhase = '';
    // Focus zoom should enlarge markers only slightly. The scene still zooms
    // fully, while marker coordinates remain controlled by their outer node.
    var RADAR_MARKER_VISUAL_CAP = 1.16;

    function cacheElements() {
      elements.container = doc.getElementById('radar-container');
      if (!elements.container) return false;
      elements.title = doc.getElementById('radar-map-name');
      elements.status = doc.getElementById('radar-status');
      elements.matchLine = doc.getElementById('radar-match-line');
      elements.pickLogo = doc.getElementById('radar-pick-logo');
      elements.mapScore = doc.getElementById('radar-map-score');
      elements.mapSequence = doc.getElementById('radar-map-sequence');
      elements.scene = doc.getElementById('radar-scene');
      elements.map = doc.getElementById('radar-map-image');
      elements.logos = doc.getElementById('radar-map-logos');
      elements.buyzones = doc.getElementById('radar-map-buyzones');
      elements.players = doc.getElementById('radar-players');
      elements.entities = doc.getElementById('radar-entities');
      elements.unknown = doc.getElementById('radar-unknown-text');
      elements.bomb = doc.getElementById('radar-bomb');
      if(!mew && doc.defaultView?.MewRadarUI){
        mew=doc.defaultView.MewRadarUI.mount(elements.container);
        elements.container.classList.add('mew-radar');
        mew.collapse(mapBarCollapsed);
      }
      return true;
    }

    function init() {
      if (!cacheElements()) return;
      startPlayerMotion();
      var root = doc.defaultView;
      if (root && root.fetch) {
        Promise.all([root.fetch('/api/hud-config'), root.fetch('/api/players')])
          .then(function (responses) { return Promise.all(responses.map(function (response) { return response.ok ? response.json() : null; })); })
          .then(function (data) {
            if (!configReceived && data[0]) setConfig(data[0]);
            // The socket includes match overrides. A slower archive GET must not undo them.
            if (!playerRecordsVersion && Array.isArray(data[1])) setPlayerRecords(data[1]);
          }).catch(function () {});
      }
      var fetchFn = doc.defaultView && doc.defaultView.fetch;
      if (fetchFn) {
        fetchFn.call(doc.defaultView, '/api/features')
          .then(function (response) { return response.ok ? response.json() : null; })
          .then(function (features) {
            if (features) setVisible(features.radar !== false);
          })
          .catch(function () {});
      }
      if (lastState || (doc.defaultView && doc.defaultView.matchState)) {
        update(lastState || doc.defaultView.matchState);
      }
    }

    // Only the two map textures are duplicated. The real markers keep their
    // observer ring, portraits, aim and C4 state through both transitions.
    let split = null, sceneWidth = 388, sceneHeight = 329;
    function createSpawnPane() {
      const pane = doc.createElement('div'), scene = doc.createElement('div');
      pane.className = 'md3-radar__spawn';
      scene.className = 'md3-radar__scene';
      const players = doc.createElement('div');
      players.className = 'md3-radar__players';
      for (const layer of [elements.map, elements.buyzones]) {
        const image = layer.cloneNode(false);
        image.removeAttribute('id');
        scene.appendChild(image);
      }
      scene.appendChild(players);
      pane.appendChild(scene);
      elements.scene.parentNode.appendChild(pane);
      return {pane, scene, players};
    }

    function clearSplit() {
      if (!split) return;
      for (const view of split.views) {
        while (view.players.firstChild) elements.players.appendChild(view.players.firstChild);
        view.pane.remove();
      }
      elements.scene.style.visibility = '';
      split = null;
    }

    function updateSplit(state) {
      if (!elements.scene || !elements.players) return;
      const frame = radarConfig.spawnZoom && spawnFraming(state, cameraPoint, sceneWidth, sceneHeight);
      if (!frame) {
        if (split) split.open = false;
        return;
      }
      if (!split) {
        split = {frame, views:[createSpawnPane(), createSpawnPane()], t:0,
          reduce:doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches};
        elements.scene.style.visibility = 'hidden';
      }
      // Never flip the cut midway through an animation, even on demo seeks.
      const prev = split.frame;
      if (frame.vertical !== prev.vertical || frame.panes[0].team !== prev.panes[0].team) {
        split.open = false;
        return;
      }
      split.open = true;
      const moved = frame.panes.some((box,i) => {
        const old = prev.panes[i];
        return Math.abs(old.x-box.x) > .12 || Math.abs(old.y-box.y) > .12;
      });
      if (moved || Math.abs(prev.zoom-frame.zoom) > .04) split.frame = frame;
      for (const marker of playerMarkers.values()) {
        const side = marker.classList.contains('is-t') ? 1 : 0;
        const dest = split.views[side === frame.panes[0].team ? 0 : 1].players;
        if (marker.parentNode !== dest) {
          dest.appendChild(marker);
          // A respawn teleports players, it isn't movement from the last death.
          const m = marker._radarMotion;
          if (m) Object.assign(m,{x:m.targetX,y:m.targetY,vx:0,vy:0,settled:false});
        }
      }
    }

    function animateSplit(dt, width, height, zoom, dx, dy) {
      const {frame, views, open, reduce} = split;
      const step = open ? dt / SPAWN_IN_DURATION : -dt / SPAWN_OUT_DURATION;
      const t = split.t = reduce ? Number(open) : clamp(split.t + step, 0, 1);
      if (!t && !open) {
        clearSplit();
        return;
      }
      if (t === 1 && split.painted === frame && split.width === width && split.height === height) return;
      split.painted = t === 1 ? frame : null;
      split.width = width;
      split.height = height;
      const k = spawnProgress(t, frame.zoom / zoom);
      const vertical = frame.vertical;
      const size = vertical ? width : height;
      const origin = (frame.cut-50)*size*zoom/100 + (vertical ? dx : dy);
      const line = size/2 + origin*(1-k);
      const scale = zoom + (frame.zoom - zoom)*k;
      for (let i=0; i<2; i++) {
        const {pane,scene} = views[i], box = frame.panes[i];
        const cx = vertical ? (i ? 25 : -25) : 0;
        const cy = vertical ? 0 : (i ? 25 : -25);
        const x = width * (cx + (50-box.x)*frame.zoom)/100;
        const y = height * (cy + (50-box.y)*frame.zoom)/100;
        const cut = Math.max(0, (i ? line : size-line) + 2.5*k).toFixed(2)+'px';
        const edges = vertical ? (i ? '0 0 0 '+cut : '0 '+cut+' 0 0') :
                                 (i ? cut+' 0 0 0' : '0 0 '+cut+' 0');
        pane.style.clipPath = 'inset('+edges+' round '+(14*k).toFixed(2)+'px)';
        pane.style.backgroundColor = 'rgba(17,21,32,'+(k*.21).toFixed(3)+')';
        setFollowTransform(scale, dx+(x-dx)*k, dy+(y-dy)*k, scene);
      }
    }

    function setFollowTransform(scale, x, y, scene = elements.scene) {
      if (!scene) return;
      var sceneScale = Math.max(1, Number(scale) || 1);
      var markerScale = sceneScale > 1
        ? (1 + (RADAR_MARKER_VISUAL_CAP - 1) * (1 - Math.exp(-2.8 * (sceneScale - 1)))) / sceneScale
        : 1;
      scene.style.setProperty('--radar-marker-scale', markerScale.toFixed(4));
      scene.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + scale.toFixed(4) + ')';
    }

    function cameraPoint(position, id) {
      if (!position && id) position = playerLastAlivePositions.get(id);
      if (!position) return null;
      var x = projected(position, 'x', mapData);
      var y = projected(position, 'y', mapData);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const point = { x: clamp(x, 1.5, 98.5), y: clamp(100 - y, 1.5, 98.5) };
      if (mapData?.splits?.length && Number.isFinite(position.z))
        point.lower = splitIndexForPosition(position, mapData) >= 0;
      return point;
    }
    function updateFollowTarget(state) {
      if (!radarConfig.followAction || !mapData || !elements.players) {
        camera.reset(false);
        return;
      }
      camera.update(state, cameraPoint, performance.now(), mew ? currentMap : '', sceneWidth, sceneHeight);
    }

    function animateFollow(dt, width, height) {
      var view = camera.step(dt);
      var zoom = Math.max(1, 50 / view.r);
      const dx = (50 - view.x) * width * zoom / 100, dy = (50 - view.y) * height * zoom / 100;
      setFollowTransform(zoom, dx, dy);
      if (split) animateSplit(dt, width, height, zoom, dx, dy);
    }
    function setConfig(config) {
      configReceived = true;
      var hud = config && config.hud ? config.hud : config || {};
      var features = config && config.features ? config.features : null;
      radarConfig.scale = clamp(Number(hud.radarScale || 1), 0.75, 1.4);
      radarConfig.playerMode = hud.radarPlayerMode === 'photo' ? 'photo' : 'number';
      radarConfig.followAction = hud.radarFollowAction !== false;
      radarConfig.spawnZoom = hud.radarSpawnZoom !== false;
      var previousAutoCollapseMapBar = radarConfig.autoCollapseMapBar;
      radarConfig.autoCollapseMapBar = hud.autoCollapseMapBar !== false;
      if (!radarConfig.autoCollapseMapBar) {
        stopFallback();
        if(previousAutoCollapseMapBar && barStage===1)setMapBarCollapsed(false);
      }
      else if (previousAutoCollapseMapBar === false) {
        previousRoundPhase = '';
        syncRoundAutoCollapse(lastState || {});
      }
      if (features) setVisible(features.radar !== false);
      if (elements.container) elements.container.style.setProperty('--radar-scale', String(radarConfig.scale));
      render(lastState || {});
    }

    function setPlayerRecords(records) {
      playerRecords = new Map();
      unboundNames = new Map();
      playerRecordsVersion += 1;
      (records || []).forEach(function (record) {
        if (!record) return;
        const id = normalizeSteamId(record.steamId);
        if (id) playerRecords.set(id, record);
        else if (record.demoName) unboundNames.set(record.demoName.trim().toLowerCase(),record);
      });
      render(lastState || {});
    }

    function findPlayerRecord(player) {
      if (!player) return null;
      return playerRecords.get(normalizeSteamId(player.steamid))
        || unboundNames.get(String(player.name || '').trim().toLowerCase()) || null;
    }
    function setMatch(nextMatch) {
      matchConfig = nextMatch || {};
      updateMatchHeader();
    }

    function updateMatchHeader() {
      if(mew){
        mew.update(matchConfig,lastState||{},normalizeMapName(lastState?.map?.name)||currentMap);
        return;
      }
      if (!elements.matchLine || !elements.mapScore || !elements.pickLogo || !elements.mapSequence) return;
      var configuredMaps = Array.isArray(matchConfig.maps) ? matchConfig.maps : [];
      var maps = configuredMaps.length ? configuredMaps :
        (Array.isArray(matchConfig.mapPool) ? matchConfig.mapPool.map(function (name, index) {
          return { id: 'pool-' + index, mapName: name };
        }) : []);
      var liveMapName = normalizeMapName(lastState && lastState.map && lastState.map.name) || currentMap;
      var currentIndex = resolveMatchMapIndex({ maps: maps, currentMapIndex: matchConfig.currentMapIndex }, liveMapName);
      var map = maps[currentIndex] || {};
      var mapName = String(map.mapName || liveMapName || '').replace(/^de_/, '').replace(/_/g, ' ').toUpperCase();
      elements.matchLine.textContent = 'MAP ' + (currentIndex + 1) + ' · ' + (mapName || 'UNSET');
      var state = lastState || {};
      var liveCt = Number(state.teams && state.teams.CT && state.teams.CT.score) || 0;
      var liveT = Number(state.teams && state.teams.T && state.teams.T.score) || 0;
      var currentIsTeamB = matchConfig.sideTeamIds && matchConfig.teamB && matchConfig.sideTeamIds.CT === matchConfig.teamB;
      var liveA = currentIsTeamB ? liveT : liveCt;
      var liveB = currentIsTeamB ? liveCt : liveT;
      var liveIndex = resolveMatchMapIndex(matchConfig, liveMapName);
      var scoreA = currentIndex < liveIndex ? Number(map.scoreA) || 0 : liveA;
      var scoreB = currentIndex < liveIndex ? Number(map.scoreB) || 0 : liveB;
      elements.mapScore.textContent = scoreA + ' : ' + scoreB;
      var pickedBy = map.pickedBy || '';
      var teamId = pickedBy === 'teamA' ? matchConfig.teamA : pickedBy === 'teamB' ? matchConfig.teamB : '';
      var logo = teamId && matchConfig.teamLogos && matchConfig.teamLogos[teamId] ? matchConfig.teamLogos[teamId] : '';
      elements.pickLogo.innerHTML = logo ? '<img src="' + logo + '" alt="">' : (pickedBy === 'teamA' ? 'A' : pickedBy === 'teamB' ? 'B' : '');
      elements.pickLogo.classList.toggle('has-logo', Boolean(logo));
      elements.pickLogo.classList.toggle('is-set', Boolean(pickedBy));
      var visibleMaps = maps.length ? maps : [{ mapName: currentMap || '' }];
      var mapStripKey = JSON.stringify({
        currentIndex: currentIndex,
        teamA: matchConfig.teamA || '',
        teamB: matchConfig.teamB || '',
        sideTeamIds: matchConfig.sideTeamIds || {},
        teamLogos: matchConfig.teamLogos || {},
        teamColors: matchConfig.teamColors || {},
        maps: visibleMaps.map(function(item, index) {
          return {
            mapName: item && item.mapName || '',
            pickedBy: item && item.pickedBy || '',
            scoreA: index < currentIndex ? Number(item && item.scoreA) || 0 : null,
            scoreB: index < currentIndex ? Number(item && item.scoreB) || 0 : null
          };
        })
      });
      if (elements.mapSequence.dataset.renderKey === mapStripKey) return;
      elements.mapSequence.dataset.renderKey = mapStripKey;
      elements.mapSequence.innerHTML = '';
      visibleMaps.forEach(function(item, index) {
        var isHistory = index < currentIndex;
        var card = doc.createElement('div');
        var itemName = String(item && item.mapName || '').replace(/^de_/, '').replace(/_/g, ' ').toUpperCase() || 'UNSET';
        card.className = 'md3-radar__map-card ' + (isHistory ? 'is-history' : index === currentIndex ? 'is-current' : 'is-future');
        var markTeamSide = function(element, teamId) {
          var sideIds = matchConfig.sideTeamIds || {};
          if (teamId && teamId === sideIds.CT) element.classList.add('is-ct');
          else if (teamId && teamId === sideIds.T) element.classList.add('is-t');
        };

        var pickedBy = String(item && item.pickedBy || '').trim().toLowerCase();
        var pickedTeamId = pickedBy === 'teama' ? matchConfig.teamA : pickedBy === 'teamb' ? matchConfig.teamB : '';
        var pickedLogo = pickedTeamId && matchConfig.teamLogos && matchConfig.teamLogos[pickedTeamId]
          ? matchConfig.teamLogos[pickedTeamId]
          : '';

        if (index > currentIndex) {
          if (pickedTeamId) {
            var pickBadge = doc.createElement('span');
            // Future maps use the same inline pick marker as the active map so
            // the map strip has one consistent pick-language throughout.
            pickBadge.className = 'md3-radar__map-card-current-pick';
            markTeamSide(pickBadge, pickedTeamId);
            card.classList.add('has-pick');
            if (pickedLogo) {
              var pickLogo = doc.createElement('img');
              pickLogo.src = pickedLogo;
              pickLogo.alt = '';
              pickBadge.appendChild(pickLogo);
            } else {
              pickBadge.textContent = pickedBy === 'teama' ? 'A' : 'B';
            }
            card.appendChild(pickBadge);
          }
        }

        if (index === currentIndex && pickedTeamId) {
          var currentPickMark = doc.createElement('span');
          currentPickMark.className = 'md3-radar__map-card-current-pick';
          markTeamSide(currentPickMark, pickedTeamId);
          if (pickedLogo) {
            var currentPickImage = doc.createElement('img');
            currentPickImage.src = pickedLogo;
            currentPickImage.alt = '';
            currentPickMark.appendChild(currentPickImage);
          } else {
            currentPickMark.textContent = pickedBy === 'teama' ? 'A' : 'B';
          }
          card.appendChild(currentPickMark);
        }

        var name = doc.createElement('span');
        name.className = 'md3-radar__map-card-name';
        // A five-map series is the narrowest map-strip state. Keep short map
        // names at the normal display size, and compact only longer labels.
        if (visibleMaps.length >= 5 && itemName.length > 5) {
          name.classList.add(itemName.length > 7 ? 'is-extra-compact' : 'is-compact');
        }
        name.textContent = itemName;
        card.appendChild(name);

        if (isHistory) {
          var historyScoreA = Number(item && item.scoreA) || 0;
          var historyScoreB = Number(item && item.scoreB) || 0;
          var winnerId = historyScoreA > historyScoreB
            ? matchConfig.teamA
            : historyScoreB > historyScoreA
              ? matchConfig.teamB
              : '';
          markTeamSide(card, winnerId);
          var winnerColor = winnerId && matchConfig.teamColors && matchConfig.teamColors[winnerId]
            ? String(matchConfig.teamColors[winnerId]).trim()
            : '';
          if (/^#[0-9a-f]{6}$/i.test(winnerColor)) {
            card.classList.add('has-representative-color');
            card.style.setProperty('--radar-map-winner-color', winnerColor);
          }
          var winnerLogo = winnerId && matchConfig.teamLogos && matchConfig.teamLogos[winnerId]
            ? matchConfig.teamLogos[winnerId]
            : '';

          if (winnerLogo) {
            var watermark = doc.createElement('img');
            watermark.className = 'md3-radar__map-card-logo';
            watermark.src = winnerLogo;
            watermark.alt = '';
            card.insertBefore(watermark, name);
          }

          var score = doc.createElement('span');
          score.className = 'md3-radar__map-card-score';
          score.textContent = historyScoreA + ':' + historyScoreB;
          card.appendChild(score);
        }

        elements.mapSequence.appendChild(card);
      });
    }

    function setVisible(visible) {
      if (!elements.container) cacheElements();
      if (elements.container) elements.container.hidden = visible === false;
    }

    function setMapBarCollapsed(collapsed) {
      mapBarCollapsed = collapsed === true;
      if (!elements.container) cacheElements();
      if (!elements.container) return mapBarCollapsed;
      if(mew)mew.collapse(mapBarCollapsed);
      elements.container.classList.toggle('is-map-bar-collapsed', mapBarCollapsed);
      elements.container.setAttribute('aria-expanded', mapBarCollapsed ? 'false' : 'true');
      return mapBarCollapsed;
    }

    function toggleMapBar() {
      stopFallback();barHandled=true;
      return setMapBarCollapsed(!mapBarCollapsed);
    }

    function clearAutoCollapseTimer() {
      if (autoCollapseTimer !== null) {
        clearTimeout(autoCollapseTimer);
        autoCollapseTimer = null;
      }
    }

    // Read the game clock only on live packets. Pauses, freeze time and C4 use other clocks.
    var barRound = '', barElapsed = 0, barStart = 115, barFallbackAt = null, barHandled = false;
    function stopFallback(){
      if (barFallbackAt !== null) barElapsed += (performance.now() - barFallbackAt) / 1000;
      barFallbackAt = null;
      clearAutoCollapseTimer();
    }
    var barStage = 0;
    function setBarStage(next){
      barStage=next;
      if(next===1 && mew?.stockOnly){
        if(mapBarCollapsed)setMapBarCollapsed(false);
        mew.stockOnly();
      }else{
        if(next===0 && mew)mew.full();
        setMapBarCollapsed(next!==0);
      }
    }
    function showBarStage(){
      var next=barElapsed>=35?2:barElapsed>=20?1:0;
      if(next!==barStage)setBarStage(next);
    }
    function runFallback(){
      if(autoCollapseTimer!==null || barStage===2 || barHandled)return;
      var boundary=barStage===0?20:35;
      barFallbackAt=performance.now();
      autoCollapseTimer=setTimeout(function(){
        stopFallback();
        barElapsed=Math.max(barElapsed,boundary);
        showBarStage();
        runFallback();
      },Math.max(0,boundary-barElapsed)*1000);
    }
    function syncRoundAutoCollapse(state) {
      if (!radarConfig.autoCollapseMapBar || !state.map?.name) return;
      var timer=state.round?.timer || {}, phase=state.round?.phase || state.phase?.phase || state.map.phase;
      var key=normalizeMapName(state.map.name)+'/'+(state.map.currentRound ?? state.map.round ?? '');
      var warm=['warmup','gameover','intermission'].includes(state.map.phase);
      var preparing=warm || phase==='freezetime' || phase==='warmup' || timer.phase==='freezetime' || state.phase?.phase==='freezetime';
      if(!preparing && (state.timeout?.active || [phase,timer.phase,state.phase?.phase].some(p=>/^(paused|timeout_|technical)/.test(p||'')))){
        stopFallback();return;
      }
      if(preparing) phase='prepare';
      if(phase==='over'){
        stopFallback();
        previousRoundPhase='over';
        return;
      }
      if(phase!=='prepare' && phase!=='live') {stopFallback();return}
      var reset=!previousRoundPhase || key!==barRound || previousRoundPhase==='over' ||
        (preparing && previousRoundPhase!=='prepare');
      if(reset){
        stopFallback();
        barRound=key;barElapsed=0;barStart=115;barHandled=false;barStage=0;
        if(mew)mew.full();
        setMapBarCollapsed(false);
      }
      var entering=previousRoundPhase!=='live' || reset;
      previousRoundPhase=phase;
      if(preparing || barHandled) return;
      var left=radarSeconds(state);
      if((!timer.phase || timer.phase==='live') && Number.isFinite(left) && left>0){
        stopFallback();
        if(entering && left>115) barStart=Math.ceil(left);
        barElapsed=Math.max(0,barStart-left);
        showBarStage();
        return;
      }
      // C4 and defuse clocks do not measure round age.
      runFallback();
    }


    function loadMaps() {
      if (maps) return Promise.resolve(maps);
      if (mapsPromise) return mapsPromise;
      var fetchFn = doc.defaultView && doc.defaultView.fetch;
      if (!fetchFn) return Promise.reject(new Error('Fetch is unavailable'));
      mapsPromise = fetchFn.call(doc.defaultView, 'radar_assets/maps.json', { cache: 'force-cache' })
        .then(function (response) {
          if (!response.ok) throw new Error('Map metadata request failed: ' + response.status);
          return response.json();
        })
        .then(function (data) { maps = data; return maps; })
        .catch(function (error) { mapsPromise = null; throw error; });
      return mapsPromise;
    }

    function clearMarkerMap(markerMap) {
      markerMap.forEach(function (marker) { marker.remove(); });
      markerMap.clear();
    }

    function clearMarkers() {
      clearSplit();
      elements.entities?.querySelectorAll('.radar-tracer').forEach(trace => trace.remove());
      clearMarkerMap(playerMarkers);
      clearMarkerMap(smokeMarkers);
      clearMarkerMap(infernoMarkers);
      clearBursts();
      clearMarkerMap(projectileMarkers);
      projectileHistory.clear();
      if (elements.bomb) {
        elements.bomb.className = 'radar-bomb';
        elements.bomb._radarMotion = null;
      }
    }

    function showUnavailable(text) {
      currentMap = '';
      mapData = null;
      if (!elements.container) return;
      elements.container.classList.remove('is-ready');
      elements.status.textContent = 'NO SIGNAL';
      elements.unknown.textContent = text || 'WAITING FOR MAP DATA';
      clearMarkers();
    }

    function loadMap(mapName) {
      var token = ++mapToken;
      elements.container.classList.remove('is-ready');
      elements.title.textContent = displayMapName(mapName);
      elements.status.textContent = 'SYNC';
      elements.unknown.textContent = 'LOADING ' + displayMapName(mapName);

      loadMaps().then(function (allMaps) {
        if (token !== mapToken) return;
        var nextData = allMaps[mapName];
        if (!nextData) return showUnavailable('UNSUPPORTED // ' + displayMapName(mapName));
        currentMap = mapName;
        mapData = nextData;
        mapData.splits = mapData.splits || [];
        var styled=mew&&mew.has(mapName);
        if(styled){
          var v=mew.project(50,'x',mapName),w=mew.project(50,'y',mapName);
          var width=mew.project(100,'x',mapName)-mew.project(0,'x',mapName);
          var height=mew.project(100,'y',mapName)-mew.project(0,'y',mapName);
          Object.assign(elements.buyzones.style,{width:width+'%',height:height+'%',left:(v-width/2)+'%',top:(100-w-height/2)+'%'});
        }else elements.buyzones.removeAttribute('style');
        elements.map.src = styled ? 'assets/mew-radar/'+mapName+'.png' : 'radar_assets/' + mapName + '_radar.png';
        elements.logos.removeAttribute('src');
        elements.logos.hidden = true;
        elements.buyzones.onerror = function () { this.removeAttribute('src'); };
        elements.buyzones.src = 'radar_assets/' + mapName + '_overlay_buyzones.png';

        var ready = function () {
          if (token !== mapToken) return;
          elements.container.classList.add('is-ready');
          render(lastState || {});
        };
        if (elements.map.complete && elements.map.naturalWidth > 0) ready();
        else elements.map.onload = ready;
        elements.map.onerror = function () {
          if (token !== mapToken) return;
          if (styled && elements.map.src.endsWith('.png')) {
            elements.buyzones.removeAttribute('src');
            elements.map.src = 'assets/mew-radar/' + mapName + '.svg';
            return;
          }
          showUnavailable('MAP IMAGE UNAVAILABLE');
        };
      }).catch(function () {
        if (token === mapToken) showUnavailable('RADAR DATA OFFLINE');
      });
    }

    function markerPosition(element, position) {
      var x = projected(position, 'x', mapData);
      var y = projected(position, 'y', mapData);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        element.style.display = 'none';
        element._radarMotion = null;
        return false;
      }

      x = clamp(x, 1.5, 98.5);
      y = clamp(y, 1.5, 98.5);
      element.style.display = '';
      element.style.zIndex = String(1000 + Math.round(Number(position.z) || 0));

      if (!element._radarMotion) {
        element._radarMotion = {
          x: x,
          y: y,
          targetX: x,
          targetY: y,
          vx: 0,
          vy: 0,
          angle: 0,
          targetAngle: 0,
          settled: false
        };
        var width = elements.players && elements.players.clientWidth || 386;
        var height = elements.players && elements.players.clientHeight || 380;
        element.style.transform = 'translate3d(' + (x * width / 100).toFixed(2) + 'px,' +
          ((100 - y) * height / 100).toFixed(2) + 'px,0) translate(-50%,-50%) scale(var(--radar-marker-scale, 1))';
      } else {
        if (Math.abs(element._radarMotion.targetX - x) > 0.001 ||
            Math.abs(element._radarMotion.targetY - y) > 0.001) {
          element._radarMotion.settled = false;
        }
        element._radarMotion.targetX = x;
        element._radarMotion.targetY = y;
      }
      return true;
    }

    function playerMarkerPosition(marker, position) {
      return markerPosition(marker, position);
    }

    function fixedMarkerPosition(element, position) {
      var x = projected(position, 'x', mapData);
      var y = projected(position, 'y', mapData);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        element.style.display = 'none';
        element._radarMotion = null;
        return false;
      }
      x = clamp(x, 1.5, 98.5);
      y = clamp(y, 1.5, 98.5);
      var width = elements.players && elements.players.clientWidth || 386;
      var height = elements.players && elements.players.clientHeight || 380;
      element.style.display = '';
      element.style.zIndex = String(1000 + Math.round(Number(position.z) || 0));
      element._radarMotion = null;
      element.style.transform = 'translate3d(' + (x * width / 100).toFixed(2) + 'px,' +
        ((100 - y) * height / 100).toFixed(2) + 'px,0) translate(-50%,-50%) scale(var(--radar-marker-scale, 1))';
      return true;
    }

    function stepMarkerMotion(marker, dt, width, height, stiffness, damping, smoothAngle) {
      var motion = marker && marker._radarMotion;
      if (!motion || marker.style.display === 'none') return;

      var dx = motion.targetX - motion.x;
      var dy = motion.targetY - motion.y;
      var angleDelta = smoothAngle
        ? ((motion.targetAngle - motion.angle) % 360 + 540) % 360 - 180
        : 0;
      if (motion.settled && Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001 &&
          Math.abs(angleDelta) < 0.02) return;

      motion.vx += dx * stiffness * dt;
      motion.vy += dy * stiffness * dt;
      var drag = Math.exp(-damping * dt);
      motion.vx *= drag;
      motion.vy *= drag;
      motion.x += motion.vx * dt;
      motion.y += motion.vy * dt;
      if (smoothAngle) {
        var response = 20 + 12 * Math.min(1, Math.abs(angleDelta) / 90);
        motion.angle = (motion.angle + angleDelta * (1 - Math.exp(-response * dt)) + 360) % 360;
      }

      var remainingX = motion.targetX - motion.x;
      var remainingY = motion.targetY - motion.y;
      if (Math.abs(remainingX) < 0.002 && Math.abs(remainingY) < 0.002 &&
          Math.abs(motion.vx) < 0.01 && Math.abs(motion.vy) < 0.01 &&
          (!smoothAngle || Math.abs(angleDelta) < 0.04)) {
        motion.x = motion.targetX;
        motion.y = motion.targetY;
        motion.vx = 0;
        motion.vy = 0;
        if (smoothAngle) motion.angle = motion.targetAngle;
        motion.settled = true;
      }

      var pixelX = motion.x * width / 100;
      var pixelY = (100 - motion.y) * height / 100;
      marker.style.transform = 'translate3d(' + pixelX.toFixed(2) + 'px,' +
        pixelY.toFixed(2) + 'px,0) translate(-50%,-50%) scale(var(--radar-marker-scale, 1))';
      if (smoothAngle) marker.style.setProperty('--player-angle', motion.angle.toFixed(2) + 'deg');
    }

    function updateSmokePie(marker, entity) {
      const remaining = smokeProgress(entity);
      if (marker._remaining === remaining && marker._deadline === entity.expiresAt) return;
      marker._remaining = remaining;
      marker._deadline = entity.expiresAt;
      if (remaining === null) {
        delete marker.dataset.countdown;
        marker._pie.removeAttribute('stroke-dashoffset');
        return;
      }
      const mode = remaining === 0 ? 'expired' : entity.expiresAt > 0 ? 'deadline' : 'gsi';
      if (marker.dataset.countdown !== mode) marker.dataset.countdown = mode;
      marker._pie.setAttribute('stroke-dashoffset', ((remaining - 1) * 100).toFixed(2));
    }

    function animatePlayerMarkers(time) {
      if (!elements.players) {
        playerMotionFrame = null;
        return;
      }

      var elapsed = lastMotionTime ? (time - lastMotionTime) / 1000 : 1 / 60;
      var dt = Math.min(elapsed, 0.034);
      lastMotionTime = time;
      var width = sceneWidth = elements.players.clientWidth || sceneWidth;
      var height = sceneHeight = elements.players.clientHeight || sceneHeight;

      playerMarkers.forEach(function (marker) {
        stepMarkerMotion(marker, dt, width, height, 210, 25, true);
      });
      smokeMarkers.forEach(function (marker) {
        stepMarkerMotion(marker, dt, width, height, 190, 24, false);
        if (marker._timedSmoke && marker._remaining !== 0) updateSmokePie(marker, marker._timedSmoke);
      });
      infernoMarkers.forEach(function (marker) { stepMarkerMotion(marker, dt, width, height, 190, 24, false); });
      projectileMarkers.forEach(function (marker) { stepMarkerMotion(marker, dt, width, height, 245, 27, false); });
      animateFollow(Math.min(0.1, elapsed), width, height);
      // The planted C4 is positioned directly by renderBomb; never spring-animate it.

      playerMotionFrame = doc.defaultView.requestAnimationFrame(animatePlayerMarkers);
    }

    function startPlayerMotion() {
      if (playerMotionFrame != null || !doc.defaultView || !doc.defaultView.requestAnimationFrame) return;
      lastMotionTime = 0;
      playerMotionFrame = doc.defaultView.requestAnimationFrame(animatePlayerMarkers);
    }

    function updateGunfire(marker, player, round) {
      const shots = marker._sampleShots(player, round);
      if (shots === null) {
        if (marker._traces?.size) marker._traces.forEach(trace => trace.remove());
        marker._traces?.clear();
        return;
      }
      const motion = marker._radarMotion;
      if (!shots || !motion?._hasAngle) return;

      // Freeze the origin and direction at the shot. A turn must not sweep
      // a previous tracer across the map. Keep trails below every player.
      const traces = marker._traces || (marker._traces = new Set());
      function discard(trace) {
        traces.delete(trace);
        trace.remove();
      }
      if (traces.size >= 2) discard(traces.values().next().value);
      const trace = doc.createElement('div');
      trace.className = 'radar-tracer';
      trace.style.left = motion.x + '%';
      trace.style.top = (100 - motion.y) + '%';
      trace.style.transform = 'rotate(' + motion.targetAngle + 'deg) scale(var(--radar-marker-scale,1))';
      const streak = doc.createElement('i');
      trace.appendChild(streak);
      if (!streak.animate) return;
      elements.entities.appendChild(trace);
      traces.add(trace);
      streak.animate([
        { opacity:.86, transform:'translateY(0) scaleY(.18)' },
        { opacity:1, transform:'translateY(-3px) scaleY(1)', offset:.27 },
        { opacity:.86, transform:'translateY(-11px) scaleY(.88)', offset:.56 },
        { opacity:0, transform:'translateY(-26px) scaleY(.15)' }
      ], {duration:165, easing:'cubic-bezier(.2,.48,.52,1)'}).onfinish = () => discard(trace);
    }

    function createPlayerMarker() {
      var marker = doc.createElement('div');
      marker.className = 'radar-player';
      marker._sampleShots = createShotTracker();
      marker.innerHTML = '<div class="radar-player__direction"><svg aria-hidden="true" viewBox="0 0 16 10" fill="currentColor" stroke="#11182bd9" stroke-width="1.15" stroke-linejoin="round"><path d="M6.61 1.32Q8 .08 9.39 1.32L15.04 7.1C15.88 8.08 15.13 9.44 13.88 8.96Q8 6.49 2.12 8.96C.87 9.44 .12 8.08 .96 7.1Z"/>' +
        '</svg></div>' +
        '<div class="radar-player__core"><img class="radar-player__portrait" alt="">' +
        '<span class="radar-player__label"></span></div>' +
        '<div class="radar-player__c4">C4</div>';
      var portrait = marker.querySelector('.radar-player__portrait');
      portrait.addEventListener('load', function () { portrait.classList.add('is-loaded'); });
      portrait.addEventListener('error', function () { portrait.classList.remove('is-loaded'); });
      elements.players.appendChild(marker);
      return marker;
    }

    function renderPlayers(state) {
      var active = new Set();
      var players = Array.isArray(state.players) ? state.players : [];
      var bomb = state.bomb || {};
      const round = state.map?.currentRound ?? state.map?.round;
      const blocked = [state.map?.phase, state.round?.phase, state.round?.timer?.phase, state.phase?.phase]
        .some(phase => ['freezetime','prepare','intermission','gameover','paused','timeout_ct','timeout_t'].includes(phase));
      players.forEach(function (player, index) {
        if (!player) return;
        var key = String(player.steamid || 'slot-' + index);
        var health = Number(player.hp ?? player.health ?? (player.state && player.state.health));
        var tookDamage = Number.isFinite(health) && playerHealthByKey.has(key) && health < playerHealthByKey.get(key);
        if (Number.isFinite(health)) playerHealthByKey.set(key, health);
        var isDead = !isPlayerAlive(player);
        var position = isDead ? playerLastAlivePositions.get(key) : (player.position || playerLastAlivePositions.get(key));
        if (!position) return;
        if (!isDead) playerLastAlivePositions.set(key, { x: Number(position.x), y: Number(position.y), z: Number(position.z) || 0 });
        active.add(key);
        var marker = playerMarkers.get(key);
        if (!marker) {
          marker = createPlayerMarker();
          playerMarkers.set(key, marker);
        }
       if (isDead && marker._radarDead) {
          active.add(key);
          return;
        }
        if (!isDead && marker._radarDead) {
          marker._radarDead = false;
          if (marker._radarDeadTimer != null) {
            doc.defaultView.clearTimeout(marker._radarDeadTimer);
            marker._radarDeadTimer = null;
          }
        }
        if (!playerMarkerPosition(marker, position)) return;
        var isT = player.team === 'T' || player.team === 'TERRORIST';
        var playerRecord = findPlayerRecord(player);
        var bombState = String(bomb.state || '').toLowerCase();
        var bombCanBeCarried = ['', 'dropped', 'carried', 'holding', 'carry'].indexOf(bombState) >= 0;
        var hasC4 = bombCanBeCarried && isT && (
          player.hasC4 || (bombState !== 'dropped' && bomb.carrier != null && String(bomb.carrier) === String(player.steamid))
        );
        var slot = Number(player.observerSlot);
        var label = Number.isFinite(slot) && slot >= 0 && slot < 10 ? slot + 1 : index + 1;
        marker.className = 'radar-player ' + (isT ? 'is-t' : 'is-ct') +
          (isDead ? ' is-dead' : '') +
          (!isDead && player.isObserved ? ' is-observed' : '') +
          (player.isFlashed ? ' is-flashed' : '') +
          (!isDead && hasC4 ? ' has-c4' : '') + (!isDead && radarConfig.playerMode === 'photo' && playerRecord && playerRecord.photo ? ' is-photo' : '') +
          (tookDamage ? ' is-damaged' : '');
        if (tookDamage) {
          marker.classList.remove('is-damaged');
          void marker.offsetWidth;
          marker.classList.add('is-damaged');
        }
        if (isDead && !marker._radarDead) {
          marker._radarDead = true;
          marker._radarDeadTimer = doc.defaultView.setTimeout(function () {
            marker._radarDeadTimer = null;
            marker.remove();
            if (playerMarkers.get(key) === marker) playerMarkers.delete(key);
            playerLastAlivePositions.delete(key);
          }, 1200);
        }
        var motion = marker._radarMotion;
        if (motion && player.forward && Math.hypot(player.forward.x, player.forward.y) > .0001) {
          var nextAngle = forwardToAngle(player.forward);
          if (!motion._hasAngle) {
            motion.angle = nextAngle;
            motion._hasAngle = true;
          }
          motion.targetAngle = nextAngle;
        }
        updateGunfire(marker, blocked ? null : player, round);
        var core = marker.querySelector('.radar-player__core');
        var portrait = marker.querySelector('.radar-player__portrait');
        var numberLabel = marker.querySelector('.radar-player__label');
        var usePhoto = !isDead && radarConfig.playerMode === 'photo' && playerRecord && playerRecord.photo;
        numberLabel.textContent = isDead ? '' : String(label%10);
        numberLabel.hidden = isDead;
        portrait.hidden = !usePhoto;
        if (usePhoto) {
          var apiBase = doc.defaultView && doc.defaultView.location && doc.defaultView.location.protocol === 'file:' ? 'http://localhost:3000' : '';
          var portraitSrc = apiBase + '/player-photos/' + encodeURIComponent(playerRecord.photo) + '?v=' + playerRecordsVersion;
          if (portrait._radarSrc !== portraitSrc) {
            portrait._radarSrc = portraitSrc;
            portrait.classList.remove('is-loaded');
            portrait.src = portraitSrc;
          }
          // Both side-card modes share a 20-unit circular crop. Keep the portrait crop intact.
          var face = playerRecord.waveAvatar === true || playerRecord.verticalAvatar === true;
          var key = face ? 'radarFace' : 'radar';
          portrait.style.objectFit = face ? 'cover' : 'fill';
          portrait.style.objectPosition = 'center';
          portrait.style.left = Number(playerRecord[key+'OffX'] ?? (face ? 0 : -17)) * 5 + '%';
          portrait.style.top = Number(playerRecord[key+'OffY'] ?? 0) * 5 + '%';
          portrait.style.width = Number(playerRecord[key+'IW'] || (face ? 20 : 52)) * 5 + '%';
          portrait.style.height = Number(playerRecord[key+'IH'] || (face ? 20 : 52)) * 5 + '%';
        } else {
          portrait._radarSrc = '';
          portrait.classList.remove('is-loaded');
          portrait.removeAttribute('src');
          portrait.removeAttribute('style');
        }
      });
      playerMarkers.forEach(function (marker, key) {
        if (!active.has(key)) { marker.remove(); playerMarkers.delete(key); playerHealthByKey.delete(key); }
      });
    }

    function placeCoverage(marker, box) {
      const geometry = [box.left,box.top,box.width,box.height].join('/');
      if (marker._geometry === geometry) return;
      marker._geometry = geometry;
      for (const key of ['left','top','width','height']) marker.style[key] = box[key] + '%';
    }

    function syncEntities(collection, markerMap, className, positionGetter) {
      var active = new Set();
      var fades = true;
      var view = doc.defaultView;
      var requestFrame = view && view.requestAnimationFrame ? view.requestAnimationFrame.bind(view) : function (callback) { setTimeout(callback, 0); };
      var schedule = view && view.setTimeout ? view.setTimeout.bind(view) : setTimeout;
      var cancel = view && view.clearTimeout ? view.clearTimeout.bind(view) : clearTimeout;
      (collection || []).forEach(function (entity, index) {
        var key = String(entity.id || className + '-' + index);
        const coverage = mew && (className === 'is-smoke' || className === 'is-flame');
        const box = coverage && utilityFootprint(entity, className === 'is-flame', mapData, projected);
        var position = !coverage && positionGetter(entity);
        if (!box && !position) return;
        active.add(key);
        var marker = markerMap.get(key);
        if (!marker) {
          marker = doc.createElement('div');
          marker.className = 'radar-entity ' + className + (fades ? ' is-entering' : '');
          if (coverage) marker.innerHTML = mew.effectSVG[className.slice(3)];
          if (coverage && className === 'is-smoke') marker._pie = marker.querySelector('.smoke-remaining');
          elements.entities.appendChild(marker);
          markerMap.set(key, marker);
          if (fades) {
            requestFrame(function () {
              requestFrame(function () { marker.classList.remove('is-entering'); });
            });
          }
        }
        if (marker._fadeRemoveTimer) {
          cancel(marker._fadeRemoveTimer);
          marker._fadeRemoveTimer = null;
          marker.classList.remove('is-leaving');
        }
        if (marker._pie) {
          marker._timedSmoke = entity.expiresAt > 0 ? entity : null;
          updateSmokePie(marker, entity);
        }
        if (coverage) placeCoverage(marker, box);
        else markerPosition(marker, position);
        var team = entity.team === 'T' || entity.team === 'CT' ? entity.team : '';
        var entering = marker.classList.contains('is-entering') ? ' is-entering' : '';
        marker.className = 'radar-entity ' + className + (team ? ' is-' + team.toLowerCase() : ' is-neutral') + entering;
        if (className === 'is-projectile') {
          const type = projectileGlyph(entity.type, team);
          const icons = view && view.mewIcons;
          if (icons && marker.dataset.glyph !== type) {
            marker.dataset.glyph = type;
            marker.style.setProperty('--projectile-icon', 'url("' + new URL(icons.url(type), doc.baseURI).href + '")');
          }
        }
      });
      markerMap.forEach(function (marker, key) {
        if (active.has(key)) return;
        if (className === 'is-projectile') {
          marker.remove();
          markerMap.delete(key);
          return;
        }
        if (!fades) {
          marker.remove();
          markerMap.delete(key);
          return;
        }
        if (marker._fadeRemoveTimer) return;
        marker.classList.remove('is-entering');
        marker.classList.add('is-leaving');
        marker._fadeRemoveTimer = schedule(function () {
          marker.remove();
          if (markerMap.get(key) === marker) markerMap.delete(key);
        }, 210);
      });
    }

    function renderBombSites() {
      if (!elements.entities || !mapData) return;
      var sites = BOMB_SITE_COORDS[currentMap] || {};
      var active = new Set();
      Object.keys(sites).forEach(function (siteName) {
        var coords = sites[siteName];
        var position = { x: coords[0], y: coords[1] };
        var x = projected(position, 'x', mapData);
        var y = projected(position, 'y', mapData);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        var marker = bombSiteMarkers.get(siteName);
        if (!marker) {
          marker = doc.createElement('div');
          marker.className = 'radar-site-label';
          elements.entities.appendChild(marker);
          bombSiteMarkers.set(siteName, marker);
        }
        active.add(siteName);
        marker.textContent = siteName;
        marker.style.left = clamp(x, 2, 98) + '%';
        marker.style.top = clamp(100 - y, 2, 98) + '%';
        marker.hidden = false;
      });
      bombSiteMarkers.forEach(function (marker, siteName) {
        if (!active.has(siteName)) {
          marker.remove();
          bombSiteMarkers.delete(siteName);
        }
      });
    }
    function clearBursts() {
      burstTracker.reset();
      for (const marker of bursts) {
        doc.defaultView.clearTimeout(marker._burstTimer);
        marker.remove();
      }
      bursts.clear();
    }

    function showBurst(event) {
      const marker = doc.createElement('div');
      const side = event.team === 'CT' ? 'ct' : event.team === 'T' ? 't' : 'neutral';
      marker.className = 'radar-entity is-' + event.kind + ' is-' + side;
      // Position once, before insertion. Animate only the nested artwork.
      if (!fixedMarkerPosition(marker, event.position)) return;
      marker.setAttribute('aria-hidden','true');
      elements.entities.appendChild(marker);
      bursts.add(marker);
      marker._burstTimer = doc.defaultView.setTimeout(() => {
        marker.remove();
        bursts.delete(marker);
      }, event.kind === 'flashbang' ? 480 : 640);
    }

    function renderEntities(state) {
      const round = state.map?.currentRound ?? state.map?.round ?? '';
      const inactive = [state.round?.phase, state.map?.phase, state.round?.timer?.phase, state.phase?.phase]
        .some(p => ['freezetime','intermission','gameover','prepare'].includes(p));
      if (inactive || grenadeRound !== round) {
        clearBursts();
        projectileHistory.clear();
        clearMarkerMap(projectileMarkers);
        grenadeRound = round;
      }
      var grenades = inactive ? {} : state.grenades || {};
      syncEntities(grenades.smokes, smokeMarkers, 'is-smoke', function (entity) { return entity.position; });
      syncEntities(grenades.infernos, infernoMarkers, 'is-flame', resolveInfernoPosition);
      if (!inactive) burstTracker.update(grenades).forEach(showBurst);
      syncEntities(
        filterStationaryProjectiles(grenades.projectiles, projectileHistory),
        projectileMarkers,
        'is-projectile',
        function (entity) { return entity.position; }
      );
    }

    function renderBomb(state) {
      var bomb = state.bomb || {};
      var bombState = String(bomb.state || '').toLowerCase();
      var visible = !isBombCarriedByPlayer(state) && isBombVisible(state);
      if (elements.bomb._radarBombState !== bombState) {
        elements.bomb._radarBombState = bombState;
        elements.bomb.setAttribute('aria-label', bombMarkerText(bombState));
        elements.bomb._radarMotion = null;
      }
      var position = visible ? resolveBombPosition(state) : null;
      elements.bomb.className = 'radar-bomb' + (visible && position ? ' is-visible is-' + bombState : '');
      if (visible && position) fixedMarkerPosition(elements.bomb, position);
      else {
        elements.bomb._radarMotion = null;
        elements.bomb.style.display = 'none';
      }
    }
    function updateStatus(state) {
      var observed = (state.players || []).find(function (player) { return player && player.isObserved; });
      var splitIndex = observed && mapData ? splitIndexForPosition(observed.position, mapData) : -1;
      if (splitIndex >= 0) elements.status.textContent = 'LOWER';
      else if (mapData && mapData.splits && mapData.splits.length) elements.status.textContent = 'UPPER';
      else elements.status.textContent = 'LIVE';
    }

    function render(state) {
      if (!mapData || currentMap !== requestedMap || !elements.container) return;
      updateFollowTarget(state);
      updateMatchHeader();
      renderEntities(state);
      renderPlayers(state);
      updateSplit(state);
      renderBomb(state);
      updateStatus(state);
    }

    function update(state) {
      lastState = state || {};
      if (!elements.container && !cacheElements()) return;
      updateMatchHeader();
      var mapName = normalizeMapName(lastState.map && lastState.map.name);
      if (!mapName) {
        if(requestedMap)mapToken++;
        requestedMap = '';
        clearAutoCollapseTimer();
        previousRoundPhase = '';
        camera.reset();
        showUnavailable('WAITING FOR MAP DATA');
        return;
      }
      if (mapName !== requestedMap) {
        clearMarkers();playerLastAlivePositions.clear();playerHealthByKey.clear();
        camera.reset();mapData=null;currentMap='';
        clearAutoCollapseTimer();
        previousRoundPhase = '';
        requestedMap = mapName;
        syncRoundAutoCollapse(lastState);
        loadMap(mapName);
        return;
      }
      syncRoundAutoCollapse(lastState);
      render(lastState);
    }

    return { setBarStage: setBarStage, toggleSchedule: toggleSchedule, init: init, update: update, setVisible: setVisible, setConfig: setConfig, setMatch: setMatch, setPlayerRecords: setPlayerRecords, setMapBarCollapsed: setMapBarCollapsed, toggleMapBar: toggleMapBar };
  }

  return {
    normalizeMapName: normalizeMapName,
    resolveMatchMapIndex: resolveMatchMapIndex,
    normalizeSteamId: normalizeSteamId,
    splitIndexForPosition: splitIndexForPosition,
    positionToPerc: positionToPerc,
    forwardToAngle: forwardToAngle,
    createShotTracker: createShotTracker,
    resolveBombPosition: resolveBombPosition,
    flattenInfernoFlames: flattenInfernoFlames,
    resolveInfernoPosition: resolveInfernoPosition,
    utilityFootprint: utilityFootprint,
    smokeProgress: smokeProgress,
    isBombVisible: isBombVisible,
    bombMarkerText: bombMarkerText,
    filterStationaryProjectiles: filterStationaryProjectiles,
    createBurstTracker: createBurstTracker,
    projectileGlyph: projectileGlyph,
    spawnFraming: spawnFraming,
    createRadarCamera: createRadarCamera,
    createRadar: createRadar
  };
});
