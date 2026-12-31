'use strict';

function finiteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function cleanText(value, fallback = '') {
  return String(value ?? fallback).trim().slice(0, 80);
}

class AIAnalysisCollector {
  constructor() {
    this.mapName = '';
    this.lastScoreTotal = 0;
    this.triggeredHalves = new Set();
    this.players = new Map();
    this.accumulating = false;
    this.startedAt = null;
  }

  reset(mapName = '') {
    this.mapName = mapName;
    this.lastScoreTotal = 0;
    this.triggeredHalves.clear();
    this.players.clear();
    this.accumulating = false;
    this.startedAt = null;
  }

  observe(state) {
    const mapName = cleanText(state?.map?.name);
    const mapPhase = cleanText(state?.map?.phase).toLowerCase();
    const scoreTotal = finiteNumber(state?.teams?.CT?.score) + finiteNumber(state?.teams?.T?.score);
    const mapChanged = Boolean(this.mapName && mapName && this.mapName !== mapName);
    const scoreRestarted = this.startedAt && scoreTotal < this.lastScoreTotal;
    if (mapChanged || scoreRestarted || mapPhase === 'warmup' && this.startedAt) {
      this.reset(mapName);
    }

    if (!this.accumulating) {
      if (mapName) this.mapName = mapName;
      if (mapPhase !== 'live') return false;
      this.reset(mapName);
      this.accumulating = true;
      this.startedAt = new Date().toISOString();
    }

    if (mapPhase === 'gameover') this.accumulating = false;
    if (!this.accumulating) return false;
    if (mapName) this.mapName = mapName;
    this.lastScoreTotal = scoreTotal;

    for (const player of Array.isArray(state?.players) ? state.players : []) {
      const key = cleanText(player?.steamid || player?.name);
      if (!key) continue;
      const previous = this.players.get(key) || {
        damageBeforeRound: 0,
        currentRoundDamage: 0,
        headshotsBeforeRound: 0,
        currentRoundHeadshots: 0,
      };
      const roundDamage = Math.max(0, finiteNumber(player.roundTotalDamage));
      const roundHeadshots = Math.max(0, finiteNumber(player.roundKillHeadshots));

      if (roundDamage < previous.currentRoundDamage) previous.damageBeforeRound += previous.currentRoundDamage;
      if (roundHeadshots < previous.currentRoundHeadshots) previous.headshotsBeforeRound += previous.currentRoundHeadshots;

      this.players.set(key, {
        ...previous,
        name: cleanText(player.name, 'Unknown'),
        team: player.team === 'T' ? 'T' : player.team === 'CT' ? 'CT' : 'spectator',
        kills: Math.max(0, finiteNumber(player.kills)),
        deaths: Math.max(0, finiteNumber(player.deaths)),
        assists: Math.max(0, finiteNumber(player.assists)),
        mvps: Math.max(0, finiteNumber(player.mvps)),
        score: finiteNumber(player.score),
        money: Math.max(0, finiteNumber(player.money)),
        equipmentValue: Math.max(0, finiteNumber(player.equipmentValue)),
        currentRoundDamage: Math.max(previous.currentRoundDamage, roundDamage),
        currentRoundHeadshots: Math.max(previous.currentRoundHeadshots, roundHeadshots),
      });
    }
    return true;
  }

  snapshot(state, match = {}) {
    this.observe(state);
    const ctScore = Math.max(0, finiteNumber(state?.teams?.CT?.score));
    const tScore = Math.max(0, finiteNumber(state?.teams?.T?.score));
    const roundsPlayed = ctScore + tScore;
    const roundHistory = (this.startedAt && Array.isArray(state?.roundHistory) ? state.roundHistory : []).slice(-12).map(item => ({
      round: Math.max(0, finiteNumber(item?.round)),
      winner: item?.winner === 'T' ? 'T' : 'CT',
      reason: cleanText(item?.reason, 'unknown'),
      score: `${Math.max(0, finiteNumber(item?.ctScore))}-${Math.max(0, finiteNumber(item?.tScore))}`,
    }));
    const players = Array.from(this.players.values())
      .filter(player => player.team === 'CT' || player.team === 'T')
      .sort((left, right) => left.team.localeCompare(right.team) || right.kills - left.kills)
      .slice(0, 10)
      .map(player => {
        const totalDamage = player.damageBeforeRound + player.currentRoundDamage;
        return {
          name: player.name,
          side: player.team,
          kills: player.kills,
          deaths: player.deaths,
          assists: player.assists,
          mvps: player.mvps,
          score: player.score,
          totalDamage,
          adrEstimate: roundsPlayed ? Math.round(totalDamage / roundsPlayed) : null,
          headshotKillsObserved: player.headshotsBeforeRound + player.currentRoundHeadshots,
          currentMoney: player.money,
          currentEquipmentValue: player.equipmentValue,
        };
      });

    const completenessSignals = [
      finiteNumber(state?._updateCount) > 0,
      Boolean(cleanText(state?.map?.name)),
      players.length >= 10,
      roundsPlayed > 0,
      roundHistory.length > 0,
    ];
    const completeness = this.startedAt
      ? Math.round(completenessSignals.filter(Boolean).length / completenessSignals.length * 100)
      : 0;
    const phase = state?.matchPhase || {};

    return {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      source: 'CS2 native GSI',
      collection: {
        status: this.accumulating ? 'collecting' : this.startedAt ? 'complete' : 'waiting',
        startedAt: this.startedAt,
      },
      dataCompleteness: completeness,
      match: {
        event: cleanText(match?.eventName),
        map: cleanText(state?.map?.name, 'unknown'),
        phase: cleanText(state?.map?.phase || state?.phase?.phase, 'unknown'),
        segment: phase.isOvertime ? `OT ${finiteNumber(phase.otNumber, 1)}` : roundsPlayed <= 12 ? 'first-half' : 'second-half',
        currentRound: Math.max(0, finiteNumber(state?.map?.currentRound)),
        roundsPlayed,
      },
      teams: {
        CT: { name: cleanText(state?.teams?.CT?.name, 'CT'), score: ctScore },
        T: { name: cleanText(state?.teams?.T?.name, 'T'), score: tScore },
      },
      players,
      recentRounds: roundHistory,
      limitations: [
        'ADR is estimated from damage observed while Mew HUD was connected.',
        'Native GSI does not expose complete opening-duel, clutch, trade, or utility-damage history.',
        'Do not infer facts that are not supported by the supplied fields.',
      ],
    };
  }

  takeHalfTimeSnapshot(state, match = {}) {
    const roundsPerHalf = Math.max(1, finiteNumber(state?.map?.roundsPerHalf, 12));
    const scoreTotal = finiteNumber(state?.teams?.CT?.score) + finiteNumber(state?.teams?.T?.score);
    const mapName = cleanText(state?.map?.name);
    const key = `${mapName}:${roundsPerHalf}`;
    if (!mapName || scoreTotal !== roundsPerHalf || this.triggeredHalves.has(key)) return null;
    // Resolve the optional fixture only at halftime. A broken archive
    // must not interrupt delivery of the live game state.
    if (typeof match === 'function') {
      try { match = match(); } catch { match = {}; }
    }
    const snapshot = this.snapshot(state, match);
    if (snapshot.players.length < 8 || snapshot.recentRounds.length < Math.min(6, roundsPerHalf)) return null;
    this.triggeredHalves.add(key);
    return snapshot;
  }
}

function sanitizePublishedInsights(input) {
  const source = Array.isArray(input) ? input : [];
  return source.slice(0, 6).map((item, index) => ({
    id: cleanText(item?.id, `insight-${index + 1}`).slice(0, 64),
    title: cleanText(item?.title, '比赛观察').slice(0, 10),
    body: String(item?.body || '').trim().replace(/\s+/g, ' ').slice(0, 48),
    kind: ['news','stats','player','tactic'].includes(item?.kind) ? item.kind : 'news',
    seconds: [5,8,12].includes(item?.seconds) ? item.seconds : 8,
    importance: Math.max(0, Math.min(1, finiteNumber(item?.importance, 0.5))),
    confidence: Math.max(0, Math.min(1, finiteNumber(item?.confidence, 0.5))),
  })).filter(item => item.body);
}

// The server owns the clock. A returning OBS source joins the current cue in place.
function setupTips(app, broadcaster) {
  const pending = [];
  let current = null, timer, serial = 0;
  const frame = () => ({
    cue: current?.cue || 0,
    insights: current ? [current.item] : [],
    remaining: current ? Math.max(0, current.end - Date.now()) : 0,
  });
  const outputs = () => [...broadcaster.clients].filter(ws => ws.tipsReady && ws.readyState === 1).length;
  const status = () => ({ ...frame(), outputs: outputs(), pending: pending.length });
  const next = () => {
    clearTimeout(timer);
    current = pending.shift() || null;
    if (current) {
      const ms = current.item.seconds * 1000;
      current.cue = ++serial;
      current.end = Date.now() + ms;
      timer = setTimeout(next, ms);
    }
    broadcaster.broadcastEvent('aiInsights', frame());
  };
  broadcaster.tipsFrame = frame;
  app.get('/api/ai-analysis/status', (_, res) => res.set('Cache-Control','no-store').json(status()));
  app.post('/api/ai-analysis/publish', (req, res) => {
    const insights = sanitizePublishedInsights(req.body?.insights);
    if (!insights.length) return res.status(400).send('请先填写正文');
    if (!outputs()) return res.status(409).send('请先连接 HUD 画面');
    if (pending.length + insights.length > 12) return res.status(409).send('待播队列已满');
    insights.forEach(item => pending.push({item}));
    if (!current) next();
    res.json({ success:true, published:insights.length, ...status() });
  });
  app.post('/api/ai-analysis/control', (req,res) => {
    const action = req.body?.action;
    if (action !== 'stop' && action !== 'next') return res.sendStatus(400);
    if (action === 'stop') pending.length = 0;
    if (action === 'stop' || current?.cue === req.body?.cue) next();
    res.json(status());
  });
}

module.exports = { AIAnalysisCollector, sanitizePublishedInsights, setupTips };
