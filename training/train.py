"""Train word2vec (CBOW and Skip-gram) with gensim and run the 2013 paper's analogy test.

Usage:
  python train.py --corpus data/text8 --name text8 --epochs 5
  python train.py --corpus data/fil9 data/gutenberg.txt --name wiki-gutenberg

The corpus files are plain text: lowercase words separated by spaces (see prepare_*.py / wikifil.pl).
Each run writes models/<name>-<arch>.kv and results/runs/<name>-<arch>.json.
"""
import argparse
import json
import logging
import os
import platform
import subprocess
import time
from pathlib import Path

import gensim
from gensim.models import Word2Vec
from gensim.models.word2vec import LineSentence
from gensim.test.utils import datapath

HERE = Path(__file__).resolve().parent
SEMANTIC = {"capital-common-countries", "capital-world", "currency", "city-in-state", "family"}


class ChunkedCorpus:
    """Streams one or more space-separated text files as 10,000-word sentences (like the C tool)."""

    def __init__(self, paths, chunk=10000):
        self.paths, self.chunk = paths, chunk

    def __iter__(self):
        for p in self.paths:
            buf, tail = [], ""
            with open(p, encoding="utf-8", errors="ignore") as f:
                while True:
                    block = f.read(1 << 22)
                    if not block:
                        break
                    words = (tail + block).split()
                    tail = "" if block[-1].isspace() else words.pop() if words else ""
                    buf.extend(words)
                    while len(buf) >= self.chunk:
                        yield buf[: self.chunk]
                        buf = buf[self.chunk:]
            if tail:
                buf.append(tail)
            if buf:
                yield buf


def cpu_name():
    try:
        return subprocess.check_output(["sysctl", "-n", "machdep.cpu.brand_string"], text=True).strip()
    except Exception:
        return platform.processor()


def evaluate(kv, restrict=30000):
    score, sections = kv.evaluate_word_analogies(datapath("questions-words.txt"), restrict_vocab=restrict,
                                                 case_insensitive=True)
    out = {"restrict_vocab": restrict, "sections": {}}
    tot = {"semantic": [0, 0], "syntactic": [0, 0]}
    for s in sections:
        if s["section"] == "Total accuracy":
            continue
        c, i = len(s["correct"]), len(s["incorrect"])
        out["sections"][s["section"]] = {"correct": c, "attempted": c + i, "accuracy": round(c / max(1, c + i), 4)}
        kind = "semantic" if s["section"] in SEMANTIC else "syntactic"
        tot[kind][0] += c
        tot[kind][1] += c + i
    for k, (c, n) in tot.items():
        out[k] = {"correct": c, "attempted": n, "accuracy": round(c / max(1, n), 4)}
    c = tot["semantic"][0] + tot["syntactic"][0]
    n = tot["semantic"][1] + tot["syntactic"][1]
    out["total"] = {"correct": c, "attempted": n, "accuracy": round(c / max(1, n), 4)}
    out["questions_in_file"] = 19544
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--corpus", nargs="+", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--arch", nargs="+", default=["cbow", "skipgram"])
    ap.add_argument("--dim", type=int, default=300)
    ap.add_argument("--window", type=int, default=5)
    ap.add_argument("--min-count", type=int, default=5)
    ap.add_argument("--negative", type=int, default=10)
    ap.add_argument("--sample", type=float, default=1e-4)
    ap.add_argument("--epochs", type=int, default=5)
    ap.add_argument("--workers", type=int, default=os.cpu_count())
    ap.add_argument("--seed", type=int, default=1301)
    a = ap.parse_args()

    logging.basicConfig(format="%(asctime)s %(message)s", level=logging.INFO)
    (HERE / "models").mkdir(exist_ok=True)
    (HERE.parent / "results" / "runs").mkdir(parents=True, exist_ok=True)
    if len(a.corpus) == 1:
        corpus_file = a.corpus[0]
    else:  # gensim's fast multi-core reader takes one file: join the parts, one newline between them
        corpus_file = str(HERE / "data" / f"_joined-{a.name}.txt")
        with open(corpus_file, "wb") as out:
            for p in a.corpus:
                with open(p, "rb") as f:
                    while chunk := f.read(1 << 24):
                        out.write(chunk)
                out.write(b"\n")

    for arch in a.arch:
        t0 = time.time()
        model = Word2Vec(vector_size=a.dim, window=a.window, min_count=a.min_count, sg=1 if arch == "skipgram" else 0,
                         hs=0, negative=a.negative, sample=a.sample, workers=a.workers, seed=a.seed,
                         epochs=a.epochs)
        model.build_vocab(corpus_file=corpus_file)
        t_vocab = time.time() - t0
        model.train(corpus_file=corpus_file, total_examples=model.corpus_count,
                    total_words=model.corpus_total_words, epochs=a.epochs)
        t_train = time.time() - t0 - t_vocab
        kv = model.wv
        kv.save(str(HERE / "models" / f"{a.name}-{arch}.kv"))
        t1 = time.time()
        ev = evaluate(kv)
        ev_full = evaluate(kv, restrict=None) if len(kv) <= 400000 else None
        run = {
            "name": a.name, "arch": arch, "corpus_files": [os.path.relpath(p, HERE) for p in a.corpus],
            "corpus_words": model.corpus_total_words, "vocab_size": len(kv),
            "settings": {"vector_size": a.dim, "window": a.window, "min_count": a.min_count,
                         "negative_samples": a.negative, "hierarchical_softmax": False, "subsample": a.sample,
                         "epochs": a.epochs, "alpha": model.alpha, "min_alpha": model.min_alpha,
                         "workers": a.workers, "seed": a.seed, "sentence_length": 10000},
            "timing_seconds": {"vocab": round(t_vocab, 1), "train": round(t_train, 1),
                               "eval": round(time.time() - t1, 1)},
            "words_per_second": round(model.corpus_total_words * a.epochs / max(1e-9, t_train)),
            "hardware": {"cpu": cpu_name(), "cores": os.cpu_count(), "gpu_used": False,
                         "os": platform.platform(), "python": platform.python_version(),
                         "gensim": gensim.__version__},
            "analogy_top30k": ev, "analogy_full_vocab": ev_full,
        }
        out = HERE.parent / "results" / "runs" / f"{a.name}-{arch}.json"
        out.write_text(json.dumps(run, indent=2))
        print(f"== {a.name} {arch}: words={model.corpus_total_words:,} vocab={len(kv):,} train={t_train:.0f}s "
              f"sem={ev['semantic']['accuracy']:.3f} syn={ev['syntactic']['accuracy']:.3f} "
              f"total={ev['total']['accuracy']:.3f}", flush=True)


if __name__ == "__main__":
    main()
