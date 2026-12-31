/**
 * config.js — Configuration Loader for Mew HUD
 *
 * Loads config.json and provides merged defaults.
 * The config is sent to connected HUD clients on first connect.
 */

const { dataPath, readJson, writeJsonAtomic } = require('./runtime-paths');

// Sensible defaults in case config.json is missing or malformed
const DEFAULTS = {
  server: {
    port: 3000,
    updateRateMs: 100,
    staticDir: './hud',
  },
  hud: {
    safeZoneX: 0,
    safeZoneY: 0,
    showAvatars: true,
    showADR: true,
    showWeaponIcons: true,
    showGrenadeIcons: true,
    showCash: true,
    showEquipmentValue: false,
    cardScale: 1.0,
    overlayScale: 1.0,
    componentScale: {
      sideCards: 1.0,
      centerCard: 1.0,
      scoreboard: 1.0,
      tips: 1.0,
    },
    overlayOpacity: 1.0,
    radarScale: 1.0,
    radarPlayerMode: 'number',
    hudColorMode: 'dark',
    teamColorTheme: false,
    customTeamColorTheme: false,
    customCtThemeColor: '#7c8df5',
    customTThemeColor: '#e36c81',
    teamPaletteStyle: 'mew',
    fixedTeamPositions: false,
    manualTeamNameSwap: false,
    fixedTeamPositionsMirrored: false,
    autoCollapseTeamNames: true,
    radarSpawnZoom: true,
    autoCollapseMapBar: true,
    componentLayout: {
      radar: { x: 0, y: 0, scale: 1 },
      scoreboard: { x: 0, y: 0, scale: 1 },
      leftPlayers: { x: 0, y: 0, scale: 1 },
      rightPlayers: { x: 0, y: 0, scale: 1 },
      centerCard: { x: 0, y: 0, scale: 1 },
      obsCenterCard: { x: 0, y: 0, scale: 1 },
      killFeed: { x: 0, y: 0, scale: 1 },
      tips: { x: 0, y: 0, scale: 1 },
      music: { x: 0, y: 0, scale: 1 },
    },
    cameraConnectionMode: false,
    simpleCenterCardMode: false,
    dataMode: 'gsi',
    tColorScheme: 'orange',
    hudStyle: 'md3',         // 'md3' = 10card-md3.html, 'classic' = 10card.html
    sideCardLayout: 'horizontal', // 'vertical' uses the Group 3 player cards
    sideCardGlass: 'off',
    sideCardTexture: 100,
    language: 'en',
    teamNames: { CT: 'Counter-Terrorists', T: 'Terrorists' },
  },
  // Deprecated: teams are now managed via teams.json + match.json.
  // Kept for backward-compatible getClientConfig() schema only.
  teams: {
    left:  { name: 'CT', shortName: 'CT', logo: '', color: '#5D79AE', colorSecondary: '#3946FF' },
    right: { name: 'T',  shortName: 'T',  logo: '', color: '#D3AE3B', colorSecondary: '#DD3535' },
  },
  appearance: {
    dashboardBackground: '',
    backgroundOpacity: 0.38,
    backgroundBlur: 0,
    liquidGlass: false,
    glassStrength: 55,
    dashboardTheme: 'md3-monet',
    dynamicColor: true,
    colorMode: 'dark',
    colorEngine: 'cmf-2026',
  },
  playground: {
    soloHudEnabled: false,
    live2dOnlyEnabled: false,
    killSoundOnlyEnabled: false,
    observerKillSoundEnabled: false,
    killSoundTheme: 'imperium',
    killSoundVolume: 0.52,
    weaponKillSounds: {},
    live2d: {
      enabled: true,
      modelId: 'dream-festival-4-ur',
      scale: 1,
      mappings: {},
    },
  },
  hlae: {
    deathNoticeColors: {
      enabled: false,
      ct: '#7c8df5',
      t: '#e36c81',
    },
    visualColors: {
      xray: { ct: '#7c8df5', t: '#e36c81' },
      trails: { ct: '#7c8df5', t: '#e36c81' },
      smokes: { ct: '#7c8df5', t: '#e36c81' },
      teamid: { ct: '#7c8df5', t: '#e36c81' },
    },
  },
  application: {
    language: 'zh-CN',
    shortcutEnabled: true,
    hudToggleShortcut: 'Control+Shift+H',
    statsBoardShortcutEnabled: true,
    statsBoardShortcut: 'CommandOrControl+Shift+D',
    teamSwapShortcutEnabled: true,
    teamSwapShortcut: 'CommandOrControl+Shift+S',
    tipsQuickSendShortcutEnabled: true,
    tipsQuickSendShortcut: 'CommandOrControl+Shift+T',
    mapBarShortcutEnabled: true,
    mapBarShortcut: 'CommandOrControl+Shift+M',
    live2dInteractionLockShortcutEnabled: true,
    live2dInteractionLockShortcut: 'CommandOrControl+Shift+L',
    closeAction: 'tray',
    launchHudOnStartup: false,
  },
  obs: {
    wsHost: '127.0.0.1',
    port: 4455,
    password: '',
    sceneName: '',
  },
  features: {
    bombTimer: true, roundTimer: true, scoreboard: true,
    playerCards: true, centerCard: true, radar: true, killFeed: false,
    roundVictimAvatars: false,
    roundWinAlerts: true, overtimeAlerts: true,
  },
};

/**
 * Deep merge two objects. `source` values override `target`.
 */
function deepMerge(target, source) {
  const out = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      out[key] = deepMerge(target[key] || {}, source[key]);
    } else {
      out[key] = source[key];
    }
  }
  return out;
}

let cachedConfig = null;
let lastGoodConfig = null;

/**
 * Load and return the merged configuration.
 * Result is cached; call reloadConfig() to force re-read.
 */
function loadConfig() {
  if (cachedConfig) return cachedConfig;

  let fileConfig = {};
  try {
    const configPath = dataPath('config.json');
    fileConfig = readJson(configPath, {});
    for (const [key, section] of Object.entries(DEFAULTS)) {
      if (section && typeof section === 'object' && !Array.isArray(section)
          && (!fileConfig[key] || typeof fileConfig[key] !== 'object' || Array.isArray(fileConfig[key]))) {
        delete fileConfig[key];
      }
    }
  } catch (err) {
    console.warn('[Config] Failed to read config.json:', err.message);
    if (lastGoodConfig) return cachedConfig = lastGoodConfig;
  }

  cachedConfig = deepMerge(structuredClone(DEFAULTS), fileConfig);
  // Migrate the old shortcut flag once. The old flag represented a fixed-side
  // swap; the new flag only swaps the displayed team-name mapping.
  if (fileConfig.hud && !Object.prototype.hasOwnProperty.call(fileConfig.hud, 'manualTeamNameSwap')) {
    cachedConfig.hud.manualTeamNameSwap = fileConfig.hud.fixedTeamPositionsMirrored === true;
  }
  lastGoodConfig = cachedConfig;
  return cachedConfig;
}

/** Force reload from disk (useful for live config updates). */
function reloadConfig() {
  cachedConfig = null;
  return loadConfig();
}

/**
 * Return a client-safe subset of the config (no server secrets, etc.).
 */
function getClientConfig() {
  const cfg = loadConfig();
  return {
    hud: cfg.hud,
    teams: cfg.teams,
    features: cfg.features,
    playground: cfg.playground,
    hlae: cfg.hlae,
    obs: {
      wsHost: cfg.obs?.wsHost || '127.0.0.1',
      port: cfg.obs?.port || 4455,
      sceneName: cfg.obs?.sceneName || '',
    },
  };
}

// Merge only the edited section into the latest disk version. Do not write
// defaults over unreadable settings or publish a change before it commits.
function updateSection(key, patch) {
  const file = dataPath('config.json');
  const current = readJson(file, {});
  const section = current[key];
  if (section != null && (typeof section !== 'object' || Array.isArray(section))) {
    throw new TypeError('Invalid config section: ' + key);
  }
  current[key] = { ...section, ...patch };
  writeJsonAtomic(file, current);
  return reloadConfig()[key];
}

module.exports = { updateSection, loadConfig, reloadConfig, getClientConfig };
