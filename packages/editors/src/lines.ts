import type { HighlightTreatment, WordCaption } from "@film/edl";

import { grid, gridDown, normalise } from "./toolkit.js";

/**
 * Which of somebody's words go on screen: the lines captioned, and the few
 * lines lifted out as highlights (spec §5 and rules 7-8 of the reference).
 *
 * Chosen by rules — short whole sentences, the words that carry the most
 * weight, the end of a thought rather than its run-up — unless a model has
 * already chosen from the transcript (Block 5b). Its lines arrive as quotes;
 * `findQuote` places them in the captions, and they go first in each picker,
 * held to the same limits as the rules' own. Whatever does not fit falls
 * back to the rules. The rules read only words and their times, never a
 * person's details.
 */

/** A range of a speech segment's captions, inclusive. */
export type WordRange = { readonly startWord: number; readonly endWord: number };

export type PickedHighlight = WordRange & {
  readonly treatment: HighlightTreatment;
  readonly startMs: number;
  readonly durationMs: number;
  /** Higher is a better line. Only comparable between candidates of one treatment. */
  readonly score: number;
};

const ENDS_SENTENCE = /[.?!]["'”’)]*$/;
const ENDS_CLAUSE = /[,;:—–-]["'”’)]*$/;

/** Words that say nothing on their own: never a one-word highlight, worth little in a line. */
const STOPWORDS = new Set(
  (
    "a an the and or but so if then than that this these those there their they them it its it's " +
    "i i'm i've i'd me my we our us you your he she his her him is am are was were be been being " +
    "do does did have has had of in on at to for with from by as about into over just like really " +
    "very um uh well yeah oh okay know mean think kind sort thing things lot get got go going went " +
    "would could should can will what when where who how which some any all not no yes one"
  ).split(" "),
);

/**
 * Words that tend to carry a life lesson. A line with them is more likely the
 * one worth keeping; it is a nudge, not a filter — any line can win on shape.
 */
const WEIGHTY = new Set(
  (
    "love loved loving family families children kids grandchildren life live living lived happy " +
    "happiness kind kindness patience patient honest honesty hard work working forgive forgiveness " +
    "together always never everything nothing important matter matters remember learn learned " +
    "lesson lessons laugh laughter enjoy grateful thankful friends friend faith hope proud heart " +
    "home time moment moments best most worth young old years believe trust share care strong"
  ).split(" "),
);

const isContent = (text: string): boolean => {
  const w = normalise(text);
  return w.length >= 3 && !STOPWORDS.has(w);
};
const weightOf = (text: string): number => {
  const w = normalise(text);
  if (WEIGHTY.has(w)) return 3;
  return isContent(text) ? 1 : 0;
};

/**
 * Where a quoted line is in the captions, or nothing. Matched word by word,
 * ignoring case and punctuation, so a model's tidy quote still finds
 * whisper's words. The first place it is said wins.
 */
export const findQuote = (captions: readonly WordCaption[], quote: string): WordRange | undefined => {
  const want = quote.split(/\s+/).map(normalise).filter((w) => w.length > 0);
  if (want.length === 0) return undefined;
  const have = captions.map((c) => normalise(c.text));
  for (let i = 0; i + want.length <= have.length; i += 1) {
    if (want.every((w, k) => have[i + k] === w)) return { startWord: i, endWord: i + want.length - 1 };
  }
  return undefined;
};

/** The captions' sentences, as word ranges; a last unfinished one counts too. */
export const sentencesOf = (captions: readonly WordCaption[]): WordRange[] => {
  const out: WordRange[] = [];
  let start = 0;
  captions.forEach((c, i) => {
    if (ENDS_SENTENCE.test(c.text) || i === captions.length - 1) {
      out.push({ startWord: start, endWord: i });
      start = i + 1;
    }
  });
  return out;
};

/** With no punctuation to go by, a pause this long stands in for a comma. */
const LINE_PAUSE_MS = 500;

/**
 * Every line that can be shown on its own: one or more whole clauses of one
 * sentence, no longer than `maxWords`. A line never starts or stops partway
 * through a clause; a clause too long to show is not shown.
 */
const linesOf = (captions: readonly WordCaption[], maxWords: number): WordRange[] => {
  const punctuated = captions.some((c) => ENDS_SENTENCE.test(c.text) || ENDS_CLAUSE.test(c.text));
  const closes = (i: number): boolean => {
    const word = captions[i];
    const next = captions[i + 1];
    if (word === undefined || next === undefined) return true;
    return punctuated ? ENDS_CLAUSE.test(word.text) : next.startMs - word.endMs >= LINE_PAUSE_MS;
  };
  const out: WordRange[] = [];
  for (const s of sentencesOf(captions)) {
    const clauses: WordRange[] = [];
    let start = s.startWord;
    for (let i = s.startWord; i <= s.endWord; i += 1) {
      if (i !== s.endWord && !closes(i)) continue;
      clauses.push({ startWord: start, endWord: i });
      start = i + 1;
    }
    clauses.forEach((from, k) => {
      for (const to of clauses.slice(k)) {
        if (to.endWord - from.startWord + 1 > maxWords) break;
        out.push({ startWord: from.startWord, endWord: to.endWord });
      }
    });
  }
  return out;
};

const overlapsAny = (r: WordRange, taken: readonly WordRange[]): boolean =>
  taken.some((t) => r.startWord <= t.endWord && t.startWord <= r.endWord);

const spanMs = (captions: readonly WordCaption[], r: WordRange): number =>
  (captions[r.endWord]?.endMs ?? 0) - (captions[r.startWord]?.startMs ?? 0);

/** Left on a comma. Worth showing only when its words carry it (`lineScore` above 0). */
const hangs = (captions: readonly WordCaption[], r: WordRange): boolean =>
  ENDS_CLAUSE.test(captions[r.endWord]?.text ?? "");

/** How good a line is to put on screen: weighty words, a complete thought, a readable length. */
const lineScore = (captions: readonly WordCaption[], r: WordRange, idealWords: number): number => {
  const words = captions.slice(r.startWord, r.endWord + 1);
  const weight = words.reduce((sum, w) => sum + weightOf(w.text), 0);
  const last = words.at(-1)?.text ?? "";
  // A line left hanging on a comma reads as unfinished; so does one that
  // picks up partway through a sentence, a little less.
  const before = captions[r.startWord - 1]?.text;
  const whole = (ENDS_SENTENCE.test(last) ? 2 : ENDS_CLAUSE.test(last) ? -2 : 0) - (before !== undefined && ENDS_CLAUSE.test(before) ? 1 : 0);
  const filler = words.filter((w) => /^(um+|uh+|er+|erm)[,.]?$/i.test(w.text)).length;
  return weight / Math.sqrt(words.length) + whole - Math.abs(words.length - idealWords) * 0.25 - filler * 2;
};

/**
 * The lines to caption in one segment: the best whole lines, until they cover
 * about `share` of its speech. Never a word a highlight already shows (the
 * captions hide while a highlight is up), and returned in order, as the
 * schema wants.
 */
export const pickKeyLines = (
  captions: readonly WordCaption[],
  share: number,
  avoid: readonly WordRange[] = [],
  preferred: readonly WordRange[] = [],
): WordRange[] => {
  if (captions.length === 0 || share <= 0) return [];
  const speechMs = spanMs(captions, { startWord: 0, endWord: captions.length - 1 });
  const target = speechMs * share;
  // The rest of a sentence a highlight shows part of: split across two
  // styles, it reads as two broken lines.
  const continues = (r: WordRange): boolean =>
    avoid.some(
      (t) =>
        (r.startWord === t.endWord + 1 && !ENDS_SENTENCE.test(captions[t.endWord]?.text ?? "")) ||
        (t.startWord === r.endWord + 1 && !ENDS_SENTENCE.test(captions[r.endWord]?.text ?? "")),
    );
  // A model's lines first, in its order; then the rules' best. A line too
  // short to read as a caption, or too long to hold one, is not taken.
  const chosen = preferred
    .filter((r) => r.endWord - r.startWord + 1 >= 2 && r.endWord - r.startWord + 1 <= 20 && !overlapsAny(r, avoid))
    .map((r) => ({ r }));
  const ruled = linesOf(captions, 14)
    .filter((r) => r.endWord - r.startWord + 1 >= 3 && !overlapsAny(r, avoid) && !continues(r))
    .map((r) => ({ r, score: lineScore(captions, r, 8) }))
    .filter(({ r, score }) => score > 0 || !hangs(captions, r))
    .sort((a, b) => b.score - a.score || a.r.startWord - b.r.startWord);
  const candidates = [...chosen, ...ruled];

  const picked: WordRange[] = [];
  let covered = 0;
  for (const { r } of candidates) {
    if (covered >= target) break;
    if (overlapsAny(r, picked)) continue;
    // Not far past the share: a line that would overshoot it is skipped for a
    // shorter one, unless it is the only line this stretch would get.
    const ms = spanMs(captions, r);
    if (covered + ms > target * 1.4 && !(picked.length === 0 && ms <= target * 2)) continue;
    // Never two key lines back to back: a caption that never leaves is not a key line.
    if (picked.some((p) => r.startWord === p.endWord + 1 || p.startWord === r.endWord + 1)) continue;
    picked.push(r);
    covered += ms;
  }
  return picked.sort((a, b) => a.startWord - b.startWord);
};

/** How many words each treatment can carry, and how many it carries best. */
const SHAPE: Record<HighlightTreatment, { min: number; max: number; ideal: number; maxChars: number }> = {
  build: { min: 3, max: 8, ideal: 5, maxChars: 60 },
  word: { min: 1, max: 1, ideal: 1, maxChars: 16 },
  sideBar: { min: 2, max: 5, ideal: 3, maxChars: 48 },
  sideBarLetters: { min: 1, max: 3, ideal: 2, maxChars: 30 },
  capsBand: { min: 2, max: 6, ideal: 4, maxChars: 32 },
};

/** What a model's line scores: above any line the rules score, less its rank. */
const CHOSEN_SCORE = 50;

/** How long a highlight stays after its last word is said, so it can be read. */
const TAIL_MS = 600;
/** Up for at least this long, however short the line (the template's floor is 0.8 s). */
const MIN_UP_MS = 1_200;
/** And never longer than this (the template's ceiling is 5 s). */
const MAX_UP_MS = 4_800;

/**
 * The best line in one segment for a treatment, or nothing if none fits.
 *
 * Candidates are whole clauses and short sentences, never a piece of one; a one-word highlight is the weightiest single word. The
 * window opens on the first word (the reveal treatments show words as they
 * are said, so it may not open after it), stays a beat past the last, and
 * never runs past the segment: the voice must carry it.
 */
export const pickHighlight = (
  captions: readonly WordCaption[],
  segmentMs: number,
  treatment: HighlightTreatment,
  avoid: readonly WordRange[] = [],
  preferred: readonly WordRange[] = [],
  /** Also allow a clause left on a comma: for when no finished line fits. */
  hanging = false,
): PickedHighlight | undefined => {
  const shape = SHAPE[treatment];

  /** The window for one range, if it fits the treatment and the segment. */
  const fit = (r: WordRange): Omit<PickedHighlight, "score"> | undefined => {
    if (r.startWord < 0 || r.endWord >= captions.length || r.endWord < r.startWord) return undefined;
    if (overlapsAny(r, avoid)) return undefined;
    const words = captions.slice(r.startWord, r.endWord + 1);
    const first = words[0];
    const last = words.at(-1);
    if (first === undefined || last === undefined) return undefined;
    if (words.length < shape.min || words.length > shape.max) return undefined;
    if (words.map((w) => w.text).join(" ").length > shape.maxChars) return undefined;
    // A highlight should not end on a word that leans on the next one.
    if (treatment !== "word" && !isContent(last.text)) return undefined;
    if (treatment === "word" && !isContent(first.text)) return undefined;

    const startMs = gridDown(first.startMs);
    const end = Math.min(gridDown(segmentMs), grid(Math.max(last.endMs + TAIL_MS, startMs + MIN_UP_MS)));
    const durationMs = Math.min(end - startMs, MAX_UP_MS);
    if (durationMs < 800) return undefined;
    // The reveal treatments must reach their last word while still up.
    if ((treatment === "build" || treatment === "sideBarLetters") && last.startMs >= startMs + durationMs) return undefined;
    if (last.endMs - first.startMs > MAX_UP_MS) return undefined;
    return { treatment, startWord: r.startWord, endWord: r.endWord, startMs, durationMs };
  };

  /**
   * A model's lines first, in its order. A line longer than the treatment
   * carries is cut to its end — where the thought lands — or failing that
   * its start, if a clause closes there. The first that fits wins, scored above anything the rules
   * would score, so a chosen line beats a ruled one in another stretch.
   */
  for (const [rank, p] of preferred.entries()) {
    const length = p.endWord - p.startWord + 1;
    const tries: WordRange[] = [p];
    for (let n = Math.min(shape.max, length - 1); n >= shape.min; n -= 1) {
      tries.push({ startWord: p.endWord - n + 1, endWord: p.endWord });
      const cut = p.startWord + n - 1;
      if (/[.?!,;:]["'”’)]*$/.test(captions[cut]?.text ?? "")) tries.push({ startWord: p.startWord, endWord: cut });
    }
    for (const r of tries) {
      const h = fit(r);
      if (h !== undefined) return { ...h, score: CHOSEN_SCORE - rank };
    }
  }

  const ranges: WordRange[] = [];
  if (treatment === "word") {
    captions.forEach((c, i) => {
      if (isContent(c.text) && normalise(c.text).length >= 4) ranges.push({ startWord: i, endWord: i });
    });
  } else {
    // Drawn this large, a line should finish rather than hang on a comma.
    const punctuated = captions.some((c) => ENDS_SENTENCE.test(c.text));
    ranges.push(
      ...linesOf(captions, shape.max).filter((r) => hanging || !punctuated || ENDS_SENTENCE.test(captions[r.endWord]?.text ?? "")),
    );
  }

  let best: PickedHighlight | undefined;
  for (const r of ranges) {
    const h = fit(r);
    if (h === undefined) continue;
    const words = captions.slice(r.startWord, r.endWord + 1);
    const first = words[0];
    const last = words.at(-1);
    if (first === undefined || last === undefined) continue;
    const score =
      treatment === "word"
        ? weightOf(first.text) * 2 + Math.min(normalise(first.text).length, 9) * 0.2
        : lineScore(captions, r, shape.ideal) + (ENDS_SENTENCE.test(last.text) ? 1 : 0);
    if (score <= 0 && treatment !== "word" && hangs(captions, r)) continue;
    if (best === undefined || score > best.score) best = { ...h, score };
  }
  return best;
};
