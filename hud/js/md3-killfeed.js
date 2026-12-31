(function (global, factory) {
  var exported = factory(global);
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  if (global) global.MD3KillFeed = exported.MD3KillFeed;
})(typeof window !== 'undefined' ? window : globalThis, function (global) {
  'use strict';

  var T_TEAMS = new Set(['T', 'TERRORIST', 'Terrorist', 't']);
  const modifiers = [
    ['attackerBlind','blind_kill'], ['throughSmoke','smoke_kill'],
    ['penetrated','penetrate'], ['noScope','noscope'], ['inAir','inairkill'],
    ['domination','domination'], ['revenge','revenge'], ['headshot','icon_headshot'],
    ['suicide','icon_suicide']
  ];

  function number(value) {
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function teamClass(player) {
    return T_TEAMS.has(player && player.team) ? 't' : 'ct';
  }

  function normalizeWeaponIconName(name) {
    var normalized = String(name || '')
      .toLowerCase()
      .replace(/^weapon_/, '')
      .replace(/^item_/, '')
      .replace(/[^a-z0-9_]/g, '');

    var aliases = {
      m4a4: 'm4a1',
      mp5navy: 'mp5sd',
      knife_default_ct: 'knife',
      knife_default_t: 'knife_t',
      melee_unarmed: 'melee',
      inferno: 'molotov'
    };

    normalized = aliases[normalized] || normalized;
    return normalized || 'world';
  }

  function activeWeaponName(player) {
    var weapons = player && player.weapons;
    if (!weapons) return 'world';

    if (typeof weapons.active === 'string' && weapons.active) return weapons.active;
    if (weapons.active && weapons.active.name) return weapons.active.name;

    var slots = weapons.slots;
    if (Array.isArray(slots)) {
      for (var i = 0; i < slots.length; i++) {
        if (slots[i] && slots[i].state === 'active' && slots[i].name) return slots[i].name;
      }
    } else if (slots && typeof slots === 'object') {
      var keys = Object.keys(slots);
      for (var j = 0; j < keys.length; j++) {
        var slot = slots[keys[j]];
        if (slot && slot.state === 'active' && slot.name) return slot.name;
      }
    }

    if (typeof weapons.primary === 'string' && weapons.primary) return weapons.primary;
    if (weapons.primary && weapons.primary.name) return weapons.primary.name;
    return 'world';
  }

  function snapshot(player) {
    return {
      kills: number(player && player.kills),
      deaths: number(player && player.deaths),
      assists: number(player && player.assists),
      roundHeadshots: number(player && player.roundKillHeadshots),
      activeWeapon: activeWeaponName(player),
      flashed: !!(player && (player.isFlashed || number(player.flashDuration) > 0))
    };
  }

  function steamId(player) {
    return String(player && player.steamid || '');
  }

  function MD3KillFeed(options) {
    options = options || {};
    this.root = options.root || null;
    this.document = options.document ||
      (this.root && this.root.ownerDocument) ||
      (global && global.document) ||
      null;
    this.maxEntries = Math.max(1, Math.floor(number(options.maxEntries) || 5));
    this.lifetime = number(options.lifetime) || 6500;
    this.previous = Object.create(null);
    this.ready = false;
    this.roundPhase = '';
    this.timers = new Map();
    this.reducedMotion = !!(
      global &&
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  MD3KillFeed.prototype.prime = function (players) {
    this.unpaired = [];
    this.previous = Object.create(null);
    var list = Array.isArray(players) ? players : [];
    for (var i = 0; i < list.length; i++) {
      var id = steamId(list[i]);
      if (id) this.previous[id] = snapshot(list[i]);
    }
    this.ready = true;
  };

  MD3KillFeed.prototype.reset = function (players, clearEntries) {
    if (clearEntries) this.clear();
    this.prime(players);
  };

  MD3KillFeed.prototype.clear = function () {
    this.unpaired = [];
    this.timers.forEach(function (timerPair) {
      clearTimeout(timerPair.leave);
      clearTimeout(timerPair.remove);
    });
    this.timers.clear();
    if (this.root) {
      if (typeof this.root.replaceChildren === 'function') this.root.replaceChildren();
      else this.root.innerHTML = '';
    }
  };

  MD3KillFeed.prototype.update = function (players, resolveName, round) {
    var list = Array.isArray(players) ? players : [];
    var phase = round && round.phase || '';

    if (phase !== this.roundPhase) {
      this.roundPhase = phase;
      if (phase === 'freezetime' || phase === 'warmup') {
        this.clear();
        this.prime(list);
        return [];
      }
    }

    if (!this.ready || phase === 'freezetime') {
      this.prime(list);
      return [];
    }

    var killers = [];
    var victims = [];
    var assisters = [];
    var current = Object.create(null);

    for (var i = 0; i < list.length; i++) {
      var player = list[i];
      var id = steamId(player);
      if (!id) continue;

      var now = snapshot(player);
      current[id] = now;
      var before = this.previous[id];

      if (!before || now.kills < before.kills || now.deaths < before.deaths || now.assists < before.assists) {
        continue;
      }

      // During a demo seek the scoreboard can jump by several rounds in
      // one packet. Do not replay those old kills as a live elimination.
      if (phase !== 'warmup' && (now.deaths - before.deaths > 1 || now.kills - before.kills > 5)) {
        this.reset(list, true);
        return [];
      }
      var killDelta = Math.max(0, now.kills - before.kills);
      var deathDelta = Math.max(0, now.deaths - before.deaths);
      var assistDelta = Math.min(5, Math.max(0, now.assists - before.assists));
      var hsDelta = now.roundHeadshots >= before.roundHeadshots
        ? now.roundHeadshots - before.roundHeadshots
        : now.roundHeadshots;
      hsDelta = Math.min(killDelta, Math.max(0, hsDelta));

      for (var k = 0; k < killDelta; k++) {
        var roundKillsAt = Math.max(
          0,
          number(player.roundKills) - killDelta + k + 1
        );
        killers.push({
          player: player,
          headshot: k >= killDelta - hsDelta,
          attackerBlind: before.flashed || now.flashed,
          roundKills: roundKillsAt,
          // GSI may already report the knife/grenade selected immediately after
          // the shot. The previous packet is the closest reliable kill weapon.
          weapon: before.activeWeapon && before.activeWeapon !== 'world'
            ? before.activeWeapon
            : now.activeWeapon
        });
      }

      for (var d = 0; d < deathDelta; d++) victims.push(player);
      for (var a = 0; a < assistDelta; a++) assisters.push(player);
    }

    this.previous = current;

    // GSI sometimes splits the two counters across adjacent packets. Pair
    // same-packet changes first. Expire unmatched deltas without a timer.
    const time = Date.now();
    const pending = this.unpaired.filter(p => p.until > time && current[p.id]);
    const carriedAssists = new Map();
    function take(index, killer) {
      const record = pending.splice(index,1)[0];
      if (record.assists) carriedAssists.set(killer || record.value,record.assists);
      return record.value;
    }
    const fresh = [];
    const defer = (key, value, id) => fresh.push({key, value, id, until:time+180});
    const matches = (killer,victim) => steamId(killer) !== steamId(victim) &&
      teamClass(killer) !== teamClass(victim);
    const pairs = [];
    const unmatched = [];
    for (const info of killers) {
      const index = victims.findIndex(v => matches(info.player,v));
      if (index >= 0) pairs.push([info,victims.splice(index,1)[0]]);
      else unmatched.push(info);
    }
    for (const info of unmatched) {
      const index = pending.findIndex(p => p.key === 'death' && matches(info.player,p.value));
      if (index >= 0) pairs.push([info,take(index,info)]);
      else defer('kill',info,steamId(info.player));
    }
    for (const v of victims) {
      const index = pending.findIndex(p => p.key === 'kill' && matches(p.value.player,v));
      if (index >= 0) pairs.push([take(index),v]);
      else defer('death',v,steamId(v));
    }
    this.unpaired = pending.concat(fresh);

    var events = [];
    for (const [killerInfo, victim] of pairs) {
      const carried = carriedAssists.get(killerInfo);
      if (carried) assisters.push(...carried.splice(0));
      var killerId = steamId(killerInfo.player);
      var victimId = steamId(victim);
      var assister = null;
      var fallbackAssistIndex = -1;
      for (var assistIndex = 0; assistIndex < assisters.length; assistIndex++) {
        var candidateId = steamId(assisters[assistIndex]);
        if (candidateId === killerId || candidateId === victimId) continue;
        if (fallbackAssistIndex < 0) fallbackAssistIndex = assistIndex;
        if (teamClass(assisters[assistIndex]) === teamClass(killerInfo.player)) {
          assister = assisters.splice(assistIndex, 1)[0];
          break;
        }
      }
      // Enemy assists can occur, so retain them as a fallback when no
      // same-team assister matches this inferred GSI event.
      if (!assister && fallbackAssistIndex >= 0) {
        assister = assisters.splice(fallbackAssistIndex, 1)[0];
      }
      var event = {
        killer: killerInfo.player,
        victim: victim,
        killerName: typeof resolveName === 'function'
          ? resolveName(killerInfo.player)
          : killerInfo.player.name || 'Player',
        victimName: typeof resolveName === 'function'
          ? resolveName(victim)
          : victim.name || 'Player',
        killerTeam: teamClass(killerInfo.player),
        victimTeam: teamClass(victim),
        assister: assister,
        assisterName: assister
          ? (typeof resolveName === 'function' ? resolveName(assister) : assister.name || 'Player')
          : '',
        assisterTeam: assister ? teamClass(assister) : '',
        weapon: normalizeWeaponIconName(killerInfo.weapon),
        headshot: killerInfo.headshot,
        attackerBlind: killerInfo.attackerBlind,
        roundKills: killerInfo.roundKills,
        multikill: killerInfo.roundKills > 3
      };
      events.push(event);
      this._render(event);
    }

    // Only carry assists alongside a newly split packet. Sharing this
    // queue prevents a multi-kill from assigning the same assist twice.
    if (assisters.length) {
      for (const record of fresh) record.assists = assisters;
    }
    return events;
  };

  MD3KillFeed.prototype.addEvent = function (event) {
    if (!event) return null;
    var normalized = Object.assign({}, event, {
      killerTeam: teamClass({team:event.killerTeam || event.killer?.team}),
      victimTeam: teamClass({team:event.victimTeam || event.victim?.team}),
      assisterTeam: teamClass({team:event.assisterTeam || event.assister?.team || event.killerTeam || event.killer?.team}),
      weapon: normalizeWeaponIconName(event.weapon),
      headshot: !!event.headshot,
      penetrated: !!(event.penetrated || event.throughWall),
      throughSmoke: !!event.throughSmoke,
      attackerBlind: !!(event.attackerBlind || event.blindKill),
      noScope: !!event.noScope,
      inAir: !!(event.inAir || event.airborne),
      suicide: !!event.suicide,
      multikill: !!event.multikill || number(event.roundKills) > 3
    });
    this._render(normalized);
    return normalized;
  };

  MD3KillFeed.prototype._assetUrl = function (path) {
    var location = (this.document && this.document.location) || (global && global.location);
    var prefix = location && location.protocol === 'file:' ? 'http://localhost:3000' : '';
    return prefix + path;
  };

  MD3KillFeed.prototype._element = function (tag, className, text) {
    var element = this.document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  };

  MD3KillFeed.prototype._image = function (className, src) {
    var image = this._element('img', className);
    image.src = src;
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    return image;
  };

  // Measure in overlay coordinates. A viewport rect would apply both the
  // 1080p fit and the operator's component scale twice on reflow.
  MD3KillFeed.prototype._detach = function (entry) {
    const timer = this.timers.get(entry);
    if (timer) {
      clearTimeout(timer.leave);
      clearTimeout(timer.remove);
      this.timers.delete(entry);
    }
    const following = [];
    if (!this.reducedMotion && entry.nextElementSibling) {
      const step = entry.nextElementSibling.offsetTop - entry.offsetTop;
      for (let row = entry.nextElementSibling; row; row = row.nextElementSibling) {
        const dy = row._slide ? new DOMMatrix(getComputedStyle(row).transform).m42 : 0;
        following.push([row,Math.min(step + dy,step * 1.4)]);
      }
    }
    entry._slide?.cancel();
    entry.remove();
    for (const [row,dy] of following) {
      row._slide?.cancel();
      const slide = row.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}], {
        duration:260,easing:'cubic-bezier(.18,.76,.22,1)'
      });
      row._slide = slide;
      slide.onfinish = () => { if (row._slide === slide) row._slide = null; };
    }
  };

  MD3KillFeed.prototype._render = function (event) {
    if (!this.root || !this.document) return;
    const node = this._element.bind(this);
    const count = Math.floor(number(event.roundKills));
    const entry = node('div','kf__entry kf__entry--' + event.killerTeam +
      (event.multikill ? ' kf__entry--streak' : ''));
    entry.dataset.victim = event.victimTeam;
    entry.setAttribute('role','listitem');
    const surface = node('div','kf__surface');
    const killer = node('span','kf__participants');
    const victim = node('span','kf__victim');
    const lane = node('span','kf__event');
    const names = [];
    if (!event.suicide && event.killerName) {
      if (count >= 2) {
        const badge = node('span','kf__count');
        badge.append(node('b','',count+'K'));
        surface.append(badge);
      }
      killer.append(node('span','kf__name kf__name--killer',event.killerName));
      names.push(event.killerName);
      if (event.assisterName) {
        const helper = node('span','kf__assist');
        if (event.assisterTeam !== event.killerTeam) {
          helper.classList.add('is-opponent');
          helper.style.setProperty('--opposing-ink','var(--kf-name-'+event.assisterTeam+')');
        }
        helper.append(node('span','kf__assist-plus'),
          node('span','kf__name kf__name--assist',event.assisterName));
        killer.append(helper);
        names.push('+ ' + event.assisterName);
      }
      surface.append(killer);
    }

    const key = event.weapon;
    const utility = /^(hegrenade|flashbang|molotov|incgrenade|smokegrenade|decoy|c4|world)$/.test(key);
    const compact = /^(knife|bayonet|deagle|usp_|glock|p250|cz75a|tec9|fiveseven|hkp2000|revolver|taser)/.test(key);
    const weapon = this._image('kf__weapon' + (utility?' is-utility':compact?' is-compact':''),
      global.mewIcons ? global.mewIcons.url(key) : this._assetUrl('/assets/icons/icons/equipment/'+key+'.svg'));
    weapon.addEventListener('error', () => {
      weapon.src = global.mewIcons ? global.mewIcons.url('death') : this._assetUrl('/assets/icons/icons/equipment/world.svg');
      weapon.className = 'kf__weapon is-utility';
    }, {once:true});
    if (!event.suicide || key !== 'world') lane.append(weapon);

    const marks = node('span','kf__marks');
    const flags = [];
    for (const [flag,file] of modifiers) {
      if (!event[flag]) continue;
      flags.push(flag);
      const icon = this._image('kf__modifier kf__modifier--'+flag,'assets/mew-glyphs/'+file+'.svg');
      icon.addEventListener('error',()=>icon.remove(),{once:true});
      marks.append(icon);
    }
    if (flags.length > 3) marks.classList.add('is-dense');
    if (flags.length) lane.append(marks);
    victim.append(node('span','kf__name kf__name--victim kf__name--'+event.victimTeam,event.victimName));
    surface.append(lane,victim);
    entry.append(surface);
    entry.setAttribute('aria-label', [...names,key,...flags,event.victimName].join(' '));

    while (this.root.children.length >= this.maxEntries) this._detach(this.root.firstElementChild);
    this.root.append(entry);
    if (entry.offsetWidth >= this.root.clientWidth) surface.classList.add('is-tight');
    // Fit long names against the actual remaining flex width after flags
    // and assists. Leave the natural lane width alone when the text fits.
    if (global.fitHudName && surface.querySelectorAll) {
      for (const label of surface.querySelectorAll('.kf__name')) {
        if (label.clientWidth<34 || label.scrollWidth<=label.clientWidth) continue;
        const width=label.clientWidth;
        const max=parseFloat(global.getComputedStyle(label).fontSize);
        label.style.width=width+'px';
        label.style.textAlign='center';
        global.fitHudName(label,label.textContent,max,width-5,Math.min(max,15));
      }
    }
    // When a sixth row replaces the oldest, the new row must travel with
    // the previous last row until its slot has cleared.
    const previous = entry.previousElementSibling;
    if (previous?._slide && !this.reducedMotion) {
      const animation = previous._slide;
      const frames = animation.effect.getKeyframes();
      entry._slide = entry.animate(frames,animation.effect.getTiming());
      entry._slide.currentTime = animation.currentTime;
      entry._slide.onfinish = () => {entry._slide = null;};
    }
    const exit = this.reducedMotion ? 0 : Math.min(210,this.lifetime / 3);
    const timers = {leave:null,remove:null};
    if (exit) timers.leave = setTimeout(()=>entry.classList.add('is-leaving'),this.lifetime - exit);
    timers.remove = setTimeout(()=>this._detach(entry),this.lifetime);
    this.timers.set(entry,timers);
  };

  function installHudShellBehaviors() {
    if (!global || !global.document || !global.MutationObserver) return;
    var document = global.document;
    var body = document.body;
    var scoreboard = document.getElementById('topScoreboard');
    var radar = document.getElementById('radar-container');
    var mapName = document.getElementById('radar-map-name');
    var centerName = document.getElementById('ccName');
    if (centerName && /^nononoka$/i.test(String(centerName.textContent || '').trim())) {
      centerName.textContent = 'player';
    }

    function syncMapVisibility() {
      var name = String(mapName && mapName.textContent || '').trim();
      var ready = !!radar && radar.classList.contains('is-ready') &&
        !!name && !/^(tactical map|waiting for map data|unknown|unset|none|null)$/i.test(name);
      body.classList.toggle('hud-data-ready', ready);
    }

    function matchWon(ctScore, tScore) {
      if (ctScore < 12 || tScore < 12) return ctScore >= 13 || tScore >= 13;
      var total = ctScore + tScore;
      var overtimeRounds = Math.max(0, total - 24);
      var overtimeNumber = Math.floor((Math.max(1, overtimeRounds) - 1) / 6) + 1;
      if (overtimeRounds > 0 && overtimeRounds % 6 === 0 && ctScore === tScore) {
        overtimeNumber += 1;
      }
      var target = 12 + overtimeNumber * 3 + 1;
      return Math.abs(ctScore - tScore) >= 2 && (ctScore >= target || tScore >= target);
    }

    syncMapVisibility();
    if (radar) new global.MutationObserver(syncMapVisibility).observe(radar, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['src']
    });
  }

  if (global && global.document) {
    if (global.document.readyState === 'loading') {
      global.document.addEventListener('DOMContentLoaded', installHudShellBehaviors, { once: true });
    } else {
      installHudShellBehaviors();
    }
  }

  return {
    MD3KillFeed: MD3KillFeed,
    normalizeWeaponIconName: normalizeWeaponIconName,
    activeWeaponName: activeWeaponName,
    teamClass: teamClass
  };
});
