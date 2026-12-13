import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const width = 64;
const height = 48;
const size = width * height;

// Score the part of the frame that survives the final crop. Reward detail
// near the centre and penalise abrupt changes, blank frames and blown skies.
// This is a framing heuristic, not recognition of people or faces.
export function scoreFrames(frames: Uint8Array): number[] {
  const scores: number[] = [];
  for (let offset = 0; offset + size <= frames.length; offset += size) {
    let detail = 0, change = 0, clipped = 0;
    for (let i = 0; i < size; i++) {
      const pixel = frames[offset + i]!;
      if (pixel < 12 || pixel > 243) clipped++;
      if (offset) change += Math.abs(pixel - frames[offset + i - size]!);
      const x = i % width;
      const y = Math.floor(i / width);
      if (x > 0 && y > 0 && x >= 12 && x < 52 && y >= 8 && y < 40) {
        detail += Math.abs(pixel - frames[offset + i - 1]!) + Math.abs(pixel - frames[offset + i - width]!);
      }
    }
    scores.push(Math.round(Math.min(30, detail / (40 * 32)) - change / size - 40 * clipped / size));
  }
  return scores;
}

export async function sampleFootage(path: string, aspect: number, signal: AbortSignal) {
  // At most 2.2 MB. Leave longer clips on the authored timing rather than
  // ranking the unmeasured tail against the beginning.
  const { stdout } = await run("ffmpeg", [
    "-nostdin", "-v", "error", "-i", path, "-an",
    "-vf", `fps=4,crop='min(iw,ih*${aspect})':'min(ih,iw/${aspect})',scale=64:48,format=gray`,
    "-frames:v", "720", "-f", "rawvideo", "pipe:1",
  ], { encoding: "buffer", maxBuffer: 3 * 1024 * 1024, signal });
  return scoreFrames(stdout);
}

// Read the report from the normalisation pass already needed for delivery.
export function audioRisk(log: string, hasAudio: boolean) {
  const level = /"input_i"\s*:\s*"([^"]+)"/.exec(log)?.[1];
  if (!hasAudio || level === "-inf") return "silent";
  if (Number(level) < -40) return "quiet";
  return undefined;
}
