// UMAP layout for the Word Vector Playground's "Explore in 3D" view (MIT).
// Usage: node umap_layout.mjs <vectors.f32> <dims-per-vector> <output dims 2|3> <out.f32> [seed]
// Input: unit-length float32 vectors, row-major. Output: float32 coordinates, row-major.
import { readFileSync, writeFileSync } from 'node:fs';
import { UMAP } from 'umap-js';

const [src, D, outDims, dst, seedArg] = process.argv.slice(2);
const dim = Number(D), nComponents = Number(outDims);
const buf = readFileSync(src);
const flat = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
const n = flat.length / dim;
const data = [];
for (let i = 0; i < n; i++) data.push(Array.from(flat.subarray(i * dim, (i + 1) * dim)));

// Small seeded random number generator (mulberry32) so the layout is the same on every run.
let s = (Number(seedArg) || 0) + 0x9e3779b9;
const random = () => {
  s |= 0; s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// The vectors have length 1, so cosine distance is 1 - dot product.
const cosine = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return 1 - d; };

const umap = new UMAP({ nComponents, nNeighbors: 15, minDist: 0.1, nEpochs: 400, random, distanceFn: cosine });
const t0 = Date.now();
const emb = umap.fit(data);
const out = new Float32Array(n * nComponents);
emb.forEach((row, i) => row.forEach((v, j) => { out[i * nComponents + j] = v; }));
writeFileSync(dst, Buffer.from(out.buffer));
console.log(`umap ${nComponents}D: ${n} points in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
