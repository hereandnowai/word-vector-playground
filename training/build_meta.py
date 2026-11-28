"""Write site/data/meta.json (facts, scores, presets, map groups) from our logged runs.

Usage: python build_meta.py <shipped run name, e.g. wiki-skipgram> <run> [<run> ...]
The first run is the model shipped on the page; the others appear in the score table for comparison.
"""
import json
import sys
from pathlib import Path

from showcase import CLUSTERS, PAIRS

ROOT = Path(__file__).resolve().parent.parent
RUNS = ROOT / "results" / "runs"
CORPUS_LABEL = {
    "wiki": ("Wikipedia (fil9: the first 10^9 bytes of the English Wikipedia dump of March 2006, cleaned)",
             "Wikipedia", "Wikipedia text, CC BY-SA"),
    "text8": ("Wikipedia (text8: the first 10^8 bytes of fil9)", "Wikipedia", "Wikipedia text, CC BY-SA"),
    "gutenberg": ("Project Gutenberg public-domain books", "public-domain books", "Project Gutenberg, public domain"),
    "wiki-gutenberg": ("Wikipedia (fil9) + Project Gutenberg books", "Wikipedia and public-domain books",
                       "Wikipedia (CC BY-SA) + Project Gutenberg (public domain)"),
}


def words_label(n):
    return f"{n / 1e6:.0f} million" if n < 1e9 else f"{n / 1e9:.1f} billion"


def time_label(s):
    return f"{s / 60:.0f} minutes" if s >= 90 else f"{s:.0f} seconds"


def main():
    shipped, others = sys.argv[1], sys.argv[2:]
    runs = [json.loads((RUNS / f"{n}.json").read_text()) for n in [shipped] + others]
    sc = json.loads((ROOT / "results" / f"showcase-{shipped}.json").read_text())
    exports = {p.stem[7:]: json.loads(p.read_text()) for p in (ROOT / "results").glob("export-*.json")}
    exp = exports[shipped.rsplit("-", 1)[1]]
    r0 = runs[0]
    corp = CORPUS_LABEL[r0["name"]]
    arch = {"cbow": "CBOW", "skipgram": "Skip-gram"}
    scores = []
    for r in runs:
        ev = r["analogy_top30k"]
        scores.append({"label": f"{arch[r['arch']]}, {CORPUS_LABEL[r['name']][1]} ({words_label(r['corpus_words'])} words)",
                       "semantic": ev["semantic"]["accuracy"], "syntactic": ev["syntactic"]["accuracy"],
                       "total": ev["total"]["accuracy"],
                       "shipped": r["name"] == r0["name"] and r["arch"] in exports})
    s = r0["settings"]
    facts = [
        ["Text", corp[0]],
        ["Size", f"{r0['corpus_words']:,} words; {r0['vocab_size']:,} different words seen at least {s['min_count']} times"],
        ["Models", f"Skip-gram and CBOW, {s['vector_size']} numbers per word, window {s['window']}, "
                   f"{s['negative_samples']} negative samples, {s['epochs']} passes over the text"],
        ["Training", ", ".join(f"{arch[r['arch']]} {time_label(r['timing_seconds']['train'])}" for r in runs
                               if r["name"] == r0["name"]) + f" on a {r0['hardware']['cpu']} laptop CPU "
                     f"({r0['hardware']['cores']} cores, no GPU)"],
        ["On this page", f"the {exp['words']:,} most common words, stored as small whole numbers (int8) to keep "
                         f"the download small; answers come from these words"],
    ]
    # Hand-picked mix for the page (meaning, grammar, culture) plus honest misses; the hit / miss mark
    # comes from each model's own showcase run, so the page can say which model gets which right.
    PICK = ["king - man + woman", "paris - france + germany", "london - england + japan", "uncle - man + woman",
            "walking - walk + swim", "bigger - big + small", "better - good + bad", "french - france + germany",
            "physicist - einstein + picasso", "dollar - usa + japan", "trees - tree + mouse", "went - go + see"]
    by_arch = {a: {r["query"]: r for r in json.loads((ROOT / "results" / f"showcase-{r0['name']}-{a}.json").read_text())["analogies"]}
               for a in exports}
    presets = []
    for q in PICK:
        row = by_arch[r0["arch"]][q]
        presets.append({"a": row["a"], "b": row["b"], "c": row["c"], "expected": row["expected"],
                        "hit": {a: by_arch[a][q]["status"] == "hit" for a in by_arch}})
    groups = {
        "King, queen, man, woman": {"sets": [["royalty and family", ["king", "queen", "man", "woman"]]],
                                    "pairs": [["man", "woman"], ["king", "queen"]]},
        "Royalty and family": {"sets": [["royalty and family", CLUSTERS["royalty"]]], "pairs": PAIRS["gender"]},
        "Countries and capitals": {"sets": [["countries", CLUSTERS["countries"][:8]], ["capitals", CLUSTERS["capitals"][:8]]],
                                   "pairs": PAIRS["capital"]},
        "Verbs by tense": {"sets": [["verbs", CLUSTERS["verbs by tense"]]], "pairs": PAIRS["tense"]},
        "Animals and numbers": {"sets": [["animals", CLUSTERS["animals"]], ["numbers", CLUSTERS["numbers"]]], "pairs": []},
    }
    mb = round((exp["bytes_vectors"] + exp["words"] * 4) / 1e6 + 0.2, 1)
    models = []
    for r in runs:
        if r["arch"] in exports and r["name"] == r0["name"]:
            models.append({"key": r["arch"], "label": arch[r["arch"]], "default": r is r0,
                           "train_time_label": time_label(r["timing_seconds"]["train"]),
                           "files": {"vectors": f"data/{r['arch']}/vectors.bin", "scales": f"data/{r['arch']}/scales.bin"}})
    meta = {
        "models": models,
        "model": {"name": shipped, "arch_label": arch[r0["arch"]], "corpus_short": corp[1],
                  "corpus_words": r0["corpus_words"], "corpus_words_label": words_label(r0["corpus_words"]),
                  "train_time_label": time_label(r0["timing_seconds"]["train"]), "download_mb": mb},
        "scores": scores, "facts": facts, "presets": presets,
        "near_presets": ["cat", "king", "computer", "happy", "paris", "music", "bank"],
        "groups": groups,
        "score_note": "Not directly comparable with the paper: different text and settings, and (like the paper) "
                      "only questions whose words are all among the 30,000 most common words count ("
                      f"{r0['analogy_top30k']['total']['attempted']:,} of 19,544 here). Over all 19,544 questions, "
                      "counting unknown words as wrong: " + ", ".join(
                          f"{arch[r['arch']]} {100 * r['analogy_full_vocab']['total']['correct'] / 19544:.1f}%"
                          for r in runs if r["name"] == r0["name"] and r.get("analogy_full_vocab")) + ".",
        "credit": f"Word vectors trained by HERE AND NOW AI on {corp[2]}. See the credits on GitHub.",
    }
    (ROOT / "site" / "data" / "meta.json").write_text(json.dumps(meta, indent=1))
    print(json.dumps(meta["model"]), [(p["a"], p["hit"]) for p in presets])


if __name__ == "__main__":
    main()
