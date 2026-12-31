/**
 * main.js — Mew HUD Electron Main Process
 *
 * Dual-window architecture:
 *   1. Dashboard window (default) — control panel with settings & launch
 *   2. HUD overlay (on demand)  — transparent ghost window for OBS/game
 *
 *   npm start        → Electron app (dashboard + tray)
 *   npm run server   → Standalone server only
 */

const { app, BrowserWindow, Tray, Menu, screen, nativeImage, ipcMain, globalShortcut, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { fork, execFileSync, spawn } = require('child_process');
const { autoUpdater, CancellationToken } = require('electron-updater');
const { createUpdateController } = require('./update-controller');
const { sanitizePublishedInsights } = require('./ai-analysis');

app.setName('Mew HUD');
if (!app.isPackaged) {
  const profile = path.join(__dirname, 'local', 'electron');
  fs.mkdirSync(profile, {recursive:true});
  app.setPath('userData', profile);
}
const waveTitle = 'Mew HUD ' + require('./package.json').version + ' wave';
app.setAppUserModelId('com.mewhud.app');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let dashboardWin = null;
let overlayWin = null;
let tray = null;
let serverProcess = null;
let musicPhase = null;
let musicExpiry = null;

function publishMusicPhase(phase, at = Date.now(), endsAt = null, duration = 0) {
  clearTimeout(musicExpiry);
  const next = ['timeout_ct', 'timeout_t', 'paused'].includes(phase) && Date.now() - at < 36000 ? phase : null;
  if (next) {
    // Observer.cfg allows 30 seconds between unchanged packets in a technical pause.
    musicExpiry = setTimeout(() => publishMusicPhase(null), next === 'paused' ? 36000 : 6500);
  }
  const nextEnd = next && Number.isFinite(endsAt) ? endsAt : null;
  if ((musicPhase?.phase || null) === next && Math.abs((musicPhase?.endsAt || 0) - (nextEnd || 0)) < 180) return;
  musicPhase = next ? { phase: next, endsAt: nextEnd, duration } : null;
  if (dashboardWin && !dashboardWin.isDestroyed()) dashboardWin.webContents.send('music-phase', musicPhase);
}
let activeHudShortcut = null;
let activeStatsBoardShortcut = null;
let activeTeamSwapShortcut = null;
let activeTipsQuickSendShortcut = null;
let activeMapBarShortcut = null;
let activeLive2dInteractionLockShortcut = null;
let live2dInteractionLocked = false;
let tipsQuickSendPayload = [];
let tipsQuickSendBusy = false;
let isQuitting = false;
let dashboardWindowReady = false;
let dashboardRendererReady = false;
let dashboardRevealTimer = null;
let introExportJob = null;
let userRequestedQuit = false;
let updateStartupTimer;

function setupAutoUpdater() {
  const { readJson, writeJsonAtomic } = require('./runtime-paths');
  const file = path.join(app.getPath('userData'), 'update-preferences.json');
  let preferences = {}, readFailure;
  try { preferences = readJson(file, {}); }
  catch (error) {
    readFailure = error;
    console.warn('[Updater] Preferences unavailable:', error.message);
  }
  updates = createUpdateController({
    updater: autoUpdater, packaged: app.isPackaged, preferences,
    makeToken: () => new CancellationToken(),
    busy: () => overlayWanted() || airLocked || Boolean(introExportJob),
    publish: status => sendDashboardStatus('update-status', status),
    persist: next => {
      // Do not replace unreadable preferences merely to record a check date.
      if (readFailure) throw readFailure;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeJsonAtomic(file, next);
    },
  });
  if (app.isPackaged) updateStartupTimer = setTimeout(() => { void updates.startup(); }, 5000);
}

function requestFullQuit() {
  userRequestedQuit = true;
  app.quit();
}

function configureRuntimePaths() {
  process.env.UMA_HUD_RESOURCE_DIR = app.isPackaged
    ? path.join(process.resourcesPath, 'uma-resources')
    : __dirname;
  process.env.UMA_HUD_DATA_DIR = app.isPackaged ? app.getPath('userData') : path.join(__dirname, 'local', 'data');

  if (app.isPackaged) {
    const dataDir = process.env.UMA_HUD_DATA_DIR;
    const appDataDir = app.getPath('appData');
    const legacyDirs = ['UMA WATCH', 'Uma HUD', 'uma-hud']
      .map((name) => path.join(appDataDir, name))
      .filter((candidate) => path.resolve(candidate) !== path.resolve(dataDir));
    const copyMissing = (source, destination) => {
      if (!fs.existsSync(source)) return;
      if (fs.statSync(source).isDirectory()) {
        fs.mkdirSync(destination, { recursive: true });
        for (const entry of fs.readdirSync(source)) {
          copyMissing(path.join(source, entry), path.join(destination, entry));
        }
      } else if (!fs.existsSync(destination)) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(source, destination);
      }
    };
    for (const legacyDir of legacyDirs) {
      for (const entry of ['config.json', 'players.json', 'teams.json', 'match.json', 'matches.json', 'player-photos', 'team-logos']) {
        copyMissing(path.join(legacyDir, entry), path.join(dataDir, entry));
      }
    }
  }

  require('./runtime-paths').ensureDataLayout();
}

// ═══════════════════════════════════════════════════════════════
// GSI Server (child process)
// ═══════════════════════════════════════════════════════════════

let serverReady = false;
let serverPort = 0;
let restartTimer = null;
let restartAttempts = 0;
function sendDashboardStatus(channel, value) {
  if (dashboardWin && !dashboardWin.isDestroyed() && !dashboardWin.webContents.isDestroyed()) {
    dashboardWin.webContents.send(channel, value);
  }
}
function startServer() {
  if (serverProcess || isQuitting) return;
  clearTimeout(restartTimer);
  restartTimer = null;
  const serverPath = path.join(__dirname, 'server.js');
  let child;
  try {
    child = serverProcess = fork(serverPath, [], {
      stdio: 'pipe',
      env: { ...process.env, ELECTRON_RUN: '1', ELECTRON_RUN_AS_NODE: '1' },
    });
  } catch (error) {
    console.error('[Server] Launch failed:', error.message);
    sendDashboardStatus('server-status', { running: false });
    overlayServerChanged(false);
    return;
  }
  let portBusy = false;

  child.stdout.on('data', (data) => {
    const msg = data.toString().trim();
    console.log(`[Server] ${msg}`);
    sendDashboardStatus('server-log', msg);
  });

  child.stderr.on('data', (data) => {
    const msg = data.toString().trim();
    console.error(`[Server] ${msg}`);
    sendDashboardStatus('server-log', `⚠ ${msg}`);
  });

  const startedAt = Date.now();
  function onServerExit(code) {
    if (child !== serverProcess) return;
    if (!isQuitting) noteDeskIssue(portBusy?'服务端口被占用':'本地服务退出');
    const wasReady = serverReady;
    serverReady = false;
    publishMusicPhase(null);
    console.log(`[Server] exited (code ${code})`);
    serverProcess = null;
    sendDashboardStatus('server-status', { running: false });
    // Never retry bind/startup failures or a requested shutdown.
    if (isQuitting) return;
    if (!wasReady || code === 0) return overlayServerChanged(false, portBusy);
    if (Date.now() - startedAt > 60000) restartAttempts = 0;
    if (restartAttempts >= 3) return overlayServerChanged(false);
    restartTimer = setTimeout(startServer, 1000 * (2 ** restartAttempts++));
    overlayServerChanged(true);
  }
  child.once('exit', onServerExit);
  child.once('close', onServerExit); // Spawn failure may emit close without exit.

  child.on('message', (msg) => {
    if (child !== serverProcess || isQuitting) return;
    if (msg?.type === 'server-start-failed') {
      portBusy = msg.code === 'EADDRINUSE';
    } else if (msg?.type === 'server-ready') {
      serverPort = msg.port;
      serverReady = true;
      overlayServerChanged(false);
      sendDashboardStatus('server-status', { running: true });
    } else if (msg?.type === 'music-phase') {
      publishMusicPhase(msg.phase, msg.at, msg.endsAt, msg.duration);
    } else if (msg && msg.type === 'reload-overlay') {
      console.log('[Overlay] Reload requested via API');
      reloadOverlay();
    }
  });

  child.on('error', (err) => {
    console.error('[Server] Failed:', err.message);
    // IPC send failures do not imply that the server exited.
    // Wait for exit or close before releasing the process.
  });
}

function stopServer() {
  clearTimeout(restartTimer);
  serverReady = false;
  const child = serverProcess;
  serverProcess = null;
  if (!child) return;
  try { if (child.connected) child.disconnect(); } catch {}
  if (process.platform === 'win32' && child.pid) {
    try {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
      killer.once('error', error => console.warn('[Server] Could not terminate child tree:', error.message));
      killer.unref();
    } catch (error) {
      console.warn('[Server] Could not terminate child tree:', error.message);
    }
  } else {
    try { child.kill('SIGTERM'); } catch {}
  }
}

// ═══════════════════════════════════════════════════════════════
// Tray Icon
// ═══════════════════════════════════════════════════════════════

function createTrayIcon() {
  const fs = require('fs');
  const small = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon-16.png'));
  if (!small.isEmpty()) return small;
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  if (fs.existsSync(iconPath)) {
    return nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  }

  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) + 0.5, y = Math.floor(i / size) + 0.5;
    const dx = x - 7.5, dy = y - 7.5;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const off = i << 2;
    if (dist <= 6.8) {
      buf[off] = 0x26; buf[off + 1] = 0x78; buf[off + 2] = 0xFD; buf[off + 3] = 0xFF;
    } else if (dist <= 7.5) {
      const a = Math.round(255 * (7.5 - dist) / 0.7);
      buf[off] = 0x26; buf[off + 1] = 0x78; buf[off + 2] = 0xFD;
      buf[off + 3] = Math.max(0, Math.min(255, a));
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

function createTray() {
  if (tray) { tray.destroy(); tray = null; }
  tray = new Tray(createTrayIcon());
  tray.setToolTip(waveTitle);
  tray.setContextMenu(buildTrayMenu());
  tray.on('double-click', () => { createDashboard(); });
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: desktopText('打开主控台'), click: () => { createDashboard(); } },
    { type: 'separator' },
    {
      label: desktopText('HUD 覆盖层'),
      type: 'checkbox',
      checked: overlayWanted(),
      enabled: !airLocked || !overlayWanted(),
      click: toggleOverlay,
    },
    { label: desktopText('重新加载 HUD'), enabled: !airLocked, click: () => { if (overlayWanted()) reloadOverlay(); } },
    { type: 'separator' },
    { label: desktopText('退出'), enabled: !airLocked, click: requestFullQuit },
  ]);

}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildTrayMenu());
}

// ═══════════════════════════════════════════════════════════════
// Dashboard Window (Control Panel)
// ═══════════════════════════════════════════════════════════════

function revealDashboard(force = false) {
  if (!dashboardWin || dashboardWin.isDestroyed()) return;
  if (!force && (!dashboardWindowReady || !dashboardRendererReady)) return;

  if (dashboardRevealTimer) {
    clearTimeout(dashboardRevealTimer);
    dashboardRevealTimer = null;
  }
  if (dashboardWin._hiddenByUser && !force) return;
  if (dashboardWin.isVisible() && !force) return;
  dashboardWin._hiddenByUser = false;
  const win = dashboardWin;
  win.show();
  win.focus();
  // Windows may consume the first show request when started hidden.
  if (!win.isVisible()) setTimeout(() => {
    if (win !== dashboardWin || isQuitting || win.isDestroyed() || win._hiddenByUser ||
        win._retryLoad || win.isVisible() || win.isMinimized()) return;
    win.showInactive();
  }, 200);
  dashboardWin.webContents.send('server-status', { running: serverReady });
  dashboardWin.webContents.send('hud-status', overlayStatus());
}

// The renderer bridge and regular links share the same browser destinations.
const dashboardLinks = new Set([
  'https://space.bilibili.com/351008262',
  'https://pan.quark.cn/s/010aade0407e',
  'https://github.com/Currenchan1115/Mew-HUD',
  'https://github.com/Currenchan1115/Mew-HUD/releases',
]);
const overviewHosts = new Set(['www.hltv.org', 'sb6657.cn']);

async function openDashboardLink(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const destination = url.href.replace(/\/$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        (!overviewHosts.has(url.hostname) && !dashboardLinks.has(destination))) {
      return { success: false, error: desktopText('不允许打开此链接') };
    }
    await shell.openExternal(url.href);
    return { success: true };
  } catch (error) {
    return { success: false, error: desktopFailure('无法打开链接', error) };
  }
}

function routeDashboardLinks(win) {
  // Keep link navigation outside the control window, even without the preload bridge.
  win.webContents.setWindowOpenHandler(({url}) => {
    void openDashboardLink(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!/^https?:/i.test(url)) return;
    event.preventDefault();
    void openDashboardLink(url);
  });
}

function createDashboard() {
  if (dashboardWin) {
    dashboardWin._hiddenByUser = false;
    if (dashboardWin._retryLoad) return dashboardWin._retryLoad();
    if (dashboardWin.isMinimized()) dashboardWin.restore();
    revealDashboard(true);
    return;
  }

  dashboardWindowReady = false;
  dashboardRendererReady = false;

  const fs = require('fs');
  const display = screen.getPrimaryDisplay();
  const { x, y, width: sw, height: sh } = display.workArea;
  const width = Math.min(1320, Math.max(720, sw - 80));
  const height = Math.min(860, Math.max(520, sh - 80));

  dashboardWin = new BrowserWindow({
    width,
    height,
    minWidth: 720,
    minHeight: 520,
    x: x + Math.round((sw - width) / 2),
    y: y + Math.round((sh - height) / 2),
    title: waveTitle,
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#080907',
    frame: false,
    roundedCorners: true,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const dashboardEntry = path.join(__dirname, 'cs-hud-config', 'dist', 'index.html');
  const fallbackEntry = path.join(__dirname, 'hud', 'dashboard.html');
  const entry = fs.existsSync(dashboardEntry) ? dashboardEntry : fallbackEntry;

  const win = dashboardWin;
  let attempt = 0, generation = 0, stable, retry;
  const current = () => !isQuitting && dashboardWin === win && !win.isDestroyed();
  function failed(reason) {
    if (!current() || retry || win._retryLoad) return;
    generation++;
    clearTimeout(stable);
    clearTimeout(dashboardRevealTimer);
    dashboardRendererReady = false;
    console.error('[Dashboard]', reason);
    if (++attempt <= 2) {
      retry = setTimeout(load, 750 * attempt);
      return;
    }
    win.hide();
    win._retryLoad = () => {
      win._retryLoad = null;
      attempt = 0;
      load();
    };
    if (win._hiddenByUser) return;
    dialog.showMessageBox({
      type:'warning', title:waveTitle, message:desktopText('管理台无法显示'),
      detail:desktopText('{0}。稍后可从托盘重新打开管理台。', desktopText(reason)),
      buttons:[desktopText('重新加载'),desktopText('收起到托盘')], cancelId:1
    }).then(({response}) => {
      if (current() && win._retryLoad && response === 0) win._retryLoad();
    }).catch(console.warn);
  }
  function load() {
    retry = null;
    if (!current()) return;
    const token = ++generation;
    dashboardRevealTimer = setTimeout(async () => {
      if (!current() || token !== generation || dashboardRendererReady) return;
      // Fonts and images can hang even though the controls are usable.
      const probe = win.webContents.executeJavaScript(
        "!!document.querySelector('#root button, #root input')"
      ).catch(() => false);
      const ready = await Promise.race([probe, new Promise(resolve => setTimeout(()=>resolve(false),1500))]);
      if (!current() || token !== generation || dashboardRendererReady) return;
      if (!ready) return failed('管理台初始化超时');
      win._markReady();
    }, 15000);
    win.loadFile(entry).then(() => {
      if (!current() || token !== generation) return;
      dashboardWindowReady = true;
      if (entry === fallbackEntry) win._markReady();
      else revealDashboard();
    }, () => {
      if (token === generation) failed('无法读取管理台文件');
    });
  }
  win._markReady = () => {
    if (!current() || retry || win._retryLoad || dashboardRendererReady) return;
    dashboardRendererReady = true;
    clearTimeout(stable);
    stable = setTimeout(() => { attempt = 0; }, 30000);
    revealDashboard();
  };
  win.webContents.on('render-process-gone', () => failed('管理台渲染进程已退出'));
  load();
  dashboardWin.setMenuBarVisibility(false);
  routeDashboardLinks(win);

  const publishMaximizedState = () => {
    if (!dashboardWin || dashboardWin.isDestroyed()) return;
    dashboardWin.webContents.send('window-maximized-changed', dashboardWin.isMaximized());
  };
  dashboardWin.on('maximize', publishMaximizedState);
  dashboardWin.on('unmaximize', publishMaximizedState);

  dashboardWin.once('ready-to-show', () => {
    dashboardWindowReady = true;
    revealDashboard();
  });

  dashboardWin.on('close', (event) => {
    if (isQuitting) return;
    if (airLocked) {event.preventDefault();dashboardWin._hiddenByUser=true;dashboardWin.hide();return;}
    const closeAction = require('./config').loadConfig().application?.closeAction;
    if (closeAction === 'quit') {
      event.preventDefault();
      // Exit after the cancelled close event has unwound, so the installer gets a clean quit.
      setImmediate(() => { if (!isQuitting && !airLocked) requestFullQuit(); });
      return;
    }
    event.preventDefault();
    dashboardWin._hiddenByUser = true;
    dashboardWin.hide();
  });

  dashboardWin.on('closed', () => {
    clearTimeout(stable);
    clearTimeout(retry);
    if (dashboardRevealTimer) clearTimeout(dashboardRevealTimer);
    dashboardRevealTimer = null;
    dashboardWindowReady = false;
    dashboardRendererReady = false;
    dashboardWin = null;
  });
}

let overlayPhase = 'closed';
let updates = null;
let airLocked = false;
const deskIssues = [];
function noteDeskIssue(message) {
  if (!message || (deskIssues[0]?.message === message && Date.now() - deskIssues[0].at < 5000)) return;
  deskIssues.unshift({message, at:Date.now()});
  deskIssues.length = Math.min(deskIssues.length, 6);
}

let overlayReason = '';

// Keep diagnostic keys stable for logs and retries. Translate only at UI boundaries.
function desktopText(key, ...values) {
  if (!key) return key;
  const language = require('./config').loadConfig?.()?.application?.language;
  const index = ['en', 'ja', 'ru', 'fr'].indexOf(language);
  const template = index < 0 ? key : require('./desktop-i18n.json')[key]?.[index] || key;
  return template.replace(/\{(\d+)\}/g, (token, n) => values[n] ?? token);
}
function desktopFailure(key, error) {
  const text = desktopText(key);
  return error?.message ? text + ' · ' + error.message : text;
}

let overlayRevision = 0;
let overlayFailures = 0;
let overlayTimer, stableTimer, hangTimer;

function overlayWanted() {
  return overlayPhase !== 'closed' && overlayPhase !== 'failed';
}
function isOverlayRunning() {
  return overlayPhase === 'running' && !!overlayWin && !overlayWin.isDestroyed();
}
function overlayStatus() {
  return { running: isOverlayRunning(), phase: overlayPhase, reason: desktopText(overlayReason),
    revision: overlayRevision, waiting: !!overlayWin?._waiting, audioOnly: !!overlayWin?._umaAudioOnly };
}
function setOverlayPhase(phase, reason = '') {
  overlayPhase = phase;
  overlayReason = reason;
  if (phase === 'failed' || phase === 'recovering') noteDeskIssue(reason);
  overlayRevision++;
  console.log('[Overlay]', phase, reason);
  // Only lifecycle events, never player data or the contents of incoming packets.
  try {
    const file = path.join(app.getPath('userData'), 'overlay.log');
    const line = [new Date().toISOString(), phase, reason].join(' ') + '\n';
    const rotate = fs.existsSync(file) && fs.statSync(file).size > 128 * 1024;
    fs.writeFileSync(file, line, { flag: rotate ? 'w' : 'a' });
  } catch { /* A read-only profile must still be able to display the HUD. */ }
  sendDashboardStatus('hud-status', overlayStatus());
  updateTrayMenu();
  updates?.activityChanged();
}
function disposeOverlay() {
  clearTimeout(overlayTimer);
  clearTimeout(stableTimer);
  clearTimeout(hangTimer);
  const win = overlayWin;
  overlayWin = null;
  if (win && !win.isDestroyed()) win.destroy();
}
function recoverOverlay(reason) {
  if (!overlayWanted() || isQuitting) return;
  disposeOverlay();
  if (++overlayFailures > 3) return setOverlayPhase('failed', reason);
  setOverlayPhase('recovering', reason);
  overlayTimer = setTimeout(openOverlayWindow, 500 * 2 ** (overlayFailures - 1));
}
function overlayServerChanged(restarting, portBusy = false) {
  if (!overlayWanted() || isQuitting) return;
  disposeOverlay();
  if (serverReady) return openOverlayWindow();
  if (!restarting) return setOverlayPhase('failed', portBusy ? '本地服务端口被占用' : '本地服务已停止');
  setOverlayPhase('recovering', '正在重启本地服务');
  waitForServer();
}
function waitForServer() {
  overlayTimer = setTimeout(() => {
    if (serverReady || !overlayWanted()) return;
    setOverlayPhase('failed', '等待本地服务超时');
    if (serverProcess) serverProcess.kill();
  }, 16000);
}
function getOverlayBounds() {
  return screen.getPrimaryDisplay().bounds;
}
function syncOverlayBounds() {
  if (!isOverlayRunning() || overlayWin._umaAudioOnly) return;
  try {
    overlayWin.setBounds(getOverlayBounds(), false);
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    if (!overlayWin.isVisible()) overlayWin.showInactive();
  } catch { recoverOverlay('无法恢复覆盖层窗口'); }
}
function createOverlay() {
  if (overlayWanted() || isQuitting) return;
  overlayFailures = 0;
  setOverlayPhase('opening');
  if (serverReady) return openOverlayWindow();
  waitForServer();
  if (!serverProcess && !restartTimer) {
    restartAttempts = 0;
    startServer();
  }
}
function openOverlayWindow() {
  if (isQuitting || !overlayWanted() || overlayWin || !serverReady) return;
  clearTimeout(overlayTimer);
  try { buildOverlayWindow(); }
  catch (error) {
    console.error('[Overlay]', error.message);
    recoverOverlay('无法创建覆盖层窗口');
  }
}
function buildOverlayWindow() {
  const { reloadConfig } = require('./config');
  const cfg = reloadConfig();
  const hudStyle = (cfg.hud && cfg.hud.hudStyle) || 'md3';
  const sideCardLayout = (cfg.hud && cfg.hud.sideCardLayout) || 'horizontal';
  const playgroundAvailable = !app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'uma-no-playground.flag'));
  const classicAvailable = !app.isPackaged || fs.existsSync(path.join(process.resourcesPath, 'uma-resources', 'hud', '10card.html'));
  const live2dOnlyEnabled = playgroundAvailable && cfg.playground?.live2dOnlyEnabled === true;
  const soloHudEnabled = playgroundAvailable && !live2dOnlyEnabled && (cfg.playground?.soloHudEnabled === true || hudStyle === 'solo-gemini');
  const killSoundOnlyEnabled = playgroundAvailable && !soloHudEnabled && !live2dOnlyEnabled && cfg.playground?.killSoundOnlyEnabled === true;
  const hudFile = live2dOnlyEnabled || soloHudEnabled
    ? 'solo-gemini.html'
    : killSoundOnlyEnabled
      ? 'solo-kill-audio.html'
      : hudStyle === 'classic' && classicAvailable
      ? '10card.html'
      : '10card-md3.html';
  const port = serverPort;
  const overlayUrl = 'http://127.0.0.1:' + port + '/' + hudFile + '?overlay=1&sideCardLayout=' + encodeURIComponent(sideCardLayout);
  const bounds = getOverlayBounds();
  const windowBounds = killSoundOnlyEnabled
    ? { x: bounds.x, y: bounds.y, width: 1, height: 1 }
    : bounds;

  console.log('[Overlay] Loading HUD:', overlayUrl);

  const win = new BrowserWindow({
    ...windowBounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: live2dOnlyEnabled,
    show: false,
    hasShadow: false,
    thickFrame: false,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  overlayWin = win;
  win._umaAudioOnly = killSoundOnlyEnabled;
  win._umaInteractive = live2dOnlyEnabled;
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setContentProtection(false);

  const current = () => win === overlayWin && !win.isDestroyed();
  let loaded = false;
  let initialized = hudFile !== '10card-md3.html';
  function watch(reason) {
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => { if (current()) recoverOverlay(reason); }, 12000);
  }
  function showReady() {
    if (!current() || !loaded || !initialized || isOverlayRunning()) return;
    clearTimeout(overlayTimer);
    if (live2dOnlyEnabled && live2dInteractionLocked) {
      win.setIgnoreMouseEvents(true, { forward: true });
      win.webContents.executeJavaScript(
        'window.MewSoloLive2D && window.MewSoloLive2D.setInteractionLock(true)'
      ).catch((error) => console.warn('[Live2D Interaction] Restore failed:', error.message));
    }
    try {
      if (!killSoundOnlyEnabled) {
        win.setBounds(getOverlayBounds(), false);
        win.showInactive();
        if (!win.isVisible()) return recoverOverlay('覆盖层窗口不可见');
      }
    } catch { return recoverOverlay('覆盖层显示失败'); }
    setOverlayPhase('running');
    stableTimer = setTimeout(() => { if (current()) overlayFailures = 0; }, 30000);
  }
  win._reportHud = state => {
    if (!current() || hudFile !== '10card-md3.html') return;
    if (state === 'ready' || state === 'waiting') {
      const wasRunning = isOverlayRunning();
      win._waiting = state === 'waiting';
      if (wasRunning) return setOverlayPhase('running');
      initialized = true;
      showReady();
    } else if (state === 'error') {
      recoverOverlay('HUD 初始化失败');
    } else if (state === 'offline' && initialized) {
      initialized = false;
      clearTimeout(stableTimer);
      setOverlayPhase('recovering', '数据连接中断');
      watch('数据重连超时');
    }
  };
  win.webContents.on('render-process-gone', () => {
    if (current()) recoverOverlay('覆盖层渲染进程已退出');
  });
  win.on('unresponsive', () => {
    if (!current()) return;
    clearTimeout(hangTimer);
    hangTimer = setTimeout(() => { if (current()) recoverOverlay('覆盖层无响应'); }, 8000);
  });
  win.on('responsive', () => { if (current()) clearTimeout(hangTimer); });
  win.on('closed', () => {
    if (overlayWin === win) recoverOverlay('覆盖层意外关闭');
  });
  watch('页面加载超时');
  win.loadURL(overlayUrl).then(() => {
    if (!current()) return;
    loaded = true;
    watch('未收到 HUD 初始化数据');
    showReady();
  }, () => { if (current()) recoverOverlay('无法加载 HUD 页面'); });
}

function closeOverlay() {
  disposeOverlay();
  setOverlayPhase('closed');
}
function reloadOverlay() {
  if (airLocked) return;
  closeOverlay();
  createOverlay();
}
function toggleOverlay() {
  if (airLocked && overlayWanted()) return;
  if (overlayWanted()) closeOverlay();
  else createOverlay();
}

const matchKeys = new Set();
function registerMatchKeys() {
  for (const id of [7, 8, 9]) {
    const combo = 'Control+' + id;
    const ok = globalShortcut.register(combo, () => {
      if (serverProcess?.connected) serverProcess.send({type:'mew-panel',id});
      else if (isOverlayRunning()) overlayWin.webContents.executeJavaScript(id===7?'window.md3Radar?.toggleSchedule?.()':'window.mewMatch?.toggle(' + id + ')').catch(console.warn);
    });
    if (ok) matchKeys.add(combo);
    else console.warn('[Mew scoreboard] Shortcut unavailable:', combo);
  }
}
function toggleStatsBoard() {
  if (serverProcess && serverProcess.connected) {
    serverProcess.send({ type: 'toggle-stats-board' });
    return;
  }
  if (isOverlayRunning()) {
    overlayWin.webContents.executeJavaScript(
      'window.toggleStatsBoard && window.toggleStatsBoard()'
    ).catch((error) => console.warn('[Stats Board] Toggle failed:', error.message));
  }
}

function toggleMapBar() {
  if (serverProcess && serverProcess.connected) {
    serverProcess.send({ type: 'toggle-map-bar' });
    return;
  }
  if (isOverlayRunning()) {
    overlayWin.webContents.executeJavaScript(
      'window.toggleMapBar && window.toggleMapBar()'
    ).catch((error) => console.warn('[Radar Map Bar] Toggle failed:', error.message));
  }
}

function toggleLive2dInteractionLock() {
  live2dInteractionLocked = !live2dInteractionLocked;
  if (isOverlayRunning() && overlayWin._umaInteractive) {
    overlayWin.setIgnoreMouseEvents(live2dInteractionLocked, { forward: true });
    overlayWin.webContents.executeJavaScript(
      `window.MewSoloLive2D && window.MewSoloLive2D.setInteractionLock(${JSON.stringify(live2dInteractionLocked)})`
    ).catch((error) => console.warn('[Live2D Interaction] Toggle failed:', error.message));
  }
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send('live2d-interaction-lock-changed', { locked: live2dInteractionLocked });
  }
}

function toggleManualTeamNameSwap() {
  const { dataPath } = require('./runtime-paths');
  const configPath = dataPath('config.json');
  try {
    const cfg = fs.existsSync(configPath)
      ? require('./runtime-paths').readJson(configPath, {})
      : {};
    const current = cfg.hud?.manualTeamNameSwap === true
      || (cfg.hud?.manualTeamNameSwap == null && cfg.hud?.fixedTeamPositionsMirrored === true);
    cfg.hud = {
      ...(cfg.hud || {}),
      fixedTeamPositions: current ? cfg.hud?.fixedTeamPositions === true : false,
      manualTeamNameSwap: !current,
      fixedTeamPositionsMirrored: false,
    };
    require('./runtime-paths').writeJsonAtomic(configPath, cfg);
    require('./config').reloadConfig();
    if (serverProcess && serverProcess.connected) serverProcess.send({ type: 'config-updated' });
    if (dashboardWin && !dashboardWin.isDestroyed()) {
      dashboardWin.webContents.send('team-names-swapped', {
        swapped: cfg.hud.manualTeamNameSwap,
      });
    }
  } catch (error) {
    console.warn('[Team Name Swap] Could not update team names:', error.message);
  }
}

function registerHudShortcut(settings) {
  const requested = settings && settings.shortcutEnabled !== false
    ? String(settings.hudToggleShortcut || 'Control+Shift+H').trim()
    : '';

  const previousShortcut = activeHudShortcut;

  if (activeHudShortcut) {
    globalShortcut.unregister(activeHudShortcut);
    activeHudShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };

  const registered = globalShortcut.register(requested, toggleOverlay);
  if (!registered) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleOverlay)) activeHudShortcut = previousShortcut;
    return {
      success: false,
      registered: false,
      accelerator: requested,
      error: desktopText('快捷键 {0} 已被其他程序占用或不可用',requested),
    };
  }
  activeHudShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function registerStatsBoardShortcut(settings) {
  const requested = settings && settings.statsBoardShortcutEnabled !== false
    ? String(settings.statsBoardShortcut || 'CommandOrControl+Shift+D').trim()
    : '';
  const previousShortcut = activeStatsBoardShortcut;

  if (activeStatsBoardShortcut) {
    globalShortcut.unregister(activeStatsBoardShortcut);
    activeStatsBoardShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };
  if (requested === activeHudShortcut) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleStatsBoard)) {
      activeStatsBoardShortcut = previousShortcut;
    }
    return {
      success: false,
      registered: false,
      accelerator: requested,
      error: desktopText('战绩板快捷键不能与 HUD 开关快捷键相同'),
    };
  }

  const registered = globalShortcut.register(requested, toggleStatsBoard);
  if (!registered) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleStatsBoard)) {
      activeStatsBoardShortcut = previousShortcut;
    }
    return {
      success: false,
      registered: false,
      accelerator: requested,
      error: desktopText('战绩板快捷键 {0} 已被其他程序占用或不可用',requested),
    };
  }
  activeStatsBoardShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function registerTeamSwapShortcut(settings) {
  const requested = settings && settings.teamSwapShortcutEnabled !== false
    ? String(settings.teamSwapShortcut || 'CommandOrControl+Shift+S').trim()
    : '';
  const previousShortcut = activeTeamSwapShortcut;

  if (activeTeamSwapShortcut) {
    globalShortcut.unregister(activeTeamSwapShortcut);
    activeTeamSwapShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };
  if (requested === activeHudShortcut || requested === activeStatsBoardShortcut) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleManualTeamNameSwap)) {
      activeTeamSwapShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('交换战队名快捷键不能与其他快捷键相同') };
  }
  if (!globalShortcut.register(requested, toggleManualTeamNameSwap)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleManualTeamNameSwap)) {
      activeTeamSwapShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('交换战队名快捷键 {0} 已被其他程序占用或不可用',requested) };
  }
  activeTeamSwapShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function publishTipsQuickSendStatus(status) {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send('tips-quick-send-status', status);
  }
}

async function publishSelectedTips() {
  if (tipsQuickSendBusy) return;
  if (!tipsQuickSendPayload.length) {
    publishTipsQuickSendStatus({ state: 'error', error: desktopText('请先在 Tips 播单中勾选稿件') });
    return;
  }
  tipsQuickSendBusy = true;
  try {
    const { loadConfig } = require('./config');
    const port = loadConfig().server?.port || 3000;
    const batch = tipsQuickSendPayload;
    const response = await fetch(`http://127.0.0.1:${port}/api/ai-analysis/publish`, {
      signal: AbortSignal.timeout(4500),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ insights: batch }),
    });
    if (response.status === 409) {
      const reason = await response.text();
      throw new Error(desktopText(reason === '待播队列已满' ? reason : '请先连接 HUD 画面'));
    }
    if (!response.ok) throw new Error(desktopText('Tips 发送失败') + ' (' + response.status + ')');
    const result = await response.json();
    publishTipsQuickSendStatus({ state: 'sent', count: Number(result?.published) || batch.length });
  } catch (error) {
    publishTipsQuickSendStatus({ state: 'error', error: error?.name === 'TimeoutError' ? desktopText('Tips 发送超时') : error?.name === 'TypeError' ? desktopText('本地服务未连接') : error?.message || desktopText('Tips 发送失败') });
  } finally {
    tipsQuickSendBusy = false;
  }
}

function registerTipsQuickSendShortcut(settings) {
  const requested = settings && settings.tipsQuickSendShortcutEnabled !== false
    ? String(settings.tipsQuickSendShortcut || 'CommandOrControl+Shift+T').trim()
    : '';
  const previousShortcut = activeTipsQuickSendShortcut;

  if (activeTipsQuickSendShortcut) {
    globalShortcut.unregister(activeTipsQuickSendShortcut);
    activeTipsQuickSendShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };
  if ([activeHudShortcut, activeStatsBoardShortcut, activeTeamSwapShortcut].includes(requested)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, () => void publishSelectedTips())) {
      activeTipsQuickSendShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('Tips 快捷发送键不能与其他快捷键相同') };
  }
  if (!globalShortcut.register(requested, () => void publishSelectedTips())) {
    if (previousShortcut && globalShortcut.register(previousShortcut, () => void publishSelectedTips())) {
      activeTipsQuickSendShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('Tips 快捷发送键 {0} 已被其他程序占用或不可用',requested) };
  }
  activeTipsQuickSendShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function registerMapBarShortcut(settings) {
  const requested = settings && settings.mapBarShortcutEnabled !== false
    ? String(settings.mapBarShortcut || 'CommandOrControl+Shift+M').trim()
    : '';
  const previousShortcut = activeMapBarShortcut;

  if (activeMapBarShortcut) {
    globalShortcut.unregister(activeMapBarShortcut);
    activeMapBarShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };
  if ([activeHudShortcut, activeStatsBoardShortcut, activeTeamSwapShortcut, activeTipsQuickSendShortcut].includes(requested)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleMapBar)) {
      activeMapBarShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('地图栏快捷键不能与其他快捷键相同') };
  }
  if (!globalShortcut.register(requested, toggleMapBar)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleMapBar)) {
      activeMapBarShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('地图栏快捷键 {0} 已被其他程序占用或不可用',requested) };
  }
  activeMapBarShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function registerLive2dInteractionLockShortcut(settings) {
  const requested = settings && settings.live2dInteractionLockShortcutEnabled !== false
    ? String(settings.live2dInteractionLockShortcut || 'CommandOrControl+Shift+L').trim()
    : '';
  const previousShortcut = activeLive2dInteractionLockShortcut;

  if (activeLive2dInteractionLockShortcut) {
    globalShortcut.unregister(activeLive2dInteractionLockShortcut);
    activeLive2dInteractionLockShortcut = null;
  }
  if (!requested) return { success: true, registered: false, accelerator: '' };
  if ([activeHudShortcut, activeStatsBoardShortcut, activeTeamSwapShortcut, activeTipsQuickSendShortcut, activeMapBarShortcut].includes(requested)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleLive2dInteractionLock)) {
      activeLive2dInteractionLockShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('Live2D 锁定快捷键不能与其他快捷键相同') };
  }
  if (!globalShortcut.register(requested, toggleLive2dInteractionLock)) {
    if (previousShortcut && globalShortcut.register(previousShortcut, toggleLive2dInteractionLock)) {
      activeLive2dInteractionLockShortcut = previousShortcut;
    }
    return { success: false, registered: false, accelerator: requested, error: desktopText('Live2D 锁定快捷键 {0} 已被其他程序占用或不可用',requested) };
  }
  activeLive2dInteractionLockShortcut = requested;
  return { success: true, registered: true, accelerator: requested };
}

function getDashboardBackgroundData() {
  const fs = require('fs');
  const cfg = require('./config').loadConfig();
  const imagePath = cfg.appearance && cfg.appearance.dashboardBackground;
  if (!imagePath || !fs.existsSync(imagePath)) return { dataUrl: '', path: imagePath || '' };
  try {
    const ext = path.extname(imagePath).toLowerCase();
    const mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' })[ext];
    if (!mime) return { dataUrl: '', path: imagePath };
    const stat = fs.statSync(imagePath);
    const data = fs.readFileSync(imagePath).toString('base64');
    return { dataUrl: 'data:' + mime + ';base64,' + data, path: imagePath, cacheKey: `${imagePath}:${stat.size}:${Math.trunc(stat.mtimeMs)}` };
  } catch (error) {
    console.warn('[Appearance] Failed to read dashboard background:', error.message);
    return { dataUrl: '', path: imagePath };
  }
}

function imageFileToDataUrl(imagePath) {
  const fs = require('fs');
  if (!imagePath || !fs.existsSync(imagePath)) return { dataUrl: '', path: imagePath || '' };
  try {
    const ext = path.extname(imagePath).toLowerCase();
    const mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.bmp': 'image/bmp' })[ext];
    if (!mime) return { dataUrl: '', path: imagePath };
    const stat = fs.statSync(imagePath);
    return { dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(imagePath).toString('base64'), path: imagePath, cacheKey: `${imagePath}:${stat.size}:${Math.trunc(stat.mtimeMs)}` };
  } catch (error) {
    console.warn('[Appearance] Failed to read wallpaper:', error.message);
    return { dataUrl: '', path: imagePath };
  }
}

function getDesktopBackgroundData() {
  if (process.platform !== 'win32') return { dataUrl: '', path: '' };
  try {
    const output = execFileSync('reg.exe', [
      'query', 'HKCU\\Control Panel\\Desktop', '/v', 'Wallpaper',
    ], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const match = output.match(/Wallpaper\s+REG_SZ\s+(.+)$/im);
    return imageFileToDataUrl(match ? match[1].trim() : '');
  } catch (error) {
    console.warn('[Appearance] Failed to detect desktop wallpaper:', error.message);
    return { dataUrl: '', path: '' };
  }
}
function publishIntroExportProgress(status) {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send('team-intro-export-progress', status);
  }
}

function findFFmpegExecutable() {
  const candidates = [
    process.env.MEW_FFMPEG_PATH,
    path.join(process.resourcesPath || '', 'ffmpeg', 'ffmpeg.exe'),
    path.join(__dirname, 'ffmpeg', 'ffmpeg.exe'),
  ].filter(Boolean);
  return candidates.find(candidate => fs.existsSync(candidate)) || '';
}

async function chooseFFmpegExecutable() {
  const detected = findFFmpegExecutable();
  if (detected) return detected;
  if (!dashboardWin || dashboardWin.isDestroyed()) return '';
  const result = await dialog.showOpenDialog(dashboardWin, {
    title: desktopText('选择 FFmpeg'),
    properties: ['openFile'],
    filters: [{ name: 'FFmpeg', extensions: ['exe'] }],
  });
  const selected = result.canceled ? '' : result.filePaths[0] || '';
  return path.basename(selected).toLowerCase() === 'ffmpeg.exe' ? selected : '';
}

function waitForChildExit(child) {
  return new Promise((resolve, reject) => {
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-12000); });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || desktopText('FFmpeg 退出，代码 {0}',code)));
    });
  });
}

async function writeFrame(stream, buffer) {
  if (stream.write(buffer)) return;
  await new Promise((resolve, reject) => {
    stream.once('drain', resolve);
    stream.once('error', reject);
  });
}

async function waitForIntroReady(exportWindow) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const ready = await exportWindow.webContents.executeJavaScript(
      'Boolean(window.mewTeamIntroExport && window.mewTeamIntroExport.isReady())',
      true,
    ).catch(() => false);
    if (ready) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

async function exportTeamIntroVideo(payload) {
  if (introExportJob) return { success: false, error: desktopText('已有入场动画正在导出') };
  const teamId = String(payload?.teamId || '');
  const teamName = String(payload?.teamName || 'team-intro').trim() || 'team-intro';
  const fps = Number(payload?.fps) === 60 ? 60 : 30;
  const quality = ['compact', 'balanced', 'high'].includes(payload?.quality) ? payload.quality : 'balanced';
  if (!teamId) return { success: false, error: desktopText('请先选择队伍') };

  const ffmpegPath = await chooseFFmpegExecutable();
  if (!ffmpegPath) return { success: false, error: desktopText('未选择可用的 ffmpeg.exe') };
  if (!dashboardWin || dashboardWin.isDestroyed()) return { success: false, error: desktopText('控制台窗口不可用') };

  const safeName = teamName.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 80);
  const saveResult = await dialog.showSaveDialog(dashboardWin, {
    title: desktopText('导出入场动画 MP4'),
    defaultPath: path.join(app.getPath('videos'), `${safeName}-intro.mp4`),
    filters: [{ name: desktopText('MP4 视频'), extensions: ['mp4'] }],
  });
  if (saveResult.canceled || !saveResult.filePath) return { canceled: true };

  const outputPath = saveResult.filePath.toLowerCase().endsWith('.mp4')
    ? saveResult.filePath
    : saveResult.filePath + '.mp4';
  const crf = quality === 'high' ? 16 : quality === 'compact' ? 23 : 19;
  const preset = quality === 'high' ? 'slow' : quality === 'compact' ? 'veryfast' : 'medium';
  const exportWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    show: false,
    useContentSize: true,
    backgroundColor: '#0b0d12',
    webPreferences: {
      backgroundThrottling: false,
      offscreen: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  const job = { window: exportWindow, encoder: null };
  introExportJob = job;
  updates?.activityChanged();
  publishIntroExportProgress({ state: 'preparing', percent: 0 });

  try {
    const url = `http://127.0.0.1:3000/team-intro.html?team=${encodeURIComponent(teamId)}&autoplay=0&loop=0&export=1`;
    await exportWindow.loadURL(url);
    exportWindow.setContentSize(1920, 1080);
    await exportWindow.webContents.executeJavaScript('document.fonts.ready.then(() => true)', true);
    if (!(await waitForIntroReady(exportWindow))) throw new Error(desktopText('入场动画页面未能完成加载'));
    const durationMs = await exportWindow.webContents.executeJavaScript(
      'window.mewTeamIntroExport.getDurationMs()',
      true,
    );
    const totalFrames = Math.max(1, Math.ceil(Number(durationMs) / 1000 * fps));
    const encoder = spawn(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
      '-an', '-c:v', 'libx264', '-preset', preset, '-crf', String(crf),
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath,
    ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    job.encoder = encoder;
    const encoderDone = waitForChildExit(encoder);
    await exportWindow.webContents.executeJavaScript('window.mewTeamIntroExport.play(); true', true);
    const startedAt = Date.now();
    const frameMs = 1000 / fps;

    for (let frame = 0; frame < totalFrames; frame += 1) {
      if (introExportJob !== job) throw new Error(desktopText('导出已取消'));
      const image = await exportWindow.webContents.capturePage({ x: 0, y: 0, width: 1920, height: 1080 });
      if (image.isEmpty()) throw new Error(desktopText('无法获取入场动画画面'));
      await writeFrame(encoder.stdin, image.toJPEG(96));
      if (frame % Math.max(1, Math.floor(fps / 3)) === 0 || frame === totalFrames - 1) {
        publishIntroExportProgress({
          state: 'encoding',
          percent: Math.round((frame + 1) / totalFrames * 100),
          frame: frame + 1,
          totalFrames,
        });
      }
      const remaining = startedAt + (frame + 1) * frameMs - Date.now();
      if (remaining > 1) await new Promise(resolve => setTimeout(resolve, remaining));
    }

    encoder.stdin.end();
    await encoderDone;
    publishIntroExportProgress({ state: 'complete', percent: 100, path: outputPath });
    return { success: true, path: outputPath };
  } catch (error) {
    if (job.encoder && !job.encoder.killed) job.encoder.kill();
    try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
    const message = error?.message || desktopText('MP4 导出失败');
    publishIntroExportProgress({ state: 'error', percent: 0, error: message });
    return { success: false, error: message };
  } finally {
    if (!exportWindow.isDestroyed()) exportWindow.destroy();
    if (introExportJob === job) introExportJob = null;
    updates?.activityChanged();
  }
}

// IPC Handlers - Dashboard to Main Process
// Fonts are copied into the profile, never installed into Windows.
function setupHudFonts() {
  const {dataPath,writeJsonAtomic} = require('./runtime-paths');
  const dir=dataPath('hud-fonts');
  const valid=/^[a-f0-9]{64}\.(ttf|otf|woff2?)$/;
  function handle(channel,fn) {
    ipcMain.handle(channel,(event,...args)=>{
      if (!dashboardWin || event.sender!==dashboardWin.webContents || event.senderFrame!==event.sender.mainFrame)
        throw Error(desktopText('仅管理台可管理字体'));
      return fn(...args);
    });
  }
  handle('hud-font-list',async()=>{
    if(!fs.existsSync(dir))return [];
    const fonts=[];
    for(const id of await fs.promises.readdir(dir)) {
      if(!valid.test(id))continue;
      try {
        const name=JSON.parse(await fs.promises.readFile(path.join(dir,id+'.json'),'utf8')).name;
        if(typeof name==='string') fonts.push({id,name});
      }catch{}
    }
    return fonts;
  });
  handle('hud-font-read',id=>{
    if(typeof id!=='string'||!valid.test(id))throw Error(desktopText('无效字体'));
    return fs.promises.readFile(path.join(dir,id));
  });
  handle('hud-font-add',async (name,bytes)=>{
    if(typeof name!=='string'||!(bytes instanceof Uint8Array)||bytes.length>24*1024*1024)throw Error(desktopText('无效字体'));
    const data=Buffer.from(bytes);
    const ext=new Map([['00010000','ttf'],['74727565','ttf'],['4f54544f','otf'],['774f4646','woff'],['774f4632','woff2']]).get(data.subarray(0,4).toString('hex'));
    if(!ext)throw Error(desktopText('不支持的字体格式'));
    const id=require('node:crypto').createHash('sha256').update(data).digest('hex')+'.'+ext;
    name=name.replace(/\.(woff2?|otf|ttf)$/i,'').trim().slice(0,90)||desktopText('自定义字体');
    await fs.promises.mkdir(dir,{recursive:true});
    const target=path.join(dir,id);
    if(!fs.existsSync(target)){
      const tmp=target+'.'+require('node:crypto').randomUUID()+'.tmp';
      try { await fs.promises.writeFile(tmp,data); await fs.promises.rename(tmp,target); }
      finally { await fs.promises.unlink(tmp).catch(()=>{}); }
    }
    writeJsonAtomic(target+'.json',{name});
    return {id,name};
  });
}

function setupIPC() {
  setupHudFonts();
  ipcMain.on('overlay-mouse-passthrough', (event, enabled) => {
    if (!overlayWin || overlayWin.isDestroyed() || event.sender !== overlayWin.webContents || !overlayWin._umaInteractive) return;
    overlayWin.setIgnoreMouseEvents(Boolean(enabled), { forward: true });
  });

  ipcMain.handle('get-music-phase', () => musicPhase);
  ipcMain.on('music-awake', (event, awake) => {
    if (event.sender === dashboardWin?.webContents) event.sender.setBackgroundThrottling(!awake);
  });
  ipcMain.on('music-card', (event, card) => {
    if (event.sender !== dashboardWin?.webContents || !serverProcess?.connected) return;
    const data = card && typeof card.title === 'string' ? {
      title: card.title.slice(0, 180), artist: String(card.artist || '').slice(0, 140),
      cover: typeof card.cover === 'string' && card.cover.length < 150000 && /^data:image\/jpeg;base64,/.test(card.cover) ? card.cover : '',
      seconds: Math.min(30, Math.max(3, Number(card.seconds) || 7)),
    } : null;
    serverProcess.send({ type: 'music-card', data });
  });

  ipcMain.on('dashboard-ready', (event) => {
    if (!dashboardWin || dashboardWin.isDestroyed() || event.sender !== dashboardWin.webContents) return;
    dashboardWin._markReady();
  });

  const getDashboardForEvent = (event) => {
    if (!dashboardWin || dashboardWin.isDestroyed() || event.sender !== dashboardWin.webContents) return null;
    return dashboardWin;
  };

  // One local frame of the console only. No desktop access or files on disk.
  let pickingColor = false;
  ipcMain.handle('desk-color-frame', async event => {
    const win = getDashboardForEvent(event);
    if (!win || event.senderFrame !== event.sender.mainFrame || !win.isVisible() || pickingColor) return null;
    pickingColor = true;
    try {
      const image = await win.webContents.capturePage();
      if (image.isEmpty() || win !== dashboardWin || win.isDestroyed()) return null;
      return image.toPNG({ scaleFactor: Math.max(...image.getScaleFactors()) });
    } catch { return null; }
    finally { pickingColor = false; }
  });

  ipcMain.on('window-minimize', (event) => {
    getDashboardForEvent(event)?.minimize();
  });
  ipcMain.on('window-toggle-maximize', (event) => {
    const win = getDashboardForEvent(event);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('window-close', (event) => {
    getDashboardForEvent(event)?.close();
  });
  ipcMain.handle('window-is-maximized', (event) => {
    return getDashboardForEvent(event)?.isMaximized() ?? false;
  });
  ipcMain.handle('open-external', (event, rawUrl) => {
    if (!getDashboardForEvent(event)) return { success: false, error: desktopText('控制台窗口不可用') };
    return openDashboardLink(rawUrl);
  });

  ipcMain.handle('set-tips-quick-send-payload', (event, insights) => {
    if (!getDashboardForEvent(event)) throw new Error(desktopText('控制台窗口不可用'));
    tipsQuickSendPayload = sanitizePublishedInsights(insights);
    return { count: tipsQuickSendPayload.length };
  });

  ipcMain.handle('export-team-intro', async (event, payload) => {
    if (!getDashboardForEvent(event)) return { success: false, error: desktopText('控制台窗口不可用') };
    return exportTeamIntroVideo(payload);
  });

  ipcMain.handle('cancel-team-intro-export', async (event) => {
    if (!getDashboardForEvent(event)) return { success: false };
    const job = introExportJob;
    introExportJob = null;
    if (job?.encoder && !job.encoder.killed) job.encoder.kill();
    if (job?.window && !job.window.isDestroyed()) job.window.destroy();
    publishIntroExportProgress({ state: 'canceled', percent: 0 });
    updates?.activityChanged();
    return { success: true };
  });

  ipcMain.handle('get-update-status', () => updates.snapshot());
  ipcMain.handle('update-action', async (event, action) => {
    if (!getDashboardForEvent(event) || event.senderFrame !== event.sender.mainFrame) {
      return { success: false, error: desktopText('控制台窗口不可用') };
    }
    const result = await updates.action(action);
    if (result.success) return result;
    const message = {
      inactive: '开发模式不执行自动更新', invalid: '当前更新状态不支持此操作',
      busy: airLocked ? '播出已锁定' : '当前更新状态不支持此操作',
      prefs: '设置保存失败', check: '检查更新失败', download: '下载更新失败', install: '更新失败',
    };
    return { success: false, error: desktopText(message[result.error] || '更新失败') };
  });

  // Config
  ipcMain.handle('get-config', async () => {
    const { loadConfig, getClientConfig } = require('./config');
    return { full: loadConfig(), client: getClientConfig() };
  });

  ipcMain.handle('save-config', async (event, updates) => {
    const fs = require('fs');
    const { dataPath } = require('./runtime-paths');
    const configPath = dataPath('config.json');

    try {
      // Startup behavior has a dedicated writer so delayed form autosaves
      // cannot restore a stale value after the user toggles it.
      const safeUpdates = { ...(updates || {}) };
      if (safeUpdates.application) {
        safeUpdates.application = { ...safeUpdates.application };
        delete safeUpdates.application.launchHudOnStartup;
        if (Object.keys(safeUpdates.application).length === 0) {
          delete safeUpdates.application;
        }
      }
      let cfg = {};
      if (fs.existsSync(configPath)) {
        cfg = require('./runtime-paths').readJson(configPath, {});
      }
      const previousApplication = { ...(cfg.application || {}) };
      const nextApplication = safeUpdates.application
        ? { ...previousApplication, ...safeUpdates.application }
        : previousApplication;
      const shortcutChanged = Boolean(safeUpdates.application && (
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'shortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'hudToggleShortcut') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'statsBoardShortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'statsBoardShortcut') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'teamSwapShortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'teamSwapShortcut') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'tipsQuickSendShortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'tipsQuickSendShortcut') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'mapBarShortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'mapBarShortcut') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'live2dInteractionLockShortcutEnabled') ||
        Object.prototype.hasOwnProperty.call(safeUpdates.application, 'live2dInteractionLockShortcut')
      ));
      let shortcutResult = null;
      if (shortcutChanged) {
        const hudShortcutResult = registerHudShortcut(nextApplication);
        if (!hudShortcutResult.success) return hudShortcutResult;
        const statsBoardShortcutResult = registerStatsBoardShortcut(nextApplication);
        if (!statsBoardShortcutResult.success) {
          registerHudShortcut(previousApplication);
          return statsBoardShortcutResult;
        }
        const teamSwapShortcutResult = registerTeamSwapShortcut(nextApplication);
        if (!teamSwapShortcutResult.success) {
          registerHudShortcut(previousApplication);
          registerStatsBoardShortcut(previousApplication);
          return teamSwapShortcutResult;
        }
        const tipsQuickSendShortcutResult = registerTipsQuickSendShortcut(nextApplication);
        if (!tipsQuickSendShortcutResult.success) {
          registerHudShortcut(previousApplication);
          registerStatsBoardShortcut(previousApplication);
          registerTeamSwapShortcut(previousApplication);
          return tipsQuickSendShortcutResult;
        }
        const mapBarShortcutResult = registerMapBarShortcut(nextApplication);
        if (!mapBarShortcutResult.success) {
          registerHudShortcut(previousApplication);
          registerStatsBoardShortcut(previousApplication);
          registerTeamSwapShortcut(previousApplication);
          registerTipsQuickSendShortcut(previousApplication);
          return mapBarShortcutResult;
        }
        const live2dInteractionLockShortcutResult = registerLive2dInteractionLockShortcut(nextApplication);
        if (!live2dInteractionLockShortcutResult.success) {
          registerHudShortcut(previousApplication);
          registerStatsBoardShortcut(previousApplication);
          registerTeamSwapShortcut(previousApplication);
          registerTipsQuickSendShortcut(previousApplication);
          registerMapBarShortcut(previousApplication);
          registerLive2dInteractionLockShortcut(previousApplication);
          return live2dInteractionLockShortcutResult;
        }
        shortcutResult = {
          registered: hudShortcutResult.registered,
          accelerator: hudShortcutResult.accelerator,
          statsBoard: statsBoardShortcutResult,
          teamSwap: teamSwapShortcutResult,
          tipsQuickSend: tipsQuickSendShortcutResult,
          mapBar: mapBarShortcutResult,
          live2dInteractionLock: live2dInteractionLockShortcutResult,
        };
      }

      // Deep merge updates into config
      for (const [key, value] of Object.entries(safeUpdates)) {
        if (typeof value === 'object' && !Array.isArray(value) && cfg[key]) {
          cfg[key] = { ...cfg[key], ...value };
        } else {
          cfg[key] = value;
        }
      }
      require('./runtime-paths').writeJsonAtomic(configPath, cfg);
      // Force config reload on server
      const { reloadConfig } = require('./config');
      reloadConfig();
      if (safeUpdates.application && nextApplication.language !== previousApplication.language) {
        updateTrayMenu();
        sendDashboardStatus('hud-status', overlayStatus());
      }
      if (serverProcess && serverProcess.connected) {
        serverProcess.send({ type: 'config-updated' });
      }
      return { success: true, shortcut: shortcutResult };
    } catch (err) {
      return { success: false, error: desktopFailure('设置保存失败',err) };
    }
  });

  ipcMain.handle('set-launch-hud-on-startup', async (_event, enabled) => {
    const fs = require('fs');
    const { dataPath } = require('./runtime-paths');
    const configPath = dataPath('config.json');

    try {
      const cfg = fs.existsSync(configPath)
        ? require('./runtime-paths').readJson(configPath, {})
        : {};
      cfg.application = {
        ...(cfg.application || {}),
        launchHudOnStartup: enabled === true,
      };
      require('./runtime-paths').writeJsonAtomic(configPath, cfg);
      const { reloadConfig } = require('./config');
      reloadConfig();
      return { success: true };
    } catch (err) {
      return { success: false, error: desktopFailure('启动项设置失败',err) };
    }
  });

  ipcMain.handle('choose-and-install-gsi', async () => {
    if (!dashboardWin) return { success: false, error: desktopText('控制台窗口不可用') };
    const result = await dialog.showOpenDialog(dashboardWin, {
      title: desktopText('选择 CS2.exe'),
      properties: ['openFile'],
      filters: [{ name: 'Counter-Strike 2', extensions: ['exe'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };

    const executable = result.filePaths[0];
    if (path.basename(executable).toLowerCase() !== 'cs2.exe') {
      return { success: false, error: desktopText('请选择 Counter-Strike 2 的 cs2.exe') };
    }

    const fs = require('fs');
    const cfgDirectory = path.resolve(path.dirname(executable), '..', '..', 'csgo', 'cfg');
    const source = require('./runtime-paths').resourcePath('gamestate_integration_observer.cfg');
    if (!fs.existsSync(cfgDirectory)) {
      return { success: false, error: desktopText('无法从该文件定位 CS2 的 cfg 目录') };
    }
    if (!fs.existsSync(source)) {
      return { success: false, error: desktopText('Mew HUD 的 GSI 配置文件缺失') };
    }

    try {
      const destination = path.join(cfgDirectory, 'gamestate_integration_observer.cfg');
      fs.copyFileSync(source, destination);
      return { success: true, path: destination };
    } catch (error) {
      return { success: false, error: desktopFailure('写入 GSI 配置失败',error) };
    }
  });

  ipcMain.handle('choose-dashboard-background', async () => {
    if (!dashboardWin) return { canceled: true };
    const result = await dialog.showOpenDialog(dashboardWin, {
      title: desktopText('选择控制台背景图'),
      properties: ['openFile'],
      filters: [{ name: desktopText('图像文件'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const chosen = result.filePaths[0];
    const stat = require('fs').statSync(chosen);
    if (stat.size > 25 * 1024 * 1024) {
      return { canceled: false, error: desktopText('背景图不能超过 25 MB') };
    }
    const fs = require('fs');
    const ext = path.extname(chosen).toLowerCase();
    const mime = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' })[ext];
    return {
      canceled: false,
      path: chosen,
      name: path.basename(chosen),
      dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(chosen).toString('base64'),
      cacheKey: `${chosen}:${stat.size}:${Math.trunc(stat.mtimeMs)}`,
    };
  });

  ipcMain.handle('save-dashboard-background', async (_event, payload) => {
    const fs = require('fs');
    const { dataPath } = require('./runtime-paths');
    try {
      const image = typeof payload?.image === 'string' ? payload.image : '';
      const match = image.match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return { error: desktopText('仅支持 PNG、JPEG、WebP 或 GIF 图片') };
      const buffer = Buffer.from(match[2], 'base64');
      if (!buffer.length) return { error: desktopText('背景图片内容为空') };
      if (buffer.length > 25 * 1024 * 1024) return { error: desktopText('背景图不能超过 25 MB') };
      const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
      const storedPath = dataPath(`dashboard-background.${extension}`);
      fs.writeFileSync(storedPath, buffer);
      const stat = fs.statSync(storedPath);
      return {
        canceled: false,
        path: storedPath,
        name: typeof payload?.name === 'string' && payload.name.trim() ? path.basename(payload.name) : path.basename(storedPath),
        dataUrl: image,
        cacheKey: `${storedPath}:${stat.size}:${Math.trunc(stat.mtimeMs)}`,
      };
    } catch (error) {
      return { error: desktopFailure('背景图片保存失败',error) };
    }
  });

  ipcMain.handle('get-dashboard-background', async () => getDashboardBackgroundData());
  ipcMain.handle('get-desktop-background', async () => getDesktopBackgroundData());

  // Server control
  ipcMain.handle('local-server-port', async () => {
    // Dashboard requests may arrive before the child finishes binding.
    for (let n = 0; n < 40 && !serverReady && serverProcess && !isQuitting; n++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return serverReady ? serverPort : null;
  });
  ipcMain.handle('get-server-status', async () => {
    if (!serverReady) return null;
    try {
      const http = require('http');
      return new Promise((resolve) => {
        const req = http.get('http://127.0.0.1:' + serverPort + '/api/status', (res) => {
          let body = '';
          res.on('data', (d) => body += d);
          res.on('end', () => {
            try { resolve(JSON.parse(body)); } catch (e) { resolve(null); }
          });
        });
        req.on('error', () => resolve(null));
        req.setTimeout(2000, () => { req.destroy(); resolve(null); });
      });
    } catch (e) {
      return null;
    }
  });

  // HUD control
  ipcMain.on('hud-link', (event, state) => {
    if (overlayWin && !overlayWin.isDestroyed() && event.sender === overlayWin.webContents) {
      overlayWin._reportHud?.(state);
    }
  });
  // The preview is the transparent HUD surface only. Never capture the user's desktop.
  let capturingHud = false;
  ipcMain.handle('desk-lock', (event,value)=>{
    if (!dashboardWin || event.sender !== dashboardWin.webContents || typeof value!=='boolean') return false;
    airLocked=value;
    updateTrayMenu();
    updates?.activityChanged();
    return true;
  });
  ipcMain.on('hud-fps', (event,n)=>{
    if (isOverlayRunning() && event.sender===overlayWin.webContents && Number.isFinite(n)) {
      overlayWin._frameSample={fps:Math.round(n),at:Date.now()};
    }
  });
  ipcMain.handle('desk-preview', async event => {
    const win = overlayWin;
    if (!dashboardWin || event.sender !== dashboardWin.webContents || !dashboardWin.isVisible() ||
        capturingHud || !isOverlayRunning() || win._umaAudioOnly || !win.isVisible()) return null;
    capturingHud = true;
    try {
      const image = await win.webContents.capturePage();
      if (image.isEmpty() || win !== overlayWin || !isOverlayRunning()) return null;
      return image.resize({width:800,quality:'good'}).toDataURL();
    } catch { return null; }
    finally { capturingHud = false; }
  });
  ipcMain.handle('desk-cue', async (event,id) => {
    if (!dashboardWin || event.sender !== dashboardWin.webContents || !serverReady ||
        !serverProcess?.connected || ![0,1,6,7,8,9].includes(id)) return false;
    const message = id===0 ? {type:'toggle-stats-board'} :
      id===1 ? {type:'toggle-map-bar'} : {type:'mew-panel',id};
    return new Promise(resolve => {
      try { serverProcess.send(message, error=>resolve(!error)); }
      catch { resolve(false); }
    });
  });
  ipcMain.handle('get-hud-status', async () => ({
    ...overlayStatus(),
    issues: deskIssues.map(issue=>({...issue,message:desktopText(issue.message)})), locked:airLocked,
    fps: isOverlayRunning() && Date.now()-overlayWin._frameSample?.at<4000 ? overlayWin._frameSample.fps : null,
    bounds: isOverlayRunning() ? overlayWin.getBounds() : null,
  }));
  ipcMain.handle('launch-hud', async () => {
    try {
      createOverlay();
      return { success: true };
    } catch (error) {
      console.error('[Overlay] Launch failed:', error);
      return { success: false, error: desktopFailure('启动 HUD 失败',error) };
    }
  });

  ipcMain.handle('close-hud', async () => {
    if (airLocked) return {success:false,error:desktopText('播出已锁定')};
    try {
      closeOverlay();
      return { success: true };
    } catch (error) {
      console.error('[Overlay] Close failed:', error);
      return { success: false, error: desktopFailure('关闭 HUD 失败',error) };
    }
  });

  ipcMain.handle('reload-hud', async () => {
    if (airLocked) return {success:false,error:desktopText('播出已锁定')};
    reloadOverlay();
    return { success: true };
  });
}

// ═══════════════════════════════════════════════════════════════
// App Lifecycle
// ═══════════════════════════════════════════════════════════════

app.whenReady().then(() => {
  console.log(waveTitle);

  configureRuntimePaths();
  setupAutoUpdater();
  setupIPC();
  startServer();
  createDashboard();  // Open dashboard first, NOT overlay
  createTray();
  const initialConfig = require('./config').loadConfig();
  const shortcutResult = registerHudShortcut(initialConfig.application || {});
  if (!shortcutResult.success) console.warn('[Shortcut]', shortcutResult.error);
  const statsBoardShortcutResult = registerStatsBoardShortcut(initialConfig.application || {});
  if (!statsBoardShortcutResult.success) console.warn('[Stats Board Shortcut]', statsBoardShortcutResult.error);
  const teamSwapShortcutResult = registerTeamSwapShortcut(initialConfig.application || {});
  if (!teamSwapShortcutResult.success) console.warn('[Team Swap Shortcut]', teamSwapShortcutResult.error);
  const tipsQuickSendShortcutResult = registerTipsQuickSendShortcut(initialConfig.application || {});
  if (!tipsQuickSendShortcutResult.success) console.warn('[Tips Quick Send Shortcut]', tipsQuickSendShortcutResult.error);
  const mapBarShortcutResult = registerMapBarShortcut(initialConfig.application || {});
  if (!mapBarShortcutResult.success) console.warn('[Radar Map Bar Shortcut]', mapBarShortcutResult.error);
  const live2dInteractionLockShortcutResult = registerLive2dInteractionLockShortcut(initialConfig.application || {});
  if (!live2dInteractionLockShortcutResult.success) console.warn('[Live2D Interaction Shortcut]', live2dInteractionLockShortcutResult.error);
  registerMatchKeys();
  if (initialConfig.application && initialConfig.application.launchHudOnStartup) {
    createOverlay();
  }

  screen.on('display-metrics-changed', syncOverlayBounds);
  require('electron').powerMonitor.on('resume', syncOverlayBounds);
  require('electron').powerMonitor.on('unlock-screen', syncOverlayBounds);
  screen.on('display-added', syncOverlayBounds);
  screen.on('display-removed', syncOverlayBounds);

  console.log('Ready. Dashboard open. Use Control Panel to launch HUD.');
  console.log('CS2: Use Borderless Windowed mode.');
});

app.on('window-all-closed', () => { /* tray keeps app alive */ });

app.on('before-quit', () => {
  if (isQuitting) return;
  isQuitting = true;
  clearTimeout(updateStartupTimer);
  updates?.beforeQuit(userRequestedQuit);
  closeOverlay();
  if (introExportJob?.encoder && !introExportJob.encoder.killed) {
    try { introExportJob.encoder.kill(); } catch {}
  }
  if (introExportJob?.window && !introExportJob.window.isDestroyed()) {
    try { introExportJob.window.destroy(); } catch {}
  }
  introExportJob = null;
  stopServer();
  for (const key of matchKeys) globalShortcut.unregister(key);
  if (activeHudShortcut) globalShortcut.unregister(activeHudShortcut);
  if (activeStatsBoardShortcut) globalShortcut.unregister(activeStatsBoardShortcut);
  if (activeTeamSwapShortcut) globalShortcut.unregister(activeTeamSwapShortcut);
  if (activeTipsQuickSendShortcut) globalShortcut.unregister(activeTipsQuickSendShortcut);
  if (activeMapBarShortcut) globalShortcut.unregister(activeMapBarShortcut);
  if (activeLive2dInteractionLockShortcut) globalShortcut.unregister(activeLive2dInteractionLockShortcut);
  if (tray) { tray.destroy(); tray = null; }
});

// Single instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    createDashboard();
  });
}
