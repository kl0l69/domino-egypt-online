/* ============================================================
   store.js — الإعدادات والإحصائيات محفوظة على الجهاز
   ============================================================ */
(function (global) {
  'use strict';

  var KEY = 'domino-egypt.v1';

  var DEFAULTS = {
    name: '',
    sound: true,
    vibe: true,
    target: 151,
    players: 4,
    difficulty: 'normal',
    speed: 'normal',
    stats: {
      online: { matches: 0, wins: 0, rounds: 0, points: 0 },
      bot: { matches: 0, wins: 0, rounds: 0, points: 0 },
      byDiff: { easy: { matches: 0, wins: 0 }, normal: { matches: 0, wins: 0 }, hard: { matches: 0, wins: 0 } },
      streak: 0,
      bestStreak: 0
    }
  };

  var cache = null;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function merge(base, extra) {
    if (!extra || typeof extra !== 'object') return base;
    Object.keys(extra).forEach(function (k) {
      var v = extra[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
        merge(base[k], v);
      } else if (v !== undefined) {
        base[k] = v;
      }
    });
    return base;
  }

  function read() {
    var data = clone(DEFAULTS);
    try {
      var raw = global.localStorage.getItem(KEY);
      if (raw) merge(data, JSON.parse(raw));
    } catch (e) { /* التخزين مقفول — نشتغل بالافتراضي */ }
    return data;
  }

  function save() {
    try { global.localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* ignore */ }
  }

  function get() {
    if (!cache) cache = read();
    return cache;
  }

  function patch(p) {
    var s = get();
    merge(s, p);
    save();
    return s;
  }

  function recordMatch(info) {
    var s = get();
    var st = s.stats;
    var bucket = info.mode === 'online' ? st.online : st.bot;
    bucket.matches++;
    bucket.points += info.points || 0;
    if (info.won) bucket.wins++;
    if (info.mode !== 'online' && info.difficulty && st.byDiff[info.difficulty]) {
      st.byDiff[info.difficulty].matches++;
      if (info.won) st.byDiff[info.difficulty].wins++;
    }
    if (info.mode !== 'online') {
      st.streak = info.won ? st.streak + 1 : 0;
      if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    }
    save();
    return s;
  }

  function recordRound(mode) {
    var s = get();
    if (mode === 'online') s.stats.online.rounds++;
    else s.stats.bot.rounds++;
    save();
  }

  function resetStats() {
    var s = get();
    s.stats = clone(DEFAULTS.stats);
    save();
    return s;
  }

  global.Store = { get: get, patch: patch, save: save, recordMatch: recordMatch, recordRound: recordRound, resetStats: resetStats };
})(window);
