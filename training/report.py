"""Collect every logged run into results/results.json and a readable results/RESULTS.md.

Usage: python report.py <shipped run, e.g. wiki-skipgram>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "results"
CORPORA = {
    "text8": {"name": "text8", "words": None, "licence": "CC BY-SA 3.0 (Wikipedia text)",
              "source": "http://mattmahoney.net/dc/text8.zip",
              "what": "The first 100,000,000 bytes of fil9 (cleaned English Wikipedia, dump of 3 March 2006)."},
    "wiki": {"name": "fil9 (from enwik9)", "words": None, "licence": "CC BY-SA 3.0 (Wikipedia text)",
             "source": "http://mattmahoney.net/dc/enwik9.zip, cleaned with training/wikifil.pl",
             "what": "The first 10^9 bytes of the English Wikipedia XML dump of 3 March 2006, reduced to "
                     "lowercase words a-z, digits spelled out."},
    "gutenberg": {"name": "Project Gutenberg sample", "words": None, "licence": "Public domain (US); "
                  "Project Gutenberg licence header and footer removed, no trademark use",
                  "source": "https://mirrors.xmission.com/gutenberg/ (official mirror), random sample of English "
                            "books from GUTINDEX.ALL, seed 1301, training/get_gutenberg.py",
                  "what": "Public-domain English books, body text only, same cleaning as fil9."},
}
ARCH = {"cbow": "CBOW", "skipgram": "Skip-gram"}


def pct(x):
    return f"{100 * x:.1f}%"


def main():
    shipped = sys.argv[1]
    runs = {p.stem: json.loads(p.read_text()) for p in sorted((RES / "runs").glob("*.json"))}
    sc = json.loads((RES / f"showcase-{shipped}.json").read_text())
    exp = json.loads((RES / "export.json").read_text())
    extra = json.loads((RES / "corpora.json").read_text()) if (RES / "corpora.json").exists() else {}
    corpora = {}
    for k, v in CORPORA.items():
        r = next((r for r in runs.values() if r["name"] == k), None)
        if r:
            corpora[k] = dict(v, words=r["corpus_words"], **extra.get(k, {}))
    out = {"shipped_model": shipped, "corpora": corpora, "runs": runs, "showcase": sc, "site_export": exp,
           "analogy_test": {"file": "questions-words.txt from the original word2vec release (Apache-2.0), as shipped "
                                    "with gensim", "questions": 19544, "semantic": 8869, "syntactic": 10675,
                            "rule": "exact top-1 match, the three question words excluded, case-insensitive, "
                                    "questions restricted to the 30,000 most frequent words (as in the paper); "
                                    "questions with a word outside those 30,000 are skipped and counted in "
                                    "'attempted'"}}
    (RES / "results.json").write_text(json.dumps(out, indent=1))

    L = ["# Word Vector Playground: our word2vec results", "",
         "All numbers below come from our own training runs, logged in `results/runs/*.json` and "
         "`results/results.json`. Nothing here is copied from the 2013 paper.", "",
         f"**Model on the website:** `{shipped}` ({exp['words']:,} most common words, {exp['dims']} dimensions, int8, "
         f"quantisation cosine >= {exp['quantisation_cosine_min']}).", "",
         "## Analogy test (the paper's test set)", "",
         "19,544 questions from `questions-words.txt` (8,869 semantic, 10,675 syntactic). A question counts as right "
         "only if the expected word is the top answer (exact match). Like the paper, questions are limited to the "
         "30,000 most common words; 'attempted' is how many questions fit that limit.", "",
         "| Run | Corpus words | Semantic | Syntactic | Total | Attempted | Training time |",
         "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for k, r in runs.items():
        ev = r["analogy_top30k"]
        L.append(f"| {ARCH[r['arch']]} on {r['name']}{' (website)' if k == shipped else ''} | {r['corpus_words']:,} | "
                 f"{pct(ev['semantic']['accuracy'])} | {pct(ev['syntactic']['accuracy'])} | "
                 f"{pct(ev['total']['accuracy'])} | {ev['total']['attempted']:,} | "
                 f"{r['timing_seconds']['train']:.0f} s |")
    L += ["", "Per section (website model):", "", "| Section | Correct | Attempted | Accuracy |", "| --- | ---: | ---: | ---: |"]
    for s, v in runs[shipped]["analogy_top30k"]["sections"].items():
        L.append(f"| {s} | {v['correct']:,} | {v['attempted']:,} | {pct(v['accuracy'])} |")
    r0 = runs[shipped]
    s = r0["settings"]
    L += ["", "## Settings and hardware", "",
          f"- Library: gensim {r0['hardware']['gensim']} (LGPL-2.1), Python {r0['hardware']['python']}",
          f"- Hardware: {r0['hardware']['cpu']}, {r0['hardware']['cores']} cores, CPU only (no GPU), "
          f"{r0['hardware']['os']}",
          f"- Every run: {s['vector_size']} dimensions, window {s['window']}, min_count {s['min_count']}, negative "
          f"sampling with {s['negative_samples']} noise words (no hierarchical softmax), sub-sampling {s['subsample']}, "
          f"{s['epochs']} epochs, learning rate {s['alpha']} -> {s['min_alpha']}, seed {s['seed']}, {s['workers']} threads",
          "", "## Corpora", ""]
    for k, c in corpora.items():
        L.append(f"- **{c['name']}**: {c['words']:,} words. {c['what']} Licence: {c['licence']}. Source: {c['source']}."
                 + (f" Books: {c['books']}." if c.get("books") else ""))
    L += ["", f"## Showcase (website model `{shipped}`)", "",
          "`a - b + c`: top answer (cosine similarity), rank of the expected word in the top 5.", "",
          "| Query | Expected | Top answer | Result | Top 5 |", "| --- | --- | --- | --- | --- |"]
    for r in sc["analogies"]:
        if "top5" not in r:
            L.append(f"| {r['query']} | {r['expected']} | - | {r['status']} | |")
            continue
        top = r["top5"][0]
        res = {"hit": "correct", "top5": f"expected is #{r['rank_of_expected']}", "miss": "miss"}[r["status"]]
        L.append(f"| {r['query']} | {r['expected']} | {top[0]} ({top[1]:.3f}) | {res} | "
                 + ", ".join(f"{w} {v:.2f}" for w, v in r["top5"]) + " |")
    L += ["", "### Nearest neighbours", ""]
    for w, nn in sc["neighbours"].items():
        L.append(f"- **{w}**: " + ", ".join(f"{x} ({v:.2f})" for x, v in nn))
    L += ["", "### Similarities", ""] + [f"- {k.replace('~', ' / ')}: {v:.3f}" for k, v in sc["similarities"].items()]
    L += ["", "### Odd one out", ""] + [f"- {k}: **{v}**" for k, v in sc["odd_one_out"].items()]
    L += ["", "## Files", "", "- `results/results.json`: everything above, machine-readable",
          "- `results/runs/<corpus>-<arch>.json`: one file per training run (settings, timings, per-section scores)",
          "- `results/showcase-<run>.json`: showcase results per model",
          "- `results/clusters.json`: 2D and 3D PCA projections of word groups for the video's 3D word space",
          "- `site/data/`: the vectors shipped to the browser", ""]
    (RES / "RESULTS.md").write_text("\n".join(L))
    print("wrote", RES / "RESULTS.md")


if __name__ == "__main__":
    main()
