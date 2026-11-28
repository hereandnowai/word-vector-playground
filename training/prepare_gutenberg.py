"""Clean Project Gutenberg books into one plain-text corpus in the text8 style.

Usage: python prepare_gutenberg.py data/gutenberg/books data/gutenberg.txt
Keeps only the book text between the "*** START OF" and "*** END OF" lines (drops the Project
Gutenberg licence header and footer), lowercases, spells digits as words, keeps a-z only.
Writes one line per book and prints the number of books and words.
"""
import re
import sys
from pathlib import Path

src, dest = Path(sys.argv[1]), Path(sys.argv[2])
DIGITS = {str(i): f" {w} " for i, w in enumerate("zero one two three four five six seven eight nine".split())}
start = re.compile(r"^\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG.*$", re.M | re.I)
end = re.compile(r"^\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG.*$", re.M | re.I)
books = words = 0
with dest.open("w", encoding="utf-8") as out:
    for f in sorted(src.glob("*.txt"), key=lambda p: int(p.stem)):
        raw = f.read_bytes()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = raw.decode("latin-1")
        s, e = start.search(text), end.search(text)
        if not s or not e or e.start() <= s.end():
            continue
        body = text[s.end():e.start()].lower()
        body = re.sub(r"[0-9]", lambda m: DIGITS[m.group(0)], body)
        body = re.sub(r"[^a-z]+", " ", body).strip()
        n = body.count(" ") + 1
        if n < 5000:
            continue
        out.write(body + "\n")
        books += 1
        words += n
print(f"books={books} words={words}")
