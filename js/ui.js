/* ============================================================
   ui.js — الرسم والشاشات
   ============================================================ */
(function (global) {
  'use strict';

  var R = global.Rules;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function ar(n) {
    return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; });
  }

  /* ── أصوات بسيطة بدون ملفات ── */
  var actx = null;
  function tone(freq, dur, type, vol, delay) {
    try {
      if (!actx) actx = new (global.AudioContext || global.webkitAudioContext)();
      var t0 = actx.currentTime + (delay || 0);
      var osc = actx.createOscillator();
      var gain = actx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol || 0.05, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(actx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (e) { /* الصوت مش متاح */ }
  }
  function soundOn() { return global.Store.get().sound; }
  function vibeOn() { return global.Store.get().vibe && global.navigator && navigator.vibrate; }

  var sfx = {
    place: function () { if (soundOn()) { tone(300, 0.07, 'triangle', 0.06); tone(180, 0.09, 'sine', 0.05, 0.02); } if (vibeOn()) navigator.vibrate(14); },
    draw: function () { if (soundOn()) tone(420, 0.05, 'sine', 0.04); },
    tap: function () { if (soundOn()) tone(560, 0.035, 'square', 0.025); },
    win: function () { if (soundOn()) { tone(523, 0.12, 'triangle', 0.06); tone(659, 0.12, 'triangle', 0.06, 0.1); tone(784, 0.18, 'triangle', 0.06, 0.2); } if (vibeOn()) navigator.vibrate([18, 40, 18]); },
    lose: function () { if (soundOn()) { tone(320, 0.14, 'sine', 0.05); tone(240, 0.18, 'sine', 0.05, 0.12); } },
    error: function () { if (soundOn()) tone(160, 0.1, 'sawtooth', 0.04); }
  };

  /* ── القطع ── */
  function pipClasses(v) {
    switch (v) {
      case 1: return ['p22'];
      case 2: return ['p11', 'p33'];
      case 3: return ['p11', 'p22', 'p33'];
      case 4: return ['p11', 'p13', 'p31', 'p33'];
      case 5: return ['p11', 'p13', 'p22', 'p31', 'p33'];
      case 6: return ['p11', 'p13', 'p21', 'p23', 'p31', 'p33'];
      default: return [];
    }
  }

  function halfEl(v) {
    var h = document.createElement('div');
    h.className = 'half';
    h.dataset.value = v;
    pipClasses(v).forEach(function (cls) {
      var d = document.createElement('i');
      d.className = 'pip ' + cls;
      h.appendChild(d);
    });
    return h;
  }

  function tileEl(id, flip, extra) {
    var t = R.MAP[id];
    var el = document.createElement('div');
    el.className = 'tile' + (extra ? ' ' + extra : '');
    el.dataset.tile = id;
    el.dataset.flip = flip ? '1' : '0';
    var left = flip ? t.b : t.a;
    var right = flip ? t.a : t.b;
    el.appendChild(halfEl(left));
    var div = document.createElement('div');
    div.className = 'divider';
    el.appendChild(div);
    el.appendChild(halfEl(right));
    el.setAttribute('aria-label', left + ' و ' + right);
    return el;
  }

  /* ── شاشات ── */
  function show(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('is-active', s.id === id); });
  }

  /* ── نوافذ (sheets) ── */
  var sheetLayer = null;
  var lastFocus = null;

  function openSheet(tplId, setup) {
    sheetLayer = sheetLayer || $('#sheet-layer');
    var tpl = document.getElementById(tplId);
    if (!tpl) return;
    var body = $('#sheet-body');
    body.innerHTML = '';
    body.appendChild(tpl.content.cloneNode(true));
    sheetLayer.hidden = false;
    lastFocus = document.activeElement;
    if (setup) setup(body);
    var focusable = body.querySelector('button, a, input, select');
    if (focusable) focusable.focus({ preventScroll: true });
  }

  function closeSheet() {
    if (sheetLayer) sheetLayer.hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  /* ── توست ── */
  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-shown'); }, ms || 2200);
  }

  var bannerTimer = null;
  function banner(text, ms) {
    var el = $('#turn-banner');
    if (!el) return;
    el.firstElementChild.textContent = text;
    el.classList.add('is-shown');
    clearTimeout(bannerTimer);
    if (ms !== 0) bannerTimer = setTimeout(function () { el.classList.remove('is-shown'); }, ms || 2000);
  }
  function hideBanner() {
    var el = $('#turn-banner');
    if (el) el.classList.remove('is-shown');
  }

  /* ── رسم سلسلة اللعب ── */
  var chainNodes = {};

  function renderChain(state) {
    var chainEl = $('#chain');
    var boardEl = $('#board');
    if (!chainEl || !boardEl) return;

    var chain = state.chain || [];
    var emptyEl = $('#board-empty');
    if (emptyEl) emptyEl.hidden = chain.length > 0;
    if (!chain.length) {
      chainEl.innerHTML = '';
      chainNodes = {};
      chainEl.style.width = '0px';
      chainEl.style.height = '0px';
      hideEnds();
      return;
    }

    var cs = getComputedStyle(document.documentElement);
    var tw = parseFloat(cs.getPropertyValue('--ct-w')) || 84;
    var th = parseFloat(cs.getPropertyValue('--ct-h')) || 42;
    var gap = 5;
    var W = boardEl.clientWidth || 320;
    var H = boardEl.clientHeight || 240;

    // نكبر السلسلة على قد ما مساحة الطربيزة تسمح (بحد أقصى ٢.٢×)
    var fit = null;
    for (var kk = 2.4; kk >= 0.42; kk -= 0.05) {
      var per = Math.floor((W / kk + gap) / (tw + gap));
      // على الأقل ٣ قطع في الصف عشان اتجاه السلسلة يبان
      per = Math.max(Math.min(3, chain.length), Math.min(per, chain.length));
      var rws = Math.ceil(chain.length / per);
      var cw = per * (tw + gap) - gap;
      var chh = rws * (th + gap) - gap;
      if (cw * kk <= W - 4 && chh * kk <= H - 4) {
        fit = { k: kk, perRow: per, rows: rws, cw: cw, ch: chh };
        break;
      }
    }
    if (!fit) {
      var p2 = Math.max(1, Math.min(chain.length, Math.floor((W + gap) / (tw + gap))));
      var r2 = Math.ceil(chain.length / p2);
      var cw2 = p2 * (tw + gap) - gap;
      var ch2 = r2 * (th + gap) - gap;
      fit = {
        k: Math.max(0.3, Math.min(1, (W - 4) / cw2, (H - 4) / ch2)),
        perRow: p2, rows: r2, cw: cw2, ch: ch2
      };
    }
    var perRow = fit.perRow;
    var rows = fit.rows;
    var contentW = fit.cw;
    var contentH = fit.ch;
    var k = fit.k;

    var positions = [];
    for (var i = 0; i < chain.length; i++) {
      var row = Math.floor(i / perRow);
      var kIn = i % perRow;
      var rowCount = Math.min(perRow, chain.length - row * perRow);
      var ltr = row % 2 === 0;
      var col = ltr ? kIn : (rowCount - 1 - kIn);
      var rowW = rowCount * (tw + gap) - gap;
      // صف واحد: في النص. أكتر من صف: نلزق الصف في اتجاهه عشان السلسلة تبان متصلة
      var startX = rows === 1 ? (contentW - rowW) / 2 : (ltr ? 0 : contentW - rowW);
      var x = startX + col * (tw + gap);
      var y = row * (th + gap);
      positions.push({ x: x, y: y });
    }

    chainEl.style.width = contentW + 'px';
    chainEl.style.height = contentH + 'px';
    chainEl.style.transform = 'translate(-50%, -50%) scale(' + k.toFixed(4) + ')';

    var seen = {};
    var lastId = state.lastPlay ? state.lastPlay.id : null;

    for (var j = 0; j < chain.length; j++) {
      var item = chain[j];
      var node = chainNodes[item.id];
      if (!node) {
        node = tileEl(item.id, item.flip, 'is-new');
        node.dataset.key = item.id;
        chainNodes[item.id] = node;
        chainEl.appendChild(node);
        setTimeout(function (n) { return function () { n.classList.remove('is-new'); }; }(node), 460);
      }
      seen[item.id] = true;
      node.style.left = positions[j].x + 'px';
      node.style.top = positions[j].y + 'px';
      node.classList.toggle('is-last-played', item.id === lastId);
    }

    Object.keys(chainNodes).forEach(function (id) {
      if (!seen[id]) {
        if (chainNodes[id].parentNode) chainNodes[id].parentNode.removeChild(chainNodes[id]);
        delete chainNodes[id];
      }
    });

    positionEnds(state, positions, tw, th, contentW, contentH, k, W, H);
  }

  /* ── أطراف اللعب ── */
  var endsState = { left: null, right: null, k: 1 };

  function toBoard(cx, cy, contentW, contentH, k, W, H) {
    return {
      x: W / 2 + (cx - contentW / 2) * k,
      y: H / 2 + (cy - contentH / 2) * k
    };
  }

  function positionEnds(state, positions, tw, th, contentW, contentH, k, W, H) {
    var leftEl = $('.end-left');
    var rightEl = $('.end-right');
    if (!leftEl || !rightEl) return;
    var first = positions[0];
    var last = positions[positions.length - 1];

    var slotW = Math.max(26, Math.min(54, Math.round(30 * k)));
    var slotH = Math.round(slotW * 1.35);
    [leftEl, rightEl].forEach(function (el) {
      el.style.width = slotW + 'px';
      el.style.height = slotH + 'px';
    });

    var y = toBoard(0, first.y + th / 2, contentW, contentH, k, W, H).y;
    var xl = toBoard(first.x, first.y, contentW, contentH, k, W, H).x;
    var xr = toBoard(last.x + tw, last.y, contentW, contentH, k, W, H).x;

    leftEl.style.left = (xl - 9 - slotW) + 'px';
    leftEl.style.top = (y - slotH / 2) + 'px';
    rightEl.style.left = (xr + 9) + 'px';
    rightEl.style.top = (y - slotH / 2) + 'px';
  }

  function showEnds(sides) {
    var leftEl = $('.end-left');
    var rightEl = $('.end-right');
    if (!leftEl || !rightEl) return;
    leftEl.classList.toggle('is-visible', sides.indexOf('left') >= 0);
    rightEl.classList.toggle('is-visible', sides.indexOf('right') >= 0);
  }
  function hideEnds() {
    var leftEl = $('.end-left');
    var rightEl = $('.end-right');
    if (leftEl) leftEl.classList.remove('is-visible');
    if (rightEl) rightEl.classList.remove('is-visible');
  }

  /* ── كراسي الخصوم ── */
  function seatEl(pos, player, state, mySeat) {
    var el = $('#seat-' + pos);
    if (!el) return;
    if (!player) { el.classList.add('is-empty'); el.innerHTML = ''; return; }
    el.classList.remove('is-empty');

    var count = R.countOf(player);
    var team = R.teamOf(state, player.seat);
    var myTeam = R.teamOf(state, mySeat);
    var isPartner = state.playerCount === 4 && team === myTeam && player.seat !== mySeat;
    var score = state.scores[team] || 0;

    el.innerHTML =
      '<span class="avatar">' + escapeHtml((player.name || '؟').trim().charAt(0)) + '</span>' +
      '<div class="meta"><b>' + escapeHtml(player.name) + (isPartner ? ' <span style="color:#8ef0c3;font-size:9px">شريك</span>' : '') + '</b>' +
      '<small>' + ar(count) + ' قطع · ' + ar(score) + ' نقطة</small></div>';
    el.classList.toggle('is-active', state.turn === player.seat && state.phase === 'playing');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function seatPosition(rel, n) {
    if (rel === 0) return null;
    if (n === 2) return 'top';
    if (n === 3) return rel === 1 ? 'right' : 'left';
    if (rel === 1) return 'right';
    if (rel === 2) return 'top';
    return 'left';
  }

  /* ── رسم الشاشة كلها ── */
  var selectedId = null;

  function render(state, mySeat, hooks) {
    if (!state) return;
    var me = state.seats[mySeat];
    var myTeam = R.teamOf(state, mySeat);

    // النقط في الهيدر
    var oppScores = state.scores.filter(function (_, i) { return i !== myTeam; });
    var bestOpp = oppScores.length ? Math.max.apply(null, oppScores) : 0;
    $('#score-a').textContent = ar(state.scores[myTeam] || 0);
    $('#score-b').textContent = ar(bestOpp);
    $('#round-pill').textContent = 'جولة ' + ar(state.round);
    $('#target-pill').textContent = 'هدف ' + ar(state.target);

    // الكراسي
    ['top', 'left', 'right'].forEach(function (pos) { $('#seat-' + pos).classList.add('is-empty'); });
    for (var i = 0; i < state.playerCount; i++) {
      var rel = (i - mySeat + state.playerCount) % state.playerCount;
      var pos = seatPosition(rel, state.playerCount);
      if (pos) seatEl(pos, state.seats[i], state, mySeat);
    }

    // أنا
    $('#me-name').textContent = me.name || 'أنت';
    $('#me-avatar').textContent = (me.name || 'أ').trim().charAt(0);
    var myTurn = state.turn === mySeat && state.phase === 'playing';
    var meSub = $('#me-sub');
    var meId = $('.me-id');
    if (meId) meId.classList.toggle('is-active', myTurn);
    if (state.phase !== 'playing') meSub.textContent = 'الجولة خلصت';
    else if (myTurn) meSub.textContent = 'دورك';
    else meSub.textContent = 'دور ' + (state.seats[state.turn].name || 'الخصم');

    // السلسلة
    renderChain(state);

    // اليد
    var hand = me.hand || [];
    var moves = myTurn ? R.legalMoves(state, mySeat) : [];
    var playable = {};
    moves.forEach(function (m) { playable[m.id] = true; });

    if (selectedId && !playable[selectedId]) selectedId = null;

    var handEl = $('#hand');
    handEl.innerHTML = '';
    hand.forEach(function (id) {
      var el = tileEl(id, false, '');
      el.dataset.playable = playable[id] ? '1' : '0';
      if (selectedId === id) el.classList.add('is-selected');
      el.addEventListener('click', function () { hooks.onTile(id); });
      handEl.appendChild(el);
    });
    if (!hand.length) {
      handEl.innerHTML = '<div class="muted small" style="padding:6px">مفيش قطع في إيدك</div>';
    }

    // الأزرار
    var drawBtn = $('#btn-draw');
    var passBtn = $('#btn-pass');
    var noMoves = myTurn && !moves.length;
    drawBtn.hidden = !(noMoves && state.boneyard.length > 0);
    passBtn.hidden = !(noMoves && state.boneyard.length === 0);
    $('#btn-hint').hidden = !(myTurn && moves.length > 0);

    // السحب
    var by = $('#boneyard');
    if (state.boneyard.length) {
      by.hidden = false;
      $('#boneyard-count').textContent = ar(state.boneyard.length) + ' في السحب';
    } else {
      by.hidden = true;
    }

    // البانر
    if (state.phase === 'playing') {
      if (myTurn) {
        banner(moves.length ? 'دورك — العب قطعة' : (state.boneyard.length ? 'دورك — اسحب قطعة' : 'دورك — مفيش حركة، تخطَّ'), 0);
      } else {
        banner('دور ' + (state.seats[state.turn].name || 'الخصم'), 0);
      }
    } else {
      hideBanner();
    }
  }

  function setSelected(id) { selectedId = id; }

  function flashTile(id) {
    var el = $('#hand .tile[data-tile="' + id + '"]');
    if (!el) return;
    el.classList.add('is-selected');
    setTimeout(function () { el.classList.remove('is-selected'); }, 1400);
  }

  /* ── أيقونات لوحة النتيجة ── */
  var ICON = {
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v4.5a4 4 0 0 1-8 0V4z"/><path d="M16 5.5h3v1.8a3 3 0 0 1-3 3"/><path d="M8 5.5H5v1.8a3 3 0 0 0 3 3"/><path d="M12 12.5V16"/><path d="M9.5 20h5"/><path d="M10 20v-2.2h4V20"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 3.5l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.9l6-.8z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
    equal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.5 9.5h13M5.5 14.5h13"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="9" rx="2.2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>'
  };

  /* ── لوحة النتيجة ── */
  function renderResult(state, mySeat, opts) {
    opts = opts || {};
    var res = state.roundResult;
    var myTeam = R.teamOf(state, mySeat);
    var isMatchEnd = state.phase === 'matchEnd';

    var icon = ICON.star;
    var tone = 'is-win';
    var title = '';
    var sub = '';

    if (!res) return;
    if (isMatchEnd) {
      if (state.matchWinner === myTeam) { icon = ICON.trophy; tone = 'is-win'; title = 'كسبت الماتش!'; }
      else { icon = ICON.x; tone = 'is-loss'; title = 'الماتش راح للخصم'; }
      sub = 'النتيجة النهائية: ' + state.scores.map(ar).join(' — ');
    } else if (res.reason === 'domino') {
      var winnerIsMe = res.winnerTeam === myTeam;
      icon = winnerIsMe ? ICON.star : ICON.x;
      tone = winnerIsMe ? 'is-win' : 'is-loss';
      title = winnerIsMe ? 'كف! كسبت الجولة' : 'الخصم عمل كف';
      sub = '+' + ar(res.points) + ' نقطة';
    } else {
      if (res.tie) { icon = ICON.equal; tone = 'is-tie'; title = 'مقفولة — تعادل'; sub = 'محدش خد نقط'; }
      else if (res.winnerTeam === myTeam) { icon = ICON.lock; tone = 'is-win'; title = 'مقفولة — كسبت'; sub = '+' + ar(res.points) + ' نقطة'; }
      else { icon = ICON.lock; tone = 'is-loss'; title = 'مقفولة — الخصم كسب'; sub = '+' + ar(res.points) + ' نقطة'; }
    }

    openSheet('tpl-result', function (body) {
      var badgeEl = body.querySelector('#result-badge');
      badgeEl.className = 'result-badge ' + tone;
      badgeEl.innerHTML = icon;
      body.querySelector('#result-title').textContent = title;
      body.querySelector('#result-sub').textContent = sub;

      var table = body.querySelector('#result-table');
      var rows = '';
      res.hands.forEach(function (h) {
        var isMe = h.seat === mySeat;
        var win = res.winnerTeam !== null && h.team === res.winnerTeam;
        rows += '<div class="res-row' + (win ? ' is-win' : '') + '">' +
          '<span>' + escapeHtml(h.name) + (isMe ? ' (أنت)' : '') + '</span>' +
          '<span>' + ar(h.tiles.length) + ' قطع · <b>' + ar(h.pips) + '</b> نقطة</span>' +
          '</div>';
      });
      table.innerHTML = rows;

      var nextBtn = body.querySelector('#btn-next-round');
      var exitBtn = body.querySelector('#btn-result-exit');
      nextBtn.textContent = isMatchEnd ? 'ماتش جديد' : 'الجولة اللي بعدها';
      if (opts.canAdvance === false) nextBtn.hidden = true;
      nextBtn.onclick = function () { closeSheet(); opts.onNext && opts.onNext(isMatchEnd); };
      exitBtn.onclick = function () { closeSheet(); opts.onExit && opts.onExit(); };

      if (isMatchEnd) {
        if (state.matchWinner === myTeam) sfx.win(); else sfx.lose();
      } else if (res.winnerTeam === myTeam) sfx.win(); else sfx.lose();
    });
  }

  /* ── غرفة الانتظار ── */
  function renderLobby(info) {
    var seatsEl = $('#lobby-seats');
    var code = info.code || '----';
    $('#lobby-code').textContent = code;
    seatsEl.innerHTML = '';
    var max = info.max || 4;
    for (var i = 0; i < max; i++) {
      var p = info.players[i];
      var row = document.createElement('div');
      row.className = 'seat-row' + (p ? '' : ' is-empty');
      if (p) {
        var tag = p.isHost ? '<span class="tag you">المضيف</span>' : (p.isMe ? '<span class="tag">أنت</span>' : '');
        row.innerHTML =
          '<span class="avatar">' + escapeHtml((p.name || '؟').charAt(0)) + '</span>' +
          '<div><b>' + escapeHtml(p.name) + '</b><br><small>' + (p.isBot ? 'كمبيوتر' : 'لاعب') + '</small></div>' +
          tag;
      } else {
        row.innerHTML = '<span class="avatar" style="opacity:.4">?</span><div><b>مكان فاضي</b><br><small>مستني حد يدخل</small></div>';
      }
      seatsEl.appendChild(row);
    }
    var note = $('#lobby-note');
    var startBtn = $('#btn-start');
    if (info.players.length < 2) {
      note.textContent = 'محتاج لاعب تاني على الأقل';
      startBtn.disabled = true;
    } else {
      note.textContent = info.players.length + ' لاعبين — جاهزين';
      startBtn.disabled = false;
    }
    startBtn.hidden = !info.isHost;
  }

  /* ── الشبكة ── */
  function setNetStatus(online) {
    var el = $('#net-status');
    if (!el) return;
    el.classList.toggle('is-offline', !online);
    el.innerHTML = '<i></i> ' + (online ? 'متصل' : 'من غير نت');
  }

  global.UI = {
    ar: ar,
    $: $,
    $$: $$,
    show: show,
    openSheet: openSheet,
    closeSheet: closeSheet,
    toast: toast,
    banner: banner,
    hideBanner: hideBanner,
    tileEl: tileEl,
    render: render,
    renderChain: renderChain,
    renderResult: renderResult,
    renderLobby: renderLobby,
    showEnds: showEnds,
    hideEnds: hideEnds,
    setSelected: setSelected,
    flashTile: flashTile,
    setNetStatus: setNetStatus,
    sfx: sfx,
    escapeHtml: escapeHtml
  };
})(window);
