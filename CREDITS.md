# Credits and licenses

## The text our model learned from

**Wikipedia** (the model on the website). We trained on *fil9*: the first 10^9 bytes of the English Wikipedia
XML dump of 3 March 2006 ("enwik9", published by Matt Mahoney for the Large Text Compression Benchmark,
http://mattmahoney.net/dc/textdata.html), cleaned to lowercase words with digits spelled out
(`training/wikifil.pl`, following his published description).

- Text: Wikipedia contributors, English Wikipedia, https://en.wikipedia.org.
- License: [Creative Commons Attribution-ShareAlike 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
  (Wikipedia text is also available under the GNU Free Documentation License).
- Changes: markup, links, tables and references removed; lowercased; digits spelled out; turned into word vectors.
- The word vectors in `site/data/` were made by HERE AND NOW AI from this text and are shared under the same
  license, **CC BY-SA 3.0**. If you reuse them, credit "HERE AND NOW AI, trained on English Wikipedia" and share
  alike.

**text8** (a smaller comparison run): the first 10^8 bytes of fil9, same source and license (CC BY-SA 3.0),
http://mattmahoney.net/dc/text8.zip.

**Project Gutenberg** (a comparison run on public-domain books): a random sample of English books from the
official mirror https://mirrors.xmission.com/gutenberg/ (list: `GUTINDEX.ALL`). The books are in the public domain
in the United States. We removed the Project Gutenberg header and footer and do not use the Project Gutenberg
trademark for our model. https://www.gutenberg.org

## The test

`questions-words.txt`, the analogy test set from the original word2vec release by Tomas Mikolov et al.
(Apache License 2.0), as shipped with gensim.

## The paper

Tomas Mikolov, Kai Chen, Greg Corrado, Jeffrey Dean. *Efficient Estimation of Word Representations in Vector
Space.* 2013. https://arxiv.org/abs/1301.3781

The quote "You shall know a word by the company it keeps" is from J. R. Firth (1957).

## Software

- [gensim](https://radimrehurek.com/gensim/) by Radim Řehůřek and contributors (LGPL-2.1): training and the analogy
  test.
- [NumPy](https://numpy.org/) (BSD-3-Clause).
- [scikit-learn](https://scikit-learn.org/) (BSD-3-Clause): PCA, t-SNE and k-means for the 3D view, precomputed
  offline (`training/build_projector.py`).
- [umap-js](https://github.com/PAIR-code/umap-js) (Apache-2.0 per its LICENSE file; its package.json says MIT): UMAP
  layouts for the 3D view, precomputed offline (`training/umap_layout.mjs`). Not shipped with the website.
- [three.js](https://threejs.org/) r170 by the three.js authors (MIT): draws the 3D view. Vendored in
  `site/vendor/three-0.170.0/` with its LICENSE; the only change is the import path at the top of `OrbitControls.js`.
- [Tabler Icons](https://tabler.io/icons) 3.19.0 (MIT): the icons of the 3D view, unmodified, gathered into one sprite in
  `site/vendor/tabler-icons-3.19.0/` with its LICENSE.
- The idea of a projector with searchable, inspectable points comes from the
  [TensorFlow Embedding Projector](https://projector.tensorflow.org/); no code or design files were taken from it.
- Apart from three.js and these icons, the website uses no libraries, fonts or trackers: plain HTML, CSS and JavaScript.

## Brand

The HERE AND NOW AI name and logo belong to HERE AND NOW AI and are not covered by the MIT license.
