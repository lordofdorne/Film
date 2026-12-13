import { GRID, clamp, grid } from "./toolkit.js";

/**
 * How one answer is shown, when one phone filmed it (reference spec §12).
 *
 * The reference hid every trim inside an answer by cutting between two
 * cameras. One phone has one angle, so a trim has to be hidden some other
 * way, in this order of preference:
 *
 *   1. Cover it: lay b-roll or a photograph over the trim while the voice
 *      carries on. The trim is chosen to land under the cover, not the other
 *      way round.
 *   2. Change framing at it: alternate full frame and a slightly tighter
 *      crop, moved a little sideways, so the cut reads as an edit.
 *   3. Otherwise, a plain jump cut, and only on a sentence boundary, at most
 *      once an answer. A self-filmed film may show its seams a little; it
 *      must not stutter.
 *
 * Two more rules from the spec ride along. No framing is held longer than
 * `maxHoldMs` while somebody talks (rule 6): a long stretch is broken at a
 * sentence end with a framing change. And the tightest framing the take can
 * carry is kept for highlights and laughs, so it still means "this matters";
 * when a highlight has a side bar, the crop moves so the subject sits away
 * from it.
 *
 * Pure: answer-relative milliseconds in, a list of shots out. The editor maps
 * shots back onto the take; this decides only what goes where.
 */

export type CoverInsert = {
  readonly id: string;
  /** The length it would like. */
  readonly durationMs: number;
  /** The shortest it may be cut to and still be a shot rather than a flinch. */
  readonly minMs: number;
};

export type EmphasisWindow = {
  readonly startMs: number;
  readonly endMs: number;
  /** Where a highlight's side bar sits, so the subject can be moved away from it. */
  readonly barSide?: "left" | "right";
};

export type FramingLadder = {
  /** The framings that alternate at trims: full frame first, then a tighter one. */
  readonly normal: readonly number[];
  /** Kept for emphasis. */
  readonly tightest: number;
  /**
   * Whether moving the crop sideways shows anything different. A 16:9 take
   * cropped to 4:3 has room to move; a take already the output's shape, at
   * full frame, has none.
   */
  readonly sideSlack: boolean;
};

export type CoverageInput = {
  /** The answer's picture, every piece laid end to end. */
  readonly durationMs: number;
  /** Where one piece of the take ends and the next begins: the trims. */
  readonly joins: readonly { readonly atMs: number; readonly sentence: boolean }[];
  /** Sentence ends in measured silence, where a long hold may be broken. */
  readonly sentenceEnds: readonly number[];
  /** Cover available to this answer, most wanted first. */
  readonly inserts: readonly CoverInsert[];
  readonly emphasis: readonly EmphasisWindow[];
  readonly ladder: FramingLadder;
  /** The subject is on screen this long before any insert, and back this long before the end. */
  readonly subjectFirstMs: number;
  readonly subjectLastMs: number;
  readonly maxHoldMs?: number;
  readonly minShotMs?: number;
  /**
   * Start on the tighter framing: the shot before this answer was full frame
   * from another take, and two takes should not meet at the same framing.
   */
  readonly startTight?: boolean;
};

export type PlannedShot =
  | {
      readonly kind: "subject";
      readonly startMs: number;
      readonly durationMs: number;
      readonly scale: number;
      readonly offsetX: number;
      readonly emphasis: boolean;
    }
  | { readonly kind: "insert"; readonly id: string; readonly startMs: number; readonly durationMs: number };

export type CoveragePlan = {
  readonly shots: readonly PlannedShot[];
  /** How each trim was hidden. */
  readonly covered: number;
  readonly reframed: number;
  readonly jumpCuts: number;
  /** Inserts there was no room for. */
  readonly unplaced: readonly string[];
  readonly notes: readonly string[];
};

/** The reference never holds a framing longer than this while somebody talks. */
export const MAX_HOLD_MS = 8_000;
/** Shorter than this, a shot is a flinch. */
export const MIN_SHOT_MS = 1_500;
/** A cover must reach this far past the trim on both sides, or the jump shows at its edge. */
const COVER_MARGIN_MS = 300;
/** How far sideways the tighter framing moves the crop, as a share of the room it has. */
const REFRAME_OFFSET = 0.25;
/** How far a highlight with a side bar moves the crop away from the bar. */
const BAR_OFFSET = 0.6;
/** Where an insert goes when no trim needs it: early enough to see the subject first, as before. */
const PREFERRED_INSERT_AT = 0.42;

type Interval = { startMs: number; endMs: number };

const overlapsOrCrowds = (a: Interval, b: Interval, gapMs: number): boolean =>
  a.startMs < b.endMs + gapMs && b.startMs < a.endMs + gapMs;

export const planCoverage = (input: CoverageInput): CoveragePlan => {
  const D = input.durationMs;
  const maxHold = input.maxHoldMs ?? MAX_HOLD_MS;
  const minShot = input.minShotMs ?? MIN_SHOT_MS;
  const notes: string[] = [];

  const windows = input.emphasis
    .map((e) => ({ ...e, startMs: clamp(e.startMs, 0, D), endMs: clamp(e.endMs, 0, D) }))
    .filter((e) => e.endMs - e.startMs > 0)
    .sort((a, b) => a.startMs - b.startMs);

  // Hold the same crop through a short beat between highlights. A trim
  // inside the hold still splits the source footage below.
  const emphasis: EmphasisWindow[] = [];
  for (const window of windows) {
    const last = emphasis.at(-1);
    if (last && last.barSide === window.barSide && window.startMs - last.endMs < minShot) {
      emphasis[emphasis.length - 1] = { ...last, endMs: Math.max(last.endMs, window.endMs) };
    } else {
      emphasis.push(window);
    }
  }

  // Inserts may not sit on an emphasis window, nor crowd another insert or
  // the window so close that a sliver of subject is left between them.
  const occupied: Interval[] = emphasis.map((e) => ({ startMs: e.startMs, endMs: e.endMs }));
  // Nor leave a trim showing just outside its edge: the subject between the
  // two would be a sliver.
  const clearsSubjectAndHighlights = (candidate: Interval): boolean =>
    candidate.startMs >= input.subjectFirstMs &&
    candidate.endMs <= D - input.subjectLastMs &&
    occupied.every((o) => !overlapsOrCrowds(candidate, o, minShot));
  const fits = (candidate: Interval): boolean =>
    clearsSubjectAndHighlights(candidate) &&
    input.joins.every(
      (j) =>
        j.atMs <= candidate.startMs - minShot ||
        j.atMs >= candidate.endMs + minShot ||
        (j.atMs >= candidate.startMs + COVER_MARGIN_MS && j.atMs <= candidate.endMs - COVER_MARGIN_MS),
    );

  const placed: { id: string; startMs: number; endMs: number }[] = [];
  const remaining = [...input.inserts];

  // 1. Cover the trims first.
  for (const join of [...input.joins].sort((a, b) => a.atMs - b.atMs)) {
    // Even the smallest possible cover must clear the subject and highlights.
    const margin = { startMs: join.atMs - COVER_MARGIN_MS, endMs: join.atMs + COVER_MARGIN_MS };
    if (!clearsSubjectAndHighlights(margin)) continue;
    for (let k = 0; k < remaining.length; k += 1) {
      const insert = remaining[k];
      if (insert === undefined) continue;
      let done = false;
      for (let d = grid(insert.durationMs); d >= insert.minMs && !done; d -= GRID) {
        // Centred on the trim where possible, slid as far as the margins allow.
        const lo = join.atMs + COVER_MARGIN_MS - d;
        const hi = join.atMs - COVER_MARGIN_MS;
        const centred = grid(join.atMs - d / 2);
        for (const start of [centred, ...stepsAround(centred, lo, hi)]) {
          const candidate = { startMs: start, endMs: start + d };
          if (start < lo || start > hi || !fits(candidate)) continue;
          placed.push({ id: insert.id, ...candidate });
          occupied.push(candidate);
          remaining.splice(k, 1);
          done = true;
          break;
        }
      }
      if (done) break;
    }
  }

  // 2. Cover nobody needed is still wanted: one insert where it always went,
  //    several spread evenly through the answer so they do not bunch up.
  remaining.forEach((insert, k) => {
    const at = remaining.length === 1 ? PREFERRED_INSERT_AT : (k + 1) / (remaining.length + 1);
    let done = false;
    for (let d = grid(insert.durationMs); d >= insert.minMs && !done; d -= GRID) {
      const preferred = grid(clamp(D * at - (remaining.length === 1 ? 0 : d / 2), input.subjectFirstMs, D - input.subjectLastMs - d));
      for (const start of [preferred, ...stepsAround(preferred, 0, D - d)]) {
        const candidate = { startMs: start, endMs: start + d };
        if (!fits(candidate)) continue;
        placed.push({ id: insert.id, ...candidate });
        occupied.push(candidate);
        done = true;
        break;
      }
    }
    if (!done) notes.push(`no room for "${insert.id}" in a ${String(D)}ms answer`);
  });
  const unplaced = remaining.filter((r) => !placed.some((p) => p.id === r.id)).map((r) => r.id);
  placed.sort((a, b) => a.startMs - b.startMs);

  const isCovered = (atMs: number): boolean =>
    placed.some((p) => atMs > p.startMs && atMs < p.endMs);
  const covered = input.joins.filter((j) => isCovered(j.atMs)).length;

  // 3. The subject's stretches, between the inserts, split at every trim
  //    still showing and at each emphasis window's edges.
  type Piece = { startMs: number; endMs: number; emphasis?: EmphasisWindow; joinBefore?: { sentence: boolean } };
  const pieces: Piece[] = [];
  let cursor = 0;
  for (const p of [...placed, { id: "", startMs: D, endMs: D }]) {
    if (p.startMs > cursor) {
      const cuts = new Map<number, { sentence: boolean } | undefined>();
      for (const j of input.joins) {
        if (j.atMs > cursor && j.atMs < p.startMs) cuts.set(j.atMs, { sentence: j.sentence });
      }
      // An emphasis edge this close to another cut would leave a sliver of a
      // shot; the cut that is already there serves as the edge instead.
      const boundaries = [cursor, p.startMs, ...cuts.keys()];
      for (const e of emphasis) {
        for (const edge of [e.startMs, e.endMs]) {
          if (edge <= cursor || edge >= p.startMs || cuts.has(edge)) continue;
          if (boundaries.some((c) => Math.abs(c - edge) < minShot)) continue;
          cuts.set(edge, undefined);
          boundaries.push(edge);
        }
      }
      const edges = [cursor, ...[...cuts.keys()].sort((a, b) => a - b), p.startMs];
      for (let i = 0; i + 1 < edges.length; i += 1) {
        const startMs = edges[i] ?? 0;
        const endMs = edges[i + 1] ?? 0;
        // The piece that is mostly the window gets its framing.
        const window = emphasis.find(
          (e) => Math.min(endMs, e.endMs) - Math.max(startMs, e.startMs) >= (endMs - startMs) / 2,
        );
        const join = cuts.get(startMs);
        pieces.push({
          startMs,
          endMs,
          ...(window !== undefined ? { emphasis: window } : {}),
          ...(join !== undefined ? { joinBefore: join } : {}),
        });
      }
    }
    cursor = Math.max(cursor, p.endMs);
  }

  // 4. Rule 6: break any long hold at the sentence end nearest its middle.
  const broken: Piece[] = [];
  for (const piece of pieces) {
    const queue: Piece[] = [piece];
    while (queue.length > 0) {
      const p = queue.shift();
      if (p === undefined) break;
      if (p.emphasis !== undefined || p.endMs - p.startMs <= maxHold) {
        broken.push(p);
        continue;
      }
      const middle = (p.startMs + p.endMs) / 2;
      const at = input.sentenceEnds
        .filter((s) => s >= p.startMs + minShot && s <= p.endMs - minShot)
        .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
      if (at === undefined) {
        notes.push(
          `held ${String(Math.round((p.endMs - p.startMs) / 100) / 10)} s at ${String(p.startMs)}ms: no sentence end to change framing on`,
        );
        broken.push(p);
        continue;
      }
      const splitAt = grid(at);
      queue.unshift({ ...p, endMs: splitAt }, { startMs: splitAt, endMs: p.endMs });
    }
  }

  // 5. Framing. Emphasis gets the tightest; everything else alternates, so
  //    any two neighbouring pieces of subject differ.
  const canReframe = input.ladder.normal.length >= 2 || input.ladder.sideSlack;
  const wide = input.ladder.normal[0] ?? 1;
  const tight = input.ladder.normal[1] ?? wide;
  let alternate = input.startTight === true ? 1 : 0;
  let side = 1;
  let reframed = 0;
  let jumpCuts = 0;
  let previous: PlannedShot | undefined;
  const shots: PlannedShot[] = [];
  const insertAt = new Map(placed.map((p) => [p.startMs, p]));

  const pushInsertsBefore = (ms: number): void => {
    for (const [start, p] of [...insertAt].sort((a, b) => a[0] - b[0])) {
      if (start <= ms) {
        shots.push({ kind: "insert", id: p.id, startMs: p.startMs, durationMs: p.endMs - p.startMs });
        insertAt.delete(start);
        previous = shots[shots.length - 1];
      }
    }
  };

  for (const piece of broken) {
    pushInsertsBefore(piece.startMs);
    let scale: number;
    let offsetX: number;
    if (piece.emphasis !== undefined) {
      scale = input.ladder.tightest;
      offsetX =
        piece.emphasis.barSide === "right" ? BAR_OFFSET : piece.emphasis.barSide === "left" ? -BAR_OFFSET : 0;
    } else if (!canReframe) {
      scale = wide;
      offsetX = 0;
    } else {
      const useTight = alternate % 2 === 1;
      alternate += 1;
      scale = useTight ? tight : wide;
      offsetX = useTight && input.ladder.sideSlack ? REFRAME_OFFSET * side : 0;
      if (useTight) side = -side;
    }

    // A trim showing between two pieces of subject: how was it hidden?
    if (piece.joinBefore !== undefined && previous?.kind === "subject") {
      const same = previous.scale === scale && previous.offsetX === offsetX;
      if (same) {
        jumpCuts += 1;
        if (!piece.joinBefore.sentence || jumpCuts > 1) {
          notes.push(
            `a jump cut at ${String(piece.startMs)}ms ${piece.joinBefore.sentence ? "is this answer's second" : "falls mid-sentence"}; nothing could hide it`,
          );
        }
      } else {
        reframed += 1;
      }
    }

    const shot: PlannedShot = {
      kind: "subject",
      startMs: piece.startMs,
      durationMs: piece.endMs - piece.startMs,
      scale,
      offsetX,
      emphasis: piece.emphasis !== undefined,
    };
    shots.push(shot);
    previous = shot;
  }
  pushInsertsBefore(D);

  return { shots, covered, reframed, jumpCuts, unplaced, notes };
};

/** Grid positions moving outward from `from`, alternately later and earlier, inside [lo, hi]. */
const stepsAround = (from: number, lo: number, hi: number): number[] => {
  const out: number[] = [];
  for (let step = GRID; from + step <= hi || from - step >= lo; step += GRID) {
    if (from + step <= hi) out.push(from + step);
    if (from - step >= lo) out.push(from - step);
  }
  return out;
};

/**
 * The framings one take can carry, from the template's allowed list.
 *
 * How far a picture can be enlarged before it looks soft depends on how many
 * pixels it has: a 1080p take covering a 1440x1080 frame is already at 1:1,
 * so it can go to about 1.15; a 4K take is at 1:2 and can go much further.
 * The tightest allowed step is kept for emphasis; the tighter of the two
 * normal framings is roughly halfway there.
 */
export const framingLadder = (
  allowed: readonly number[],
  maxUpscale: number,
  source: { readonly width: number; readonly height: number } | undefined,
  out: { readonly width: number; readonly height: number },
): FramingLadder => {
  // Unknown size: assume the 1080p every browser take so far has been.
  const src = source ?? { width: 1920, height: 1080 };
  const cover = Math.max(out.width / src.width, out.height / src.height);
  const headroom = maxUpscale / cover;
  const usable = [...allowed].filter((s) => s >= 1 && s <= headroom + 1e-9).sort((a, b) => a - b);
  const tightest = usable[usable.length - 1] ?? 1;
  const halfway = 1 + (tightest - 1) * 0.6;
  const middle = [...usable].reverse().find((s) => s > 1 && s <= halfway + 1e-9);
  const sideSlack = src.width * cover > out.width + 1 || src.height * cover > out.height + 1;
  return {
    normal: middle === undefined ? [1] : [1, middle],
    tightest,
    sideSlack,
  };
};
