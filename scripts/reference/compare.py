"""Our films against the reference, one table.

    compare.py <targets.json> <name>=<analysis-dir>[,<edl.json>[,synthetic]] [...]

Each film is an analyze.sh output directory, plus optionally the EDL it was
rendered from. Metrics marked "from": "file" are measured from the rendered
file exactly as the reference was; metrics marked "edl" are read from our own
EDL (the reference has no EDL; its values come from the spec). Prints a
Markdown table with the reference, the accepted range, and each film, marking
every value in or out of range, then a count of how many targets each film
meets. A film marked `synthetic` (the stand-in film) has its scene-dependent
metrics shown in brackets and left out of its score: a synthetic room's colour
says nothing about the grade. Exit status is 0 regardless: this measures, it
does not gate.
"""
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path


def fnum(x: float | None, digits: int = 1) -> str:
    if x is None:
        return "—"
    if isinstance(x, int) or float(x).is_integer():
        return str(int(x))
    return f"{x:.{digits}f}"


def probe(path: Path) -> tuple[float, float]:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries",
         "stream=r_frame_rate:format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    num, den = data["streams"][0]["r_frame_rate"].split("/")
    return float(data["format"]["duration"]), float(num) / float(den)


def luma(path: Path, t: float, crop: str | None = None) -> dict[str, float]:
    vf = (f"crop={crop}," if crop else "") + "signalstats,metadata=print:file=-"
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(path), "-frames:v", "1",
         "-vf", vf, "-f", "null", "-"], capture_output=True, text=True).stdout
    return {k: float(v) for k, v in re.findall(r"lavfi\.signalstats\.(\w+)=([0-9.]+)", out)}


def file_metrics(d: Path) -> dict[str, float | None]:
    video = d / "ref.mp4"
    duration, fps = probe(video)
    cuts = [float(x) for x in (d / "cuts.txt").read_text().split()]
    dark = []
    for line in (d / "dark.txt").read_text().splitlines():
        parts = line.split("\t")
        a, b = float(parts[0]), float(parts[1])
        fade = float(re.search(r"fade-up ([0-9.]+)", line).group(1))
        dark.append((a, b, fade))

    bounds = [0.0] + cuts + [duration]
    shots = [(a, b) for a, b in zip(bounds, bounds[1:]) if b - a > 0.2]

    def mostly_dark(a: float, b: float) -> bool:
        covered = sum(max(0.0, min(b, y) - max(a, x)) for x, y, _ in dark)
        return covered > 0.5 * (b - a)

    picture = [b - a for a, b in shots if not mostly_dark(a, b)]
    body_start, body_end = 20.0, duration - 35.0
    body_black = sum(max(0.0, min(b, body_end) - max(a, body_start)) for a, b, _ in dark)
    fades = [f for _, _, f in dark if f > 0]

    m: dict[str, float | None] = {
        "runtime_s": round(duration, 1),
        "fps": round(fps, 2),
        "shot_median_s": round(statistics.median([b - a for a, b in shots]), 2) if shots else None,
        "longest_shot_s": round(max(picture), 1) if picture else None,
        "body_black_s": round(body_black, 1),
        "fade_up_median_s": round(statistics.median(fades), 2) if fades else 0.0,
    }

    lt = (d / "loudness.txt").read_text()
    v = re.search(r"voice (-?[0-9.]+) LUFS, gaps (-?[0-9.]+) LUFS", lt)
    m["voice_minus_gaps_db"] = round(float(v.group(1)) - float(v.group(2)), 1) if v else None

    # Grade from frames that have picture: sample across the film, skip dark ones.
    samples = []
    for i in range(1, 20):
        t = duration * i / 20
        s = luma(video, t)
        if s.get("YAVG", 0) > 50:
            samples.append((t, s))
    if samples:
        med = lambda k: statistics.median(s[k] for _, s in samples)  # noqa: E731
        m["black_point"] = round(med("YLOW"), 1)
        m["white_point"] = round(med("YHIGH"), 1)
        m["warmth"] = round(med("VAVG") - med("UAVG"), 1)
        m["saturation"] = round(med("SATAVG"), 1)
        w, h = (int(x) for x in subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height",
             "-of", "csv=p=0", str(video)], capture_output=True, text=True).stdout.strip().split(",")[:2])
        cw, ch = w // 7, h // 7
        ratios = []
        for t, _ in samples:
            centre = luma(video, t, f"{cw}:{ch}:{(w - cw) // 2}:{(h - ch) // 2}")["YAVG"]
            corners = statistics.mean(
                luma(video, t, f"{cw}:{ch}:{x}:{y}")["YAVG"]
                for x, y in ((0, 0), (w - cw, 0), (0, h - ch), (w - cw, h - ch)))
            if centre > 1:
                ratios.append(corners / centre)
        m["vignette"] = round(statistics.median(ratios), 2) if ratios else None
    return m


def edl_metrics(path: Path) -> dict[str, float | None]:
    edl = json.loads(path.read_text())
    visual = edl["visualSegments"]
    speech = edl["speechSegments"]
    total = edl["totalDurationMs"]

    broll = [s["durationMs"] / 1000 for s in visual if s["kind"] == "broll"]
    # Highlights proper (block 3), plus any older emphasis captions.
    highlights = sum(len(s.get("highlights") or []) for s in speech) + sum(
        1 for s in speech if s.get("emphasis"))
    spoken = sum(s["durationMs"] for s in speech)
    # Under the key-lines policy only marked lines are shown; once any segment
    # marks lines, count those, otherwise every captioned word.
    key_lines = any(s.get("keyLines") for s in speech)
    captioned = 0
    for s in speech:
        caps = s.get("captions") or []
        if key_lines:
            for line in s.get("keyLines") or []:
                first, last = caps[line["startWord"]], caps[line["endWord"]]
                captioned += last["endMs"] - first["startMs"]
        else:
            captioned += sum(c["endMs"] - c["startMs"] for c in caps)
    body = (20_000, total - 35_000)
    black_cards = sum(
        1 for s in visual
        if s["kind"] == "black" and str(s.get("textKey", "")).startswith("question:")
        and body[0] <= s["startMs"] <= body[1])
    holds = [s["durationMs"] / 1000 for s in visual if s["kind"] == "interview"]
    crossfades = sum(1 for s in visual if (s.get("transitionIn") or {}).get("type") == "crossfade")
    return {
        "broll_count": len(broll),
        "broll_median_s": round(statistics.median(broll), 1) if broll else None,
        "highlights": highlights,
        "caption_coverage": round(captioned / spoken, 2) if spoken else None,
        "black_cards_in_body": black_cards,
        "longest_hold_s": round(max(holds), 1) if holds else None,
        "crossfades": crossfades,
    }


def main() -> None:
    targets = json.loads(Path(sys.argv[1]).read_text())
    films = []
    for arg in sys.argv[2:]:
        name, _, rest = arg.partition("=")
        parts = rest.split(",")
        d, edl = parts[0], (parts[1] if len(parts) > 1 else "")
        synthetic = len(parts) > 2 and parts[2] == "synthetic"
        m = file_metrics(Path(d))
        if edl:
            m.update(edl_metrics(Path(edl)))
        films.append((name, m, synthetic))

    header = ["Metric", "Reference", "Target", *[n for n, _, _ in films]]
    print("| " + " | ".join(header) + " |")
    print("|" + "---|" * len(header))
    met = {n: [0, 0] for n, _, _ in films}
    for key, t in targets["metrics"].items():
        rng = fnum(t["min"], 2) if t["min"] == t["max"] else f"{fnum(t['min'], 2)}–{fnum(t['max'], 2)}"
        cells = [f"{t['label']} ({t['spec']})", fnum(t["reference"], 2), rng]
        for name, m, synthetic in films:
            v = m.get(key)
            if v is None:
                cells.append("—")
                continue
            if synthetic and t.get("scene_dependent"):
                cells.append(f"({fnum(v, 2)})")
                continue
            ok = t["min"] - 1e-9 <= v <= t["max"] + 1e-9
            met[name][0] += ok
            met[name][1] += 1
            cells.append(f"{'✓' if ok else '✗'} {fnum(v, 2)}")
        print("| " + " | ".join(cells) + " |")
    print()
    for name, (ok, n) in met.items():
        print(f"- **{name}**: {ok} of {n} measured targets met")


if __name__ == "__main__":
    main()
