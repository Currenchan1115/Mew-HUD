(function (global, factory) {
  var exported = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  if (global) global.RoundVictimHistory = exported.RoundVictimHistory;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function idOf(player) {
    return String(player && (player.steamid || player.steamId || player.id) || '');
  }

  function RoundVictimHistory(maxPerKiller) {
    this.maxPerKiller = Math.max(1, Number(maxPerKiller) || 5);
    this.byKiller = new Map();
  }

  RoundVictimHistory.prototype.reset = function () {
    this.byKiller.clear();
  };

  RoundVictimHistory.prototype.add = function (event) {
    var killerId = idOf(event && event.killer);
    var victim = event && event.victim;
    var victimId = idOf(victim);
    if (!killerId || !victimId) return [];
    var list = this.byKiller.get(killerId);
    if (!list) {
      list = [];
      this.byKiller.set(killerId, list);
    }
    if (!list.some(function (item) { return idOf(item) === victimId; })) list.push(victim);
    if (list.length > this.maxPerKiller) list.splice(0, list.length - this.maxPerKiller);
    return list.slice();
  };

  RoundVictimHistory.prototype.get = function (killer) {
    var list = this.byKiller.get(idOf(killer));
    return list ? list.slice() : [];
  };

  RoundVictimHistory.prototype.snapshot = function () {
    var result = [];
    this.byKiller.forEach(function (victims, killerId) {
      result.push({ killerId: killerId, victims: victims.slice() });
    });
    return result;
  };

  return { RoundVictimHistory: RoundVictimHistory };
});
