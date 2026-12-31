/**
 * Secure IPC bridge for the dashboard renderer.
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('umaAPI', {
  showMusicCard: card => ipcRenderer.send('music-card', card),
  musicFilePath: file => webUtils.getPathForFile(file),
  getMusicPhase: () => ipcRenderer.invoke('get-music-phase'),
  onMusicPhase: callback => subscribe('music-phase', callback),
  musicAwake: awake => ipcRenderer.send('music-awake', Boolean(awake)),
  listHudFonts: () => ipcRenderer.invoke('hud-font-list'),
  readHudFont: id => ipcRenderer.invoke('hud-font-read',id),
  addHudFont: (name,bytes) => ipcRenderer.invoke('hud-font-add',name,bytes),
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (updates) => ipcRenderer.invoke('save-config', updates),
  setLaunchHudOnStartup: (enabled) => ipcRenderer.invoke('set-launch-hud-on-startup', enabled),
  chooseDashboardBackground: () => ipcRenderer.invoke('choose-dashboard-background'),
  saveDashboardBackground: (image, name) => ipcRenderer.invoke('save-dashboard-background', { image, name }),
  getDashboardBackground: () => ipcRenderer.invoke('get-dashboard-background'),
  getDesktopBackground: () => ipcRenderer.invoke('get-desktop-background'),
  chooseAndInstallGSI: () => ipcRenderer.invoke('choose-and-install-gsi'),
  localServerPort: () => ipcRenderer.invoke('local-server-port'),
  getServerStatus: () => ipcRenderer.invoke('get-server-status'),
  colorFrame: () => ipcRenderer.invoke('desk-color-frame'),
  dashboardReady: () => ipcRenderer.send('dashboard-ready'),
  minimizeWindow: () => ipcRenderer.send('window-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.send('window-toggle-maximize'),
  closeWindow: () => ipcRenderer.send('window-close'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  setTipsQuickSendPayload: (insights) => ipcRenderer.invoke('set-tips-quick-send-payload', insights),
  onTipsQuickSendStatus: (callback) => subscribe('tips-quick-send-status', callback),
  isWindowMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onWindowMaximizedChanged: (callback) => subscribe('window-maximized-changed', callback),
  onTeamNamesSwapped: (callback) => subscribe('team-names-swapped', callback),
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  updateAction: (action) => ipcRenderer.invoke('update-action', action),
  onUpdateStatus: (callback) => subscribe('update-status', callback),
  exportTeamIntro: (options) => ipcRenderer.invoke('export-team-intro', options),
  cancelTeamIntroExport: () => ipcRenderer.invoke('cancel-team-intro-export'),
  onTeamIntroExportProgress: (callback) => subscribe('team-intro-export-progress', callback),

  launchHUD: () => ipcRenderer.invoke('launch-hud'),
  closeHUD: () => ipcRenderer.invoke('close-hud'),
  reloadHUD: () => ipcRenderer.invoke('reload-hud'),
  reportHud: state => ipcRenderer.send('hud-link', state),
  deskPreview: () => ipcRenderer.invoke('desk-preview'),
  deskLock: value => ipcRenderer.invoke('desk-lock',value),
  deskCue: id => ipcRenderer.invoke('desk-cue',id),
  getHUDStatus: () => ipcRenderer.invoke('get-hud-status'),
  setOverlayMousePassthrough: (enabled) => ipcRenderer.send('overlay-mouse-passthrough', Boolean(enabled)),

  onServerStatus: (callback) => subscribe('server-status', callback),
  onHUDStatus: (callback) => subscribe('hud-status', callback),
  onServerLog: (callback) => subscribe('server-log', callback),
});

// Measure the local HUD's actual animation cadence, not the monitor refresh rate.
if (/^https?:$/.test(location.protocol) && /10card-md3|10card|index/.test(location.pathname)) {
  let frames=0, start=performance.now();
  const measure=t=>{
    frames++;
    if(t-start>=1250){
      ipcRenderer.send('hud-fps',1000*frames/(t-start));
      start=t;frames=0;
    }
    requestAnimationFrame(measure);
  };
  requestAnimationFrame(measure);
}
