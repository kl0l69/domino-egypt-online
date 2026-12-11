/* ============================================================
   rules.js — قواعد الدومينو المصري (منطق اللعبة الخالص)
   ============================================================ */
(function (global) {
  'use strict';

  var ALL = [];
  (function () {
    for (var a = 0; a <= 6; a++) {
      for (var b = a; b <= 6; b++) ALL.push({ id: a + '-' + b, a: a, b: b });
    }
  })();

  var MAP = {};
  ALL.forEach(function (t) { MAP[t.id] = t; });

  function tile(id) { return MAP[id]; }
  function pips(id) { var t = MAP[id]; return t.a + t.b; }
  function handPips(hand) { return hand.reduce(function (s, id) { return s + pips(id); }, 0); }
  function sortHand(hand) {
    return hand.sort(function (x, y) {
      var tx = MAP[x], ty = MAP[y];
      if (tx.a !== ty.a) return tx.a - ty.a;
      return tx.b - ty.b;
    });
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function teamOf(state, seat) {
    return state.playerCount === 4 ? (seat % 2) : seat;
  }

  function teamCount(playerCount) {
    return playerCount === 4 ? 2 : playerCount;
  }

  /* ── إنشاء ماتش ── */
  function createMatch(opts) {
    opts = opts || {};
    var pc = opts.playerCount || 4;
    var seats = [];
    for (var i = 0; i < pc; i++) {
      seats.push({
        seat: i,
        name: (opts.names && opts.names[i]) || ('لاعب ' + (i + 1)),
        isBot: !!(opts.bots && opts.bots[i]),
        difficulty: (opts.difficulties && opts.difficulties[i]) || 'normal',
        connected: true,
        hand: [],
        passed: false
      });
    }
    var tc = teamCount(pc);
    var scores = [];
    for (var k = 0; k < tc; k++) scores.push(0);

    return {
      playerCount: pc,
      teamCount: tc,
      target: opts.target || 151,
      mode: opts.mode || 'offline',
      round: 1,
      seats: seats,
      scores: scores,
      boneyard: [],
      chain: [],
      ends: { left: null, right: null },
      turn: 0,
      starterSeat: 0,
      phase: 'playing',
      passStreak: 0,
      lastPlay: null,
      roundResult: null,
      matchWinner: null,
      log: []
    };
  }

  /* ── التوزيع ── */
  function deal(state) {
    var deck = shuffle(ALL.map(function (t) { return t.id; }));
    state.seats.forEach(function (s) {
      s.hand = [];
      s.passed = false;
    });
    state.chain = [];
    state.ends = { left: null, right: null };
    state.passStreak = 0;
    state.lastPlay = null;
    state.roundResult = null;
    state.phase = 'playing';
    state.log = [];

    var per = 7;
    state.seats.forEach(function (s) {
      s.hand = sortHand(deck.splice(0, per));
    });
    state.boneyard = deck;

    // البداية: أعلى دبل، وإلا أعلى قطعة
    var best = null;
    state.seats.forEach(function (s) {
      s.hand.forEach(function (id) {
        var t = MAP[id];
        if (t.a === t.b && (!best || t.a > best.d)) best = { seat: s.seat, d: t.a };
      });
    });
    if (!best) {
      var bp = -1;
      state.seats.forEach(function (s) {
        s.hand.forEach(function (id) {
          var p = pips(id);
          if (p > bp) { bp = p; best = { seat: s.seat }; }
        });
      });
    }
    state.turn = best ? best.seat : 0;
    state.starterSeat = state.turn;
    return state;
  }

  function newRound(state) {
    state.round++;
    state.matchWinner = null;
    return deal(state);
  }

  /* ── الحركات المتاحة ── */
  function legalMoves(state, seat) {
    var hand = state.seats[seat].hand;
    var out = [];
    if (!state.chain.length) {
      hand.forEach(function (id) { out.push({ id: id, side: 'center' }); });
      return out;
    }
    hand.forEach(function (id) {
      var t = MAP[id];
      if (t.a === state.ends.left || t.b === state.ends.left) out.push({ id: id, side: 'left' });
      if (t.a === state.ends.right || t.b === state.ends.right) out.push({ id: id, side: 'right' });
    });
    return out;
  }

  function sidesFor(state, seat, id) {
    return legalMoves(state, seat)
      .filter(function (m) { return m.id === id; })
      .map(function (m) { return m.side; });
  }

  function canDraw(state, seat) {
    return state.phase === 'playing' && state.turn === seat && state.boneyard.length > 0;
  }
  function canPass(state, seat) {
    return state.phase === 'playing' && state.turn === seat &&
      state.boneyard.length === 0 && legalMoves(state, seat).length === 0;
  }

  /* ── لعب قطعة ── */
  function play(state, seat, id, side) {
    if (state.phase !== 'playing') return { ok: false, error: 'الجولة خلصت' };
    if (state.turn !== seat) return { ok: false, error: 'مش دورك' };
    var p = state.seats[seat];
    var idx = p.hand.indexOf(id);
    if (idx < 0) return { ok: false, error: 'القطعة مش في إيدك' };
    var t = MAP[id];

    if (!state.chain.length) {
      state.chain = [{ id: id, flip: false }];
      state.ends = { left: t.a, right: t.b };
      side = 'center';
    } else if (side === 'left') {
      if (t.b === state.ends.left) {
        state.chain.unshift({ id: id, flip: false });
        state.ends.left = t.a;
      } else if (t.a === state.ends.left) {
        state.chain.unshift({ id: id, flip: true });
        state.ends.left = t.b;
      } else {
        return { ok: false, error: 'القطعة مش بتمشي على الطرف ده' };
      }
    } else if (side === 'right') {
      if (t.a === state.ends.right) {
        state.chain.push({ id: id, flip: false });
        state.ends.right = t.b;
      } else if (t.b === state.ends.right) {
        state.chain.push({ id: id, flip: true });
        state.ends.right = t.a;
      } else {
        return { ok: false, error: 'القطعة مش بتمشي على الطرف ده' };
      }
    } else {
      return { ok: false, error: 'اختار طرف' };
    }

    p.hand.splice(idx, 1);
    state.passStreak = 0;
    state.lastPlay = { seat: seat, id: id, side: side };
    state.log.push({ t: 'play', seat: seat, id: id, side: side });

    if (p.hand.length === 0) {
      endRound(state, { type: 'domino', seat: seat });
      return { ok: true, roundEnded: true };
    }
    state.turn = (seat + 1) % state.playerCount;
    return { ok: true };
  }

  /* ── السحب ── */
  function draw(state, seat) {
    if (state.phase !== 'playing') return { ok: false, error: 'الجولة خلصت' };
    if (state.turn !== seat) return { ok: false, error: 'مش دورك' };
    if (!state.boneyard.length) return { ok: false, error: 'السحب خلص' };
    var id = state.boneyard.shift();
    state.seats[seat].hand.push(id);
    sortHand(state.seats[seat].hand);
    state.log.push({ t: 'draw', seat: seat, id: id });
    return { ok: true, id: id };
  }

  /* ── تخطي الدور ── */
  function pass(state, seat) {
    if (state.phase !== 'playing') return { ok: false, error: 'الجولة خلصت' };
    if (state.turn !== seat) return { ok: false, error: 'مش دورك' };
    if (legalMoves(state, seat).length) return { ok: false, error: 'عندك قطعة تنفع' };
    if (state.boneyard.length) return { ok: false, error: 'لسه في قطع في السحب' };

    state.passStreak++;
    state.seats[seat].passed = true;
    state.log.push({ t: 'pass', seat: seat });
    state.turn = (seat + 1) % state.playerCount;

    var active = state.seats.filter(function (s) { return s.hand.length > 0; }).length;
    if (state.passStreak >= active) {
      endRound(state, { type: 'blocked' });
      return { ok: true, roundEnded: true };
    }
    return { ok: true };
  }

  /* ── نهاية الجولة ── */
  function endRound(state, info) {
    state.phase = 'roundEnd';
    var hands = state.seats.map(function (s) {
      return { seat: s.seat, name: s.name, tiles: s.hand.slice(), pips: handPips(s.hand), team: teamOf(state, s.seat) };
    });
    var winnerTeam = null;
    var points = 0;
    var totals = {};

    hands.forEach(function (h) { totals[h.team] = (totals[h.team] || 0) + h.pips; });

    if (info.type === 'domino') {
      winnerTeam = teamOf(state, info.seat);
      points = hands.reduce(function (a, h) { return h.team === winnerTeam ? a : a + h.pips; }, 0);
    } else {
      var bestTeam = null;
      var tie = false;
      Object.keys(totals).forEach(function (k) {
        var tm = Number(k);
        if (bestTeam === null || totals[tm] < totals[bestTeam]) { bestTeam = tm; tie = false; }
        else if (totals[tm] === totals[bestTeam]) { tie = true; }
      });
      if (!tie) {
        winnerTeam = bestTeam;
        points = hands.reduce(function (a, h) { return h.team === winnerTeam ? a : a + h.pips; }, 0);
      }
    }

    if (winnerTeam !== null) {
      state.scores[winnerTeam] += points;
      if (state.scores[winnerTeam] >= state.target) {
        state.matchWinner = winnerTeam;
        state.phase = 'matchEnd';
      }
    }

    state.roundResult = {
      reason: info.type,
      winnerSeat: info.seat === undefined ? null : info.seat,
      winnerTeam: winnerTeam,
      points: points,
      tie: info.type === 'blocked' && winnerTeam === null,
      hands: hands,
      teamTotals: totals,
      scores: state.scores.slice()
    };
    return state.roundResult;
  }

  /* ── نسخة منقّحة للعميل (يد اللاعب بس) ── */
  function redact(state, seat) {
    var copy = JSON.parse(JSON.stringify(state));
    copy.seats = copy.seats.map(function (p) {
      var c = p;
      if (p.seat !== seat) {
        c.handCount = p.hand.length;
        c.hand = null;
      } else {
        c.handCount = p.hand.length;
      }
      return c;
    });
    return copy;
  }

  function handOf(player) {
    return player.hand || null;
  }
  function countOf(player) {
    return player.hand ? player.hand.length : (player.handCount || 0);
  }

  global.Rules = {
    ALL: ALL,
    MAP: MAP,
    tile: tile,
    pips: pips,
    handPips: handPips,
    sortHand: sortHand,
    shuffle: shuffle,
    teamOf: teamOf,
    teamCount: teamCount,
    createMatch: createMatch,
    deal: deal,
    newRound: newRound,
    legalMoves: legalMoves,
    sidesFor: sidesFor,
    canDraw: canDraw,
    canPass: canPass,
    play: play,
    draw: draw,
    pass: pass,
    endRound: endRound,
    redact: redact,
    handOf: handOf,
    countOf: countOf
  };
})(window);
