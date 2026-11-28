"""Rewrite a space-separated corpus as lines of 1,000 words (gensim's fast corpus_file reader needs short lines).

Usage: python to_lines.py data/text8 data/text8.lines
"""
import sys

src, dest, n = sys.argv[1], sys.argv[2], 1000
total, carry_words, carry_text = 0, [], ""
with open(src, encoding="utf-8", errors="ignore") as f, open(dest, "w", encoding="utf-8") as out:
    while True:
        block = f.read(1 << 24)
        text = carry_text + block
        if block:
            cut = max(text.rfind(" "), text.rfind("\n")) + 1  # the last word may continue in the next block
            text, carry_text = text[:cut], text[cut:]
        words = carry_words + text.split()
        full = len(words) // n * n
        for i in range(0, full, n):
            out.write(" ".join(words[i:i + n]) + "\n")
        total += full
        carry_words = words[full:]
        if not block:
            break
    if carry_words:
        out.write(" ".join(carry_words) + "\n")
        total += len(carry_words)
print(f"words={total}")
