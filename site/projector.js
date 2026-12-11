/* Word Vector Playground by HERE AND NOW AI (MIT): "Explore the space in 3D", the cloud at the top of the page.
   A point cloud of our 10,000 most common words. PCA, t-SNE and UMAP layouts are worked out in advance
   (training/build_projector.py) and shipped as small int16 files, fetched only when needed; "your axes", the
   isolated-words PCA and every cosine similarity are computed live from the same vectors as the rest of the page
   (window.WVP from app.js). Drawing uses three.js r170 (MIT), vendored in vendor/three-0.170.0/.
   The games, the points and the guided tour live in quest.js and use the small API exported at the end. */

const VENDOR = './vendor/three-0.170.0/';
const SCALE = 10;                 // world units for a layout that spans [-1, 1]
const MAX_RING = 200;             // search matches that get a ring and can get a label
const LANDMARKS = ['king', 'queen', 'paris', 'france', 'cat', 'dog', 'music', 'computer', 'happy', 'bank', 'river',
  'war', 'god', 'water', 'film', 'football', 'church', 'science', 'one', 'city', 'car', 'red', 'love', 'money'];

const STARTERS = ['music', 'king', 'ocean', 'paris', 'happy', 'computer', 'bank', 'football'];
const SURPRISE = ['ocean', 'guitar', 'volcano', 'winter', 'chess', 'coffee', 'pirate', 'dragon', 'castle', 'jazz', 'galaxy', 'robot', 'soccer', 'bread',
  'shark', 'desert', 'thunder', 'painting', 'library', 'wedding', 'dream', 'magic', 'algebra', 'diamond', 'train', 'garden', 'wolf', 'poetry', 'moon', 'spider'];

const $ = (s) => document.querySelector(s);
const section = $('#space');
const stage = $('#proj-stage');
const labelCanvas = $('#proj-labels-layer');
const lctx = labelCanvas.getContext('2d');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const OVER = [...document.querySelectorAll('[data-over]')];   // controls that labels must not cover

const S = {
  T: null, renderer: null, scene: null, camera: null, controls: null,
  base: null, hl: null, lines: null, started: false, onScreen: false, dirty: true, loop: 0,
  model: null, data: {}, cur: null, N: 0, ids: null,
  pos: null, from: null, to: null, anim: null, camAnim: null,
  dim: 3, method: 'tsne', pcs: [0, 1, 2], sphere: false, colorBy: 'cluster', labelsOn: true,
  selected: -1, neighbors: [], k: 10, matches: [], matchSet: null, query: '',
  isolated: null, vis: null, hover: -1, status: '', refDist: 30,
  sphereMean: {}, relayoutTok: 0, vecReady: false, piExtra: new Map(),
  marks: [], arrows: [], pickHook: null, trail: [], metric: 'sim', wheelOn: false, introDone: false, grid: null,
};

/* ---------- small helpers ---------- */
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(n) { return Number(n).toLocaleString('en-US'); }
function pct(x, d = 1) { return (x * 100).toFixed(d) + '%'; }
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return fmt(n) + (s[(v - 20) % 10] || s[v] || s[0]);
}
function W() { return window.WVP; }
function word(i) { return W().state.words[S.ids[i]]; }
function vecOf(vocabIndex) { const st = W().state; return st.V.subarray(vocabIndex * st.D, (vocabIndex + 1) * st.D); }
// Point number of a word, or -1 if it has no dot in the cloud.
function pi(w) {
  const v = W().state.index.get(W().norm(w));
  if (v === undefined || !S.cur) return -1;
  return v < S.cur.json.top ? v : (S.piExtra.has(v) ? S.piExtra.get(v) : -1);
}
function dims() { return W().state.D || 300; }
function icon(n) { return '<svg class="ic" aria-hidden="true"><use href="vendor/tabler-icons-3.19.0/icons.svg#i-' + n + '"/></svg>'; }
function emit(name, detail) { document.dispatchEvent(new CustomEvent('wvp3d:' + name, { detail })); }
function hexRgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function setLoading(msg) {
  const el = $('#proj-loading');
  if (!msg) { el.hidden = true; return; }
  el.hidden = false; $('#proj-loading-text').textContent = msg;
}

/* The 3D stage is always black (the brand's look), whatever the page theme. Brand yellow is kept for what you pick,
   so no group uses yellow. */
const PALETTE = ['#76a9fa', '#f98080', '#31c48d', '#ac94fa', '#5fd3e6', '#f17eb8', '#d6a77a', '#a3c95a', '#9fb7f5', '#fb923c', '#cbd5e1', '#2dd4bf'];
const TH = {
  bg: hexRgb('#0a0a0a'), ink: hexRgb('#ffffff'), one: hexRgb('#7fd1cc'), rankHi: hexRgb('#e6fffd'), rankLo: hexRgb('#2b6662'),
  brand: hexRgb('#ffdb00'), match: hexRgb('#ffdb00'), palette: PALETTE.map(hexRgb),
};
function theme() { return TH; }

/* ---------- loading ---------- */
function fetchOk(u) { return fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; }); }

async function loadData(key) {
  if (S.data[key]) return S.data[key];
  const json = await fetchOk('data/' + key + '/projector.json').then((r) => r.json());
  const groups = await fetchOk(json.groups_file).then((r) => r.arrayBuffer());
  const N = json.points, layouts = {};
  json.layouts.forEach((l) => { layouts[l.key] = { dims: l.dims, a: null, file: l.file, variance: l.variance }; });
  const ids = new Int32Array(N);
  for (let i = 0; i < N; i++) ids[i] = i < json.top ? i : json.extra_ids[i - json.top];
  return (S.data[key] = { json, N, ids, layouts, clusters: new Uint8Array(groups) });
}
// The layout file the current choices need (null when the positions are computed live).
function neededLayout() {
  if (S.method === 'tsne' || S.method === 'umap') return S.method + S.dim;
  if (S.method === 'pca' && !(S.isolated && S.isolated.size >= 3)) return S.sphere ? 'pca-sphere' : 'pca';
  return null;
}
async function ensureLayout(d, key) {
  const l = d.layouts[key];
  if (!l.a) l.a = new Int16Array(await fetchOk(l.file).then((r) => r.arrayBuffer()));
  return l;
}
function vecsReady() { const st = W() && W().state; return !!(st && st.V && st.model === S.model); }

// The words arrive first, so the cloud can appear while the (bigger) vectors are still downloading.
function waitForWords() {
  return new Promise((resolve) => {
    const ok = () => W() && W().state.N && W().state.model;
    if (ok()) return resolve();
    document.addEventListener('wvp:words', () => resolve(), { once: true });
  });
}

async function start() {
  if (S.started) return;
  S.started = true;
  setLoading('Loading 10,000 words in 3D…');
  try {
    const [T, oc] = await Promise.all([import(VENDOR + 'three.module.min.js'), import(VENDOR + 'OrbitControls.js')]);
    S.T = T;
    await waitForWords();
    if (!initThree(T, oc.OrbitControls)) return;
    bindUI();
    await useModel(W().state.model, true);
    setLoading('');
    if (vecsReady()) vectorsArrived();
  } catch (e) {
    fail('Could not load the 3D view (' + e.message + '). The rest of the page still works.');
  }
}
function fail(msg) { setLoading(msg); $('#proj-loading').classList.add('failed'); emit('failed', {}); }
function vectorsArrived() {
  if (!S.cur || !vecsReady()) return;
  S.vecReady = true;
  document.querySelectorAll('[data-dims]').forEach((el) => { el.textContent = dims(); });
  if (S.selected >= 0) { S.neighbors = nearestTo(S.selected, S.k); updateColors(); rebuildHighlight(); renderSelection(); }
  if (S.method === 'custom') relayout('animate');
  emit('ready', { model: S.model });
}

async function useModel(key, first) {
  if (!first) setLoading('Loading the ' + (key === 'cbow' ? 'CBOW' : 'Skip-gram') + ' cloud…');
  const d = await loadData(key);
  if (W().state.model !== key) return;   // the visitor switched again meanwhile
  S.model = key; S.cur = d;
  const sizeChanged = S.N !== d.N;
  S.N = d.N; S.ids = d.ids;
  S.piExtra = new Map(d.json.extra_ids.map((v, j) => [v, d.json.top + j]));
  if (sizeChanged || !S.pos) allocate(d.N);
  fillPcaSelects();
  S.neighbors = S.selected >= 0 ? nearestTo(S.selected, S.k) : [];
  await relayout(first ? 'intro' : 'animate', true);
  renderSelection(); renderLegend(); if (S.query) runSearch(S.query);
  setLoading('');
  if (!first) vectorsArrived();
}

/* ---------- three.js scene ---------- */
const VERT = `
  attribute float size; attribute vec3 color; attribute vec3 ring;
  varying vec3 vColor; varying vec3 vRing; varying float vFade;
  uniform float uPx; uniform float uRef; uniform vec2 uFog; uniform float uMax;
  void main() {
    vColor = color; vRing = ring; vFade = 0.0;
    if (size <= 0.0) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // hidden: outside the view
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float s = size * uPx * clamp(uRef / max(-mv.z, 0.001), 0.6, uMax);
    vFade = clamp((-mv.z - uFog.x) / max(uFog.y - uFog.x, 0.001), 0.0, 1.0);   // far dots fade, so you can see depth
    gl_PointSize = max(s, 2.0 * uPx);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG_BASE = `
  varying vec3 vColor; varying float vFade; uniform vec3 uBg;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c);
    if (r2 > 0.25) discard;
    vec3 col = vColor * (1.0 - 0.35 * smoothstep(0.02, 0.25, r2));   // a little shading, like a small ball
    gl_FragColor = vec4(mix(col, uBg, vFade * 0.72), 1.0);
  }`;
const FRAG_RING = `
  varying vec3 vColor; varying vec3 vRing;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    gl_FragColor = vec4(r > 0.36 ? vRing : vColor, 1.0);
  }`;

function initThree(T, OrbitControls) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    fail('Your browser cannot draw 3D graphics here (WebGL is off or not available). The rest of the page works as usual.');
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const gl = renderer.domElement;
  gl.className = 'proj-gl';
  gl.addEventListener('webglcontextrestored', () => { S.dirty = true; });
  gl.tabIndex = 0;
  gl.setAttribute('role', 'application');
  gl.setAttribute('aria-label', 'A 3D cloud of word dots. Arrow keys turn it, plus and minus zoom. Or use the search box and the panel beside it.');
  stage.insertBefore(gl, labelCanvas);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 0.05, 2000);
  camera.position.set(0, 0, 30);
  const controls = new OrbitControls(camera, gl);
  controls.enableDamping = !reduceMotion;
  controls.dampingFactor = 0.12;
  controls.autoRotateSpeed = 0.7;
  controls.zoomSpeed = 1.1;
  controls.minDistance = 0.15;
  controls.screenSpacePanning = true;
  controls.addEventListener('change', () => { S.dirty = true; });
  controls.addEventListener('start', () => {
    S.userMoved = true; S.camAnim = null;
    if (controls.autoRotate) setAutoRotate(false);
  });

  const mkMat = (frag, top) => new T.ShaderMaterial({
    uniforms: { uPx: { value: renderer.getPixelRatio() }, uRef: { value: 30 }, uMax: { value: top ? 1.25 : 2.4 }, uFog: { value: new T.Vector2(20, 45) }, uBg: { value: new T.Vector3(...TH.bg) } },
    vertexShader: VERT, fragmentShader: frag, depthTest: !top, depthWrite: !top, transparent: false,
  });
  const base = new T.Points(new T.BufferGeometry(), mkMat(FRAG_BASE, false));
  const hl = new T.Points(new T.BufferGeometry(), mkMat(FRAG_RING, true));
  hl.renderOrder = 3;
  const lines = new T.LineSegments(new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0xffdb00, transparent: true, opacity: 0.38, depthTest: false }));
  lines.renderOrder = 2;
  // A quiet grid floor: something to steer by while you turn.
  const grid = new T.GridHelper(64, 32, 0x8a7a12, 0x4a4520);
  grid.material.transparent = true; grid.material.opacity = 0.42; grid.material.depthWrite = false;
  grid.position.y = -11;
  scene.add(grid);
  [base, hl, lines].forEach((o) => { o.frustumCulled = false; scene.add(o); });

  Object.assign(S, { renderer, scene, camera, controls, base, hl, lines, grid });
  renderer.setClearColor(0x000000, 0);
  resize();
  new ResizeObserver(resize).observe(stage);
  bindPointer(gl);
  return true;
}

function allocate(N) {
  const T = S.T;
  S.pos = new Float32Array(N * 3);
  S.vis = new Uint8Array(N).fill(1);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(S.pos, 3));
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('size', new T.BufferAttribute(new Float32Array(N), 1));
  g.setAttribute('ring', new T.BufferAttribute(new Float32Array(N * 3), 3));
  S.base.geometry.dispose();
  S.base.geometry = g;
}

function resize() {
  if (!S.renderer) return;
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  S.renderer.setSize(w, h, false);
  S.camera.aspect = w / h;
  setInsets();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  labelCanvas.width = Math.round(w * dpr); labelCanvas.height = Math.round(h * dpr);
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  S.dirty = true;
}

// The part of the stage that controls and cards leave free: the cloud is centered and framed there.
function insets() {
  const w = stage.clientWidth, h = stage.clientHeight, small = w < 560, tour = $('#tour'), mini = $('#proj-mini');
  const below = (el) => (el && !el.hidden && el.offsetHeight ? h - el.offsetTop : 0);
  const bottom = Math.max(small ? 52 : 0, below(tour), below(mini));
  return { w, h, top: small ? 56 : 0, bottom: Math.min(bottom, h * 0.6), right: small ? 58 : 0 };
}
function fitFactor() { const n = insets(); return Math.min(n.h - n.top - n.bottom, n.w - n.right) / n.h; }
function setInsets() {
  if (!S.camera) return;
  const n = insets();
  S.camera.setViewOffset(n.w, n.h, n.right / 2, (n.bottom - n.top) / 2, n.w, n.h);
  S.camera.updateProjectionMatrix();
  S.dirty = true;
}

/* ---------- layouts ---------- */
function sphereMean() {
  if (S.sphereMean[S.model]) return S.sphereMean[S.model];
  const D = W().state.D, m = new Float32Array(D);
  for (let i = 0; i < S.N; i++) { const v = vecOf(S.ids[i]); for (let d = 0; d < D; d++) m[d] += v[d] / S.N; }
  return (S.sphereMean[S.model] = m);
}
// The vector the projection uses: as trained (unit length), or "spherized" (centered, then unit length again).
function viewVec(vocabIndex) {
  const v = vecOf(vocabIndex);
  if (!S.sphere) return v;
  const m = sphereMean(), D = v.length, o = new Float32Array(D);
  let n = 0;
  for (let d = 0; d < D; d++) { o[d] = v[d] - m[d]; n += o[d] * o[d]; }
  n = Math.sqrt(n) || 1;
  for (let d = 0; d < D; d++) o[d] /= n;
  return o;
}

function parseSide(text) {
  const st = W().state, out = [], bad = [];
  String(text || '').split(/[,\s]+/).map((w) => W().norm(w)).filter(Boolean).forEach((w) => {
    const i = st.index.get(w);
    if (i === undefined) bad.push(w); else out.push(i);
  });
  return { ids: out, bad };
}
function direction(a, b) {
  const A = parseSide(a), B = parseSide(b);
  const bad = A.bad.concat(B.bad);
  if (bad.length) return { error: bad.map((w) => '"' + esc(w) + '"').join(', ') + ' ' + (bad.length > 1 ? 'are' : 'is') + ' not among our ' + fmt(W().state.N) + ' words.' };
  if (!A.ids.length || !B.ids.length) return null;
  const D = W().state.D, dir = new Float32Array(D);
  A.ids.forEach((i) => { const v = viewVec(i); for (let d = 0; d < D; d++) dir[d] -= v[d] / A.ids.length; });
  B.ids.forEach((i) => { const v = viewVec(i); for (let d = 0; d < D; d++) dir[d] += v[d] / B.ids.length; });
  let n = 0; for (let d = 0; d < D; d++) n += dir[d] * dir[d];
  n = Math.sqrt(n);
  if (!n) return { error: 'Both ends of an axis are the same words.' };
  for (let d = 0; d < D; d++) dir[d] /= n;
  return { dir, label: a.trim() + ' → ' + b.trim() };
}

// PCA of a few points (the isolated ones), live: covariance (300 x 300) + power iteration.
function subsetPca(list, k) {
  const D = W().state.D, n = list.length, mean = new Float64Array(D);
  const rows = list.map((i) => viewVec(S.ids[i]));
  rows.forEach((r) => { for (let d = 0; d < D; d++) mean[d] += r[d] / n; });
  const X = rows.map((r) => { const c = new Float64Array(D); for (let d = 0; d < D; d++) c[d] = r[d] - mean[d]; return c; });
  const C = new Float64Array(D * D);
  X.forEach((x) => { for (let a = 0; a < D; a++) { const xa = x[a]; if (!xa) continue; for (let b = a; b < D; b++) C[a * D + b] += xa * x[b]; } });
  for (let a = 0; a < D; a++) for (let b = 0; b < a; b++) C[a * D + b] = C[b * D + a];
  let total = 0; for (let a = 0; a < D; a++) total += C[a * D + a];
  const comps = [], ratio = [];
  for (let c = 0; c < k; c++) {
    let v = new Float64Array(D); for (let d = 0; d < D; d++) v[d] = Math.sin(d * 12.9898 + c * 78.233) + 1.5;
    let lam = 0;
    for (let it = 0; it < 200; it++) {
      const w = new Float64Array(D);
      for (let a = 0; a < D; a++) { let t = 0; const o = a * D; for (let b = 0; b < D; b++) t += C[o + b] * v[b]; w[a] = t; }
      comps.forEach((u) => { let p = 0; for (let d = 0; d < D; d++) p += w[d] * u[d]; for (let d = 0; d < D; d++) w[d] -= p * u[d]; });
      let nm = 0; for (let d = 0; d < D; d++) nm += w[d] * w[d]; nm = Math.sqrt(nm);
      if (!nm) break;
      for (let d = 0; d < D; d++) w[d] /= nm;
      lam = nm; v = w;
    }
    comps.push(v); ratio.push(total ? lam / total : 0);
  }
  const coords = X.map((x) => comps.map((u) => { let p = 0; for (let d = 0; d < D; d++) p += x[d] * u[d]; return p; }));
  return { coords, ratio };
}

// Work out where every dot should go for the current choices. Returns the status line too.
function computeTarget() {
  const N = S.N, to = new Float32Array(N * 3), L = S.cur.layouts, three = S.dim === 3;
  const iso = S.isolated ? [...S.isolated] : null;
  const D0 = dims();
  const showing = iso ? 'Showing <strong>' + fmt(iso.length) + '</strong> of ' + fmt(N) + ' words' : '<strong>' + fmt(N) + '</strong> words';
  if (S.method === 'pca' && iso && iso.length >= 3 && vecsReady()) {
    const k = three ? 3 : 2, r = subsetPca(iso, k);
    let mx = 0; r.coords.forEach((c) => c.forEach((x) => { mx = Math.max(mx, Math.abs(x)); }));
    mx = mx || 1;
    to.set(S.pos);
    iso.forEach((i, j) => { for (let c = 0; c < 3; c++) to[i * 3 + c] = c < k ? r.coords[j][c] / mx * SCALE : 0; });
    const sum = r.ratio.reduce((a, b) => a + b, 0);
    return { to, status: showing + ' · PCA worked out again for just these words: the ' + k + ' directions shown keep ' +
      r.ratio.map((x) => pct(x)).join(' + ') + ' = <strong>' + pct(sum) + '</strong> of their spread.' };
  }
  if (S.method === 'pca') {
    const l = L[S.sphere ? 'pca-sphere' : 'pca'], a = l.a, dd = l.dims, pcs = S.pcs;
    for (let i = 0; i < N; i++) {
      to[i * 3] = a[i * dd + pcs[0]] / 32767 * SCALE;
      to[i * 3 + 1] = a[i * dd + pcs[1]] / 32767 * SCALE;
      to[i * 3 + 2] = three ? a[i * dd + pcs[2]] / 32767 * SCALE : 0;
    }
    const used = (three ? pcs : pcs.slice(0, 2)), v = used.map((p) => l.variance[p]);
    const sum = v.reduce((x, y) => x + y, 0);
    return { to, status: showing + ' · PCA: ' + used.map((p, j) => ['x', 'y', 'z'][j] + ' = component ' + (p + 1) + ' (' + pct(v[j]) + ')').join(', ') +
      '. Together they keep <strong>' + pct(sum) + '</strong> of the spread' + (S.sphere ? ' (spherized)' : '') + '; the rest is in the other ' +
      (D0 - used.length) + ' directions.' };
  }
  if (S.method === 'tsne' || S.method === 'umap') {
    const l = L[S.method + S.dim], a = l.a, dd = l.dims;
    for (let i = 0; i < N; i++) {
      to[i * 3] = a[i * dd] / 32767 * SCALE;
      to[i * 3 + 1] = a[i * dd + 1] / 32767 * SCALE;
      to[i * 3 + 2] = dd === 3 ? a[i * dd + 2] / 32767 * SCALE : 0;
    }
    const name = S.method === 'tsne' ? 't-SNE' : 'UMAP';
    return { to, status: showing + ' · ' + name + ' in ' + S.dim + 'D. Close neighbors stay close; the gaps between far-apart groups mean little.' };
  }
  // Your axes
  if (!vecsReady()) return { to: null, status: 'Loading the word vectors… your axes will appear in a moment.' };
  const axes = [['x', $('#cx-a').value, $('#cx-b').value], ['y', $('#cy-a').value, $('#cy-b').value]];
  if (three) axes.push(['z', $('#cz-a').value, $('#cz-b').value]);
  const dirs = [];
  for (const [ax, a, b] of axes) {
    const r = direction(a, b);
    if (r && r.error) return { to: null, status: '<span class="error">' + ax + ' axis: ' + r.error + '</span>' };
    if (!r) { if (ax === 'z') continue; return { to: null, status: '<span class="error">Give the ' + ax + ' axis a word at each end.</span>' }; }
    dirs.push({ ax, ...r });
  }
  const D = W().state.D;
  dirs.forEach((dr, c) => {
    const vals = new Float32Array(N);
    let mean = 0;
    for (let i = 0; i < N; i++) {
      const v = viewVec(S.ids[i]); let p = 0;
      for (let d = 0; d < D; d++) p += v[d] * dr.dir[d];
      vals[i] = p; mean += p / N;
    }
    let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(vals[i] - mean));
    mx = mx || 1;
    for (let i = 0; i < N; i++) to[i * 3 + c] = (vals[i] - mean) / mx * SCALE;
  });
  const cos = [];
  for (let a = 0; a < dirs.length; a++) for (let b = a + 1; b < dirs.length; b++) {
    let p = 0; for (let d = 0; d < D; d++) p += dirs[a].dir[d] * dirs[b].dir[d];
    cos.push('cos(' + dirs[a].ax + ', ' + dirs[b].ax + ') = ' + p.toFixed(2));
  }
  return { to, status: showing + ' · ' + dirs.map((d) => d.ax + ': <strong>' + esc(d.label) + '</strong>').join(' · ') +
    (cos.length ? '. How alike the axis directions are: ' + cos.join(', ') + ' (0 = unrelated).' : '.') };
}

async function relayout(how, refit) {
  const tok = ++S.relayoutTok, need = neededLayout(), d = S.cur;
  if (need && !d.layouts[need].a) {
    const busy = setTimeout(() => setLoading('Loading this view…'), 250);
    try { await ensureLayout(d, need); } catch (e) {
      clearTimeout(busy); setLoading('');
      $('#proj-status').innerHTML = '<span class="error">Could not load this view (' + esc(e.message) + '). Please try again.</span>';
      return;
    }
    clearTimeout(busy);
    if (how !== 'intro') setLoading('');
    if (tok !== S.relayoutTok || d !== S.cur) return;   // a newer choice replaced this one
  }
  const r = computeTarget();
  $('#proj-status').innerHTML = r.status;
  if (!r.to) { S.dirty = true; return; }
  const intro = how === 'intro' && !reduceMotion;
  const animate = how === 'animate' && !reduceMotion;
  if (intro) {
    // The cloud unfolds from a small ball.
    S.from = new Float32Array(r.to.length);
    for (let k = 0; k < r.to.length; k++) S.from[k] = r.to[k] * 0.06 + (Math.random() - 0.5) * 0.5;
    S.to = r.to; S.pos.set(S.from); S.anim = { t0: performance.now(), dur: 1900 };
  } else if (animate) {
    S.from = Float32Array.from(S.pos); S.to = r.to; S.anim = { t0: performance.now(), dur: 850 };
  } else {
    S.pos.set(r.to); S.anim = null;
  }
  S.base.geometry.attributes.position.needsUpdate = true;
  let low = [];
  for (let i = 0; i < S.N; i++) if (S.vis[i]) low.push(r.to[i * 3 + 1]);
  low.sort((a, b) => a - b);
  S.grid.position.y = low[Math.floor(low.length * 0.002)] - 0.8;
  S.grid.visible = S.dim === 3;
  updateSizes(); updateColors(); rebuildHighlight();
  if (refit !== false) fitCamera(r.to, animate);
  if (S.selected >= 0 && how === 'animate') renderSelection();
  S.dirty = true;
}

/* ---------- camera ---------- */
function fitCamera(target, animate) {
  const N = S.N, idx = [];
  for (let i = 0; i < N; i++) if (S.vis[i]) idx.push(i);
  const n = idx.length;
  if (!n) return;
  // Center on the middle of the box that holds 99% of the dots, so a few far-away outliers don't shrink the view.
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(f * (arr.length - 1))))];
  const lo = n < 200 ? 0 : 0.005, hi = n < 200 ? 1 : 0.995, c = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const v = idx.map((i) => target[i * 3 + k]).sort((a, b) => a - b);
    c[k] = (q(v, lo) + q(v, hi)) / 2;
  }
  const [cx, cy, cz] = c;
  const ds = idx.map((i) => Math.hypot(target[i * 3] - cx, target[i * 3 + 1] - cy, target[i * 3 + 2] - cz)).sort((a, b) => a - b);
  let r = n < 200 ? ds[n - 1] * 1.08 : q(ds, 0.995);
  r = Math.max(r, n < 200 ? 0.12 : 0.5);
  const cam = S.camera, fov = cam.fov * Math.PI / 180;
  const fit = fitFactor();   // keep the cloud inside the free part of the stage
  const dist = r / Math.sin(fov / 2) / fit * (n < 200 ? 1.3 : S.dim === 3 ? 0.97 : 0.98);
  S.refDist = dist;
  const tgt = new S.T.Vector3(cx, cy, cz);
  const p = S.dim === 3 && n >= 200 ? new S.T.Vector3(cx + dist * 0.22, cy + dist * 0.2, cz + dist * 0.955) : new S.T.Vector3(cx, cy, cz + dist);
  S.controls.maxDistance = dist * 2.2;
  if (animate) S.camAnim = { t0: performance.now(), dur: 750, p0: cam.position.clone(), q0: S.controls.target.clone(), p1: p, q1: tgt, up0: cam.up.clone() };
  else { cam.position.copy(p); S.controls.target.copy(tgt); cam.up.set(0, 1, 0); cam.lookAt(tgt); S.controls.update(); }
  cam.near = dist / 100; cam.far = dist * 10; cam.updateProjectionMatrix();
  [S.base, S.hl].forEach((o) => { o.material.uniforms.uRef.value = dist; });
}

// Smoothly frame a few dots (used by selection, the games and the tour).
function flyTo(center, radius, pad = 1.5) {
  const cam = S.camera, tgt = S.controls.target, fov = cam.fov * Math.PI / 180, fit = fitFactor();
  const off = cam.position.clone().sub(tgt);
  if (S.dim === 2) off.set(0, 0, 1);
  const dist = Math.min(S.refDist * 1.1, Math.max(radius, 0.5) / Math.sin(fov / 2) / fit * pad);
  const q1 = new S.T.Vector3(...center), p1 = q1.clone().add(off.normalize().multiplyScalar(dist));
  if (reduceMotion) { cam.position.copy(p1); tgt.copy(q1); S.controls.update(); }
  else S.camAnim = { t0: performance.now(), dur: 900, p0: cam.position.clone(), q0: tgt.clone(), p1, q1 };
  S.dirty = true;
}
function at(i) { const P = S.anim ? S.to : S.pos; return [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; }
function dist3(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function flyToList(list, pad) {
  if (!list.length) return;
  const pts = list.map(at), c = [0, 1, 2].map((k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2);
  flyTo(c, Math.max(...pts.map((p) => dist3(p, c))), pad);
}
function zoomBy(f) {
  const cam = S.camera, tgt = S.controls.target, off = cam.position.clone().sub(tgt);
  const d = Math.min(S.controls.maxDistance, Math.max(S.controls.minDistance, off.length() * f));
  const p1 = tgt.clone().add(off.setLength(d));
  if (reduceMotion) { cam.position.copy(p1); S.controls.update(); }
  else S.camAnim = { t0: performance.now(), dur: 320, p0: cam.position.clone(), q0: tgt.clone(), p1, q1: tgt.clone() };
  S.dirty = true;
}
function resetView() { setAutoRotate(false); S.camera.up.set(0, 1, 0); fitCamera(S.anim ? S.to : S.pos, !reduceMotion); S.dirty = true; }

function setDim(d) {
  S.dim = d;
  document.querySelectorAll('#proj-dim button').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.dim) === d)));
  const c = S.controls;
  c.enableRotate = d === 3;
  c.mouseButtons.LEFT = d === 3 ? S.T.MOUSE.ROTATE : S.T.MOUSE.PAN;
  c.touches.ONE = d === 3 ? S.T.TOUCH.ROTATE : S.T.TOUCH.PAN;
  if (d === 2) setAutoRotate(false);
  $('#proj-rotate').disabled = d === 2;
  $('#proj-pc-z-wrap').hidden = d === 2;
  $('#cz-row').hidden = d === 2;
  $('#proj-dim-word').textContent = d + 'D';
  stage.classList.toggle('flat', d === 2);
  setTouch();
  if (S.cur) return relayout('animate');
}
// On a phone one finger up or down scrolls the page (the cloud is at the top of it); expanded, every finger moves the cloud.
function setTouch() {
  if (!S.renderer) return;
  const full = section.classList.contains('full');
  S.renderer.domElement.style.touchAction = full || S.dim === 2 ? 'none' : 'pan-y';
}
function setFull(on) {
  section.classList.toggle('full', on);
  document.documentElement.classList.toggle('space-full', on);
  const b = $('#proj-full');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); b.title = on ? 'Exit full screen (Esc)' : 'Full screen';
  b.innerHTML = icon(on ? 'minimize' : 'maximize');
  setTouch(); resize();
}
function openTab(name) {
  document.querySelectorAll('#space-tabs [role="tab"]').forEach((b) => {
    const on = b.dataset.tab === name;
    b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    $('#pane-' + b.dataset.tab).hidden = !on;
  });
  $('#space-panel').scrollTop = 0;
}

function setAutoRotate(on) {
  S.controls.autoRotate = on;
  const b = $('#proj-rotate');
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Stop turning' : 'Turn by itself';
}

/* ---------- colors, sizes, highlights ---------- */
function baseColor(i, th) {
  if (S.colorBy === 'cluster') return th.palette[S.cur.clusters[i] % th.palette.length];
  if (S.colorBy === 'rank') { const t = Math.min(1, Math.log(S.ids[i] + 1) / Math.log(S.N)); return mix(th.rankHi, th.rankLo, t); }
  return th.one;
}
function focusSet() {
  if (S.marks.length) return new Set([...S.marks.map((m) => m.i), ...(S.selected >= 0 ? [S.selected] : [])]);
  if (S.selected >= 0) return new Set([S.selected, ...S.neighbors.map((n) => n[0])]);
  if (S.matches.length) return S.matchSet;
  return null;
}
function updateColors() {
  if (!S.base || !S.cur) return;
  const th = theme(), col = S.base.geometry.attributes.color.array, f = focusSet();
  for (let i = 0; i < S.N; i++) {
    let c = baseColor(i, th);
    if (f && !f.has(i)) c = mix(c, th.bg, S.marks.length ? 0.78 : 0.7);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  S.base.geometry.attributes.color.needsUpdate = true;
  S.dirty = true;
}
function updateSizes() {
  const sz = S.base.geometry.attributes.size.array;
  const few = S.isolated && S.isolated.size < 400;
  const small = stage.clientWidth < 560;
  const s = few ? 8 : small ? 3 : 3.8;
  for (let i = 0; i < S.N; i++) sz[i] = S.vis[i] ? s : 0;
  S.base.geometry.attributes.size.needsUpdate = true;
}
function rebuildHighlight() {
  if (!S.hl || !S.cur) return;
  const th = theme(), list = [];
  const add = (i, color, ring, size) => { if (i >= 0 && S.vis[i]) list.push({ i, color, ring, size }); };
  S.matches.slice(0, MAX_RING).forEach((i) => add(i, baseColor(i, th), S.matches.length > 60 ? baseColor(i, th) : th.match, 8));
  S.neighbors.forEach((n) => add(n[0], baseColor(n[0], th), th.ink, 9));
  S.marks.forEach((m) => add(m.i, m.color, th.ink, m.big ? 15 : 12));
  if (S.hover >= 0 && S.hover !== S.selected) add(S.hover, baseColor(S.hover, th), th.ink, 10);
  if (S.selected >= 0 && !S.marks.some((m) => m.i === S.selected)) add(S.selected, th.brand, th.ink, 14);
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ring = new Float32Array(n * 3), size = new Float32Array(n);
  list.forEach((e, j) => { col.set(e.color, j * 3); ring.set(e.ring, j * 3); size[j] = e.size; });
  const T = S.T, g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.setAttribute('ring', new T.BufferAttribute(ring, 3));
  g.setAttribute('size', new T.BufferAttribute(size, 1));
  S.hl.geometry.dispose(); S.hl.geometry = g; S.hlList = list;
  const lg = new T.BufferGeometry();
  const segs = !S.marks.length && S.selected >= 0 && S.vis[S.selected] ? S.neighbors.filter((x) => S.vis[x[0]]) : [];
  lg.setAttribute('position', new T.BufferAttribute(new Float32Array(segs.length * 6), 3));
  S.lines.geometry.dispose(); S.lines.geometry = lg; S.lineList = segs;
  syncHighlightPositions();
  S.dirty = true;
}
function syncHighlightPositions() {
  if (!S.hlList) return;
  const p = S.hl.geometry.attributes.position.array;
  S.hlList.forEach((e, j) => { p[j * 3] = S.pos[e.i * 3]; p[j * 3 + 1] = S.pos[e.i * 3 + 1]; p[j * 3 + 2] = S.pos[e.i * 3 + 2]; });
  S.hl.geometry.attributes.position.needsUpdate = true;
  const l = S.lines.geometry.attributes.position.array, s = S.selected;
  S.lineList.forEach((nb, j) => {
    for (let c = 0; c < 3; c++) { l[j * 6 + c] = S.pos[s * 3 + c]; l[j * 6 + 3 + c] = S.pos[nb[0] * 3 + c]; }
  });
  S.lines.geometry.attributes.position.needsUpdate = true;
}

/* ---------- neighbors (cosine similarity in all 300 numbers) ---------- */
function nearestTo(p, k) {
  if (!vecsReady()) return [];
  const st = W().state, D = st.D, V = st.V, q = vecOf(S.ids[p]), best = [];
  let minS = -2;
  for (let i = 0; i < S.N; i++) {
    if (i === p) continue;
    const o = S.ids[i] * D; let s = 0;
    for (let d = 0; d < D; d++) s += V[o + d] * q[d];
    if (best.length < k || s > minS) {
      best.push([i, s]); best.sort((a, b) => b[1] - a[1]);
      if (best.length > k) best.pop();
      minS = best[best.length - 1][1];
    }
  }
  return best;
}

// A dot (or a word in a list) was chosen: a running game may want it; otherwise it becomes the selected word.
function choose(i, opts) {
  setHover(-1);   // the view is about to move, so the hover note would point at the wrong place
  if (S.pickHook && S.pickHook(i)) return;
  select(i, opts);
}
function select(i, opts = {}) {
  S.selected = i;
  // A chosen word replaces the search highlight (the closest words are what matter now).
  if (i >= 0 && S.matches.length) { S.matches = []; S.matchSet = null; S.query = ''; }
  closeResults();
  S.neighbors = i >= 0 ? nearestTo(i, S.k) : [];
  if (i >= 0 && !S.vis[i]) showAll();
  if (i >= 0) {
    S.trail = S.trail.filter((x) => x !== i).concat(i).slice(-6);
    setAutoRotate(false);
    if (opts.focus !== false) {
      const me = at(i), ds = S.neighbors.map((n) => dist3(me, at(n[0]))).sort((a, b) => a - b);
      flyTo(me, Math.min(5, Math.max(0.9, ds.length ? ds[Math.floor(ds.length * 0.7)] : 2)), 1.55);
    }
    if (opts.tab !== false) openTab('word');
  }
  updateColors(); rebuildHighlight(); renderSelection();
  emit('select', { i });
}
function clearAll() {
  $('#proj-search').value = ''; S.query = ''; S.matches = []; S.matchSet = null; closeResults();
  select(-1);
}

function renderSelection() {
  const box = $('#proj-sel'), i = S.selected;
  const hasFocus = i >= 0 || S.matches.length > 0;
  $('#proj-clear').disabled = !hasFocus;
  $('#proj-showall').disabled = !S.isolated;
  const iso = $('#proj-isolate');
  iso.disabled = !hasFocus;
  iso.textContent = i >= 0 ? 'Isolate ' + (S.neighbors.length + 1) + ' words'
    : S.matches.length ? 'Isolate the ' + fmt(S.matches.length) + ' matches' : 'Isolate these words';
  $('#proj-trail').innerHTML = S.trail.length > 1 ? '<span class="lbl">Your path</span>' + S.trail.map((t) => '<button type="button" class="chip' + (t === i ? ' on' : '') + '" data-pi="' + t + '">' + esc(word(t)) + '</button>').join(icon('arrow-right')) : '';
  $('#proj-actions').hidden = !hasFocus && !S.isolated;
  renderMini();
  if (i < 0) {
    box.innerHTML = '<p class="pane-lead">Click any dot, or search for a word, and its closest words light up.</p>' +
      '<p class="lbl">Good places to start</p><ul class="chips">' + STARTERS.map((w) => pi(w) >= 0 ? '<li><button type="button" class="chip" data-pi="' + pi(w) + '">' + w + '</button></li>' : '').join('') + '</ul>';
    return;
  }
  const w = word(i), rank = S.ids[i] + 1, c = S.cur.clusters[i];
  const M = { sim: ['Similarity', 'cosine similarity: 1 = same direction, 0 = unrelated. Bigger is closer.'],
    cos: ['Cosine distance', 'cosine distance = 1 − similarity. Smaller is closer.'],
    euc: ['Straight-line distance', 'the straight-line (Euclidean) distance between the two lists of numbers. Smaller is closer.'] };
  const val = (s) => (S.metric === 'sim' ? s : S.metric === 'cos' ? 1 - s : Math.sqrt(Math.max(0, 2 - 2 * s))).toFixed(3);
  box.innerHTML = '<p class="proj-selword"><span class="res">' + esc(w) + '</span></p><p class="hint sel-meta">the ' + ordinal(rank) +
    ' most common word · <button type="button" class="linkish" data-cluster="' + c + '"><i style="background:' + PALETTE[c % PALETTE.length] + '"></i>' + esc(S.cur.json.clusters[c].words.slice(0, 2).join(', ')) + '… group</button></p>' +
    (S.neighbors.length ? '<div class="metric" role="radiogroup" aria-label="How to measure closeness">' + Object.keys(M).map((k) =>
      '<button type="button" role="radio" data-metric="' + k + '" aria-checked="' + (k === S.metric) + '">' + M[k][0] + '</button>').join('') + '</div>' +
    '<ol class="bars proj-bars">' + S.neighbors.map((r, n) => {
      const s = Math.max(0, r[1]);
      return '<li><span class="rank">' + (n + 1) + '</span><button type="button" class="word" data-pi="' + r[0] + '" title="Fly to ' + esc(word(r[0])) + '">' + esc(word(r[0])) + '</button>' +
        '<span class="track" aria-hidden="true"><span class="fill" style="width:' + (s * 100).toFixed(1) + '%;display:block"></span></span>' +
        '<span class="val">' + val(r[1]) + '</span></li>';
    }).join('') + '</ol>' +
    '<p class="hint">Measured with all ' + dims() + ' numbers, not on screen: ' + M[S.metric][1] + '</p>'
      : '<p class="hint">Loading the word vectors… its closest words appear in a moment.</p>') +
    '<button type="button" class="linkish" data-lookup="' + esc(w) + '">Look up "' + esc(w) + '" in Nearest words ↓</button>';
}
// On small screens the panel sits below the cloud, so a small card on the cloud shows the essentials.
function renderMini() {
  const m = $('#proj-mini'), i = S.selected;
  if (i < 0 || S.marks.length || S.pickHook || !$('#tour').hidden) { m.hidden = true; setInsets(); return; }
  m.hidden = false;
  m.innerHTML = '<span class="res">' + esc(word(i)) + '</span><span class="near">' + (S.neighbors.length ? 'close to ' + S.neighbors.slice(0, 3).map((n) =>
    '<button type="button" class="linkish" data-pi="' + n[0] + '">' + esc(word(n[0])) + '</button>').join(', ') : 'loading…') + '</span>' +
    '<button type="button" class="x" id="proj-mini-x" aria-label="Clear the selection">' + icon('x') + '</button>';
  setInsets();
}

function isolate() {
  const f = focusSet();
  if (!f) return;
  S.isolated = new Set(f);
  S.vis.fill(0); S.isolated.forEach((i) => { S.vis[i] = 1; });
  setAutoRotate(false);
  renderSelection();
  emit('isolate', { n: S.isolated.size });
  return relayout('animate');
}
// Show only these dots (the games use this to explain an answer).
function isolateList(list) {
  S.isolated = new Set(list);
  S.vis.fill(0); list.forEach((i) => { S.vis[i] = 1; });
  return relayout('animate');
}
function showAll(re = true) {
  S.isolated = null; S.vis.fill(1);
  renderSelection();
  if (re) return relayout('animate');
}

/* ---------- search ---------- */
function runSearch(q) {
  S.query = q = W().norm(q);
  const out = $('#proj-matches');
  S.active = -1;
  if (!q) { S.matches = []; S.matchSet = null; closeResults(); afterFocusChange(); return; }
  const exact = [], starts = [], has = [];
  for (let i = 0; i < S.N; i++) {
    const w = word(i);
    if (w === q) exact.push(i); else if (w.lastIndexOf(q, 0) === 0) starts.push(i); else if (w.indexOf(q) >= 0) has.push(i);
  }
  S.matches = exact.concat(starts, has); S.matchSet = new Set(S.matches);
  if (!S.matches.length) {
    const inVocab = W().state.index.has(q);
    out.innerHTML = '<p class="res-msg">' + (inVocab
      ? '"' + esc(q) + '" is one of our ' + fmt(W().state.N) + ' words, but not among the ' + fmt(S.N) + ' most common ones drawn here. Try it in <button type="button" class="linkish" data-lookup="' + esc(q) + '">Nearest words ↓</button>.'
      : 'No word in the cloud contains "' + esc(q) + '". Everything is lowercase, one word at a time.') + '</p>';
  } else {
    out.innerHTML = '<ul role="listbox" aria-label="Matching words">' + S.matches.slice(0, 7).map((i, n) => {
      const w = word(i), k = w.indexOf(q);
      return '<li role="option" aria-selected="false"><button type="button" tabindex="-1" data-pi="' + i + '" data-n="' + n + '"><i style="background:' + PALETTE[S.cur.clusters[i] % PALETTE.length] + '"></i><span>' +
        esc(w.slice(0, k)) + '<b>' + esc(w.slice(k, k + q.length)) + '</b>' + esc(w.slice(k + q.length)) + '</span></button></li>';
    }).join('') + '</ul><p class="res-msg"><strong>' + fmt(S.matches.length) + '</strong> match' + (S.matches.length > 1 ? 'es' : '') + ' glowing in the cloud' +
      (S.matches.length > MAX_RING ? ' (first ' + MAX_RING + ')' : '') + '</p>';
  }
  out.hidden = false;
  $('#proj-search').setAttribute('aria-expanded', 'true');
  afterFocusChange();
}
function closeResults() { const o = $('#proj-matches'); o.hidden = true; $('#proj-search').setAttribute('aria-expanded', 'false'); }
function moveActive(d) {
  const bs = [...document.querySelectorAll('#proj-matches [data-pi]')];
  if (!bs.length) return;
  S.active = (S.active + d + bs.length + (S.active < 0 && d < 0 ? 1 : 0)) % bs.length;
  bs.forEach((b, n) => b.parentNode.setAttribute('aria-selected', String(n === S.active)));
}
function afterFocusChange() { updateColors(); rebuildHighlight(); renderSelection(); }

/* ---------- legend ---------- */
function renderLegend() {
  const ul = $('#proj-legend'), th = PALETTE;
  if (!S.cur) return;
  if (S.colorBy === 'cluster') {
    ul.innerHTML = S.cur.json.clusters.map((c, k) => '<li><button type="button" class="legend-btn" data-cluster="' + k + '" title="Highlight this group"><i style="background:' + th[k % th.length] + '"></i>' +
      esc(c.words.join(', ')) + '… <span class="hint">' + fmt(c.size) + '</span></button></li>').join('') +
      '<li class="hint">Groups found by k-means in all ' + W().state.D + ' numbers, named by their most common words near the center. Click one to highlight it.</li>';
  } else if (S.colorBy === 'rank') {
    ul.innerHTML = '<li class="rank-scale"><span>most common</span><i class="ramp" aria-hidden="true"></i><span>less common</span></li>';
  } else ul.innerHTML = '';
}

/* ---------- PCA component pickers ---------- */
function fillPcaSelects() {
  const l = S.cur.layouts[S.sphere ? 'pca-sphere' : 'pca'];
  ['x', 'y', 'z'].forEach((ax, j) => {
    const sel = $('#proj-pc-' + ax);
    sel.innerHTML = l.variance.map((v, p) => '<option value="' + p + '"' + (p === S.pcs[j] ? ' selected' : '') + '>component ' + (p + 1) + ' (' + pct(v) + ')</option>').join('');
  });
}

function setMethod(m) {
  S.method = m;
  document.querySelectorAll('#proj-method button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.method === m)));
  $('#proj-pca-opts').hidden = m !== 'pca';
  $('#proj-custom-opts').hidden = m !== 'custom';
  const sw = $('#proj-sphere-wrap');
  const sphereOk = m === 'pca' || m === 'custom';
  $('#proj-sphere').disabled = !sphereOk;
  sw.classList.toggle('off', !sphereOk);
  sw.title = sphereOk ? '' : 't-SNE and UMAP already compare directions (cosine), so spherizing changes little; they were worked out in advance.';
  $('#proj-method-help').textContent = {
    pca: 'PCA finds the straight directions in which the words differ most and keeps the top ones. Nothing is bent, so it is honest, but it keeps only a small part of the spread (the percentages).',
    tsne: 't-SNE moves the dots until each word\'s closest words sit close by on screen too. Great for spotting groups; the distance between far-apart groups means little. Worked out in advance so it opens instantly.',
    umap: 'UMAP, like t-SNE, keeps close words close, and often keeps a bit more of the big picture. Also worked out in advance.',
    custom: 'You choose what each axis means. A dot far along the x axis is more like the second word than the first, in our model\'s numbers.',
  }[m];
  emit('method', { method: m });
  if (S.cur) return relayout('animate');
}

/* ---------- pointer: hover and click ---------- */
function pick(clientX, clientY) {
  const rect = S.renderer.domElement.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY - rect.top, w = rect.width, h = rect.height;
  S.camera.updateMatrixWorld();
  const m = new S.T.Matrix4().multiplyMatrices(S.camera.projectionMatrix, S.camera.matrixWorldInverse).elements;
  const P = S.pos, hl = new Set((S.hlList || []).map((e) => e.i));
  let best = -1, bd = Infinity, bz = Infinity;
  const r2 = 12 * 12;
  for (let i = 0; i < S.N; i++) {
    if (!S.vis[i]) continue;
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
    const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (cw <= 0) continue;
    const sx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / cw + 1) / 2 * w;
    const sy = (1 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / cw) / 2 * h;
    let d = (sx - x) * (sx - x) + (sy - y) * (sy - y);
    if (d > r2) continue;
    if (hl.has(i)) d *= 0.5;   // prefer highlighted dots (drawn on top)
    if (d < bd - 4 || (Math.abs(d - bd) <= 4 && cw < bz)) { best = i; bd = d; bz = cw; }
  }
  return best;
}
function bindPointer(el) {
  let down = null, raf = 0;
  // The wheel scrolls the page until you click or drag the cloud; then it zooms (a pinch on a trackpad always zooms).
  const wheel = (on) => { S.wheelOn = on; S.controls.enableZoom = on; stage.classList.toggle('wheel-on', on); };
  S.controls.enableZoom = false;
  stage.addEventListener('pointerdown', () => { if (!S.wheelOn) wheel(true); }, true);
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !section.classList.contains('full')) wheel(false); });
  stage.addEventListener('wheel', (e) => { if (e.ctrlKey || section.classList.contains('full')) { if (!S.wheelOn) wheel(true); } else if (!S.wheelOn) $('#proj-wheel').classList.add('show'); }, { capture: true, passive: true });
  stage.addEventListener('pointerdown', () => $('#proj-wheel').classList.remove('show'));
  stage.addEventListener('pointerleave', () => $('#proj-wheel').classList.remove('show'));
  el.addEventListener('keydown', (e) => {
    const k = e.key, c = S.controls, o = S.camera.position.clone().sub(c.target);
    if (k === '+' || k === '=') zoomBy(0.75);
    else if (k === '-') zoomBy(1.33);
    else if (S.dim === 3 && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown')) {
      const sp = new S.T.Spherical().setFromVector3(o);
      if (k === 'ArrowLeft') sp.theta -= 0.15; if (k === 'ArrowRight') sp.theta += 0.15;
      if (k === 'ArrowUp') sp.phi -= 0.12; if (k === 'ArrowDown') sp.phi += 0.12;
      sp.makeSafe();
      setAutoRotate(false); S.camAnim = null;
      S.camera.position.copy(c.target).add(o.setFromSpherical(sp)); c.update(); S.dirty = true;
    } else return;
    e.preventDefault();
  });
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  el.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > 6 || dt > 700 || !S.cur) return;
    const i = pick(e.clientX, e.clientY);
    closeResults();
    if (i >= 0) choose(i); else if (S.selected >= 0 && !S.marks.length) select(-1);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const cx = e.clientX, cy = e.clientY;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!S.cur) return;
      const i = pick(cx, cy);
      setHover(i, cx, cy);
    });
  });
  el.addEventListener('pointerleave', () => setHover(-1));
}
function setHover(i, cx, cy) {
  const tip = $('#proj-tip');
  S.renderer.domElement.style.cursor = i >= 0 ? 'pointer' : '';
  if (i >= 0) {
    const r = stage.getBoundingClientRect();
    const s = S.selected >= 0 && S.selected !== i && vecsReady() && !S.marks.length ? sim(S.selected, i) : null;
    tip.innerHTML = '<strong>' + esc(word(i)) + '</strong>' + (s !== null ? ' · ' + s.toFixed(2) + ' similar to ' + esc(word(S.selected)) : ' · the ' + ordinal(S.ids[i] + 1) + ' most common word');
    tip.hidden = false;
    const tw = tip.offsetWidth;
    let x = cx - r.left + 14, y = cy - r.top + 14;
    if (x + tw > r.width - 6) x = cx - r.left - tw - 14;
    tip.style.transform = 'translate(' + Math.max(6, x) + 'px,' + Math.min(y, r.height - 40) + 'px)';
  } else tip.hidden = true;
  if (i !== S.hover) { S.hover = i; rebuildHighlight(); }
}

/* ---------- labels (2D canvas on top of the 3D view) ---------- */
function drawLabels() {
  const w = stage.clientWidth, h = stage.clientHeight;
  lctx.clearRect(0, 0, w, h);
  if (!S.cur) return;
  const v = new S.T.Vector3();
  const proj = (i) => {
    v.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]).project(S.camera);
    return v.z > 1 || v.z < -1 ? null : [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h];
  };
  S.arrows.forEach((a) => {
    const p = proj(a.a), q = proj(a.b);
    if (!p || !q || !S.vis[a.a] || !S.vis[a.b]) return;
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    if (L < 26) return;
    const ux = dx / L, uy = dy / L, ex = q[0] - ux * 11, ey = q[1] - uy * 11;
    lctx.strokeStyle = lctx.fillStyle = a.color; lctx.lineWidth = 3; lctx.lineCap = 'round';
    lctx.beginPath(); lctx.moveTo(p[0] + ux * 11, p[1] + uy * 11); lctx.lineTo(ex - ux * 8, ey - uy * 8); lctx.stroke();
    lctx.beginPath(); lctx.moveTo(ex, ey); lctx.lineTo(ex - ux * 12 - uy * 6, ey - uy * 12 + ux * 6); lctx.lineTo(ex - ux * 12 + uy * 6, ey - uy * 12 - ux * 6); lctx.closePath(); lctx.fill();
  });
  const cand = [];
  S.marks.forEach((m) => cand.push({ i: m.i, kind: 'mark', m }));
  if (S.selected >= 0 && !S.marks.some((m) => m.i === S.selected)) cand.push({ i: S.selected, kind: 'sel' });
  if (S.hover >= 0 && S.hover !== S.selected) cand.push({ i: S.hover, kind: 'hover' });
  if (S.labelsOn) {
    if (!S.marks.length) S.neighbors.forEach((n) => cand.push({ i: n[0], kind: 'nb' }));
    S.matches.slice(0, 60).forEach((i) => cand.push({ i, kind: 'match' }));
    if (S.isolated && S.isolated.size <= 300) S.isolated.forEach((i) => cand.push({ i, kind: 'iso' }));
    if (S.selected < 0 && !S.matches.length && !S.isolated && !S.marks.length) LANDMARKS.forEach((wd) => { const i = pi(wd); if (i >= 0) cand.push({ i, kind: 'land' }); });
  }
  const placed = [...OVER, ...document.querySelectorAll('#burst .toast')].map((e) => e.getBoundingClientRect()).filter((b) => b.width).map((b) => {
    const r = stage.getBoundingClientRect();
    return [b.left - r.left - 2, b.top - r.top - 2, b.right - r.left + 2, b.bottom - r.top + 2];
  });
  // Labels keep off the highlighted dots too (their own label sits just outside its dot).
  (S.hlList || []).forEach((e) => { const p = proj(e.i), r = Math.min(9, e.size * 0.55); if (p) placed.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]); });
  const done = new Set();
  lctx.textBaseline = 'middle';
  for (const c of cand) {
    if (done.has(c.i) || !S.vis[c.i]) continue;
    done.add(c.i);
    const p = proj(c.i);
    if (!p) continue;
    const [x, y] = p;
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
    const key = c.kind === 'sel' || c.kind === 'mark';
    const txt = (c.m && c.m.tag ? c.m.tag + '  ' : '') + (c.m && c.m.text ? c.m.text : word(c.i));
    lctx.font = (key ? '700 14px ' : '600 12.5px ') + 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const tw = lctx.measureText(txt).width, pad = key ? 8 : 6, bw = tw + pad * 2, bh = key ? 24 : 19, off = key ? (c.m && !c.m.big ? 11 : 13) : 10;
    const opts = [[x + off, y - bh / 2], [x - off - bw, y - bh / 2], [x - bw / 2, y - off - bh], [x - bw / 2, y + off],
      [x + off, y - bh - 2], [x - off - bw, y + 2], [x + off, y + 4], [x - off - bw, y - bh - 4]];
    if (key) opts.push([x + off, y - bh * 1.8], [x + off, y + bh], [x - off - bw, y + bh], [x - off - bw, y - bh * 1.9], [x - bw / 2, y + bh + off], [x - bw / 2, y - bh * 2 - off]);
    let box = null;
    for (const [bx, by] of opts) {
      const b = [bx, by, bx + bw, by + bh];
      if (b[0] < 4 || b[2] > w - 4 || b[1] < 4 || b[3] > h - 4) continue;
      if (placed.some((q) => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]))) continue;
      box = b; break;
    }
    if (!box) continue;
    placed.push(box);
    const css = c.m ? c.m.css : c.kind === 'sel' ? '#ffdb00' : null;
    lctx.fillStyle = css && (!c.m || c.m.solid) ? css : 'rgba(10,10,10,0.82)';
    roundRect(box[0], box[1], bw, bh, bh / 2); lctx.fill();
    lctx.lineWidth = key ? 1.6 : 1;
    lctx.strokeStyle = css || (c.kind === 'hover' || c.kind === 'match' ? '#ffdb00' : 'rgba(255,255,255,0.22)');
    lctx.stroke();
    lctx.fillStyle = css && (!c.m || c.m.solid) ? '#0a0a0a' : c.kind === 'land' ? '#d4d4d4' : '#fafafa';
    lctx.fillText(txt, box[0] + pad, box[1] + bh / 2 + 0.5);
  }
}
function roundRect(x, y, w, h, r) {
  lctx.beginPath(); lctx.moveTo(x + r, y); lctx.arcTo(x + w, y, x + w, y + h, r); lctx.arcTo(x + w, y + h, x, y + h, r);
  lctx.arcTo(x, y + h, x, y, r); lctx.arcTo(x, y, x + w, y, r); lctx.closePath();
}

/* ---------- render loop (runs only while the section is on screen) ---------- */
function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function frame(now) {
  S.loop = requestAnimationFrame(frame);
  if (S.anim) {
    const t = Math.min(1, (now - S.anim.t0) / S.anim.dur), e = ease(t);
    for (let k = 0; k < S.pos.length; k++) S.pos[k] = S.from[k] + (S.to[k] - S.from[k]) * e;
    S.base.geometry.attributes.position.needsUpdate = true;
    syncHighlightPositions();
    if (t >= 1) S.anim = null;
    S.dirty = true;
  }
  if (S.camAnim) {
    const a = S.camAnim, t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
    S.camera.position.lerpVectors(a.p0, a.p1, e);
    S.controls.target.lerpVectors(a.q0, a.q1, e);
    if (a.up0 && t >= 1) S.camera.up.set(0, 1, 0);
    if (t >= 1) S.camAnim = null;
    S.dirty = true;
  }
  if (S.controls.update()) S.dirty = true;
  if (!S.dirty) return;
  S.dirty = false;
  const cd = S.camera.position.distanceTo(S.controls.target), few = S.isolated && S.isolated.size < 400;
  [S.base, S.hl].forEach((o) => o.material.uniforms.uFog.value.set(few || S.dim === 2 ? 1e5 : Math.max(cd - 4, cd * 0.75), few || S.dim === 2 ? 2e5 : cd + 13));
  S.renderer.render(S.scene, S.camera);
  drawLabels();
}
function setOnScreen(on) {
  S.onScreen = on;
  if (on && S.renderer && !S.loop) { S.dirty = true; S.loop = requestAnimationFrame(frame); }
  if (!on && S.loop) { cancelAnimationFrame(S.loop); S.loop = 0; }
}

/* ---------- controls ---------- */
function bindUI() {
  $('#proj-dim').addEventListener('click', (e) => { const b = e.target.closest('button[data-dim]'); if (b && Number(b.dataset.dim) !== S.dim) setDim(Number(b.dataset.dim)); });
  $('#proj-method').addEventListener('click', (e) => { const b = e.target.closest('button[data-method]'); if (b && b.dataset.method !== S.method) setMethod(b.dataset.method); });
  [['#proj-dim', 'button[data-dim]'], ['#proj-method', 'button[data-method]']].forEach(([g, sel]) => {
    $(g).addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const bs = [...document.querySelectorAll(g + ' ' + sel)], i = bs.findIndex((b) => b.getAttribute('aria-checked') === 'true');
      const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length];
      n.click(); n.focus(); e.preventDefault();
    });
  });
  $('#proj-rotate').addEventListener('click', () => setAutoRotate(!S.controls.autoRotate));
  $('#proj-reset').addEventListener('click', resetView);
  $('#proj-in').addEventListener('click', () => zoomBy(0.65));
  $('#proj-out').addEventListener('click', () => zoomBy(1.5));
  $('#proj-full').addEventListener('click', () => setFull(!section.classList.contains('full')));
  $('#proj-labels').addEventListener('click', function () {
    S.labelsOn = !S.labelsOn;
    this.setAttribute('aria-pressed', String(S.labelsOn)); this.title = S.labelsOn ? 'Hide the labels' : 'Show the labels';
    S.dirty = true;
  });
  $('#proj-surprise').addEventListener('click', () => {
    const list = SURPRISE.map(pi).filter((i) => i >= 0 && i !== S.selected);
    if (list.length) choose(list[Math.floor(Math.random() * list.length)]);
  });
  const tabs = $('#space-tabs');
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) openTab(b.dataset.tab); });
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const bs = [...tabs.querySelectorAll('[data-tab]')], i = bs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length];
    openTab(n.dataset.tab); n.focus(); e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''));
    if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && S.onScreen) { e.preventDefault(); $('#proj-search').focus({ preventScroll: true }); section.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); }
    else if (e.key === 'Escape') {
      if (!$('#proj-matches').hidden) { $('#proj-search').value = ''; runSearch(''); }
      else if (section.classList.contains('full')) setFull(false);
      else if (S.selected >= 0 && section.contains(e.target)) clearAll();
    }
  });
  ['x', 'y', 'z'].forEach((ax, j) => $('#proj-pc-' + ax).addEventListener('change', (e) => { S.pcs[j] = Number(e.target.value); relayout('animate'); }));
  $('#proj-sphere').addEventListener('change', (e) => { S.sphere = e.target.checked; fillPcaSelects(); relayout('animate'); });
  $('#proj-custom-opts').addEventListener('submit', (e) => { e.preventDefault(); relayout('animate'); });
  $('#proj-color').addEventListener('change', (e) => { S.colorBy = e.target.value; updateColors(); rebuildHighlight(); renderLegend(); });
  $('#proj-k').addEventListener('change', (e) => { S.k = Number(e.target.value); if (S.selected >= 0) select(S.selected, { focus: false }); });
  $('#proj-isolate').addEventListener('click', isolate);
  $('#proj-showall').addEventListener('click', () => showAll());
  $('#proj-clear').addEventListener('click', clearAll);
  let st;
  $('#proj-search').addEventListener('input', (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value), 140); });
  $('#proj-search').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { moveActive(e.key === 'ArrowDown' ? 1 : -1); e.preventDefault(); } });
  $('#proj-search').addEventListener('focus', (e) => { if (e.target.value && S.query !== W().norm(e.target.value)) runSearch(e.target.value); });
  $('#proj-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(st);
    if (S.query !== W().norm($('#proj-search').value)) runSearch($('#proj-search').value);
    if (S.matches.length) { const i = S.matches[Math.max(0, S.active || 0)]; afterSearchPick(); choose(i); }
  });
  section.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.metric) { S.metric = b.dataset.metric; renderSelection(); const n = $('#proj-sel [data-metric="' + S.metric + '"]'); if (n) n.focus(); }
    else if (b.id === 'proj-mini-x') clearAll();
    else if (b.dataset.pi !== undefined) { const i = Number(b.dataset.pi); if (b.closest('#proj-matches')) afterSearchPick(); choose(i); }
    else if (b.dataset.lookup) { setFull(false); closeResults(); W().showNear(b.dataset.lookup); }
    else if (b.dataset.cluster !== undefined) {
      const k = Number(b.dataset.cluster), m = [];
      for (let i = 0; i < S.N; i++) if (S.cur.clusters[i] === k) m.push(i);
      $('#proj-search').value = ''; S.query = '';
      S.matches = m; S.matchSet = new Set(m);
      if (S.selected >= 0) { S.selected = -1; S.neighbors = []; }
      afterFocusChange();
      flyToList(m.slice(0, 400), 1.0);
    }
  });
  document.addEventListener('wvp:model', (e) => { if (!S.cur) return; if (e.detail.key !== S.model) useModel(e.detail.key); else vectorsArrived(); });
  setDimInitial();
  setMethod(S.method);
  setAutoRotate(!reduceMotion);
}
function setDimInitial() {
  S.controls.enableRotate = true;
  $('#proj-pc-z-wrap').hidden = false;
  setTouch();
}
function afterSearchPick() { $('#proj-search').value = ''; S.query = ''; S.matches = []; S.matchSet = null; closeResults(); updateColors(); rebuildHighlight(); $('#proj-search').blur(); }

/* ---------- for the games and the tour (quest.js) ---------- */
function sim(i, j) { const a = vecOf(S.ids[i]), b = vecOf(S.ids[j]); let s = 0; for (let d = 0; d < a.length; d++) s += a[d] * b[d]; return s; }
function setMarks(list) { S.marks = list; updateColors(); rebuildHighlight(); renderMini(); }
function setArrows(list) { S.arrows = list; S.dirty = true; }
function setCamHome() { if (S.cur) resetView(); }
function showCluster(k) {
  const m = [];
  for (let i = 0; i < S.N; i++) if (S.cur.clusters[i] === k) m.push(i);
  S.selected = -1; S.neighbors = []; S.matches = m; S.matchSet = new Set(m);
  afterFocusChange();
}
export const space = { S, $, esc, fmt, icon, pi, word, sim, vecOf, vecOfPoint: (i) => vecOf(S.ids[i]), vecsReady, select, clearAll, setMarks, setArrows, flyToList,
  isolateList, showAll, setMethod, setDim, setAutoRotate, setCamHome, setInsets, showCluster, openTab, runSearch, closeResults, hexRgb, nearestTo,
  PALETTE, reduceMotion, setPickHook: (f) => { S.pickHook = f; renderMini(); } };

/* ---------- start when the section comes near the screen ---------- */
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      S.intersecting = en.isIntersecting;
      if (en.isIntersecting) start().then(() => setOnScreen(S.intersecting));
      else setOnScreen(false);
    });
  }, { rootMargin: '400px 0px' }).observe(section);
} else start().then(() => setOnScreen(true));
