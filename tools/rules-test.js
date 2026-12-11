/* اختبار منطق اللعبة في Node: قواعد، توافق السلسلة، حساب النقط */
const fs = require('fs');
const path = require('path');

global.window = {};
const base = path.join(__dirname, '..');
eval(fs.readFileSync(path.join(base, 'js/rules.js'), 'utf8'));
eval(fs.readFileSync(path.join(base, 'js/ai.js'), 'utf8'));

const R = global.window.Rules;
const AI = global.window.AI;

function leftVal(c) { const t = R.MAP[c.id]; return c.flip ? t.b : t.a; }
function rightVal(c) { const t = R.MAP[c.id]; return c.flip ? t.a : t.b; }

let problems = [];
let rounds = 0;
let matches = 0;
let plays = 0;
let draws = 0;
let passes = 0;
let dominoEnds = 0;
let blockedEnds = 0;
let ties = 0;

for (let m = 0; m < 120; m++) {
  const pc = [2, 3, 4][m % 3];
  const st = R.createMatch({ playerCount: pc, names: ['a', 'b', 'c', 'd'].slice(0, pc), target: 101 });
  R.deal(st);

  // sanity: total tiles
  const total = st.seats.reduce((a, s) => a + s.hand.length, 0) + st.boneyard.length;
  if (total !== 28) problems.push('tile count ' + total);
  if (st.seats.some((s) => s.hand.length !== 7)) problems.push('deal size');

  let guard = 0;
  while (st.phase === 'playing' && guard++ < 3000) {
    const seat = st.turn;
    const mv = AI.choose(st, seat, ['easy', 'normal', 'hard'][guard % 3]);

    if (mv.action === 'play') {
      // السلسلة لازم تكون متوافقة قبل اللعب
      for (let i = 0; i + 1 < st.chain.length; i++) {
        if (rightVal(st.chain[i]) !== leftVal(st.chain[i + 1])) {
          problems.push('chain mismatch before play');
          break;
        }
      }
      const res = R.play(st, seat, mv.id, mv.side);
      plays++;
      if (!res.ok) { problems.push('play rejected: ' + res.error); break; }
      if (st.chain.length) {
        if (leftVal(st.chain[0]) !== st.ends.left) problems.push('left end mismatch');
        if (rightVal(st.chain[st.chain.length - 1]) !== st.ends.right) problems.push('right end mismatch');
      }
    } else if (mv.action === 'draw') {
      if (!R.canDraw(st, seat)) { problems.push('bad draw'); break; }
      const res = R.draw(st, seat);
      draws++;
      if (!res.ok) { problems.push('draw rejected'); break; }
    } else {
      if (!R.canPass(st, seat)) { problems.push('bad pass'); break; }
      const res = R.pass(st, seat);
      passes++;
      if (!res.ok) { problems.push('pass rejected'); break; }
    }
  }

  if (st.phase === 'playing') { problems.push('round did not finish'); continue; }
  rounds++;
  const res = st.roundResult;
  if (!res) { problems.push('no round result'); continue; }
  if (res.reason === 'domino') dominoEnds++; else blockedEnds++;
  if (res.tie) ties++;

  const totals = {};
  res.hands.forEach((h) => { totals[h.team] = (totals[h.team] || 0) + h.pips; });

  // النقط: لازم تساوي مجموع نقط الخصوم
  if (res.winnerTeam !== null) {
    let expected = 0;
    Object.keys(totals).forEach((t) => { if (Number(t) !== res.winnerTeam) expected += totals[t]; });
    if (expected !== res.points) {
      problems.push('points mismatch: got ' + res.points + ' expected ' + expected + ' reason ' + res.reason);
    }
    // صاحب الكف لازم تكون يده فاضية
    if (res.reason === 'domino') {
      const w = res.hands.filter((h) => h.seat === res.winnerSeat)[0];
      if (!w || w.tiles.length !== 0) problems.push('domino winner still has tiles');
    }
    // مقفولة: الفريق الكاسب لازم يكون الأقل نقط
    if (res.reason === 'blocked') {
      const best = Object.keys(totals).reduce((a, t) => (totals[t] < totals[a] ? t : a), Object.keys(totals)[0]);
      if (Number(best) !== res.winnerTeam) problems.push('blocked winner not lowest');
    }
  }

  // الماتش
  if (st.phase === 'matchEnd') {
    matches++;
    if (st.matchWinner === null) problems.push('matchEnd without winner');
    if (st.scores[st.matchWinner] < st.target) problems.push('winner below target');
  }
}

console.log(JSON.stringify({
  rounds, matches, plays, draws, passes, dominoEnds, blockedEnds, ties,
  problemCount: problems.length,
  problems: Array.from(new Set(problems)).slice(0, 10)
}, null, 1));
