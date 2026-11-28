/* Word Vector Playground by HERE AND NOW AI (MIT): the games, points, badges and guided tour of the 3D space.
   Every question is built live from the loaded model, and every answer is checked with the same cosine similarity
   as the rest of the page: nothing is scripted. Progress stays in this browser (localStorage), nowhere else. */
import { space as P } from './projector.js';

const { S, $, esc, fmt, icon } = P;
const pane = $('#pane-play');
const KEY = 'wvp-quest';
const LETTERS = ['A', 'B', 'C', 'D'];
const C = { a: '#76a9fa', b: '#f98080', c: '#31c48d', y: '#ffdb00', white: '#f5f5f5' };
const mk = (i, css, o = {}) => ({ i, css, color: P.hexRgb(css), ...o });

/* ---------- words for the questions: everyday words, sorted by topic ---------- */
const TOPICS = Object.fromEntries(Object.entries({
  animals: 'cat dog horse cow lion tiger wolf fox rabbit mouse bird fish bear elephant monkey sheep pig goat snake eagle whale shark frog duck',
  food: 'bread cheese butter milk rice wheat corn sugar potato soup meat fruit wine beer coffee tea chocolate salt pepper egg',
  countries: 'france germany italy spain japan china russia egypt brazil canada mexico india greece poland sweden norway portugal australia argentina',
  cities: 'london paris berlin rome madrid tokyo moscow cairo vienna athens chicago boston toronto sydney dublin amsterdam',
  music: 'guitar piano violin trumpet flute song jazz orchestra melody',
  vehicles: 'car truck bus train bicycle motorcycle boat aircraft helicopter submarine',
  colors: 'red blue green yellow purple brown pink white black gray',
  body: 'hand foot arm leg head eye ear nose mouth heart knee shoulder stomach',
  family: 'mother father sister brother daughter son uncle aunt wife husband grandfather',
  nature: 'river mountain lake ocean forest island desert valley beach volcano',
  weather: 'rain snow wind storm thunder ice hurricane',
  space: 'planet star moon sun galaxy comet asteroid telescope mars jupiter saturn',
  science: 'physics chemistry biology mathematics astronomy geology psychology economics',
  jobs: 'doctor teacher lawyer engineer nurse farmer painter writer actor singer soldier scientist judge',
  sports: 'football baseball basketball tennis golf hockey soccer cricket swimming boxing',
  numbers: 'one two three four five six seven eight nine ten',
  months: 'january april june july august october november december',
  technology: 'computer software internet keyboard processor memory network data',
  clothes: 'shirt hat coat dress shoes jacket',
  home: 'house room door window kitchen roof wall floor bed table chair',
  feelings: 'happy sad angry afraid proud love fear joy anger',
  metals: 'gold silver copper iron steel lead zinc tin bronze nickel',
}).map(([k, v]) => [k, v.split(' ')]));
const TOPIC_NAMES = Object.keys(TOPICS);
const MATH = `king man woman queen|king prince princess queen|prince man woman princess|father man woman mother|son man woman daughter|
actor man woman actress|london england japan tokyo|berlin germany france paris|madrid spain russia moscow|tokyo japan china beijing|
warsaw poland hungary budapest|vienna austria norway oslo|athens greece egypt cairo|french france germany german|italian italy spain spanish|
japanese japan china chinese|russian russia france french|polish poland sweden swedish|swedish sweden norway norwegian|dutch netherlands denmark danish|
dollar usa japan yen|better good bad worse|best good bad worst|bigger big small smaller|faster fast slow slower|stronger strong weak weaker|
larger large small smaller|higher high low lower|cars car dog dogs|cats cat dog dogs|trees tree flower flowers|mice mouse cat cats|
walking walk swim swimming|running run swim swimming|writing write read reading|played play work worked|came come go went|taught teach learn learned|
painter picasso mozart composer|physicist einstein picasso painter|quickly quick slow slowly|two one three four`.replace(/\n/g, '').split('|').map((x) => x.split(' '));
const SECRETS = ('ocean guitar volcano winter coffee dragon castle jazz galaxy robot bread shark desert thunder library wedding diamond train garden ' +
  'wolf moon spider piano chess doctor island football honey bridge rocket mirror forest pirate chocolate camera').split(' ');
const SKIP = /prostitut|sex|rape|murder|kill|slave|nazi|unmarried|pregnan/;   // never offered as an answer choice

/* ---------- progress ---------- */
const ZERO = () => ({ points: 0, streak: 0, best: 0, right: { math: 0, near: 0, odd: 0, hunt: 0 }, badges: [], methods: ['tsne'], visited: 0, tour: false });
let prog = ZERO();
try { prog = Object.assign(ZERO(), JSON.parse(localStorage.getItem(KEY) || '{}')); prog.right = Object.assign(ZERO().right, prog.right); } catch (e) { /* private window: start fresh */ }
function save() { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch (e) { /* fine, it just won't be remembered */ } }

const LEVELS = [[0, 'Newcomer'], [300, 'Explorer'], [800, 'Navigator'], [1600, 'Mapmaker'], [3000, 'Vector master']];
const BADGES = [
  ['steps', 'arrow-right', 'First steps', 'Select a word'],
  ['guide', 'route', 'Well guided', 'Finish the tour'],
  ['views', 'cube', 'New angles', 'Try all 4 views'],
  ['zoom', 'focus-centered', 'Up close', 'Isolate some words'],
  ['hop', 'compass', 'Word hopper', 'Visit 10 words'],
  ['math', 'math-function', 'Word algebra', '3 word math answers'],
  ['near', 'target-arrow', 'Good neighbor', '3 closest words'],
  ['odd', 'eye', 'Sharp eye', '3 odd ones out'],
  ['hunt', 'search', 'Detective', 'Find a secret word'],
  ['fire', 'flame', 'On fire', '5 right in a row'],
];
const level = (p) => { let n = 0; LEVELS.forEach((l, i) => { if (p >= l[0]) n = i; }); return n; };
function renderHud() {
  const n = level(prog.points), a = LEVELS[n][0], b = LEVELS[n + 1] ? LEVELS[n + 1][0] : prog.points || 1;
  $('#hud-lv').textContent = n + 1; $('#hud-name').textContent = LEVELS[n][1];
  $('#hud-fill').style.width = (LEVELS[n + 1] ? (prog.points - a) / (b - a) * 100 : 100) + '%';
  $('.hud-level').title = LEVELS[n + 1] ? fmt(b - prog.points) + ' points to ' + LEVELS[n + 1][1] : 'Top level reached';
  $('#hud-pts').textContent = fmt(prog.points); $('#hud-streak').textContent = prog.streak;
  $('#hud-badges').textContent = prog.badges.length + '/' + BADGES.length;
  $('#hud-streak-box').classList.toggle('hot', prog.streak >= 2);
}
function say(t) { $('#quest-live').textContent = t; }
function burst(html, ms = 1500) {
  const e = document.createElement('div'); e.innerHTML = html;
  const n = e.firstElementChild; $('#burst').appendChild(n); setTimeout(() => n.remove(), ms);
}
let toasts = 0;
function toast(ic, text) {
  // One after another, so two messages never sit on top of each other.
  setTimeout(() => { burst('<div class="toast">' + icon(ic) + esc(text) + '</div>', 3400); say(text); }, toasts++ * 3500);
  setTimeout(() => { toasts--; }, toasts * 3500);
}
function confetti(n = 46) {
  if (P.reduceMotion) return;
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, r = 120 + Math.random() * 320;
    burst('<b style="background:' + ['#ffdb00', '#ffffff', '#ffe97a', '#7fd1cc'][k % 4] + ';--dx:' + Math.cos(a) * r + 'px;--dy:' + (Math.sin(a) * r * 0.8 + 140) + 'px;--r:' + (Math.random() * 900 - 450) + 'deg"></b>', 1600);
  }
}
function addPoints(n) {
  const before = level(prog.points);
  prog.points += n; save(); renderHud();
  if (n > 0) {
    burst('<div class="pts">+' + n + '</div>', 1500);
    const b = $('#hud-pts').parentNode; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  }
  if (level(prog.points) > before) { confetti(); toast('trophy', 'Level ' + (level(prog.points) + 1) + ': ' + LEVELS[level(prog.points)][1]); }
}
function badge(id) {
  if (prog.badges.includes(id)) return;
  prog.badges.push(id); save(); renderHud();
  const b = BADGES.find((x) => x[0] === id);
  toast(b[1], 'Badge earned: ' + b[2]);
  if (pane.querySelector('.games')) home(true);
}

/* ---------- home ---------- */
let failed = false;
let G = null;                 // the running game
const GAMES = [
  ['math', 'math-function', 'Word math', 'king − man + woman = ?'],
  ['near', 'target-arrow', 'Closest word', 'Which word lives next door?'],
  ['odd', 'eye', 'Odd one out', 'Three belong together. One does not.'],
  ['hunt', 'search', 'Hot or cold', 'Track down a secret word.'],
];
function home(keepScroll) {
  const ready = P.vecsReady() && S.cur, top = $('#space-panel').scrollTop;
  pane.innerHTML = '<button type="button" class="tour-cta' + (prog.tour ? ' done' : '') + '" data-q="tour"' + (ready ? '' : ' disabled') + '>' + icon('route') +
    '<strong>' + (prog.tour ? 'Take the tour again' : 'Take the 1-minute tour') + '</strong>' + (prog.tour ? '' : '<span>See what the dots mean. Earn 50 points.</span>') + '</button>' +
    '<h3>Play</h3><ul class="games">' + GAMES.map((g) => '<li><button type="button" class="game" data-q="play" data-game="' + g[0] + '"' + (ready ? '' : ' disabled') + '><span class="g-ic">' + icon(g[1]) +
      '</span><span><strong>' + g[2] + '</strong><small>' + g[3] + '</small></span><span class="g-n">' + (prog.right[g[0]] ? prog.right[g[0]] + ' won' : '') + '</span></button></li>').join('') + '</ul>' +
    (ready ? '' : '<p class="hint" style="margin-top:0.7rem">' + (failed ? 'The games need the 3D view, which could not start here.' : 'Loading the word vectors for the games…') + '</p>') +
    '<h3 id="badges-h">Badges</h3><ul class="badges">' + BADGES.map((b) => '<li class="' + (prog.badges.includes(b[0]) ? 'got' : '') + '">' + icon(b[1]) + '<span><strong>' + b[2] + '</strong>' + b[3] + '</span></li>').join('') + '</ul>' +
    '<p class="play-foot">Best streak: ' + prog.best + '. Your progress is saved only in this browser. ' +
    (prog.points || prog.badges.length ? '<button type="button" class="linkish" data-q="reset">Start over</button>' : '') + '</p>';
  $('#space-panel').scrollTop = keepScroll ? top : 0;
}
function quit() {
  G = null; playing(false);
  P.setPickHook(null); P.setMarks([]); P.setArrows([]);
  restoreView();
  home();
}
// A game may isolate some words and switch to PCA to explain an answer; this puts the cloud back.
let before = null;
function restoreView() {
  if (!before) return;
  const b = before; before = null;
  S.isolated = null; S.vis.fill(1);
  P.setMethod(b.method);
}
async function explainView(list) {
  if (!before) before = { method: S.method };
  S.method = 'pca';
  P.setMarks(S.marks);
  S.isolated = new Set(list); S.vis.fill(0); list.forEach((i) => { S.vis[i] = 1; });
  await P.setMethod('pca');
}

/* ---------- helpers ---------- */
const rnd = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const inCloud = (ws) => ws.map(P.pi).filter((i) => i >= 0);
const W = () => window.WVP.state;
function mathVector(a, b, c) {
  const va = P.vecOf(a), vb = P.vecOf(b), vc = P.vecOf(c), q = new Float32Array(va.length);
  let n = 0;
  for (let d = 0; d < q.length; d++) { q[d] = va[d] - vb[d] + vc[d]; n += q[d] * q[d]; }
  n = Math.sqrt(n) || 1;
  for (let d = 0; d < q.length; d++) q[d] /= n;
  return q;
}
function topOf(q, skip, k) {
  const st = W(), D = st.D, V = st.V, all = [];
  for (let i = 0; i < st.N; i++) {
    if (skip.has(i)) continue;
    let s = 0; const o = i * D;
    for (let d = 0; d < D; d++) s += V[o + d] * q[d];
    all.push([i, s]);
  }
  return all.sort((x, y) => y[1] - x[1]).slice(0, k);
}
// How alike two steps are: the cosine of (b − a) and (d − c).
function stepSim(a, b, c, d) {
  const [A, B, Cc, Dd] = [a, b, c, d].map(P.vecOfPoint);
  let s = 0, x = 0, y = 0;
  for (let k = 0; k < A.length; k++) { const u = B[k] - A[k], v = Dd[k] - Cc[k]; s += u * v; x += u * u; y += v * v; }
  return s / (Math.sqrt(x * y) || 1);
}
const phone = () => window.matchMedia('(max-width: 900px)').matches;
const toStage = (block = 'start') => { if (phone() && !$('#space').classList.contains('full')) $('#proj-stage').scrollIntoView({ behavior: P.reduceMotion ? 'auto' : 'smooth', block }); };
const playing = (on) => $('#space').classList.toggle('playing', on);
const wy = (w) => '<span class="wy">' + esc(w) + '</span>';

/* ---------- questions (each returns { prompt, sub, opts, ans, vals, anchors, why }, or null to try again) ---------- */
const MAKE = {
  math() {
    const left = MATH.filter((m) => !G.used.has(m.join()));
    const [a, b, c, d] = G.round === 0 && !prog.right.math ? MATH[0] : pick(left);
    G.used.add([a, b, c, d].join());
    const st = W(), ids = [a, b, c].map((w) => st.index.get(w));
    if (ids.some((x) => x === undefined) || [a, b, c, d].some((w) => P.pi(w) < 0)) return null;
    const top = topOf(mathVector(...ids), new Set(ids), 16);
    if (st.words[top[0][0]] !== d) return null;       // only ask what this model really gets right
    const others = top.slice(1).filter(([i]) => P.pi(st.words[i]) >= 0 && st.words[i].length > 2 && !SKIP.test(st.words[i]));
    if (others.length < 3) return null;
    const three = others.slice(0, 7).sort(() => Math.random() - 0.5).slice(0, 3);
    const opts = shuffle([top[0], ...three]), vals = opts.map((o) => o[1]), pis = opts.map((o) => P.pi(st.words[o[0]]));
    const ans = P.pi(d), A = P.pi(a), B = P.pi(b), Cc = P.pi(c);
    return { prompt: '<span class="wa">' + a + '</span> − <span class="wb">' + b + '</span> + <span class="wc">' + c + '</span> ≈ ?',
      sub: 'Start at "' + a + '", take away "' + b + '", add "' + c + '". Which word do you land closest to?', opts: pis, ans, vals,
      anchors: [mk(A, C.a), mk(B, C.b), mk(Cc, C.c)],
      why: 'The step from <strong>' + b + '</strong> to <strong>' + c + '</strong> shares part of its direction with the step from <strong>' + a + '</strong> to <strong>' + d + '</strong>. Similarity of the two steps: <strong>' + stepSim(B, Cc, A, ans).toFixed(2) + '</strong> (unrelated steps: about 0, exactly parallel: 1).',
      arrows: [{ a: B, b: Cc, color: C.c }, { a: A, b: ans, color: C.y }], show: [A, B, Cc, ans], showText: 'See the arrows' };
  },
  near() {
    const t = pick(TOPIC_NAMES), same = shuffle(inCloud(TOPICS[t])), a = same[0];
    const other = shuffle(TOPIC_NAMES.filter((x) => x !== t)).slice(0, 2).map((x) => pick(inCloud(TOPICS[x])));
    if (same.length < 3 || G.used.has(a)) return null;
    const opts = shuffle([same[1], same[2], ...other]), vals = opts.map((o) => P.sim(a, o)), sorted = vals.slice().sort((x, y) => y - x);
    if (sorted[0] - sorted[1] < 0.06) return null;    // no coin flips
    G.used.add(a);
    const ans = opts[vals.indexOf(sorted[0])];
    return { prompt: 'Which word is closest to ' + wy(P.word(a)) + '?', sub: 'Closest in our model, measured with all ' + W().D + ' numbers.', opts, ans, vals, anchors: [mk(a, C.y, { solid: true, big: true })],
      why: '<strong>' + esc(P.word(a)) + '</strong> and <strong>' + esc(P.word(ans)) + '</strong> appeared near similar words in the text our model read, so their numbers point the most similar way (' + sorted[0].toFixed(2) + ').',
      look: a };
  },
  odd() {
    const t = pick(TOPIC_NAMES), u = pick(TOPIC_NAMES.filter((x) => x !== t)), same = shuffle(inCloud(TOPICS[t])).slice(0, 3), odd = pick(inCloud(TOPICS[u]));
    if (same.length < 3 || G.used.has(odd)) return null;
    const opts = shuffle([...same, odd]);
    const avg = opts.map((o) => opts.filter((x) => x !== o).reduce((s, x) => s + P.sim(o, x), 0) / 3);
    const k = avg.indexOf(Math.min(...avg)), sorted = avg.slice().sort((x, y) => x - y);
    if (opts[k] !== odd || sorted[1] - sorted[0] < 0.07) return null;
    G.used.add(odd);
    return { prompt: 'Which word does not belong?', sub: 'Three of these point a similar way. One is off on its own.', opts, ans: odd, vals: avg, anchors: [],
      why: 'On average, <strong>' + esc(P.word(odd)) + '</strong> is the least similar to the other three (' + sorted[0].toFixed(2) + '). The model was never told what any of these words mean.', look: odd };
  },
};

/* ---------- quiz rounds (word math, closest word, odd one out) ---------- */
const ROUNDS = 5;
function play(kind) {
  P.openTab('play');
  P.closeResults(); if (S.selected >= 0) P.clearAll();
  P.setAutoRotate(false); restoreView();
  if (S.isolated) P.showAll();
  playing(true); toStage();
  if (kind === 'hunt') return playHunt();
  G = { kind, round: 0, got: 0, res: [], pts: 0, used: new Set() };
  nextQ();
}
function nextQ() {
  P.setArrows([]);
  let q = null;
  for (let t = 0; t < 400 && !q; t++) q = MAKE[G.kind]();
  if (!q) { G.used.clear(); q = MAKE[G.kind](); if (!q) return quit(); }
  G.q = q; G.done = false; G.hint = false; G.out = new Set();
  const back = before; restoreView();
  P.setMarks([...q.anchors, ...q.opts.map((i, k) => mk(i, C.white, { tag: LETTERS[k] }))]);
  P.setPickHook((i) => { if (!G || G.done) return false; const k = G.q.opts.indexOf(i); if (k >= 0 && !G.out.has(i)) answer(i); return true; });
  if (back) setTimeout(() => P.setCamHome(), 60); else P.setCamHome();
  setTimeout(() => { if (G && G.q === q && !G.done) P.flyToList(S.marks.map((m) => m.i), 1.25); }, 950);
  renderQ();
  say('Question ' + (G.round + 1) + ' of ' + ROUNDS);
}
function dots() { return '<span class="q-dots" aria-hidden="true">' + Array.from({ length: ROUNDS }, (_, k) => '<i class="' + (G.res[k] === true ? 'ok' : G.res[k] === false ? 'no' : k === G.round ? 'cur' : '') + '"></i>').join('') + '</span>'; }
function renderQ() {
  const q = G.q, g = GAMES.find((x) => x[0] === G.kind), mx = Math.max(...q.vals, 0.01);
  pane.innerHTML = '<div class="q-top"><strong>' + g[2] + '</strong><span class="hint">' + (G.round + 1) + ' of ' + ROUNDS + '</span>' + dots() +
    '<button type="button" class="q-x" data-q="quit" aria-label="Leave the game">' + icon('x') + '</button></div>' +
    '<p class="q-prompt">' + q.prompt + '</p><p class="q-sub">' + q.sub + '</p>' +
    '<ul class="q-opts">' + q.opts.map((i, k) => {
      const st = !G.done ? (G.out.has(i) ? ' out' : '') : i === q.ans ? ' ok' : i === G.picked ? ' no' : '';
      return '<li><button type="button" class="q-opt' + st + '" data-q="ans" data-opt="' + i + '"' + (G.done || G.out.has(i) ? ' disabled' : '') + '>' +
        (G.done ? '<span class="bar" style="width:' + Math.max(0, q.vals[k] / mx * 100).toFixed(0) + '%"></span>' : '') +
        '<span class="k">' + LETTERS[k] + '</span><span class="t">' + esc(P.word(i)) + '</span>' + (G.done ? '<span class="v">' + q.vals[k].toFixed(2) + '</span>' : '<span></span>') + '</button></li>';
    }).join('') + '</ul>' +
    (G.done
      ? '<div class="q-res ' + (G.ok ? 'good' : 'bad') + '"><div class="head">' + icon(G.ok ? 'circle-check' : 'bulb') + (G.ok ? 'Right! +' + G.gain : 'Not this one. It is "' + esc(P.word(q.ans)) + '"') + '</div><p>' + q.why + '</p></div>' +
        '<div class="q-acts"><button type="button" class="btn small main" data-q="next">' + (G.round + 1 < ROUNDS ? 'Next question' : 'See your score') + '</button>' +
        (q.arrows ? '<button type="button" class="btn ghost small" data-q="show">' + q.showText + '</button>' : '<button type="button" class="btn ghost small" data-q="look">Look around</button>') + '</div>'
      : '<div class="q-acts">' + (G.hint ? '' : '<button type="button" class="btn ghost small" data-q="hint">' + icon('bulb') + 'Remove two (half points)</button>') + '<span class="hint">Tap an answer here, or its dot in the cloud.</span></div>');
}
function answer(i) {
  const q = G.q;
  G.done = true; G.picked = i; G.ok = i === q.ans; G.res[G.round] = G.ok;
  if (G.ok) {
    prog.streak++; prog.best = Math.max(prog.best, prog.streak);
    G.gain = (G.hint ? 50 : 100) + Math.min(prog.streak - 1, 5) * 10;
    G.got++; G.pts += G.gain; prog.right[G.kind]++;
    addPoints(G.gain);
    if (prog.right[G.kind] >= 3) badge(G.kind);
    if (prog.streak >= 5) badge('fire');
  } else { prog.streak = 0; save(); renderHud(); }
  P.setMarks([...q.anchors, ...q.opts.map((o, k) => (o === q.ans ? mk(o, C.y, { solid: true, big: true, tag: LETTERS[k] }) : mk(o, o === i ? C.b : '#9a9a9a', { tag: LETTERS[k] })))]);
  if (q.arrows) P.setArrows(q.arrows);
  if (!G.ok || q.arrows) P.flyToList(q.show || [q.ans, i, ...q.anchors.map((m) => m.i)], 1.4);
  renderQ();
  const n = pane.querySelector('[data-q="next"]'); if (n) n.focus({ preventScroll: true });
  if (phone() && n) n.scrollIntoView({ behavior: P.reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  say(G.ok ? 'Right. Plus ' + G.gain + ' points.' : 'Not this one. The answer is ' + P.word(q.ans) + '.');
}
function hint() {
  G.hint = true;
  shuffle(G.q.opts.filter((o) => o !== G.q.ans)).slice(0, 2).forEach((o) => G.out.add(o));
  P.setMarks(S.marks.filter((m) => !G.out.has(m.i)));
  renderQ();
}
function summary() {
  playing(false);
  const g = GAMES.find((x) => x[0] === G.kind), perfect = G.got === ROUNDS;
  if (perfect) { addPoints(200); G.pts += 200; confetti(80); }
  P.setPickHook(null); P.setMarks([]); P.setArrows([]); restoreView(); P.setCamHome();
  const other = GAMES[(GAMES.indexOf(g) + 1) % GAMES.length];
  pane.innerHTML = '<div class="q-top"><strong>' + g[2] + '</strong>' + dots() + '</div><div class="q-sum"><div class="big">' + G.got + ' of ' + ROUNDS + '</div><p><strong>+' + fmt(G.pts) + ' points</strong>' + (perfect ? ', including 200 for a perfect round' : '') + '</p><p>' +
    (perfect ? 'Perfect. You think like a word vector.' : G.got >= 3 ? 'Nicely done. The model would be proud.' : 'Tricky ones. Explore the cloud a little and try again.') + '</p></div>' +
    '<div class="q-acts"><button type="button" class="btn small main" data-q="play" data-game="' + G.kind + '">Play again</button><button type="button" class="btn ghost small main" data-q="play" data-game="' + other[0] + '">Try ' + other[2] + '</button></div>' +
    '<div class="q-acts"><button type="button" class="btn ghost small main" data-q="quit">All games</button></div>';
  G = null;
}

/* ---------- hot or cold ---------- */
const HEAT = [[1, 'Found it', '#ffdb00'], [10, 'Burning', '#ff5a36'], [50, 'Hot', '#fb923c'], [200, 'Warm', '#fac15a'], [1000, 'Lukewarm', '#a3c95a'], [3000, 'Cool', '#5fd3e6'], [1e9, 'Cold', '#76a9fa']];
const heat = (r) => HEAT.find((h) => r <= h[0]);
function playHunt() {
  const secret = pick(inCloud(SECRETS).filter((i) => i !== playHunt.last));
  playHunt.last = secret;
  const near = P.nearestTo(secret, S.N - 1), rank = new Map(near.map((n, k) => [n[0], k + 2]));   // 1 = the secret itself
  rank.set(secret, 1);
  const pool = TOPIC_NAMES.flatMap((t) => inCloud(TOPICS[t]));
  const startW = pick(pool.filter((i) => rank.get(i) > 400 && rank.get(i) < 4000)) || pool[0];
  G = { kind: 'hunt', secret, rank, near, guesses: [], hints: 0, msg: 'Here is a first word to get you going. Closer or farther?', done: false, over: false };
  P.setArrows([]); P.setCamHome();
  P.setPickHook((i) => { if (!G || G.kind !== 'hunt' || G.over) return false; guess(i); return true; });
  guess(startW, true);
}
function guess(i, free) {
  const old = G.guesses.find((g) => g.i === i);
  if (old) { G.msg = 'You already tried "' + P.word(i) + '".'; return renderHunt(i); }
  const r = G.rank.get(i), prev = G.guesses.length ? G.guesses[G.guesses.length - 1].r : null;
  G.guesses.push({ i, r, s: i === G.secret ? 1 : P.sim(i, G.secret), free });
  if (r === 1) return won();
  if (!free) G.msg = '"' + P.word(i) + '": ' + heat(r)[1].toLowerCase() + (prev ? (r < prev ? ', and getting warmer!' : ', you moved away.') : '.');
  say(G.msg);
  renderHunt(i);
  if (!free) P.flyToList([i, ...G.guesses.slice().sort((a, b) => a.r - b.r).slice(0, 2).map((g) => g.i)], 1.5);
}
function huntMarks() {
  P.setMarks(G.guesses.map((g) => mk(g.i, heat(g.r)[2], { solid: g.r <= 50, big: g.r <= 10 })));
}
function won() {
  const tries = G.guesses.filter((g) => !g.free).length, pts = Math.max(60, 320 - tries * 15 - G.hints * 40);
  G.over = true; G.msg = 'You found "' + P.word(G.secret) + '" in ' + tries + (tries === 1 ? ' guess' : ' guesses') + '!';
  prog.right.hunt++; prog.streak++; prog.best = Math.max(prog.best, prog.streak);
  addPoints(pts); confetti(70); badge('hunt'); if (prog.streak >= 5) badge('fire');
  G.pts = pts;
  renderHunt(G.secret); endHunt();
}
function endHunt() {
  P.setMarks([mk(G.secret, C.y, { solid: true, big: true }), ...G.guesses.filter((g) => g.i !== G.secret).map((g) => mk(g.i, heat(g.r)[2])), ...G.near.slice(0, 6).filter((n) => !G.guesses.some((g) => g.i === n[0])).map((n) => mk(n[0], C.white))]);
  P.flyToList([G.secret, ...G.near.slice(0, 6).map((n) => n[0])], 1.5);
}
const CLUES = [
  () => 'It has ' + P.word(G.secret).length + ' letters and starts with "' + P.word(G.secret)[0].toUpperCase() + '".',
  () => 'A close relative: "' + P.word((G.near.slice(8, 40).find((n) => !SKIP.test(P.word(n[0]))) || G.near[8])[0]) + '".',
  () => 'Almost next door: "' + P.word((G.near.slice(0, 8).find((n) => !P.word(n[0]).includes(P.word(G.secret).slice(0, 4))) || G.near[2])[0]) + '".',
];
function renderHunt(last) {
  if (!G.over) huntMarks();
  const list = G.guesses.slice().sort((a, b) => a.r - b.r);
  pane.innerHTML = '<div class="q-top"><strong>Hot or cold</strong><span class="hint">' + G.guesses.filter((g) => !g.free).length + ' guesses</span><button type="button" class="q-x" style="margin-left:auto" data-q="quit" aria-label="Leave the game">' + icon('x') + '</button></div>' +
    (G.over ? '<div class="q-res ' + (G.pts ? 'good' : 'bad') + '"><div class="head">' + icon(G.pts ? 'circle-check' : 'bulb') + esc(G.msg) + '</div><p>' + (G.pts ? '+' + G.pts + ' points. ' : '') + 'Its closest words: ' + G.near.slice(0, 5).map((n) => esc(P.word(n[0]))).join(', ') + '.</p></div><div class="q-acts"><button type="button" class="btn small main" data-q="play" data-game="hunt">New secret word</button><button type="button" class="btn ghost small" data-q="quit">All games</button></div>'
      : '<p class="q-prompt">I picked a secret word.</p><p class="q-sub">Guess a word, or click any dot. The warmer it gets, the closer its meaning is to mine.</p>' +
        '<form class="hunt-form" id="hunt-form" autocomplete="off"><label class="sr-only" for="hunt-in">Your guess</label><input id="hunt-in" placeholder="Type a guess" spellcheck="false" autocapitalize="none"><button class="btn small" type="submit">Guess</button></form>' +
        '<p class="hunt-msg">' + esc(G.msg) + '</p>') +
    '<ol class="hunt-list">' + list.slice(0, 12).map((g) => { const h = heat(g.r), w = Math.max(4, 100 - Math.log10(g.r) / 4 * 100); return '<li class="' + (g.i === last ? 'last' : '') + '"><span class="bar" style="width:' + w.toFixed(0) + '%;background:' + h[2] + '"></span><span class="t">' + esc(P.word(g.i)) + '</span><span style="color:' + h[2] + '">' + h[1] + '</span><span class="v">' + (g.r === 1 ? 'secret' : '#' + fmt(g.r)) + '</span></li>'; }).join('') + '</ol>' +
    (G.over ? '' : (G.hints ? CLUES.slice(0, G.hints).map((c) => '<p class="hunt-clue">' + icon2('bulb') + esc(c()) + '</p>').join('') : '') +
      '<div class="q-acts">' + (G.hints < CLUES.length ? '<button type="button" class="btn ghost small" data-q="clue">' + icon('bulb') + 'Clue (−40)</button>' : '') + '<button type="button" class="btn ghost small" data-q="give">Give up</button></div>' +
      '<p class="play-foot">#2 would be the closest word of all, #' + fmt(S.N) + ' the farthest.</p>');
}
function icon2(n) { return icon(n).replace('class="ic"', 'class="ic" style="display:inline-block;vertical-align:-0.2em;margin-right:0.4em;color:#ffdb00"'); }

/* ---------- guided tour ---------- */
const T = { on: false, n: 0 };
const TOUR = [
  { t: 'Every dot is a word', p: 'A computer gave each of these 10,000 words a list of 300 numbers, just from reading text. Here those numbers are squashed down to three.', run() { P.setCamHome(); P.setAutoRotate(!P.reduceMotion); } },
  { t: 'Close dots, close meaning', p: 'This is "music". The glowing lines lead to its closest words. Nobody told the model they go together.', run() { P.select(P.pi('music'), { tab: false }); } },
  { t: 'Colors are neighborhoods', p: 'Words with similar numbers were grouped automatically. Here is one whole group, lit up.', run() { P.showCluster(S.cur.clusters[P.pi('computer')]); P.setCamHome(); P.setAutoRotate(!P.reduceMotion); } },
  { t: 'Find any word', p: 'Type a word here (or press the / key) and fly straight to it. Or click any dot you like.', hl: '.stage-search', run() { P.select(P.pi('ocean'), { tab: false }); } },
  { t: 'Directions mean something', p: 'From "man" to "woman" and from "king" to "queen": two steps that share part of their direction. That is why king − man + woman lands near queen.', async run() {
    P.clearAll(); const [m, w, k, q] = ['man', 'woman', 'king', 'queen'].map(P.pi);
    P.setMarks([mk(m, C.b), mk(w, C.c), mk(k, C.a), mk(q, C.y, { solid: true, big: true })]);
    P.setArrows([{ a: m, b: w, color: C.c }, { a: k, b: q, color: C.y }]);
    await explainView([m, w, k, q]);
  } },
  { t: 'Different views, same numbers', p: 't-SNE and UMAP show neighborhoods, PCA shows the big directions, and "Your axes" lets you choose what left and right mean.', hl: '.stage-method', run() { P.setCamHome(); } },
  { t: 'Now it is your turn', p: 'Play a game, earn points and collect badges. Or just wander: every dot is clickable.', hl: '#space-panel', run() { P.openTab('play'); P.setAutoRotate(!P.reduceMotion); } },
];
function tourClean() {
  document.querySelectorAll('.tour-hl').forEach((e) => e.classList.remove('tour-hl'));
  P.setMarks([]); P.setArrows([]); P.setAutoRotate(false); P.closeResults();
  if (S.selected >= 0 || S.matches.length) P.clearAll();
  restoreView();
}
function tourStep(n) {
  const step = TOUR[n];
  tourClean();
  T.on = true; T.n = n;
  const box = $('#tour');
  box.hidden = false;
  box.innerHTML = '<button type="button" class="q-x" data-q="tour-end" aria-label="End the tour">' + icon('x') + '</button><h3 id="tour-t">' + step.t + '</h3><p>' + step.p + '</p><div class="tour-bar"><span class="n">' + (n + 1) + ' of ' + TOUR.length + '</span>' +
    (n ? '<button type="button" class="btn ghost small" data-q="tour-back">Back</button>' : '') + '<button type="button" class="btn small" data-q="tour-next">' + (n + 1 < TOUR.length ? 'Next' : 'Start playing') + '</button></div>';
  P.setInsets();
  box.querySelector('[data-q="tour-next"]').focus({ preventScroll: true });
  if (step.hl) $(step.hl).classList.add('tour-hl');
  setTimeout(() => { if (T.on && T.n === n) step.run(); }, 60);
}
function tourEnd(finished) {
  tourClean();
  T.on = false; $('#tour').hidden = true; $('#space').classList.remove('touring'); P.setInsets();
  P.setCamHome(); P.openTab('play');
  if (finished && !prog.tour) { prog.tour = true; addPoints(50); badge('guide'); confetti(); }
  home();
}
function tour() {
  if (G) quit();
  toStage();
  if (S.isolated) P.showAll();
  if (S.method !== 'tsne') P.setMethod('tsne');
  if (S.dim !== 3) P.setDim(3);
  $('#space').classList.add('touring');
  tourStep(0);
}

/* ---------- wiring ---------- */
$('#space').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-q]');
  if (!b) return;
  const q = b.dataset.q;
  if (q === 'tour') { if (P.vecsReady() && S.cur) tour(); }
  else if (q === 'play') { if (P.vecsReady()) { P.setPickHook(null); play(b.dataset.game); } }
  else if (q === 'quit') { quit(); P.setCamHome(); }
  else if (q === 'ans') answer(Number(b.dataset.opt));
  else if (q === 'hint') hint();
  else if (q === 'next') { G.round++; if (G.round < ROUNDS) nextQ(); else { G.round = ROUNDS; summary(); } }
  else if (q === 'show') { b.disabled = true; toStage(); explainView(G.q.show); }
  else if (q === 'look') { P.flyToList([G.q.look, ...P.nearestTo(G.q.look, 12).map((n) => n[0])], 1.3); P.setMarks([...S.marks, ...P.nearestTo(G.q.look, 12).map((n) => n[0]).filter((i) => !S.marks.some((m) => m.i === i)).map((i) => mk(i, C.white))]); b.disabled = true; }
  else if (q === 'clue') { G.hints++; renderHunt(); }
  else if (q === 'give') { G.over = true; G.pts = 0; prog.streak = 0; save(); renderHud(); G.msg = 'It was "' + P.word(G.secret) + '".'; renderHunt(); endHunt(); }
  else if (q === 'tour-next') { if (T.n + 1 < TOUR.length) tourStep(T.n + 1); else tourEnd(true); }
  else if (q === 'tour-back') tourStep(T.n - 1);
  else if (q === 'tour-end') tourEnd(false);
  else if (q === 'reset') { prog = ZERO(); save(); renderHud(); home(); }
});
$('#space').addEventListener('submit', (e) => {
  if (e.target.id !== 'hunt-form') return;
  e.preventDefault();
  const w = window.WVP.norm($('#hunt-in').value);
  if (!w || !G) return;
  const i = P.pi(w);
  if (i < 0) { G.msg = '"' + w + '" has no dot in the cloud. Try a more common word.'; renderHunt(); } else guess(i);
  const n = $('#hunt-in'); if (n) n.focus({ preventScroll: true });
});
$('#hud-badges-btn').addEventListener('click', () => { if (G) return; P.openTab('play'); home(); $('#badges-h').scrollIntoView({ behavior: P.reduceMotion ? 'auto' : 'smooth', block: 'nearest' }); $('#space-panel').scrollTop = $('#space-panel').scrollHeight; });
document.addEventListener('wvp3d:ready', () => { if (T.on) tourEnd(false); if (G) quit(); else home(); });
document.addEventListener('wvp3d:failed', () => { failed = true; home(); });
document.addEventListener('wvp:model', () => { if (T.on) tourEnd(false); if (G) quit(); });
document.addEventListener('wvp3d:select', (e) => {
  if (e.detail.i < 0 || T.on) return;
  prog.visited++; save();
  badge('steps'); if (prog.visited >= 10) badge('hop');
});
document.addEventListener('wvp3d:isolate', () => badge('zoom'));
document.addEventListener('wvp3d:method', (e) => {
  if (!prog.methods.includes(e.detail.method)) { if (!T.on && !G) { prog.methods.push(e.detail.method); save(); } }
  if (prog.methods.length >= 4) badge('views');
});
renderHud();
home();
