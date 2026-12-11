/* Word Vector Playground by HERE AND NOW AI (MIT).
   Loads our word2vec vectors (int8 + one scale per word), then does word arithmetic, nearest words and a PCA map,
   all in the browser. No network calls except the files of this site. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var state = { words: [], index: new Map(), V: null, D: 0, N: 0, meta: null };
  var mapState = { words: [], groupOf: {}, arrows: true, pairs: [] };

  /* ---------- theme ---------- */
  // The default follows the visitor's system setting (see the script in index.html). Only a click on the toggle is saved as a choice.
  function setTheme(dark, save) {
    document.documentElement.classList.toggle('dark', dark);
    if (save) { try { localStorage.setItem('wvp-theme-choice', dark ? 'dark' : 'light'); } catch (e) {} }
    var b = $('#theme');
    var label = dark ? 'Switch to light theme' : 'Switch to dark theme';
    b.setAttribute('aria-label', label); b.title = label;
    b.querySelector('.i-moon').toggleAttribute('hidden', dark); b.querySelector('.i-sun').toggleAttribute('hidden', !dark);
  }
  function hasSavedTheme() { try { return !!localStorage.getItem('wvp-theme-choice'); } catch (e) { return false; } }
  $('#theme').addEventListener('click', function () { setTheme(!document.documentElement.classList.contains('dark'), true); });
  setTheme(document.documentElement.classList.contains('dark'), false);
  // If the visitor changes their system setting while the page is open, follow it (unless they picked a theme with the toggle).
  if (window.matchMedia) {
    var systemDark = window.matchMedia('(prefers-color-scheme: dark)');
    var onSystemChange = function (e) { if (!hasSavedTheme()) setTheme(e.matches, false); };
    if (systemDark.addEventListener) systemDark.addEventListener('change', onSystemChange);
    else if (systemDark.addListener) systemDark.addListener(onSystemChange);
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(w) { return String(w || '').trim().toLowerCase().replace(/\s+/g, ''); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function pct(x) { return (x * 100).toFixed(1) + '%'; }
  function vec(i) { return state.V.subarray(i * state.D, (i + 1) * state.D); }
  function idx(w) { var i = state.index.get(norm(w)); return i === undefined ? -1 : i; }
  function unknown(w) {
    return '<p class="error">"' + esc(w) + '" is not among our ' + fmt(state.N) + ' words. Try a more common word ' +
      '(everything is lowercase, numbers are spelled out: "seven", not "7").</p>';
  }

  function nearest(q, exclude, k) {
    var D = state.D, V = state.V, N = state.N, best = [];
    var qn = 0; for (var d = 0; d < D; d++) qn += q[d] * q[d]; qn = Math.sqrt(qn) || 1;
    var minS = -2;
    for (var i = 0; i < N; i++) {
      if (exclude && exclude.has(i)) continue;
      var s = 0, o = i * D;
      for (var j = 0; j < D; j++) s += V[o + j] * q[j];
      s /= qn;
      if (best.length < k || s > minS) {
        best.push([i, s]);
        best.sort(function (a, b) { return b[1] - a[1]; });
        if (best.length > k) best.pop();
        minS = best[best.length - 1][1];
      }
    }
    return best;
  }

  function barsHtml(list) {
    return '<ol class="bars">' + list.map(function (r, n) {
      var w = state.words[r[0]], s = Math.max(0, r[1]);
      return '<li><span class="rank">' + (n + 1) + '</span><button type="button" class="word" data-word="' + esc(w) +
        '" title="Nearest words to ' + esc(w) + '">' + esc(w) + '</button>' +
        '<span class="track" aria-hidden="true"><span class="fill" style="width:' + (s * 100).toFixed(1) + '%;display:block"></span></span>' +
        '<span class="val">' + r[1].toFixed(3) + '</span></li>';
    }).join('') + '</ol>';
  }

  function setUrl(params) {
    try {
      var u = new URL(location.href);
      ['a', 'b', 'c', 'w'].forEach(function (k) { u.searchParams.delete(k); });
      Object.keys(params).forEach(function (k) { u.searchParams.set(k, params[k]); });
      history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash);
    } catch (e) {}
  }

  /* ---------- suggestions (prefix matches, most common words first) ---------- */
  function suggest(input, list) {
    var timer;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var p = norm(input.value), out = [];
        if (p.length >= 2 && state.N) {
          for (var i = 0; i < state.N && out.length < 8; i++) if (state.words[i].lastIndexOf(p, 0) === 0) out.push(state.words[i]);
        }
        list.innerHTML = out.map(function (w) { return '<option value="' + esc(w) + '">'; }).join('');
      }, 120);
    });
  }

  /* ---------- word arithmetic ---------- */
  function runArith(push) {
    var a = norm($('#wa').value), b = norm($('#wb').value), c = norm($('#wc').value);
    var out = $('#arith-out');
    var ia = idx(a), ib = idx(b), ic = idx(c);
    if (!a || !b || !c) { out.innerHTML = '<p class="error">Type three words.</p>'; return; }
    var miss = [[a, ia], [b, ib], [c, ic]].filter(function (x) { return x[1] < 0; });
    if (miss.length) { out.innerHTML = miss.map(function (x) { return unknown(x[0]); }).join(''); return; }
    var D = state.D, q = new Float32Array(D), va = vec(ia), vb = vec(ib), vc = vec(ic);
    for (var d = 0; d < D; d++) q[d] = va[d] - vb[d] + vc[d];
    var res = nearest(q, new Set([ia, ib, ic]), 10);
    var top = state.words[res[0][0]];
    out.innerHTML = '<div class="answer"><div class="big"><span class="w-a">' + esc(a) + '</span> − <span class="w-b">' + esc(b) +
      '</span> + <span class="w-c">' + esc(c) + '</span> ≈ <span class="res">' + esc(top) + '</span></div>' +
      '<p>Top answer with similarity ' + res[0][1].toFixed(3) + '. The ten closest words to the result:</p></div>' + barsHtml(res);
    if (push !== false) setUrl({ a: a, b: b, c: c });
    markPreset(a, b, c);
  }
  function markPreset(a, b, c) {
    document.querySelectorAll('#presets .chip').forEach(function (el) {
      el.setAttribute('aria-pressed', String(el.dataset.a === a && el.dataset.b === b && el.dataset.c === c));
    });
  }

  /* ---------- nearest words ---------- */
  function runNear(word, push) {
    var w = norm(word), out = $('#near-out');
    $('#wn').value = w;
    var i = idx(w);
    if (i < 0) { out.innerHTML = unknown(w); return; }
    out.innerHTML = barsHtml(nearest(vec(i), new Set([i]), 10));
    if (push !== false) setUrl({ w: w });
  }

  /* ---------- the map ---------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  var GROUP_COLORS = ['var(--g1)', 'var(--g2)', 'var(--g3)', 'var(--g4)', 'var(--g5)', 'var(--g6)'];
  var groupColor = {};

  function pca2(rows) {
    // PCA through the small Gram matrix (n x n): power iteration for the top two components.
    var n = rows.length, D = state.D, mean = new Float64Array(D), i, j, d;
    for (i = 0; i < n; i++) for (d = 0; d < D; d++) mean[d] += rows[i][d] / n;
    var X = rows.map(function (r) { var c = new Float64Array(D); for (var d = 0; d < D; d++) c[d] = r[d] - mean[d]; return c; });
    var G = [];
    for (i = 0; i < n; i++) { G.push(new Float64Array(n)); }
    for (i = 0; i < n; i++) for (j = i; j < n; j++) { var s = 0; for (d = 0; d < D; d++) s += X[i][d] * X[j][d]; G[i][j] = G[j][i] = s; }
    var comps = [];
    for (var k = 0; k < 2; k++) {
      var v = new Float64Array(n); for (i = 0; i < n; i++) v[i] = Math.sin(i * 12.9898 + k * 78.233) + 1.5;
      var lam = 0;
      for (var it = 0; it < 300; it++) {
        var w = new Float64Array(n);
        for (i = 0; i < n; i++) { var t = 0; for (j = 0; j < n; j++) t += G[i][j] * v[j]; w[i] = t; }
        comps.forEach(function (c) { var p = 0; for (var q = 0; q < n; q++) p += w[q] * c.v[q]; for (q = 0; q < n; q++) w[q] -= p * c.v[q]; });
        var nm = 0; for (i = 0; i < n; i++) nm += w[i] * w[i]; nm = Math.sqrt(nm);
        if (!nm) break;
        for (i = 0; i < n; i++) w[i] /= nm;
        lam = nm; v = w;
      }
      comps.push({ v: v, lam: lam });
    }
    return rows.map(function (_, i) { return [comps[0].v[i] * Math.sqrt(comps[0].lam), comps[1].v[i] * Math.sqrt(comps[1].lam)]; });
  }

  function drawMap() {
    var svg = $('#map');
    while (svg.lastChild && svg.lastChild.nodeName !== 'desc') svg.removeChild(svg.lastChild);
    var small = window.matchMedia('(max-width: 560px)').matches;
    var W = small ? 400 : 800, H = small ? 400 : 500;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var ws = mapState.words.filter(function (w) { return idx(w) >= 0; });
    renderWordChips();
    if (ws.length < 3) {
      var t = document.createElementNS(SVGNS, 'text');
      t.setAttribute('x', W / 2); t.setAttribute('y', H / 2); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'lbl');
      t.textContent = 'Add at least three words to draw the map.';
      svg.appendChild(t); return;
    }
    var P = pca2(ws.map(function (w) { return vec(idx(w)); }));
    var xs = P.map(function (p) { return p[0]; }), ys = P.map(function (p) { return p[1]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var padX = small ? 64 : 90, padY = small ? 30 : 40;
    var sc = Math.min((W - 2 * padX) / ((maxX - minX) || 1), (H - 2 * padY) / ((maxY - minY) || 1));
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var pos = P.map(function (p) { return [W / 2 + (p[0] - cx) * sc, H / 2 - (p[1] - cy) * sc]; });
    var at = {}; ws.forEach(function (w, i) { at[w] = pos[i]; });

    var defs = document.createElementNS(SVGNS, 'defs');
    defs.innerHTML = '<marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--teal)"/></marker>';
    svg.appendChild(defs);
    [[0, H / 2, W, H / 2], [W / 2, 0, W / 2, H]].forEach(function (l) {
      var e = document.createElementNS(SVGNS, 'line');
      e.setAttribute('x1', l[0]); e.setAttribute('y1', l[1]); e.setAttribute('x2', l[2]); e.setAttribute('y2', l[3]); e.setAttribute('class', 'axis');
      svg.appendChild(e);
    });
    var segs = [];
    if (mapState.arrows) {
      mapState.pairs.forEach(function (pr) {
        var p0 = at[pr[0]], p1 = at[pr[1]];
        if (!p0 || !p1) return;
        var dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1, r = 9;
        var e = document.createElementNS(SVGNS, 'line');
        e.setAttribute('x1', p0[0] + dx / L * r); e.setAttribute('y1', p0[1] + dy / L * r);
        e.setAttribute('x2', p1[0] - dx / L * r); e.setAttribute('y2', p1[1] - dy / L * r);
        e.setAttribute('class', 'arrow'); e.setAttribute('stroke', 'var(--teal)'); e.setAttribute('marker-end', 'url(#head)');
        segs.push([p0[0], p0[1], p1[0], p1[1]]);
        svg.appendChild(e);
      });
    }
    var boxes = [];
    pos.forEach(function (p) { boxes.push([p[0] - 7, p[1] - 7, p[0] + 7, p[1] + 7]); });
    function hitsSeg(b, sg) {
      // Does the segment cross the box? Sample along it (labels are small, arrows are short).
      for (var t = 0; t <= 1; t += 0.02) {
        var x = sg[0] + (sg[2] - sg[0]) * t, y = sg[1] + (sg[3] - sg[1]) * t;
        if (x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2) return true;
      }
      return false;
    }
    function free(b, strict) {
      if (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2) return false;
      if (strict && segs.some(function (sg) { return hitsSeg(b, sg); })) return false;
      return boxes.every(function (o) { return b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]; });
    }
    ws.forEach(function (w, i) {
      var p = pos[i], g = mapState.groupOf[w] || 'yours';
      var c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); c.setAttribute('r', 7); c.setAttribute('class', 'pt');
      c.setAttribute('fill', groupColor[g] || 'var(--teal)');
      var tt = document.createElementNS(SVGNS, 'title'); tt.textContent = w + ' (' + g + ')'; c.appendChild(tt);
      c.style.cursor = 'pointer';
      c.addEventListener('click', function () { runNear(w); $('#near-h').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      svg.appendChild(c);
    });
    ws.forEach(function (w, i) {
      var p = pos[i], tw = w.length * 7.6 + 4, th = 16;
      var cands = [[p[0] + 11, p[1] + 5, 'start'], [p[0] - 11, p[1] + 5, 'end'], [p[0], p[1] - 13, 'middle'], [p[0], p[1] + 23, 'middle'],
        [p[0] + 11, p[1] - 9, 'start'], [p[0] - 11, p[1] + 19, 'end'], [p[0] + 11, p[1] + 19, 'start'], [p[0] - 11, p[1] - 9, 'end'],
        [p[0], p[1] - 24, 'middle'], [p[0], p[1] + 34, 'middle']];
      var pick = null;
      [true, false].some(function (strict) {
        for (var k = 0; k < cands.length; k++) {
          var cd = cands[k], x0 = cd[2] === 'start' ? cd[0] : cd[2] === 'end' ? cd[0] - tw : cd[0] - tw / 2;
          var b = [x0, cd[1] - th + 3, x0 + tw, cd[1] + 3];
          if (free(b, strict)) { pick = cd; boxes.push(b); return true; }
        }
        return false;
      });
      if (!pick) pick = cands[0];
      var t = document.createElementNS(SVGNS, 'text');
      t.setAttribute('x', pick[0]); t.setAttribute('y', pick[1]); t.setAttribute('text-anchor', pick[2]); t.setAttribute('class', 'lbl');
      t.textContent = w;
      svg.appendChild(t);
    });
  }

  function renderWordChips() {
    $('#map-words').innerHTML = mapState.words.map(function (w) {
      return '<li class="chip">' + esc(w) + '<button type="button" data-remove="' + esc(w) + '" aria-label="Remove ' + esc(w) + '">×</button></li>';
    }).join('');
  }

  function loadGroup(name) {
    var g = state.meta.groups[name];
    mapState.words = []; mapState.groupOf = {}; mapState.pairs = g.pairs || [];
    (g.sets || [[name, g.words]]).forEach(function (s) {
      s[1].forEach(function (w) { if (idx(w) >= 0 && mapState.words.indexOf(w) < 0) { mapState.words.push(w); mapState.groupOf[w] = s[0]; } });
    });
    document.querySelectorAll('#groups .chip').forEach(function (el) { el.setAttribute('aria-pressed', String(el.dataset.group === name)); });
    renderLegend(g);
    drawMap();
  }
  function renderLegend(g) {
    var sets = g.sets || [];
    var seen = {};
    sets.forEach(function (s, i) { if (!(s[0] in groupColor)) groupColor[s[0]] = GROUP_COLORS[Object.keys(groupColor).length % GROUP_COLORS.length]; seen[s[0]] = 1; });
    $('#map-msg').innerHTML = sets.length > 1 ? '<ul class="legend">' + Object.keys(seen).map(function (k) {
      return '<li><i style="background:' + groupColor[k] + '"></i>' + esc(k) + '</li>';
    }).join('') + '</ul>' : '';
  }

  /* ---------- load everything ---------- */
  function fetchBuf(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); }); }
  function fetchJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }

  var cache = {};
  function loadModel(key) {
    var mo = state.meta.models.filter(function (m) { return m.key === key; })[0];
    if (cache[key]) return Promise.resolve(cache[key]);
    return Promise.all([fetchBuf(mo.files.vectors), fetchBuf(mo.files.scales)]).then(function (res) {
      var q = new Int8Array(res[0]), scales = new Float32Array(res[1]);
      var N = state.words.length, D = q.length / N, V = new Float32Array(q.length);
      for (var i = 0; i < N; i++) {
        var s = scales[i], o = i * D, n2 = 0;
        for (var d = 0; d < D; d++) { var x = q[o + d] * s; V[o + d] = x; n2 += x * x; }
        n2 = Math.sqrt(n2) || 1;
        for (d = 0; d < D; d++) V[o + d] /= n2;
      }
      cache[key] = { V: V, D: D };
      return cache[key];
    });
  }
  function useModel(key, first) {
    var btns = document.querySelectorAll('.model-switch button');
    btns.forEach(function (b) { b.disabled = true; });
    var note = $('#model-note');
    if (!cache[key] && !first) note.textContent = 'Loading the ' + labelOf(key) + ' vectors…';
    return loadModel(key).then(function (m) {
      state.V = m.V; state.D = m.D; state.model = key;
      btns.forEach(function (b) { b.disabled = false; b.setAttribute('aria-checked', String(b.dataset.model === key)); });
      note.textContent = key === 'skipgram' ? 'Skip-gram: each word guesses its neighbors.' : 'CBOW: the neighbors guess the middle word.';
      renderStats(); renderPresets();
      if (!first) { runArith(false); runNear($('#wn').value, false); drawMap(); }
      // Let the 3D view (projector.js) follow the model switch.
      document.dispatchEvent(new CustomEvent('wvp:model', { detail: { key: key } }));
    }).catch(function (e) {
      btns.forEach(function (b) { b.disabled = false; });
      note.innerHTML = '<span class="error">Could not load that model (' + esc(e.message) + ').</span>';
    });
  }
  function labelOf(key) { return state.meta.models.filter(function (m) { return m.key === key; })[0].label; }

  Promise.all([fetchJson('data/meta.json'), fetchJson('data/vocab.json')])
    .then(function (res) {
      var meta = res[0], words = res[1];
      words.forEach(function (w, i) { state.index.set(w, i); });
      Object.assign(state, { words: words, N: words.length, meta: meta });
      var def = meta.models.filter(function (m) { return m.default; })[0] || meta.models[0];
      state.model = def.key;
      document.dispatchEvent(new CustomEvent('wvp:words'));   // the 3D cloud can appear before the vectors are here
      return useModel(def.key, true).then(init);
    })
    .catch(function (e) {
      $('#loading').innerHTML = '<span class="error">Could not load the word vectors (' + esc(e.message) + '). Please reload the page.</span>';
    });

  function renderStats() {
    var mo = state.meta.model, cur = state.meta.models.filter(function (m) { return m.key === state.model; })[0];
    $('#stats').innerHTML = [
      '<strong>' + fmt(state.N) + '</strong> words',
      '<strong>' + state.D + '</strong> numbers per word',
      'learned from <strong>' + mo.corpus_words_label + '</strong> words of ' + esc(mo.corpus_short),
      '<strong>' + esc(cur.label) + '</strong> trained in <strong>' + esc(cur.train_time_label) + '</strong> on a laptop CPU',
      'about <strong>' + mo.download_mb + ' MB</strong> per model'
    ].map(function (s) { return '<li>' + s + '</li>'; }).join('');
  }
  function renderPresets() {
    $('#presets').innerHTML = state.meta.presets.map(function (p) {
      var hit = p.hit[state.model];
      return '<li><button type="button" class="chip" data-a="' + esc(p.a) + '" data-b="' + esc(p.b) + '" data-c="' + esc(p.c) + '" aria-pressed="false">' +
        esc(p.a) + ' − ' + esc(p.b) + ' + ' + esc(p.c) + (hit ? '' : ' <span class="miss">(a miss)</span>') + '</button></li>';
    }).join('');
    markPreset(norm($('#wa').value), norm($('#wb').value), norm($('#wc').value));
  }

  function init() {
    var m = state.meta, mo = m.model;
    // The switch appears twice: in the 3D view's panel and under the word arithmetic title. Both stay in step.
    document.querySelectorAll('.model-switch').forEach(function (sw) {
    sw.innerHTML = m.models.map(function (x) {
      return '<button type="button" role="radio" data-model="' + x.key + '" aria-checked="' + (x.key === state.model) + '">' + esc(x.label) + '</button>';
    }).join('');
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-model]');
      if (b && b.dataset.model !== state.model) useModel(b.dataset.model);
    });
    sw.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var keys = m.models.map(function (x) { return x.key; }), i = keys.indexOf(state.model);
      var next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
      useModel(next).then(function () { sw.querySelector('[data-model="' + next + '"]').focus(); });
      e.preventDefault();
    });
    });
    renderStats();
    document.querySelectorAll('[data-dims]').forEach(function (el) { el.textContent = state.D; });
    document.querySelectorAll('[data-corpus-words]').forEach(function (el) { el.textContent = mo.corpus_words_label; });
    $('#scores tbody').innerHTML = m.scores.map(function (r) {
      return '<tr' + (r.shipped ? ' style="font-weight:700"' : '') + '><td>' + esc(r.label) + (r.shipped ? ' (on this page)' : '') + '</td><td class="num">' + pct(r.semantic) +
        '</td><td class="num">' + pct(r.syntactic) + '</td><td class="num">' + pct(r.total) + '</td></tr>';
    }).join('');
    $('#facts').innerHTML = m.facts.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('');
    $('#credit').textContent = m.credit;
    $('#score-note').textContent = m.score_note;

    renderPresets();
    $('#near-presets').innerHTML = m.near_presets.map(function (w) { return '<li><button type="button" class="chip" data-near="' + esc(w) + '">' + esc(w) + '</button></li>'; }).join('');
    $('#groups').innerHTML = Object.keys(m.groups).map(function (g) { return '<li><button type="button" class="chip" data-group="' + esc(g) + '" aria-pressed="false">' + esc(g) + '</button></li>'; }).join('');

    suggest($('#wa'), $('#sugg-a')); suggest($('#wb'), $('#sugg-b')); suggest($('#wc'), $('#sugg-c'));
    suggest($('#wn'), $('#sugg-n')); suggest($('#wadd'), $('#sugg-add'));

    $('#arith').addEventListener('submit', function (e) { e.preventDefault(); runArith(); });
    $('#near').addEventListener('submit', function (e) { e.preventDefault(); runNear($('#wn').value); });
    $('#addword').addEventListener('submit', function (e) {
      e.preventDefault();
      var w = norm($('#wadd').value);
      if (!w) return;
      if (idx(w) < 0) { $('#map-msg').innerHTML = unknown(w); return; }
      if (mapState.words.indexOf(w) < 0) { mapState.words.push(w); mapState.groupOf[w] = mapState.groupOf[w] || 'your words'; }
      if (!('your words' in groupColor)) groupColor['your words'] = 'var(--teal)';
      $('#wadd').value = '';
      drawMap();
    });
    document.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.a) { $('#wa').value = t.dataset.a; $('#wb').value = t.dataset.b; $('#wc').value = t.dataset.c; runArith(); }
      else if (t.dataset.near) { runNear(t.dataset.near); if (t.classList.contains('inline-try')) $('#near-h').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      else if (t.dataset.word) { runNear(t.dataset.word); if (!t.closest('#near-out')) $('#near-h').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      else if (t.dataset.group) loadGroup(t.dataset.group);
      else if (t.dataset.remove) { var w = t.dataset.remove; mapState.words = mapState.words.filter(function (x) { return x !== w; }); drawMap(); }
    });
    $('#arrows').addEventListener('click', function () {
      mapState.arrows = !mapState.arrows;
      this.setAttribute('aria-pressed', String(mapState.arrows)); this.textContent = mapState.arrows ? 'Arrows on' : 'Arrows off';
      drawMap();
    });
    $('#clearmap').addEventListener('click', function () { mapState.words = []; mapState.pairs = []; $('#map-msg').innerHTML = ''; drawMap(); });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(drawMap, 150); });

    var sp = new URLSearchParams(location.search);
    if (sp.get('a') && sp.get('b') && sp.get('c')) { $('#wa').value = sp.get('a'); $('#wb').value = sp.get('b'); $('#wc').value = sp.get('c'); }
    runArith(false);
    runNear(sp.get('w') || $('#wn').value, false);
    loadGroup(Object.keys(m.groups)[0]);
    document.dispatchEvent(new CustomEvent('wvp:ready'));
  }

  // A small read-only door for the 3D view (projector.js): the loaded vectors and the nearest-words card.
  window.WVP = {
    state: state,
    norm: norm,
    showNear: function (w) { runNear(w); $('#near-h').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  };
})();
