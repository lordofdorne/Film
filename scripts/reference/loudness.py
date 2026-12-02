"""Loudness of a reference film: whole, under the voice, and in the gaps.

    loudness.py momentary.txt words.json ebur.txt

Momentary loudness (400 ms) is split by whether whisper heard a word within
100 ms. In a scored interview film the gaps are where the music bed is heard on
its own, so "voice minus gaps" is roughly how far the music sits under speech.
Then a 3-second timeline, so swells and fades can be seen.
"""
import json
import re
import statistics
import sys

mom_path, words_path, ebur_path = sys.argv[1:4]

t, M = [], []
cur = None
for line in open(mom_path):
    m = re.search(r"pts_time:([0-9.]+)", line)
    if m:
        cur = float(m.group(1))
    m = re.search(r"r128.M=(-?[0-9.]+|-inf)", line)
    if m and cur is not None:
        v = m.group(1)
        t.append(cur)
        M.append(-70.0 if "inf" in v else float(v))

words = json.load(open(words_path))["transcription"]
segs = [
    (w["offsets"]["from"] / 1000, w["offsets"]["to"] / 1000)
    for w in words
    if w["text"].strip() and not w["text"].strip().startswith(("[", "("))
]


def speaking(x: float) -> bool:
    return any(a - 0.1 <= x <= b + 0.1 for a, b in segs)


summary = open(ebur_path).read()
for key in ("I:", "LRA:", "Peak:"):
    m = re.findall(rf"{key}\s+(-?[0-9.]+)", summary)
    if m:
        print(f"{key} {m[-1]}")

voice = [m for x, m in zip(t, M) if speaking(x) and m > -60]
gaps = [m for x, m in zip(t, M) if not speaking(x) and m > -60]
if voice and gaps:
    print(f"momentary median: voice {statistics.median(voice):.1f} LUFS, gaps {statistics.median(gaps):.1f} LUFS")

end = int(t[-1]) + 1 if t else 0
for s in range(0, end, 3):
    vals = [m for x, m in zip(t, M) if s <= x < s + 3]
    if vals:
        bar = "#" * int(max(0, max(vals) + 45))
        flag = " voice" if any(speaking(s + k) for k in (0.5, 1.5, 2.5)) else ""
        print(f"{s:4d}s {max(vals):6.1f} {bar}{flag}")
