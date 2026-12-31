/**
 * weapon-mapper.js — Maps CS2 GSI weapon names to equipment icon filenames
 *
 * GSI reports weapons as "weapon_ak47", "weapon_m4a1_silencer", etc.
 * This module strips the "weapon_" prefix and maps to the correct SVG file.
 *
 * Edge cases handled:
 *   - CT incendiary (incgrenade) vs T molotov → different icons
 *   - M4A1-S with/without suppressor
 *   - USP-S with/without suppressor
 *   - All knife variants
 *   - Equipment items (defuser, armor, helmet, C4)
 */

const path = require('path');

/** Base path for equipment icons relative to the HUD root */
const ICON_BASE = 'assets/icons/icons/equipment';

/**
 * Primary weapon name → icon filename mapping.
 * Most follow the pattern: strip "weapon_" prefix → lowercase.svg
 * Entries here are the EXCEPTIONS to that rule.
 */
const WEAPON_MAP = {
  // --- Pistols ---
  weapon_glock: 'glock.svg',
  weapon_hkp2000: 'hkp2000.svg',
  weapon_p2000: 'p2000.svg',           // alias
  weapon_usp_silencer: 'usp_silencer.svg',
  weapon_usp_silencer_off: 'usp_silencer_off.svg',
  weapon_elite: 'elite.svg',           // Dual Berettas
  weapon_p250: 'p250.svg',
  weapon_fiveseven: 'fiveseven.svg',
  weapon_cz75a: 'cz75a.svg',
  weapon_deagle: 'deagle.svg',
  weapon_revolver: 'revolver.svg',
  weapon_tec9: 'tec9.svg',

  // --- SMGs ---
  weapon_mac10: 'mac10.svg',
  weapon_mp9: 'mp9.svg',
  weapon_mp7: 'mp7.svg',
  weapon_mp5sd: 'mp5sd.svg',
  weapon_ump45: 'ump45.svg',
  weapon_p90: 'p90.svg',
  weapon_bizon: 'bizon.svg',

  // --- Rifles ---
  weapon_ak47: 'ak47.svg',
  weapon_m4a1: 'm4a1.svg',
  weapon_m4a1_silencer: 'm4a1_silencer.svg',
  weapon_m4a1_silencer_off: 'm4a1_silencer_off.svg',
  weapon_aug: 'aug.svg',
  weapon_sg556: 'sg556.svg',
  weapon_galilar: 'galilar.svg',
  weapon_famas: 'famas.svg',

  // --- Snipers ---
  weapon_awp: 'awp.svg',
  weapon_ssg08: 'ssg08.svg',           // Scout
  weapon_scar20: 'scar20.svg',
  weapon_g3sg1: 'g3sg1.svg',

  // --- Heavy ---
  weapon_nova: 'nova.svg',
  weapon_xm1014: 'xm1014.svg',
  weapon_mag7: 'mag7.svg',
  weapon_sawedoff: 'sawedoff.svg',
  weapon_m249: 'm249.svg',
  weapon_negev: 'negev.svg',

  // --- Grenades ---
  weapon_flashbang: 'flashbang.svg',
  weapon_hegrenade: 'hegrenade.svg',
  weapon_smokegrenade: 'smokegrenade.svg',
  weapon_decoy: 'decoy.svg',
  weapon_incgrenade: 'incgrenade.svg',  // CT fire
  weapon_molotov: 'molotov.svg',         // T fire
  weapon_firebomb: 'firebomb.svg',       // alias

  // --- Equipment ---
  weapon_taser: 'taser.svg',            // Zeus x27
  weapon_healthshot: 'healthshot.svg',

  // --- Knives (base) ---
  weapon_knife: 'knife.svg',
  weapon_knife_t: 'knife_t.svg',
  weapon_knifegg: 'knifegg.svg',
  weapon_bayonet: 'bayonet.svg',

  // --- Grenade package indicators ---
  weapon_tagrenade: 'grenadepack.svg',
  weapon_bumpmine: 'grenadepack2.svg',
};

/**
 * Additional knife variant mappings.
 * GSI may report specific knife types as "weapon_knife_<type>"
 * or as the full knife name depending on the game version.
 */
const KNIFE_VARIANTS = {
  knife_bayonet: 'bayonet.svg',
  knife_flip: 'knife_flip.svg',
  knife_gut: 'knife_gut.svg',
  knife_karambit: 'knife_karambit.svg',
  knife_m9_bayonet: 'knife_m9_bayonet.svg',
  knife_tactical: 'knife_tactical.svg',
  knife_butterfly: 'knife_butterfly.svg',
  knife_falchion: 'knife_falchion.svg',
  knife_shadow_daggers: 'knife_push.svg',
  knife_bowie: 'knife_bowie.svg',
  knife_cord: 'knife_cord.svg',
  knife_canis: 'knife_canis.svg',
  knife_css: 'knife_css.svg',
  knife_outdoor: 'knife_outdoor.svg',
  knife_skeleton: 'knife_skeleton.svg',
  knife_stiletto: 'knife_stiletto.svg',
  knife_survival_bowie: 'knife_survival_bowie.svg',
  knife_ursus: 'knife_ursus.svg',
  knife_widowmaker: 'knife_widowmaker.svg',
  knife_gypsy_jackknife: 'knife_gypsy_jackknife.svg',
  knife_kukri: 'knife_kukri.svg',
  knife_twinblade: 'knife_twinblade.svg',
  weapon_knife_bowie: 'knife_bowie.svg',
  weapon_knife_butterfly: 'knife_butterfly.svg',
  weapon_knife_canis: 'knife_canis.svg',
  weapon_knife_cord: 'knife_cord.svg',
  weapon_knife_css: 'knife_css.svg',
  weapon_knife_falchion: 'knife_falchion.svg',
  weapon_knife_flip: 'knife_flip.svg',
  weapon_knife_gut: 'knife_gut.svg',
  weapon_knife_gypsy_jackknife: 'knife_gypsy_jackknife.svg',
  weapon_knife_karambit: 'knife_karambit.svg',
  weapon_knife_kukri: 'knife_kukri.svg',
  weapon_knife_m9_bayonet: 'knife_m9_bayonet.svg',
  weapon_knife_outdoor: 'knife_outdoor.svg',
  weapon_knife_push: 'knife_push.svg',
  weapon_knife_skeleton: 'knife_skeleton.svg',
  weapon_knife_stiletto: 'knife_stiletto.svg',
  weapon_knife_survival_bowie: 'knife_survival_bowie.svg',
  weapon_knife_tactical: 'knife_tactical.svg',
  weapon_knife_twinblade: 'knife_twinblade.svg',
  weapon_knife_ursus: 'knife_ursus.svg',
  weapon_knife_widowmaker: 'knife_widowmaker.svg',
};

/**
 * Special equipment items that are NOT weapons but appear in the equipment slot.
 */
const EQUIPMENT_MAP = {
  item_defuser: 'defuser.svg',
  item_kevlar: 'kevlar.svg',
  item_assaultsuit: 'assaultsuit.svg',
  item_heavyarmor: 'heavy_armor.svg',
  item_helmet: 'helmet.svg',
  kevlar: 'kevlar.svg',
  kevlar_helmet: 'armor_helmet.svg',
  defuser: 'defuser.svg',
  c4: 'c4.svg',
  bomb: 'c4.svg',
  taser: 'taser.svg',
};

/**
 * Get the icon filename for a given GSI weapon name.
 * @param {string} weaponName - e.g. "weapon_ak47", "weapon_flashbang"
 * @returns {string} Icon filename, e.g. "ak47.svg"
 */
function getWeaponIcon(weaponName) {
  if (!weaponName || typeof weaponName !== 'string') {
    return null;
  }

  const key = weaponName.toLowerCase();

  // 1. Check exact match in weapon map
  if (WEAPON_MAP[key]) return WEAPON_MAP[key];

  // 2. Check knife variants
  if (KNIFE_VARIANTS[key]) return KNIFE_VARIANTS[key];

  // 3. Check equipment map
  if (EQUIPMENT_MAP[key]) return EQUIPMENT_MAP[key];

  // 4. Auto-derive: strip "weapon_" prefix and try
  if (key.startsWith('weapon_')) {
    const stripped = key.slice(7); // remove "weapon_"
    return `${stripped}.svg`;
  }

  // 5. Try as-is with .svg extension
  return `${key}.svg`;
}

/**
 * Get the full relative path for a weapon icon (from HUD root).
 * @param {string} weaponName - GSI weapon name
 * @returns {string} Relative path, e.g. "assets/icons/icons/equipment/ak47.svg"
 */
function getWeaponIconPath(weaponName) {
  const filename = getWeaponIcon(weaponName);
  if (!filename) return null;
  return `${ICON_BASE}/${filename}`;
}

/**
 * Get the icon filename for a grenade type.
 * @param {string} grenadeType - "flashbang", "smokegrenade", "hegrenade", "incendiary", "molotov", "decoy"
 * @returns {string}
 */
function getGrenadeIcon(grenadeType) {
  const map = {
    flashbang: 'flashbang.svg',
    smokegrenade: 'smokegrenade.svg',
    hegrenade: 'hegrenade.svg',
    incendiary: 'incgrenade.svg',
    incgrenade: 'incgrenade.svg',
    molotov: 'molotov.svg',
    decoy: 'decoy.svg',
    firebomb: 'firebomb.svg',
    tagrenade: 'grenadepack.svg',
  };
  return map[grenadeType] || null;
}

/**
 * Get the full relative path for a grenade icon.
 */
function getGrenadeIconPath(grenadeType) {
  const filename = getGrenadeIcon(grenadeType);
  if (!filename) return null;
  return `${ICON_BASE}/${filename}`;
}

/**
 * Validate that an icon file actually exists on disk.
 * @param {string} filename - Icon filename
 * @param {string} equipmentDir - Absolute path to equipment icons directory
 * @returns {boolean}
 */
function iconExists(filename, equipmentDir) {
  if (!filename || !equipmentDir) return false;
  const fs = require('fs');
  const fullPath = path.join(equipmentDir, filename);
  return fs.existsSync(fullPath);
}

module.exports = {
  WEAPON_MAP,
  KNIFE_VARIANTS,
  EQUIPMENT_MAP,
  ICON_BASE,
  getWeaponIcon,
  getWeaponIconPath,
  getGrenadeIcon,
  getGrenadeIconPath,
  iconExists,
};
