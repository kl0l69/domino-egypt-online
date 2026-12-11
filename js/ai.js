/* ============================================================
   ai.js — لعب الكمبيوتر (سهل / متوسط / صعب)
   ============================================================ */
(function (global) {
  'use strict';

  var R = global.Rules;

  function unseenCounts(state, seat) {
    var counts = {};
    for (var n = 0; n <= 6; n++) counts[n] = 7; // كل رقم متكرر ٧ مرات في الطقم
    function remove(id) {
      var t = R.MAP[id];
      counts[t.a]--;
      if (t.b !== t.a) counts[t.b]--;
    }
    state.seats[seat].hand.forEach(remove);
    state.chain.forEach(function (c) { remove(c.id); });
    return counts;
  }

  function endsAfter(state, id, side) {
    var t = R.MAP[id];
    if (!state.chain.length) return { left: t.a, right: t.b };
    if (side === 'left') {
      if (t.b === state.ends.left) return { left: t.a, right: state.ends.right };
      return { left: t.b, right: state.ends.right };
    }
    if (t.a === state.ends.right) return { left: state.ends.left, right: t.b };
    return { left: state.ends.left, right: t.a };
  }

  function playableCount(hand, ends) {
    var n = 0;
    hand.forEach(function (id) {
      var t = R.MAP[id];
      if (t.a === ends.left || t.b === ends.left || t.a === ends.right || t.b === ends.right) n++;
    });
    return n;
  }

  function evaluate(state, seat, move, difficulty) {
    var me = state.seats[seat];
    var hand = me.hand;
    var ends = endsAfter(state, move.id, move.side);
    var unseen = unseenCounts(state, seat);
    var score = 0;

    // التخلص من النقط التقيلة
    score += R.pips(move.id) * 0.55;

    // الحفاظ على خياراتي بعد اللعب
    var rest = hand.filter(function (id) { return id !== move.id; });
    var ownNext = playableCount(rest, ends);
    score += ownNext * (difficulty === 'easy' ? 0.8 : 2.6);

    if (!rest.length) score += 1000;

    var nextSeat = (seat + 1) % state.playerCount;
    var partnerNext = state.playerCount === 4 && R.teamOf(state, nextSeat) === R.teamOf(state, seat);

    // خطر إن الخصم يرد على الطرفين
    var riskL = unseen[ends.left] || 0;
    var riskR = unseen[ends.right] || 0;
    var risk = riskL + riskR;

    if (difficulty === 'easy') {
      score -= risk * 0.25;
    } else if (partnerNext && difficulty === 'hard') {
      // لو اللي بعده شريكي، الأطراف اللي هو يقدر يلعب عليها أحسن
      score += risk * 0.7;
    } else {
      score -= risk * 1.15;
    }

    // تقفيل الطرفين على نفس الرقم يسهّل على الخصم
    if (ends.left === ends.right) {
      score -= (unseen[ends.left] || 0) * (partnerNext && difficulty === 'hard' ? 0.2 : 1.0);
    }

    if (difficulty === 'hard') {
      // البلوك أول اللعب بيقفل اللعب على الكل — نأجله لو معايا بدائل
      if (R.MAP[move.id].a === R.MAP[move.id].b && state.chain.length < 6 && hand.length > 2) {
        score -= 1.6;
      }
      // لو هيفضل في إيدي قطعة واحدة بعد اللعب، حاول تسيب طرف ينفعها
      if (rest.length === 1 && ownNext === 0) score -= 6;
      // من غير فايدة أسيب طرف الخصم يخلص — نقلل الخطر لو هو قريب من الكسب
      var oppMin = 99;
      state.seats.forEach(function (p) {
        if (R.teamOf(state, p.seat) !== R.teamOf(state, seat)) oppMin = Math.min(oppMin, p.hand.length);
      });
      if (oppMin <= 2) score -= risk * 0.8;
    }

    return score;
  }

  function choose(state, seat, difficulty) {
    difficulty = difficulty || 'normal';
    var moves = R.legalMoves(state, seat);

    if (!moves.length) {
      if (state.boneyard.length) return { action: 'draw' };
      return { action: 'pass' };
    }

    if (difficulty === 'easy') {
      // لاعي بسيط: ساعات بيلعب عشوائي
      if (Math.random() < 0.45) {
        var pick = moves[Math.floor(Math.random() * moves.length)];
        return { action: 'play', id: pick.id, side: pick.side };
      }
    }

    var best = null;
    var bestScore = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var s = evaluate(state, seat, moves[i], difficulty);
      s += Math.random() * (difficulty === 'hard' ? 0.4 : 1.2);
      if (s > bestScore) { bestScore = s; best = moves[i]; }
    }
    return { action: 'play', id: best.id, side: best.side };
  }

  /* يفضّل أفضل حركة — مستخدم في زر التلميح */
  function best(state, seat) {
    return choose(state, seat, 'hard');
  }

  global.AI = { choose: choose, best: best, unseenCounts: unseenCounts };
})(window);
