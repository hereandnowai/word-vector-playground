# Word Vector Playground: our word2vec results

All numbers below come from our own training runs, logged in `results/runs/*.json` and `results/results.json`. Nothing here is copied from the 2013 paper.

**Models on the website:** `wiki-cbow`, `wiki-skipgram` (default `wiki-skipgram`), each with the 20,000 most common words, 300 dimensions, stored as int8 (cosine with the original vectors >= 0.99988).

## Analogy test (the paper's test set)

19,544 questions from `questions-words.txt` (8,869 semantic, 10,675 syntactic). A question counts as right only if the expected word is the top answer (exact match). Like the paper, questions are limited to the 30,000 most common words; 'attempted' is how many questions fit that limit.

| Run | Corpus words | Semantic | Syntactic | Total | Attempted | Training time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Skip-gram on Wikipedia (fil9) (website, default) | 124,301,826 | 73.6% | 65.0% | 68.2% | 13,144 | 930 s |
| CBOW on Wikipedia (fil9) (website) | 124,301,826 | 63.2% | 66.8% | 65.5% | 13,144 | 226 s |
| Skip-gram on Gutenberg books | 92,756,102 | 40.6% | 64.0% | 59.7% | 9,419 | 578 s |
| CBOW on Gutenberg books | 92,756,102 | 31.0% | 67.0% | 60.5% | 9,419 | 126 s |
| Skip-gram on Wikipedia (text8) | 17,005,207 | 34.1% | 38.9% | 37.3% | 12,227 | 144 s |
| CBOW on Wikipedia (text8) | 17,005,207 | 31.4% | 42.8% | 39.0% | 12,227 | 56 s |

Without the 30,000-word limit (all 19,544 questions; a question with a word the model never saw counts as wrong):

| Run | Semantic | Syntactic | Total |
| --- | ---: | ---: | ---: |
| Skip-gram on Wikipedia (fil9) | 55.5% | 52.0% | 53.6% |
| CBOW on Wikipedia (fil9) | 58.3% | 57.0% | 57.6% |
| Skip-gram on Gutenberg books | 9.0% | 49.1% | 30.9% |
| CBOW on Gutenberg books | 7.5% | 52.8% | 32.2% |
| Skip-gram on Wikipedia (text8) | 19.8% | 27.5% | 24.0% |
| CBOW on Wikipedia (text8) | 19.7% | 33.7% | 27.3% |

Per section (website model):

| Section | Correct | Attempted | Accuracy |
| --- | ---: | ---: | ---: |
| capital-common-countries | 481 | 506 | 95.1% |
| capital-world | 1,372 | 1,636 | 83.9% |
| currency | 37 | 178 | 20.8% |
| city-in-state | 1,372 | 2,133 | 64.3% |
| family | 297 | 380 | 78.2% |
| gram1-adjective-to-adverb | 195 | 812 | 24.0% |
| gram2-opposite | 162 | 342 | 47.4% |
| gram3-comparative | 969 | 1,260 | 76.9% |
| gram4-superlative | 308 | 506 | 60.9% |
| gram5-present-participle | 519 | 930 | 55.8% |
| gram6-nationality-adjective | 1,312 | 1,371 | 95.7% |
| gram7-past-tense | 673 | 1,332 | 50.5% |
| gram8-plural | 868 | 1,056 | 82.2% |
| gram9-plural-verbs | 394 | 702 | 56.1% |

## Settings and hardware

- Library: gensim 4.4.0 (LGPL-2.1), Python 3.12.12
- Hardware: Apple M4 Max, 16 cores, CPU only (no GPU), macOS-26.7.3-arm64-arm-64bit
- Every run: 300 dimensions, window 5, min_count 5, negative sampling with 10 noise words (no hierarchical softmax), sub-sampling 0.0001, 5 epochs, learning rate 0.025 -> 0.0001, seed 1301, 16 threads

## Corpora

- **text8**: 17,005,207 words. The first 100,000,000 bytes of fil9 (cleaned English Wikipedia, dump of 3 March 2006). Licence: CC BY-SA 3.0 (Wikipedia text). Source: http://mattmahoney.net/dc/text8.zip.
- **fil9 (from enwik9)**: 124,301,826 words. The first 10^9 bytes of the English Wikipedia XML dump of 3 March 2006, reduced to lowercase words a-z, digits spelled out. Licence: CC BY-SA 3.0 (Wikipedia text). Source: http://mattmahoney.net/dc/enwik9.zip, cleaned with training/wikifil.pl.
- **Project Gutenberg sample**: 92,756,102 words. Public-domain English books, body text only, same cleaning as fil9. Licence: Public domain (US); Project Gutenberg licence header and footer removed, no trademark use. Source: https://mirrors.xmission.com/gutenberg/ (official mirror), random sample of English books from GUTINDEX.ALL, seed 1301, training/get_gutenberg.py. Books: 1415.

## Showcase (website default model `wiki-skipgram`)

`a - b + c`: top answer (cosine similarity) among the 20000 most common words (what the website shows), the three question words excluded; rank of the expected word in the top 5.

| Query | Expected | Top answer | Result | Top 5 |
| --- | --- | --- | --- | --- |
| king - man + woman | queen | queen (0.594) | correct | queen 0.59, daughter 0.51, consort 0.50, throne 0.48, kings 0.47 |
| queen - woman + man | king | king (0.508) | correct | king 0.51, consort 0.41, elizabeth 0.41, jubilee 0.40, iii 0.40 |
| prince - boy + girl | princess | princess (0.604) | correct | princess 0.60, hrh 0.52, highness 0.50, princes 0.49, dowager 0.49 |
| uncle - man + woman | aunt | grandmother (0.613) | expected is #2 | grandmother 0.61, aunt 0.59, daughter 0.59, mother 0.57, maternal 0.56 |
| brother - man + woman | sister | daughter (0.656) | expected is #2 | daughter 0.66, sister 0.62, mother 0.61, son 0.56, wife 0.56 |
| husband - man + woman | wife | daughter (0.568) | expected is #2 | daughter 0.57, wife 0.54, married 0.54, mother 0.51, remarried 0.47 |
| paris - france + italy | rome | bologna (0.567) | expected is #2 | bologna 0.57, rome 0.54, turin 0.50, naples 0.48, padua 0.47 |
| paris - france + germany | berlin | munich (0.625) | expected is #2 | munich 0.63, berlin 0.62, leipzig 0.60, bonn 0.57, stuttgart 0.52 |
| london - england + japan | tokyo | tokyo (0.619) | correct | tokyo 0.62, nippon 0.50, osaka 0.48, nagoya 0.44, seoul 0.44 |
| madrid - spain + russia | moscow | moscow (0.645) | correct | moscow 0.64, kiev 0.55, petersburg 0.55, leningrad 0.52, russian 0.52 |
| athens - greece + egypt | cairo | damascus (0.559) | expected is #2 | damascus 0.56, cairo 0.54, egyptian 0.52, pharaoh 0.52, alexandria 0.50 |
| walking - walk + swim | swimming | swimming (0.530) | correct | swimming 0.53, diving 0.45, jumping 0.43, divers 0.41, outdoor 0.39 |
| went - go + see | saw | also (0.511) | miss | also 0.51, external 0.49, of 0.49, links 0.49, seven 0.48 |
| bigger - big + small | smaller | smaller (0.651) | correct | smaller 0.65, larger 0.63, large 0.52, tiny 0.51, wider 0.42 |
| biggest - big + cold | coldest | strongest (0.378) | miss | strongest 0.38, worst 0.36, greatest 0.35, climatic 0.35, soviet 0.34 |
| cars - car + child | children | parents (0.544) | expected is #2 | parents 0.54, children 0.53, mothers 0.49, childhood 0.48, mother 0.45 |
| mice - mouse + dog | dogs | dogs (0.661) | correct | dogs 0.66, breed 0.51, hound 0.50, breeds 0.49, rats 0.49 |
| quickly - quick + slow | slowly | slowly (0.661) | correct | slowly 0.66, rapidly 0.65, gradually 0.55, soon 0.51, slowed 0.50 |
| better - good + bad | worse | worse (0.545) | correct | worse 0.54, bigger 0.38, worst 0.36, faster 0.35, else 0.35 |
| french - france + germany | german | german (0.728) | correct | german 0.73, helmut 0.52, gottfried 0.50, wilhelm 0.50, dutch 0.49 |
| japanese - japan + china | chinese | chinese (0.678) | correct | chinese 0.68, qing 0.57, fujian 0.54, guangdong 0.53, prc 0.52 |
| physicist - einstein + picasso | painter | painter (0.560) | correct | painter 0.56, pablo 0.49, chemist 0.48, artist 0.47, sculptor 0.44 |
| dollar - usa + japan | yen | yen (0.529) | correct | yen 0.53, dollars 0.47, peso 0.45, currency 0.44, meiji 0.42 |
| ottawa - canada + india | delhi | delhi (0.599) | correct | delhi 0.60, mumbai 0.55, hyderabad 0.54, calcutta 0.53, chennai 0.53 |
| trees - tree + mouse | mice | mice (0.627) | correct | mice 0.63, mickey 0.52, rabbits 0.46, dogs 0.43, rats 0.41 |

Same queries on `wiki-cbow`:

| Query | Expected | Top answer | Result |
| --- | --- | --- | --- |
| king - man + woman | queen | queen (0.609) | correct |
| queen - woman + man | king | king (0.530) | correct |
| prince - boy + girl | princess | princess (0.594) | correct |
| uncle - man + woman | aunt | aunt (0.651) | correct |
| brother - man + woman | sister | sister (0.691) | correct |
| husband - man + woman | wife | unmarried (0.465) | expected is #5 |
| paris - france + italy | rome | bologna (0.663) | miss |
| paris - france + germany | berlin | berlin (0.714) | correct |
| london - england + japan | tokyo | tokyo (0.627) | correct |
| madrid - spain + russia | moscow | moscow (0.644) | correct |
| athens - greece + egypt | cairo | cairo (0.581) | correct |
| walking - walk + swim | swimming | swimming (0.588) | correct |
| went - go + see | saw | links (0.372) | expected is #3 |
| bigger - big + small | smaller | larger (0.716) | expected is #2 |
| biggest - big + cold | coldest | largest (0.354) | miss |
| cars - car + child | children | infants (0.533) | expected is #2 |
| mice - mouse + dog | dogs | dogs (0.670) | correct |
| quickly - quick + slow | slowly | slowly (0.680) | correct |
| better - good + bad | worse | worse (0.501) | correct |
| french - france + germany | german | german (0.805) | correct |
| japanese - japan + china | chinese | chinese (0.740) | correct |
| physicist - einstein + picasso | painter | painter (0.625) | correct |
| dollar - usa + japan | yen | yen (0.589) | correct |
| ottawa - canada + india | delhi | madras (0.566) | expected is #2 |
| trees - tree + mouse | mice | mice (0.511) | correct |

Same queries on `gutenberg-cbow`:

| Query | Expected | Top answer | Result |
| --- | --- | --- | --- |
| king - man + woman | queen | queen (0.719) | correct |
| queen - woman + man | king | king (0.650) | correct |
| prince - boy + girl | princess | princess (0.693) | correct |
| uncle - man + woman | aunt | grandmother (0.624) | expected is #3 |
| brother - man + woman | sister | sister (0.832) | correct |
| husband - man + woman | wife | wife (0.670) | correct |
| paris - france + italy | rome | venice (0.587) | miss |
| paris - france + germany | berlin | berlin (0.674) | correct |
| london - england + japan | tokyo | calcutta (0.478) | miss |
| madrid - spain + russia | moscow | berlin (0.645) | miss |
| athens - greece + egypt | cairo | thebes (0.557) | miss |
| walking - walk + swim | swimming | swimming (0.758) | correct |
| went - go + see | saw | saw (0.676) | correct |
| bigger - big + small | smaller | larger (0.704) | expected is #2 |
| biggest - big + cold | coldest | chill (0.470) | miss |
| cars - car + child | children | children (0.623) | correct |
| mice - mouse + dog | dogs | dogs (0.715) | correct |
| quickly - quick + slow | slowly | slowly (0.663) | correct |
| better - good + bad | worse | worse (0.687) | correct |
| french - france + germany | german | german (0.764) | correct |
| japanese - japan + china | chinese | chinese (0.564) | correct |
| dollar - usa + japan | yen | dollars (0.509) | miss |
| ottawa - canada + india | delhi | ceylon (0.513) | miss |
| trees - tree + mouse | mice | mice (0.637) | correct |

Same queries on `gutenberg-skipgram`:

| Query | Expected | Top answer | Result |
| --- | --- | --- | --- |
| king - man + woman | queen | queen (0.661) | correct |
| queen - woman + man | king | king (0.652) | correct |
| prince - boy + girl | princess | princess (0.556) | correct |
| uncle - man + woman | aunt | aunt (0.633) | correct |
| brother - man + woman | sister | sister (0.698) | correct |
| husband - man + woman | wife | wife (0.645) | correct |
| paris - france + italy | rome | venice (0.558) | expected is #3 |
| paris - france + germany | berlin | berlin (0.597) | correct |
| london - england + japan | tokyo | china (0.480) | miss |
| madrid - spain + russia | moscow | berlin (0.477) | expected is #5 |
| athens - greece + egypt | cairo | thebes (0.498) | expected is #3 |
| walking - walk + swim | swimming | swimming (0.633) | correct |
| went - go + see | saw | saw (0.658) | correct |
| bigger - big + small | smaller | larger (0.638) | expected is #2 |
| biggest - big + cold | coldest | chill (0.483) | miss |
| cars - car + child | children | mother (0.580) | expected is #2 |
| mice - mouse + dog | dogs | dogs (0.622) | correct |
| quickly - quick + slow | slowly | slowly (0.659) | correct |
| better - good + bad | worse | worse (0.672) | correct |
| french - france + germany | german | german (0.710) | correct |
| japanese - japan + china | chinese | chinese (0.633) | correct |
| dollar - usa + japan | yen | dollars (0.467) | miss |
| ottawa - canada + india | delhi | bengal (0.420) | miss |
| trees - tree + mouse | mice | mice (0.544) | correct |

### Nearest neighbours (`wiki-skipgram`)

- **cat**: cats (0.61), dog (0.53), pet (0.47), rabbit (0.47), rat (0.45), dogs (0.44), mouse (0.43), pets (0.42), pig (0.40), mice (0.40)
- **dog**: dogs (0.72), hound (0.64), breed (0.59), puppy (0.56), breeds (0.55), terrier (0.55), cat (0.53), shepherd (0.53), pig (0.49), goat (0.47)
- **king**: queen (0.66), kings (0.65), throne (0.59), iii (0.55), consort (0.55), reign (0.55), ruler (0.54), emperor (0.54), reigned (0.54), crowned (0.54)
- **computer**: computers (0.75), hardware (0.67), computing (0.66), software (0.66), mainframe (0.61), peripherals (0.60), console (0.60), macintosh (0.57), workstation (0.57), video (0.57)
- **happy**: glad (0.55), unhappy (0.54), lucky (0.51), loves (0.49), dear (0.49), love (0.49), quiet (0.48), sorry (0.47), pleased (0.47), miserable (0.46)
- **music**: musical (0.70), musicians (0.60), performers (0.59), dance (0.58), jazz (0.58), genres (0.57), composers (0.57), recordings (0.56), songs (0.56), melody (0.56)
- **paris**: france (0.59), strasbourg (0.58), versailles (0.58), parisian (0.57), rouen (0.55), sorbonne (0.54), lausanne (0.53), bordeaux (0.53), marseille (0.52), montparnasse (0.51)
- **doctor**: doctors (0.56), dr (0.52), daleks (0.50), surgeon (0.49), physician (0.49), medical (0.47), patient (0.46), psychiatrist (0.46), nurse (0.44), doctorate (0.44)
- **river**: rivers (0.73), tributaries (0.72), tributary (0.72), confluence (0.69), estuary (0.65), watershed (0.65), waterway (0.61), navigable (0.60), basin (0.58), gorge (0.58)
- **bank**: banks (0.66), banking (0.57), monetary (0.48), imf (0.47), savings (0.46), fund (0.45), banknotes (0.43), mortgage (0.43), banker (0.43), securities (0.42)
- **apple**: macintosh (0.68), itunes (0.56), ipod (0.54), acorn (0.53), desktop (0.51), intel (0.50), amiga (0.50), os (0.49), apples (0.47), microsoft (0.47)
- **python**: monty (0.80), cleese (0.55), perl (0.48), parrot (0.48), grail (0.47), runtime (0.46), idle (0.46), gilliam (0.46), sketch (0.45), sketches (0.45)

### Similarities (`wiki-skipgram`)

- cat / dog: 0.534
- cat / kitten: 0.476
- cat / carburettor: 0.198
- cat / car: 0.303
- king / queen: 0.660
- man / woman: 0.570
- paris / france: 0.590
- happy / sad: 0.418
- good / bad: 0.566
- hot / cold: 0.522

### Odd one out (`wiki-skipgram`)

- breakfast lunch dinner car: **car**
- cat dog horse piano: **piano**
- paris london berlin banana: **banana**
- red green blue seven: **seven**

## Files

- `results/results.json`: everything above, machine-readable
- `results/runs/<corpus>-<arch>.json`: one file per training run (settings, timings, per-section scores)
- `results/showcase-<run>.json`: showcase results per model
- `results/clusters.json` (Skip-gram) and `results/clusters-cbow.json`: 2D and 3D PCA projections of word groups for the video's 3D word space
- `site/data/`: the vectors shipped to the browser
