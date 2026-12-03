#!/usr/bin/env bash
# Build the stand-in film, render it, measure it, and print it against the
# reference.
#
#   pnpm conformance                 # life-advice@2, the reference's shape
#   pnpm conformance -- 1            # another template version
#   EXTRA="v6=/path/analysis,/path/edl.json" pnpm conformance
#                                    # add more columns (any analysed film)
#
# Each block of Phase 10 ends with this table in its pull request. Needs
# ffmpeg, whisper-cli and the whisper model, and python3 with numpy for the
# text tools (the comparison itself needs only the standard library).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VERSION="${1:-2}"
OUT="${CONFORMANCE_OUT:-$ROOT/out/conformance}"

cd "$ROOT"
pnpm build:packages > /dev/null
npx tsx --env-file-if-exists=.env scripts/conformance/build-test-film.ts "$VERSION"
npx tsx --env-file-if-exists=.env scripts/render-project.ts project/conformance
rm -rf "$OUT"
scripts/reference/analyze.sh "$ROOT/out/life-advice-conformance.mp4" "$OUT" > /dev/null

COLUMNS=("stand-in film=$OUT,$ROOT/project/conformance/edl.json,synthetic")
if [[ -n "${EXTRA:-}" ]]; then COLUMNS+=("$EXTRA"); fi
python3 scripts/reference/compare.py docs/reference/life-advice.targets.json "${COLUMNS[@]}" | tee "$OUT/compare.md"
