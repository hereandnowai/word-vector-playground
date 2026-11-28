"""Precompute the "Explore in 3D" layouts for the Word Vector Playground (MIT).

Reads only what the website already ships (site/data/vocab.json and site/data/<model>/vectors.bin + scales.bin),
so it works without the trained gensim models. For each model it writes:

  site/data/<model>/projector/<layout>.bin  int16 coordinates, one small file per layout
  site/data/<model>/projector/groups.bin    one byte per word: its k-means group
  site/data/<model>/projector.json          layout table, PCA variance explained, group names, settings

Layouts (all from the same unit-length vectors, the ones the page uses):
  - PCA, top 10 components, plain and "spherized" (centered, then each vector scaled to length 1)
  - t-SNE in 2D and 3D (scikit-learn, cosine distance, perplexity 30)
  - UMAP in 2D and 3D (umap-js in Node, cosine distance, 15 neighbors), see umap_layout.mjs
  - k-means clusters (scikit-learn) on the unit vectors, named by the words closest to each center

Usage (from the training/ folder):
  ../.venv/bin/pip install -r requirements-projector.txt
  npm install                     # umap-js, pinned in package.json
  ../.venv/bin/python build_projector.py [--models skipgram cbow] [--points 10000]
"""
import argparse
import json
import subprocess
import tempfile
import time
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.manifold import TSNE

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = ROOT / "site" / "data"
N_PCA = 10
N_CLUSTERS = 12


def load_vectors(model, n_words):
    q = np.fromfile(DATA / model / "vectors.bin", dtype=np.int8).astype(np.float32)
    scales = np.fromfile(DATA / model / "scales.bin", dtype=np.float32)
    V = q.reshape(n_words, -1) * scales[:, None]
    V /= np.linalg.norm(V, axis=1, keepdims=True)  # same as site/app.js
    return V


def showcase_words():
    meta = json.loads((DATA / "meta.json").read_text())
    words = set(meta["near_presets"])
    for g in meta["groups"].values():
        for s in g.get("sets", []):
            words |= set(s[1])
        for p in g.get("pairs", []):
            words |= set(p)
    for p in meta["presets"]:
        words |= {p["a"], p["b"], p["c"], p["expected"]}
    return words


def pca(X, k):
    Xc = X - X.mean(axis=0)
    _, s, Vt = np.linalg.svd(Xc, full_matrices=False)
    var = s ** 2
    return Xc @ Vt[:k].T, (var[:k] / var.sum()).tolist()


def fit_unit(Y):
    """Center a layout and scale it so the farthest coordinate is 1 (one factor for all axes)."""
    Y = Y - Y.mean(axis=0)
    return Y / np.abs(Y).max()


def to_int16(Y):
    return np.round(np.clip(Y, -1, 1) * 32767).astype(np.int16)


def umap_layouts(X, dims, seed):
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "vectors.f32"
        X.astype(np.float32).tofile(src)
        out = {}
        for d in dims:
            dst = Path(tmp) / f"umap{d}.f32"
            subprocess.run(["node", str(HERE / "umap_layout.mjs"), str(src), str(X.shape[1]), str(d), str(dst),
                            str(seed)], check=True)
            out[d] = np.fromfile(dst, dtype=np.float32).reshape(-1, d)
        return out


def build(model, n_points, seed):
    vocab = json.loads((DATA / "vocab.json").read_text())
    V = load_vectors(model, len(vocab))
    index = {w: i for i, w in enumerate(vocab)}
    extra = sorted(index[w] for w in showcase_words() if w in index and index[w] >= n_points)
    ids = list(range(n_points)) + extra
    X = V[ids]
    print(f"[{model}] {len(ids)} words ({len(extra)} showcase words beyond the top {n_points}), {X.shape[1]} numbers each")

    blocks, info = [], []
    t = time.time()
    P, ratio = pca(X, N_PCA)
    Xs = X - X.mean(axis=0)
    Xs /= np.linalg.norm(Xs, axis=1, keepdims=True)
    Ps, ratio_s = pca(Xs, N_PCA)
    scale = np.abs(P[:, 0]).max()
    scale_s = np.abs(Ps[:, 0]).max()
    blocks += [P / scale, Ps / scale_s]
    info += [{"key": "pca", "dims": N_PCA, "variance": [round(r, 5) for r in ratio]},
             {"key": "pca-sphere", "dims": N_PCA, "variance": [round(r, 5) for r in ratio_s]}]
    print(f"[{model}] PCA done in {time.time() - t:.1f}s; top-3 variance {sum(ratio[:3]):.3f}")

    for d in (2, 3):
        t = time.time()
        Y = TSNE(n_components=d, perplexity=30, metric="cosine", init="pca", learning_rate="auto",
                 max_iter=1000, random_state=seed, n_jobs=-1).fit_transform(X)
        blocks.append(fit_unit(Y))
        info.append({"key": f"tsne{d}", "dims": d})
        print(f"[{model}] t-SNE {d}D done in {time.time() - t:.1f}s")

    t = time.time()
    U = umap_layouts(X, (2, 3), seed)
    for d in (2, 3):
        blocks.append(fit_unit(U[d]))
        info.append({"key": f"umap{d}", "dims": d})
    print(f"[{model}] UMAP 2D + 3D done in {time.time() - t:.1f}s")

    t = time.time()
    km = KMeans(n_clusters=N_CLUSTERS, n_init=10, random_state=seed).fit(X)
    labels = km.labels_
    clusters = []
    for c in range(N_CLUSTERS):
        members = np.where(labels == c)[0]
        center = km.cluster_centers_[c] / np.linalg.norm(km.cluster_centers_[c])
        sims = X[members] @ center
        # Name it by its most common words among the 30 closest to the center (easier to recognize).
        close = members[np.argsort(-sims)[:30]]
        top = sorted(close, key=lambda i: ids[i])[:4]
        clusters.append({"size": int(len(members)), "words": [vocab[ids[i]] for i in top]})
    # Order clusters by size (largest first) so colors are stable and the legend reads well.
    order = sorted(range(N_CLUSTERS), key=lambda c: -clusters[c]["size"])
    remap = np.zeros(N_CLUSTERS, dtype=np.uint8)
    for new, old in enumerate(order):
        remap[old] = new
    clusters = [clusters[c] for c in order]
    labels = remap[labels]
    print(f"[{model}] k-means done in {time.time() - t:.1f}s")

    # One small file per layout, so the page can show the first cloud fast and fetch the others on demand.
    folder = DATA / model / "projector"
    folder.mkdir(exist_ok=True)
    table, total = [], 0
    for b, meta in zip(blocks, info):
        f = folder / f"{meta['key']}.bin"
        f.write_bytes(to_int16(b).tobytes())
        table.append({**meta, "file": f"data/{model}/projector/{f.name}"})
        total += f.stat().st_size
    g = folder / "groups.bin"
    g.write_bytes(labels.astype(np.uint8).tobytes())
    total += g.stat().st_size
    out = {
        "note": "Layouts of our word vectors for the 'Explore in 3D' view. Each layout file holds int16 coordinates, "
                "row-major (value / 32767); groups.bin holds one uint8 k-means group per word.",
        "points": len(ids),
        "top": n_points,
        # point i is vocabulary word i for i < top, then the showcase words in extra_ids
        "extra_ids": extra,
        "layouts": table,
        "groups_file": f"data/{model}/projector/groups.bin",
        "clusters": clusters,
        "settings": {
            "pca": "PCA of the unit-length vectors (centered); 'pca-sphere' also scales each centered vector to length 1",
            "tsne": "scikit-learn TSNE, cosine distance, perplexity 30, PCA start, 1000 steps, seed %d" % seed,
            "umap": "umap-js, cosine distance, 15 neighbors, min distance 0.1, seed %d" % seed,
            "kmeans": "scikit-learn KMeans, %d clusters, 10 starts, seed %d" % (N_CLUSTERS, seed),
        },
    }
    (DATA / model / "projector.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"[{model}] wrote {folder.relative_to(ROOT)}/ ({total / 1e6:.2f} MB in {len(table) + 1} files)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="+", default=["skipgram", "cbow"])
    ap.add_argument("--points", type=int, default=10000)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    for m in args.models:
        build(m, args.points, args.seed)


if __name__ == "__main__":
    main()
