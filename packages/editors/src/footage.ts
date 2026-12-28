import { gridDown, GRID } from "./toolkit.js";

// Search only within this insert's share of the source. Equal scores favour
// the authored start. Samples cover 250 ms each, cuts stay on the edit grid.
export function bestStart(
  scores: readonly number[] | undefined, preferred: number, duration: number,
  from: number, until: number,
): number {
  if (!scores?.length || duration <= 0) return preferred;
  const lo = Math.ceil(from / GRID) * GRID;
  const hi = gridDown(until - duration);
  if (hi < lo) return preferred;
  let best = Math.max(lo, Math.min(hi, preferred));
  let highest = -Infinity;
  for (let start = lo; start <= hi; start += GRID) {
    let total = 0;
    for (let i = Math.floor(start / 250); i * 250 < start + duration; i++) {
      const overlap = Math.min(start + duration, (i + 1) * 250) - Math.max(start, i * 250);
      total += (scores[Math.min(i, scores.length - 1)] ?? 0) * overlap;
    }
    if (total > highest || (total === highest && Math.abs(start - preferred) < Math.abs(best - preferred))) {
      best = start;
      highest = total;
    }
  }
  return best;
}
