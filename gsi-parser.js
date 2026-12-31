/**
 * gsi-parser.js — CS2 Game State Integration Parser
 *
 * Takes raw GSI JSON from CS2 and normalizes it into the structured
 * MatchState format consumed by the StateManager and frontend.
 *
 * GSI data reference: https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration
 *
 * Key design choices:
 *   - All field access uses optional chaining / defensive checks
 *   - Players are sorted by observer_slot for consistent card ordering
 *   - Weapon slots are parsed to determine primary, secondary, active, and grenades
 *   - Armor type is derived from armor value + helmet boolean
 */

/**
 * Parse raw GSI JSON into a normalized MatchState partial.
 * Returns only the keys that this GSI payload provides data for.
 *
 * @param {Object} gsi - Raw GSI JSON payload from CS2
 * @returns {Object} Normalized partial state
 */
function parseGSI(gsi) {
  if (!gsi || typeof gsi !== 'object') return {};

  const result = { _raw: gsi };

  // --- Map Info ---
  if (gsi.map) {
    result.map = parseMap(gsi.map);
  }

  // --- Round Info ---
  if (gsi.round || gsi.map) {
    result.round = parseRound(gsi.round, gsi.map, gsi.phase_countdowns);
  }

  // --- Team Scores ---
  if (gsi.map) {
    result.teams = parseTeams(gsi.map);
    result.matchPhase = calculateMatchPhase(
      result.teams.CT.score,
      result.teams.T.score
    );
  }

  // --- Bomb ---
  // When CS2 sends gsi.bomb, use it directly.
  // When CS2 does NOT send gsi.bomb, ONLY create fallback for terminal states
  // (defused/exploded). Do NOT fall back for "planted" — round.bomb is always
  // "planted" during bomb phase and would overwrite "defusing" state, causing
  // the defuse animation to flicker.
  if (gsi.round?.bomb === 'defused' || gsi.round?.bomb === 'exploded') {
    result.bomb = parseBomb({ ...gsi.bomb, state: gsi.round.bomb });
  } else if (gsi.bomb) {
    result.bomb = parseBomb(gsi.bomb);
  }

  // --- Phase / Countdowns ---
  if (gsi.phase_countdowns) {
    result.phase = parsePhaseCountdowns(gsi.phase_countdowns);
    // Also merge into round timer
    if (!result.round) result.round = {};
    result.round.timer = parseTimer(gsi.phase_countdowns, gsi.round, result.bomb);
  }

  // --- All Players ---
  if (gsi.allplayers) {
    result.players = parseAllPlayers(gsi.allplayers, gsi.player);
    result._playersSnapshot = 'full';
  } else if (gsi.player && gsi.player.state) {
    // Some spectator packets omit allplayers but still include the observed player.
    // Mark this as partial so it cannot collapse an existing full roster.
    const p = parseSinglePlayer(gsi.player, gsi.player.steamid, true);
    if (p) {
      result.players = [p];
      result._playersSnapshot = 'partial';
    }
  }

  reconcileBombCarrier(result);

  // --- Grenade Entities (smokes, infernos, flashbangs, projectiles) ---
  if (Object.prototype.hasOwnProperty.call(gsi, 'grenades')) {
    result.grenades = parseGrenadeEntities(gsi.grenades || {}, gsi.allplayers || {});
  }

  // --- Provider (connection check) ---
  if (gsi.provider) {
    result.provider = {
      name: gsi.provider.name || 'CS2',
      appid: gsi.provider.appid || 730,
      steamid: gsi.provider.steamid || '',
      timestamp: gsi.provider.timestamp || Date.now(),
    };
  }

  return result;
}

// ─── Map Parsing ───────────────────────────────────────────

function parseMap(mapData) {
  const result = {
    name: mapData.name || '',
    mode: mapData.mode || '',
    phase: mapData.phase || 'warmup',
    currentRound: mapData.round || 0,
    roundsPerHalf: 24, // fixed: 24 regulation rounds for MR12
    matchTarget: mapData.num_matches_to_win_series || 13, // raw: 13=reg, 16=OT1, 19=OT2...
    ctScore: mapData.team_ct?.score ?? 0,
    tScore: mapData.team_t?.score ?? 0,
  };
  const roundWins = normalizedRoundWins(mapData);
  if (roundWins.length) result.roundWins = roundWins;
  return result;
}

function rawRoundWinEntries(mapData) {
  const roundWins = mapData?.round_wins;
  if (!roundWins || typeof roundWins !== 'object') return [];
  return Object.keys(roundWins)
    .map(round => ({ round: Number(round), value: String(roundWins[round] || '') }))
    .filter(entry => Number.isFinite(entry.round) && entry.value)
    .sort((left, right) => left.round - right.round);
}

function usesOvertimeRelativeRoundWins(mapData, entries = rawRoundWinEntries(mapData)) {
  if (!entries.length) return false;
  const phase = calculateMatchPhase(
    Number(mapData?.team_ct?.score) || 0,
    Number(mapData?.team_t?.score) || 0
  );
  return phase.isOvertime && entries.every(entry => entry.round >= 1 && entry.round <= 6);
}

function normalizedRoundWins(mapData) {
  const entries = rawRoundWinEntries(mapData);
  if (!entries.length) return [];
  const phase = calculateMatchPhase(
    Number(mapData?.team_ct?.score) || 0,
    Number(mapData?.team_t?.score) || 0
  );
  const segmentStart = 24 + ((phase.otNumber - 1) * 6);
  const relativeOvertime = usesOvertimeRelativeRoundWins(mapData, entries);
  return entries.map(entry => ({
    // CS2 may restart map.round_wins at 1 for every OT. Normalize it here so
    // every consumer can use absolute map-round numbers.
    round: relativeOvertime ? segmentStart + entry.round : entry.round,
    winner: /^t(?:_|$)/i.test(entry.value) ? 'T' : 'CT',
    reason: parseRoundWinReason(entry.value),
  }));
}

function parseRoundWinReason(value) {
  const normalized = String(value || '').toLowerCase();
  if (normalized.includes('defus')) return 'bomb_defused';
  if (normalized.includes('bomb') || normalized.includes('explode')) return 'bomb_exploded';
  if (normalized.includes('time')) return 'time';
  return 'elimination';
}

// ─── Round Parsing ─────────────────────────────────────────

function parseRound(roundData, mapData, phaseCountdowns) {
  const round = {
    phase: 'warmup',
    winner: null,
    winReason: null,
    bombState: null,
    timer: null,
  };

  if (roundData) {
    // Map CS2 round phase
    if (roundData.phase) {
      round.phase = roundData.phase; // "live", "freezetime", "over"
    }

    // Determine winner
    if (roundData.win_team) {
      round.winner = roundData.win_team; // "CT" or "T"
      round.winReason = determineWinReason(roundData, mapData);
    }

    // Bomb state embedded in round
    if (roundData.bomb) {
      round.bombState = roundData.bomb;
    }
  }

  // Fallback: derive phase from map
  if (!roundData && mapData) {
    if (mapData.phase === 'warmup') round.phase = 'warmup';
    else if (mapData.phase === 'intermission') round.phase = 'intermission';
    else if (mapData.phase === 'gameover') round.phase = 'over';
  }

  return round;
}

function determineWinReason(roundData, mapData) {
  const roundNumber = Number(mapData?.round);
  const roundWins = mapData?.round_wins;
  let encoded = roundWins && roundWins[String(roundNumber)];
  if (!encoded && usesOvertimeRelativeRoundWins(mapData)) {
    const overtimeRound = ((roundNumber - 25) % 6) + 1;
    encoded = roundWins[String(overtimeRound)];
  }
  if (encoded) return parseRoundWinReason(encoded);

  // GSI round.win_team + bomb state tells us the reason
  const bomb = roundData?.bomb;
  if (bomb === 'exploded') return 'bomb_exploded';
  if (bomb === 'defused') return 'bomb_defused';

  // Check if elimination: if bomb state is null, it might be elimination
  if (!bomb || bomb === 'planted') {
    // Still could be elimination before bomb plant
    // We'd need to check if all players on one team died, but GSI doesn't directly tell us
    // Best guess from available data
  }

  return 'elimination'; // default assumption
}

// ─── Team Parsing ──────────────────────────────────────────

function parseTeams(mapData) {
  return {
    CT: {
      score: mapData.team_ct?.score ?? 0,
      name: mapData.team_ct?.name || 'CT',
      flag: mapData.team_ct?.flag || null,
      timeoutsRemaining: mapData.team_ct?.timeouts_remaining ?? null,
      lossStreak: mapData.team_ct?.consecutive_round_losses ?? null,
    },
    T: {
      score: mapData.team_t?.score ?? 0,
      name: mapData.team_t?.name || 'T',
      flag: mapData.team_t?.flag || null,
      timeoutsRemaining: mapData.team_t?.timeouts_remaining ?? null,
      lossStreak: mapData.team_t?.consecutive_round_losses ?? null,
    },
  };
}

// ─── Match Phase (OT detection) ─────────────────────────────

/**
 * Derive the exact match phase from CT/T scores.
 * Based on MR12 regulation + MR3 overtime (3 rounds per OT half = 6 rounds per OT).
 *
 * @param {number} scoreCT
 * @param {number} scoreT
 * @returns {{ isOvertime:boolean, otNumber:number, currentPhase:string, targetScoreToWin:number, isOTSecondHalf:boolean, ctMatchPoint:boolean, tMatchPoint:boolean }}
 */
function calculateMatchPhase(scoreCT, scoreT) {
  const totalRounds = scoreCT + scoreT;
  const isOvertime = scoreCT >= 12 && scoreT >= 12;

  if (!isOvertime) {
    return {
      isOvertime: false,
      otNumber: 0,
      currentPhase: 'Regular',
      targetScoreToWin: 13,
      isOTSecondHalf: false,
      ctMatchPoint: scoreCT === 12,
      tMatchPoint: scoreT === 12,
    };
  }

  // OT: each OT = 6 rounds (MR3 × 2 halves)
  const otRoundsPlayed = totalRounds - 24;
  const otNumber = Math.floor(otRoundsPlayed / 6) + 1;
  const targetScoreToWin = 12 + (otNumber * 3) + 1;
  const isOTSecondHalf = (otRoundsPlayed % 6) >= 3;

  return {
    isOvertime: true,
    otNumber,
    currentPhase: 'OT ' + otNumber,
    targetScoreToWin,
    isOTSecondHalf,
    ctMatchPoint: scoreCT === targetScoreToWin - 1,
    tMatchPoint: scoreT === targetScoreToWin - 1,
  };
}

// ─── Bomb Parsing ──────────────────────────────────────────

function parseBomb(bombData) {
  const state = bombData.state || 'carried';
  return {
    site: bombData.site ?? null,
    state: state,              // "carried" | "planted" | "defusing" | "defused" | "exploded" | "dropped" | "planting"
    carrier: bombData.player || null,  // SteamID of planter OR defuser (depends on state)
    // timer is EXCLUSIVELY managed by StateManager's local countdown
    position: bombData.position
      ? parsePosition(bombData.position)
      : null,
  };
}

// ─── Phase / Timer ─────────────────────────────────────────

function parsePhaseCountdowns(pc) {
  const phase = pc.phase || 'live';
  const isTimeout = phase === 'timeout_ct' || phase === 'timeout_t' || phase === 'paused';
  const endsIn = pc.phase_ends_in != null ? Number.parseFloat(pc.phase_ends_in) : null;
  const phaseEndsAt = Number.isFinite(endsIn) ? Date.now() + endsIn * 1000 : null;
  return {
    phase,
    phaseEndsAt,
    timeout: {
      active: isTimeout,
      team: phase === 'timeout_ct' ? 'CT' : phase === 'timeout_t' ? 'T' : null,
      phase: isTimeout ? phase : null,
      seconds: Number.isFinite(endsIn) ? Math.max(0, endsIn) : 0,
      phaseEndsAt,
    },
  };
}

function parseTimer(phaseCountdowns, roundData, bombData) {
  const phase = phaseCountdowns.phase || roundData?.phase || 'live';
  const endsIn = phaseCountdowns.phase_ends_in
    ? parseFloat(phaseCountdowns.phase_ends_in)
    : null;

  // Determine timer type
  let timerPhase = phase;

  // ═══════════════════════════════════════════════════════════════
  // CRITICAL: When bomb is planted, GSI's phase_ends_in ALTERNATES
  // between bomb countdown (40s) and defuse countdown (5s/10s)
  // depending on whether a CT is actively defusing.
  //
  // We must NOT trust GSI's value here — the StateManager maintains
  // its own local 40-second bomb countdown that is immune to defuse.
  //
  // Signal this by setting seconds = -1 (sentinel) so StateManager
  // knows to fill in the real bomb remaining time from its local timer.
  // ═══════════════════════════════════════════════════════════════
  // When bomb is planted OR being defused, GSI's phase_ends_in is UNRELIABLE:
  // - During "planted": GSI sends bomb countdown, but local timer is more accurate
  // - During "defusing": GSI sends DEFUSE countdown (5s/10s), NOT bomb countdown!
  // In both cases, use sentinel (-1) to tell StateManager "use local bomb countdown"
  if ((!roundData?.phase || roundData.phase === 'live') && !roundData?.win_team && (bombData?.state === 'planted' || bombData?.state === 'defusing')) {
    timerPhase = 'bomb';
    return {
      seconds: -1,  // sentinel: "use StateManager's local bomb countdown"
      phase: timerPhase,
      phaseEndsAt: null,  // managed locally by StateManager
    };
  }

  return {
    seconds: endsIn !== null ? Math.max(0, Math.round(endsIn)) : 0,
    phase: timerPhase,
    phaseEndsAt: endsIn !== null
      ? Date.now() + endsIn * 1000
      : null,
  };
}

// ─── Player Parsing ────────────────────────────────────────

/**
 * Parse allplayers object into a sorted array of player objects.
 * Sorted by observer_slot so cards are always in the same order.
 */
function parseAllPlayers(allplayers, observed) {
  const observedSteamId = String(observed?.steamid ?? '');
  const observedFlash = readPlayerFlash(observed);
  const players = [];

  for (const [steamid, data] of Object.entries(allplayers)) {
    if (!data) continue;
    const player = parseSinglePlayer(data, steamid, false);

    // Only include players on CT or T (skip spectators/coaches)
    if (player && (player.team === 'CT' || player.team === 'T')) {
      // Mark observed player
      if (steamid === observedSteamId) {
        player.isObserved = true;
        // The roster and observer channels can disagree for the same player.
        // A zero from either channel must not erase an active flash from the other.
        player.flashDuration = Math.max(player.flashDuration, observedFlash);
        player.isFlashed = player.flashDuration > 0;
      }
      players.push(player);
    }
  }

  // Sort: CT first (slots 0-4), then T (slots 5-9), but observer_slot can vary
  players.sort((a, b) => {
    // CT before T
    if (a.team !== b.team) return a.team === 'CT' ? -1 : 1;
    // Then by observer slot
    return (a.observerSlot || 99) - (b.observerSlot || 99);
  });

  return players;
}

/**
 * Parse a single player from GSI allplayers data.
 */
function parseBooleanFlag(value) {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['0', 'false', 'no', 'off', ''].includes(normalized)) return false;
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  }
  return value === true || value === 1;
}

function readPlayerFlash(player) {
  const level = Number(player?.state?.flashed ?? player?.state?.flash_duration ?? player?.flashed);
  return Number.isFinite(level) ? Math.max(0, Math.min(255, level)) : 0;
}

function parseSinglePlayer(data, steamid, isSelf) {
  if (!data) return null;

  const state = data.state || {};
  const matchStats = data.match_stats || {};
  const weapons = data.weapons || {};
  const activityName = typeof data.activity === 'string'
    ? data.activity.trim().toLowerCase()
    : '';

  // Parse weapons
  const weaponInfo = parseWeapons(weapons);

  // Parse grenades
  const grenades = parseGrenades(weapons);

  // Determine armor type
  const armorType = getArmorType(state.armor, state.helmet);
  const flashDuration = readPlayerFlash(data);

  const player = {
    steamid: steamid || '',
    name: data.name || 'Unknown',
    observerSlot: data.observer_slot ?? 99,
    team: data.team || 'spectator',
    isAlive: state.health > 0,
    hp: state.health ?? 100,
    armor: state.armor ?? 0,
    armorType,
    hasDefuser: parseBooleanFlag(state.defusekit),
    // defusing is in allplayers_activity → data.activity.defusing
    isDefusing: parseBooleanFlag(state.defusing) || parseBooleanFlag(data.defusing) || activityName === 'defusing' || parseBooleanFlag(data.activity && data.activity.defusing),
    // planting is in allplayers_activity → data.activity.planting
    isPlanting: parseBooleanFlag(state.planting) || state.activity === 'planting' ||
      activityName === 'planting' || parseBooleanFlag(data.activity?.planting) ||
      parseBooleanFlag(data.planting),
    hasHelmet: parseBooleanFlag(state.helmet),
    isObserved: isSelf,
    activity: activityName || (isSelf ? 'playing' : ''),
    isFlashed: flashDuration > 0,
    flashDuration,
    isBurning: (state.burning ?? 0) > 0,
    isSmoked: (state.smoked ?? 0) > 0,
    money: state.money ?? 0,
    equipmentValue: state.equip_value ?? 0,
    roundKills: state.round_kills ?? 0,
    roundTotalDamage: state.round_totaldmg ?? 0,
    roundKillHeadshots: state.round_killhs ?? 0,

    // Match stats
    kills: matchStats.kills ?? 0,
    assists: matchStats.assists ?? 0,
    deaths: matchStats.deaths ?? 0,
    mvps: matchStats.mvps ?? 0,
    score: matchStats.score ?? 0,

    // Weapons
    weapons: weaponInfo,
    isReloading: weaponInfo.isReloading,
    hasC4: weaponInfo.slots.some(slot => isC4Weapon(slot.name)),
    grenades,

    // Position
    position: data.position ? parsePosition(data.position) : null,

    // View direction (forward vector "x,y,z")
    forward: data.forward ? parsePosition(data.forward) : null,
  };

  return player;
}

function isC4Weapon(name) {
  const normalized = String(name || '').toLowerCase();
  return normalized === 'weapon_c4' || normalized === 'c4';
}

function reconcileBombCarrier(result) {
  const players = result.players || [];
  const inventoryCarrier = players.find(player =>
    player && player.team === 'T' && player.isAlive && player.hasC4
  );
  if (!inventoryCarrier) return;

  const authoritativeStates = new Set(['dropped', 'planting', 'planted', 'defusing', 'defused', 'exploded']);
  if (result.bomb && authoritativeStates.has(result.bomb.state)) return;

  result.bomb = {
    ...(result.bomb || {}),
    state: inventoryCarrier.isPlanting ? 'planting' : 'carried',
    carrier: inventoryCarrier.steamid,
    position: result.bomb?.position || inventoryCarrier.position || null,
  };
}

/**
 * Parse the weapons object from GSI.
 * Returns structured info: { active, primary, secondary, knife, bySlot }
 *
 * GSI weapons format:
 * {
 *   "weapon_0": { name: "weapon_ak47", ammo_clip: 30, ammo_reserve: 90, state: "active"|"holstered", type: "Rifle" },
 *   "weapon_1": { name: "weapon_glock", ammo_clip: 20, ammo_reserve: 120, state: "holstered", type: "Pistol" },
 *   "weapon_2": { name: "weapon_knife", state: "holstered", type: "Knife" },
 *   ...
 * }
 */
function parseWeapons(weapons) {
  const result = {
    active: null,
    activeAmmo: { clip: 0, reserve: 0 },
    isReloading: false,
    primary: null,
    primaryAmmo: { clip: 0, reserve: 0 },
    secondary: null,
    secondaryAmmo: { clip: 0, reserve: 0 },
    knife: null,
    slots: [], // all weapons with slot info
  };

  const slotOrder = Object.keys(weapons).sort();

  for (const key of slotOrder) {
    const w = weapons[key];
    if (typeof w?.name !== 'string' || !w.name) continue;

    const weaponName = w.name;
    const weaponType = w.type || classifyWeapon(weaponName);
    const slotInfo = {
      name: weaponName,
      type: weaponType,
      state: w.state || 'holstered',
      ammoClip: w.ammo_clip ?? 0,
      ammoReserve: w.ammo_reserve ?? 0,
      paintkit: w.paintkit || '',
    };

    result.slots.push(slotInfo);

    // Classify into primary/secondary/knife
    if (weaponType === 'Knife' || weaponType === 'Melee' || isKnife(weaponName)) {
      result.knife = weaponName;
    } else if (weaponType === 'Pistol') {
      result.secondary = weaponName;
      result.secondaryAmmo = { clip: w.ammo_clip ?? 0, reserve: w.ammo_reserve ?? 0 };
    } else if (weaponType === 'Taser') {
      // Zeus is a fallback sidearm, never a primary weapon. A real pistol wins
      // regardless of the order in which GSI reports inventory slots.
      if (!result.secondary) {
        result.secondary = weaponName;
        result.secondaryAmmo = { clip: w.ammo_clip ?? 0, reserve: w.ammo_reserve ?? 0 };
      }
    } else if (isGrenade(weaponName)) {
      // Handled separately in parseGrenades
    } else {
      // Rifles, SMGs, Snipers, Shotguns and machine guns
      if (!result.primary && weaponType !== 'Grenade' && weaponType !== 'C4') {
        result.primary = weaponName;
        result.primaryAmmo = { clip: w.ammo_clip ?? 0, reserve: w.ammo_reserve ?? 0 };
      }
    }

    // CS2 temporarily reports the equipped weapon as "reloading".
    if (w.state === 'active' || w.state === 'reloading') {
      result.active = weaponName;
      result.activeAmmo = { clip: w.ammo_clip ?? 0, reserve: w.ammo_reserve ?? 0 };
      result.isReloading = w.state === 'reloading';
    }
  }

  return result;
}

/**
 * Parse grenades from the weapons object.
 * Returns an array of { type, count } for display.
 * Multiple flashbangs are grouped.
 */
function parseGrenades(weapons) {
  const grenadeInventory = {};
  const grenadeOrder = ['smokegrenade', 'flashbang', 'hegrenade', 'incgrenade', 'molotov', 'decoy', 'firebomb', 'tagrenade'];

  for (const key of Object.keys(weapons).sort()) {
    const w = weapons[key];
    if (typeof w?.name !== 'string' || !w.name) continue;

    const name = w.name.replace('weapon_', '');
    if (isGrenadeType(name)) {
      if (!grenadeInventory[name]) grenadeInventory[name] = { entries: 0, reported: 0 };
      grenadeInventory[name].entries += 1;
      const reported = Number(w.ammo_reserve ?? w.ammo_clip ?? w.count ?? 0);
      if (Number.isFinite(reported) && reported > grenadeInventory[name].reported) {
        grenadeInventory[name].reported = Math.floor(reported);
      }
    }
  }

  const grenadeCounts = {};
  for (const [name, inventory] of Object.entries(grenadeInventory)) {
    grenadeCounts[name] = Math.max(1, inventory.entries, inventory.reported);
  }

  // Return ordered array
  const result = [];
  for (const type of grenadeOrder) {
    if (grenadeCounts[type]) {
      result.push({ type, count: grenadeCounts[type] });
    }
  }
  // Catch any unknown grenades
  for (const [type, count] of Object.entries(grenadeCounts)) {
    if (!grenadeOrder.includes(type)) {
      result.push({ type, count });
    }
  }

  return result;
}

// ─── Helpers ───────────────────────────────────────────────

function isGrenade(weaponName) {
  return weaponName.includes('grenade') || weaponName.includes('molotov') ||
         weaponName.includes('incgrenade') || weaponName.includes('firebomb') ||
         weaponName.includes('decoy') || weaponName.includes('flashbang');
}

function isGrenadeType(name) {
  return ['smokegrenade', 'flashbang', 'hegrenade', 'incgrenade', 'molotov', 'decoy', 'firebomb', 'tagrenade'].includes(name);
}

function isKnife(weaponName) {
  return weaponName.includes('knife') || weaponName.includes('bayonet') ||
         weaponName === 'weapon_melee';
}

/**
 * Classify a weapon by name to determine its category.
 * Used when GSI doesn't provide a "type" field.
 */
function classifyWeapon(weaponName) {
  if (!weaponName) return 'Unknown';

  const name = weaponName.toLowerCase();

  if (isGrenade(name)) return 'Grenade';
  if (isKnife(name) || name === 'weapon_melee') return 'Knife';
  if (name.includes('c4') || name === 'weapon_planted_c4') return 'C4';
  if (name === 'weapon_taser') return 'Taser';
  if (name === 'weapon_healthshot') return 'Equipment';

  // Pistols
  const pistols = ['glock', 'hkp2000', 'p2000', 'usp', 'elite', 'p250', 'fiveseven', 'cz75a', 'deagle', 'revolver', 'tec9'];
  if (pistols.some(p => name.includes(p))) return 'Pistol';

  // SMGs
  const smgs = ['mac10', 'mp9', 'mp7', 'mp5sd', 'ump45', 'p90', 'bizon'];
  if (smgs.some(s => name.includes(s))) return 'SMG';

  // Rifles
  const rifles = ['ak47', 'm4a1', 'm4a4', 'aug', 'sg556', 'galilar', 'famas'];
  if (rifles.some(r => name.includes(r))) return 'Rifle';

  // Snipers
  const snipers = ['awp', 'ssg08', 'scar20', 'g3sg1'];
  if (snipers.some(s => name.includes(s))) return 'Sniper';

  // Shotguns
  const shotguns = ['nova', 'xm1014', 'mag7', 'sawedoff'];
  if (shotguns.some(s => name.includes(s))) return 'Shotgun';

  // Machine Guns
  const mgs = ['m249', 'negev'];
  if (mgs.some(m => name.includes(m))) return 'MachineGun';

  return 'Unknown';
}

/**
 * Determine armor type from armor value and helmet status.
 */
function getArmorType(armor, hasHelmet) {
  if (!armor || armor <= 0) return 'none';
  // Helmet is binary in CS2 — never degrades. Even damaged kevlar (50) + helmet = "helmet"
  if (hasHelmet) return 'helmet';
  return 'kevlar';
}

/**
 * Parse a position string "x,y,z" into an object.
 */
function parsePosition(posStr) {
  if (!posStr) return null;
  const parts = String(posStr).split(',').map(Number);
  if (parts.length < 2 || parts.some(part => !Number.isFinite(part))) return null;
  return { x: parts[0], y: parts[1], z: parts[2] || 0 };
}

/**
 * Parse raw GSI grenade entities into categorized arrays.
 * Mirrors Boltobserv gsi.js grenade processing logic.
 *
 * GSI grenade fields:
 *   type       — "smoke", "inferno", "flashbang", "frag", etc.
 *   owner      — steamid of thrower
 *   position   — "x, y, z"
 *   velocity   — "x, y, z"
 *   lifetime   — elapsed time since the throw
 *   effecttime — for smokes, duration of smoke effect
 *   flames     — for infernos, object of flame positions
 */
function parseGrenadeEntities(grenades, allplayers) {
  const result = {
    smokes: [],
    infernos: [],
    flashbangs: [],
    projectiles: [],
  };

  for (const [nadeID, nade] of Object.entries(grenades || {})) {
    if (!nade || typeof nade !== 'object') continue;

    const type = String(nade.type || '').toLowerCase();
    const position = parsePosition(nade.position);
    const velocity = parsePosition(nade.velocity);
    const owner = allplayers[nade.owner];
    const team = owner?.team || '';

    if (type === 'smoke' && Number.parseFloat(nade.effecttime) > 0) {
      if (!position) continue;
      result.smokes.push({
        id: nadeID,
        time: Number.parseFloat(nade.effecttime),
        team,
        position,
      });
      continue;
    }

    const isMoving = velocity && Math.hypot(velocity.x, velocity.y, velocity.z) > 0.01;
    const flash = type === 'flashbang';
    const frag = type === 'frag' || type === 'hegrenade';
    // A fuse threshold alone can be crossed while the grenade is still
    // moving. Preserve its final position until it stops or leaves the feed.
    if ((flash || frag) && !isMoving && Number.parseFloat(nade.lifetime) >= (flash ? 1.4 : 1.5)) {
      if (position) {
        const effects = flash ? result.flashbangs : (result.explosions ??= []);
        effects.push({ id: nadeID, team, position });
      }
      continue;
    }

    if (type === 'inferno') {
      if (nade.flames && typeof nade.flames === 'object') {
        const flamesPosition = Object.values(nade.flames)
          .map(parsePosition)
          .filter(Boolean);
        if (flamesPosition.length > 0) {
          result.infernos.push({
            id: nadeID,
            team,
            flamesNum: flamesPosition.length,
            flamesPosition,
          });
        }
      }
      continue;
    }

    if (position && (isMoving || flash || frag)) {
      // CS2 uses the same generic firebomb entity for both incendiaries.
      // Preserve its owner for matching to the last inventory before release.
      const fire = /^(?:weapon_)?firebomb(?:_projectile)?$/.test(type);
      result.projectiles.push({
        id: type + nadeID,
        entityId: nadeID,
        ...(fire && nade.owner != null ? {thrower:String(nade.owner)} : {}),
        type,
        team,
        position,
      });
    }
  }

  return result;
}

module.exports = { parseGSI };
