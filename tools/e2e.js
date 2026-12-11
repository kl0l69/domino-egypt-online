/* e2e — اختبار حقيقي في متصفح Chrome */
const { newTab, closeTab } = require('./cdp');
const fs = require('fs');

const URL = process.env.APP_URL || 'http://127.0.0.1:8099/';
const OUT = '/downloads/domino/docs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const AUTO = `
window.__autoStep = function () {
  var D = window.__domino, st = D.state();
  if (!st) return 'nostate';
  if (st.phase !== 'playing') return 'phase:' + st.phase;
  if (st.turn !== D.seat()) return 'wait';
  var mv = window.AI.choose(st, D.seat(), 'normal');
  if (mv.action === 'draw') {
    var d = document.getElementById('btn-draw');
    if (!d || d.hidden) return 'nodrawbtn';
    d.click(); return 'draw';
  }
  if (mv.action === 'pass') {
    var p = document.getElementById('btn-pass');
    if (!p || p.hidden) return 'nopassbtn';
    p.click(); return 'pass';
  }
  var tile = document.querySelector('#hand .tile[data-tile="' + mv.id + '"]');
  if (!tile) return 'notile';
  tile.click();
  var slot = document.querySelector('.end-slot[data-side="' + mv.side + '"].is-visible');
  if (slot) { slot.click(); return 'play2'; }
  return 'play1';
};
window.__snap = function () {
  var st = window.__domino.state();
  return {
    screen: window.__domino.screen(),
    mode: window.__domino.mode(),
    seat: window.__domino.seat(),
    phase: st && st.phase,
    turn: st && st.turn,
    chain: st ? st.chain.length : 0,
    ends: st ? st.ends : null,
    scores: st ? st.scores : null,
    round: st ? st.round : null,
    hands: st ? st.seats.map(function (s) { return (s.hand ? s.hand.length : s.handCount); }) : null,
    boneyard: st ? st.boneyard.length : 0,
    myHand: st ? (st.seats[window.__domino.seat()].hand || []).length : 0,
    chainDom: document.querySelectorAll('#chain .tile').length,
    handDom: document.querySelectorAll('#hand .tile').length,
    resultOpen: !!document.querySelector('#result-title'),
    toast: (document.getElementById('toast') || {}).textContent || ''
  };
};
`;

async function boot(tab, name) {
  await tab.goto(URL, 900);
  await tab.waitFor('!!window.__domino', 20000, 'app boot');
  await tab.eval(`window.__domino.setName(${JSON.stringify(name)}); window.Store.patch({speed:'fast'}); 1`);
  await tab.eval(AUTO);
  return tab;
}

async function click(tab, sel) {
  return tab.eval(`(function(){var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return 'missing'; el.click(); return 'ok';})()`);
}

async function shots() {
  const tab = await boot(await newTab('about:blank'), 'لاعب');
  await tab.waitFor(`__domino.screen()==='screen-splash'`, 8000);
  await tab.shot(OUT + '/shot-splash-desktop.png', 1400, 900, false);
  await tab.shot(OUT + '/shot-splash-mobile.png', 390, 844, true);
  const errors = tab.errors.slice();
  await closeTab(tab);
  return { errors };
}

async function offline() {
  const tab = await boot(await newTab('about:blank'), 'لاعب');
  await tab.waitFor(`__domino.screen()==='screen-splash'`, 8000);
  await click(tab, '#btn-bot');
  await tab.waitFor(`__domino.screen()==='screen-game'`, 8000, 'game screen');
  await sleep(400);

  const log = [];
  let steps = 0;
  let rounds = 0;
  let midShot = false;
  let resultShot = false;
  let matchEnd = false;

  const t0 = Date.now();
  while (Date.now() - t0 < 95000) {
    const phase = await tab.eval(`__domino.phase()`);
    if (phase === 'playing') {
      const r = await tab.eval(`__autoStep()`);
      steps++;
      if (!midShot) {
        const c = await tab.eval(`__domino.state().chain.length`);
        if (c >= 7) {
          await tab.shot(OUT + '/shot-game-desktop.png', 1400, 900, false);
          await tab.shot(OUT + '/shot-game-mobile.png', 390, 844, true);
          midShot = true;
        }
      }
      await sleep(110);
      if (steps > 1200) break;
    } else if (phase === 'matchEnd') {
      matchEnd = true;
      const snap = await tab.eval(`__snap()`);
      log.push({ final: snap });
      await tab.shot(OUT + '/shot-match-end.png', 1400, 900, false);
      break;
    } else {
      const snap = await tab.eval(`__snap()`);
      log.push({ roundEnd: rounds + 1, snap });
      if (!resultShot) {
        await tab.shot(OUT + '/shot-result-desktop.png', 1400, 900, false);
        await tab.shot(OUT + '/shot-result-mobile.png', 390, 844, true);
        resultShot = true;
      }
      await click(tab, '#btn-next-round');
      rounds++;
      await sleep(420);
      if (rounds > 14) break;
    }
  }

  const final = await tab.eval(`__snap()`);
  const errors = tab.errors.slice();
  await closeTab(tab);
  return { steps, rounds, matchEnd, final, log: log.slice(-3), errors };
}

async function pips() {
  const tab = await boot(await newTab('about:blank'), 'لاعب');
  await click(tab, '#btn-bot');
  await tab.waitFor(`__domino.screen()==='screen-game'`, 8000);
  for (let i = 0; i < 40; i++) {
    const ph = await tab.eval(`__domino.phase()`);
    if (ph !== 'playing') break;
    const c = await tab.eval(`__domino.state().chain.length`);
    if (c >= 8) break;
    await tab.eval(`__autoStep()`);
    await sleep(110);
  }
  const data = await tab.eval(`(function(){
    var st = __domino.state();
    var dom = [];
    document.querySelectorAll('#chain .tile').forEach(function(el){
      var vals = Array.prototype.map.call(el.querySelectorAll('.half'), function(h){ return h.querySelectorAll('.pip').length; });
      dom.push({id: el.dataset.tile, flip: el.dataset.flip, rendered: vals});
    });
    var hand = [];
    document.querySelectorAll('#hand .tile').forEach(function(el){
      var vals = Array.prototype.map.call(el.querySelectorAll('.half'), function(h){ return h.querySelectorAll('.pip').length; });
      hand.push({id: el.dataset.tile, rendered: vals});
    });
    return JSON.stringify({chain: st.chain.map(function(c){return {id:c.id, flip:c.flip};}), dom: dom, hand: hand, handState: (st.seats[__domino.seat()].hand||[])});
  })()`);
  const parsed = JSON.parse(data);
  const problems = [];
  if (parsed.chain.length !== parsed.dom.length) problems.push('chain/dom count mismatch');
  const byId = {};
  parsed.dom.forEach((d) => { byId[d.id] = d; });
  parsed.chain.forEach((c) => {
    const t = c.id.split('-').map(Number);
    const expect = c.flip ? [t[1], t[0]] : [t[0], t[1]];
    const got = byId[c.id] ? byId[c.id].rendered : null;
    if (!got || got[0] !== expect[0] || got[1] !== expect[1]) problems.push('chain ' + c.id + ' flip=' + c.flip + ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(expect));
  });
  const ids = parsed.chain.map((c) => c.id);
  if (new Set(ids).size !== ids.length) problems.push('duplicate tile in chain');
  // ترتيب الصفوف: كل صف من الشمال لليمين أو العكس
  const order = parsed.dom.map((d) => d.id);
  if (order.length !== parsed.chain.length) problems.push('dom order count');
  // adjacency
  for (let i = 0; i + 1 < parsed.chain.length; i++) {
    const a = parsed.chain[i], b = parsed.chain[i + 1];
    const ta = a.id.split('-').map(Number), tb = b.id.split('-').map(Number);
    const aRight = a.flip ? ta[0] : ta[1];
    const bLeft = b.flip ? tb[1] : tb[0];
    if (aRight !== bLeft) problems.push('adjacency ' + a.id + '/' + b.id + ' ' + aRight + '!=' + bLeft);
  }
  // hand
  parsed.hand.forEach((h) => {
    const t = h.id.split('-').map(Number);
    if (h.rendered[0] !== t[0] || h.rendered[1] !== t[1]) problems.push('hand ' + h.id + ' got ' + JSON.stringify(h.rendered));
  });
  const errors = tab.errors.slice();
  await closeTab(tab);
  return { chainLen: parsed.chain.length, handLen: parsed.hand.length, problems, errors };
}

async function views() {
  const tab = await boot(await newTab('about:blank'), 'لاعب');
  await click(tab, '#btn-bot');
  await tab.waitFor(`__domino.screen()==='screen-game'`, 8000);
  await sleep(300);
  let shotMid = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const ph = await tab.eval(`__domino.phase()`);
    if (ph !== 'playing') break;
    await tab.eval(`__autoStep()`);
    if (!shotMid) {
      const c = await tab.eval(`__domino.state().chain.length`);
      if (c >= 9) {
        await tab.shot(OUT + '/shot-game-desktop.png', 1400, 900, false);
        await tab.shot(OUT + '/shot-game-mobile.png', 390, 844, true);
        shotMid = true;
      }
    }
    await sleep(110);
  }
  await sleep(500);
  await tab.shot(OUT + '/shot-result-desktop.png', 1400, 900, false);
  await tab.shot(OUT + '/shot-result-mobile.png', 390, 844, true);
  const snap = await tab.eval(`__snap()`);
  const errors = tab.errors.slice();
  await closeTab(tab);
  return { snap, errors };
}

async function pwa() {
  const tab = await boot(await newTab('about:blank'), 'لاعب');
  // انتظر تسجيل عامل الخدمة وتخزين الملفات
  const reg = await tab.eval(`navigator.serviceWorker.ready.then(function(r){ return !!r.active; })`, true);
  await sleep(2500);
  const cached = await tab.eval(`(async function(){
    var names = await caches.keys();
    var out = {};
    for (var i=0;i<names.length;i++){ var c = await caches.open(names[i]); var ks = await c.keys(); out[names[i]] = ks.length; }
    return JSON.stringify(out);
  })()`, true);
  await tab.send('Network.enable');
  await tab.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await tab.send('Page.reload', { ignoreCache: false });
  await sleep(2500);
  const after = await tab.eval(`(function(){ return JSON.stringify({ ready: document.readyState, app: !!window.__domino, screen: window.__domino ? window.__domino.screen() : null, title: document.title }); })()`);
  // لعب جولة قصيرة بدون شبكة
  await click(tab, '#btn-bot');
  let ok = false;
  try { await tab.waitFor(`__domino.screen()==='screen-game'`, 8000); ok = true; } catch (e) { ok = false; }
  const phase = ok ? await tab.eval(`__domino.phase()`) : null;
  const errors = tab.errors.slice();
  await tab.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await closeTab(tab);
  return { swRegistered: reg, caches: JSON.parse(cached), afterOfflineReload: JSON.parse(after), offlineGameStarted: ok, phase, errors };
}

async function online() {
  const a = await boot(await newTab('about:blank'), 'لاعب');
  const b = await boot(await newTab('about:blank'), 'سيد');

  // A: إنشاء غرفة
  await click(a, '#btn-create');
  await a.waitFor(`__domino.code() && __domino.code().length===5`, 25000, 'room code');
  const code = await a.eval(`__domino.code()`);

  // B: دخول بالكود
  await b.eval(`document.getElementById('room-code').value=${JSON.stringify(code)}; 1`);
  await click(b, '#btn-join');
  await b.waitFor(`__domino.screen()==='screen-lobby'`, 25000, 'B lobby');
  await a.waitFor(`document.querySelectorAll('#lobby-seats .seat-row:not(.is-empty)').length>=2`, 15000, 'A sees 2 players');
  await a.shot(OUT + '/shot-lobby-desktop.png', 1400, 900, false);

  // A: بدء اللعب
  await click(a, '#btn-start');
  await a.waitFor(`__domino.screen()==='screen-game'`, 10000, 'A game');
  await b.waitFor(`__domino.screen()==='screen-game'`, 10000, 'B game');
  await sleep(600);

  const aSeat = await a.eval(`__domino.seat()`);
  const bSeat = await b.eval(`__domino.seat()`);

  let steps = 0;
  let resultShot = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 70000) {
    const pa = await a.eval(`__domino.phase()`);
    const pb = await b.eval(`__domino.phase()`);
    if (pa !== 'playing' && pb !== 'playing') break;
    await a.eval(`__autoStep()`);
    await b.eval(`__autoStep()`);
    steps++;
    if (!resultShot && steps > 4) {
      await a.shot(OUT + '/shot-online-a.png', 1400, 900, false);
      await b.shot(OUT + '/shot-online-b.png', 390, 844, true);
      resultShot = true;
    }
    await sleep(140);
    if (steps > 900) break;
  }

  const snapA = await a.eval(`__snap()`);
  const snapB = await b.eval(`__snap()`);
  await a.shot(OUT + '/shot-online-result-a.png', 1400, 900, false);
  await b.shot(OUT + '/shot-online-result-b.png', 390, 844, true);

  const errorsA = a.errors.slice();
  const errorsB = b.errors.slice();
  await closeTab(a);
  await closeTab(b);
  return { code, aSeat, bSeat, steps, snapA, snapB, errorsA, errorsB };
}

(async () => {
  const mode = process.argv[2] || 'shots';
  try {
    let out;
    if (mode === 'shots') out = await shots();
    else if (mode === 'offline') out = await offline();
    else if (mode === 'online') out = await online();
    else if (mode === 'pips') out = await pips();
    else if (mode === 'views') out = await views();
    else if (mode === 'pwa') out = await pwa();
    else throw new Error('unknown mode');
    console.log(JSON.stringify({ ok: true, mode, out }, null, 1));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, mode, error: String(e && e.message || e) }, null, 1));
    process.exitCode = 1;
  }
  process.exit(0);
})();
