/**
 * How long a recorded take should be, and what to say about the one being made.
 *
 * Each question and video slot in a template declares its own: an identity
 * answer is a sentence, the greatest lesson is a story, a candid moment is ten
 * quiet seconds. The recording screen draws these as a timer with a good range
 * on it, stops the recording at `max`, and after a short take suggests the
 * length that works.
 *
 * Its own entry point (`@film/templates/take`) because the browser needs it
 * while the camera is running, and the package root carries every template's
 * copy with it.
 */

/** Seconds. `goodFrom < goodTo <= max`. */
export type TakeLength = {
  /** Below this, the film has little to work with. */
  readonly goodFrom: number;
  /** Past this, it is plenty: wrap up when it feels right. */
  readonly goodTo: number;
  /** Recording stops here by itself. */
  readonly max: number;
  /**
   * The least the film can use at all, for a clip cut into the film rather
   * than an answer listened to. Below it, Keep waits and the timer counts
   * down to it ("keep going… 4, 3…"): a two-second clip is a flash, never a
   * moment. Absent on answers, where somebody who said it in twelve seconds
   * is never argued with.
   */
  readonly atLeast?: number;
};

/**
 * Where a take is, for the timer and for what is said after it.
 *
 *   short    — not yet in the good range
 *   good     — say "you can stop whenever you're ready"
 *   plenty   — past the good range, still recording
 *   ending   — the last few seconds before it stops by itself
 *   max      — it has stopped by itself
 */
export type TakeZone = "short" | "good" | "plenty" | "ending" | "max";

/** How long before `max` the timer starts counting down out loud. */
export const ENDING_WARNING_SECONDS = 15;

export const takeZone = (seconds: number, length: TakeLength): TakeZone => {
  if (seconds >= length.max) return "max";
  if (seconds >= length.max - ENDING_WARNING_SECONDS && seconds >= length.goodTo) return "ending";
  if (seconds >= length.goodTo) return "plenty";
  if (seconds >= length.goodFrom) return "good";
  return "short";
};

/** The template's ranges make sense, or the template is broken. */
export const validTakeLength = (length: TakeLength): boolean =>
  Number.isFinite(length.goodFrom) &&
  length.goodFrom > 0 &&
  length.goodFrom < length.goodTo &&
  length.goodTo <= length.max &&
  (length.atLeast === undefined || (length.atLeast > 0 && length.atLeast <= length.goodFrom));

/** Seconds still to go before a clip is long enough to keep; 0 once it is. */
export const shortOfMinimum = (seconds: number, length: TakeLength): number =>
  length.atLeast === undefined ? 0 : Math.max(0, Math.ceil(length.atLeast - seconds));

/** "0:45", "1:30": the way the timer says it. */
export const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, "0")}`;
};

/** "30 seconds to a minute and a half": the way a sentence says it. */
export const spokenRange = (length: TakeLength): string =>
  length.goodTo < 60
    ? `${String(length.goodFrom)} to ${String(length.goodTo)} seconds`
    : `${spoken(length.goodFrom)} to ${spoken(length.goodTo)}`;

const spoken = (seconds: number): string => {
  if (seconds < 60) return `${String(seconds)} seconds`;
  const minutes = seconds / 60;
  if (minutes === 1) return "a minute";
  if (minutes === 1.5) return "a minute and a half";
  if (Number.isInteger(minutes)) return `${String(minutes)} minutes`;
  return clock(seconds);
};

/* ── the review straight after a take ─────────────────────────────────── */

/**
 * What the browser measured while a take was recorded: in under a second,
 * with no wait for the worker. Every field is optional except the length, so
 * a browser that cannot measure something simply says nothing about it.
 */
export type TakeMeasures = {
  readonly seconds: number;
  /** Speech level: the loud end (90th percentile) of 100 ms RMS windows, 0–1. */
  readonly loudRms?: number;
  /** Share of 100 ms windows that touched full scale. */
  readonly clippedShare?: number;
  /** Mean luma of the frames sampled, 0–255. */
  readonly meanLuma?: number;
  /** Mean luma of the frame's edges minus its centre: high when backlit. */
  readonly edgeOverCentre?: number;
  /** Taller than wide: the phone was held upright. */
  readonly portrait?: boolean;
  /** Share of sampled frames with a face found; absent where nothing can look. */
  readonly faceShare?: number;
};

export type TakeIssue = {
  readonly code: "upright" | "noFace" | "quiet" | "clipping" | "backlit" | "dark" | "short";
  /** One kind sentence, never marking homework. */
  readonly said: string;
};

/** Below this the voice is too quiet to use (about −34 dBFS). */
export const QUIET_RMS = 0.02;

/**
 * What is worth saying about a take, most useful first, two at most.
 *
 * An answer is listened to, so the face, the voice and the length all count.
 * A clip is cut into the film for its picture, so only the picture and the
 * phone's way up do; its length has its own floor (`atLeast`), enforced by
 * the screen. Kind, and only what can be fixed: each sentence says what to do.
 */
export const reviewTake = (
  m: TakeMeasures,
  length: TakeLength | undefined,
  kind: "answer" | "clip",
): readonly TakeIssue[] => {
  const issues: TakeIssue[] = [];
  const answer = kind === "answer";
  if (m.portrait === true) {
    issues.push({ code: "upright", said: "The phone was upright. Turn it on its side: the film is wide." });
  }
  if (answer && m.faceShare !== undefined && m.faceShare < 0.3) {
    issues.push({ code: "noFace", said: "We could not see a face for most of it. Check they sit inside the outline." });
  }
  if (answer && m.loudRms !== undefined && m.loudRms < QUIET_RMS) {
    issues.push({ code: "quiet", said: "We could barely hear it. Move the phone closer, or turn off the television." });
  }
  if (m.clippedShare !== undefined && m.clippedShare > 0.02) {
    issues.push({ code: "clipping", said: "The sound is distorting. Move the phone a little further away." });
  }
  if (m.edgeOverCentre !== undefined && m.edgeOverCentre > 45) {
    issues.push({
      code: "backlit",
      said: "The light is behind them, so their face is dark. Turn them, or the phone, so the light falls on their face.",
    });
  } else if (m.meanLuma !== undefined && m.meanLuma < 45) {
    issues.push({ code: "dark", said: "It is quite dark. Another lamp on, near them, will help." });
  }
  if (answer && length !== undefined && m.seconds < length.goodFrom) {
    issues.push({
      code: "short",
      said: `That was ${clock(m.seconds)}. About ${spokenRange(length)} gives the film the most to work with.`,
    });
  }
  return issues.slice(0, 2);
};
