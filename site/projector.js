/* Word Vector Playground by HERE AND NOW AI (MIT): "Explore the space in 3D".
   A point cloud of our 10,000 most common words. PCA, t-SNE and UMAP layouts are worked out in advance
   (training/build_projector.py) and shipped as small int16 files; "your axes", the isolated-words PCA and every
   cosine similarity are computed live from the same vectors as the rest of the page (window.WVP from app.js).
   Drawing uses three.js r170 (MIT), vendored in vendor/three-0.170.0/. Loads only when you scroll here. */

const VENDOR = './vendor/three-0.170.0/';
const SCALE = 10;                 // world units for a layout that spans [-1, 1]
const MAX_RING = 200;             // search matches that get a ring and can get a label
const LANDMARKS = ['king', 'queen', 'paris', 'france', 'cat', 'dog', 'music', 'computer', 'happy', 'bank', 'river',
  'war', 'god', 'water', 'film', 'football', 'church', 'science', 'one', 'city', 'car', 'red', 'love', 'money'];

const $ = (s) => document.querySelector(s);
const section = $('#space');
const stage = $('#proj-stage');
const labelCanvas = $('#proj-labels-layer');
const lctx = labelCanvas.getContext('2d');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const S = {
  T: null, renderer: null, scene: null, camera: null, controls: null,
  base: null, hl: null, lines: null, started: false, onScreen: false, dirty: true, loop: 0,
  model: null, data: {}, cur: null, N: 0, ids: null,
  pos: null, from: null, to: null, anim: null, camAnim: null,
  dim: 3, method: 'tsne', pcs: [0, 1, 2], sphere: false, colorBy: 'cluster', labelsOn: true,
  selected: -1, neighbors: [], k: 10, matches: [], matchSet: null, query: '',
  isolated: null, vis: null, hover: -1, status: '', refDist: 30,
  sphereMean: {}, wordW: new Map(), userMoved: false,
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
function isDark() { return document.documentElement.classList.contains('dark'); }
function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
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

/* Colors that read on the light and the dark stage (one set per theme). */
const PALETTE = {
  light: ['#1c64f2', '#e02424', '#057a55', '#7e3af2', '#c27803', '#0e7490', '#d61f69', '#8a4b0f', '#4d7c0f', '#1e3a8a', '#ea580c', '#475569'],
  dark: ['#76a9fa', '#f98080', '#31c48d', '#ac94fa', '#fac15a', '#5fd3e6', '#f17eb8', '#d6a77a', '#a3c95a', '#9fb7f5', '#fb923c', '#cbd5e1'],
};
function theme() {
  const dark = isDark();
  return {
    bg: hexRgb(dark ? '#111111' : '#f3f4f2'),
    ink: hexRgb(dark ? '#f2f2f2' : '#0a0a0a'),
    one: hexRgb(dark ? '#7fd1cc' : '#004040'),
    rankHi: hexRgb(dark ? '#e6fffd' : '#003333'),
    rankLo: hexRgb(dark ? '#2b6662' : '#9fcfcb'),
    brand: hexRgb('#ffdb00'),
    match: hexRgb(dark ? '#ffdb00' : '#a16207'),
    palette: (dark ? PALETTE.dark : PALETTE.light).map(hexRgb),
    labelInk: dark ? '#f2f2f2' : '#132828',
    halo: dark ? '#111111' : '#f3f4f2',
  };
}

/* ---------- loading ---------- */
function fetchOk(u) { return fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; }); }

async function loadData(key) {
  if (S.data[key]) return S.data[key];
  const [json, buf] = await Promise.all([
    fetchOk('data/' + key + '/projector.json').then((r) => r.json()),
    fetchOk('data/' + key + '/projector.bin').then((r) => r.arrayBuffer()),
  ]);
  const N = json.points, layouts = {};
  json.layouts.forEach((l) => { layouts[l.key] = { dims: l.dims, a: new Int16Array(buf, l.offset, N * l.dims), variance: l.variance }; });
  const ids = new Int32Array(N);
  for (let i = 0; i < N; i++) ids[i] = i < json.top ? i : json.extra_ids[i - json.top];
  const d = { json, N, ids, layouts, clusters: new Uint8Array(buf, json.clusters_offset, N) };
  S.data[key] = d;
  return d;
}

function waitForVectors() {
  return new Promise((resolve) => {
    const ok = () => W() && W().state.V && W().state.meta;
    if (ok()) return resolve();
    document.addEventListener('wvp:ready', () => resolve(), { once: true });
    document.addEventListener('wvp:model', function f() { if (ok()) { document.removeEventListener('wvp:model', f); resolve(); } });
  });
}

async function start() {
  if (S.started) return;
  S.started = true;
  setLoading('Loading the 3D view…');
  try {
    const [T, oc] = await Promise.all([import(VENDOR + 'three.module.min.js'), import(VENDOR + 'OrbitControls.js')]);
    S.T = T;
    await waitForVectors();
    if (!initThree(T, oc.OrbitControls)) return;
    bindUI();
    await useModel(W().state.model, true);
    setLoading('');
  } catch (e) {
    setLoading('');
    $('#proj-status').innerHTML = '<span class="error">Could not load the 3D view (' + esc(e.message) + '). The rest of the page still works.</span>';
  }
}

async function useModel(key, first) {
  if (!first) setLoading('Loading the ' + key + ' layouts…');
  const d = await loadData(key);
  if (W().state.model !== key) return;   // the visitor switched again meanwhile
  S.model = key; S.cur = d;
  const sizeChanged = S.N !== d.N;
  S.N = d.N; S.ids = d.ids;
  if (sizeChanged || !S.pos) allocate(d.N);
  fillPcaSelects();
  if (S.selected >= 0) S.neighbors = nearestTo(S.selected, S.k);
  relayout(first ? 'jump' : 'animate', first);
  renderSelection(); renderLegend(); runSearch(S.query);
  setLoading('');
}

/* ---------- three.js scene ---------- */
const VERT = `
  attribute float size; attribute vec3 color; attribute vec3 ring;
  varying vec3 vColor; varying vec3 vRing;
  uniform float uPx; uniform float uRef;
  void main() {
    vColor = color; vRing = ring;
    if (size <= 0.0) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // hidden: outside the view
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float s = size * uPx * clamp(uRef / max(-mv.z, 0.001), 0.6, 1.8);
    gl_PointSize = max(s, 2.0 * uPx);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG_BASE = `
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }`;
const FRAG_RING = `
  varying vec3 vColor; varying vec3 vRing;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    gl_FragColor = vec4(r > 0.34 ? vRing : vColor, 1.0);
  }`;

function initThree(T, OrbitControls) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  } catch (e) {
    setLoading('');
    $('#proj-status').innerHTML = '<span class="error">Your browser cannot draw 3D graphics here (WebGL is off or not available). The rest of the page works as usual.</span>';
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const gl = renderer.domElement;
  gl.className = 'proj-gl';
  gl.setAttribute('role', 'img');
  gl.setAttribute('aria-label', 'A 3D cloud of word dots. Use the search box and the panels beside it to explore it without a mouse.');
  stage.insertBefore(gl, labelCanvas);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(45, 1, 0.05, 2000);
  camera.position.set(0, 0, 30);
  const controls = new OrbitControls(camera, gl);
  controls.enableDamping = !reduceMotion;
  controls.dampingFactor = 0.12;
  controls.autoRotateSpeed = 1.0;
  controls.zoomSpeed = 1.1;
  controls.screenSpacePanning = true;
  controls.addEventListener('change', () => { S.dirty = true; });
  controls.addEventListener('start', () => {
    S.userMoved = true; S.camAnim = null;
    if (controls.autoRotate) setAutoRotate(false);
  });

  const mkMat = (frag, top) => new T.ShaderMaterial({
    uniforms: { uPx: { value: renderer.getPixelRatio() }, uRef: { value: 30 } },
    vertexShader: VERT, fragmentShader: frag, depthTest: !top, depthWrite: !top, transparent: false,
  });
  const base = new T.Points(new T.BufferGeometry(), mkMat(FRAG_BASE, false));
  const hl = new T.Points(new T.BufferGeometry(), mkMat(FRAG_RING, true));
  hl.renderOrder = 3;
  const lines = new T.LineSegments(new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0x004040, transparent: true, opacity: 0.55, depthTest: false }));
  lines.renderOrder = 2;
  [base, hl, lines].forEach((o) => { o.frustumCulled = false; scene.add(o); });

  Object.assign(S, { renderer, scene, camera, controls, base, hl, lines });
  resize();
  new ResizeObserver(resize).observe(stage);
  new MutationObserver(() => { updateColors(); rebuildHighlight(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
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
  S.camera.updateProjectionMatrix();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  labelCanvas.width = Math.round(w * dpr); labelCanvas.height = Math.round(h * dpr);
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
  const showing = iso ? 'Showing <strong>' + fmt(iso.length) + '</strong> of ' + fmt(N) + ' words' : '<strong>' + fmt(N) + '</strong> words';
  if (S.method === 'pca' && iso && iso.length >= 3) {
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
      (W().state.D - used.length) + ' directions.' };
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

function relayout(how, refit) {
  const r = computeTarget();
  $('#proj-status').innerHTML = r.status;
  if (!r.to) { S.dirty = true; return; }
  const animate = how === 'animate' && !reduceMotion;
  if (animate) {
    S.from = Float32Array.from(S.pos); S.to = r.to; S.anim = { t0: performance.now(), dur: 750 };
  } else {
    S.pos.set(r.to); S.anim = null;
    S.base.geometry.attributes.position.needsUpdate = true;
  }
  updateSizes(); updateColors(); rebuildHighlight();
  if (refit !== false) fitCamera(r.to, animate);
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
  r = Math.max(r, 0.5);
  const cam = S.camera, fov = cam.fov * Math.PI / 180;
  const fit = Math.min(1, cam.aspect);   // keep the cloud inside a narrow (portrait) view too
  const dist = r / Math.sin(fov / 2) / fit * (S.dim === 3 ? 0.85 : 0.86);
  S.refDist = dist;
  const tgt = new S.T.Vector3(cx, cy, cz);
  const p = new S.T.Vector3(cx, cy, cz + dist);
  if (animate) S.camAnim = { t0: performance.now(), dur: 750, p0: cam.position.clone(), q0: S.controls.target.clone(), p1: p, q1: tgt, up0: cam.up.clone() };
  else { cam.position.copy(p); S.controls.target.copy(tgt); cam.up.set(0, 1, 0); cam.lookAt(tgt); S.controls.update(); }
  cam.near = dist / 100; cam.far = dist * 10; cam.updateProjectionMatrix();
  [S.base, S.hl].forEach((o) => { o.material.uniforms.uRef.value = dist; });
}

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
  $('#proj-h').textContent = d === 3 ? 'Explore the space in 3D' : 'Explore the space in 2D';
  if (S.cur) relayout('animate');
}

function setAutoRotate(on) {
  S.controls.autoRotate = on;
  const b = $('#proj-rotate');
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? 'Auto-rotate on' : 'Auto-rotate';
}

/* ---------- colors, sizes, highlights ---------- */
function baseColor(i, th) {
  if (S.colorBy === 'cluster') return th.palette[S.cur.clusters[i] % th.palette.length];
  if (S.colorBy === 'rank') { const t = Math.min(1, Math.log(S.ids[i] + 1) / Math.log(S.N)); return mix(th.rankHi, th.rankLo, t); }
  return th.one;
}
function focusSet() {
  if (S.selected >= 0) return new Set([S.selected, ...S.neighbors.map((n) => n[0])]);
  if (S.matches.length) return S.matchSet;
  return null;
}
function updateColors() {
  if (!S.base || !S.cur) return;
  const th = theme(), col = S.base.geometry.attributes.color.array, f = focusSet();
  for (let i = 0; i < S.N; i++) {
    let c = baseColor(i, th);
    if (f && !f.has(i)) c = mix(c, th.bg, 0.8);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  S.base.geometry.attributes.color.needsUpdate = true;
  // Our colors are sRGB values (the point shader writes them as is), so say so to three.js too.
  S.renderer.setClearColor(new S.T.Color().setRGB(...th.bg, S.T.SRGBColorSpace), 1);
  S.lines.material.color.setRGB(...(isDark() ? hexRgb('#7fd1cc') : hexRgb('#004040')), S.T.SRGBColorSpace);
  S.dirty = true;
}
function updateSizes() {
  const sz = S.base.geometry.attributes.size.array;
  const few = S.isolated && S.isolated.size < 400;
  const small = stage.clientWidth < 560;
  const s = few ? 7 : small ? 3 : 3.4;
  for (let i = 0; i < S.N; i++) sz[i] = S.vis[i] ? s : 0;
  S.base.geometry.attributes.size.needsUpdate = true;
}
function rebuildHighlight() {
  if (!S.hl || !S.cur) return;
  const th = theme(), list = [];
  const add = (i, color, ring, size) => { if (i >= 0 && S.vis[i]) list.push({ i, color, ring, size }); };
  S.matches.slice(0, MAX_RING).forEach((i) => add(i, baseColor(i, th), th.match, 7));
  S.neighbors.forEach((n) => add(n[0], baseColor(n[0], th), th.ink, 9));
  if (S.hover >= 0 && S.hover !== S.selected) add(S.hover, baseColor(S.hover, th), th.ink, 10);
  if (S.selected >= 0) add(S.selected, th.brand, th.ink, 13);
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), ring = new Float32Array(n * 3), size = new Float32Array(n);
  list.forEach((e, j) => { col.set(e.color, j * 3); ring.set(e.ring, j * 3); size[j] = e.size; });
  const T = S.T, g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.setAttribute('ring', new T.BufferAttribute(ring, 3));
  g.setAttribute('size', new T.BufferAttribute(size, 1));
  S.hl.geometry.dispose(); S.hl.geometry = g; S.hlList = list;
  const lg = new T.BufferGeometry();
  const segs = S.selected >= 0 && S.vis[S.selected] ? S.neighbors.filter((x) => S.vis[x[0]]) : [];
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

function select(i, opts = {}) {
  S.selected = i;
  // A chosen word replaces the search highlight (the closest words are what matter now).
  if (i >= 0 && S.matches.length) { S.matches = []; S.matchSet = null; S.query = ''; $('#proj-matches').innerHTML = ''; }
  S.neighbors = i >= 0 ? nearestTo(i, S.k) : [];
  if (i >= 0 && !S.vis[i]) showAll();
  if (i >= 0) { setAutoRotate(false); if (opts.focus !== false) focusOn(i); }
  updateColors(); rebuildHighlight(); renderSelection();
}
function focusOn(i) {
  const cam = S.camera, tgt = S.controls.target;
  const q1 = new S.T.Vector3(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]);
  // Move the view only when the word is near the edge or off screen.
  const p = q1.clone().project(cam);
  if (Math.abs(p.x) < 0.6 && Math.abs(p.y) < 0.6 && p.z < 1) return;
  const off = cam.position.clone().sub(tgt);
  const p1 = q1.clone().add(off);
  if (reduceMotion) { cam.position.copy(p1); tgt.copy(q1); S.controls.update(); }
  else S.camAnim = { t0: performance.now(), dur: 500, p0: cam.position.clone(), q0: tgt.clone(), p1, q1 };
  S.dirty = true;
}

function renderSelection() {
  const box = $('#proj-sel'), i = S.selected;
  const hasFocus = i >= 0 || S.matches.length > 0;
  $('#proj-clear').disabled = !hasFocus;
  $('#proj-showall').disabled = !S.isolated;
  const iso = $('#proj-isolate');
  iso.disabled = !hasFocus;
  iso.textContent = i >= 0 ? 'Isolate these ' + (S.neighbors.length + 1) + ' words'
    : S.matches.length ? 'Isolate the ' + fmt(S.matches.length) + ' matches' : 'Isolate these words';
  if (i < 0) { box.innerHTML = '<p class="hint">Click a dot, or search for a word, to see its closest words here.</p>'; return; }
  const w = word(i), rank = S.ids[i] + 1;
  box.innerHTML = '<p class="proj-selword"><span class="res">' + esc(w) + '</span> <span class="hint">the ' + ordinal(rank) +
    ' most common word</span></p>' +
    '<p class="hint" style="margin:0.4rem 0 0">Its ' + S.neighbors.length + ' closest words among the dots, by cosine similarity of all ' +
    W().state.D + ' numbers (not by distance on screen):</p>' +
    '<ol class="bars proj-bars">' + S.neighbors.map((r, n) => {
      const s = Math.max(0, r[1]);
      return '<li><span class="rank">' + (n + 1) + '</span><button type="button" class="word" data-pi="' + r[0] + '" title="Select ' + esc(word(r[0])) + '">' + esc(word(r[0])) + '</button>' +
        '<span class="track" aria-hidden="true"><span class="fill" style="width:' + (s * 100).toFixed(1) + '%;display:block"></span></span>' +
        '<span class="val">' + r[1].toFixed(3) + '</span></li>';
    }).join('') + '</ol>' +
    '<button type="button" class="linkish" data-lookup="' + esc(w) + '">Look up "' + esc(w) + '" in Nearest words ↑</button>';
}

function isolate() {
  const f = focusSet();
  if (!f) return;
  S.isolated = new Set(f);
  S.vis.fill(0); S.isolated.forEach((i) => { S.vis[i] = 1; });
  setAutoRotate(false);
  relayout('animate');
  renderSelection();
}
function showAll(re = true) {
  S.isolated = null; S.vis.fill(1);
  if (re) relayout('animate');
  renderSelection();
}

/* ---------- search ---------- */
function runSearch(q) {
  S.query = q = W().norm(q);
  const out = $('#proj-matches');
  if (!q) { S.matches = []; S.matchSet = null; out.innerHTML = ''; afterFocusChange(); return; }
  const exact = [], starts = [], has = [];
  for (let i = 0; i < S.N; i++) {
    const w = word(i);
    if (w === q) exact.push(i); else if (w.lastIndexOf(q, 0) === 0) starts.push(i); else if (w.indexOf(q) >= 0) has.push(i);
  }
  S.matches = exact.concat(starts, has); S.matchSet = new Set(S.matches);
  if (!S.matches.length) {
    const inVocab = W().state.index.has(q);
    out.innerHTML = inVocab
      ? '"' + esc(q) + '" is one of our ' + fmt(W().state.N) + ' words, but not among the ' + fmt(S.N) + ' most common ones drawn here. Try it in <button type="button" class="linkish" data-lookup="' + esc(q) + '">Nearest words ↑</button>.'
      : 'No word in the cloud contains "' + esc(q) + '".';
  } else {
    out.innerHTML = '<strong>' + fmt(S.matches.length) + '</strong> word' + (S.matches.length > 1 ? 's contain "' : ' contains "') + esc(q) + '"' +
      (S.matches.length > MAX_RING ? ' (the first ' + MAX_RING + ' get a ring)' : '') + ':' +
      '<ul class="chips">' + S.matches.slice(0, 12).map((i) => '<li><button type="button" class="chip" data-pi="' + i + '">' + esc(word(i)) + '</button></li>').join('') + '</ul>';
  }
  afterFocusChange();
}
function afterFocusChange() { updateColors(); rebuildHighlight(); renderSelection(); }

/* ---------- legend ---------- */
function renderLegend() {
  const ul = $('#proj-legend'), th = isDark() ? PALETTE.dark : PALETTE.light;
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
  if (S.cur) relayout('animate');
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
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  el.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
    down = null;
    if (moved > 6 || dt > 700 || !S.cur) return;
    const i = pick(e.clientX, e.clientY);
    if (i >= 0) select(i); else if (S.selected >= 0) select(-1);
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
    tip.innerHTML = '<strong>' + esc(word(i)) + '</strong> · the ' + ordinal(S.ids[i] + 1) + ' most common word';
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
  const th = theme();
  const cand = [];
  if (S.selected >= 0) cand.push({ i: S.selected, kind: 'sel' });
  if (S.hover >= 0 && S.hover !== S.selected) cand.push({ i: S.hover, kind: 'hover' });
  if (S.labelsOn) {
    S.neighbors.forEach((n) => cand.push({ i: n[0], kind: 'nb' }));
    S.matches.slice(0, 60).forEach((i) => cand.push({ i, kind: 'match' }));
    if (S.isolated && S.isolated.size <= 300) S.isolated.forEach((i) => cand.push({ i, kind: 'iso' }));
    if (S.selected < 0 && !S.matches.length && !S.isolated) {
      const st = W().state;
      LANDMARKS.forEach((wd) => { const v = st.index.get(wd); if (v !== undefined && v < S.N) cand.push({ i: v, kind: 'land' }); });
    }
  }
  const v = new S.T.Vector3(), placed = [], done = new Set();
  for (const c of cand) {
    if (done.has(c.i) || !S.vis[c.i]) continue;
    done.add(c.i);
    v.set(S.pos[c.i * 3], S.pos[c.i * 3 + 1], S.pos[c.i * 3 + 2]).project(S.camera);
    if (v.z > 1 || v.z < -1) continue;
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
    const txt = word(c.i), sel = c.kind === 'sel';
    lctx.font = (sel ? '700 14px ' : c.kind === 'land' ? '600 12px ' : '600 13px ') + 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const tw = lctx.measureText(txt).width, th2 = sel ? 22 : 16;
    const off = sel ? 12 : 8;
    const opts = [[x + off, y - th2 / 2], [x - off - tw - (sel ? 12 : 0), y - th2 / 2], [x - tw / 2, y - off - th2], [x - tw / 2, y + off]];
    let box = null;
    for (const [bx, by] of opts) {
      const b = [bx - 2, by, bx + tw + (sel ? 12 : 0) + 2, by + th2];
      if (b[0] < 2 || b[2] > w - 2 || b[1] < 2 || b[3] > h - 2) continue;
      if (placed.some((p) => !(b[2] < p[0] || b[0] > p[2] || b[3] < p[1] || b[1] > p[3]))) continue;
      box = b; break;
    }
    if (!box) { if (!sel) continue; box = [Math.min(Math.max(2, x + off), w - tw - 16), Math.max(2, y - th2 / 2), 0, 0]; box[2] = box[0] + tw + 14; box[3] = box[1] + th2; }
    placed.push(box);
    if (sel) {
      lctx.fillStyle = '#ffdb00';
      lctx.strokeStyle = '#0a0a0a'; lctx.lineWidth = 1.5;
      roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 6); lctx.fill(); lctx.stroke();
      lctx.fillStyle = '#0a0a0a'; lctx.textBaseline = 'middle';
      lctx.fillText(txt, box[0] + 8, box[1] + th2 / 2 + 0.5);
    } else {
      lctx.textBaseline = 'middle';
      lctx.lineJoin = 'round'; lctx.lineWidth = 4; lctx.strokeStyle = th.halo;
      lctx.strokeText(txt, box[0] + 2, box[1] + th2 / 2);
      lctx.fillStyle = th.labelInk;
      lctx.fillText(txt, box[0] + 2, box[1] + th2 / 2);
    }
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
  $('#proj-reset').addEventListener('click', () => { S.camera.up.set(0, 1, 0); fitCamera(S.pos, !reduceMotion); S.dirty = true; });
  $('#proj-labels').addEventListener('click', function () {
    S.labelsOn = !S.labelsOn;
    this.setAttribute('aria-pressed', String(S.labelsOn)); this.textContent = S.labelsOn ? 'Labels on' : 'Labels off';
    S.dirty = true;
  });
  ['x', 'y', 'z'].forEach((ax, j) => $('#proj-pc-' + ax).addEventListener('change', (e) => { S.pcs[j] = Number(e.target.value); relayout('animate'); }));
  $('#proj-sphere').addEventListener('change', (e) => { S.sphere = e.target.checked; fillPcaSelects(); relayout('animate'); });
  $('#proj-custom-opts').addEventListener('submit', (e) => { e.preventDefault(); relayout('animate'); });
  $('#proj-color').addEventListener('change', (e) => { S.colorBy = e.target.value; updateColors(); rebuildHighlight(); renderLegend(); });
  $('#proj-k').addEventListener('change', (e) => { S.k = Number(e.target.value); if (S.selected >= 0) select(S.selected, { focus: false }); });
  $('#proj-isolate').addEventListener('click', isolate);
  $('#proj-showall').addEventListener('click', () => showAll());
  $('#proj-clear').addEventListener('click', () => {
    $('#proj-search').value = ''; S.query = ''; S.matches = []; S.matchSet = null; $('#proj-matches').innerHTML = '';
    select(-1);
  });
  let st;
  $('#proj-search').addEventListener('input', (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value), 160); });
  $('#proj-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(st);
    runSearch($('#proj-search').value);
    if (S.matches.length) select(S.matches[0]);
  });
  section.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pi !== undefined) select(Number(b.dataset.pi));
    else if (b.dataset.lookup) W().showNear(b.dataset.lookup);
    else if (b.dataset.cluster !== undefined) {
      const k = Number(b.dataset.cluster), m = [];
      for (let i = 0; i < S.N; i++) if (S.cur.clusters[i] === k) m.push(i);
      $('#proj-search').value = ''; S.query = '';
      S.matches = m; S.matchSet = new Set(m);
      if (S.selected >= 0) { S.selected = -1; S.neighbors = []; }
      $('#proj-matches').innerHTML = 'Highlighted: the group "' + esc(S.cur.json.clusters[k].words.join(', ')) + '…" (' + fmt(m.length) + ' words).';
      afterFocusChange();
    }
  });
  document.addEventListener('wvp:model', (e) => { if (S.cur && e.detail.key !== S.model) useModel(e.detail.key); });
  setDimInitial();
  setMethod(S.method);
  setAutoRotate(!reduceMotion);
}
function setDimInitial() {
  S.controls.enableRotate = true;
  $('#proj-pc-z-wrap').hidden = false;
}

/* ---------- start when the section comes near the screen ---------- */
function collapseOnPhone() {
  if (window.matchMedia('(max-width: 560px)').matches) {
    ['#proj-method-panel', '#proj-color-panel'].forEach((s) => $(s).removeAttribute('open'));
  }
}
collapseOnPhone();
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      S.intersecting = en.isIntersecting;
      if (en.isIntersecting) start().then(() => setOnScreen(S.intersecting));
      else setOnScreen(false);
    });
  }, { rootMargin: '400px 0px' }).observe(section);
} else start().then(() => setOnScreen(true));
