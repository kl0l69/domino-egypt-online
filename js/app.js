/* ============================================================
   app.js — تحكم اللعبة: الشاشات، الأدوار، الشبكة، الكمبيوتر
   ============================================================ */
(function (global) {
  'use strict';

  var R = global.Rules;
  var U = global.UI;
  var S = global.Store;

  var BOT_NAMES = ['عم سيد', 'أستاذ فتحي', 'المعلم رجب'];
  var MAX_SEATS = 4;

  var G = {
    mode: null,          // offline | host | client
    state: null,
    mySeat: 0,
    code: null,
    lobby: null,
    selected: null,
    shownRound: null,
    botTimer: null,
    started: false
  };

  function $(sel) { return document.querySelector(sel); }

  /* ══════════════ أدوات ══════════════ */

  function myName() {
    var input = $('#player-name');
    var name = (input && input.value || '').trim().slice(0, 14);
    if (!name) name = 'لاعب';
    S.patch({ name: name });
    return name;
  }

  function isMyTurn() {
    return G.state && G.state.phase === 'playing' && G.state.turn === G.mySeat;
  }

  function myPlayer() {
    return G.state ? G.state.seats[G.mySeat] : null;
  }

  function refresh() {
    if (!G.state) return;
    U.render(G.state, G.mySeat, { onTile: onTileClick });
    checkResult();
  }

  function broadcastState() {
    if (G.mode !== 'host' || !G.state) return;
    G.lobby.players.forEach(function (p) {
      if (p.conn) {
        Net.sendTo(p.conn, { t: 'state', state: R.redact(G.state, p.seat), you: p.seat, round: G.state.round });
      }
    });
  }

  function afterChange() {
    refresh();
    broadcastState();
    scheduleBot();
  }

  function scheduleBot() {
    clearTimeout(G.botTimer);
    if (!G.state || G.state.phase !== 'playing') return;
    if (G.mode === 'client') return;
    var seat = G.state.turn;
    var p = G.state.seats[seat];
    var human = !p.isBot && p.connected;
    if (human) return;
    var speed = S.get().speed === 'fast' ? 320 : 700;
    G.botTimer = setTimeout(function () { botStep(seat); }, speed);
  }

  function botStep(seat) {
    if (!G.state || G.state.phase !== 'playing' || G.state.turn !== seat) return;
    var p = G.state.seats[seat];
    var moves = R.legalMoves(G.state, seat);

    if (!moves.length) {
      if (G.state.boneyard.length) {
        R.draw(G.state, seat);
        U.sfx.draw();
        refresh();
        broadcastState();
        G.botTimer = setTimeout(function () { botStep(seat); }, 220);
        return;
      }
      R.pass(G.state, seat);
      afterChange();
      return;
    }

    var mv = global.AI.choose(G.state, seat, p.difficulty || 'normal');
    if (mv.action === 'play') {
      R.play(G.state, seat, mv.id, mv.side);
      U.sfx.place();
    } else if (mv.action === 'draw') {
      R.draw(G.state, seat);
      U.sfx.draw();
    } else {
      R.pass(G.state, seat);
    }
    afterChange();
  }

  /* ══════════════ نتيجة الجولة ══════════════ */

  function checkResult() {
    if (!G.state) return;
    if (G.state.phase === 'playing') { G.shownRound = null; return; }
    var key = G.state.round + ':' + G.state.phase;
    if (G.shownRound === key) return;
    G.shownRound = key;

    var canAdvance = G.mode !== 'client';
    U.renderResult(G.state, G.mySeat, {
      canAdvance: canAdvance,
      onNext: function (isMatchEnd) {
        if (G.mode === 'client') return;
        nextRound(isMatchEnd);
      },
      onExit: function () { leaveToSplash(); }
    });

    if (G.mode !== 'client') S.recordRound(G.mode === 'offline' ? 'bot' : 'online');
  }

  function nextRound(isMatchEnd) {
    if (!G.state) return;
    if (isMatchEnd) {
      var st = G.state;
      var myTeam = R.teamOf(st, G.mySeat);
      S.recordMatch({
        mode: G.mode === 'offline' ? 'bot' : 'online',
        difficulty: S.get().difficulty,
        won: st.matchWinner === myTeam,
        points: st.scores[myTeam]
      });
      if (G.mode === 'offline') {
        startOffline();
        return;
      }
      // أونلاين: المضيف يبدأ ماتش جديد بنفس اللاعبين
      var names = st.seats.map(function (s) { return s.name; });
      G.state = R.createMatch({ playerCount: names.length, names: names, target: st.target, mode: 'online' });
      R.deal(G.state);
      afterChange();
      return;
    }
    R.newRound(G.state);
    U.hideEnds();
    G.selected = null;
    U.setSelected(null);
    afterChange();
  }

  /* ══════════════ لعب ضد الكمبيوتر ══════════════ */

  function startOffline() {
    var cfg = S.get();
    var count = Math.max(2, Math.min(4, cfg.players || 4));
    var names = [myName()];
    for (var i = 1; i < count; i++) names.push(BOT_NAMES[i - 1] || ('كمبيوتر ' + i));
    var bots = [false];
    var diffs = ['normal'];
    for (var j = 1; j < count; j++) { bots.push(true); diffs.push(cfg.difficulty || 'normal'); }

    G.mode = 'offline';
    G.mySeat = 0;
    G.code = null;
    G.selected = null;
    G.shownRound = null;
    G.state = R.createMatch({ playerCount: count, names: names, bots: bots, difficulties: diffs, target: cfg.target || 151, mode: 'offline' });
    R.deal(G.state);
    U.closeSheet();
    U.show('screen-game');
    refresh();
    scheduleBot();
  }

  /* ══════════════ أونلاين ══════════════ */

  function showConnecting(title, sub) {
    U.openSheet('tpl-connecting', function (body) {
      body.querySelector('#conn-title').textContent = title;
      body.querySelector('#conn-sub').textContent = sub || '';
      body.querySelector('#btn-conn-cancel').onclick = function () {
        Net.close();
        U.closeSheet();
        G.mode = null;
        U.show('screen-splash');
      };
    });
  }

  function createRoom() {
    if (!navigator.onLine) { U.toast('محتاج نت عشان تعمل غرفة أونلاين'); return; }
    G.mode = 'host';
    G.mySeat = 0;
    G.lobby = { code: '----', players: [{ seat: 0, name: myName(), isHost: true, conn: null, connected: true }] };
    showConnecting('بنجهز الغرفة…', 'ثانية واحدة');
    Net.host();
  }

  function joinRoom(code) {
    if (!navigator.onLine) { U.toast('محتاج نت عشان تدخل غرفة أونلاين'); return; }
    G.mode = 'client';
    showConnecting('بنوصل للغرفة…', 'كود ' + code);
    Net.join(code);
  }

  function lobbyPlayersForUI() {
    return G.lobby.players.map(function (p) {
      return { name: p.name, isHost: p.isHost, isMe: p.seat === G.mySeat };
    });
  }

  function renderLobby() {
    if (!G.lobby) return;
    U.renderLobby({
      code: G.lobby.code,
      players: lobbyPlayersForUI(),
      isHost: G.mode === 'host',
      max: MAX_SEATS
    });
  }

  function sendLobbyState() {
    if (G.mode !== 'host') return;
    G.lobby.players.forEach(function (p) {
      if (!p.conn) return;
      Net.sendTo(p.conn, {
        t: 'lobby',
        code: G.lobby.code,
        seat: p.seat,
        players: G.lobby.players.map(function (q) { return { name: q.name, isHost: q.isHost }; })
      });
    });
  }

  function hostStartGame() {
    if (!G.lobby || G.lobby.players.length < 2) return;
    var names = G.lobby.players.map(function (p) { return p.name; });
    G.state = R.createMatch({ playerCount: names.length, names: names, target: S.get().target || 151, mode: 'online' });
    R.deal(G.state);
    G.selected = null;
    G.shownRound = null;
    U.closeSheet();
    U.show('screen-game');
    refresh();
    broadcastState();
    scheduleBot();
  }

  /* ══════════════ أفعال اللاعب ══════════════ */

  function onTileClick(id) {
    if (!G.state) return;
    if (G.state.phase !== 'playing') return;
    if (!isMyTurn()) {
      U.sfx.error();
      U.toast('استنى دور ' + (G.state.seats[G.state.turn].name || 'الخصم'));
      return;
    }
    var sides = R.legalMoves(G.state, G.mySeat)
      .filter(function (m) { return m.id === id; })
      .map(function (m) { return m.side; });

    if (!sides.length) {
      U.sfx.error();
      U.toast('القطعة دي مش بتمشي على الأطراف');
      return;
    }
    if (sides.length === 1 || sides[0] === 'center') {
      doPlay(id, sides[0]);
      return;
    }
    // اختيار القطعة ثم الطرف
    G.selected = (G.selected === id) ? null : id;
    U.setSelected(G.selected);
    if (G.selected) {
      U.showEnds(sides);
      U.sfx.tap();
    } else {
      U.hideEnds();
    }
    refresh();
  }

  function onEndClick(side) {
    if (!G.selected || !isMyTurn()) return;
    var sides = R.legalMoves(G.state, G.mySeat)
      .filter(function (m) { return m.id === G.selected; })
      .map(function (m) { return m.side; });
    if (sides.indexOf(side) < 0) return;
    doPlay(G.selected, side);
  }

  function doPlay(id, side) {
    G.selected = null;
    U.setSelected(null);
    U.hideEnds();

    if (G.mode === 'client') {
      Net.sendTo(Net.hostConn, { t: 'play', id: id, side: side });
      return;
    }
    var res = R.play(G.state, G.mySeat, id, side);
    if (!res.ok) {
      U.sfx.error();
      U.toast(res.error || 'حركة غير صحيحة');
      return;
    }
    U.sfx.place();
    afterChange();
  }

  function doDraw() {
    if (!G.state) return;
    if (G.mode === 'client') { Net.sendTo(Net.hostConn, { t: 'draw' }); return; }
    if (!isMyTurn()) return;
    var res = R.draw(G.state, G.mySeat);
    if (!res.ok) { U.sfx.error(); U.toast(res.error); return; }
    U.sfx.draw();
    var moves = R.legalMoves(G.state, G.mySeat);
    if (!moves.length && G.state.boneyard.length) {
      U.toast('سحبت قطعة مش مناسبة — اسحب تاني');
    }
    afterChange();
  }

  function doPass() {
    if (!G.state) return;
    if (G.mode === 'client') { Net.sendTo(Net.hostConn, { t: 'pass' }); return; }
    if (!isMyTurn()) return;
    var res = R.pass(G.state, G.mySeat);
    if (!res.ok) { U.sfx.error(); U.toast(res.error); return; }
    afterChange();
  }

  function doHint() {
    if (!G.state || !isMyTurn()) return;
    var mv = global.AI.best(G.state, G.mySeat);
    if (mv.action === 'play') {
      U.flashTile(mv.id);
      U.toast('جرّب القطعة دي على ' + (mv.side === 'left' ? 'الشمال' : mv.side === 'right' ? 'اليمين' : 'النص'));
    } else if (mv.action === 'draw') {
      U.toast('مفيش قطعة تنفع — اسحب من السحب');
    } else {
      U.toast('مفيش حركة — تخطَّ الدور');
    }
  }

  function leaveToSplash() {
    clearTimeout(G.botTimer);
    Net.close();
    G.state = null;
    G.lobby = null;
    G.mode = null;
    G.selected = null;
    G.shownRound = null;
    U.setSelected(null);
    U.hideEnds();
    U.hideBanner();
    U.show('screen-splash');
    updateNetStatus();
  }

  /* ══════════════ أحداث الشبكة ══════════════ */

  function bindNet() {
    Net.on('open', function (code, conn) {
      if (Net.role === 'host') {
        G.code = code;
        G.lobby.code = code;
        U.closeSheet();
        U.show('screen-lobby');
        renderLobby();
        U.toast('الغرفة جاهزة — ابعت الكود لصحابك');
      } else if (Net.role === 'client') {
        Net.sendTo(conn, { t: 'join', name: myName() });
      }
    });

    Net.on('join', function (conn, msg) {
      if (G.mode !== 'host' || !G.lobby) return;
      if (G.state) {
        Net.sendTo(conn, { t: 'error', msg: 'اللعبة بدأت خلاص — جرّب غرفة تانية' });
        return;
      }
      if (G.lobby.players.length >= MAX_SEATS) {
        Net.sendTo(conn, { t: 'error', msg: 'الغرفة كاملة (٤ لاعبين)' });
        return;
      }
      var seat = 1;
      while (G.lobby.players.some(function (p) { return p.seat === seat; })) seat++;
      G.lobby.players.push({ seat: seat, name: (msg.name || 'لاعب').slice(0, 14), isHost: false, conn: conn, connected: true });
      conn.__seat = seat;
      Net.sendTo(conn, { t: 'welcome', seat: seat, code: G.code, name: (msg.name || 'لاعب') });
      sendLobbyState();
      renderLobby();
      U.toast('دخل لاعب جديد');
      U.sfx.tap();
    });

    Net.on('leave', function (conn) {
      if (!G.lobby) return;
      var p = G.lobby.players.filter(function (q) { return q.conn === conn; })[0];
      if (!p) return;
      if (G.state && G.state.phase !== 'matchEnd') {
        p.connected = false;
        if (G.state.seats[p.seat]) G.state.seats[p.seat].connected = false;
        U.toast((p.name || 'لاعب') + ' خرج — الكمبيوتر هيكمل مكانه');
        afterChange();
      } else {
        G.lobby.players = G.lobby.players.filter(function (q) { return q !== p; });
        sendLobbyState();
        renderLobby();
      }
    });

    Net.on('clientdata', function (conn, msg) {
      if (!G.state || !msg) return;
      var seat = conn.__seat;
      if (seat === undefined) return;
      if (msg.t === 'play') {
        var res = R.play(G.state, seat, msg.id, msg.side);
        if (!res.ok) Net.sendTo(conn, { t: 'reject', msg: res.error });
        else { U.sfx.place(); afterChange(); }
      } else if (msg.t === 'draw') {
        R.draw(G.state, seat);
        afterChange();
      } else if (msg.t === 'pass') {
        R.pass(G.state, seat);
        afterChange();
      } else if (msg.t === 'again') {
        // العميل طلب جولة جديدة — المضيف بس اللي بيبدأ
      }
    });

    Net.on('serverdata', function (msg) {
      if (!msg) return;
      if (msg.t === 'welcome') {
        G.mySeat = msg.seat;
        G.code = msg.code;
        U.closeSheet();
        U.show('screen-lobby');
        U.toast('دخلت الغرفة');
      } else if (msg.t === 'lobby') {
        G.code = msg.code;
        G.mySeat = msg.seat;
        G.lobby = {
          code: msg.code,
          players: msg.players.map(function (p, i) { return { seat: i, name: p.name, isHost: p.isHost }; })
        };
        if ($('#screen-lobby').classList.contains('is-active')) renderLobby();
      } else if (msg.t === 'state') {
        G.state = msg.state;
        if (typeof msg.you === 'number') G.mySeat = msg.you;
        U.closeSheet();
        U.show('screen-game');
        refresh();
      } else if (msg.t === 'error') {
        U.closeSheet();
        U.toast(msg.msg || 'حصلت مشكلة');
        leaveToSplash();
      } else if (msg.t === 'reject') {
        U.toast(msg.msg || 'حركة مرفوضة');
        U.sfx.error();
      }
    });

    Net.on('close', function () {
      if (G.mode === 'client') {
        U.closeSheet();
        U.toast('الاتصال بالمضيف اتقطع');
        leaveToSplash();
      }
    });

    Net.on('error', function (msg) {
      U.closeSheet();
      U.toast(msg || 'حصلت مشكلة في الاتصال');
      if (!G.state) leaveToSplash();
      else U.sfx.error();
    });
  }

  /* ══════════════ واجهة ══════════════ */

  function bindUI() {
    var nameInput = $('#player-name');
    nameInput.value = S.get().name || '';
    nameInput.addEventListener('change', function () { S.patch({ name: nameInput.value.trim().slice(0, 14) }); });

    $('#btn-create').addEventListener('click', function () { myName(); createRoom(); });
    $('#btn-join').addEventListener('click', function () {
      var code = ($('#room-code').value || '').toUpperCase().trim();
      if (code.length < 4) { U.toast('اكتب كود الغرفة (٥ حروف)'); return; }
      myName();
      joinRoom(code);
    });
    $('#room-code').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') $('#btn-join').click();
    });
    $('#btn-bot').addEventListener('click', function () { myName(); startOffline(); });

    // نوافذ
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest('[data-sheet]');
      if (trigger) {
        var which = trigger.getAttribute('data-sheet');
        if (which === 'how') U.openSheet('tpl-how');
        if (which === 'dev') U.openSheet('tpl-dev');
        if (which === 'settings') openSettings();
        if (which === 'menu') U.openSheet('tpl-menu', function (body) {
          body.querySelector('#btn-leave').onclick = function () {
            U.closeSheet();
            leaveToSplash();
          };
          body.querySelectorAll('[data-sheet]').forEach(function (b) {
            b.addEventListener('click', function () {
              var w = b.getAttribute('data-sheet');
              if (w === 'how') U.openSheet('tpl-how');
              if (w === 'dev') U.openSheet('tpl-dev');
              if (w === 'settings') openSettings();
            });
          });
        });
      }
    });

    $('#sheet-close').addEventListener('click', function () { U.closeSheet(); });
    $('#sheet-layer').addEventListener('click', function (e) {
      if (e.target === $('#sheet-layer')) U.closeSheet();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') U.closeSheet();
    });

    // اللعب
    $('#btn-menu').addEventListener('click', function () { U.openSheet('tpl-menu', function (body) {
      body.querySelector('#btn-leave').onclick = function () { U.closeSheet(); leaveToSplash(); };
      body.querySelectorAll('[data-sheet]').forEach(function (b) {
        b.addEventListener('click', function () {
          var w = b.getAttribute('data-sheet');
          if (w === 'how') U.openSheet('tpl-how');
          if (w === 'dev') U.openSheet('tpl-dev');
          if (w === 'settings') openSettings();
        });
      });
    }); });
    $('#btn-draw').addEventListener('click', doDraw);
    $('#btn-pass').addEventListener('click', doPass);
    $('#btn-hint').addEventListener('click', doHint);
    document.querySelectorAll('.end-slot').forEach(function (el) {
      el.addEventListener('click', function () { onEndClick(el.dataset.side); });
    });

    // الغرفة
    $('#btn-lobby-back').addEventListener('click', leaveToSplash);
    $('#btn-start').addEventListener('click', hostStartGame);
    $('#btn-copy-code').addEventListener('click', function () {
      var code = G.code || '';
      copyText(code);
      U.toast('اتنسخ الكود');
    });
    $('#btn-share-code').addEventListener('click', function () {
      var code = G.code || '';
      var url = location.origin + location.pathname + '?room=' + code;
      var text = 'تعالى نلعب دومينو مصري — كود الغرفة ' + code + '\n' + url;
      if (navigator.share) {
        navigator.share({ title: 'دومينو مصري', text: text, url: url }).catch(function () {});
      } else {
        copyText(text);
        U.toast('اتنسخ كود الغرفة واللينك');
      }
    });

    window.addEventListener('online', updateNetStatus);
    window.addEventListener('offline', updateNetStatus);
    window.addEventListener('resize', function () { if (G.state) U.renderChain(G.state); });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { if (G.state) U.renderChain(G.state); }, 260);
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () {});
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  function openSettings() {
    var cfg = S.get();
    U.openSheet('tpl-settings', function (body) {
      var sound = body.querySelector('#set-sound');
      var vibe = body.querySelector('#set-vibe');
      var target = body.querySelector('#set-target');
      var players = body.querySelector('#set-players');
      var diff = body.querySelector('#set-difficulty');
      var speed = body.querySelector('#set-speed');

      sound.checked = !!cfg.sound;
      vibe.checked = !!cfg.vibe;
      target.value = String(cfg.target);
      players.value = String(cfg.players);
      diff.value = cfg.difficulty;
      speed.value = cfg.speed;

      sound.addEventListener('change', function () { S.patch({ sound: sound.checked }); });
      vibe.addEventListener('change', function () { S.patch({ vibe: vibe.checked }); });
      target.addEventListener('change', function () { S.patch({ target: Number(target.value) }); });
      players.addEventListener('change', function () { S.patch({ players: Number(players.value) }); });
      diff.addEventListener('change', function () { S.patch({ difficulty: diff.value }); });
      speed.addEventListener('change', function () { S.patch({ speed: speed.value }); });

      var st = S.get().stats;
      body.querySelector('#stats-box').innerHTML =
        '<div><span>أونلاين</span><b>' + U.ar(st.online.matches) + ' ماتش</b></div>' +
        '<div><span>كسبت</span><b>' + U.ar(st.online.wins) + '</b></div>' +
        '<div><span>ضد الكمبيوتر</span><b>' + U.ar(st.bot.matches) + ' ماتش</b></div>' +
        '<div><span>كسبت</span><b>' + U.ar(st.bot.wins) + '</b></div>' +
        '<div><span>أطول سلسلة</span><b>' + U.ar(st.bestStreak) + '</b></div>' +
        '<div><span>جولات</span><b>' + U.ar(st.online.rounds + st.bot.rounds) + '</b></div>';

      body.querySelector('#btn-reset-stats').addEventListener('click', function () {
        S.resetStats();
        U.toast('اتصفرت الإحصائيات');
        openSettings();
      });
    });
  }

  function updateNetStatus() {
    U.setNetStatus(navigator.onLine);
  }

  /* ══════════════ PWA ══════════════ */

  var deferredPrompt = null;
  function bindPWA() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* مش مشكلة */ });
      });
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      var hint = $('#install-hint');
      if (hint) hint.hidden = false;
    });
    var hint = $('#install-hint');
    if (hint) {
      hint.addEventListener('click', function () {
        if (!deferredPrompt) { U.toast('من قائمة المتصفح: إضافة إلى الشاشة الرئيسية'); return; }
        deferredPrompt.prompt();
        deferredPrompt.userChoice.finally(function () { deferredPrompt = null; hint.hidden = true; });
      });
    }
  }

  /* ══════════════ إقلاع ══════════════ */

  function boot() {
    var slot = document.getElementById('emblem-slot');
    if (slot && global.emblemSVG) slot.innerHTML = global.emblemSVG('emblem-svg');
    var mark = document.getElementById('table-mark');
    if (mark && global.emblemSVG) mark.innerHTML = global.emblemSVG('');

    bindUI();
    bindNet();
    bindPWA();
    updateNetStatus();

    var params = new URLSearchParams(location.search);
    var room = params.get('room');
    if (room) $('#room-code').value = room.toUpperCase().slice(0, 6);

    U.show('screen-splash');

    // واجهة اختبار داخلية (بتظهرش للمستخدم)
    global.__domino = {
      state: function () { return G.state; },
      seat: function () { return G.mySeat; },
      mode: function () { return G.mode; },
      code: function () { return G.code; },
      screen: function () { var s = document.querySelector('.screen.is-active'); return s ? s.id : null; },
      phase: function () { return G.state ? G.state.phase : null; },
      legal: function () { return G.state ? R.legalMoves(G.state, G.mySeat) : []; },
      play: function (id, side) { doPlay(id, side); },
      draw: doDraw,
      pass: doPass,
      offline: startOffline,
      create: createRoom,
      join: joinRoom,
      start: hostStartGame,
      next: function () { nextRound(G.state && G.state.phase === 'matchEnd'); },
      setName: function (n) { $('#player-name').value = n; S.patch({ name: n }); }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
