# Word Vector Playground by HERE AND NOW AI

**Do math with words, live in your browser: king − man + woman ≈ queen.** Type three words and see what the model
answers, find the nearest words to any word, and explore a map of meaning. The word vectors come from our own
word2vec model, trained by us on freely licensed text and measured honestly with the 2013 paper's analogy test.
Explained simply. Nothing to install, no account, no tracking.

**Try it live: https://hereandnowai.github.io/word-vector-playground/**

[![Deploy](https://github.com/hereandnowai/word-vector-playground/actions/workflows/pages.yml/badge.svg)](https://github.com/hereandnowai/word-vector-playground/actions/workflows/pages.yml)
[![MIT license](https://img.shields.io/badge/code-MIT-brightgreen.svg)](LICENSE)
[![Vectors: CC BY-SA 3.0](https://img.shields.io/badge/vectors-CC%20BY--SA%203.0-blue.svg)](CREDITS.md)
[![Paper: word2vec](https://img.shields.io/badge/arXiv-1301.3781-red)](https://arxiv.org/abs/1301.3781)

![Word Vector Playground: word arithmetic, nearest words and the map of meaning](docs/screenshots/overview.png)

## Features

- **Explore the space in 3D (top of the page).** Ten thousand words (plus a few from the examples) as a cloud you can
  turn, zoom and fly through, inspired by the [TensorFlow Embedding Projector](https://projector.tensorflow.org/).
  Search a word or click a dot: the camera flies there and its closest words light up with lines, similarity bars and
  a choice of similarity, cosine distance or straight-line distance. Isolate those words, follow your path from word
  to word, switch between 3D and 2D and between **t-SNE**, **UMAP**, **PCA** (pick the components; the share of the
  spread each keeps is shown; worked out again when you isolate words) and **your own axes** (x = man → woman,
  y = small → big; several words on a side are averaged). Color by group or by how common a word is, spherize,
  auto-rotate, labels, full screen. It follows the Skip-gram/CBOW switch.
- **Play with it.** Four games built live from the loaded model, so no answer is scripted: *Word math*
  (king − man + woman ≈ ?), *Closest word*, *Odd one out*, and *Hot or cold* (hunt a secret word by meaning). Points,
  streaks, five levels, ten badges and a one-minute guided tour. Progress stays in your browser.
- **Word arithmetic.** A − B + C, with the ten closest words and their similarity bars. Ready-made examples
  (king − man + woman, paris − france + germany, bigger − big + small…), including some honest misses.
- **Two models, one click.** Switch between Skip-gram and CBOW, the two architectures from the paper, and see which
  analogies each gets right.
- **Nearest words.** The ten words whose vectors point most nearly the same way as yours (cosine similarity).
- **Map of meaning.** Groups of words (king, queen, man, woman; royalty and family, countries and capitals, verbs by tense, animals and
  numbers) squashed from 300 numbers to 2 with PCA. Add your own words, remove words, and switch on arrows
  between pairs (man → woman, king → queen) to see the shared "direction" of meaning.
- **How it works.** CBOW and Skip-gram explained simply, with diagrams, and a link to the 2013 paper.
- **Honest notes.** Our analogy scores, what word vectors get wrong (one vector per word, bias learned from text).
- **Shareable links.** `?a=king&b=man&c=woman` or `?w=cat` opens the page with your words.
- **Light and dark.** The 3D space is always black; the rest is light by default, dark is one click away and remembered.
- **Phones, keyboards and screen readers.** Responsive layout, labeled controls, visible focus, reduced motion.
- **Private and fast.** Plain HTML, CSS and JavaScript, no third-party fonts, no analytics. The only library is
  three.js (for the 3D view), and the icons are Tabler Icons; both are served from this site. The 3D cloud appears
  first (about 1 MB); the word vectors (6.3 MB, another 6.1 MB only if you switch model) follow, and other 3D views
  are fetched when you pick them. All the math happens on your device.

![Word arithmetic: king − man + woman ≈ queen](docs/screenshots/arithmetic.png)

![Explore the space in 3D: "music" selected, its closest words lit up](docs/screenshots/projector.png)

![Word math: king − man + woman, with the two steps drawn as arrows](docs/screenshots/word-math-game.png)

## Our model

We trained word2vec ourselves on a laptop CPU (Apple M4 Max, 16 cores, no GPU) with the free gensim library, then ran
the 2013 paper's analogy test. The website ships both Wikipedia models; you can switch between them.

| Model | Text | Meaning (semantic) | Grammar (syntactic) | All | Training time |
| --- | --- | ---: | ---: | ---: | ---: |
| **Skip-gram** (website, default) | Wikipedia, 124 million words | 73.6% | 65.0% | 68.2% | 15.5 min |
| **CBOW** (website) | Wikipedia, 124 million words | 63.2% | 66.8% | 65.5% | 3.8 min |
| Skip-gram | Project Gutenberg books, 93 million words | 40.6% | 64.0% | 59.7% | 9.6 min |
| CBOW | Project Gutenberg books, 93 million words | 31.0% | 67.0% | 60.5% | 2.1 min |
| Skip-gram | text8 (Wikipedia), 17 million words | 34.1% | 38.9% | 37.3% | 2.4 min |
| CBOW | text8 (Wikipedia), 17 million words | 31.4% | 42.8% | 39.0% | 0.9 min |

Settings for every run: 300 dimensions, window 5, words seen at least 5 times, negative sampling with 10 noise words,
sub-sampling 1e-4, 5 passes over the text. An answer counts only if the expected word is the top pick (exact match).
Like the paper, only questions whose words are all among the 30,000 most common words are asked (13,144 of 19,544
for the Wikipedia models). Over all 19,544 questions, counting unknown words as wrong, Skip-gram scores 53.6% and CBOW
57.6%. These numbers are not directly comparable with the paper's: different text, different settings.

We tried public-domain books first (1,415 Project Gutenberg books). They teach grammar well, but old books know little
about today's capitals and currencies ("london − england + japan" gives "calcutta"), so the website uses Wikipedia text.

Full numbers, settings, timings and showcase results: [`results/RESULTS.md`](results/RESULTS.md) and
[`results/results.json`](results/results.json).

## Run it on your computer

The website is static. Any web server works:

```bash
git clone https://github.com/hereandnowai/word-vector-playground.git
cd word-vector-playground
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Then open http://localhost:8000.

### Train the model yourself

You need Python 3.10 or newer and about 3 GB of free disk space. Everything is free and runs on a normal CPU.

```bash
python3 -m venv .venv
.venv/bin/pip install -r training/requirements.txt
cd training
mkdir -p data && cd data
curl -LO http://mattmahoney.net/dc/enwik9.zip && unzip enwik9.zip   # 1 GB of English Wikipedia (2006)
perl ../wikifil.pl enwik9 > fil9                                     # keep plain words only
cd ..
../.venv/bin/python to_lines.py data/fil9 data/fil9.lines
../.venv/bin/python train.py --corpus data/fil9.lines --name wiki   # trains CBOW and Skip-gram, runs the test
../.venv/bin/python showcase.py models/wiki-skipgram.kv --restrict 20000 --clusters --export 20000
../.venv/bin/python showcase.py models/wiki-cbow.kv --restrict 20000 --clusters --clusters-out clusters-cbow.json --export 20000
../.venv/bin/python build_meta.py wiki-skipgram wiki-cbow
../.venv/bin/python report.py wiki-skipgram
```

`get_gutenberg.py` and `prepare_gutenberg.py` build the public-domain comparison corpus from a Project Gutenberg
mirror (politely: at most three requests at a time, with pauses).

## How it works

- **Training:** [gensim](https://radimrehurek.com/gensim/)'s word2vec (negative sampling), the method of Mikolov et
  al., 2013. `training/train.py` trains both architectures from the paper, CBOW and Skip-gram, and runs the paper's
  analogy test (`questions-words.txt`: 8,869 semantic and 10,675 syntactic questions, top-1 exact match, among the
  30,000 most common words).
- **Export:** `training/showcase.py` keeps the 20,000 most common words, makes every vector unit length and stores
  it as 8-bit integers with one scale per word (`site/data/<model>/vectors.bin`, `scales.bin`, shared `vocab.json`).
  The int8 vectors keep a cosine similarity of at least 0.9998 with the originals.
- **In the browser:** `site/app.js` turns the integers back into vectors, then compares your query with every word
  (cosine similarity) in a few milliseconds. The map runs PCA on the words you chose.
- **The 3D view:** `training/build_projector.py` reads the same int8 vectors the site ships and precomputes, for each
  model, PCA (top 10 components, plain and spherized), t-SNE in 2D and 3D (scikit-learn, cosine distance, perplexity
  30), UMAP in 2D and 3D (`training/umap_layout.mjs`, umap-js, cosine distance, 15 neighbors) and 12 k-means groups.
  They are stored as 16-bit integers, one small file per layout, in `site/data/<model>/projector/` (0.6 MB per model)
  with `projector.json`. `site/projector.js` draws them with three.js and computes the rest live: your own axes, the PCA
  of isolated words, and every cosine similarity. `site/quest.js` holds the games, the points and the tour. To rebuild the layouts (about 3 minutes on a laptop):

  ```bash
  cd training
  ../.venv/bin/pip install -r requirements-projector.txt   # NumPy + scikit-learn
  npm install                                             # umap-js (pinned in package.json)
  ../.venv/bin/python build_projector.py
  ```

## Credits

- **Text:** English Wikipedia (dump of 3 March 2006, as "enwik9" by Matt Mahoney), CC BY-SA 3.0. Comparison runs on
  Project Gutenberg public-domain books. Details in [CREDITS.md](CREDITS.md).
- **Paper:** Tomas Mikolov, Kai Chen, Greg Corrado, Jeffrey Dean. *Efficient Estimation of Word Representations in
  Vector Space*, 2013. https://arxiv.org/abs/1301.3781
- **Analogy test:** `questions-words.txt` from the original word2vec release (Apache-2.0), via gensim.
- **Software:** gensim (LGPL-2.1) and NumPy (BSD-3-Clause) for training; scikit-learn (BSD-3-Clause) for PCA, t-SNE
  and k-means, and umap-js (Apache-2.0 in its LICENSE file, MIT in its package.json) for UMAP, both only to precompute
  the 3D layouts. The website uses [three.js](https://threejs.org/) r170 (MIT), vendored unchanged in
  `site/vendor/three-0.170.0/` with its license (one import path in `OrbitControls.js` points at the local file), and
  [Tabler Icons](https://tabler.io/icons) 3.19.0 (MIT) in `site/vendor/tabler-icons-3.19.0/`.

## About HERE AND NOW AI

HERE AND NOW AI teaches artificial intelligence, generative AI and agentic AI, explained simply for everyone.
*AI is Good.*

- Website: https://hereandnowai.com
- Email: info@hereandnowai.com
- YouTube: https://www.youtube.com/@hereandnow_ai
- GitHub: https://github.com/hereandnowai

See how a transformer uses word vectors in our
[Transformer Playground](https://hereandnowai.github.io/transformer-playground/).

Questions or ideas? [Open an issue](https://github.com/hereandnowai/word-vector-playground/issues) or email us.

## License

The code is MIT, see [LICENSE](LICENSE). The word vectors in `site/data/` are derived from Wikipedia text and shared
under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The HERE AND NOW AI name and logo are not
covered by these licenses.
