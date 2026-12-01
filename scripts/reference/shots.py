"""Hard cuts and black stretches, frame-accurate, from ffmpeg signalstats dumps.

    shots.py yavg.txt diff.txt <fps> <duration> cuts.txt dark.txt

A hard cut is a one-frame spike in frame difference, well above its
neighbourhood. A dark stretch is mean luma under 22 (8-bit): black, or black
with small text on it. For each dark stretch the fade-up out of it is reported
(frames until the picture is bright again), because "hard cut to black, fade up
out of black" is a grammar worth measuring.
"""
import re
import sys

yavg_path, diff_path, fps_s, dur_s, cuts_out, dark_out = sys.argv[1:7]
fps = float(fps_s)


def load(path: str) -> list[float]:
    out = []
    for line in open(path):
        m = re.search(r"YAVG=([0-9.]+)", line)
        if m:
            out.append(float(m.group(1)))
    return out


Y = load(yavg_path)
D = [0.0] + load(diff_path)

cuts = []
for i in range(2, len(D) - 2):
    around = sorted(D[max(0, i - 6):i] + D[i + 1:i + 7])
    local = around[len(around) // 2] if around else 0
    if D[i] > max(6, 4 * local + 2) and D[i] == max(D[i - 1:i + 2]):
        cuts.append(i / fps)

with open(cuts_out, "w") as f:
    for c in cuts:
        f.write(f"{c:.3f}\n")

spans = []
start = None
for i, y in enumerate(Y):
    if y < 22 and start is None:
        start = i
    if y >= 22 and start is not None:
        spans.append((start, i))
        start = None
if start is not None:
    spans.append((start, len(Y)))

with open(dark_out, "w") as f:
    for a, b in spans:
        j = b
        while j < len(Y) - 1 and 22 <= Y[j] < 60 and j - b < 72:
            j += 1
        f.write(f"{a / fps:.3f}\t{b / fps:.3f}\t{(b - a) / fps:.2f}s\tfade-up {(j - b) / fps:.2f}s\n")

print(f"{len(cuts)} cuts, {len(spans)} dark stretches")
