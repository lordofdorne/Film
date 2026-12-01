#!/usr/bin/env bash
# Break a reference film down into measurements.
#
#   scripts/reference/analyze.sh <video-file-or-youtube-url> <out-dir>
#
# The first step of making a template from a film somebody else made — see
# docs/reference/README.md for the whole workflow. Produces, in <out-dir>:
#
#   ref.mp4, ref.wav          the film, and 16 kHz mono audio for whisper
#   probe.txt                 resolution, frame rate, duration
#   cuts.txt                  every hard cut, frame-accurate (seconds)
#   dark.txt                  every stretch of black, with its fade-up length
#   loudness.txt              integrated loudness, plus speech vs gaps
#   words.json, ref.srt       whisper transcript with word timings
#   sheets/sheetN.jpg         a timestamped frame every 2 s, 30 per sheet
#   shots.jpg                 one frame per shot, labelled with its time range
#   grade.txt                 black point, white point, saturation, warmth
#
# Text events (titles, cards, captions) are measured afterwards with
# text_events.py on the windows the sheets show, and read by eye at 6 fps
# with strip.sh. Nothing here is committed: the out-dir belongs in a scratch
# directory, because the film and its words are somebody else's.
#
# Needs: ffmpeg, whisper-cli, python3 with numpy; yt-dlp for a URL.
set -euo pipefail

SRC="${1:?video file or URL}"
OUT="${2:?output directory}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
MODEL="${WHISPER_MODEL:-$ROOT/models/ggml-small.en.bin}"
[[ "$MODEL" = /* ]] || MODEL="$ROOT/$MODEL"

mkdir -p "$OUT/sheets" "$OUT/shots"
cd "$OUT"

if [[ "$SRC" == http* ]]; then
  yt-dlp -q --no-playlist -f 'bv*[height<=1080]+ba/b' --merge-output-format mp4 \
    --write-info-json -o 'ref.%(ext)s' "$SRC"
else
  cp "$SRC" ref.mp4
fi

ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate \
  -show_entries format=duration -of compact ref.mp4 > probe.txt
FPS=$(ffprobe -v error -select_streams v -show_entries stream=r_frame_rate -of csv=p=0 ref.mp4 | awk -F/ '{print $1/$2}')
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 ref.mp4)

# Per-frame brightness and frame-to-frame difference, at thumbnail size.
ffmpeg -v error -i ref.mp4 -vf "scale=160:120,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=yavg.txt" -an -f null -
ffmpeg -v error -i ref.mp4 -vf "scale=160:120,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=diff.txt" -an -f null -
python3 "$HERE/shots.py" yavg.txt diff.txt "$FPS" "$DUR" cuts.txt dark.txt

# A frame every two seconds, timestamped.
ffmpeg -v error -y -i ref.mp4 -vf "fps=1/2,scale=320:-1,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='%{pts\:hms}':x=6:y=6:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=6x5" sheets/sheet%d.jpg

# One frame per shot, 60% of the way in, labelled.
python3 - "$DUR" <<'EOF'
import subprocess, sys
dur = float(sys.argv[1])
cuts = [0.0] + [float(x) for x in open("cuts.txt")] + [dur]
for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
    m = a + (b - a) * 0.6
    label = f"{i} {a:.1f}-{b:.1f}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(m), "-i", "ref.mp4", "-frames:v", "1",
                    "-vf", f"scale=240:-1,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='{label}':x=3:y=3:fontsize=15:fontcolor=yellow:box=1:boxcolor=black@0.7",
                    f"shots/{i:03d}.jpg"], check=True)
EOF
ffmpeg -v error -y -framerate 1 -i 'shots/%03d.jpg' -vf tile=10x8 -frames:v 1 -update 1 shots.jpg

# Words, with timings.
ffmpeg -v error -y -i ref.mp4 -ar 16000 -ac 1 ref.wav
whisper-cli -m "$MODEL" -f ref.wav -ml 1 -sow -ojf -of words > /dev/null 2>&1
whisper-cli -m "$MODEL" -f ref.wav -osrt -of ref > /dev/null 2>&1

# Loudness: whole film, and voice versus the gaps between words.
# From the original audio, not ref.wav: the mono 16 kHz downmix reads ~3 LU low.
ffmpeg -hide_banner -i ref.mp4 -vn -af ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=momentary.txt -f null - 2> ebur.txt || true
python3 "$HERE/loudness.py" momentary.txt words.json ebur.txt > loudness.txt

# Grade: sample five frames across the film.
: > grade.txt
for f in 0.1 0.3 0.5 0.7 0.85; do
  T=$(python3 -c "print(round($DUR*$f,2))")
  printf '%ss ' "$T" >> grade.txt
  ffmpeg -v error -ss "$T" -i ref.mp4 -frames:v 1 -vf "signalstats,metadata=print:file=-" -f null - 2>/dev/null \
    | grep -oE '(YLOW|YAVG|YHIGH|SATAVG|UAVG|VAVG)=[0-9.]+' | tr '\n' ' ' >> grade.txt
  echo >> grade.txt
done

echo "done: $OUT"
