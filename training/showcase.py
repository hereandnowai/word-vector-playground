"""Showcase results, cluster projections and the browser export for the Word Vector Playground.

Usage: python showcase.py models/<name>-<arch>.kv [--compare models/other.kv ...] [--export 30000]
Writes results/showcase-<model>.json, results/clusters.json (for the chosen model) and, with --export,
the site files site/data/vocab.json, site/data/vectors.bin (int8) and site/data/meta.json.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from gensim.models import KeyedVectors

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

ANALOGIES = [  # (a, b, c, expected): a - b + c ~ expected. Ordered: classic first, then harder ones.
    ("king", "man", "woman", "queen"),
    ("queen", "woman", "man", "king"),
    ("prince", "boy", "girl", "princess"),
    ("uncle", "man", "woman", "aunt"),
    ("brother", "man", "woman", "sister"),
    ("husband", "man", "woman", "wife"),
    ("paris", "france", "italy", "rome"),
    ("paris", "france", "germany", "berlin"),
    ("london", "england", "japan", "tokyo"),
    ("madrid", "spain", "russia", "moscow"),
    ("athens", "greece", "egypt", "cairo"),
    ("walking", "walk", "swim", "swimming"),
    ("went", "go", "see", "saw"),
    ("bigger", "big", "small", "smaller"),
    ("biggest", "big", "cold", "coldest"),
    ("cars", "car", "child", "children"),
    ("mice", "mouse", "dog", "dogs"),
    ("quickly", "quick", "slow", "slowly"),
    ("better", "good", "bad", "worse"),
    ("french", "france", "germany", "german"),
    ("japanese", "japan", "china", "chinese"),
    ("physicist", "einstein", "picasso", "painter"),
    ("dollar", "usa", "japan", "yen"),
    ("ottawa", "canada", "india", "delhi"),
    ("trees", "tree", "mouse", "mice"),
]
NEIGHBOURS = ["cat", "dog", "king", "computer", "happy", "music", "paris", "doctor", "river", "bank", "apple", "python"]
CLUSTERS = {
    "countries": ["france", "germany", "italy", "spain", "japan", "china", "russia", "egypt", "greece", "england",
                  "canada", "india"],
    "capitals": ["paris", "berlin", "rome", "madrid", "tokyo", "beijing", "moscow", "cairo", "athens", "london",
                 "ottawa", "delhi"],
    "animals": ["cat", "dog", "horse", "cow", "lion", "tiger", "wolf", "fox", "rabbit", "mouse", "bird", "fish"],
    "numbers": ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
    "verbs by tense": ["walk", "walked", "walking", "swim", "swam", "swimming", "run", "ran", "running", "eat",
                       "ate", "eating", "write", "wrote", "writing"],
    "royalty": ["king", "queen", "man", "woman", "prince", "princess", "boy", "girl", "uncle", "aunt"],
}
PAIRS = {  # pairs drawn as arrows in the video: the analogy is the parallel arrow
    "gender": [["man", "woman"], ["king", "queen"], ["boy", "girl"], ["prince", "princess"], ["uncle", "aunt"]],
    "capital": [["france", "paris"], ["germany", "berlin"], ["italy", "rome"], ["spain", "madrid"],
                ["japan", "tokyo"], ["russia", "moscow"], ["egypt", "cairo"], ["greece", "athens"]],
    "tense": [["walk", "walked"], ["swim", "swam"], ["run", "ran"], ["eat", "ate"], ["write", "wrote"]],
}


def analogy(kv, a, b, c, topn=5):
    if any(w not in kv.key_to_index for w in (a, b, c)):
        return None
    return [(w, round(float(s), 4)) for w, s in kv.most_similar(positive=[a, c], negative=[b], topn=topn)]


def showcase(kv):
    rows = []
    for a, b, c, exp in ANALOGIES:
        res = analogy(kv, a, b, c)
        if res is None:
            rows.append({"query": f"{a} - {b} + {c}", "expected": exp, "status": "out of vocabulary"})
            continue
        words = [w for w, _ in res]
        rank = words.index(exp) + 1 if exp in words else None
        rows.append({"query": f"{a} - {b} + {c}", "a": a, "b": b, "c": c, "expected": exp, "top5": res,
                     "rank_of_expected": rank, "status": "hit" if rank == 1 else ("top5" if rank else "miss"),
                     "cos_expected": round(float(kv.similarity(exp, words[0])), 4) if exp in kv.key_to_index
                     else None})
    nn = {w: [(x, round(float(s), 4)) for x, s in kv.most_similar(w, topn=10)] for w in NEIGHBOURS
          if w in kv.key_to_index}
    sims = {f"{x}~{y}": round(float(kv.similarity(x, y)), 4)
            for x, y in [("cat", "dog"), ("cat", "kitten"), ("cat", "carburettor"), ("cat", "car"),
                         ("king", "queen"), ("man", "woman"), ("paris", "france"), ("happy", "sad"),
                         ("good", "bad"), ("hot", "cold")]
            if x in kv.key_to_index and y in kv.key_to_index}
    odd = {}
    for group in (["breakfast", "lunch", "dinner", "car"], ["cat", "dog", "horse", "piano"],
                  ["paris", "london", "berlin", "banana"], ["red", "green", "blue", "seven"]):
        if all(w in kv.key_to_index for w in group):
            odd[" ".join(group)] = kv.doesnt_match(group)
    return {"analogies": rows, "neighbours": nn, "similarities": sims, "odd_one_out": odd}


def pca(X, k):
    Xc = X - X.mean(0)
    _, S, Vt = np.linalg.svd(Xc, full_matrices=False)
    var = (S ** 2) / (S ** 2).sum()
    return Xc @ Vt[:k].T, [round(float(v), 4) for v in var[:k]]


def clusters(kv):
    words, groups = [], []
    for g, ws in CLUSTERS.items():
        for w in ws:
            if w in kv.key_to_index and w not in words:
                words.append(w)
                groups.append(g)
    X = np.stack([kv.get_vector(w, norm=True) for w in words])
    p3, var3 = pca(X, 3)
    p3 = p3 / np.abs(p3).max()
    out = {"note": "PCA of unit-length word vectors. 'all' = one projection of every cluster word together "
                   "(coordinates scaled to [-1, 1]); 'per_group' = each group projected on its own.",
           "explained_variance": var3,
           "all": [{"word": w, "group": g, "xyz": [round(float(v), 4) for v in p3[i]],
                    "xy": [round(float(v), 4) for v in p3[i][:2]]} for i, (w, g) in enumerate(zip(words, groups))],
           "per_group": {}, "pairs": PAIRS}
    for g, ws in list(CLUSTERS.items()) + [("countries+capitals", CLUSTERS["countries"] + CLUSTERS["capitals"])]:
        ws = [w for w in ws if w in kv.key_to_index]
        Xg = np.stack([kv.get_vector(w, norm=True) for w in ws])
        pg, varg = pca(Xg, 3)
        pg = pg / np.abs(pg).max()
        out["per_group"][g] = {"explained_variance": varg,
                               "points": [{"word": w, "xyz": [round(float(v), 4) for v in pg[i]],
                                           "xy": [round(float(v), 4) for v in pg[i][:2]]}
                                          for i, w in enumerate(ws)]}
    return out


def export(kv, n, dest):
    dest.mkdir(parents=True, exist_ok=True)
    words = []
    for w in kv.index_to_key:  # already sorted by frequency
        if len(w) >= 1:
            words.append(w)
        if len(words) == n:
            break
    X = np.stack([kv.get_vector(w, norm=True) for w in words]).astype(np.float32)
    scale = np.abs(X).max(1, keepdims=True) / 127.0
    q = np.round(X / scale).astype(np.int8)
    (dest / "vectors.bin").write_bytes(q.tobytes())
    (dest / "scales.bin").write_bytes(scale.astype(np.float32).ravel().tobytes())
    (dest / "vocab.json").write_text(json.dumps(words, separators=(",", ":")))
    # Quality check of the quantisation: cosine between the float and the int8 vectors.
    deq = q.astype(np.float32) * scale
    deq /= np.linalg.norm(deq, axis=1, keepdims=True)
    cos = (deq * X).sum(1)
    return {"words": len(words), "dims": int(X.shape[1]), "bytes_vectors": q.nbytes,
            "quantisation": "int8 per word, one float32 scale per word, unit-length vectors",
            "quantisation_cosine_min": round(float(cos.min()), 5), "quantisation_cosine_mean": round(float(cos.mean()), 5)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("--export", type=int, default=0)
    ap.add_argument("--clusters", action="store_true")
    a = ap.parse_args()
    kv = KeyedVectors.load(a.model)
    name = Path(a.model).stem
    sc = showcase(kv)
    (ROOT / "results").mkdir(exist_ok=True)
    (ROOT / "results" / f"showcase-{name}.json").write_text(json.dumps(sc, indent=2))
    hits = sum(r.get("status") == "hit" for r in sc["analogies"])
    print(f"{name}: showcase hits {hits}/{len(sc['analogies'])}")
    for r in sc["analogies"]:
        print(f"  {r['query']:<28} -> {r.get('top5', [['-']])[0][0]:<12} (want {r['expected']}, {r['status']})")
    if a.clusters:
        cl = clusters(kv)
        cl["model"] = name
        (ROOT / "results" / "clusters.json").write_text(json.dumps(cl, indent=1))
    if a.export:
        info = export(kv, a.export, ROOT / "site" / "data")
        info["model"] = name
        (ROOT / "results" / "export.json").write_text(json.dumps(info, indent=2))
        print(info)


if __name__ == "__main__":
    main()
