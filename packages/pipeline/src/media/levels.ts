import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { RunOptions } from "./ffmpeg.js";

const run = promisify(execFile);

/**
 * Where a picture's tones sit (the luma of its darkest and brightest tenth)
 * and how warm it is.
 *
 * In limited-range code values (16 black, 235 white) whatever the source,
 * because the renderer maps every clip's measured range onto the template's
 * target range, and that only works if a photograph (full-range JPEG) and a
 * phone take (limited-range video) are measured on the same scale.
 *
 * `low` and `high` are the 10th and 90th percentiles (ffmpeg's YLOW/YHIGH),
 * the same numbers the reference film was measured with, so "map this clip's
 * low and high onto the grade's black and white" means "make it sit where the
 * reference sits".
 */
export type Levels = {
  readonly low: number;
  readonly high: number;
  /**
   * How warm the picture is: mean V minus mean U, the measure the reference
   * was taken with (27 for its lamplit room; a daylight phone clip is near 4).
   */
  readonly warmth: number;
};

/**
 * The levels measurement's version, part of every visual asset's ingest hash.
 * Bump it when what is measured changes, and every visual asset in an active
 * film is measured again; audio is untouched.
 */
export const LEVELS_RECIPE = 1;

/** One sample every two seconds, at most ninety: a 20-minute take costs what a 3-minute one does. */
const MAX_SAMPLES = 90;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

/**
 * Measure a video's or a photograph's levels, or null when nothing decoded.
 *
 * Medians across the samples, so one black frame at the start of a take or a
 * flash of a window does not decide how the whole clip is graded.
 */
export const measureLevels = async (
  path: string,
  { still, ...options }: { readonly still: boolean } & RunOptions,
): Promise<Levels | null> => {
  const filters = [
    ...(still ? [] : ["fps=1/2"]),
    "scale=320:-2:out_range=tv",
    "format=yuv420p",
    "signalstats",
    "metadata=print:file=-",
  ].join(",");
  const { stdout } = await run(
    "ffmpeg",
    [
      "-hide_banner", "-nostdin", "-v", "error",
      "-i", path,
      "-vf", filters,
      "-frames:v", String(still ? 1 : MAX_SAMPLES),
      "-an", "-f", "null", "-",
    ],
    { maxBuffer: 16 * 1024 * 1024, ...(options.signal === undefined ? {} : { signal: options.signal }) },
  );
  const lows = [...stdout.matchAll(/lavfi\.signalstats\.YLOW=([0-9.]+)/g)].map((m) => Number(m[1]));
  const highs = [...stdout.matchAll(/lavfi\.signalstats\.YHIGH=([0-9.]+)/g)].map((m) => Number(m[1]));
  const us = [...stdout.matchAll(/lavfi\.signalstats\.UAVG=([0-9.]+)/g)].map((m) => Number(m[1]));
  const vs = [...stdout.matchAll(/lavfi\.signalstats\.VAVG=([0-9.]+)/g)].map((m) => Number(m[1]));
  if (lows.length === 0 || highs.length === 0 || us.length === 0 || vs.length === 0) return null;
  return { low: median(lows), high: median(highs), warmth: median(vs) - median(us) };
};
