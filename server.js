/**
 * server.js — Mew HUD Main Server Entry Point
 *
 * Architecture:
 *   Express HTTP Server (port from config)
 *   ├── Static file serving (hud/ directory)
 *   ├── GSI POST endpoint (/gsi) — receives CS2 game state
 *   ├── Status endpoint (/api/status) — health check
 *   └── SPA fallback — serves 10card.html for /
 *
 *   WebSocket Server (/ws) — same HTTP server
 *   └── Broadcasts parsed MatchState to HUD clients
 *
 * Data flow:
 *   CS2 GSI POST → parseGSI() → stateManager.update() → wsBroadcaster.broadcastState()
 *
 * Usage:
 *   npm start          → node server.js
 *   npm run dev        → nodemon server.js
 */

const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { parseGSI } = require('./gsi-parser');
const StateManager = require('./state-manager');
const WSBroadcaster = require('./websocket');
const OBSController = require('./obs-controller');
const { AIAnalysisCollector, setupTips } = require('./ai-analysis');
const { loadConfig, reloadConfig, getClientConfig, updateSection } = require('./config');
const { dataPath, resourcePath, ensureDataLayout, readJson, writeJsonAtomic } = require('./runtime-paths');

// ─── Load Configuration ────────────────────────────────────

ensureDataLayout();
const config = loadConfig();
const requestedPort = process.env.PORT || config.server.port || 3000;
const HUD_DIR = path.resolve(resourcePath(config.server.staticDir || './hud'));
const UPDATE_RATE_MS = config.server.updateRateMs || 100;

// Layout defaults for portraits created after the z4KR calibration pass.
// Existing records keep their saved coordinates; these values only seed new records.
const NEW_PLAYER_LAYOUT_DEFAULTS = {
  sideOffX: -50,
  sideOffY: 45,
  sideIW: 182,
  sideIH: 250,
  verticalOffX: 78,
  verticalOffY: -3,
  verticalIW: 157,
  verticalIH: 212,
};

// ─── Initialize Core Modules ───────────────────────────────

const stateManager = new StateManager();
const app = express();
const server = http.createServer(app);

// WebSocket broadcaster (shares HTTP server)
const wsBroadcaster = new WSBroadcaster(server, config, () => stateManager.getClientState());
const obsController = new OBSController();
const aiAnalysisCollector = new AIAnalysisCollector();
let lastObsSelectionKey = '';

process.on('message', (message) => {
  if (message?.type === 'music-card') {
    wsBroadcaster.broadcastEvent('musicCard', message.data);
  } else if (message && message.type === 'toggle-stats-board') {
    wsBroadcaster.broadcastEvent('statsBoardToggle');
  } else if (message?.type === 'mew-panel' && [6,7,8,9].includes(message.id)) {
    wsBroadcaster.broadcastEvent('mewPanel', { id:message.id });
  } else if (message && message.type === 'toggle-map-bar') {
    wsBroadcaster.broadcastEvent('mapBarToggle');
  } else if (message && message.type === 'config-updated') {
    const nextConfig = reloadConfig();
    wsBroadcaster.broadcastConfigUpdate(getClientConfig());
    updateOBSController(stateManager.getClientState(), nextConfig, true);
  }
});

// Forward state-manager events to WebSocket clients
stateManager.on('roundWin', (data) => {
  wsBroadcaster.broadcastEvent('roundWin', data);
  console.log('[Event] Round Win:', data.winner, data.reason);
});
stateManager.on('bombStateChange', (data) => {
  wsBroadcaster.broadcastEvent('bombStateChange', data);
  console.log('[Event] Bomb:', data.from, '→', data.to);
});

// ═══ Track 2: Defuse events (independent from bomb) ═══
stateManager.on('defuseStart', (data) => {
  wsBroadcaster.broadcastEvent('defuseStart', data);
  console.log('[Event] Defuse Start:', data.playerName, `(${data.duration}s)`);
});
stateManager.on('defuseCancel', (data) => {
  wsBroadcaster.broadcastEvent('defuseCancel', data);
  console.log('[Event] Defuse Cancel:', data.playerName);
});

// ─── Express Middleware ─────────────────────────────────────

app.use(cors());
app.use(express.json({ limit: '5mb' })); // GSI payloads can be large

// The ESL side-card shell uses the bundled card in releases and the repository
// source during development. An explicit override remains available for local
// experiments without making an unrelated legacy checkout the default.
const bundledEslCardSource = resourcePath('esl-card');
const workingEslCardSource = process.env.MEW_ESL_CARD_SOURCE || path.join(__dirname, 'packaging', 'esl-card');
const eslCardSource = require('fs').existsSync(bundledEslCardSource)
  ? bundledEslCardSource
  : workingEslCardSource;
if (require('fs').existsSync(eslCardSource)) {
  app.use('/esl-card', express.static(eslCardSource));
}

// ─── Static File Serving ────────────────────────────────────

app.use(express.static(HUD_DIR, {
  setHeaders(res, filePath) {
    // Set proper MIME types for SVG and fonts
    if (filePath.endsWith('.svg')) {
      res.setHeader('Content-Type', 'image/svg+xml');
    } else if (filePath.endsWith('.ttf')) {
      res.setHeader('Content-Type', 'font/ttf');
    } else if (filePath.endsWith('.woff2')) {
      res.setHeader('Content-Type', 'font/woff2');
    }
  },
}));

// ─── API Routes ─────────────────────────────────────────────

/** Health check / status endpoint */
const recentGsi = [];
app.get('/api/status', (req, res) => {
  const PORT = server.address().port;
  const state = stateManager.getClientState();
  res.json({
    server: 'Mew HUD',
    version: require('./package.json').version,
    uptime: Math.round(process.uptime()),
    connectedClients: wsBroadcaster.getClientCount(),
    gsiHz: recentGsi.filter(t=>t>Date.now()-5000).length/5,
    gsiAgeMs: state._updateCount ? Math.max(0,Date.now()-state._timestamp) : null,
    obsCamera: !obsController.enabled ? 'off' : obsController.ready ? 'ready' : 'waiting',
    updateCount: state._updateCount || 0,
    match: {
      map: state.map?.name || 'N/A',
      phase: state.map?.phase || state.phase?.phase || 'N/A',
      score: state.teams
        ? `${state.teams.CT?.score ?? 0} - ${state.teams.T?.score ?? 0}`
        : '0 - 0',
      players: state.players?.length || 0,
    },
    endpoints: {
      gsi: `POST http://localhost:${PORT}/gsi`,
      ws: `ws://localhost:${PORT}/ws`,
      hud: `http://localhost:${PORT}/10card-md3.html`,
    },
  });
});


/** GET /api/avatars — list all available avatar images */
app.get('/api/avatars', (req, res) => {
  const avatarDir = resourcePath('马娘定妆照');
  try {
    const files = require('fs').readdirSync(avatarDir)
      .filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f));
    res.json({ count: files.length, files });
  } catch (e) {
    res.json({ count: 0, files: [], error: e.message });
  }
});

/** Serve avatar images from 马娘定妆照/ at /avatars/ path */
app.use('/avatars', express.static(resourcePath('马娘定妆照')));

/** Serve CS2 HUD icons at /hud-icons/ path (includes teamcounter subdir) */
app.use('/hud-icons', express.static(resourcePath('counter-strike-icons-main', 'cs2', 'panorama', 'images', 'hud')));

// ─── Player Database ──────────────────────────────────────────

const PLAYERS_FILE = dataPath('players.json');
const PLAYERS_PHOTO_DIR = dataPath('player-photos');

// Ensure directories exist
try { if (!require('fs').existsSync(PLAYERS_PHOTO_DIR)) require('fs').mkdirSync(PLAYERS_PHOTO_DIR, { recursive: true }); } catch (e) {}
try { if (!require('fs').existsSync(PLAYERS_FILE)) require('fs').writeFileSync(PLAYERS_FILE, '[]'); } catch (e) {}

function readPlayers() {
  return readJson(PLAYERS_FILE, []);
}
function writePlayers(data) {
  writeJsonAtomic(PLAYERS_FILE, data);
}
function updateOBSController(state, configOverride, force = false) {
  const currentConfig = configOverride || loadConfig();
  const configured = currentConfig.hud?.cameraConnectionMode === true && Boolean(String(currentConfig.obs?.sceneName || '').trim());
  if (!configured) {
    if (lastObsSelectionKey !== 'disabled') {
      lastObsSelectionKey = 'disabled';
      obsController.update(state, [], currentConfig);
    }
    return;
  }
  const observed = Array.isArray(state?.players) ? state.players.find(player => player?.isObserved === true) : null;
  const selectionKey = JSON.stringify([
    String(observed?.steamid || ''),
    String(currentConfig.obs?.wsHost || ''),
    Number(currentConfig.obs?.port) || 4455,
    String(currentConfig.obs?.sceneName || ''),
  ]);
  if (!force && selectionKey === lastObsSelectionKey) return;
  lastObsSelectionKey = selectionKey;
  setImmediate(() => {
    try { obsController.update(state, readPlayers(), currentConfig); }
    catch (error) { console.warn('[OBS] Camera update skipped:', error.message); }
  });
}

// Match overrides are memory-only. Never feed them back into archive writes.
const sessionPlayers = new Map();
const sessionPhotos = new Map();
let sessionRevision = 0;
function clearSessionPlayer(steam) {
  const entry = sessionPlayers.get(steam);
  if (entry?.image) sessionPhotos.delete(entry.image);
  sessionPlayers.delete(steam);
}
function sessionRecords(players) {
  return Array.from(sessionPlayers, ([steamId, entry]) => {
    const base = players.find(p => p.id === entry.baseId) || players.find(p => canonicalSteamId(p.steamId) === steamId);
    return { ...NEW_PLAYER_LAYOUT_DEFAULTS, ...base, ...entry.patch, steamId,
      displayName: entry.patch.displayName || base?.displayName || entry.name || steamId,
      sessionKind: entry.image || entry.patch.displayName ? 'custom' : entry.prepared ? 'prepared' : 'layout',
      id: 'session-' + steamId, sessionBaseId:entry.baseId || '', demoName: '', teamId: entry.teamId || base?.teamId || '' };
  });
}
wsBroadcaster.withSessionPlayers = players => {
  if (!sessionPlayers.size) return players;
  const records = sessionRecords(players).filter(p=>!p.steamId.startsWith('slot-'));
  return players.filter(p=>!sessionPlayers.has(canonicalSteamId(p.steamId))).concat(records);
};
app.get('/api/session-players', (req,res)=>{
  if (req.query.matchId !== undefined && (readActiveMatch().id || '') !== req.query.matchId)
    return res.status(409).json({error:'赛事已切换'});
  res.json(sessionRecords(readPlayers()));
});
app.put('/api/session-players/:steam', (req,res)=>{
  const steam = req.params.steam;
  const { patch={}, image, matchId, baseId, name, teamId } = req.body;
  if (!/^(?:\d{17}|slot-(?:CT|T)-[0-9]+)$/.test(steam) || !patch || typeof patch!=='object')
    return res.status(400).json({error:'无效席位'});
  if ((readActiveMatch().id || '') !== matchId) return res.status(409).json({error:'赛事已切换'});
  const m = image && /^data:image\/(webp|png|jpeg);base64,([a-zA-Z0-9+/=]+)$/.exec(image);
  if(image && !m)return res.status(400).json({error:'图片格式错误'});
  const old = sessionPlayers.get(steam);
  if (!old && sessionPlayers.size>=40) return res.status(409).json({error:'临时档案已满'});
  const entry = old || { patch:{}, baseId, teamId, name:String(name||'').slice(0,80) };
  if(req.body.rebind && typeof baseId==='string'){
    if(!readPlayers().some(p=>p.id===baseId))return res.status(409).json({error:'档案不存在'});
    clearSessionPlayer(steam);
    entry.patch={};
    entry.baseId=baseId;
    entry.prepared=true;
    delete entry.image;
  }
  if(image){
    if(entry.image)sessionPhotos.delete(entry.image);
    entry.image = 'session-'+require('crypto').randomUUID()+'.'+m[1];
    sessionPhotos.set(entry.image,{type:'image/'+m[1],bytes:Buffer.from(m[2],'base64')});
    entry.patch.photo = entry.patch.photoCenter = entry.image;
  }
  for(const [key,value] of Object.entries(patch)){
    if(key==='displayName' && typeof value==='string') entry.patch.displayName=value.trim().slice(0,80);
    if(/^(wave|vertical)Avatar$/.test(key) && typeof value==='boolean') entry.patch[key]=value;
    if(/^(side|vertical|radar|wave|waveFace|verticalFace|radarFace)(OffX|OffY|IW|IH)$/.test(key) && Number.isFinite(value))entry.patch[key]=value;
  }
  sessionPlayers.set(steam,entry);
  sessionRevision++;
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(sessionRecords(readPlayers()));
});
app.delete('/api/session-players/:steam',(req,res)=>{
  if ((readActiveMatch().id || '') !== req.body?.matchId) return res.status(409).json({error:'赛事已切换'});
  clearSessionPlayer(req.params.steam);
  sessionRevision++;
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(sessionRecords(readPlayers()));
});
// A pre-game slot follows its first occupant, including through a side switch.
function bindPreparedSlots(players) {
  if(!Array.from(sessionPlayers.keys()).some(key=>key.startsWith('slot-')))return;
  let bound=false;
  for(const side of ['CT','T']){
    const roster=(players||[]).filter(p=>p.team===side && /^\d{17}$/.test(p.steamid))
      .sort((a,b)=>a.observerSlot-b.observerSlot);
    for(const [i,p] of roster.entries()){
      const n=Number(p.observerSlot);
      const index=n>=0 && n<10 ? n%5 : i;
      const key='slot-'+side+'-'+index;
      if(!sessionPlayers.has(key) || sessionPlayers.has(p.steamid))continue;
      sessionPlayers.set(p.steamid,sessionPlayers.get(key));
      sessionPlayers.delete(key);
      bound=true;
    }
  }
  if(bound){sessionRevision++;wsBroadcaster.broadcastPlayersUpdated()}
}
app.get('/hud-fonts/:id',(req,res)=>{
  const id=req.params.id;
  if(!/^[a-f0-9]{64}\.(ttf|otf|woff2?)$/.test(id))return res.sendStatus(404);
  res.sendFile(dataPath('hud-fonts',id), {immutable:true,maxAge:'1y'});
});
app.get('/player-photos/:file',(req,res,next)=>{
  const image=sessionPhotos.get(req.params.file);
  if(!image)return next();
  res.set('Cache-Control','no-store').type(image.type).send(image.bytes);
});

/** Uploads overwrite stable player filenames, so portraits must not be cached. */
app.use('/player-photos', express.static(PLAYERS_PHOTO_DIR, {
  setHeaders(res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
  },
}));

// ─── Team Logos ─────────────────────────────────────────────────
const TEAM_LOGOS_DIR = dataPath('team-logos');
try { if (!require('fs').existsSync(TEAM_LOGOS_DIR)) require('fs').mkdirSync(TEAM_LOGOS_DIR, { recursive: true }); } catch (e) {}
app.use('/team-logos', express.static(TEAM_LOGOS_DIR));

// ─── Event Icons ───────────────────────────────────────────────
const EVENT_ICONS_DIR = dataPath('event-icons');
try { if (!require('fs').existsSync(EVENT_ICONS_DIR)) require('fs').mkdirSync(EVENT_ICONS_DIR, { recursive: true }); } catch (e) {}
app.use('/event-icons', express.static(EVENT_ICONS_DIR));
const EVENT_ADS_DIR = dataPath('event-ads');
try { if (!require('fs').existsSync(EVENT_ADS_DIR)) require('fs').mkdirSync(EVENT_ADS_DIR, { recursive: true }); } catch (e) {}
app.use('/event-ads', express.static(EVENT_ADS_DIR));

// ─── Team Intro Projects ──────────────────────────────────────
const TEAM_INTROS_FILE = dataPath('team-intros.json');
const TEAM_INTRO_ASSETS_DIR = dataPath('team-intro-assets');
try { if (!require('fs').existsSync(TEAM_INTRO_ASSETS_DIR)) require('fs').mkdirSync(TEAM_INTRO_ASSETS_DIR, { recursive: true }); } catch (e) {}
try { if (!require('fs').existsSync(TEAM_INTROS_FILE)) require('fs').writeFileSync(TEAM_INTROS_FILE, '[]'); } catch (e) {}

function readTeamIntros() {
  return readJson(TEAM_INTROS_FILE, []);
}
function writeTeamIntros(data) {
  writeJsonAtomic(TEAM_INTROS_FILE, data);
}
function cleanIntroNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}
function cleanIntroProject(teamId, body) {
  const assets = {};
  Object.entries(body?.assets || {}).forEach(([playerId, files]) => {
    if (!Array.isArray(files)) return;
    assets[String(playerId)] = files.slice(0, 3).map(file => path.basename(String(file || '')));
  });
  const document = body?.document && typeof body.document === 'object' ? JSON.parse(JSON.stringify(body.document)) : undefined;
  if (document) {
    document.version = 1;
    document.width = 1920;
    document.height = 1080;
    document.fps = Number(document.fps) === 60 ? 60 : 30;
    document.duration = Math.min(120, Math.max(1, Number(document.duration) || 20));
    document.scenes = Array.isArray(document.scenes) ? document.scenes.slice(0, 32).map(scene => ({
      id: String(scene.id || `scene-${Date.now()}`),
      name: String(scene.name || 'Scene').slice(0, 80),
      start: Math.max(0, Number(scene.start) || 0),
      duration: Math.min(120, Math.max(0.1, Number(scene.duration) || document.duration)),
      background: String(scene.background || '#0b0d12').slice(0, 32),
      layers: Array.isArray(scene.layers) ? scene.layers.slice(0, 120).map(layer => ({
        ...layer,
        id: String(layer.id || `layer-${Date.now()}`),
        name: String(layer.name || 'Layer').slice(0, 80),
        type: ['text', 'rect', 'image'].includes(layer.type) ? layer.type : 'rect',
        x: Number(layer.x) || 0, y: Number(layer.y) || 0,
        width: Math.max(1, Number(layer.width) || 100), height: Math.max(1, Number(layer.height) || 100),
        rotation: Number(layer.rotation) || 0, opacity: Math.min(1, Math.max(0, Number(layer.opacity) ?? 1)),
        fill: String(layer.fill || '#ffffff').slice(0, 32),
        keyframes: layer.keyframes && typeof layer.keyframes === 'object' ? layer.keyframes : {},
      })) : [],
    })) : [];
  }
  return {
    teamId: String(teamId),
    eventLabel: String(body?.eventLabel || '').trim().slice(0, 80),
    playerOrder: Array.isArray(body?.playerOrder) ? body.playerOrder.slice(0, 5).map(String) : [],
    assets,
    document,
    timing: {
      bpm: cleanIntroNumber(body?.timing?.bpm, 60, 220, 150),
      offsetMs: cleanIntroNumber(body?.timing?.offsetMs, 0, 2000, 0),
    },
    updatedAt: new Date().toISOString(),
  };
}

app.use('/team-intro-assets', express.static(TEAM_INTRO_ASSETS_DIR, {
  setHeaders(res) { res.setHeader('Cache-Control', 'no-store, max-age=0'); },
}));

app.get('/api/team-intros', (req, res) => { res.json(readTeamIntros()); });

app.put('/api/team-intros/:teamId', (req, res) => {
  const teamId = String(req.params.teamId || '');
  if (!readTeams().some(team => String(team.id) === teamId)) return res.status(404).json({ error: 'Team not found' });
  const projects = readTeamIntros();
  const project = cleanIntroProject(teamId, req.body);
  const index = projects.findIndex(item => String(item.teamId) === teamId);
  if (index >= 0) projects[index] = project;
  else projects.push(project);
  writeTeamIntros(projects);
  res.json(project);
});

app.post('/api/team-intros/upload', (req, res) => {
  const { image, teamId, playerId } = req.body || {};
  const slot = Number(req.body?.slot);
  if (!image || !teamId || !playerId || !Number.isInteger(slot) || slot < 0 || slot > 2) {
    return res.status(400).json({ error: 'Invalid intro asset request' });
  }
  try {
    const matches = String(image).match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
    if (!matches) return res.status(400).json({ error: 'Invalid image format' });
    const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
    const safeTeam = String(teamId).replace(/[^a-zA-Z0-9_-]/g, '');
    const safePlayer = String(playerId).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeTeam || !safePlayer) return res.status(400).json({ error: 'Invalid asset identity' });
    const prefix = `${safeTeam}-${safePlayer}-shot-${slot + 1}`;
    require('fs').readdirSync(TEAM_INTRO_ASSETS_DIR)
      .filter(file => file.startsWith(prefix + '.'))
      .forEach(file => { try { require('fs').unlinkSync(path.join(TEAM_INTRO_ASSETS_DIR, file)); } catch (error) {} });
    const filename = `${prefix}.${ext}`;
    require('fs').writeFileSync(path.join(TEAM_INTRO_ASSETS_DIR, filename), Buffer.from(matches[2], 'base64'));
    res.json({ filename, url: '/team-intro-assets/' + filename });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/team-intros/assets/:filename', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  try { require('fs').unlinkSync(path.join(TEAM_INTRO_ASSETS_DIR, filename)); } catch (error) {
    if (error.code !== 'ENOENT') return res.status(500).json({ error: error.message });
  }
  res.json({ success: true });
});

// ─── Teams Database ────────────────────────────────────────────
const TEAMS_FILE = dataPath('teams.json');
try { if (!require('fs').existsSync(TEAMS_FILE)) require('fs').writeFileSync(TEAMS_FILE, '[]'); } catch (e) {}

function readTeams() {
  return readJson(TEAMS_FILE, []);
}
function writeTeams(data) {
  writeJsonAtomic(TEAMS_FILE, data);
}

app.get('/api/teams', (req, res) => { res.json(readTeams()); });

app.post('/api/teams', (req, res) => {
  const teams = readTeams();
  const { name, gameName, logo, primaryColor, iglPlayerId } = req.body;
  if (!name) return res.status(400).json({ error: '队伍名称必填' });
  const team = { id: Date.now().toString(36), name, gameName: gameName || name, logo: logo || '', primaryColor: primaryColor || '#777970', iglPlayerId: iglPlayerId || '', createdAt: new Date().toISOString() };
  teams.push(team);
  writeTeams(teams);
  wsBroadcaster.broadcastTeamsUpdated();
  res.json(team);
});

app.put('/api/teams/reorder', (req, res) => {
  const teams = readTeams();
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const byId = new Map(teams.map(team => [team.id, team]));
  if (ids.length !== teams.length || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) {
    return res.status(400).json({ error: 'Invalid team order' });
  }
  const reordered = ids.map(id => byId.get(id));
  writeTeams(reordered);
  wsBroadcaster.broadcastTeamsUpdated();
  res.json(reordered);
});

app.post('/api/teams/batch', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : [];
  const action = String(req.body?.action || 'update');
  if (action === 'import') {
    const records = Array.isArray(req.body?.records) ? req.body.records.slice(0, 500) : [];
    if (!records.length) return res.status(400).json({ error: 'No team records supplied' });
    const teams = readTeams();
    const now = Date.now();
    records.forEach((record, index) => {
      const name = String(record?.name || '').trim();
      if (!name) return;
      const importedId = String(record?.id || '');
      const gameName = String(record?.gameName || name).trim() || name;
      const existingIndex = teams.findIndex(team =>
        (importedId && String(team.id) === importedId) ||
        String(team.gameName || team.name).toLowerCase() === gameName.toLowerCase()
      );
      const current = existingIndex >= 0 ? teams[existingIndex] : {};
      const reusableImportedId = importedId && !teams.some(team => String(team.id) === importedId)
        ? importedId
        : '';
      const imported = {
        ...current,
        id: current.id || reusableImportedId || (now + index).toString(36),
        name,
        gameName,
        logo: path.basename(String(record?.logo || current.logo || '')),
        primaryColor: /^#[0-9a-f]{6}$/i.test(String(record?.primaryColor || '')) ? record.primaryColor : (current.primaryColor || '#777970'),
        iglPlayerId: String(record?.iglPlayerId || current.iglPlayerId || ''),
        createdAt: current.createdAt || new Date().toISOString(),
      };
      if (existingIndex >= 0) teams[existingIndex] = imported;
      else teams.push(imported);
    });
    writeTeams(teams);
    wsBroadcaster.broadcastTeamsUpdated();
    return res.json(teams);
  }
  if (action === 'delete') {
    if (!ids.length) return res.status(400).json({ error: 'No teams selected' });
    const idSet = new Set(ids);
    const teams = readTeams();
    const removed = teams.filter(team => idSet.has(String(team.id)));
    if (removed.length !== ids.length) return res.status(404).json({ error: 'One or more teams were not found' });
    const remaining = removeTeams(teams, idSet);
    return res.json(remaining);
  }
  const primaryColor = String(req.body?.updates?.primaryColor || '');
  if (!ids.length || !/^#[0-9a-f]{6}$/i.test(primaryColor)) return res.status(400).json({ error: 'Invalid batch operation' });
  const idSet = new Set(ids);
  const teams = readTeams();
  if (teams.filter(team => idSet.has(String(team.id))).length !== ids.length) {
    return res.status(404).json({ error: 'One or more teams were not found' });
  }
  const updated = teams.map(team => idSet.has(String(team.id)) ? { ...team, primaryColor } : team);
  writeTeams(updated);
  wsBroadcaster.broadcastTeamsUpdated();
  res.json(updated);
});

app.put('/api/teams/:id', (req, res) => {
  const teams = readTeams();
  const idx = teams.findIndex(t => t.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Not found' });
  teams[idx] = { ...teams[idx], ...req.body, id: teams[idx].id };
  writeTeams(teams);
  wsBroadcaster.broadcastTeamsUpdated();
  res.json(teams[idx]);
});

// Uploaded images may be shared by multiple records, across either portrait slot.
function cleanupImages(folder, removed, remaining, fields) {
  const files = rows => rows.flatMap(row => fields.map(key => row[key]))
    .filter(name => typeof name === 'string' && name && name === path.basename(name));
  const live = new Set(files(remaining).map(name => name.toLowerCase()));
  for (const name of new Set(files(removed))) {
    if (live.has(name.toLowerCase())) continue;
    try { require('fs').unlinkSync(path.join(folder, name)); }
    catch (err) { if (err.code !== 'ENOENT') console.warn('[Archive] Image cleanup:', err.message); }
  }
}

function removeTeams(teams, ids) {
  const removed = teams.filter(t => ids.has(String(t.id)));
  const remaining = teams.filter(t => !ids.has(String(t.id)));
  const players = readPlayers();
  const updated = players.map(p => ids.has(String(p.teamId)) ? { ...p, teamId: '' } : p);
  writeTeams(remaining);
  try {
    if (updated.some((p,i) => p !== players[i])) writePlayers(updated);
  } catch (error) {
    writeTeams(teams);
    throw error;
  }
  cleanupImages(TEAM_LOGOS_DIR, removed, remaining, ['logo']);
  wsBroadcaster.broadcastTeamsUpdated();
  wsBroadcaster.broadcastPlayersUpdated();
  return remaining;
}

app.delete('/api/teams/:id', (req, res) => {
  const teams = readTeams();
  if (teams.some(t => t.id === req.params.id)) removeTeams(teams, new Set([req.params.id]));
  res.json({ ok: true });
});

/** POST /api/team-logo — upload a team logo (base64) */
app.post('/api/team-logo', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'image required' });
  const base64 = image.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const filename = 'team_' + Date.now().toString(36) + '.png';
  require('fs').writeFileSync(path.join(TEAM_LOGOS_DIR, filename), Buffer.from(base64, 'base64'));
  res.json({ filename });
});

/** POST /api/event-icon — upload an event icon (base64) */
app.post('/api/event-icon', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'image required' });
  const base64 = image.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const filename = 'event_' + Date.now().toString(36) + '.png';
  require('fs').writeFileSync(path.join(EVENT_ICONS_DIR, filename), Buffer.from(base64, 'base64'));
  res.json({ filename });
});

/** POST /api/event-ad — upload a horizontal event-slot advertisement (base64) */
app.post('/api/event-ad', (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'image required' });
  const base64 = image.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const filename = 'event-ad_' + Date.now().toString(36) + '.png';
  require('fs').writeFileSync(path.join(EVENT_ADS_DIR, filename), Buffer.from(base64, 'base64'));
  res.json({ filename });
});

// ─── Match Config ──────────────────────────────────────────────
const MATCH_FILE = dataPath('match.json');
const MATCHES_FILE = dataPath('matches.json');
try { if (!require('fs').existsSync(MATCH_FILE)) require('fs').writeFileSync(MATCH_FILE, '{}'); } catch (e) {}
try { if (!require('fs').existsSync(MATCHES_FILE)) require('fs').writeFileSync(MATCHES_FILE, '[]'); } catch (e) {}

function readActiveMatch() {
  return readJson(MATCH_FILE, {});
}

function writeActiveMatch(match) {
  const switched = readActiveMatch().id !== match?.id;
  writeJsonAtomic(MATCH_FILE, match || {});
  if(switched && sessionPlayers.size){
    sessionRevision++;
    sessionPlayers.clear();
    sessionPhotos.clear();
    wsBroadcaster.broadcastPlayersUpdated();
  }
}

function readMatches() {
  const active = readActiveMatch();
  const matches = readJson(MATCHES_FILE, []);
  if (matches.length) return matches;
  return active && (active.teamA || active.teamB) ? [{ id: active.id || 'current', ...active }] : [];
}

function writeMatches(matches) {
  writeJsonAtomic(MATCHES_FILE, matches || []);
}

function normalizeMatch(input, fallback = {}) {
  const requestedFormat = String(input.format || fallback.format || 'BO1').toUpperCase();
  const format = ['BO1', 'BO3', 'BO5'].includes(requestedFormat) ? requestedFormat : 'BO1';
  const mapCount = Number(format.replace('BO', '')) || 1;
  const sourceMaps = Array.isArray(input.maps)
    ? input.maps
    : (Array.isArray(fallback.maps) ? fallback.maps : []);
  const legacyMapPool = Array.isArray(input.mapPool)
    ? input.mapPool
    : (Array.isArray(fallback.mapPool) ? fallback.mapPool : []);
  const maps = Array.from({ length: mapCount }, (_, index) => {
    const source = sourceMaps[index] || {};
    const legacyName = typeof legacyMapPool[index] === 'string' ? legacyMapPool[index] : '';
    const pickedBy = ['teamA', 'teamB', 'decider'].includes(source.pickedBy) ? source.pickedBy : '';
    return {
      id: source.id || ('map-' + (index + 1)),
      mapName: String(source.mapName || legacyName || ''),
      pickedBy,
      scoreA: Math.max(0, Math.floor(Number(source.scoreA) || 0)),
      scoreB: Math.max(0, Math.floor(Number(source.scoreB) || 0)),
    };
  });
  const requestedMapIndex = Number(input.currentMapIndex ?? fallback.currentMapIndex ?? 0);
  const currentMapIndex = Math.max(0, Math.min(
    mapCount - 1,
    Number.isFinite(requestedMapIndex) ? Math.floor(requestedMapIndex) : 0
  ));

  return {
    ...fallback,
    id: input.id || fallback.id || Date.now().toString(36),
    teamA: input.teamA || fallback.teamA || null,
    teamB: input.teamB || fallback.teamB || null,
    format,
    startTime: Object.prototype.hasOwnProperty.call(input, 'startTime') ? (input.startTime || null) : (fallback.startTime || null),
    eventName: Object.prototype.hasOwnProperty.call(input, 'eventName') ? String(input.eventName || '') : String(fallback.eventName || ''),
    eventStage: Object.prototype.hasOwnProperty.call(input, 'eventStage') ? String(input.eventStage || '') : String(fallback.eventStage || ''),
    eventDay: Object.prototype.hasOwnProperty.call(input, 'eventDay') ? String(input.eventDay || '') : String(fallback.eventDay || ''),
    eventIcon: Object.prototype.hasOwnProperty.call(input, 'eventIcon') ? String(input.eventIcon || '') : String(fallback.eventIcon || ''),
    eventAd: Object.prototype.hasOwnProperty.call(input, 'eventAd') ? String(input.eventAd || '') : String(fallback.eventAd || ''),
    eventAds: Object.prototype.hasOwnProperty.call(input, 'eventAds') ? (Array.isArray(input.eventAds) ? input.eventAds.filter(item => typeof item === 'string').map(item => String(item)) : []) : (Array.isArray(fallback.eventAds) ? fallback.eventAds : (fallback.eventAd ? [String(fallback.eventAd)] : [])),
    veto: (Array.isArray(input.veto) ? input.veto : Array.isArray(fallback.veto) ? fallback.veto : [])
      .filter(step => step && ['ban','pick','decider'].includes(step.action) && typeof step.mapName === 'string')
      .slice(0,32).map(({mapName,action,team})=>({mapName:mapName.slice(0,80),action,
        team:action !== 'decider' && ['teamA','teamB'].includes(team) ? team : ''})),
    mapPool: maps.map(map => map.mapName),
    maps,
    currentMapIndex,
    updatedAt: new Date().toISOString(),
    createdAt: fallback.createdAt || new Date().toISOString(),
  };
}

function upsertMatch(match) {
  const matches = readMatches();
  const idx = matches.findIndex(m => m.id === match.id);
  if (idx >= 0) matches[idx] = { ...matches[idx], ...match };
  else matches.push(match);
  writeMatches(matches);
}

app.get('/api/match', (req, res) => {
  const active = readActiveMatch();
  res.json(active && (active.teamA || active.teamB) ? normalizeMatch(active, active) : active);
});

/** GET /api/live-state - current GSI state for dashboard match setup */
app.get('/api/live-state', (req, res) => {
  const snapshot = {...stateManager.getClientState(),sessionRevision};
  if (req.query.includeMatch === '1') {
    const active = readActiveMatch();
    snapshot.activeMatch = active && (active.teamA || active.teamB) ? normalizeMatch(active, active) : active;
  }
  res.json(snapshot);
});

/** Compact, privacy-conscious match snapshot for user-initiated AI analysis. */
app.get('/api/ai-analysis/data', (req, res) => {
  const snapshot = aiAnalysisCollector.snapshot(stateManager.getClientState(), readActiveMatch());
  res.json(snapshot);
});

/** Broadcast reviewed copy only. AI credentials and raw match data never reach HUD clients. */
setupTips(app, wsBroadcaster);

app.post('/api/match', (req, res) => {
  const match = normalizeMatch(req.body, readActiveMatch());
  upsertMatch(match);
  writeActiveMatch(match);
  // Broadcast match update via proper public API
  wsBroadcaster.broadcastMatchUpdated(match);
  res.json(match);
});

app.get('/api/matches', (req, res) => {
  res.json(readMatches().map(match => normalizeMatch(match, match)));
});

app.post('/api/matches', (req, res) => {
  const match = normalizeMatch(req.body);
  upsertMatch(match);
  if (req.query.activate !== '0') {
    writeActiveMatch(match);
    wsBroadcaster.broadcastMatchUpdated(match);
  }
  res.json(match);
});

app.post('/api/matches/:id/activate', (req, res) => {
  const match = readMatches().find(item => item.id === req.params.id);
  if (!match) return res.status(404).json({ error: 'Not found' });
  const activeMatch = normalizeMatch({ ...match, id: match.id }, match);
  // Activation selects a saved record; it must never rewrite the archive.
  writeActiveMatch(activeMatch);
  wsBroadcaster.broadcastMatchUpdated(activeMatch);
  res.json(activeMatch);
});

app.put('/api/matches/:id', (req, res) => {
  const matches = readMatches();
  const idx = matches.findIndex(m => m.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Not found' });
  const match = normalizeMatch({ ...req.body, id: req.params.id }, matches[idx]);
  matches[idx] = match;
  writeMatches(matches);
  const active = readActiveMatch();
  if (active.id === match.id) {
    writeActiveMatch(match);
    wsBroadcaster.broadcastMatchUpdated(match);
  }
  res.json(match);
});

app.delete('/api/matches/:id', (req, res) => {
  const matches = readMatches();
  const next = matches.filter(m => m.id !== req.params.id);
  if (next.length === matches.length) return res.status(404).json({ error: 'Not found' });
  writeMatches(next);
  const active = readActiveMatch();
  if (active.id === req.params.id) {
    const replacement = next[0] || {};
    writeActiveMatch(replacement);
    wsBroadcaster.broadcastMatchUpdated(replacement);
  }
  res.json({ success: true });
});

/** GET /api/features — get current feature toggle state */
app.get('/api/features', (req, res) => {
  const cfg = loadConfig();
  res.json(cfg.features || {});
});

/** POST /api/features — update feature toggles */
app.post('/api/features', (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({error: 'Expected a settings object'});
  }
  const saved = updateSection('features', req.body);
  wsBroadcaster.broadcastConfigUpdate(getClientConfig());
  res.json(saved);
});

/** GET /api/hud-config — get current HUD configuration */
app.get('/api/hud-config', (req, res) => {
  res.json(reloadConfig().hud || {});
});

/** GET /api/live2d/models - list model packages bundled with the HUD */
app.get('/api/live2d/models', (_req, res) => {
  const root = path.join(HUD_DIR, 'assets', 'live2d');
  const models = [];
  try {
    require('fs').readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name !== '.' && entry.name !== '..' && !/[\\/]/.test(entry.name))
      .forEach(entry => {
        const modelPath = path.join(root, entry.name, 'model.json');
        try {
          const metadata = JSON.parse(require('fs').readFileSync(modelPath, 'utf-8'));
          models.push({
            id: entry.name,
            label: metadata.name || entry.name.replace(/[-_]+/g, ' '),
            motions: Object.keys(metadata.motions || {}),
            expressions: Array.isArray(metadata.expressions)
              ? metadata.expressions.map(item => item && item.name).filter(Boolean)
              : [],
          });
        } catch (_error) {}
      });
  } catch (_error) {}
  res.json(models);
});

/** GET /api/live2d/config - model-specific runtime configuration */
app.get('/api/live2d/config', (_req, res) => {
  const cfg = reloadConfig();
  res.json(cfg.playground?.live2d || {});
});

/** POST /api/hud-config — update HUD configuration (tColorScheme, language, etc.) */
app.post('/api/hud-config', (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({error: 'Expected a settings object'});
  }
  const saved = updateSection('hud', req.body);
  wsBroadcaster.broadcastConfigUpdate(getClientConfig());
  res.json(saved);
});

/** POST /api/reload-overlay — trigger overlay reload in Electron (via IPC to parent) */
app.post('/api/reload-overlay', (req, res) => {
  if (process.connected) {
    process.send({ type: 'reload-overlay' }, () => {});
    res.json({ success: true });
  } else {
    res.json({ success: false, error: 'Not running in Electron — use tray menu to reload' });
  }
});

/** GET /api/players — list all players */
app.get('/api/players', (req, res) => {
  res.json(readPlayers());
});

/** POST /api/players — add a new player */
app.post('/api/players', (req, res) => {
  const players = readPlayers();
  const { steamId, demoName, displayName, photo } = req.body;
  if (!steamId) return res.status(400).json({ error: 'SteamID is required' });
  const existing = players.findIndex(p => p.steamId === steamId);
  const player = {
    id: Date.now().toString(36),
    steamId,
    demoName: demoName || '',
    displayName: displayName || demoName || '',
    teamRole: String(req.body.teamRole || '').trim(),
    photo: photo || '',
    photoCenter: req.body.photoCenter || photo || '',
    obsSource: String(req.body.obsSource || '').trim(),
    createdAt: new Date().toISOString(),
  };
  if (existing >= 0) {
    // A repeat import can supply just a display name or one crop coordinate.
    for (const field of ['demoName','displayName','teamRole','photo','photoCenter','obsSource']) {
      if (!Object.hasOwn(req.body, field)) delete player[field];
    }
  }
  if (existing >= 0 && photo && photo !== players[existing].photo &&
      (!req.body.photoCenter || req.body.photoCenter === players[existing].photoCenter)) {
    player.photoCenter = photo;
  }
  // Preserve photo position fields (from Electron dashboard add panel)
  if (req.body.photoOffX != null) player.photoOffX = req.body.photoOffX;
  if (req.body.photoOffY != null) player.photoOffY = req.body.photoOffY;
  if (req.body.photoZoom != null) player.photoZoom = req.body.photoZoom;
  if (req.body.radarOffX != null) player.radarOffX = req.body.radarOffX;
  if (req.body.radarOffY != null) player.radarOffY = req.body.radarOffY;
  if (req.body.radarIW != null) player.radarIW = req.body.radarIW;
  if (req.body.radarIH != null) player.radarIH = req.body.radarIH;
  if (req.body.sideOffX != null) player.sideOffX = req.body.sideOffX;
  if (req.body.sideOffY != null) player.sideOffY = req.body.sideOffY;
  if (req.body.sideIW != null) player.sideIW = req.body.sideIW;
  if (req.body.sideIH != null) player.sideIH = req.body.sideIH;
  if (typeof req.body.verticalAvatar === 'boolean') player.verticalAvatar = req.body.verticalAvatar;
  if (typeof req.body.waveAvatar === 'boolean') player.waveAvatar = req.body.waveAvatar;
  for (const k of ['waveOffX','waveOffY','waveIW','waveIH','waveFaceOffX','waveFaceOffY','waveFaceIW','waveFaceIH','verticalFaceOffX','verticalFaceOffY','verticalFaceIW','verticalFaceIH','radarFaceOffX','radarFaceOffY','radarFaceIW','radarFaceIH']) {
    if (Number.isFinite(req.body[k])) player[k]=req.body[k];
  }
  if (req.body.verticalOffX != null) player.verticalOffX = req.body.verticalOffX;
  if (req.body.verticalOffY != null) player.verticalOffY = req.body.verticalOffY;
  if (req.body.verticalIW != null) player.verticalIW = req.body.verticalIW;
  if (req.body.verticalIH != null) player.verticalIH = req.body.verticalIH;
  if (req.body.centerOffX != null) player.centerOffX = req.body.centerOffX;
  if (req.body.centerOffY != null) player.centerOffY = req.body.centerOffY;
  if (req.body.centerIW != null) player.centerIW = req.body.centerIW;
  if (req.body.centerIH != null) player.centerIH = req.body.centerIH;
  if (req.body.teamId != null) player.teamId = req.body.teamId;
  if (existing < 0) {
    Object.entries(NEW_PLAYER_LAYOUT_DEFAULTS).forEach(([field, value]) => {
      if (player[field] == null) player[field] = value;
    });
  }
  if (existing >= 0) {
    players[existing] = { ...players[existing], ...player, id: players[existing].id, createdAt: players[existing].createdAt };
  } else {
    players.push(player);
  }
  writePlayers(players);
  // Notify all HUD clients to reload player DB
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(existing >= 0 ? players[existing] : player);
});

app.put('/api/players/reorder', (req, res) => {
  const players = readPlayers();
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const byId = new Map(players.map(player => [player.id, player]));
  if (ids.length !== players.length || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) {
    return res.status(400).json({ error: 'Invalid player order' });
  }
  const reordered = ids.map(id => byId.get(id));
  writePlayers(reordered);
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(reordered);
});

function canonicalSteamId(value) {
  const id = String(value || '').trim();
  const u = /^\[U:\d+:(\d+)\]$/i.exec(id);
  if (u) return String(76561197960265728n + BigInt(u[1]));
  const legacy = /^STEAM_\d+:([01]):(\d+)$/i.exec(id);
  return legacy ? String(76561197960265728n + BigInt(legacy[1]) + 2n * BigInt(legacy[2])) : id;
}

// Validate the entire roster against one snapshot. Never spread a client's
// old player object over a newly edited portrait, crop or OBS binding.
app.post('/api/players/link-roster', (req, res) => {
  const {links, matchId, live} = req.body || {};
  if (!Array.isArray(links) || !links.length || links.length > 10) {
    return res.status(400).json({error:'请选择 1 到 10 名选手'});
  }
  const conflict = error => res.status(409).json({error});
  if ((readActiveMatch().id || '') !== matchId) return conflict('赛事已切换，请重新核对阵容');
  const roster = stateManager.getClientState().players || [];
  const players = readPlayers();
  const claimed = new Set();
  const edits = new Map();
  for (const link of links) {
    if (!link?.id || typeof link.steam !== 'string' || !/^\d{17}$/.test(link.steam) || /^0+$/.test(link.steam)) {
      return res.status(400).json({error:'选手或 SteamID 无效'});
    }
    const player = players.find(p => p.id === link.id);
    if (!player || (player.steamId || '') !== link.previous) return conflict('档案有更新，请重新核对');
    if (edits.has(link.id) || claimed.has(link.steam)) return conflict('同一批次不能重复匹配档案或 SteamID');
    // Do not take an ID from someone who acquired it after the review opened.
    if (link.owners !== undefined) {
      const current = players.filter(p => canonicalSteamId(p.steamId) === link.steam);
      if (!Array.isArray(link.owners) || current.length !== link.owners.length ||
          current.some(p => !link.owners.includes(p.id))) return conflict('档案有更新，请重新核对');
    }
    if (live && ((sessionPlayers.has(link.steam) && link.replaceSession !== true) || !roster.some(p =>
      canonicalSteamId(p.steamid) === link.steam && p.team === link.side))) {
      return conflict('阵容或临时匹配已变化，请重新核对');
    }
    claimed.add(link.steam);
    edits.set(link.id,link.steam);
  }
  // Resolve swaps and duplicate owners against the same snapshot.
  const saved = players.map(p => {
    if (edits.has(p.id)) return {...p,steamId:edits.get(p.id)};
    return claimed.has(canonicalSteamId(p.steamId)) ? {...p,steamId:''} : p;
  });
  writePlayers(saved);
  // An explicit selection supersedes this seat's temporary edits, but only
  // after the complete archive update has succeeded.
  for (const link of links) {
    if (sessionPlayers.has(link.steam) && link.replaceSession === true) {
      clearSessionPlayer(link.steam);
      sessionRevision++;
    }
  }
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(saved);
});

app.post('/api/players/batch', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : [];
  const action = String(req.body?.action || 'update');
  if (action === 'import') {
    const records = Array.isArray(req.body?.records) ? req.body.records.slice(0, 1000) : [];
    if (!records.length) return res.status(400).json({ error: 'No player records supplied' });
    const players = readPlayers();
    const numericFields = ['photoOffX', 'photoOffY', 'photoZoom', 'radarOffX', 'radarOffY', 'radarIW', 'radarIH', 'sideOffX', 'sideOffY', 'sideIW', 'sideIH', 'waveOffX', 'waveOffY', 'waveIW', 'waveIH', 'waveFaceOffX', 'waveFaceOffY', 'waveFaceIW', 'waveFaceIH', 'verticalFaceOffX', 'verticalFaceOffY', 'verticalFaceIW', 'verticalFaceIH', 'radarFaceOffX', 'radarFaceOffY', 'radarFaceIW', 'radarFaceIH', 'verticalOffX', 'verticalOffY', 'verticalIW', 'verticalIH', 'centerOffX', 'centerOffY', 'centerIW', 'centerIH'];
    const now = Date.now();
    records.forEach((record, index) => {
      const steamId = String(record?.steamId || '').trim();
      if (!steamId) return;
      const importedId = String(record?.id || '');
      const existingIndex = players.findIndex(player => String(player.steamId) === steamId);
      const current = existingIndex >= 0 ? players[existingIndex] : {};
      const reusableImportedId = importedId && !players.some(player => String(player.id) === importedId)
        ? importedId
        : '';
      const imported = {
        ...current,
        id: current.id || reusableImportedId || (now + index).toString(36),
        steamId,
        displayName: String(record?.displayName || current.displayName || steamId).trim() || steamId,
        demoName: String(record?.demoName || current.demoName || '').trim(),
        teamRole: String(record?.teamRole || current.teamRole || '').trim(),
        teamId: String(record?.teamId || current.teamId || ''),
        photo: path.basename(String(record?.photo || current.photo || '')),
        photoCenter: path.basename(String(record?.photoCenter || current.photoCenter || '')),
        obsSource: String(record?.obsSource || current.obsSource || '').trim(),
        createdAt: current.createdAt || new Date().toISOString(),
      };
      if (existingIndex < 0) Object.assign(imported, NEW_PLAYER_LAYOUT_DEFAULTS);
      if (typeof record.verticalAvatar === 'boolean') imported.verticalAvatar = record.verticalAvatar;
      if (typeof record.waveAvatar === 'boolean') imported.waveAvatar = record.waveAvatar;
      numericFields.forEach(field => {
        const value = Number(record?.[field]);
        if (Number.isFinite(value)) imported[field] = value;
      });
      if (existingIndex >= 0) players[existingIndex] = imported;
      else players.push(imported);
    });
    writePlayers(players);
    wsBroadcaster.broadcastPlayersUpdated();
    return res.json(players);
  }
  if (action === 'delete') {
    if (!ids.length) return res.status(400).json({ error: 'No players selected' });
    const idSet = new Set(ids);
    const players = readPlayers();
    const removed = players.filter(player => idSet.has(String(player.id)));
    if (removed.length !== ids.length) return res.status(404).json({ error: 'One or more players were not found' });
    const remaining = players.filter(player => !idSet.has(String(player.id)));
    writePlayers(remaining);
    cleanupImages(PLAYERS_PHOTO_DIR, removed, remaining, ['photo','photoCenter']);
    wsBroadcaster.broadcastPlayersUpdated();
    return res.json(remaining);
  }
  if (!ids.length || !Object.prototype.hasOwnProperty.call(req.body?.updates || {}, 'teamId')) {
    return res.status(400).json({ error: 'Invalid batch operation' });
  }
  const idSet = new Set(ids);
  const players = readPlayers();
  if (players.filter(player => idSet.has(String(player.id))).length !== ids.length) {
    return res.status(404).json({ error: 'One or more players were not found' });
  }
  const teamId = String(req.body.updates.teamId || '');
  const updated = players.map(player => idSet.has(String(player.id)) ? { ...player, teamId } : player);
  writePlayers(updated);
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(updated);
});

/** PUT /api/players/:id — update a player */
app.put('/api/players/:id', (req, res) => {
  const players = readPlayers();
  const idx = players.findIndex(p => p.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Not found' });
  const current = players[idx];
  const updated = { ...current, ...req.body, id: current.id };
  if (req.body.photo && req.body.photo !== current.photo &&
      (req.body.photoCenter == null || req.body.photoCenter === current.photoCenter)) {
    updated.photoCenter = req.body.photo;
  }
  players[idx] = updated;
  writePlayers(players);
  wsBroadcaster.broadcastPlayersUpdated();
  res.json(players[idx]);
});

/** DELETE /api/players/:id — remove a player */
app.delete('/api/players/:id', (req, res) => {
  let players = readPlayers();
  const idx = players.findIndex(p => p.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Not found' });
  const removed = players[idx];
  players.splice(idx, 1);
  writePlayers(players);
  cleanupImages(PLAYERS_PHOTO_DIR, [removed], players, ['photo','photoCenter']);
  wsBroadcaster.broadcastPlayersUpdated();
  res.json({ success: true });
});

/** POST /api/players/upload — upload photo (base64) */
app.post('/api/players/upload', (req, res) => {
  const { image, playerId } = req.body; // image is base64 data URL
  if (!image) return res.status(400).json({ error: 'No image data' });
  try {
    const matches = image.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
    if (!matches) return res.status(400).json({ error: 'Invalid image format' });
    const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
    const filename = (playerId || Date.now().toString(36)) + '.' + ext;
    const buf = Buffer.from(matches[2], 'base64');
    require('fs').writeFileSync(path.join(PLAYERS_PHOTO_DIR, filename), buf);
    res.json({ filename, url: '/player-photos/' + filename });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Send edges immediately, plus a sparse heartbeat while CS2 remains paused.
// Only a fresh GSI packet can renew the lease (never the cached live-state).
let musicPhase = null;
let musicReportedAt = 0;
function reportMusicPhase(state) {
  if (!process.connected || !process.send) return;
  const t = state.timeout;
  const phase = t?.active && !['warmup', 'gameover', 'intermission'].includes(state.map?.phase)
    ? t.phase : null;
  const now = Date.now();
  if (phase === musicPhase && (!phase || now - musicReportedAt < 900)) return;
  musicPhase = phase;
  musicReportedAt = now;
  const endsAt = phase && phase !== 'paused' ? state.phase?.timeout?.phaseEndsAt : null;
  process.send({ type: 'music-phase', phase, at: now, endsAt, duration: t?.duration || 0 }, () => {});
}

/** GSI Data Receiver — CS2 posts game state here */
app.post('/api/vscript/events', (req, res) => {
  try {
    const remote = String(req.socket.remoteAddress || '');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) return res.status(403).json({ error: 'Local bridge only' });
    const mode = loadConfig().hud?.dataMode === 'vscript' ? 'vscript' : 'gsi';
    stateManager.setDataMode(mode);
    if (mode !== 'vscript') return res.status(409).json({ error: 'VScript enhanced mode is disabled' });
    const events = Array.isArray(req.body?.events) ? req.body.events : [req.body];
    const supported = new Set(['heartbeat', 'round_start', 'round_end', 'bomb_snapshot', 'bomb_planted', 'bomb_exploded', 'bomb_defused', 'defuse_started', 'defuse_cancelled', 'grenade_spawn', 'grenade_bounce', 'grenade_detonated', 'weapon_pickup', 'weapon_drop', 'player_damage', 'player_kill']);
    if (events.some(event => !supported.has(String(event?.type || '').toLowerCase()))) return res.status(400).json({ error: 'Unsupported VScript event type' });
    const changed = new Set();
    let state = stateManager.getClientState();
    for (const event of events.slice(0, 128)) {
      const result = stateManager.applyEnhancedEvent(event);
      state = result.state;
      result.changed.forEach(key => changed.add(key));
    }
    wsBroadcaster.broadcastState(state, changed);
    updateOBSController(state);
    res.json({ success: true, accepted: Math.min(events.length, 128), changed: Array.from(changed) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/gsi', (req, res) => {
  try {
    const gsiData = req.body;
    if (!gsiData || Object.keys(gsiData).length === 0) {
      return res.status(200).send('OK'); // Empty payload, ignore gracefully
    }

    // Log first connection
    if (stateManager.updateCount === 0 && gsiData.provider) {
      console.log('═══════════════════════════════════════════');
      console.log(`[GSI] 🎮 CS2 Connected!`);
      console.log(`[GSI]    Provider: ${gsiData.provider.name || 'CS2'}`);
      console.log(`[GSI]    App ID: ${gsiData.provider.appid}`);
      console.log(`[GSI]    SteamID: ${gsiData.provider.steamid}`);
      console.log('═══════════════════════════════════════════');
    }

    // Log first player steamids + names for debugging matching
    if (stateManager.updateCount === 0 && gsiData.allplayers) {
      const steamids = Object.keys(gsiData.allplayers);
      const names = Object.values(gsiData.allplayers).map(p => p?.name || '?').slice(0, 10);
      console.log(`[GSI] 📋 First GSI — ${steamids.length} players`);
      console.log(`[GSI]    Names:`, names.join(', '));
      console.log(`[GSI]    SteamIDs:`, steamids.slice(0, 3).join(', '));

    }

    // Parse GSI into normalized state
    const parsed = parseGSI(gsiData);
    recentGsi.push(Date.now());
    if (recentGsi.length>1000) recentGsi.splice(0,recentGsi.length-1000);

    stateManager.setDataMode(loadConfig().hud?.dataMode);
    const { state, changed } = stateManager.update(parsed);
    reportMusicPhase(gsiData.map && parsed.phase ? state : {});
    if(sessionPlayers.size)bindPreparedSlots(state.players);
    aiAnalysisCollector.observe(state);
    // Broadcast to WebSocket clients
    wsBroadcaster.broadcastState(state, changed);
    updateOBSController(state);

    // Log round events
    if (changed.has('round') && state.round) {
      const r = state.round;
      if (r.winner) {
        console.log(`[GSI] 🏆 Round Win: ${r.winner} (${r.winReason || 'unknown'})`);
      }
    }

    // Log defuse state changes (Track 2)
    if (changed.has('defuse') && state.defuse?.active) {
      console.log(`[GSI] 🔧 Defusing: ${state.defuse.playerName} progress=${(state.defuse.progress*100).toFixed(0)}% remaining=${state.defuse.remaining}s`);
    }

    // One-time dump: check bomb.state during defuse to verify GSI structure
    if (gsiData.bomb && !global._defuseDumped && gsiData.bomb.state === 'defusing') {
      console.log('[BOMB-DUMP] CS2 GSI bomb object during defuse:');
      console.log('[BOMB-DUMP]   bomb.state:', gsiData.bomb.state);
      console.log('[BOMB-DUMP]   bomb.player:', gsiData.bomb.player);
      console.log('[BOMB-DUMP]   bomb.countdown:', gsiData.bomb.countdown);
      console.log('[BOMB-DUMP]   bomb.position:', gsiData.bomb.position);
      console.log('[BOMB-DUMP]   round.bomb:', gsiData.round?.bomb);
      console.log('[BOMB-DUMP]   phase_countdowns:', JSON.stringify(gsiData.phase_countdowns));
      console.log('[BOMB-DUMP]   all bomb keys:', Object.keys(gsiData.bomb).sort().join(', '));
      global._defuseDumped = true;
    }

    res.status(200).send('OK');
  } catch (err) {
    console.error('[GSI] Parse error:', err.message);
    res.status(200).send('OK'); // Still respond OK so CS2 doesn't choke
  }
});

// Also accept GSI at root path for compatibility
app.post('/', (req, res) => {
  // Redirect to /gsi handler
  req.url = '/gsi';
  app.handle(req, res);
});

// ─── One-Click CS2 Config Installer ───────────────────────────

const CFG_SOURCE = resourcePath('gamestate_integration_observer.cfg');

/**
 * Auto-detect CS2 cfg directory from common Steam library paths.
 */
function detectCS2CfgPaths() {
  const fs = require('fs');
  const candidates = [];

  // Common Steam install locations
  const steamPaths = [
    'C:\\Program Files (x86)\\Steam',
    'D:\\Steam',
    'E:\\Steam',
    path.join(process.env.HOMEDRIVE || 'C:', process.env.HOMEPATH || '\\Users\\Default', 'Steam'),
  ];

  for (const steamPath of steamPaths) {
    // Check libraryfolders.vdf for additional library paths
    const libFile = path.join(steamPath, 'steamapps', 'libraryfolders.vdf');
    const libPaths = [steamPath];

    try {
      if (fs.existsSync(libFile)) {
        const content = fs.readFileSync(libFile, 'utf-8');
        const matches = content.match(/"path"\s+"([^"]+)"/g);
        if (matches) {
          for (const m of matches) {
            const p = m.match(/"path"\s+"([^"]+)"/);
            if (p && p[1]) libPaths.push(p[1].replace(/\\\\/g, '\\'));
          }
        }
      }
    } catch (e) { /* ignore parse errors */ }

    // Check each library path for CS2
    for (const libPath of libPaths) {
      const cs2Cfg = path.join(libPath, 'steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'csgo', 'cfg');
      try {
        if (fs.existsSync(cs2Cfg)) {
          candidates.push(cs2Cfg);
        }
      } catch (e) { /* ignore */ }
    }
  }

  // Deduplicate
  return [...new Set(candidates)];
}

/** GET /api/cs2-path — auto-detect CS2 installation paths */
app.get('/api/cs2-path', (req, res) => {
  const paths = detectCS2CfgPaths();
  const targetFile = 'gamestate_integration_observer.cfg';
  const alreadyInstalled = paths.some(p => {
    try { return require('fs').existsSync(path.join(p, targetFile)); } catch (e) { return false; }
  });

  res.json({
    found: paths.length > 0,
    paths,
    alreadyInstalled,
    targetFile,
    sourceFile: CFG_SOURCE,
  });
});

/** POST /api/install-cfg — copy GSI config to CS2 cfg directory */
app.post('/api/install-cfg', (req, res) => {
  const fs = require('fs');
  const targetPath = req.body.path;

  if (!targetPath) {
    const paths = detectCS2CfgPaths();
    if (paths.length === 0) {
      return res.status(404).json({
        success: false,
        error: '未找到 CS2 安装目录。请手动复制配置文件。',
        errorEn: 'CS2 installation not found. Please copy the config file manually.',
        manualPath: CFG_SOURCE,
      });
    }
    // Auto-install to first found path
    const dest = path.join(paths[0], 'gamestate_integration_observer.cfg');
    try {
      fs.copyFileSync(CFG_SOURCE, dest);
      return res.json({
        success: true,
        message: `配置已安装到: ${dest}`,
        path: dest,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: `安装失败: ${err.message}`,
        manualPath: CFG_SOURCE,
      });
    }
  }

  // Install to specified path
  const dest = path.join(targetPath, 'gamestate_integration_observer.cfg');
  try {
    fs.copyFileSync(CFG_SOURCE, dest);
    res.json({
      success: true,
      message: `配置已安装到: ${dest}`,
      path: dest,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: `安装失败: ${err.message}`,
      manualPath: CFG_SOURCE,
    });
  }
});

/** GET /setup — serve the native settings page (also used by Electron loadFile) */
app.get('/setup', (req, res) => {
  const setupPath = path.join(HUD_DIR, 'setup.html');
  try {
    if (require('fs').existsSync(setupPath)) {
      res.sendFile(setupPath);
    } else {
      res.status(404).send('Setup page not found');
    }
  } catch (e) {
    res.status(500).send('Error loading setup page');
  }
});

// ─── HUD Routes ─────────────────────────────────────────────

/** Root path → redirect to the default HUD */
app.get('/', (req, res) => {
  res.redirect('/10card-md3.html');
});

/** Player management page */
app.get('/players', (req, res) => {
  res.sendFile(path.join(HUD_DIR, 'players.html'));
});
app.get('/teams', (req, res) => {
  res.sendFile(path.join(HUD_DIR, 'teams.html'));
});
app.get('/match', (req, res) => {
  res.sendFile(path.join(HUD_DIR, 'match.html'));
});

// ─── 404 Handler ────────────────────────────────────────────

app.use((req, res) => {
  if (req.method === 'GET') {
    // Try to serve as static file (might be a deep link)
    res.status(404).send('Not Found');
  } else {
    res.status(404).json({ error: 'Not Found' });
  }
});

// ─── Error Handler ──────────────────────────────────────────

app.use((err, req, res, next) => {
  console.error('[Express] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal Server Error' });
});

// ─── Start Server ───────────────────────────────────────────

// Start WebSocket server (attaches to HTTP server)
wsBroadcaster.start();

// Start listening
// The WebSocket server also handles HTTP errors. A failed bind otherwise
// leaves a live child with no listening socket and no way to retry.
function onListenError(error) {
  console.error('[Server] listen failed:', error.code);
  if (!process.connected) return process.exit(1);
  process.send({type:'server-start-failed',code:error.code}, () => process.exit(1));
  setTimeout(() => process.exit(1), 500).unref();
}
server.once('error', onListenError);
server.listen(requestedPort, () => {
  server.removeListener('error', onListenError);
  const PORT = server.address().port;
  if (process.connected) process.send({type:'server-ready',port:server.address().port}, () => {});
  console.log('');
  console.log('  ╔══════════════════════════════════════════╗');
  console.log('  ║        🎮  Mew HUD v2.0  🎮            ║');
  console.log('  ╠══════════════════════════════════════════╣');
  console.log(`  ║  HTTP Server:   http://localhost:${PORT}      ║`);
  console.log(`  ║  GSI Endpoint:  POST /gsi              ║`);
  console.log(`  ║  WebSocket:     ws://localhost:${PORT}/ws    ║`);
  console.log(`  ║  HUD Overlay:   /10card.html           ║`);
  console.log(`  ║  Setup (一键):  /setup                 ║`);
  console.log(`  ║  Status:        /api/status            ║`);
  console.log(`  ║  Static Dir:    ${HUD_DIR}  ║`);
  console.log('  ╠══════════════════════════════════════════╣');
  console.log(`  ║  Update Rate:   ${UPDATE_RATE_MS}ms                    ║`);
  console.log(`  ║  Module:        CommonJS                ║`);
  console.log('  ╚══════════════════════════════════════════╝');
  console.log('');
  console.log('[MewHUD] Waiting for CS2 GSI connection...');
  console.log('[MewHUD] Start CS2 and enter a match to see data.');
  console.log('');
});

// ─── Graceful Shutdown ──────────────────────────────────────

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[MewHUD] Received ${signal}, shutting down gracefully...`);
  wsBroadcaster.shutdown();
  obsController.shutdown();
  stateManager.destroy();
  server.close(() => {
    console.log('[MewHUD] Server closed. Goodbye!');
    process.exit(0);
  });
  // Force exit after 5s
  setTimeout(() => process.exit(0), 5000);
}

if (process.send) process.once('disconnect', () => shutdown('IPC disconnect'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
