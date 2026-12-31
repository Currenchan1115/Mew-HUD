/**
 * websocket.js — WebSocket Broadcaster for Mew HUD
 *
 * Manages WebSocket connections to HUD clients (overlay, OBS browser source).
 * On connection: sends full MatchState + client config immediately.
 * On state change: broadcasts the changed state to all connected clients.
 *
 * Architecture:
 *   - Uses `ws` library on the same HTTP server as Express (no separate port)
 *   - Maintains a Set of connected clients
 *   - Provides broadcast() and broadcastState() for efficient updates
 *   - Handles reconnection gracefully
 */

const { WebSocketServer } = require('ws');
const { dataPath, resourcePath, readJson } = require('./runtime-paths');

class WSBroadcaster {
  /**
   * @param {import('http').Server} httpServer - The HTTP server to attach to
   * @param {Object} config - App configuration (for client config payload)
   * @param {Function} getStateFn - Callback to get current MatchState
   */
  constructor(httpServer, config, getStateFn) {
    this.wss = null;
    this.httpServer = httpServer;
    this.config = config;
    this.getStateFn = getStateFn;
    this.clients = new Set();
    this.clientCount = 0;
  }

  /** Initialize and start the WebSocket server */
  start() {
    this.wss = new WebSocketServer({
      server: this.httpServer,
      path: '/ws', // clients connect to ws://host:port/ws
    });

    this.wss.on('connection', (ws, req) => this._handleConnection(ws, req));
    this.wss.on('error', (err) => console.error('[WS] Server error:', err.message));

    console.log('[WS] WebSocket server ready (path: /ws)');
  }

  /** Handle a new client connection */
  _handleConnection(ws, req) {
    const clientId = ++this.clientCount;
    const clientIP = req.socket?.remoteAddress || 'unknown';
    this.clients.add(ws);

    console.log(`[WS] Client #${clientId} connected from ${clientIP} (total: ${this.clients.size})`);

    // Send initial payload: client config + full state
    this._sendInit(ws, clientId);

    // Handle messages from client (e.g., config requests, pings)
    ws.on('message', (data) => this._handleMessage(ws, clientId, data));

    // Handle disconnect
    ws.on('close', (code, reason) => {
      this.clients.delete(ws);
      console.log(`[WS] Client #${clientId} disconnected (code: ${code}, total: ${this.clients.size})`);
    });

    ws.on('error', (err) => {
      console.error(`[WS] Client #${clientId} error:`, err.message);
      this._drop(ws);
    });

    // Half-open sockets can stay OPEN even after the browser is gone.
    ws._awaitingPong = false;
    ws.on('pong', () => { ws._awaitingPong = false; });
    ws._pingInterval = setInterval(() => {
      if (ws.readyState !== 1 || ws._awaitingPong) return this._drop(ws);
      ws._awaitingPong = true;
      try { ws.ping(); } catch { this._drop(ws); }
    }, 30000);
    ws._pingInterval.unref();
    ws.once('close', () => clearInterval(ws._pingInterval));
  }

  _drop(ws) {
    clearInterval(ws._pingInterval);
    this.clients.delete(ws);
    try { ws.terminate(); } catch {}
  }

  /** Send initial configuration + full state + avatar list + player DB + team DB + match config to a new client */
  _sendInit(ws, clientId) {
    try {
      const state = this.getStateFn ? this.getStateFn() : {};
      const clientConfig = this._getClientConfig();
      const fs = require('fs');
      const path = require('path');

      // Read avatar file list so frontend doesn't need separate HTTP fetch
      let avatars = [];
      try {
        const avatarDir = resourcePath('马娘定妆照');
        if (fs.existsSync(avatarDir)) {
          avatars = fs.readdirSync(avatarDir).filter(f => /\.(png|jpg|jpeg)$/i.test(f));
        }
      } catch (e) { console.error('[WS] Avatar read error:', e.message); }

      // Read player database so frontend has it immediately
      let players = [];
      try {
        const playersPath = dataPath('players.json');
        if (fs.existsSync(playersPath)) {
          players = readJson(playersPath, []);
        }
      } catch (e) { console.error('[WS] Players read error:', e.message); }

      // Read team database so frontend has it immediately (no HTTP fetch needed)
      let teams = [];
      try {
        const teamsPath = dataPath('teams.json');
        if (fs.existsSync(teamsPath)) {
          teams = readJson(teamsPath, []);
        }
      } catch (e) { console.error('[WS] Teams read error:', e.message); }

      // Read match config so frontend has it immediately (no HTTP fetch needed)
      let match = {};
      try {
        const matchPath = dataPath('match.json');
        if (fs.existsSync(matchPath)) {
          match = readJson(matchPath, {});
        }
      } catch (e) { /* empty match is fine */ }

      const payload = JSON.stringify({
        type: 'init',
        config: clientConfig,
        state,
        avatars,
        players: this.withSessionPlayers ? this.withSessionPlayers(players) : players,
        teams,
        match,
        timestamp: Date.now(),
      });

      if (ws.readyState === 1) {
        ws.send(payload);
        console.log(`[WS] Sent init payload to client #${clientId} (${avatars.length} avatars, ${players.length} players, ${teams.length} teams, match: ${match.teamA || 'none'})`);
      }
    } catch (err) {
      console.error(`[WS] Error sending init to client #${clientId}:`, err.message);
    }
  }

  /** Handle incoming client messages */
  _handleMessage(ws, clientId, data) {
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.type) {
        case 'tipsReady':
          ws.tipsReady = true;
          if (this.tipsFrame && ws.readyState === 1)
            ws.send(JSON.stringify({type:'event',event:'aiInsights',data:this.tipsFrame()}));
          break;
        case 'ping':
          // Client heartbeat — respond with pong
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          }
          break;

        case 'requestState':
          // Client requests full state refresh
          this._sendInit(ws, clientId);
          break;

        case 'requestConfig':
          // Client requests config only
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({
              type: 'config',
              config: this._getClientConfig(),
            }));
          }
          break;

        case 'subscribe':
          // Opt-in compact stream for the solo HUD and audio-only listener.
          // Existing HUD clients keep the original payload unchanged.
          ws._umaChannel = msg.channel === 'solo' ? 'solo' : 'default';
          if (ws._umaChannel === 'solo') {
            ws._soloStateSignature = '';
            this._sendSoloState(ws, this.getStateFn ? this.getStateFn() : {}, true);
          }
          break;

        default:
          // Unknown message type — ignore
          break;
      }
    } catch (err) {
      // Non-JSON message — ignore
    }
  }

  /**
   * Broadcast a state update to all connected clients.
   * @param {Object} state - The full MatchState
   * @param {Set<string>|null} changedKeys - Keys that changed (if null, sends full state)
   */
  broadcastState(state, changedKeys = null) {
    if (!this.wss || this.clients.size === 0) return;

    // Build payload
    const payload = {
      type: 'state',
      timestamp: Date.now(),
    };

    if (changedKeys && changedKeys.size > 0) {
      // Send only changed keys for efficiency
      payload.changed = Array.from(changedKeys);
      for (const key of changedKeys) {
        if (key in state) {
          payload[key] = state[key];
        }
      }
    } else {
      // Send full state (fallback)
      payload.state = state;
    }

    const json = JSON.stringify(payload);

    for (const ws of this.clients) {
      if (ws._umaChannel === 'solo') {
        this._sendSoloState(ws, state);
      } else {
        this._sendToClient(ws, json);
      }
    }
  }

  /** Build the minimal state that can affect the solo HUD's pixels or audio. */
  _getSoloState(state) {
    const players = Array.isArray(state?.players) ? state.players : [];
    const player = players.find(entry => entry?.isObserved) || players[0] || null;
    let compactPlayer = null;

    if (player) {
      const weapons = player.weapons || {};
      const slots = Array.isArray(weapons.slots)
        ? weapons.slots.map(slot => slot && ({
          name: slot.name,
          type: slot.type,
          state: slot.state,
          ammoClip: slot.ammoClip,
          ammoReserve: slot.ammoReserve,
        }))
        : [];
      compactPlayer = {
        steamid: player.steamid,
        name: player.name,
        team: player.team,
        isObserved: Boolean(player.isObserved),
        isAlive: player.isAlive,
        hp: player.hp,
        armor: player.armor,
        hasHelmet: player.hasHelmet,
        hasDefuser: player.hasDefuser,
        hasC4: player.hasC4,
        isDefusing: player.isDefusing,
        isPlanting: player.isPlanting,
        isReloading: player.isReloading,
        isFlashed: player.isFlashed,
        flashDuration: player.flashDuration,
        isBurning: player.isBurning,
        isSmoked: player.isSmoked,
        money: player.money,
        roundKills: player.roundKills,
        kills: player.kills,
        deaths: player.deaths,
        assists: player.assists,
        grenades: Array.isArray(player.grenades)
          ? player.grenades.map(grenade => grenade && ({ type: grenade.type, count: grenade.count }))
          : [],
        weapons: {
          active: weapons.active,
          activeAmmo: weapons.activeAmmo && {
            clip: weapons.activeAmmo.clip,
            reserve: weapons.activeAmmo.reserve,
          },
          secondary: weapons.secondary,
          slots,
        },
      };
    }

    return {
      map: { name: state?.map?.name || '' },
      players: compactPlayer ? [compactPlayer] : [],
    };
  }

  /** Send only when a solo HUD-visible value changed. */
  _sendSoloState(ws, state, force = false) {
    const compactState = this._getSoloState(state);
    const signature = JSON.stringify(compactState);
    if (!force && ws._soloStateSignature === signature) return;
    ws._soloStateSignature = signature;
    this._sendToClient(ws, JSON.stringify({
      type: 'state',
      state: compactState,
      timestamp: Date.now(),
    }));
  }

  /**
   * Broadcast a custom event to all clients.
   * Used for round win alerts, overtime alerts, etc.
   */
  broadcastEvent(eventName, data = {}) {
    const payload = JSON.stringify({
      type: 'event',
      event: eventName,
      data,
      timestamp: Date.now(),
    });
    this._sendToAll(payload);
  }

  /**
   * Notify all clients that the player database has been updated.
   * Clients will reload players.json to get the latest data.
   */
  broadcastPlayersUpdated() {
    let players = [];
    try {
      const fs = require('fs');
      const path = require('path');
      const playersPath = dataPath('players.json');
      if (fs.existsSync(playersPath)) {
        players = readJson(playersPath, []);
      }
    } catch (e) { /* ignore */ }

    const payload = JSON.stringify({
      type: 'playersUpdated',
      players: this.withSessionPlayers ? this.withSessionPlayers(players) : players,
      timestamp: Date.now(),
    });
    this._sendToAll(payload);
    console.log(`[WS] Broadcast playersUpdated (${players.length} players)`);
  }

  /**
   * Notify all clients that the team database has been updated.
   * Clients will reload team list to get the latest data.
   */
  broadcastTeamsUpdated() {
    let teams = [];
    try {
      const fs = require('fs');
      const path = require('path');
      const teamsPath = dataPath('teams.json');
      if (fs.existsSync(teamsPath)) {
        teams = readJson(teamsPath, []);
      }
    } catch (e) { /* ignore */ }

    const payload = JSON.stringify({
      type: 'teamsUpdated',
      teams,
      timestamp: Date.now(),
    });
    this._sendToAll(payload);
    console.log(`[WS] Broadcast teamsUpdated (${teams.length} teams)`);
  }

  /**
   * Notify all clients that the match configuration has been updated.
   * @param {Object} match - The match config object { teamA, teamB, format, ... }
   */
  broadcastMatchUpdated(match) {
    const payload = JSON.stringify({
      type: 'match',
      match: match || {},
      timestamp: Date.now(),
    });
    this._sendToAll(payload);
    console.log(`[WS] Broadcast matchUpdated`);
  }

  /** Send a message to all connected clients */
  _sendToAll(json) {
    for (const ws of this.clients) this._sendToClient(ws, json);
  }

  _sendToClient(ws, json) {
    // Don't drop individual deltas. A stalled browser reconnects with a
    // complete init instead of playing back an unbounded queue of old rounds.
    if (ws.readyState !== 1 || ws.bufferedAmount > 4 * 1024 * 1024) {
      this._drop(ws);
      return;
    }
    try { ws.send(json); }
    catch { this._drop(ws); }
  }

  /** Get client-safe config subset */
  _getClientConfig() {
    let cfg = this.config || {};
    try { cfg = require('./config').reloadConfig(); } catch (e) {}
    return {
      hud: cfg.hud || {},
      teams: cfg.teams || {},
      features: cfg.features || {},
      playground: cfg.playground || {},
      obs: {
        wsHost: cfg.obs?.wsHost || '127.0.0.1',
        port: cfg.obs?.port || 4455,
        sceneName: cfg.obs?.sceneName || '',
      },
      weaponIconBase: 'assets/icons/icons/equipment',
    };
  }

  /** Broadcast full config update to all HUD clients (settings change) */
  broadcastConfigUpdate(clientConfig) {
    const payload = JSON.stringify({ type: 'config', config: clientConfig });
    this._sendToAll(payload);
  }

  /** Get the number of connected clients */
  getClientCount() {
    return this.clients.size;
  }

  /** Graceful shutdown */
  shutdown() {
    // Close all client connections
    for (const ws of this.clients) {
      if (ws._pingInterval) clearInterval(ws._pingInterval);
      try { ws.close(1001, 'Server shutting down'); } catch (e) { /* ignore */ }
    }
    this.clients.clear();

    // Close the WebSocket server
    if (this.wss) {
      this.wss.close();
    }
  }
}

module.exports = WSBroadcaster;
