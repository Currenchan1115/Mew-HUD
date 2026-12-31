const crypto = require('crypto');
const WebSocket = require('ws');

function normalizeSteamId(value) {
  const raw = String(value || '').trim();
  if (/^\d{17}$/.test(raw)) return raw;
  let match = raw.match(/^\[U:(\d+):(\d+)\]$/i);
  if (match) return String(76561197960265728n + BigInt(match[2]) + BigInt(match[1]) * 2n);
  match = raw.match(/^STEAM_\d+:(\d+):(\d+)$/i);
  if (match) return String(76561197960265728n + BigInt(match[2]) * 2n + BigInt(match[1]));
  return raw;
}

class OBSController {
  constructor() {
    this.socket = null;
    this.ready = false;
    this.enabled = false;
    this.connectionKey = '';
    this.sceneName = '';
    this.password = '';
    this.url = '';
    this.sources = [];
    this.desiredSource = '';
    this.syncedSource = '';
    this.requestSequence = 0;
    this.pending = new Map();
    this.sceneItemIds = new Map();
    this.reconnectTimer = null;
    this.syncQueue = Promise.resolve();
    this.syncPending = false;
    this.syncRequested = false;
    this.generation = 0;
    this.shuttingDown = false;
  }

  update(state, playerRecords, config) {
    const hud = config?.hud || {};
    const obs = config?.obs || {};
    const enabled = hud.cameraConnectionMode === true;
    const sceneName = String(obs.sceneName || '').trim();
    const host = String(obs.wsHost || '127.0.0.1').trim();
    const port = Math.min(65535, Math.max(1, Number(obs.port) || 4455));
    const password = String(obs.password || '');
    const url = this._makeUrl(host, port);
    const connectionKey = JSON.stringify([url, password, sceneName]);

    const records = Array.isArray(playerRecords) ? playerRecords : [];
    const sourceBySteamId = new Map();
    const sources = [];
    for (const record of records) {
      const source = String(record?.obsSource || '').trim();
      const steamId = normalizeSteamId(record?.steamId);
      if (!source || !steamId) continue;
      sourceBySteamId.set(steamId, source);
      if (!sources.includes(source)) sources.push(source);
    }

    const players = Array.isArray(state?.players) ? state.players : [];
    const observed = players.find(player => player?.isObserved === true);
    const desiredSource = observed ? sourceBySteamId.get(normalizeSteamId(observed.steamid)) || '' : '';
    const sourceKey = JSON.stringify(sources);
    const sourcesChanged = sourceKey !== JSON.stringify(this.sources);

    this.enabled = enabled && Boolean(sceneName) && sources.length > 0;
    this.sceneName = sceneName;
    this.password = password;
    this.url = url;
    this.sources = sources;
    this.desiredSource = desiredSource;

    if (!this.enabled) {
      this._disconnect();
      return;
    }

    if (connectionKey !== this.connectionKey) {
      this.connectionKey = connectionKey;
      this.generation += 1;
      this.sceneItemIds.clear();
      this.syncedSource = '';
      this._disconnect(false);
      this._connect();
      return;
    }

    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) this._connect();
    if (this.ready && desiredSource && (desiredSource !== this.syncedSource || sourcesChanged)) this._queueSync();
  }

  _makeUrl(host, port) {
    try {
      const candidate = /^wss?:\/\//i.test(host) ? host : `ws://${host}`;
      const url = new URL(candidate);
      if (!url.port) url.port = String(port);
      return url.toString().replace(/\/$/, '');
    } catch {
      return `ws://127.0.0.1:${port}`;
    }
  }

  _connect() {
    if (this.shuttingDown || !this.enabled || !this.url) return;
    if (this.socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(this.socket.readyState)) return;
    this._clearReconnect();
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.on('message', raw => this._handleMessage(socket, raw));
    socket.on('error', () => {});
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.ready = false;
      this.syncedSource = '';
      this._rejectPending(new Error('OBS WebSocket disconnected'));
      this._scheduleReconnect();
    });
  }

  _handleMessage(socket, raw) {
    if (socket !== this.socket) return;
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    if (message.op === 0) {
      const identify = { rpcVersion: 1 };
      const auth = message.d?.authentication;
      if (auth) {
        const secret = crypto.createHash('sha256').update(this.password + auth.salt).digest('base64');
        identify.authentication = crypto.createHash('sha256').update(secret + auth.challenge).digest('base64');
      }
      socket.send(JSON.stringify({ op: 1, d: identify }));
      return;
    }
    if (message.op === 2) {
      this.ready = true;
      this.syncedSource = '';
      this._queueSync();
      console.log('[OBS] Connected:', this.url);
      return;
    }
    if (message.op === 7) {
      const requestId = message.d?.requestId;
      const pending = this.pending.get(requestId);
      if (!pending) return;
      this.pending.delete(requestId);
      clearTimeout(pending.timer);
      if (message.d?.requestStatus?.result) pending.resolve(message.d.responseData || {});
      else pending.reject(new Error(message.d?.requestStatus?.comment || `OBS request failed: ${message.d?.requestType || 'unknown'}`));
    }
  }

  _request(requestType, requestData) {
    if (!this.ready || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('OBS WebSocket is not ready'));
    }
    const requestId = `uma-${Date.now()}-${++this.requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`OBS request timed out: ${requestType}`));
      }, 3000);
      this.pending.set(requestId, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  async _getSceneItemId(sourceName) {
    const key = `${this.sceneName}\u0000${sourceName}`;
    if (this.sceneItemIds.has(key)) return this.sceneItemIds.get(key);
    const result = await this._request('GetSceneItemId', { sceneName: this.sceneName, sourceName });
    this.sceneItemIds.set(key, result.sceneItemId);
    return result.sceneItemId;
  }

  _queueSync() {
    if (this.syncPending) {
      this.syncRequested = true;
      return;
    }
    this.syncPending = true;
    this.syncRequested = false;
    this.syncQueue = this.syncQueue
      .then(() => this._sync())
      .catch(error => {
        if (this.enabled) console.warn('[OBS] Camera switch skipped:', error.message);
      })
      .finally(() => {
        this.syncPending = false;
        if (this.syncRequested && this.ready && this.desiredSource !== this.syncedSource) this._queueSync();
      });
  }

  async _sync() {
    const source = this.desiredSource;
    const sceneName = this.sceneName;
    const generation = this.generation;
    if (!this.ready || !source || source === this.syncedSource) return;

    const selectedId = await this._getSceneItemId(source);
    if (generation !== this.generation || source !== this.desiredSource || sceneName !== this.sceneName) return;
    await this._request('SetSceneItemEnabled', { sceneName, sceneItemId: selectedId, sceneItemEnabled: true });

    for (const otherSource of this.sources) {
      if (otherSource === source) continue;
      try {
        const sceneItemId = await this._getSceneItemId(otherSource);
        if (generation !== this.generation || source !== this.desiredSource) return;
        await this._request('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: false });
      } catch (error) {
        console.warn(`[OBS] Source unavailable: ${otherSource} (${error.message})`);
      }
    }
    this.syncedSource = source;
  }

  _scheduleReconnect() {
    if (this.shuttingDown || !this.enabled || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this._connect();
    }, 3000);
  }

  _clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  _rejectPending(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  _disconnect(clearConnectionKey = true) {
    this._clearReconnect();
    this.ready = false;
    this.syncedSource = '';
    this.syncRequested = false;
    if (clearConnectionKey) this.connectionKey = '';
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      try { socket.close(); } catch {}
    }
    this._rejectPending(new Error('OBS WebSocket closed'));
  }

  shutdown() {
    this.shuttingDown = true;
    this.enabled = false;
    this._disconnect();
  }
}

module.exports = OBSController;
