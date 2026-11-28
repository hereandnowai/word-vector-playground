"""Download a sample of public-domain English books from a Project Gutenberg mirror, politely.

Usage: python get_gutenberg.py data/gutenberg/GUTINDEX.ALL data/gutenberg/books 1500
Reads the official GUTINDEX.ALL list, keeps English text books, takes a reproducible random
sample, and fetches each plain-text file one at a time with a pause between requests.
"""
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

MIRROR = "https://mirrors.xmission.com/gutenberg"
index_path, out_dir, limit = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
out_dir.mkdir(parents=True, exist_ok=True)

entry = re.compile(r"^(\S.*?)\s{2,}(\d{1,6})C?\s*$")
books, current = [], None
for line in index_path.read_text(encoding="utf-8", errors="replace").splitlines():
    m = entry.match(line)
    if m:
        if current:
            books.append(current)
        current = {"id": int(m.group(2)), "title": m.group(1), "lang": "English", "skip": False}
    elif current and line.startswith(" "):
        if "[Language:" in line and "English" not in line:
            current["lang"] = "other"
        if re.search(r"Audio|\[Subtitle: .*Illustrated|Music", line):
            current["skip"] = True
if current:
    books.append(current)

pool = [b for b in books if b["lang"] == "English" and not b["skip"] and b["id"] > 10
        and not re.search(r"audio|music|index|catalog|dictionary of|sheet|chess", b["title"], re.I)]
random.Random(1301).shuffle(pool)
print(f"{len(books)} entries, {len(pool)} English candidates", flush=True)


def path_for(book_id: int) -> str:
    s = str(book_id)
    return "/".join(s[:-1]) + f"/{s}" if len(s) > 1 else f"0/{s}"


def fetch(b):
    dest = out_dir / f"{b['id']}.txt"
    if dest.exists() and dest.stat().st_size > 20000:
        return True
    for name in (f"{b['id']}-0.txt", f"{b['id']}.txt"):
        url = f"{MIRROR}/{path_for(b['id'])}/{name}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "word-vector-playground (educational, polite)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            time.sleep(0.3)
            if len(data) > 20000:
                dest.write_bytes(data)
                return True
            return False
        except Exception:
            time.sleep(0.3)
            continue
    return False


# At most 3 requests at a time, each followed by a short pause: gentle on the volunteer mirror.
from concurrent.futures import ThreadPoolExecutor

got = 0
with ThreadPoolExecutor(max_workers=3) as pool_ex:
    for start in range(0, len(pool), 30):
        if got >= limit:
            break
        for ok in pool_ex.map(fetch, pool[start:start + 30]):
            got += bool(ok)
        print(got, flush=True)
print("done", got)
