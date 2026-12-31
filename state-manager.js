/**
 * state-manager.js — MatchState Manager for Mew HUD
 *
 * Maintains the canonical match state in memory. When new GSI data arrives:
 *   1. Compute new MatchState from raw GSI
 *   2. Diff against previous state
 *   3. Return only changed fields to minimize WebSocket payload
 *
 * Also handles derived state that GSI doesn't provide:
 *   - Bomb 40-second countdown timer
 *   - Round phase transitions
 *   - Player ADR calculations
 */

const { EventEmitter } = require('events');

/** Duration constants (seconds) */
const BOMB_TIMER_SECONDS = 40;
const DEFUSE_TIME_NO_KIT = 10;   // seconds without defuse kit
const DEFUSE_TIME_WITH_KIT = 5;  // seconds with defuse kit
const FREEZETIME_SECONDS = 20;   // typical, but GSI provides exact phase_countdowns
const PLANT_ABORT_GRACE_MS = 220;

const genericFire = p => p?.thrower && /^(?:weapon_)?firebomb(?:_projectile)?$/i.test(p.type);

function fireWeapon(name) {
  const type = String(name || '').toLowerCase().replace(/^weapon_/, '').replace(/_projectile$/, '');
  if (type === 'incendiary' || type === 'incgrenade') return 'incgrenade';
  return type === 'molotov' ? type : '';
}

function carriedFire(player) {
  const active = fireWeapon(player?.weapons?.active);
  if (active) return active;
  let kind = '';
  for (const g of player?.grenades || []) {
    const type = fireWeapon(g.type);
    if (kind && type && kind !== type) return '';
    if (type) kind = type;
  }
  return kind;
}

class StateManager extends EventEmitter {
  constructor() {
    super();
    this.state = this._emptyState();
    this.previousState = null;
    this.updateCount = 0;
    this._fireInventory = new Map();

    // ═══ Track 1: C4 Bomb Timer (40-second countdown, IMMUNE to defuse) ═══
    this._bombPlantedAt = null;      // Date.now() when bomb was planted
    this._bombTimerInterval = null;  // interval handle for countdown updates
    this._localBombRemaining = 0;    // current local bomb countdown value (seconds)
    this._plantedBombPosition = null;// fixed radar position for the active planted C4
    this._plantAbortCandidateAt = 0; // carried/dropped must persist before a plant is cancelled

    // ═══ Track 2: Defuse Progress (COMPLETELY INDEPENDENT from C4 timer) ═══
    this._defuseStartedAt = null;    // Date.now() when defusing began
    this._defuseDuration = 0;        // total defuse time (5s or 10s)
    this._defuseTimerInterval = null;// interval handle for defuse progress
    this._isDefusing = false;        // whether a CT is currently defusing
    this._defusingPlayerName = null; // name of the player defusing
    this._defusingPlayerSteamId = null;
    this._defusingHasKit = false;

    this._roundHistoryMap = '';
    this._roundHistorySegment = 'regulation';
    this._roundHistoryScoreTotal = 0;
    this._lastRoundHistoryKey = '';
    this._dataMode = 'gsi';
    this._enhanced = {
      connected: false,
      lastEventAt: 0,
      bomb: null,
      defuse: null,
      round: null,
      grenades: new Map(),
      grenadesAuthoritative: false,
      equipment: new Map(),
      stats: new Map(),
      rounds: 0,
      firstKillCaptured: false,
    };
  }

  /** Create a pristine empty state */
  _emptyState() {
    return {
      _timestamp: Date.now(),
      _updateCount: 0,
      map: { name: '', mode: '', phase: 'warmup', currentRound: 0, roundsPerHalf: 12 },
      teams: {
        CT: { score: 0 },
        T: { score: 0 },
      },
      round: {
        phase: 'warmup',
        winner: null,
        winReason: null,
        timer: { seconds: 0, phase: 'warmup', phaseEndsAt: null },
      },
      bomb: { state: 'carried', carrier: null, timer: null, position: null },
      // ═══ Track 2: Defuse state (completely independent from bomb.timer) ═══
      defuse: { active: false, playerName: null, progress: 0, duration: 0, hasKit: false },
      players: [],
      roundHistory: [],
      grenades: { smokes: [], infernos: [], flashbangs: [], projectiles: [] },
      enhanced: { connected: false, lastEventAt: 0, playerStats: {}, rounds: 0 },
      phase: { phase: 'warmup', phaseEndsAt: null },
      timeout: { active: false, team: null, phase: null, seconds: 0, phaseEndsAt: null, duration: 0, startedAt: null },
      _raw: null,
    };
  }

  /**
   * Update state from parsed GSI data.
   * Returns { state, changed } where `changed` is a Set of top-level keys that differ.
   *
   * @param {Object} parsed - Parsed and normalized GSI data from gsi-parser
   * @returns {{ state: Object, changed: Set<string> }}
   */
  update(parsed) {
    this.previousState = this._cloneState(this.state);
    this.updateCount++;

    // Merge parsed data into state
    const newState = this._mergeState(this.state, parsed);
    this._scopeBombToRound(newState, parsed);
    this._stabilizePlantingState(newState, parsed);
    this._updateTimeoutState(newState);
    this._applyEnhancedOverrides(newState);
    this._stabilizePlantedBombPosition(newState);

    // End the local C4 cycle when a complete, stable CT roster is eliminated.
    // This prevents stale planted packets from replacing the round-end timer.
    if (this._shouldEndRoundForCtElimination(newState)) {
      newState.round = {
        ...newState.round,
        phase: 'over',
        winner: 'T',
        winReason: 'ct_elimination',
      };
    }

    // ═══ Track 1: Bomb timer — local 40s countdown, NEVER trust GSI seconds when planted ═══
    this._updateBombTimer(newState);

    // ═══ Track 2: Defuse progress — independent timer, NEVER touches bomb timer ═══
    if (this._isRoundOver(newState)) {
      this._stopDefuseCountdown();
      newState.defuse = { active: false, playerName: null, progress: 0, duration: 0, hasKit: false };
    } else {
      this._updateDefuseState(newState);
    }

    this._applyEnhancedOverrides(newState);
    this._resolveFireProjectiles(newState,parsed);

    // ═══ Override round.timer.seconds with local bomb countdown ═══
    // gsi-parser sends seconds=-1 as sentinel when bomb is "planted" or "defusing".
    // We replace with the real local bomb countdown (immune to defuse time hijacking).
    if (!(this._dataMode === 'vscript' && this._enhanced.bomb?.explodeTime) &&
        !this._isRoundOver(newState) &&
        (newState.bomb?.state === 'planted' || newState.bomb?.state === 'defusing')) {
      const remaining = this._calculateBombRemaining();
      newState.bomb.timer = Math.round(remaining * 10) / 10;
      newState.round.timer = { phase: 'bomb', seconds: Math.ceil(remaining),
        phaseEndsAt: this._bombPlantedAt + BOMB_TIMER_SECONDS * 1000 };
    }

    this._updateRoundHistory(newState);

    // Run round phase logic
    this._updateRoundPhase(newState);

    newState._timestamp = Date.now();
    newState._updateCount = this.updateCount;
    newState._raw = parsed._raw;

    // Detect which top-level keys changed
    const changed = this._diff(this.previousState, newState);

    this.state = newState;

    // Emit events for significant changes
    this._emitEvents(changed, newState, this.previousState);

    return { state: newState, changed };
  }

  /** Get current full state (for new WebSocket connections) */
  getFullState() {
    return this.state;
  }

  /** Get a client-safe subset of the state */
  getClientState() {
    const s = this.state;
    return {
      _timestamp: s._timestamp,
      _updateCount: s._updateCount,
      map: s.map,
      teams: s.teams,
      round: s.round,
      bomb: s.bomb,
      defuse: s.defuse,    // ═══ Track 2: independent defuse progress ═══
      players: s.players,
      roundHistory: s.roundHistory,
      grenades: s.grenades,
      enhanced: s.enhanced,
      phase: s.phase,
      timeout: s.timeout,
      matchPhase: s.matchPhase,
    };
  }

  setDataMode(mode) {
    const nextMode = mode === 'vscript' ? 'vscript' : 'gsi';
    if (nextMode === this._dataMode) return;
    this._dataMode = nextMode;
    if (this._dataMode !== 'vscript') this._resetEnhancedState();
  }

  applyEnhancedEvent(event) {
    if (this._dataMode !== 'vscript') return { ignored: true, state: this.state, changed: new Set() };
    const input = event && typeof event === 'object' ? event : {};
    const type = String(input.type || '').toLowerCase();
    const data = input.data && typeof input.data === 'object' ? input.data : input;
    this._enhanced.connected = true;
    this._enhanced.lastEventAt = Date.now();
    if (type === 'round_start') this._startNewBombRound = true;
    this._applyEnhancedEventByType(type, data);
    return this.update({});
  }

  _resetEnhancedState() {
    this._enhanced.connected = false;
    this._enhanced.lastEventAt = 0;
    this._enhanced.bomb = null;
    this._enhanced.defuse = null;
    this._enhanced.round = null;
    this._enhanced.grenades.clear();
    this._enhanced.grenadesAuthoritative = false;
    this._enhanced.equipment.clear();
    this._enhanced.stats.clear();
    this._enhanced.rounds = 0;
    this._enhanced.firstKillCaptured = false;
  }

  _applyEnhancedEventByType(type, data) {
    const now = Date.now();
    if (type === 'heartbeat') return;
    if (type === 'round_start') {
      this._enhanced.bomb = null;
      this._enhanced.defuse = null;
      this._enhanced.round = null;
      this._enhanced.grenades.clear();
      this._enhanced.grenadesAuthoritative = false;
      this._enhanced.equipment.clear();
      this._enhanced.firstKillCaptured = false;
      return;
    }
    if (type === 'bomb_snapshot' || type === 'bomb_planted') {
      const plantTime = this._eventTime(data.plantTime, now);
      this._enhanced.bomb = {
        state: data.state || 'planted', carrier: data.planter || data.carrier || null,
        planter: data.planter || null, defuser: data.defuser || null,
        site: data.site || null, position: data.position || null,
        plantTime, explodeTime: this._eventTime(data.explodeTime, plantTime + BOMB_TIMER_SECONDS * 1000),
      };
      return;
    }
    if (type === 'bomb_exploded' || type === 'bomb_defused') {
      this._enhanced.bomb = { ...(this._enhanced.bomb || {}), state: type === 'bomb_exploded' ? 'exploded' : 'defused', explodeTime: now };
      this._enhanced.defuse = null;
      return;
    }
    if (type === 'defuse_started') {
      const startTime = this._eventTime(data.startTime, now);
      const finishTime = this._eventTime(data.finishTime, startTime + (data.hasKit ? 5000 : 10000));
      this._enhanced.defuse = { active: true, playerName: data.playerName || 'Defuser', steamid: data.steamid || null, hasKit: !!data.hasKit, startTime, finishTime };
      return;
    }
    if (type === 'defuse_cancelled') {
      this._enhanced.defuse = null;
      return;
    }
    if (type === 'grenade_spawn' || type === 'grenade_bounce') {
      this._enhanced.grenadesAuthoritative = true;
      const id = String(data.id || data.entityId || 'grenade-' + now);
      const previous = type === 'grenade_bounce' ? this._enhanced.grenades.get(id) || {} : {};
      const reported = data.grenadeType || data.grenade || (data.type !== type && data.type) || previous.type;
      const weapon = fireWeapon(reported) || fireWeapon(previous.type) || reported;
      this._enhanced.grenades.set(id, { ...previous, id, kind:'projectile', type:weapon,
        thrower:data.thrower || data.owner || previous.thrower, team:data.team || previous.team,
        position:data.position || previous.position, expiresAt:now + 30000 });
      return;
    }
    if (type === 'grenade_detonated') {
      this._enhanced.grenadesAuthoritative = true;
      const id = String(data.id || data.entityId || 'grenade-' + now);
      const previous = this._enhanced.grenades.get(id);
      const grenadeType = String(data.grenadeType || data.grenade || data.type || previous?.type || '').toLowerCase().replace(/^weapon_/, '');
      const kind = /^(smoke|smokegrenade)$/.test(grenadeType) ? 'smoke' : /molotov|incgrenade|firebomb/.test(grenadeType) ? 'inferno' : grenadeType === 'flashbang' ? 'flashbang' : /^(hegrenade|frag)$/.test(grenadeType) ? 'explosion' : '';
      if (!kind) this._enhanced.grenades.delete(id);
      else this._enhanced.grenades.set(id, { id, kind, type: grenadeType, thrower: data.thrower || previous?.thrower || null, team: data.team || previous?.team || '', position: data.position || previous?.position || null, expiresAt: now + (Number(data.durationMs) || (kind === 'smoke' ? 18000 : kind === 'inferno' ? 7000 : 900)) });
      return;
    }
    if (type === 'weapon_pickup' || type === 'weapon_drop') {
      const steamid = String(data.steamid || data.player || '');
      if (!steamid) return;
      const item = { ...(this._enhanced.equipment.get(steamid) || {}) };
      const held = type === 'weapon_pickup';
      const weapon = String(data.weapon || '').replace(/^weapon_/, '');
      if (weapon === 'c4') item.hasC4 = held;
      else if (weapon === 'defuser') item.hasDefuser = held;
      else if (data.slot === 'primary' || data.slot === 'secondary') item[data.slot] = held ? weapon : '';
      this._enhanced.equipment.set(steamid, item);
      return;
    }
    if (type === 'player_damage') {
      const steamid = String(data.attacker || data.steamid || '');
      if (!steamid) return;
      const stats = { ...(this._enhanced.stats.get(steamid) || { damage: 0, firstKills: 0 }) };
      stats.damage += Math.max(0, Number(data.damage) || 0);
      this._enhanced.stats.set(steamid, stats);
      return;
    }
    if (type === 'player_kill' && !this._enhanced.firstKillCaptured) {
      const steamid = String(data.attacker || data.steamid || '');
      if (!steamid) return;
      const stats = { ...(this._enhanced.stats.get(steamid) || { damage: 0, firstKills: 0 }) };
      stats.firstKills += 1;
      this._enhanced.stats.set(steamid, stats);
      this._enhanced.firstKillCaptured = true;
      return;
    }
    if (type === 'round_end') {
      this._enhanced.round = { winner: data.winner || null, winReason: data.reason || 'elimination', phase: 'over' };
      this._enhanced.rounds += 1;
      this._enhanced.firstKillCaptured = false;
    }
  }

  _eventTime(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return fallback;
    if (number > 1e12) return number;
    if (number > 1e9) return number * 1000;
    return fallback;
  }

  _applyEnhancedOverrides(state) {
    if (this._dataMode !== 'vscript') {
      state.enhanced = { connected: false, lastEventAt: 0, playerStats: {}, rounds: 0 };
      return;
    }
    const now = Date.now();
    const enhanced = this._enhanced;
    if (enhanced.bomb) {
      const bomb = { ...state.bomb, ...enhanced.bomb };
      if (bomb.explodeTime && (bomb.state === 'planted' || bomb.state === 'defusing')) {
        bomb.timer = Math.max(0, Math.round((bomb.explodeTime - now) / 100) / 10);
        state.round = { ...state.round, timer: { seconds: bomb.timer, phase: 'bomb', phaseEndsAt: bomb.explodeTime } };
      }
      state.bomb = bomb;
    }
    if (enhanced.defuse) {
      const duration = Math.max(0.1, (enhanced.defuse.finishTime - enhanced.defuse.startTime) / 1000);
      const elapsed = Math.max(0, (now - enhanced.defuse.startTime) / 1000);
      state.defuse = { active: true, playerName: enhanced.defuse.playerName, progress: Math.min(1, elapsed / duration), duration, remaining: Math.max(0, duration - elapsed), hasKit: enhanced.defuse.hasKit };
      if (state.bomb) state.bomb.state = 'defusing';
    } else if (enhanced.bomb) {
      state.defuse = { active: false, playerName: null, progress: 0, duration: 0, remaining: 0, hasKit: false };
    }
    if (enhanced.round) state.round = { ...state.round, ...enhanced.round };

    state.players = (state.players || []).map(player => {
      const equipment = enhanced.equipment.get(String(player.steamid));
      if (!equipment) return player;
      const weapons = { ...(player.weapons || {}) };
      if (Object.prototype.hasOwnProperty.call(equipment, 'primary')) weapons.primary = equipment.primary;
      if (Object.prototype.hasOwnProperty.call(equipment, 'secondary')) weapons.secondary = equipment.secondary;
      return { ...player, ...equipment, weapons };
    });

    if (enhanced.grenadesAuthoritative) {
      const grenades = { smokes: [], infernos: [], flashbangs: [], projectiles: [] };
      for (const [id, entity] of enhanced.grenades) {
        if (entity.expiresAt && entity.expiresAt <= now) {
          enhanced.grenades.delete(id);
          continue;
        }
        const target = entity.kind === 'smoke' ? grenades.smokes : entity.kind === 'inferno' ? grenades.infernos : entity.kind === 'flashbang' ? grenades.flashbangs : entity.kind === 'explosion' ? (grenades.explosions ??= []) : grenades.projectiles;
        target.push(entity);
      }
      state.grenades = grenades;
    }

    const playerStats = {};
    enhanced.stats.forEach((stats, steamid) => { playerStats[steamid] = { ...stats }; });
    state.enhanced = { connected: enhanced.connected && now - enhanced.lastEventAt < 5000, lastEventAt: enhanced.lastEventAt, playerStats, rounds: enhanced.rounds };
  }

  /**
   * Merge parsed GSI data into the existing state object.
   * Only overwrites keys present in parsed data.
   */
  _mergeState(current, parsed) {
    const merged = { ...current };

    if (parsed.map) merged.map = { ...current.map, ...parsed.map };
    if (parsed.teams) {
      merged.teams = {
        CT: { ...current.teams.CT, ...(parsed.teams.CT || {}) },
        T: { ...current.teams.T, ...(parsed.teams.T || {}) },
      };
    }
    if (parsed.round) merged.round = { ...current.round, ...parsed.round };
    if (parsed.bomb) {
      merged.bomb = { ...current.bomb, ...parsed.bomb };
      if (parsed.bomb.position == null &&
          ['planting', 'planted', 'defusing'].includes(parsed.bomb.state) &&
          current.bomb?.position) {
        merged.bomb.position = current.bomb.position;
      }
      const carrierCanPersist =
        ['carried', 'planting'].includes(parsed.bomb.state) &&
        ['carried', 'planting'].includes(current.bomb?.state);
      if (carrierCanPersist && parsed.bomb.carrier == null) {
        merged.bomb.carrier = current.bomb?.carrier || null;
      }
    }
    if (parsed.phase) merged.phase = { ...current.phase, ...parsed.phase };
    if (parsed.matchPhase) merged.matchPhase = parsed.matchPhase; // OT state
    if (parsed.grenades !== undefined) {
      merged.grenades = parsed.grenades || {};
    }

    // Full allplayers snapshots replace the roster. Observed-player-only fallback
    // packets update in place so transient GSI omissions cannot collapse the HUD.
    if (parsed.players !== undefined) {
      const oldMap = new Map();
      for (const p of current.players) {
        if (p && p.steamid) oldMap.set(p.steamid, p);
      }
      const currentMap = String(current.map?.name || '');
      const incomingMap = String(parsed.map?.name || '');
      const sameMap = !currentMap || !incomingMap || currentMap === incomingMap;
      const partialSnapshot = parsed._playersSnapshot === 'partial';

      if (partialSnapshot && sameMap && current.players.length > 1) {
        const incomingMapById = new Map();
        for (const p of parsed.players || []) {
          if (p && p.steamid) incomingMapById.set(p.steamid, p);
        }
        const hasObservedPlayer = (parsed.players || []).some(p => p && p.isObserved);
        merged.players = current.players.map(old => {
          if (!old || !old.steamid) return old;
          const incoming = incomingMapById.get(old.steamid);
          if (incoming) return { ...old, ...incoming };
          return hasObservedPlayer && old.isObserved ? { ...old, isObserved: false } : old;
        });
        for (const p of parsed.players || []) {
          if (p && p.steamid && !oldMap.has(p.steamid)) merged.players.push(p);
        }
      } else {
        merged.players = (parsed.players || []).map(p => {
          if (!p || !p.steamid) return p;
          const old = oldMap.get(p.steamid);
          return old ? { ...old, ...p } : p;
        });
      }
    }

    return merged;
  }

  _resolveFireProjectiles(state, parsed) {
    const boundary = this._plantRoundChanged || state.round.phase === 'freezetime';
    const recent = this._fireInventory;
    const now = Date.now();
    if (boundary) recent.clear();
    for (const [id,entry] of recent) if (now-entry.time > 1250) recent.delete(id);

    const flight = state.grenades?.projectiles;
    if (flight?.some(genericFire)) {
      const previous = boundary ? [] : this.previousState.grenades?.projectiles || [];
      const projectiles = flight.map(p => {
        if (!genericFire(p)) return p;
        const id = String(p.thrower);
        const last = previous.find(q => q.id === p.id && q.thrower === p.thrower);
        const owner = parsed.players?.find(row => row.steamid === id);
        // Prefer evidence at release. Switching guns or picking up a different
        // nade after the throw must not change the icon already in flight.
        const oldSlots = parsed._raw?.previously?.allplayers?.[id]?.weapons;
        const removed = Object.values(oldSlots || {}).filter(w => fireWeapon(w?.name));
        const former = removed.find(w => w.state === 'active') || (removed.length === 1 && removed[0]);
        const type = fireWeapon(last?.type) || fireWeapon(former?.name) ||
          fireWeapon(owner?.weapons?.active) || recent.get(id)?.type || carriedFire(owner);
        return type ? {...p,type} : p;
      });
      state.grenades = {...state.grenades,projectiles};
    }
    for (const player of parsed.players || []) {
      const type = carriedFire(player);
      if (type && player.steamid) recent.set(player.steamid,{type,time:now});
    }
  }

  // Missing bomb fields are partial updates only WITHIN a round. At a
  // boundary discard the previous entity, both clocks and cached position.
  _scopeBombToRound(state, parsed) {
    const prev = this.previousState;
    const score = s => Number(s.teams?.CT?.score || 0) + Number(s.teams?.T?.score || 0);
    const entering = state.round.phase === 'live' && prev.round.phase !== 'live';
    const boundary = this._startNewBombRound || entering ||
      prev.map.name !== state.map.name || prev.map.currentRound !== state.map.currentRound ||
      score(prev) !== score(state) || (state.map.phase === 'warmup' && prev.map.phase !== 'warmup');
    this._startNewBombRound = false;
    this._plantRoundChanged = boundary;
    const outside = this._isRoundOver(state) && !!(parsed.round || state.map.name || prev.round.phase === 'live');
    const active = b => ['planted', 'planting', 'defusing'].includes(b?.state);
    if (!boundary && !(outside && active(state.bomb))) return;

    this._stopBombCountdown();
    this._stopDefuseCountdown();
    this._localBombRemaining = 0;
    this._bombPlantedAt = null;
    this._plantedBombPosition = null;
    this._plantAbortCandidateAt = 0;
    if (boundary || active(this._enhanced.bomb)) this._enhanced.bomb = null;
    this._enhanced.defuse = null;
    if (boundary && !outside) this._enhanced.round = null;
    const fresh = parsed.bomb;
    state.bomb = { state: 'carried', carrier: null, position: null, site: null, timer: null };
    if (fresh && !(outside && active(fresh))) Object.assign(state.bomb, fresh);
    state.round = { ...state.round, bombState: parsed.round?.bombState ?? null };
    if (state.round.timer?.phase === 'bomb' && (outside || !active(fresh))) {
      state.round.timer = { phase: state.round.phase, seconds: 0, phaseEndsAt: null };
    }
  }

  _stabilizePlantingState(state, parsed) {
    if (this._dataMode !== 'gsi') {
      this._plantAbortCandidateAt = 0;
      return;
    }

    const incomingState = parsed?.bomb?.state;
    const previousBomb = this.previousState?.bomb;
    const now = Date.now();
    const terminal = ['planted', 'defusing', 'defused', 'exploded'];

    if (this._isRoundOver(state) || terminal.includes(incomingState)) {
      this._plantAbortCandidateAt = 0;
      return;
    }

    if (incomingState === 'planting') {
      this._plantAbortCandidateAt = 0;
      return;
    }

    if (this._plantRoundChanged) return;
    if (previousBomb?.state === 'planting' &&
        (incomingState === 'carried' || incomingState === 'dropped')) {
      if (!this._plantAbortCandidateAt) this._plantAbortCandidateAt = now;
      if (now - this._plantAbortCandidateAt < PLANT_ABORT_GRACE_MS) {
        state.bomb = {
          ...state.bomb,
          state: 'planting',
          carrier: state.bomb?.carrier || previousBomb.carrier || null,
          position: state.bomb?.position || previousBomb.position || null,
        };
        return;
      }
    }

    if (incomingState != null) this._plantAbortCandidateAt = 0;
  }

  _updateTimeoutState(state) {
    const incoming = state.phase?.timeout;
    const previous = this.state.timeout || {};
    if (!incoming?.active) {
      state.timeout = { active: false, team: null, phase: null, seconds: 0, phaseEndsAt: null, duration: 0, startedAt: null };
      return;
    }

    const samePause = previous.active && previous.phase === incoming.phase;
    const phaseEndsAt = incoming.phaseEndsAt || previous.phaseEndsAt || null;
    const duration = samePause && previous.duration > 0
      ? previous.duration
      : Math.max(0, Number(incoming.seconds) || 0);
    state.timeout = {
      active: true,
      team: incoming.team || null,
      phase: incoming.phase || 'paused',
      seconds: phaseEndsAt
        ? Math.max(0, (phaseEndsAt - Date.now()) / 1000)
        : Math.max(0, Number(incoming.seconds) || 0),
      phaseEndsAt,
      duration,
      startedAt: samePause && previous.startedAt ? previous.startedAt : Date.now(),
    };
  }

  _stabilizePlantedBombPosition(state) {
    const bomb = state && state.bomb;
    const planted = bomb && (bomb.state === 'planted' || bomb.state === 'defusing');
    if (!planted) {
      this._plantedBombPosition = null;
      return;
    }

    const position = bomb.position;
    const validPosition = position &&
      Number.isFinite(Number(position.x)) &&
      Number.isFinite(Number(position.y));
    if (!this._plantedBombPosition && validPosition) {
      this._plantedBombPosition = {
        x: Number(position.x),
        y: Number(position.y),
        z: Number(position.z) || 0,
      };
    }
    if (this._plantedBombPosition) {
      bomb.position = { ...this._plantedBombPosition };
    }
  }

  /**
   * ═══════════════════════════════════════════════════════════════
   * TRACK 1: C4 Bomb Timer — 40-second local countdown
   *
   * SACRED RULE: This timer runs independently from local clock.
   * It is NEVER paused, reset, or affected by CT defuse activity.
   * GSI's phase_ends_in is NOT trusted when bomb is planted because
   * CS2 repurposes that field for defuse countdown during defuse.
   * ═══════════════════════════════════════════════════════════════
   */
  _updateBombTimer(state) {
    const bomb = state.bomb;
    const prevBomb = this.previousState?.bomb;

    if (!bomb) return;

    if (this._isRoundOver(state)) {
      this._bombPlantedAt = null;
      this._stopBombCountdown();
      this._localBombRemaining = 0;
      if (bomb.state === 'planted' || bomb.state === 'defusing') bomb.timer = 0;
      return;
    }

    // Bomb just planted

    // Bomb just planted — start the local 40s countdown.
    // Must be the FIRST plant: from carried/dropped/planting → planted.
    // Do NOT restart when defusing→planted (fake defuse) — the same bomb is still ticking.
    if (['planted', 'defusing'].includes(bomb.state) &&
        (!this._bombPlantedAt || !['planted', 'defusing'].includes(prevBomb?.state))) {
      this._bombPlantedAt = Date.now();
      this._localBombRemaining = BOMB_TIMER_SECONDS;
      bomb.timer = BOMB_TIMER_SECONDS;
      this._startBombCountdown(state);
    }

    if (!['planted', 'defusing'].includes(bomb.state)) {
      this._stopBombCountdown();
      this._bombPlantedAt = null;
      this._localBombRemaining = 0;
      bomb.timer = ['defused', 'exploded'].includes(bomb.state) ? 0 : null;
      if (state.round.timer?.phase === 'bomb') {
        const last = this.previousState.round.timer;
        state.round.timer = !this._plantRoundChanged && last?.phase === 'live'
          ? { ...last } : { phase: state.round.phase, seconds: 0, phaseEndsAt: null };
      }
    }
  }

  /** Start an interval that updates the bomb timer (10Hz for smooth display) */
  _startBombCountdown(state) {
    this._stopBombCountdown(); // ensure no duplicates

    this._bombTimerInterval = setInterval(() => {
      const remaining = this._calculateBombRemaining();
      this._localBombRemaining = remaining;
      if (remaining <= 0) {
        state.bomb.timer = 0;
        this._stopBombCountdown();
      } else {
        state.bomb.timer = Math.max(0, Math.round(remaining * 10) / 10);
      }
    }, 100); // 10Hz update for smooth countdown
  }

  _stopBombCountdown() {
    if (this._bombTimerInterval) {
      clearInterval(this._bombTimerInterval);
      this._bombTimerInterval = null;
    }
  }

  _calculateBombRemaining() {
    if (!this._bombPlantedAt) return 0;
    const elapsed = (Date.now() - this._bombPlantedAt) / 1000;
    return Math.max(0, BOMB_TIMER_SECONDS - elapsed);
  }

  _isRoundOver(state) {
    const phase = state?.round?.phase;
    return (!!phase && phase !== 'live') ||
      state?.round?.winner === 'CT' || state?.round?.winner === 'T';
  }

  _shouldEndRoundForCtElimination(state) {
    if (this._isRoundOver(state)) return false;
    if (!['planted', 'defusing'].includes(state?.bomb?.state)) return false;

    const players = Array.isArray(state.players) ? state.players : [];
    const previousPlayers = Array.isArray(this.previousState?.players) ? this.previousState.players : [];
    const cts = players.filter(p => p && p.team === 'CT');
    const ts = players.filter(p => p && p.team === 'T');
    const previousCts = previousPlayers.filter(p => p && p.team === 'CT');

    // Require the same CT roster in consecutive packets and an alive T.
    // Missing players must not be treated as a team wipe.
    if (!cts.length || !ts.some(p => p.isAlive === true && Number(p.hp) > 0)) return false;
    if (previousCts.length !== cts.length) return false;
    const previousIds = new Set(previousCts.map(p => String(p.steamid)));
    if (cts.some(p => !previousIds.has(String(p.steamid)))) return false;

    return cts.every(p => p.isAlive === false && Number(p.hp) <= 0);
  }


  /**
   * ═══════════════════════════════════════════════════════════════
   * TRACK 2: Defuse Progress — COMPLETELY INDEPENDENT from C4 timer
   *
   * Detects defuse from bomb.state === "defusing" (NOT from player
   * fields — CS2 GSI does NOT have a "defusing" field on players).
   *
   * bomb.carrier (from GSI bomb.player) = the defusing player's SteamID.
   * We cross-reference with allplayers to get name + defusekit status.
   *
   * CRITICAL: This function NEVER reads or writes the C4 bomb timer.
   * The two timers coexist on screen without interfering.
   * ═══════════════════════════════════════════════════════════════
   */
  _updateDefuseState(state) {
    const bomb = state.bomb;
    const players = state.players || [];

    // ═══ Detect defuse from bomb.state, NOT player field ═══
    // CS2 GSI: bomb.state === "defusing" means a CT is actively defusing.
    // bomb.player (parsed as bomb.carrier) = defuser's SteamID.
    const isDefusing = !!(bomb && bomb.state === 'defusing');

    if (isDefusing) {
      const carrierId = bomb.carrier;
      // GSI bomb.player is the authoritative defuser identity. Never select
      // an arbitrary alive CT, otherwise another player's kit can set 5s.
      const defusingPlayer = carrierId
        ? players.find(p => p.team === 'CT' && String(p.steamid) === String(carrierId)) || null
        : null;
      // Keep confirmed metadata through a transient packet without bomb.player.
      const playerName = defusingPlayer?.name || (this._isDefusing ? this._defusingPlayerName : null) || 'Defuser';
      const hasKit = defusingPlayer
        ? defusingPlayer.hasDefuser === true
        : (this._isDefusing ? this._defusingHasKit : false);

      // ═══ Defuse just started — initialize timer ═══
      if (!this._isDefusing) {
        this._isDefusing = true;
        this._defuseStartedAt = Date.now();
        this._defuseDuration = hasKit ? DEFUSE_TIME_WITH_KIT : DEFUSE_TIME_NO_KIT;
        this._defusingPlayerName = playerName;
        this._defusingPlayerSteamId = defusingPlayer?.steamid || carrierId || null;
        this._defusingHasKit = hasKit;
        this._startDefuseCountdown(state);

        console.log(`[State] 🔧 Defuse STARTED: ${playerName} (${this._defuseDuration}s, kit=${hasKit}, bomb.state=defusing)`);

        this.emit('defuseStart', {
          playerName,
          duration: this._defuseDuration,
          hasKit,
        });
      }

      // Update defuse progress on every tick
      const elapsed = (Date.now() - this._defuseStartedAt) / 1000;
      const progress = Math.min(1, elapsed / this._defuseDuration);
      state.defuse = {
        active: true,
        playerName: this._defusingPlayerName,
        progress: Math.round(progress * 1000) / 1000,
        duration: this._defuseDuration,
        remaining: Math.max(0, Math.round((this._defuseDuration - elapsed) * 10) / 10),
        hasKit: this._defuseDuration === DEFUSE_TIME_WITH_KIT,
      };
    } else {
      // ═══ No defuse active ═══
      if (this._isDefusing) {
        console.log(`[State] 🔧 Defuse ENDED: ${this._defusingPlayerName} (bomb.state=${bomb?.state})`);
        this._stopDefuseCountdown();
        this.emit('defuseCancel', {
          playerName: this._defusingPlayerName,
          progress: state.defuse?.progress || 0,
        });
      }
      state.defuse = { active: false, playerName: null, progress: 0, duration: 0, hasKit: false };
    }
  }

  /** Start an interval that updates defuse progress (10Hz for smooth animation) */
  _startDefuseCountdown(state) {
    // Only clear the existing interval — do NOT reset tracking variables
    // (they were just set by the caller in _updateDefuseState)
    if (this._defuseTimerInterval) {
      clearInterval(this._defuseTimerInterval);
      this._defuseTimerInterval = null;
    }

    this._defuseTimerInterval = setInterval(() => {
      if (!this._isDefusing || !this._defuseStartedAt) {
        this._stopDefuseCountdown();
        return;
      }
      const elapsed = (Date.now() - this._defuseStartedAt) / 1000;
      const progress = Math.min(1, elapsed / this._defuseDuration);
      state.defuse = {
        active: true,
        playerName: this._defusingPlayerName,
        progress: Math.round(progress * 1000) / 1000,
        duration: this._defuseDuration,
        remaining: Math.max(0, Math.round((this._defuseDuration - elapsed) * 10) / 10),
        hasKit: this._defuseDuration === DEFUSE_TIME_WITH_KIT,
      };

      // Defuse complete
      if (progress >= 1) {
        state.defuse.progress = 1;
        state.defuse.remaining = 0;
        this._stopDefuseCountdown();
        // Note: We do NOT set bomb to defused — GSI will tell us via round.bomb
      }
    }, 100); // 10Hz
  }

  _stopDefuseCountdown() {
    this._isDefusing = false;
    this._defuseStartedAt = null;
    this._defuseDuration = 0;
    this._defusingPlayerName = null;
    this._defusingPlayerSteamId = null;
    this._defusingHasKit = false;
    if (this._defuseTimerInterval) {
      clearInterval(this._defuseTimerInterval);
      this._defuseTimerInterval = null;
    }
  }

  /** Keep a compact round timeline for the active regulation/OT segment. */
  _updateRoundHistory(state) {
    const mapName = String(state.map?.name || '');
    const phase = state.matchPhase || {};
    const segment = phase.isOvertime ? `ot-${phase.otNumber || 1}` : 'regulation';
    const ctScore = Number(state.teams?.CT?.score) || 0;
    const tScore = Number(state.teams?.T?.score) || 0;
    const scoreTotal = ctScore + tScore;

    const mapChanged = this._roundHistoryMap && mapName !== this._roundHistoryMap;
    const segmentChanged = this._roundHistorySegment !== segment;
    const scoreWentBack = scoreTotal < this._roundHistoryScoreTotal;

    state.roundHistory = Array.isArray(state.roundHistory)
      ? state.roundHistory.slice()
      : [];

    if (mapChanged || segmentChanged || scoreWentBack) {
      state.roundHistory = [];
      this._lastRoundHistoryKey = '';
      if (mapChanged || scoreWentBack) {
        state.map = { ...state.map, roundWins: [] };
      }
    }

    // map.round_wins is the authoritative GSI timeline when subscribed.
    // It includes the actual end reason, including timeout rounds.
    const roundWins = Array.isArray(state.map?.roundWins) ? state.map.roundWins : [];
    if (roundWins.length) {
      const segmentStart = segment === 'regulation'
        ? 0
        : 24 + ((Number(phase.otNumber) || 1) - 1) * 6;
      const capacity = segment === 'regulation' ? 24 : 6;
      const segmentWins = roundWins
        .filter(item => {
          const round = Number(item?.round);
          return round > segmentStart && round <= segmentStart + capacity;
        })
        .sort((left, right) => Number(left.round) - Number(right.round));
      if (segmentWins.length) {
        state.roundHistory = segmentWins.map((item, index) => ({
          winner: item.winner === 'T' ? 'T' : 'CT',
          reason: item.reason || 'elimination',
          round: Number(item.round) || segmentStart + index + 1,
          ctScore: segmentWins.slice(0, index + 1).filter(win => win.winner === 'CT').length,
          tScore: segmentWins.slice(0, index + 1).filter(win => win.winner === 'T').length,
        }));
        this._lastRoundHistoryKey = [
          mapName, segment, segmentWins.length,
          segmentWins[segmentWins.length - 1].round,
        ].join(':');
        this._roundHistoryMap = mapName;
        this._roundHistorySegment = segment;
        this._roundHistoryScoreTotal = scoreTotal;
        return;
      }
    }

    const winner = state.round?.winner;
    const previousWinner = this.previousState?.round?.winner;
    if (!segmentChanged && (winner === 'CT' || winner === 'T') && winner !== previousWinner) {
      const key = [mapName, segment, state.map?.currentRound, ctScore, tScore, winner].join(':');
      if (key !== this._lastRoundHistoryKey) {
        state.roundHistory.push({
          winner,
          reason: state.round?.winReason || 'elimination',
          round: Number(state.map?.currentRound) || scoreTotal,
          ctScore,
          tScore,
        });
        this._lastRoundHistoryKey = key;
      }
    }

    this._roundHistoryMap = mapName;
    this._roundHistorySegment = segment;
    this._roundHistoryScoreTotal = scoreTotal;
  }

  /** Detect round phase transitions */
  _updateRoundPhase(state) {
    const prevRound = this.previousState?.round;
    const currRound = state.round;

    if (!currRound || !prevRound) return;

    // Round phase changed
    if (currRound.phase !== prevRound.phase) {
      this.emit('roundPhaseChange', {
        from: prevRound.phase,
        to: currRound.phase,
        state,
      });
    }

    // Round winner detected
    if (currRound.winner && currRound.winner !== prevRound.winner) {
      this.emit('roundWin', {
        winner: currRound.winner,
        reason: currRound.winReason,
        state,
      });
    }
  }

  /**
   * Emit high-level events based on state changes.
   */
  _emitEvents(changed, newState, prevState) {
    // Bomb events
    if (changed.has('bomb')) {
      const b = newState.bomb;
      const pb = prevState.bomb;
      if (b.state !== pb.state) {
        this.emit('bombStateChange', { from: pb.state, to: b.state, state: newState });
        console.log(`[State] 💣 Bomb: ${pb.state} → ${b.state}`);
      }
    }

    // ═══ Track 2: Defuse events (independent from bomb) ═══
    if (changed.has('defuse')) {
      const d = newState.defuse;
      const pd = prevState.defuse;
      if (d.active !== pd.active) {
        if (d.active) {
          console.log(`[State] 🔧 Defuse: ${d.playerName} started (${d.duration}s${d.hasKit ? ', kit' : ''})`);
        } else {
          console.log(`[State] 🔧 Defuse: ended (was ${pd.playerName})`);
        }
      }
    }

    // Map / phase events
    if (changed.has('phase') || changed.has('map')) {
      const phase = newState.phase?.phase || newState.map?.phase;
      const prevPhase = prevState.phase?.phase || prevState.map?.phase;
      if (phase && phase !== prevPhase) {
        console.log(`[State] 🎮 Phase: ${prevPhase} → ${phase}`);
      }
    }

    // Round events
    if (changed.has('round')) {
      if (newState.round.phase !== prevState.round.phase) {
        console.log(`[State] 🔄 Round phase: ${prevState.round.phase} → ${newState.round.phase}`);
      }
    }
  }

  /**
   * Diff two state objects at the top level.
   * Returns a Set of top-level keys that changed.
   * For nested objects (players, teams), does a shallow reference check
   * or a quick structural comparison.
   */
  _diff(prev, next) {
    const changed = new Set();

    const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
    for (const key of keys) {
      // Skip internal keys
      if (key.startsWith('_')) continue;

      const pv = prev[key];
      const nv = next[key];

      if (pv === nv) continue;
      if (pv == null && nv == null) continue;
      if (pv == null || nv == null) { changed.add(key); continue; }

      // For arrays (players), compare lengths and references
      if (Array.isArray(pv) && Array.isArray(nv)) {
        if (pv.length !== nv.length) {
          changed.add(key);
        } else {
          // Quick check: compare first/last items or use JSON
          if (JSON.stringify(pv) !== JSON.stringify(nv)) {
            changed.add(key);
          }
        }
        continue;
      }

      // For objects, shallow compare
      if (typeof pv === 'object' && typeof nv === 'object') {
        if (JSON.stringify(pv) !== JSON.stringify(nv)) {
          changed.add(key);
        }
        continue;
      }

      // Primitives
      if (pv !== nv) changed.add(key);
    }

    return changed;
  }

  /** Shallow clone top-level keys of state */
  _cloneState(state) {
    const cloned = {};
    for (const key of Object.keys(state)) {
      const val = state[key];
      if (Array.isArray(val)) {
        cloned[key] = val.map(item =>
          typeof item === 'object' && item !== null ? { ...item } : item
        );
      } else if (typeof val === 'object' && val !== null) {
        cloned[key] = { ...val };
      } else {
        cloned[key] = val;
      }
    }
    return cloned;
  }

  /** Clean up intervals */
  destroy() {
    this._stopBombCountdown();
    this._stopDefuseCountdown();
    this.removeAllListeners();
  }
}

module.exports = StateManager;
